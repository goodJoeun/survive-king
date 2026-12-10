/**
 * 추위와 젖음, 그리고 잠자리.
 * - 낮: 비를 맞으면 옷이 젖고(flags.wet), 젖은 옷·바람·비가 체온을 끌어내린다. 불과 햇볕, 뜨거운 음식이 데운다.
 * - 밤: 어디서 자는가(캠프의 집, 동굴, 난파선, 등대)와 불·이불·옷·곁의 사람이 '밤의 온기'를 정한다.
 *   온기가 낮으면 체력이 깎이고 감기·저체온이 온다.
 * 여기는 계산만 한다 (상태를 고치는 일은 actions.ts 의 passTime 과 engine.ts 의 밤 정산).
 */
import { content } from '../content';
import type { Season, Weather } from '../content/types';
import { type RunState, bal, hasItem, player, seasonOf, warmthOf, wetOf } from './state';
import { type PlaceId, isDark } from './world';

export const isWetWeather = (w: Weather): boolean => w === 'rain' || w === 'storm';

/** 밖에서 맞는 밤의 바탕 온기 */
export const NIGHT_BASE: Record<Weather, number> = { sunny: 47, cloudy: 48, fog: 44, rain: 40, storm: 32, hot: 60 };
const SEASON_WARM: Record<Season, number> = { mild: 0, rainy: -3, dry: 4, storm: -2 };

export interface BedDef {
  name: string;
  warm: number;
  /** 비가 들지 않는다 */
  dry: boolean;
  /** 폭풍이 와도 끄떡없다 */
  safe: boolean;
}

/** 캠프 밖에서 밤을 보낼 수 있는 곳 */
export const WILD_BEDS: Partial<Record<PlaceId, BedDef>> = {
  cave: { name: '동굴', warm: 18, dry: true, safe: true },
  wreck: { name: '난파선 선실', warm: 11, dry: true, safe: false },
  lighthouse: { name: '등대 안', warm: 14, dry: true, safe: true },
};
export const BED_PLACES = Object.keys(WILD_BEDS) as PlaceId[];

/** 그곳에서 잘 때 몸을 가려 주는 것 */
export function bedAt(s: RunState, place: PlaceId): BedDef {
  const wild = WILD_BEDS[place];
  if (wild) return wild;
  if (s.facilities.includes('hut')) return { name: '오두막', warm: 27, dry: true, safe: true };
  if (s.facilities.includes('shelter')) return { name: hasItem(s, 'tent') ? '텐트' : '임시 쉼터', warm: 18, dry: true, safe: false };
  if (s.facilities.includes('lean_to')) return { name: '바람막이', warm: 10, dry: hasItem(s, 'tarp'), safe: false };
  if (hasItem(s, 'tarp')) return { name: '방수포 밑', warm: 5, dry: true, safe: false };
  return { name: '맨땅', warm: 0, dry: false, safe: false };
}

/** 캠프에 비를 막아 줄 것이 있는가 */
export function campCover(s: RunState): boolean {
  return s.facilities.some((f) => f === 'hut' || f === 'shelter' || f === 'lean_to') || hasItem(s, 'tarp');
}

export function hasFireSource(s: RunState): boolean {
  return (
    hasItem(s, 'lighter') ||
    hasItem(s, 'matches') ||
    hasItem(s, 'fire_drill') ||
    hasItem(s, 'torch') ||
    (hasItem(s, 'magnifier') && s.weather === 'sunny') ||
    (s.flags.fireByHand ?? 0) > 0
  );
}

/** 그곳에서 불을 피울 수 없는 이유. 피울 수 있으면 undefined */
export function fireBlock(s: RunState, place: PlaceId = s.loc): string | undefined {
  if (place === 'camp') {
    if (!s.facilities.includes('campfire') && !s.facilities.includes('stove')) return '모닥불이 없다';
    if (s.res.wood < 1) return '땔감이 없다';
    if (isWetWeather(s.weather) && !campCover(s) && !s.facilities.includes('stove')) return '비에 불이 붙지 않는다 (지붕이나 방수포가 있어야 한다)';
    return undefined;
  }
  if (!WILD_BEDS[place]) return '여기서는 불을 피우기 어렵다';
  if (!hasFireSource(s) && !s.facilities.includes('campfire')) return '불씨가 없다';
  if (s.res.wood < 1) return '땔감이 없다';
  return undefined;
}

export const canFire = (s: RunState, place: PlaceId = s.loc): boolean => fireBlock(s, place) === undefined;

// ─────────────── 낮 ───────────────

/** 비를 피할 수 있는 자리인가 */
export function underRoof(s: RunState, place: PlaceId, effort: number): boolean {
  if (place === 'cave' || place === 'wreck' || place === 'lighthouse') return true;
  // 캠프에서는 쉬거나 손일을 할 때만 지붕 밑에 있다 (집을 짓는 일은 밖에서 한다)
  return place === 'camp' && effort === 0 && campCover(s);
}

/** 한 시간에 옷이 젖는 정도 (음수면 마른다) */
export function wetRate(s: RunState, place: PlaceId, effort: number): number {
  const roof = underRoof(s, place, effort);
  if (isWetWeather(s.weather) && !roof) {
    const coat = hasItem(s, 'raincoat') ? 0.2 : hasItem(s, 'straw_cape') ? 0.4 : 1;
    return (s.weather === 'storm' ? 60 : 30) * coat;
  }
  if (place === 'falls') return isWetWeather(s.weather) ? 20 : 8; // 물안개
  const near = canFire(s, place) ? 40 : 0;
  const sun = { sunny: 34, hot: 46, cloudy: 18, fog: 6, rain: 8, storm: 5 }[s.weather];
  return -(roof ? Math.max(8, sun * 0.4) : sun) - near;
}

/** 지금 이 자리에서 체온이 다가가는 값 */
export function warmTarget(s: RunState, place: PlaceId, effort: number, at = s.clock): number {
  const roof = underRoof(s, place, effort);
  let t = { sunny: 82, hot: 98, cloudy: 72, fog: 60, rain: roof ? 62 : 52, storm: roof ? 56 : 42 }[s.weather];
  if (place === 'cave') t = 62;
  else if (place === 'falls') t -= 8;
  else if (place === 'peak') t -= 8;
  if (isDark(at)) t -= 14;
  t += { mild: 0, rainy: -4, dry: 4, storm: -4 }[seasonOf(s)];
  t += effort * 4;
  if (place === 'camp' && canFire(s, place)) t += effort === 0 ? 18 : 8;
  t -= wetOf(s) * 0.33;
  return Math.max(0, Math.min(100, t));
}

// ─────────────── 밤 ───────────────

export type NightLevel = 'cozy' | 'fine' | 'chilly' | 'cold' | 'frozen';

export interface NightForecast {
  /** 밤의 온기 0~100 */
  warm: number;
  level: NightLevel;
  word: string;
  bed: BedDef;
  fire: boolean;
  parts: { why: string; add: number }[];
}

export const NIGHT_WORD: Record<NightLevel, string> = {
  cozy: '포근하다',
  fine: '견딜 만하다',
  chilly: '쌀쌀하다',
  cold: '춥다',
  frozen: '얼어붙는다',
};

export function nightLevel(warm: number): NightLevel {
  return warm >= 62 ? 'cozy' : warm >= 45 ? 'fine' : warm >= 31 ? 'chilly' : warm >= 17 ? 'cold' : 'frozen';
}

/** 추운 밤에 깎이는 체력 (난이도 배율 전) */
export const NIGHT_HARM: Record<NightLevel, number> = { cozy: 0, fine: 0, chilly: 2, cold: 4, frozen: 8 };

/** 오늘 그곳에서 자면 어떨지. 밤 정산도 같은 값을 쓴다 */
export function nightForecast(s: RunState, place: PlaceId = s.bed ?? 'camp'): NightForecast {
  const bed = bedAt(s, place);
  const wetNight = isWetWeather(s.weather);
  const parts: { why: string; add: number }[] = [];
  const put = (why: string, add: number) => {
    if (Math.round(add)) parts.push({ why, add: Math.round(add) });
  };
  put('밤공기', NIGHT_BASE[s.weather] + SEASON_WARM[seasonOf(s)] - bal(s).nightCold);
  put(bed.name, bed.warm);
  if (wetNight && !bed.dry) put('들이치는 비', s.weather === 'storm' ? -15 : -11);
  else if (s.weather === 'storm' && !bed.safe) put('바람', -5);
  const fire = canFire(s, place);
  if (fire) {
    put(place === 'camp' && s.facilities.includes('stove') ? '화덕' : '불', place === 'camp' && s.facilities.includes('stove') ? 20 : 15);
    if ((s.flags.stoke ?? -1) === s.day) put('넉넉한 장작', 8);
  }
  if (place === 'camp' && s.facilities.includes('bed')) put('대나무 침상', 6);
  // 덮고 입은 것: 가장 따뜻한 것 하나는 온전히, 나머지는 절반
  const gear = [...new Set(s.items.map((it) => it.id))]
    .map((id) => content.itemMap[id])
    .filter((d) => d?.warm)
    .sort((a, b) => b.warm! - a.warm!);
  gear.forEach((d, i) => put(d.name, i === 0 ? d.warm! : d.warm! / 2));
  if ((s.flags.hotpackDay ?? -1) === s.day) put('핫팩', 12);
  if ((s.flags.hotMeal ?? -1) === s.day) put('뜨거운 저녁', 6);
  const mates = s.people.length - 1;
  if (mates > 0) put('곁에 누운 사람', Math.min(6, mates * 3));
  if (s.pet?.alive && !s.pet.missing) put(s.pet.name, 3);
  if (wetOf(s) >= 15) put('젖은 옷', -wetOf(s) * 0.15);
  const warm = Math.max(0, Math.min(100, parts.reduce((n, p) => n + p.add, 0)));
  const level = nightLevel(warm);
  return { warm, level, word: NIGHT_WORD[level], bed, fire, parts };
}

/** 덮고 자는 것 (입는 것은 빼고). 일지에 '이불 속'이라고 쓸 수 있는 물건 */
export const COVER_ITEMS = ['sleeping_bag', 'blanket', 'grass_blanket'] as const;

/** 가진 것 가운데 가장 따뜻한 덮을 것의 이름. 없으면 undefined */
export function coverOf(s: RunState): string | undefined {
  return COVER_ITEMS.map((id) => content.itemMap[id])
    .filter((d) => d && s.items.some((it) => it.id === d.id))
    .sort((a, b) => (b.warm ?? 0) - (a.warm ?? 0))[0]?.name;
}

/** 지금 갈 수 있는 잠자리 가운데 캠프보다 확실히 나은 곳인가 */
export function betterBed(s: RunState, place: PlaceId): boolean {
  return place !== 'camp' && nightForecast(s, place).warm >= nightForecast(s, 'camp').warm + 8;
}

export const WARM_WORD = (v: number): string => (v >= 70 ? '따뜻함' : v >= 45 ? '괜찮음' : v >= 25 ? '으슬으슬' : v >= 10 ? '덜덜 떨림' : '얼어붙음');
export const WET_WORD = (v: number): string => (v >= 70 ? '흠뻑 젖음' : v >= 40 ? '젖음' : v >= 15 ? '축축함' : '');

/** 아침·저녁 화면에 띄우는 한 줄 경고 */
export function chillAlert(s: RunState): string | undefined {
  const f = nightForecast(s, s.bed ?? 'camp');
  if (f.level === 'cozy' || f.level === 'fine') return undefined;
  const tips: string[] = [];
  if (!s.facilities.some((x) => x === 'shelter' || x === 'hut')) tips.push(s.zones.cave?.found ? '집을 짓거나 동굴에서 자자' : '자재를 모아 바람막이나 쉼터를 짓자');
  if (!f.fire) tips.push(s.facilities.includes('campfire') ? (fireBlock(s, 'camp') ?? '') : '불을 피우면 훨씬 낫다');
  if (wetOf(s) >= 30) tips.push('젖은 옷부터 말리자');
  return `🌡️ 이대로 캠프에서 자면 밤이 ${f.word} (온기 ${f.warm}).${tips.length ? ` ${tips.filter(Boolean).slice(0, 2).join(' · ')}.` : ''}`;
}

export function coldBody(s: RunState): boolean {
  return warmthOf(player(s)) < 25;
}

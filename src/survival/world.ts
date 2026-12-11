/**
 * 섬의 지리와 시계.
 * - 장소: 캠프 + 여섯 구역. 캠프는 해변 뒤쪽 모래언덕에 있다.
 * - 오솔길: 두 장소 사이를 맑은 날 걸어서 가는 시간(분). 날씨·부상·어둠이 길을 늘린다.
 * - 시계: 하루는 06:00에 밝고 18:30에 해가 진다. 해가 지면 캠프로 돌아가 저녁을 맞는다.
 */
import type { Cond, Weather, ZoneId } from '../content/types';
import { ZONE_IDS } from '../content/types';
import { type CompanionJob, ZONE_EMOJI, ZONE_NAMES, type RunState } from './state';

export type PlaceId = 'camp' | ZoneId;
export const PLACE_IDS: PlaceId[] = ['camp', 'beach', 'palm', 'jungle', 'cave', 'peak', 'wreck', 'mangrove', 'falls', 'bamboo', 'lighthouse'];

export const PLACE_NAMES: Record<PlaceId, string> = { camp: '캠프', ...ZONE_NAMES };
export const PLACE_EMOJI: Record<PlaceId, string> = { camp: '🏕️', ...ZONE_EMOJI };

// ─────────────── 사건이 벌어지는 곳 ───────────────

/** 조건에 적힌 '오늘 한 행동' 태그를 any 안쪽까지 모은다 */
export function todayTags(cond: Cond | undefined): string[] {
  if (!cond) return [];
  const own = cond.today === undefined ? [] : Array.isArray(cond.today) ? cond.today : [cond.today];
  return [...own, ...(cond.any ?? []).flatMap(todayTags)];
}

/** 이 행동을 한 구역 (낚시·땅파기는 해변). 캠프에서 하는 일이면 null */
export function tagZone(tag: string): ZoneId | null {
  if (tag === 'fish' || tag === 'dig') return 'beach';
  const z = /^(?:explore|gather|at):(.+)$/.exec(tag)?.[1];
  return z && (ZONE_IDS as string[]).includes(z) ? (z as ZoneId) : null;
}

/**
 * 오늘 한 일에 걸린 사건은 그 일을 한 구역에 묶인다 (정글에서 밟은 뱀, 야자나무에서 떨어진 코코넛).
 * 조건에 걸린 오늘 행동들이 벌어진 구역을 돌려준다. 비어 있으면 어디서든 벌어질 수 있는 사건이다
 */
export function boundZones(cond: Cond | undefined, today: string[]): ZoneId[] {
  const did = new Set(today);
  const out = new Set<ZoneId>();
  for (const t of todayTags(cond)) {
    const z = did.has(t) ? tagZone(t) : null;
    if (z) out.add(z);
  }
  return [...out];
}

/** 내가 있는 곳: 오늘 밤 잘 곳이 정해졌으면 그곳 (폭풍을 피해 동굴로 옮겼다), 아니면 서 있는 곳 */
export function herePlace(s: Pick<RunState, 'bed' | 'loc'>): PlaceId {
  return s.bed ?? s.loc ?? 'camp';
}

/** 지금 있는 곳에서 이 사건이 벌어질 수 있는가: 오늘 한 일에 묶인 사건은 그 구역에 있을 때만 */
export function happensAt(cond: Cond | undefined, today: string[], here: PlaceId): boolean {
  const zones = boundZones(cond, today);
  return zones.length === 0 || zones.includes(here as ZoneId);
}

/** '…(으)로' 조사를 붙인 이름 */
export const PLACE_TO: Record<PlaceId, string> = {
  camp: '캠프로',
  beach: '해변으로',
  palm: '야자숲으로',
  jungle: '정글로',
  cave: '동굴로',
  peak: '산 정상으로',
  wreck: '난파선으로',
  mangrove: '맹그로브 숲으로',
  falls: '폭포로',
  bamboo: '대나무숲으로',
  lighthouse: '등대 곶으로',
};

/** 일을 맡긴 동료가 낮 동안 가 있는 곳 (지도에 표시) */
export function jobPlace(s: RunState, job: CompanionJob): PlaceId | null {
  if (job === 'water') return s.zones.palm.found ? 'palm' : 'beach';
  if (job === 'food') return s.zones.mangrove?.found ? 'mangrove' : 'beach';
  if (job === 'wood') return s.zones.jungle.found ? 'jungle' : s.zones.palm.found ? 'palm' : 'beach';
  return null;
}

/** 가방 화면: 이 물건이 어디서 쓸모 있는지 */
export const ITEM_USE_AT: Record<string, [PlaceId[], string]> = {
  flashlight: [['cave', 'beach', 'peak', 'wreck'], '동굴 안쪽을 비추고, 탁 트인 곳에선 모스 부호를 보낸다'],
  lighter: [['cave', 'camp'], '동굴 속 불빛, 모닥불 불씨'],
  matches: [['cave', 'camp'], '동굴 속 불빛, 모닥불 불씨'],
  knife: [['palm'], '코코넛을 갈라 즙까지 챙긴다 (물 +1)'],
  axe: [['jungle', 'camp'], '나무 베기가 훨씬 빠르고, 큰 시설 짓기에 일손을 보탠다'],
  fishing_rod: [['beach'], '해변에서 낚시'],
  shovel: [['beach'], '모래를 파서 묻힌 것을 찾는다'],
  mirror: [['beach', 'peak', 'wreck'], '맑은 날 햇빛 신호 (산 정상에선 두 배)'],
  pot: [['camp', 'cave'], '바닷물 증류, 냄비 두드리기, 물방울 받기 +1'],
  water_jug: [['cave'], '물방울을 더 받는다'],
  purifier: [['jungle'], '샘물을 정수한다'],
  radio: [['camp', 'peak'], '무전 시도 (산 정상에서 잘 잡힌다)'],
  smartphone: [['peak'], '섬에서 가장 높은 곳이라면 신호가 뜰지도'],
  encyclopedia: [['jungle'], '먹을 수 있는 열매를 구별한다'],
  rope: [['palm', 'peak'], '야자나무를 안전하게 타고, 산 정상 길 내기가 쉬워진다'],
  snorkel: [['beach', 'wreck'], '얕은 바다에 잠수해 성게·전복을 줍는다'],
  net: [['camp'], '저녁마다 물가에 쳐 두면 밤사이 물고기가 든다'],
  fish_trap: [['camp'], '갯골에 담가 두면 밤사이 물고기가 든다'],
  snare: [['camp'], '짐승 길목에 놓으면 밤사이 새나 들쥐가 걸린다'],
  binoculars: [['peak', 'lighthouse'], '수평선을 더 멀리 살핀다 (신호 +1 더)'],
  compass: [['jungle', 'peak'], '안개 속에서도 길을 잃지 않는다'],
  boots: [['jungle', 'peak'], '숲길·바윗길을 빠르게 걷는다'],
  burner: [['camp', 'beach', 'cave', 'falls'], '비가 와도 어디서든 불을 쓴다 (요리)'],
  spear: [['beach', 'jungle'], '얕은 물의 물고기를 찌르고, 짐승을 막는다'],
  torch: [['cave'], '동굴을 밝히고 짐승을 쫓는다'],
};

/** 행동 화면에 보여 주는 한 줄 묘사 */
export const PLACE_DESC: Record<PlaceId, string> = {
  camp: '모래언덕 뒤 바람이 덜 부는 자리. 짓고, 쉬고, 불을 피우는 곳.',
  beach: '하얀 모래와 갯바위. 물때에 따라 갯벌이 드러난다.',
  palm: '야자수가 늘어선 그늘. 코코넛과 마른 잎이 많다.',
  jungle: '습하고 어둑한 숲. 땔감과 덩굴이 넘쳐 나지만 길을 잃기 쉽다.',
  cave: '서늘한 바위굴. 물방울 소리가 울리고, 안쪽은 칠흑이다.',
  peak: '섬에서 가장 높은 바위 언덕. 수평선이 한눈에 보인다.',
  wreck: '갯바위에 걸린 녹슨 배. 썰물 때는 걸어서, 밀물 때는 헤엄쳐 간다.',
  mangrove: '뿌리가 거미 다리처럼 얽힌 갯벌 숲. 진흙 속에 먹을 것이 많고, 진흙은 구워 쓸 수도 있다.',
  falls: '바위벽을 타고 물이 쏟아진다. 마르지 않는 단물, 그리고 등골이 서늘한 물안개.',
  bamboo: '바람이 불 때마다 서로 부딪쳐 우는 푸른 장대들. 곧고 가볍고 질기다.',
  lighthouse: '곶 끝에 불 꺼진 등대가 서 있다. 문은 녹슬었지만 벽은 아직 바람을 막는다.',
};

export type Terrain = 'sand' | 'forest' | 'rock' | 'climb' | 'surf';

export interface Trail {
  a: PlaceId;
  b: PlaceId;
  /** 맑은 날 걷는 시간(분) */
  min: number;
  terrain: Terrain;
}

export const TRAILS: Trail[] = [
  { a: 'camp', b: 'beach', min: 10, terrain: 'sand' },
  { a: 'camp', b: 'palm', min: 20, terrain: 'sand' },
  { a: 'beach', b: 'palm', min: 25, terrain: 'sand' },
  { a: 'beach', b: 'wreck', min: 40, terrain: 'surf' },
  { a: 'palm', b: 'jungle', min: 35, terrain: 'forest' },
  { a: 'jungle', b: 'cave', min: 40, terrain: 'forest' },
  { a: 'jungle', b: 'peak', min: 75, terrain: 'climb' },
  { a: 'cave', b: 'peak', min: 50, terrain: 'rock' },
  { a: 'palm', b: 'mangrove', min: 30, terrain: 'sand' },
  { a: 'mangrove', b: 'jungle', min: 45, terrain: 'forest' },
  { a: 'jungle', b: 'falls', min: 30, terrain: 'forest' },
  { a: 'falls', b: 'peak', min: 60, terrain: 'climb' },
  { a: 'cave', b: 'bamboo', min: 35, terrain: 'forest' },
  { a: 'bamboo', b: 'peak', min: 45, terrain: 'rock' },
  { a: 'palm', b: 'lighthouse', min: 60, terrain: 'rock' },
];

/**
 * 지도 위 위치 (0~1 정규 좌표, 왼쪽 위가 0,0). layout 1 이면 좌우가 뒤집힌다.
 * mapArt.ts 가 이 좌표에 맞춰 지형을 그린다.
 */
export const PLACE_POS: Record<PlaceId, [number, number]> = {
  wreck: [0.1, 0.66],
  beach: [0.29, 0.83],
  camp: [0.4, 0.72],
  palm: [0.5, 0.6],
  jungle: [0.63, 0.44],
  cave: [0.86, 0.54],
  peak: [0.71, 0.18],
  mangrove: [0.69, 0.74],
  falls: [0.54, 0.27],
  bamboo: [0.87, 0.31],
  lighthouse: [0.33, 0.36],
};

export function placePos(p: PlaceId, layout: number): [number, number] {
  const [x, y] = PLACE_POS[p];
  return [layout === 1 ? 1 - x : x, y];
}

// ─────────────── 시계 ───────────────

export const DAWN = 6 * 60;
/** 아침 배분을 마치면 이 시각부터 움직인다 */
export const DAY_START = 6 * 60 + 30;
export const SUNSET = 18 * 60 + 30;
/** 이 시각부터는 완전히 어둡다 */
export const DARK = 19 * 60 + 15;
/** 아무리 버텨도 이 시각이면 하루를 접는다 */
export const CURFEW = 22 * 60;

export function fmtClock(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60) % 24;
  return `${String(h).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function fmtDuration(min: number): string {
  const m = Math.max(0, Math.round(min / 5) * 5);
  if (m < 60) return `${m}분`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}시간 ${r}분` : `${h}시간`;
}

export type DayPart = 'dawn' | 'morning' | 'noon' | 'afternoon' | 'dusk' | 'night';

export function dayPart(min: number): DayPart {
  if (min < 7 * 60) return 'dawn';
  if (min < 11 * 60) return 'morning';
  if (min < 14 * 60) return 'noon';
  if (min < 17 * 60 + 30) return 'afternoon';
  if (min < DARK) return 'dusk';
  return 'night';
}

export const DAY_PART_NAME: Record<DayPart, string> = {
  dawn: '새벽',
  morning: '오전',
  noon: '한낮',
  afternoon: '오후',
  dusk: '해질녘',
  night: '밤',
};

export function isDark(min: number): boolean {
  return min >= DARK || min < DAWN;
}

// ─────────────── 길 찾기 ───────────────

export function isKnown(s: RunState, p: PlaceId): boolean {
  return p === 'camp' || !!s.zones[p]?.found;
}

export function trailBetween(a: PlaceId, b: PlaceId): Trail | undefined {
  return TRAILS.find((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a));
}

export function neighbors(p: PlaceId): { to: PlaceId; trail: Trail }[] {
  return TRAILS.filter((t) => t.a === p || t.b === p).map((t) => ({ to: t.a === p ? t.b : t.a, trail: t }));
}

/** 날씨·몸 상태·어둠에 따른 걷는 시간 배율 */
export function walkFactor(s: RunState, terrain: Terrain, atMin: number): number {
  let f = 1;
  const w: Weather = s.weather;
  if (w === 'rain') f *= terrain === 'sand' ? 1.1 : 1.25;
  if (w === 'storm') f *= terrain === 'surf' ? 1.9 : 1.5;
  if (w === 'fog') f *= terrain === 'sand' ? 1.1 : 1.35;
  if (w === 'hot') f *= terrain === 'climb' ? 1.25 : 1.1;
  const p = s.people[0];
  if (w === 'fog' && s.items.some((it) => it.id === 'compass')) f /= terrain === 'sand' ? 1.05 : 1.2;
  if (terrain !== 'sand' && terrain !== 'surf' && s.items.some((it) => it.id === 'boots')) f *= 0.8;
  if (p.statuses.some((st) => st.id === 'injury')) f *= 1.4;
  if (p.statuses.some((st) => st.id === 'hypothermia')) f *= 1.25;
  if ((s.flags.sprain ?? -1) >= s.day) f *= 1.6;
  if (p.health < 30) f *= 1.25;
  if (p.thirst < 15 || p.hunger < 15) f *= 1.15;
  if (isDark(atMin)) f *= terrain === 'sand' ? 1.3 : 1.7;
  // 갯바위 길은 물때를 탄다: 썰물이면 걸어서 건너고, 밀물이면 허리까지 잠긴다
  if (terrain === 'surf') {
    const tide = tideLevel(s.day, atMin);
    f *= tide < 0.3 ? 0.75 : tide > 0.75 ? 1.35 : 1;
  }
  return f;
}

// ─────────────── 물때 ───────────────

/** 밀물·썰물 주기 (분). 하루에 두 번씩, 날마다 50분쯤 늦어진다 */
const TIDE_PERIOD = 745;

/** 0 = 가장 낮은 썰물, 1 = 가장 높은 밀물 */
export function tideLevel(day: number, min: number): number {
  const phase = ((((min - (600 + day * 50)) % TIDE_PERIOD) + TIDE_PERIOD) % TIDE_PERIOD) / TIDE_PERIOD;
  return (1 - Math.cos(2 * Math.PI * phase)) / 2;
}

/** 오늘 낮(05:00~22:00)의 썰물 시각들 */
export function lowTides(day: number): number[] {
  const out: number[] = [];
  let t = 600 + day * 50;
  while (t > 5 * 60) t -= TIDE_PERIOD;
  while (t < 5 * 60) t += TIDE_PERIOD;
  for (; t <= 22 * 60; t += TIDE_PERIOD) out.push(t);
  return out;
}

/** 오늘 낮에 걸어서 다녀올 만한 썰물 시각 (07:00~16:30). 없으면 undefined */
export function daylightLowTide(day: number): number | undefined {
  return lowTides(day).find((t) => t >= 7 * 60 && t <= 16 * 60 + 30);
}

/** 하루 중 날씨가 바뀌는 경우: [바뀔 날씨, 확률, 가장 이른 시각, 가장 늦은 시각, 알림 문장] */
export const WEATHER_SHIFTS: Record<Weather, [Weather, number, number, number, string][]> = {
  fog: [
    ['sunny', 0.45, 9 * 60, 11 * 60, '🌤️ 안개가 걷혔다. 섬이 한눈에 들어온다.'],
    ['cloudy', 0.25, 9 * 60 + 30, 12 * 60, '☁️ 안개가 흩어지고 구름만 남았다.'],
  ],
  hot: [['storm', 0.18, 14 * 60, 17 * 60, '⛈️ 후텁지근하더니 결국 소나기 폭풍이 몰려왔다!']],
  sunny: [
    ['rain', 0.1, 13 * 60, 17 * 60, '🌧️ 맑던 하늘에 갑자기 소나기가 쏟아진다.'],
    ['hot', 0.12, 11 * 60, 13 * 60, '🥵 해가 머리 꼭대기에 오르자 숨이 턱 막힌다.'],
  ],
  cloudy: [
    ['rain', 0.2, 11 * 60, 16 * 60, '🌧️ 낮게 깔린 구름에서 비가 떨어지기 시작했다.'],
    ['sunny', 0.15, 10 * 60, 14 * 60, '☀️ 구름 사이로 해가 났다.'],
  ],
  rain: [['cloudy', 0.35, 11 * 60, 15 * 60, '☁️ 비가 그쳤다. 땅에서 김이 오른다.']],
  storm: [['rain', 0.3, 12 * 60, 16 * 60, '🌧️ 폭풍이 한풀 꺾였다. 빗줄기만 남았다.']],
};

/** 아침 예보: 날씨가 오늘 하루에 미치는 영향 */
export const WEATHER_HINT: Record<Weather, string> = {
  sunny: '해가 쨍하다. 손거울 신호가 잘 보인다.',
  cloudy: '선선하다. 일하기 좋은 날.',
  rain: '길이 미끄럽다 (숲길 +25%). 밖에서 일하면 옷이 젖어 체온이 떨어진다. 목은 덜 마른다.',
  storm: '비바람 속 이동은 1.5배, 갯바위 길은 위험하다. 흠뻑 젖고 밤이 매섭게 춥다 — 지붕이 없으면 동굴이라도 찾자.',
  hot: '땡볕. 목이 1.6배 빨리 마른다. 한낮에 힘든 일을 하면 쓰러질 수 있다.',
  fog: '앞이 안 보인다. 숲길 +35%, 탐험이 어렵고 신호는 소용없다. 축축한 밤이라 으슬으슬하다.',
};

export function tideName(day: number, min: number): { name: string; low: boolean; high: boolean } {
  const lv = tideLevel(day, min);
  const next = tideLevel(day, min + 30);
  if (lv < 0.3) return { name: '썰물', low: true, high: false };
  if (lv > 0.75) return { name: '밀물', low: false, high: true };
  return { name: next > lv ? '물이 드는 중' : '물이 빠지는 중', low: false, high: false };
}

export interface Route {
  path: PlaceId[];
  minutes: number;
  /** 어두운 길·폭풍 속 갯바위 같은 위험 구간이 있는가 */
  risky: boolean;
}

/** 아는 곳만 지나서 가는 가장 빠른 길 (다익스트라) */
export function findRoute(s: RunState, from: PlaceId, to: PlaceId, startMin = s.clock): Route | null {
  if (from === to) return { path: [from], minutes: 0, risky: false };
  if (!isKnown(s, to)) return null;
  const dist = new Map<PlaceId, number>([[from, 0]]);
  const prev = new Map<PlaceId, PlaceId>();
  const todo = new Set<PlaceId>(PLACE_IDS.filter((p) => isKnown(s, p)));
  while (todo.size) {
    let cur: PlaceId | undefined;
    for (const p of todo) if (dist.has(p) && (cur === undefined || dist.get(p)! < dist.get(cur)!)) cur = p;
    if (cur === undefined) break;
    todo.delete(cur);
    if (cur === to) break;
    for (const { to: nb, trail } of neighbors(cur)) {
      if (!todo.has(nb)) continue;
      const d = dist.get(cur)! + trail.min * walkFactor(s, trail.terrain, startMin + dist.get(cur)!);
      if (d < (dist.get(nb) ?? Infinity)) {
        dist.set(nb, d);
        prev.set(nb, cur);
      }
    }
  }
  if (!dist.has(to)) return null;
  const path: PlaceId[] = [to];
  while (path[0] !== from) path.unshift(prev.get(path[0])!);
  let risky = false;
  let t = startMin;
  for (let i = 1; i < path.length; i++) {
    const tr = trailBetween(path[i - 1], path[i])!;
    if ((tr.terrain === 'surf' && s.weather === 'storm') || (isDark(t) && tr.terrain !== 'sand')) risky = true;
    t += tr.min * walkFactor(s, tr.terrain, t);
  }
  return { path, minutes: Math.round(dist.get(to)! / 5) * 5, risky };
}

/**
 * 낮 동안의 행동. 하루 횟수 제한 대신 시계가 흐른다.
 * - 지금 서 있는 곳에서 할 수 있는 일만 고를 수 있다 (정글에서 낚시는 못 한다).
 * - 일마다 걸리는 시간과 힘든 정도가 다르고, 걷는 시간도 날씨·몸 상태·어둠에 따라 달라진다.
 * - 해가 지면 캠프로 돌아가 저녁을 맞는다.
 */
import { expeditionAt, completed, campRank, campNames } from './islandStories';
import { content } from '../content';
import type { CheckDef, FacilityDef, FacilityId, MatId, Mod, RuleId, ZoneId } from '../content/types';
import { WEATHERS } from '../content/types';
import { activeArcs, prepDef, syncArcs } from './arcs';
import { checkDeath, endActions, startFieldEvent, startNow, startOnSite } from './engine';
import { BED_PLACES, betterBed, canFire, fireBlock, hasFireSource, isWetWeather, nightForecast, warmTarget, wetRate } from './climate';
import { cookFire, cookWood, dishBlock, dishDesc, doCook, gainText, menu, potId } from './cook';
import { CRAFT_MINUTES, craftBlock, doCraft, gatherFromDig, gatherFromSurvey, gatherFromTask, ingredientCount, INGREDIENT_IDS, taskMatHint } from './craft';
import { addLine, fixJosa, pickLine } from './journal';
import { EVIDENCE_NAME, expelInfo, leaderIsMe, leaderOf, leadershipOf, spyOf, votePasses } from './party';
import {
  addStatus,
  applyEffects,
  changeGauge,
  changeLeadership,
  changeRes,
  changeTrust,
  commit,
  computeChance,
  creditItem,
  type Ctx,
  coolDown,
  cureStatus,
  evalCond,
  expelCompanion,
  gainItem,
  makeCtx,
  markFound,
  raiseSuspicion,
  rollCheck,
  spyFlees,
  useItemCharge,
  verbalChance,
} from './rules';
import { BOAT_NAME, boatKind, voyageEstimate } from './voyage';
import { BALANCE, type RunState, WEATHER_INFO, ZONE_NAMES, bal, clamp, companions, hasItem, player, seasonOf, warmthOf, wetOf } from './state';
import {
  CURFEW,
  SUNSET,
  type PlaceId,
  PLACE_IDS,
  PLACE_EMOJI,
  PLACE_NAMES,
  PLACE_TO,
  findRoute,
  fmtClock,
  fmtDuration,
  isDark,
  isKnown,
  neighbors,
  tideName,
  walkFactor,
  WEATHER_SHIFTS,
} from './world';

export type ActionKind =
  | 'travel'
  | 'explore'
  | 'survey'
  | 'task'
  | 'fish'
  | 'build'
  | 'signal'
  | 'rest'
  | 'rule'
  | 'distill'
  | 'dig'
  | 'voyage'
  | 'consume'
  | 'craft'
  | 'night'
  | 'prep'
  | 'people'
  | 'cook'
  | 'sleep';

/** 0 가벼운 일, 1 보통, 2 힘든 일 — 배부름·수분이 이만큼 빨리 준다 */
export type Effort = 0 | 1 | 2;

/** 하루에 무리 없이 몸을 쓸 수 있는 시간(분). 넘으면 피로가 체력을 깎는다 */
export const FATIGUE_LIMIT = 8 * 60;

export function fatigue(s: RunState): { min: number; ratio: number; word: string } {
  const min = s.flags.workMin ?? 0;
  const ratio = min / FATIGUE_LIMIT;
  const word = ratio < 0.5 ? '쌩쌩함' : ratio < 0.8 ? '뻐근함' : ratio < 1 ? '지침' : '탈진';
  return { min, ratio, word };
}

/** 오늘 몸을 쓴 시간이 from → to 로 늘 때 과로로 깎이는 체력. 처음엔 조금, 무리할수록 크게 */
export function overworkDamage(from: number, to: number): number {
  const table: readonly number[] = BALANCE.overwork;
  const hours = (m: number) => Math.max(0, Math.floor((m - FATIGUE_LIMIT) / 60));
  let sum = 0;
  for (let h = hours(from); h < hours(to); h++) sum += table[Math.min(h, table.length - 1)];
  return sum;
}

export const workOf = (minutes: number, effort: Effort) => (effort === 0 ? 0 : minutes * (effort === 2 ? 1.5 : 1));

/** 오늘 이미 쉰 만큼 줄어든 휴식 효과 (1 = 온전히) */
export function restScale(s: RunState): number {
  const table: readonly number[] = BALANCE.restFalloff;
  return table[Math.min(Math.floor(s.flags.restCount ?? 0), table.length - 1)];
}

export interface ActionOption {
  kind: ActionKind;
  arg?: string;
  label: string;
  emoji: string;
  desc?: string;
  disabled?: string;
  odds?: { chance: number; verbal: string };
  confirm?: string;
  /** 걸리는 시간(분) */
  minutes: number;
  effort: Effort;
  /** 이 일을 하면 과로로 깎일 체력 */
  strain?: number;
  /** 하기 전에 알아 둘 것 (예: 마지막 땔감을 쓰면 오늘 밤 불이 없다) */
  warn?: string;
  /** 건설: 거점 단계 */
  stage?: number;
  /** 건설: 단계·조건 때문에 아직 못 짓는 시설 (화면에서 접어 둔다) */
  folded?: boolean;
  /** 잠자리: 캠프보다 확실히 따뜻하다 */
  better?: boolean;
  /** 요리: 배부름·체온·멘탈을 합친 값 (추천 정렬용) */
  score?: number;
}

export interface ActionGroup {
  kind: string;
  label: string;
  emoji: string;
  /** 탭 위에 보이는 한 줄 설명 */
  note?: string;
  options: ActionOption[];
}

export interface ActionReport {
  title: string;
  text: string;
  notes: string[];
  deltas: Record<string, number>;
  /** 시작·끝 시각 */
  from?: number;
  to?: number;
}

function clone(s: RunState): RunState {
  return structuredClone(s);
}

const EFFORT_NAME = ['가벼움', '보통', '힘듦'] as const;
export function effortName(e: Effort): string {
  return EFFORT_NAME[e];
}

// ─────────────── 시간이 흐른다 ───────────────

/** 시간을 흘려보내며 배부름·수분을 깎는다. 소수점은 쌓아 뒀다가 1이 되면 깎는다 */
export function passTime(ctx: Ctx, minutes: number, effort: Effort): void {
  const s = ctx.s;
  const p = player(s);
  const h = minutes / 60;
  let thirst = bal(s).thirstPerHour[effort] * h;
  if (s.weather === 'hot') thirst *= BALANCE.thirstHotMul;
  else if (s.weather === 'rain') thirst *= 0.7;
  else if (s.weather === 'storm') thirst *= 0.8;
  const hunger = bal(s).hungerPerHour[effort] * h;
  s.flags.accT = (s.flags.accT ?? 0) + thirst;
  s.flags.accH = (s.flags.accH ?? 0) + hunger;
  const dt = Math.floor(s.flags.accT);
  const dh = Math.floor(s.flags.accH);
  s.flags.accT -= dt;
  s.flags.accH -= dh;
  if (dt) changeGauge(ctx, p, 'thirst', -dt);
  if (dh) changeGauge(ctx, p, 'hunger', -dh);
  // 무더운 한낮에 힘든 일을 하면 쓰러질 수 있다
  const start = s.clock;
  const end = s.clock + minutes;
  const noonOverlap = Math.max(0, Math.min(end, 15 * 60) - Math.max(start, 11 * 60));
  if (s.weather === 'hot' && effort === 2 && noonOverlap >= 30 && !p.statuses.some((x) => x.id === 'heatstroke')) {
    const chance = (hasItem(s, 'sunscreen') ? 0.04 : 0.09) * (noonOverlap / 120) + (p.thirst < 25 ? 0.08 : 0);
    if (ctx.rng.chance(chance)) {
      addStatus(ctx, p, 'heatstroke');
      ctx.notes.push('한낮 땡볕 아래서 눈앞이 하얘졌다. 그늘로 기어가 한참을 누워 있었다.');
      s.clock += 60;
    }
  }
  bodyHeat(ctx, minutes, effort);
  s.clock += minutes;
  // 피로: 하루 여덟 시간 넘게 몸을 쓰면 체력과 멘탈이 깎인다 (힘든 일은 1.5배로 쌓인다)
  if (effort > 0) {
    const before = s.flags.workMin ?? 0;
    const after = before + workOf(minutes, effort);
    s.flags.workMin = after;
    const hurt = overworkDamage(before, after);
    if (hurt) {
      changeGauge({ ...ctx, hurtKind: 'overwork' }, p, 'health', -hurt);
      changeGauge(ctx, p, 'mental', -Math.ceil(hurt / 2));
      ctx.notes.push(`😮‍💨 무리했다. 온몸이 쑤신다 (과로 체력 -${hurt}).`);
    } else if (before < FATIGUE_LIMIT && after >= FATIGUE_LIMIT) {
      ctx.notes.push('😮‍💨 몸이 천근만근이다. 이제 더 일하면 체력이 깎인다. 쉬면 풀린다.');
    } else if (before < FATIGUE_LIMIT * 0.8 && after >= FATIGUE_LIMIT * 0.8) {
      ctx.notes.push('😓 슬슬 지친다. 한두 시간 더 일하면 무리가 온다.');
    }
  }
  // 일하는 사이 하늘이 바뀐다
  if (s.flags.wxAt !== undefined && s.clock >= s.flags.wxAt) {
    const to = WEATHERS[s.flags.wxTo ?? 0];
    const shift = WEATHER_SHIFTS[s.weather].find(([w]) => w === to);
    s.weather = to;
    if (to === 'rain' || to === 'storm') s.flags.rainToday = 1;
    s.page.weatherLater = to;
    delete s.flags.wxAt;
    delete s.flags.wxTo;
    ctx.notes.push(shift?.[4] ?? `${WEATHER_INFO[to].emoji} 날씨가 바뀌었다.`);
  }
}

/** 비를 맞으면 젖고, 젖은 채 바람을 맞으면 체온이 떨어진다 */
function bodyHeat(ctx: Ctx, minutes: number, effort: Effort): void {
  const s = ctx.s;
  const p = player(s);
  const h = minutes / 60;
  const wetBefore = wetOf(s);
  const wetNow = clamp(wetBefore + wetRate(s, s.loc, effort) * h);
  s.flags.wet = wetNow;
  if (wetBefore < 50 && wetNow >= 50) ctx.notes.push('💧 옷이 흠뻑 젖었다. 말리지 않으면 체온이 떨어진다.');
  const target = warmTarget(s, s.loc, effort);
  const before = warmthOf(p);
  const rate = target < before ? (wetNow > 40 ? 0.3 : 0.2) : 0.3;
  const after = clamp(before + (target - before) * Math.min(1, rate * h));
  p.warmth = after;
  ctx.deltas.warmth = (ctx.deltas.warmth ?? 0) + Math.round(after) - Math.round(before);
  if (before >= 25 && after < 25) ctx.notes.push('🥶 이가 딱딱 부딪친다. 불을 쬐거나 지붕 밑으로 들어가야 한다.');
  // 몸이 얼어 가는 채로 버틴 시간만큼 깎인다
  if (after < 18) {
    s.flags.accC = (s.flags.accC ?? 0) + (after < 8 ? 3 : 1.5) * h * bal(s).chillHarm;
    const n = Math.floor(s.flags.accC);
    if (n > 0) {
      s.flags.accC -= n;
      changeGauge({ ...ctx, hurtKind: 'cold' }, p, 'health', -n);
      ctx.notes.push(`🥶 추위에 몸이 굳는다 (체력 -${n}).`);
    }
    if (after < 8 && !p.statuses.some((x) => x.id === 'hypothermia')) addStatus(ctx, p, 'hypothermia');
  } else if (after >= 45 && p.statuses.some((x) => x.id === 'hypothermia')) cureStatus(ctx, p, 'hypothermia');
}

// ─────────────── 탐험 판정 ───────────────

export const exploreLoss = (s: RunState) => s.job === 'reservist' ? 5 : 8;

export function exploreCheck(zone: ZoneId): CheckDef {
  const mods: Mod[] = [
    { has: 'sea_map', add: 10 },
    { weather: ['fog'], add: -20 },
  ];
  if (zone === 'cave') {
    mods.push({ hasAny: ['flashlight', 'lighter', 'matches'], add: 10 });
    mods.push({ not: { hasAny: ['flashlight', 'lighter', 'matches'] }, add: -15 });
    mods.push({ flag: 'shortcut', add: 10 });
  }
  if (zone === 'peak') mods.push({ has: 'rope', add: 12 });
  if (zone === 'mangrove') mods.push({ hasAny: ['boots', 'knife'], add: 8 });
  if (zone === 'bamboo') mods.push({ hasAny: ['axe', 'knife'], add: 10 });
  if (zone === 'falls') mods.push({ weather: ['rain', 'storm'], add: -10 }, { has: 'rope', add: 10 });
  if (zone === 'lighthouse') mods.push({ hasAny: ['binoculars', 'compass'], add: 10 }, { weather: ['storm'], add: -15 });
  mods.push({ has: 'compass', add: 6 });
  if (zone === 'wreck') mods.push({ weather: ['storm', 'rain'], add: -15 });
  return { base: 75, kind: 'physical', mods };
}

// ─────────────── 건설 ───────────────

/** 해 진 뒤에도 하던 일을 마무리할 수 있는 여유(분). 이보다 늦게 끝날 일은 시작할 수 없다 */
export const LATE_GRACE = 60;

/** 시설 작업 한 번에 드는 시간 */
export const BUILD_MINUTES = 180;

function stageOpen(s: RunState, f: FacilityDef): string | undefined {
  const stage1Count = s.facilities.filter((x) => content.facilityMap[x]?.stage === 1).length;
  if (f.stage === 2 && s.day < BALANCE.stage2Day && stage1Count < 2) {
    return `${BALANCE.stage2Day}일째부터 (또는 1단계 시설 2개)`;
  }
  if (f.stage === 3) {
    if (s.day < BALANCE.stage3Day) return `${BALANCE.stage3Day}일째부터 (갈림길)`;
    if (!s.facilities.includes('hut')) return '오두막 필요';
  }
  return undefined;
}

function workBonus(s: RunState, f: FacilityId): number {
  let bonus = 0;
  if (hasItem(s, 'axe') && ['hut', 'raft', 'signal_tower', 'storehouse', 'town_hall', 'smoker', 'fence', 'bed', 'lean_to'].includes(f)) bonus++;
  const helpers = companions(s).filter((m) => m.trait !== 'lazy' || s.rules.includes('work'));
  if (helpers.some((m) => m.trait === 'diligent')) bonus++;
  else if (helpers.length >= 2) bonus++;
  return Math.min(2, bonus);
}

// ─────────────── 구역별 일거리 ───────────────

interface TaskDef {
  id: string;
  place: ZoneId;
  label: string;
  emoji: string;
  desc: string;
  minutes: number;
  effort: Effort;
  /** 보이기 조건 */
  show?: (s: RunState) => boolean;
  /** 못 하는 이유 */
  block?: (s: RunState) => string | undefined;
  run: (ctx: Ctx, add: (k: string, v: number) => void, amt: (a: number, b: number) => number, left: number) => string;
}

const noLight = (s: RunState) => !['flashlight', 'lighter', 'matches', 'torch'].some((id) => hasItem(s, id));

const TASKS: TaskDef[] = [
  // 해변
  {
    id: 'shellfish',
    place: 'beach',
    label: '조개·게 잡기',
    emoji: '🦀',
    desc: '식량. 썰물 때 갯벌이 드러나면 더 잡힌다',
    minutes: 120,
    effort: 1,
    run: (ctx, add, amt) => {
      const low = tideName(ctx.s.day, ctx.s.clock).low;
      add('food', amt(0, 2) + (low ? 1 : 0));
      return low
        ? '물이 빠진 갯벌을 맨발로 뒤졌다. 바위 틈마다 조개가 박혀 있다.'
        : '파도가 들락거리는 모래를 파서 조개 몇 개와 게를 건졌다.';
    },
  },
  {
    id: 'driftwood',
    place: 'beach',
    label: '떠밀려 온 것 뒤지기',
    emoji: '🪵',
    desc: '자재. 밤사이 파도가 뭘 가져다 놨을지 모른다',
    minutes: 105,
    effort: 1,
    run: (ctx, add, amt) => {
      add('materials', amt(1, 2));
      if (ctx.s.lostItems.length && ctx.rng.chance(0.12)) {
        gainItem(ctx, 'lost');
        return '해초 더미 아래 낯익은 게 보였다. 표류하다 잃었던 물건이다!';
      }
      if (ctx.rng.chance(0.25)) {
        ctx.s.flags.bottles = (ctx.s.flags.bottles ?? 0) + 1;
        ctx.notes.push('🍾 빈 병을 하나 주웠다. 편지를 넣어 띄울 수 있겠다.');
      }
      return '파도선을 따라 걸으며 쓸 만한 판자와 밧줄 조각을 모았다.';
    },
  },
  // 야자숲
  {
    id: 'coconut',
    place: 'palm',
    label: '코코넛 따기',
    emoji: '🥥',
    desc: '물, 가끔 식량. 높은 나무를 타야 한다 (로프가 있으면 안전, 칼이 있으면 물 +1)',
    minutes: 120,
    effort: 1,
    run: (ctx, add, amt, left) => {
      const s = ctx.s;
      add('food', amt(BALANCE.palmFood[0], BALANCE.palmFood[1]));
      add('water', amt(BALANCE.palmWater[0], BALANCE.palmWater[1]));
      if (hasItem(s, 'knife') && left >= 0.5) {
        // 껍질째 버리던 즙까지 챙긴다 (바닥난 숲에선 소용없다)
        add('water', 1);
        markFound(ctx, 'knife');
        ctx.notes.push('🔪 칼로 코코넛을 갈라 즙까지 챙겼다 (물 +1).');
      }
      if (hasItem(s, 'rope')) creditItem(ctx, 'rope');
      else if (ctx.rng.chance(BALANCE.palmSlip)) {
        changeGauge(ctx, player(s), 'health', -5);
        ctx.notes.push('줄기를 타다 미끄러져 무릎이 까졌다. (로프가 있으면 안전하다)');
      }
      return hasItem(s, 'knife')
        ? '야자나무를 타고 올라가 코코넛을 떨어뜨렸다. 칼로 구멍을 내니 즙이 콸콸.'
        : '야자나무를 타고 올라가 코코넛을 떨어뜨렸다. 돌로 깨느라 반은 흘렸다.';
    },
  },
  {
    id: 'fronds',
    place: 'palm',
    label: '마른 잎·가지 줍기',
    emoji: '🍂',
    desc: '땔감. 그늘이라 덜 힘들다',
    minutes: 90,
    effort: 1,
    run: (_ctx, add, amt) => {
      add('wood', amt(1, 2));
      return '바닥에 떨어진 마른 야자잎과 가지를 한 아름 묶었다.';
    },
  },
  // 정글
  {
    id: 'chop',
    place: 'jungle',
    label: '나무 베기',
    emoji: '🪓',
    desc: '땔감 많이. 도끼가 있으면 훨씬 빠르다',
    minutes: 150,
    effort: 2,
    run: (ctx, add, amt) => {
      const axe = hasItem(ctx.s, 'axe');
      add('wood', axe ? amt(3, 4) : amt(1, 2));
      if (axe) {
        markFound(ctx, 'axe');
        ctx.notes.push('🪓 도끼 덕에 땔감을 두 배로 챙겼다.');
      }
      return axe
        ? '도끼질 몇 번에 나무가 넘어갔다. 장작을 패서 등에 졌다.'
        : '맨손으로 죽은 나뭇가지를 꺾고 비틀었다. 손바닥이 다 까졌다.';
    },
  },
  {
    id: 'vines',
    place: 'jungle',
    label: '덩굴·자재 모으기',
    emoji: '🌿',
    desc: '자재. 질긴 덩굴은 밧줄 대신 쓴다',
    minutes: 120,
    effort: 1,
    run: (ctx, add, amt) => {
      add('materials', amt(1, 2));
      if (ctx.rng.chance(0.3)) add('wood', 1);
      return '질긴 덩굴을 끊어 감고, 넓은 잎을 한 짐 모았다.';
    },
  },
  {
    id: 'fruit',
    place: 'jungle',
    label: '열매 찾기',
    emoji: '🫐',
    desc: '식량. 모르는 열매는 탈이 날 수도',
    minutes: 120,
    effort: 1,
    run: (ctx, add, amt) => {
      const s = ctx.s;
      add('food', amt(0, 2));
      const safe = hasItem(s, 'encyclopedia') || companions(s).some((m) => m.template === 'hermit');
      if (!safe && ctx.rng.chance(0.12)) {
        addStatus(ctx, player(s), 'poisoning');
        return '이름 모를 붉은 열매를 맛보았다. 달았다. 한 시간 뒤 배가 뒤틀렸다.';
      }
      if (safe && hasItem(s, 'encyclopedia')) markFound(ctx, 'encyclopedia');
      return '덤불 사이에서 먹을 수 있는 열매를 골라 모았다.';
    },
  },
  {
    id: 'spring',
    place: 'jungle',
    label: '샘물 긷기',
    emoji: '💧',
    desc: '물 최대 3 (정글이 메마르면 준다). 정수하지 않으면 탈이 날 수도',
    minutes: 60,
    effort: 1,
    show: (s) => (s.flags.spring ?? 0) > 0,
    run: (ctx, add, _amt, left) => {
      const s = ctx.s;
      add('water', Math.round(bal(s).springWater * left));
      if (s.flags.spring === 1) return pickLine(ctx, 'gather.spring');
      if (hasItem(s, 'purifier')) {
        useItemCharge(ctx, 'purifier');
        return pickLine(ctx, 'gather.spring_dirty');
      }
      if (ctx.rng.chance(0.3)) {
        addStatus(ctx, player(s), 'poisoning');
        return pickLine(ctx, 'gather.spring_sick');
      }
      return '샘물을 길었다. 흙냄새가 조금 난다.';
    },
  },
  // 동굴
  {
    id: 'delve',
    place: 'cave',
    label: '동굴 안쪽 뒤지기',
    emoji: '🔦',
    desc: '자재, 가끔 물건. 불빛이 없으면 다칠 수 있다',
    minutes: 150,
    effort: 1,
    run: (ctx, add, amt) => {
      const s = ctx.s;
      add('materials', amt(1, 3));
      if (noLight(s) && ctx.rng.chance(0.25)) {
        changeGauge({ ...ctx, hurtKind: 'wild' }, player(s), 'health', -5);
        ctx.notes.push('어둠 속에서 머리를 부딪혔다. (손전등·불이 있으면 안전하다)');
      }
      if (hasItem(s, 'flashlight')) markFound(ctx, 'flashlight');
      if (ctx.rng.chance(0.15)) gainItem(ctx, 'random');
      return noLight(s)
        ? '벽을 더듬으며 안으로 들어갔다. 발에 걸리는 것을 닥치는 대로 주웠다.'
        : '불빛을 비추며 안쪽까지 들어갔다. 누군가 두고 간 것 같은 흔적이 있다.';
    },
  },
  {
    id: 'drip',
    place: 'cave',
    label: '물방울 받기',
    emoji: '🫙',
    desc: '물 1, 냄비나 물통이 있으면 2. 앉아서 기다리는 일이라 가볍다. 너무 자주 받으면 마른다',
    minutes: 120,
    effort: 0,
    run: (ctx, add, _amt, left) => {
      const s = ctx.s;
      const vessel = ['pot', 'water_jug', 'clay_pot', 'bamboo_flask'].find((id) => hasItem(s, id));
      add('water', Math.round((1 + (vessel ? 1 : 0)) * left));
      if (vessel) creditItem(ctx, vessel);
      if (vessel === 'bamboo_flask') markFound(ctx, vessel);
      return '종유석 끝에서 떨어지는 물방울을 받았다. 똑, 똑. 동굴 안은 시원하다.';
    },
  },
  // 산 정상
  {
    id: 'deadwood',
    place: 'peak',
    label: '마른 관목 꺾기',
    emoji: '🌾',
    desc: '땔감. 바람에 잘 마른 나무다',
    minutes: 90,
    effort: 1,
    run: (_ctx, add, amt) => {
      add('wood', amt(1, 2));
      return '바위 틈에 바싹 마른 관목을 꺾어 묶었다. 불이 잘 붙겠다.';
    },
  },
  {
    id: 'lookout',
    place: 'peak',
    label: '수평선 살피기',
    emoji: '🔭',
    desc: '지나가는 배를 찾는다. 구조 신호 효과 +1, 멘탈 회복',
    minutes: 60,
    effort: 0,
    run: (ctx) => {
      const s = ctx.s;
      const far = hasItem(s, 'binoculars');
      if (far) markFound(ctx, 'binoculars');
      s.flags.signal = (s.flags.signal ?? 0) + (far ? 2 : 1);
      changeGauge(ctx, player(s), 'mental', 3);
      if (far && ctx.rng.chance(0.2) && !s.flags.laneKnown) {
        s.flags.laneKnown = 1;
        ctx.notes.push('🧭 쌍안경 끝에 같은 방향으로 가는 배가 걸렸다. 큰 배들은 섬의 북쪽을 지난다.');
      }
      if (ctx.rng.chance(0.05) && !s.chains.some((c) => c.id === 'D1')) {
        ctx.notes.push('수평선 끝에 연기 한 줄기가 보였다. 배일까?');
      }
      return s.weather === 'fog'
        ? '안개 속에서 아무것도 보이지 않았다. 그래도 바람은 시원했다.'
        : '섬 전체와 바다가 한눈에 들어온다. 배는 보이지 않지만, 어디로 가야 할지 감이 온다.';
    },
  },
  // 난파선
  {
    id: 'salvage',
    place: 'wreck',
    label: '선체 뜯어내기',
    emoji: '🔩',
    desc: '자재 많이. 힘든 일이다',
    minutes: 150,
    effort: 2,
    run: (ctx, add, amt) => {
      const s = ctx.s;
      add('materials', amt(2, 4));
      if ((s.flags.shark ?? -1) >= s.day && ctx.rng.chance(0.25)) {
        changeGauge({ ...ctx, hurtKind: 'beast' }, player(s), 'health', -10);
        ctx.notes.push('상어 지느러미에 쫓겨 허겁지겁 돌아왔다.');
      }
      return '녹슨 철판과 나무 판자를 지렛대로 뜯어냈다. 손이 쇳물 색이 됐다.';
    },
  },
  {
    id: 'hold',
    place: 'wreck',
    label: '화물칸 뒤지기',
    emoji: '📦',
    desc: '물건을 찾을지도. 물이 찬 곳은 위험하다',
    minutes: 120,
    effort: 1,
    run: (ctx, add) => {
      const s = ctx.s;
      const high = tideName(s.day, s.clock).high;
      if (ctx.rng.chance(high ? 0.12 : 0.22)) {
        gainItem(ctx, 'wreck');
        return high ? '허리까지 찬 물속을 더듬다 상자 하나를 끌어냈다.' : '물이 빠진 화물칸 구석에서 젖은 상자를 찾았다.';
      }
      add('materials', 1);
      if (high && ctx.rng.chance(0.2)) {
        changeGauge({ ...ctx, hurtKind: 'water' }, player(s), 'health', -4);
        ctx.notes.push('밀물에 발이 걸려 철판에 정강이를 긁혔다.');
      }
      return '화물칸을 뒤졌지만 쓸 만한 건 판자 몇 장뿐이었다.';
    },
  },
  // 얕은 바다 (물안경)
  {
    id: 'dive',
    place: 'beach',
    label: '얕은 바다 잠수',
    emoji: '🤿',
    desc: '식량 많이, 가끔 물건. 온몸이 젖는다',
    minutes: 120,
    effort: 2,
    show: (s) => hasItem(s, 'snorkel'),
    block: (s) => (s.weather === 'storm' ? '폭풍 치는 바다에는 들어갈 수 없다' : (s.flags.shark ?? -1) >= s.day ? '상어가 돈다' : undefined),
    run: (ctx, add, amt) => {
      const s = ctx.s;
      creditItem(ctx, 'snorkel');
      add('food', amt(2, 4));
      s.flags.wet = Math.min(100, wetOf(s) + 70);
      changeGauge(ctx, player(s), 'warmth', isWetWeather(s.weather) ? -18 : -8);
      if (ctx.rng.chance(0.12)) {
        gainItem(ctx, 'wreck');
        markFound(ctx, 'snorkel');
        return '바위 틈에서 성게를 따다가, 모래에 반쯤 묻힌 것을 보았다. 숨이 찰 때까지 당겼다.';
      }
      return '숨을 참고 바위 밑을 더듬었다. 전복, 성게, 그리고 나를 본 문어의 놀란 얼굴.';
    },
  },
  {
    id: 'spearfish',
    place: 'beach',
    label: '작살질',
    emoji: '🔱',
    desc: '식량. 물이 얕을수록 잘 맞는다',
    minutes: 90,
    effort: 1,
    show: (s) => hasItem(s, 'spear'),
    run: (ctx, add, amt) => {
      const low = tideName(ctx.s.day, ctx.s.clock).low;
      creditItem(ctx, 'spear');
      add('food', amt(0, 2) + (low ? 1 : 0));
      return low ? '물이 빠진 웅덩이에 갇힌 물고기를 하나씩 찔렀다. 조금 미안했다.' : '허리까지 들어가 물고기보다 조용해지려고 애썼다. 몇 번은 성공했다.';
    },
  },
  // 맹그로브
  {
    id: 'mudcrab',
    place: 'mangrove',
    label: '진흙게·조개 캐기',
    emoji: '🦀',
    desc: '식량 넉넉. 무릎까지 빠지는 진흙이라 조금 젖는다',
    minutes: 120,
    effort: 1,
    run: (ctx, add, amt) => {
      const s = ctx.s;
      add('food', amt(1, 3));
      s.flags.wet = Math.min(100, wetOf(s) + 18);
      if (!hasItem(s, 'boots') && ctx.rng.chance(0.1)) {
        changeGauge(ctx, player(s), 'health', -5);
        ctx.notes.push('진흙 속 뿌리에 발바닥을 찔렸다. (등산화가 있으면 안전하다)');
      }
      return '뿌리 사이 진흙에 팔을 넣었다. 먼저 무는 쪽이 게, 먼저 놀라는 쪽이 나였다.';
    },
  },
  {
    id: 'claydig',
    place: 'mangrove',
    label: '찰흙 파기',
    emoji: '🟤',
    desc: '찰흙. 그릇과 화덕의 재료',
    minutes: 90,
    effort: 1,
    run: (ctx) => {
      gainMats(ctx, 'clay', ctx.rng.int(1, 2) + (hasItem(ctx.s, 'shovel') ? 1 : 0));
      return '물길 옆 회색 진흙을 떴다. 주무르니 손자국이 그대로 남는다. 좋은 흙이다.';
    },
  },
  // 폭포
  {
    id: 'fallwater',
    place: 'falls',
    label: '단물 긷기',
    emoji: '💧',
    desc: '물 1, 냄비·물통 같은 그릇이 있으면 더. 마르지 않는다. 물안개에 젖는다',
    minutes: 60,
    effort: 1,
    run: (ctx, add) => {
      const s = ctx.s;
      // 물은 마르지 않지만, 담아 올 그릇이 없으면 손바닥만큼이다. 무더위에는 물줄기도 가늘어진다
      const vessel = hasItem(s, 'water_jug') ? 2 : ['pot', 'clay_pot', 'bamboo_flask', 'thermos'].some((id) => hasItem(s, id)) ? 1 : 0;
      if (hasItem(s, 'bamboo_flask')) markFound(ctx, 'bamboo_flask');
      const dry = seasonOf(s) === 'dry' && (s.flags.dryDays ?? 0) >= 4 ? 1 : 0;
      add('water', Math.max(1, 1 + vessel - dry));
      s.flags.wet = Math.min(100, wetOf(s) + 12);
      return '바위를 타고 떨어지는 물을 받았다. 차갑고 달다. 이 섬에서 제일 정직한 물이다.';
    },
  },
  {
    id: 'wash',
    place: 'falls',
    label: '몸 씻기',
    emoji: '🚿',
    desc: '멘탈 +8. 더운 날이면 몸이 식고, 추운 날이면 떨린다',
    minutes: 45,
    effort: 0,
    block: (s) => (s.today.includes('wash') ? '오늘은 이미 씻었다' : undefined),
    run: (ctx) => {
      const s = ctx.s;
      s.today.push('wash');
      s.flags.wet = Math.min(100, wetOf(s) + 55);
      const hot = s.weather === 'hot' || s.weather === 'sunny';
      changeGauge(ctx, player(s), 'mental', hot ? 10 : 6);
      changeGauge(ctx, player(s), 'warmth', hot ? -6 : -20);
      if (hot) coolDown(ctx);
      return hot ? '물줄기 아래 서서 비명을 질렀다. 즐거운 비명이었다. 묵은 때와 묵은 걱정이 같이 흘러갔다.' : '씻기는 씻었다. 이가 부딪치는 소리가 폭포 소리보다 컸다.';
    },
  },
  {
    id: 'streamfish',
    place: 'falls',
    label: '소(沼)에서 물고기 몰기',
    emoji: '🐟',
    desc: '식량. 물이 차서 젖는다',
    minutes: 90,
    effort: 1,
    run: (ctx, add, amt) => {
      const s = ctx.s;
      if (hasItem(s, 'net')) markFound(ctx, 'net');
      add('food', amt(0, 2) + (hasItem(s, 'net') || hasItem(s, 'spear') ? 1 : 0));
      s.flags.wet = Math.min(100, wetOf(s) + 35);
      return '돌로 물길을 막고 물고기를 구석으로 몰았다. 민물고기는 바닷고기보다 눈치가 빠르다.';
    },
  },
  // 대나무숲
  {
    id: 'culm',
    place: 'bamboo',
    label: '대나무 베기',
    emoji: '🎋',
    desc: '대나무, 땔감·자재 조금. 날붙이가 있으면 더',
    minutes: 120,
    effort: 2,
    run: (ctx, add, amt, left) => {
      const s = ctx.s;
      const blade = hasItem(s, 'axe') || hasItem(s, 'knife');
      gainMats(ctx, 'bamboo', Math.max(1, Math.round((blade ? ctx.rng.int(2, 3) : 1) * Math.max(0.5, left))));
      add('wood', amt(0, 1) + (hasItem(s, 'axe') ? 1 : 0));
      add('materials', blade ? amt(0, 2) : amt(0, 1));
      return blade ? '마디 위를 비스듬히 쳤다. 푸른 장대가 우수수 소리를 내며 누웠다.' : '쓰러진 마른 대만 골라 주웠다. 산 대나무는 맨손을 비웃는다.';
    },
  },
  {
    id: 'shoots',
    place: 'bamboo',
    label: '죽순 캐기',
    emoji: '🌱',
    desc: '식량. 비 온 뒤에 더 많이 솟는다',
    minutes: 90,
    effort: 1,
    run: (ctx, add, amt) => {
      const s = ctx.s;
      const afterRain = (s.flags.dryDays ?? 0) <= 1;
      add('food', amt(0, 2) + (afterRain ? 1 : 0) + (hasItem(s, 'shovel') ? 1 : 0));
      return afterRain ? '비를 먹고 밤새 한 뼘씩 자란 죽순이 낙엽을 밀어 올리고 있다.' : '낙엽을 헤쳐 죽순 끝을 찾았다. 질기지만 씹을수록 달다.';
    },
  },
  {
    id: 'tap',
    place: 'bamboo',
    label: '송진 긁기',
    emoji: '🫙',
    desc: '송진. 방수와 불붙이기, 등대 기름에 쓴다',
    minutes: 75,
    effort: 1,
    run: (ctx) => {
      gainMats(ctx, 'resin', ctx.rng.int(1, 2));
      return '숲 가장자리 소나무의 상처에서 굳은 송진을 긁었다. 손가락이 하루 종일 붙었다 떨어졌다.';
    },
  },
  // 등대 곶
  {
    id: 'rockpool',
    place: 'lighthouse',
    label: '조수 웅덩이 뒤지기',
    emoji: '🐚',
    desc: '식량·조개껍데기. 썰물 때 더',
    minutes: 90,
    effort: 1,
    run: (ctx, add, amt) => {
      const low = tideName(ctx.s.day, ctx.s.clock).low;
      add('food', amt(0, 2) + (low ? 1 : 0));
      gainMats(ctx, 'shell', ctx.rng.int(0, 1) + (low ? 1 : 0));
      return '웅덩이마다 작은 바다가 갇혀 있다. 성게와 거북손, 그리고 나를 노려보는 작은 게.';
    },
  },
  {
    id: 'logbook',
    place: 'lighthouse',
    label: '등대지기의 일지 읽기',
    emoji: '📖',
    desc: '배가 지나는 길과 시간을 알아낸다. 신호 +1, 멘탈 회복',
    minutes: 60,
    effort: 0,
    block: (s) => ((s.flags.laneKnown ?? 0) > 0 ? '이미 다 읽었다' : undefined),
    run: (ctx) => {
      const s = ctx.s;
      s.flags.logPages = (s.flags.logPages ?? 0) + 1;
      s.flags.signal = (s.flags.signal ?? 0) + 1;
      changeGauge(ctx, player(s), 'mental', 4);
      if (s.flags.logPages >= 2) {
        s.flags.laneKnown = 1;
        ctx.notes.push('🧭 뱃길을 알아냈다: 큰 배들은 섬의 북쪽, 사흘에 한 번 새벽에 지난다. 배를 띄운다면 그쪽이다.');
        s.moments.push({ day: s.day, text: '등대지기의 일지에서 뱃길을 알아냈다', good: true });
        return '마지막 장에 지도가 접혀 있었다. 손글씨로 그은 선 하나가 섬의 북쪽을 지나간다.';
      }
      return '눅눅한 일지에 날짜와 배 이름이 빼곡하다. "오늘도 아무도 들르지 않음." 그 줄만 이천 번쯤 있다.';
    },
  },
];

function gainMats(ctx: Ctx, id: MatId, n: number): void {
  if (n > 0) applyEffects(ctx, [{ mat: id, count: n }]);
}

const TASK_MAP = Object.fromEntries(TASKS.map((t) => [t.id, t]));

/** 이 구역에서 채집한 정도 → 남은 수확 배율. 밤사이 조금씩 다시 자란다 (BALANCE.harvestRegrow) */
const HARVEST_WORD = ['넉넉함', '조금 줄었음', '많이 줄었음', '거의 없음', '바닥남'];

export function harvestRatio(s: RunState, z: ZoneId): number {
  const table: readonly number[] = BALANCE.harvestLeft;
  const picked = Math.min(s.flags[`hv_${z}`] ?? 0, table.length - 1);
  const i = Math.floor(picked);
  const next = table[Math.min(i + 1, table.length - 1)];
  return table[i] + (next - table[i]) * (picked - i);
}

export function harvestLeft(s: RunState, z: ZoneId): string {
  return HARVEST_WORD[Math.min(Math.round(s.flags[`hv_${z}`] ?? 0), HARVEST_WORD.length - 1)];
}

/** 동료 일손: 캠프에 남은 동료들이 같은 시간 동안 보태는 몫 */
function helperLabor(s: RunState): number {
  let labor = 0;
  for (const m of companions(s)) {
    if ((s.jobs?.[m.id] ?? 'help') !== 'help') continue;
    if (m.trait === 'lazy' && !s.rules.includes('work')) continue;
    labor += m.trait === 'diligent' ? 2 : 1;
    if (m.template === 'hermit') labor += 1;
  }
  return labor;
}

// ─────────────── 목록 ───────────────

function opt(o: Omit<ActionOption, 'effort'> & { effort?: Effort }): ActionOption {
  return { effort: 1, ...o, label: fixJosa(o.label), desc: o.desc && fixJosa(o.desc), disabled: o.disabled && fixJosa(o.disabled) };
}

const COST_NAME: Record<string, string> = { water: '물', food: '식량', ramen: '컵라면', rice: '쌀', wood: '땔감', materials: '자재', gold: '금화' };
function costText(cost: Partial<Record<string, number>> | undefined): string {
  return Object.entries(cost ?? {}).map(([k, v]) => `${COST_NAME[k] ?? k} ${v}`).join(', ');
}

/** 사람들: 이야기하고, 의심하고, 내보내거나, 떠난다 */
function peopleOptions(s: RunState): ActionOption[] {
  const out: ActionOption[] = [];
  const mates = companions(s);
  if (!mates.length) return out;
  for (const m of mates) {
    out.push(
      opt({
        kind: 'people',
        arg: `talk:${m.id}`,
        emoji: '🗣️',
        label: `${m.name}와(과) 단둘이 이야기`,
        desc: '신뢰 +7, 리더십 +1. 어떤 사람인지 조금 알게 된다',
        minutes: 45,
        effort: 0,
        disabled: s.today.includes(`talk:${m.id}`) ? '오늘은 이미 이야기했다' : undefined,
      }),
    );
    if (s.day >= 4 && !m.cleared && (!m.spy || m.spy === 'hidden')) {
      out.push(
        opt({
          kind: 'people',
          arg: `watch:${m.id}`,
          emoji: '👀',
          label: `${m.name}의 뒤를 밟는다`,
          desc: `무엇을 하고 다니는지 몰래 본다. 들키면 신뢰를 잃는다${m.suspect ? ' · 이미 수상한 구석이 있다' : ''}`,
          minutes: 90,
          effort: 1,
          disabled: s.today.includes('watch') ? '오늘은 더 따라다니면 들킨다' : undefined,
        }),
      );
    }
  }
  if (s.people.length >= 3) {
    for (const m of mates) {
      if (m.spy === 'turned') continue;
      const info = expelInfo(s, m);
      const moods = info.voters.map((v) => `${v.person.name} ${v.mood}`).join(' · ');
      out.push(
        opt({
          kind: 'people',
          arg: `expel:${m.id}`,
          emoji: '🚪',
          label: `추방 회의: ${m.name}`,
          desc: `명분: ${EVIDENCE_NAME[info.evidence]} · 필요한 리더십 ${info.need}${info.block ? '' : ` · ${moods}`}`,
          minutes: 60,
          effort: 0,
          odds: info.block ? undefined : { chance: info.chance, verbal: verbalChance(info.chance) },
          confirm: info.evidence === 'none' ? '명분 없는 추방이다. 남은 사람들이 나를 두려워하게 된다.' : '투표에 부친다. 부결되면 리더십과 신뢰를 크게 잃는다.',
          disabled: info.block ?? ((s.flags.expelAt ?? -9) >= s.day - 1 ? '어제오늘은 다들 회의에 지쳤다' : undefined),
        }),
      );
    }
  }
  if (!leaderIsMe(s)) {
    const lead = leadershipOf(s);
    out.push(
      opt({
        kind: 'people',
        arg: 'campaign',
        emoji: '🚩',
        label: '리더 자리를 되찾는다',
        desc: `지금 무리는 ${leaderOf(s).name}이(가) 이끈다. 다시 투표하자고 한다`,
        minutes: 60,
        effort: 0,
        disabled:
          lead < BALANCE.campaignNeed
            ? `리더십 ${BALANCE.campaignNeed} 필요 (지금 ${Math.round(lead)})`
            : (s.flags.campaignAt ?? -9) > s.day - 3
              ? '며칠은 지나야 다시 말을 꺼낼 수 있다'
              : undefined,
      }),
    );
  }
  if (spyOf(s, ['known', 'exposed']) || s.arcs?.raid) {
    out.push(
      opt({
        kind: 'people',
        arg: 'leave',
        emoji: '🌙',
        label: '오늘 밤 몰래 떠날 채비',
        desc: '저녁에 캠프를 버리고 떠날지 고른다. 시설과 다 들 수 없는 물자는 두고 가야 한다',
        minutes: 45,
        effort: 0,
        disabled: s.eveningQueue.includes('S8') || s.chains.some((c) => c.id === 'S8') ? '이미 짐을 싸 두었다' : undefined,
      }),
    );
  }
  return out;
}

export function listActions(s: RunState): ActionGroup[] {
  const ctx = makeCtx(clone(s));
  const groups: ActionGroup[] = [];
  const here = s.loc;
  const p = player(s);
  const sprained = (s.flags.sprain ?? -1) >= s.day;
  const heat = p.statuses.some((st) => st.id === 'heatstroke');
  const late = s.clock >= s.dayEnd;

  // 여기서 할 일
  const local: ActionOption[] = [];
  if (here !== 'camp') {
    const expedition = expeditionAt(s, here);
    local.push(
      opt({
        kind: 'survey',
        emoji: '👀',
        label: `${PLACE_NAMES[here]} 둘러보기`,
        desc: expedition ? '탐험 기록 · ' + expedition.title + '의 단서를 찾는다.' : '구석구석 살핀다. 이곳에서만 일어나는 일을 만나기 쉽다',
        minutes: 60,
        effort: 1,
      }),
    );
    for (const t of TASKS) {
      if (t.place !== here || (t.show && !t.show(s))) continue;
      const mat = taskMatHint(t.id);
      local.push(
        opt({
          kind: 'task',
          arg: t.id,
          emoji: t.emoji,
          label: t.label,
          desc: `${t.desc}${mat ? ` · ${mat}도 챙긴다` : ''}`,
          minutes: t.minutes,
          effort: t.effort,
          warn: ['coconut', 'drip', 'spring'].includes(t.id) && harvestRatio(s, t.place) < 0.5
            ? '여긴 많이 훑었다. 물을 못 얻을 수도 있다.' : undefined,
          disabled: t.block?.(s),
        }),
      );
    }
  }
  if (here === 'beach') {
    if (hasItem(s, 'fishing_rod')) {
      local.push(
        opt({
          kind: 'fish',
          emoji: '🎣',
          label: '낚시',
          desc: '물고기 0~5마리. 앉아서 기다리는 일. 해변을 많이 훑으면 덜 잡힌다',
          minutes: 120,
          effort: 0,
          disabled: (s.flags.oil ?? -1) >= s.day ? '기름띠 때문에 물고기가 없다' : undefined,
        }),
      );
    }
    if (hasItem(s, 'shovel')) local.push(opt({ kind: 'dig', emoji: '⛏️', label: '모래 파기', desc: '무작위 발견물', minutes: 90, effort: 2 }));
    const boat = boatKind(s);
    if (boat) {
      const need = s.people.length * BALANCE.seaLegs;
      const supplied = s.res.water >= need && s.res.food + s.res.ramen >= need;
      const chance = voyageEstimate(s);
      local.push(
        opt({
          kind: 'voyage',
          emoji: '⛵',
          label: `${BOAT_NAME[boat]} 출항일 잡기 (내일 새벽)`,
          desc: `물·식량 각 ${need} 이상 권장${supplied ? ' (충분)' : ' (부족!)'} · 준비 ${s.arcs?.voyage?.done.length ?? 0}/${content.arcMap.voyage.prep.length}`,
          odds: { chance, verbal: verbalChance(chance) },
          confirm: '오늘 밤이 섬에서의 마지막 밤이 된다. 바다에서는 며칠을 버텨야 한다.',
          minutes: 30,
          disabled: s.chains.some((c) => c.id === 'V1') ? '내일 새벽 떠나기로 했다' : voyageBlock(s),
        }),
      );
    }
  }
  if (here !== 'camp') {
    local.push(
      opt({
        kind: 'rest',
        arg: 'shade',
        emoji: '🌴',
        label: '그늘에서 숨 돌리기',
        desc: `체력 +${Math.round(2 * restScale(s))}, 멘탈 +${Math.round(restScale(s))}. 더운 날 쓰러지지 않으려면`,
        minutes: 30,
        effort: 0,
      }),
    );
  }
  if (local.length) {
    groups.push({
      kind: 'local',
      label: here === 'camp' ? '캠프' : PLACE_NAMES[here],
      emoji: PLACE_EMOJI[here],
      note: here === 'camp' ? undefined : `남은 수확: ${harvestLeft(s, here as ZoneId)} — 같은 곳만 훑으면 수확이 줄고, 쉬게 두면 밤마다 다시 찬다.`,
      options: local,
    });
  }

  // 몸 챙기기: 아침 배급과 별개로, 일하다 목마르면 그 자리에서 마신다
  const body: ActionOption[] = [];
  const food = s.res.food + s.res.ramen;
  body.push(
    opt({
      kind: 'consume',
      arg: 'water',
      emoji: '🥤',
      label: '물 마시기',
      desc: `물 1 → ${gainText('수분', p.thirst, bal(s).waterRestore)} (남은 물 ${s.res.water})`,
      minutes: 5,
      effort: 0,
      disabled: s.res.water <= 0 ? '물이 없다' : p.thirst >= 85 ? '아직 목마르지 않다' : undefined,
    }),
    opt({
      kind: 'consume',
      arg: 'food',
      emoji: '🍙',
      label: '요기하기',
      desc: `식량 1 → ${gainText('배부름', p.hunger, bal(s).foodRestore + (s.job === 'chef' ? 10 : 0))} (남은 식량 ${food})`,
      minutes: 15,
      effort: 0,
      disabled: food <= 0 ? '먹을 게 없다' : p.hunger >= 85 ? '아직 배고프지 않다' : undefined,
    }),
  );

  if (canFire(s, here) && (wetOf(s) >= 15 || warmthOf(p) < 70)) {
    body.push(
      opt({
        kind: 'rest',
        arg: 'fire',
        emoji: '🔥',
        label: '불 쬐며 몸 말리기',
        desc: `땔감 1 → 옷이 마르고 체온 +32 (지금 체온 ${Math.round(warmthOf(p))}${wetOf(s) >= 15 ? `, 젖음 ${Math.round(wetOf(s))}` : ''})`,
        minutes: 45,
        effort: 0,
      }),
    );
  }

  // 요리: 불이 있으면 어디서든. 따로 탭을 두지 않고 '먹고 마시기'에 함께 둔다.
  // 불이 없으면 못 만드는 요리를 늘어놓지 않는다: 왜 못 하는지 한 줄만 적는다
  const cooking = cookOptions(ctx);
  const cookFireNow = cookFire(s);
  const cookNote = !cooking.length
    ? undefined
    : 'block' in cookFireNow
      ? `🍳 ${cookFireNow.block}: 라면도 쌀도 불이 있어야 해 먹는다.`
      : `🍳 ${{ fire: '모닥불', stove: '화덕', burner: '버너' }[cookFireNow.kind]}로 해 먹는다${potId(s) ? '' : ' (냄비가 없어 구이와 찜만)'}. 저녁에 먹은 뜨거운 음식은 밤까지 몸을 데운다. 해 본 요리 ${s.dishes?.length ?? 0}가지.`;
  if (!('block' in cookFireNow)) body.push(...cooking);

  // 잠자리: 이곳에서 밤을 보낸다
  if (BED_PLACES.includes(here) && (s.clock >= 16 * 60 || isWetWeather(s.weather))) {
    const f = nightForecast(s, here);
    const at = nightForecast(s, 'camp');
    const why = fireBlock(s, here);
    groups.push({
      kind: 'sleep',
      label: '잠자리',
      emoji: '🌙',
      note: `🌙 오늘 밤 여기서 자면 온기 ${f.warm} (${f.word}), 캠프(${at.bed.name})로 돌아가면 ${at.warm} (${at.word}).`,
      options: [
        opt({
          kind: 'sleep',
          arg: here,
          emoji: '🌙',
          label: `${f.bed.name}에서 밤을 보낸다`,
          desc: `${f.fire ? '땔감 1로 불을 피운다' : `불 없이 잔다 (${why ?? ''})`}. 내일은 여기서 시작한다. 캠프를 비우면 식량을 털릴 수 있다`,
          minutes: 10,
          effort: 0,
          better: betterBed(s, here),
        }),
      ],
    });
  }

  // 캠프 일
  if (here === 'camp') {
    const camp: ActionOption[] = [];
    const rest = restScale(s);
    const tired = rest < 1 ? ' (오늘 이미 쉬어서 효과가 준다)' : '';
    camp.push(
      opt({ kind: 'rest', arg: 'nap', emoji: '💤', label: '낮잠', desc: `체력 +${Math.round(5 * rest)}, 멘탈 +${Math.round(3 * rest)} · 피로가 풀린다${tired}`, minutes: 60, effort: 0 }),
      opt({
        kind: 'rest',
        arg: 'long',
        emoji: '😴',
        label: '푹 쉬기',
        desc: `체력 +${Math.round(bal(s).restHeal * rest)}, 멘탈 +${Math.round(BALANCE.restMental * rest)} · 피로가 많이 풀린다${tired}. 일사병이 낫는다${p.statuses.some((st) => st.id === 'infection') ? ` · 감염 회복 ${Math.round(BALANCE.restInfectionCure * 100)}%` : ''}`,
        minutes: 180,
        effort: 0,
      }),
    );
    // 구급상자가 없어도 상처는 돌볼 수 있다: 매일 씻어 주면 덧나지 않고, 시간이 지나면 아문다
    if (p.statuses.some((st) => st.id === 'injury')) {
      camp.push(
        opt({
          kind: 'rest',
          arg: 'tend',
          emoji: '🩹',
          label: '상처 씻고 동여매기',
          desc: `물 1. 매일 깨끗이 돌보면 덧나지 않는다 · 부상 회복 ${Math.round(BALANCE.tendCure * 100)}%`,
          minutes: 45,
          effort: 0,
          disabled: s.today.includes('tend') ? '오늘은 이미 붕대를 갈았다' : s.res.water < 1 ? '씻을 물이 없다' : undefined,
        }),
      );
    }
    if (potId(s) && (hasFireSource(s) || s.facilities.includes('campfire') || s.facilities.includes('stove'))) {
      const noFire = isWetWeather(s.weather) ? fireBlock(s, 'camp') : undefined;
      camp.push(opt({ kind: 'distill', emoji: '⚗️', label: '바닷물 끓여 증류', desc: `땔감 1 → 물 ${bal(s).distillWater}`, minutes: 60, effort: 0, disabled: s.res.wood < 1 ? '땔감 부족' : noFire }));
    }
    {
      const stock = INGREDIENT_IDS.reduce((n, g) => n + (g === 'wood' ? 0 : ingredientCount(s, g)), 0);
      camp.push(
        opt({
          kind: 'craft',
          emoji: '🔩',
          label: '작업대에서 만들어 보기',
          desc: stock
            ? `주워 온 재료(${stock}개)와 땔감을 이리저리 맞춰 본다. 맞으면 도구가 되고, 틀리면 재료 하나를 망친다`
            : '아직 쓸 만한 재료가 없다. 섬 곳곳에서 일하다 보면 섬유·덩굴·돌 같은 게 손에 들어온다',
          minutes: CRAFT_MINUTES,
          effort: 0,
          disabled: stock + s.res.wood < 2 ? '재료가 없다' : undefined,
        }),
      );
    }
    // 공동체 규칙 회의는 '사람들'에 둔다 (캠프 일의 낮잠과 섞이지 않게)
    const meetings: ActionOption[] = [];
    if (s.people.length >= 3) {
      for (const r of content.rules) {
        if (s.rules.includes(r.id)) continue;
        meetings.push(
          opt({
            kind: 'rule',
            arg: r.id,
            emoji: '📜',
            label: `회의: ${r.name}`,
            desc: r.desc,
            minutes: 60,
            effort: 0,
            disabled: leaderIsMe(s) || s.rules.includes('vote') ? undefined : `지금 무리는 ${leaderOf(s).name}이(가) 이끈다`,
          }),
        );
      }
    }
    const campGroup: ActionGroup = { kind: 'camp', label: '캠프 일', emoji: '🏕️', options: camp };
    groups.push(campGroup);

    const people = [...peopleOptions(s), ...meetings];
    if (people.length) groups.push({ kind: 'people', label: '사람들', emoji: '🤝', options: people });

    // 해 질 녘 캠프: 모닥불 가에서 보내는 저녁
    if (s.clock >= SUNSET - 60) {
      const night: ActionOption[] = [];
      const fire = s.facilities.includes('campfire');
      const wet = s.weather === 'rain' || s.weather === 'storm';
      if (companions(s).length) {
        night.push(
          opt({
            kind: 'night',
            arg: 'talk',
            emoji: '🗣️',
            label: fire ? '모닥불 가에서 이야기' : '어둠 속에서 이야기',
            desc: '모두 멘탈 +4, 신뢰 +3. 서로의 사정을 조금 알게 된다',
            minutes: 60,
            effort: 0,
          }),
        );
      }
      if (canFire(s, 'camp')) {
        const f = nightForecast(s, 'camp');
        night.push(
          opt({
            kind: 'night',
            arg: 'stoke',
            emoji: '🔥',
            label: '밤새 탈 장작 넣기',
            desc: `땔감 2 → 오늘 밤 온기 +8 (지금 ${f.warm}, ${f.word})`,
            minutes: 15,
            effort: 0,
            disabled: (s.flags.stoke ?? -1) === s.day ? '이미 넉넉히 넣었다' : s.res.wood < 3 ? '땔감 부족' : undefined,
          }),
        );
      }
      if (s.arcs?.beacon) {
        night.push(
          opt({
            kind: 'night',
            arg: 'beacon',
            emoji: '🗼',
            label: '봉화 당번 서기',
            desc: `땔감 ${BALANCE.beaconWood} → 밤바다에 빛을 보낸다 (발견 ${Math.round(s.flags.beaconSeen ?? 0)}/100)`,
            minutes: 75,
            effort: 1,
            disabled:
              (s.flags.beaconLit ?? -1) === s.day
                ? '오늘 밤 봉화는 이미 타고 있다'
                : s.res.wood < BALANCE.beaconWood
                  ? '땔감 부족'
                  : s.weather === 'storm'
                    ? '이 바람에는 불이 서지 않는다'
                    : undefined,
          }),
        );
      }
      if (hasItem(s, 'thermos') && canFire(s, 'camp') && potId(s)) {
        night.push(
          opt({
            kind: 'night',
            arg: 'thermos',
            emoji: '🍵',
            label: '보온병 채우기',
            desc: '물 1·땔감 1 → 뜨거운 물 3잔. 가방에서 꺼내 마신다',
            minutes: 15,
            effort: 0,
            disabled: s.res.water < 1 ? '물이 없다' : s.res.wood < 1 ? '땔감 부족' : (s.flags.thermos ?? 0) >= 3 ? '가득 차 있다' : undefined,
          }),
        );
      }
      night.push(
        opt({
          kind: 'night',
          arg: 'stars',
          emoji: '✨',
          label: '별 보기',
          desc: '멘탈 +4. 맑은 밤에만',
          minutes: 30,
          effort: 0,
          disabled: wet || s.weather === 'fog' || s.weather === 'cloudy' ? '하늘이 가렸다' : undefined,
        }),
      );
      // 저녁 탭을 따로 두지 않는다: 해 질 녘에는 캠프 일 탭이 '저녁'이 되어 맨 앞에 온다
      campGroup.options = [...night, ...camp];
      campGroup.label = '저녁';
      campGroup.emoji = '🌙';
      campGroup.note = '🌙 해 질 녘. 모닥불 가에서 저녁을 보낸다. 낮잠·작업대 같은 캠프 일도 여기서 한다.';
      groups.splice(groups.indexOf(campGroup), 1);
      groups.unshift(campGroup);
    }

    // 건설
    const build: ActionOption[] = [];
    for (const f of content.facilities) {
      if (s.facilities.includes(f.id)) continue;
      const progress = s.buildProgress[f.id] ?? 0;
      const costText = [
        ...Object.entries(f.cost).map(([k, v]) => `${k === 'wood' ? '땔감' : k === 'materials' ? '자재' : k} ${v}`),
        ...Object.entries(f.mats ?? {}).map(([k, v]) => `${content.matMap[k]?.name ?? k} ${v}`),
      ].join(', ');
      const minutes = f.minutes ?? BUILD_MINUTES;
      const o = opt({
        kind: 'build',
        arg: f.id,
        emoji: f.emoji,
        label: progress > 0 ? `${f.name} (${progress}/${f.work})` : f.name,
        desc: `${f.desc}${progress > 0 ? '' : ` · 비용: ${costText}`} · 작업 ${f.work}번`,
        minutes,
        effort: 2,
        stage: f.stage,
      });
      const gate = stageOpen(s, f);
      if (gate) {
        o.disabled = gate;
        o.folded = true;
      } else if (f.requires && !evalCond(ctx, f.requires)) {
        o.disabled = f.reqText ?? '조건 부족';
        o.folded = true;
      } else if (progress === 0) {
        // 자원만 모자란 시설은 접지 않는다 (무엇을 모아야 하는지 보이게)
        for (const [k, v] of Object.entries(f.cost)) {
          if ((s.res as Record<string, number>)[k] < (v ?? 0)) o.disabled = `비용 부족 (${costText})`;
        }
        for (const [k, v] of Object.entries(f.mats ?? {})) if ((s.mats?.[k as MatId] ?? 0) < (v ?? 0)) o.disabled = `비용 부족 (${costText})`;
      }
      // 나무 비비기는 손을 깐다: 과로와 따로 체력 -3 (예고에 적어 둔다)
      if (!o.disabled && f.id === 'campfire' && !hasFireSource(s))
        o.desc += (s.flags.fireByHand ?? 0) > 0 ? ' · 불씨 없음: 나무를 비빈다 (한 번 해 본 손이라 70%)' : ' · 불씨 없음: 나무를 비벼야 한다 (낮은 확률, 손이 까져 체력 -3)';
      if (!o.disabled && f.id === 'garden') o.desc += ' · 완성하면 가방의 씨앗을 심는다';
      build.push(o);
    }
    // 짓는 중 → 지을 수 있음 → 자원 부족 → 접어 둘 것
    const rank = (o: ActionOption) => (o.folded ? 3 : o.disabled ? 2 : (s.buildProgress[o.arg as FacilityId] ?? 0) > 0 ? 0 : 1);
    build.sort((a, b) => rank(a) - rank(b) || (a.stage ?? 0) - (b.stage ?? 0));
    groups.push({ kind: 'build', label: '건설', emoji: '🔨', options: build });
  }

  // 결말 준비: 열려 있는 국면의 준비 중 지금 이 자리에서 할 수 있는 것
  const prep: ActionOption[] = [];
  for (const { def, run } of activeArcs(s)) {
    for (const p2 of def.prep) {
      if (p2.place !== here || run.done.includes(p2.id)) continue;
      if (p2.need && !evalCond(ctx, p2.need)) continue;
      const lack =
        Object.entries(p2.cost ?? {}).find(([k, v]) => (s.res as Record<string, number>)[k] < (v ?? 0)) ??
        Object.entries(p2.mats ?? {}).find(([k, v]) => (s.mats?.[k as MatId] ?? 0) < (v ?? 0));
      const cost = [costText(p2.cost), ...Object.entries(p2.mats ?? {}).map(([k, v]) => `${content.matMap[k]?.name ?? k} ${v}`)].filter(Boolean).join(', ');
      prep.push(
        opt({
          kind: 'prep',
          arg: `${def.id}.${p2.id}`,
          emoji: p2.emoji,
          label: p2.label,
          desc: `${def.name} · ${p2.desc}${cost ? ` · 비용: ${cost}` : ''}`,
          minutes: p2.minutes,
          effort: p2.effort,
          disabled: lack ? `비용 부족 (${cost})` : undefined,
        }),
      );
    }
  }
  if (prep.length) groups.unshift({ kind: 'prep', label: '준비', emoji: '🎯', options: prep });

  // 신호: 어디서 할 수 있는지가 다르다
  const signal: ActionOption[] = [];
  const fog = s.weather === 'fog';
  const coast = here === 'beach' || here === 'peak' || here === 'wreck' || here === 'lighthouse';
  if (here === 'camp' && s.facilities.includes('campfire')) {
    signal.push(opt({ kind: 'signal', arg: 'smoke', emoji: '💨', label: '연기 신호', desc: '땔감 2 · 신호 세기 +2. 젖은 잎을 얹어 검은 연기를 올린다', minutes: 60, effort: 1, disabled: s.res.wood < 2 ? '땔감 부족' : undefined }));
  }
  if (coast && hasItem(s, 'mirror')) {
    signal.push(opt({ kind: 'signal', arg: 'mirror', emoji: '🪞', label: '손거울 반사', desc: `신호 세기 +${here === 'peak' ? 2 : 1}. 탁 트인 곳에서 햇빛을 튕긴다`, minutes: 30, effort: 0, disabled: s.weather !== 'sunny' ? '맑은 날에만' : undefined }));
  }
  if (here === 'beach' && (s.flags.bottles ?? 0) > 0) {
    signal.push(opt({ kind: 'signal', arg: 'bottle', emoji: '🍾', label: `편지병 띄우기 (빈 병 ${s.flags.bottles})`, desc: '빈 병 1 · 아주 낮은 확률로 며칠 뒤 누군가에게 닿는다', minutes: 15, effort: 0 }));
  }
  if (coast && hasItem(s, 'flashlight')) {
    signal.push(opt({ kind: 'signal', arg: 'flashlight', emoji: '🔦', label: '손전등 모스 부호', desc: `배터리 1 · 신호 세기 +${isDark(s.clock) || s.clock >= 17 * 60 ? 2 : 1}. 어두울수록 멀리 보인다`, minutes: 30, effort: 0 }));
  }
  if ((here === 'camp' || here === 'peak') && hasItem(s, 'radio')) {
    signal.push(opt({ kind: 'signal', arg: 'radio', emoji: '📻', label: '무전 시도', desc: `${here === 'peak' ? '높은 곳이라 잘 잡힌다. ' : ''}${s.day < 5 ? '아직 너무 멀다. 5일째부터 교신이 닿는다' : '오늘 저녁 무전 사건이 열린다 (배터리는 사건에서 쓴다)'}`, minutes: 45, effort: 0 }));
  }
  if (here === 'peak' && hasItem(s, 'smartphone') && hasItem(s, 'solar_charger')) {
    signal.push(opt({ kind: 'signal', arg: 'phone', emoji: '📱', label: '휴대폰 신호 잡기', desc: '40% 확률로 신호가 뜬다. 섬에서 가장 높은 곳이다', minutes: 45, effort: 0 }));
  }
  if (coast && hasItem(s, 'firework')) {
    const night = s.clock >= 17 * 60;
    signal.push(opt({ kind: 'signal', arg: 'firework', emoji: '🎇', label: '폭죽 쏘기', desc: `폭죽 1 · 신호 세기 +${night ? 4 : 2}. 어두울수록 멀리 보인다`, minutes: 20, effort: 0 }));
  }
  if (here === 'camp' && hasItem(s, 'pot')) signal.push(opt({ kind: 'signal', arg: 'pot', emoji: '🍲', label: '냄비 두드리기', desc: '신호 세기 +1', minutes: 20, effort: 0 }));
  if (coast) signal.push(opt({ kind: 'signal', arg: 'shout', emoji: '📢', label: '바다에 소리치기', desc: '멘탈 +2. 신호로는 소용없지만 속은 시원하다', minutes: 10, effort: 0 }));
  if (fog) for (const o of signal) o.disabled ??= '안개 때문에 소용없다';
  if (signal.length) {
    const power = s.flags.signal ?? 0;
    groups.push({
      kind: 'signal',
      label: '신호',
      emoji: '📡',
      note: `신호 세기 ${power} — 높을수록 배·비행기가 잘 나타난다 (구조 사건 +${power * 30}%). 밤마다 1씩 약해진다. · 🧭 수색 단서 ${Math.min(3, s.flags.rescueLead ?? 0)}/3 — 배·비행기에 신호가 닿을 때마다 쌓이고, 셋이 모이면(신호탑·켜진 등대·25일째 이후면 둘) 구조가 오는 국면이 열린다.`,
      options: signal,
    });
  }

  // 길 개척: 바로 옆의 미지 구역으로
  const explore: ActionOption[] = [];
  for (const { to, trail } of neighbors(here)) {
    if (to === 'camp' || isKnown(s, to)) continue;
    const z = to as ZoneId;
    const { chance } = computeChance(ctx, exploreCheck(z));
    const minutes = Math.round((trail.min * 2.2 * walkFactor(s, trail.terrain, s.clock)) / 5) * 5;
    explore.push(
      opt({
        kind: 'explore',
        arg: z,
        emoji: '🧭',
        label: `${ZONE_NAMES[z]} 쪽으로 길 내기`,
        desc: '성공하면 ' + ZONE_NAMES[z] + '에 도착한다.',
        warn: '실패 시 체력 −' + exploreLoss(s) + ' · 제자리로 복귀',
        odds: { chance, verbal: verbalChance(chance) },
        minutes,
        effort: 2,
        disabled: sprained ? '발목 염좌로 길을 낼 수 없다' : undefined,
      }),
    );
  }
  groups.push({ kind: 'body', label: '먹고 마시기', emoji: '🥤', note: cookNote, options: body });

  // 이동
  const travel: ActionOption[] = [];
  for (const to of PLACE_IDS) {
    if (to === here || !isKnown(s, to)) continue;
    const route = findRoute(s, here, to);
    if (!route) continue;
    const via = route.path.slice(1, -1).map((x) => PLACE_NAMES[x]);
    travel.push(
      opt({
        kind: 'travel',
        arg: to,
        emoji: PLACE_EMOJI[to],
        label: PLACE_TO[to],
        desc: `${via.length ? `${via.join('·')} 지나서` : '곧장'}${route.risky ? ' · ⚠️ 위험한 길' : ''}`,
        minutes: route.minutes,
        effort: route.path.includes('peak') ? 2 : 1,
      }),
    );
  }
  travel.sort((a, b) => a.minutes - b.minutes);
  // 길 내기(아직 모르는 곳)도 이동 탭에: 아는 곳으로 가는 길 앞에 둔다
  if (travel.length || explore.length) {
    groups.push({
      kind: 'travel',
      label: '이동',
      emoji: '🚶',
      note: explore.length ? '🧭 길 내기: 수풀을 헤치고 아직 모르는 곳으로 새 길을 낸다. 성공하면 그곳에 닿는다.' : undefined,
      options: [...explore, ...travel],
    });
  }

  // 시간·몸 상태에 따른 제한
  const worked = s.flags.workMin ?? 0;
  // 오늘 밤 불을 피울 땔감: 지금 밤불을 피울 수 있는데, 이 일이 마지막 땔감을 쓰면 미리 알린다
  const nightFire = canFire(s, s.bed ?? 'camp');
  for (const g of groups) {
    for (const o of g.options) {
      if (o.disabled) continue;
      o.strain = overworkDamage(worked, worked + workOf(o.minutes, o.effort)) || undefined;
      if (o.kind === 'explore' && player(s).health <= exploreLoss(s) + (o.strain ?? 0)) {
        o.confirm = '실패하면 쓰러질 수 있다';
      }
      const wood = woodUse(s, o);
      if (nightFire && wood > 0 && s.res.wood - wood < 1) o.warn = '🔥 남은 땔감을 다 쓴다: 오늘 밤 불을 못 피운다';
      // 모닥불 가에서 손을 놀리는 일(만들기)은 해가 져도 할 수 있다
      const free = ['travel', 'night', 'consume', 'craft', 'cook', 'sleep'].includes(o.kind) || (o.kind === 'rest' && o.arg === 'fire');
      if (late && !free) o.disabled = '해가 졌다. 오늘은 캠프로 돌아갈 시간';
      else if (late && o.kind === 'travel' && o.arg !== 'camp' && !BED_PLACES.includes(o.arg as PlaceId)) o.disabled = '밤에는 잠자리로 가는 길만 걷는다';
      else if (s.clock + o.minutes > CURFEW) o.disabled = '그러다간 한밤중이 된다';
      else if (!free && s.clock + o.minutes > s.dayEnd + LATE_GRACE) o.disabled = '해 지기 전에 끝내기 어렵다';
      else if (heat && o.effort === 2) o.disabled = '일사병: 힘든 일은 무리다';
    }
  }
  return groups;
}

// ─────────────── 수행 ───────────────

/** 이 일에 드는 땔감 */
function woodUse(s: RunState, o: ActionOption): number {
  switch (o.kind) {
    case 'cook':
      return cookWood(s);
    case 'distill':
      return 1;
    case 'rest':
      return o.arg === 'fire' ? 1 : 0;
    case 'signal':
      return o.arg === 'smoke' ? 2 : 0;
    case 'night':
      return o.arg === 'stoke' ? 2 : o.arg === 'beacon' ? BALANCE.beaconWood : o.arg === 'thermos' ? 1 : 0;
    case 'build': {
      const f = content.facilityMap[o.arg as FacilityId];
      return f && !(s.buildProgress[f.id] ?? 0) ? (f.cost.wood ?? 0) : 0;
    }
    case 'prep': {
      const [arc, id] = (o.arg ?? '').split('.');
      return content.arcMap[arc]?.prep.find((x) => x.id === id)?.cost?.wood ?? 0;
    }
    default:
      return 0;
  }
}

/** 배가 있어도 아직 떠날 수 없는 까닭 */
export function voyageBlock(s: RunState): string | undefined {
  if (s.flags.pirateShip) return undefined;
  const done = s.arcs?.voyage?.done ?? [];
  if (!done.includes('sail') && !done.includes('oars')) return '돛이나 노가 있어야 한다';
  if (!done.includes('trial')) return '먼저 앞바다에서 시험해 봐야 한다';
  if (!s.flags.course) return '항로를 정해야 한다 (산 정상)';
  return undefined;
}

/** 요리 메뉴 */
function cookOptions(ctx: Ctx): ActionOption[] {
  const s = ctx.s;
  const out: ActionOption[] = [];
  const heads = s.people.length;
  for (const d of menu(ctx)) {
    const block = dishBlock(s, d, heads);
    const score = (d.hunger ?? 0) * heads + (d.warmth ?? 0) + (d.mental ?? 0) * 2;
    out.push(opt({ kind: 'cook', arg: d.id, emoji: d.emoji, label: heads > 1 ? `${d.name} (${heads}명)` : d.name, desc: dishDesc(s, d, heads), minutes: d.minutes, effort: 0, disabled: block, score }));
    if (d.solo && heads > 1 && !dishBlock(s, d, 1)) {
      out.push(
        opt({
          kind: 'cook',
          arg: `${d.id}:solo`,
          emoji: '🤫',
          label: `몰래 혼자 ${d.name}`,
          desc: `${dishDesc(s, d, 1)} · 들키면 신뢰와 리더십을 잃는다`,
          minutes: d.minutes,
          effort: 0,
          score: -1,
        }),
      );
    }
  }
  return out.sort((a, b) => Number(!!a.disabled) - Number(!!b.disabled) || (b.score ?? 0) - (a.score ?? 0));
}

export function findOption(s: RunState, kind: ActionKind, arg?: string): ActionOption | undefined {
  // 만들기는 재료 조합이 arg 로 온다: 작업대 선택지 하나로 받는다
  for (const g of listActions(s)) for (const o of g.options) if (o.kind === kind && (kind === 'craft' || o.arg === arg)) return o;
  return undefined;
}

export function performAction(state: RunState, kind: ActionKind, arg?: string): { state: RunState; report: ActionReport } {
  const blocked = (text: string) => ({ state, report: { title: '할 수 없다', text, notes: [], deltas: {} } });
  if (state.phase !== 'actions' || state.pendingEnding) return blocked('지금은 할 수 없다.');
  const o = findOption(state, kind, arg);
  if (!o) return blocked('여기서는 할 수 없는 일이다.');
  if (o.disabled) return blocked(o.disabled);
  // 만들기의 arg: '재료+재료+재료' 또는 '재료+재료+재료>만들려는 레시피'
  const [mixArg, goal] = kind === 'craft' ? (arg ?? '').split('>') : [''];
  const mix = mixArg.split('+').filter(Boolean);
  if (kind === 'craft') {
    const why = craftBlock(state, mix);
    if (why) return blocked(why);
  }
  const s = clone(state);
  const ctx = makeCtx(s);
  const report: ActionReport = { title: '', text: '', notes: [], deltas: {}, from: s.clock };
  const tagsBefore = s.today.length;
  let minutes = o.minutes;
  let fieldChance = 0;

  switch (kind) {
    case 'travel':
      doTravel(ctx, arg as PlaceId, report);
      break;
    case 'explore':
      fieldChance = doExplore(ctx, arg as ZoneId, report) ? 0.35 : 0;
      break;
    case 'survey':
      doSurvey(ctx, report);
      fieldChance = 0.5;
      break;
    case 'task':
      doTask(ctx, TASK_MAP[arg!], report);
      fieldChance = 0.22;
      break;
    case 'fish':
      doFish(ctx, report);
      fieldChance = 0.25;
      break;
    case 'build':
      doBuild(ctx, arg as FacilityId, report);
      break;
    case 'signal':
      doSignal(ctx, arg ?? 'shout', report);
      break;
    case 'rest':
      doRest(ctx, (arg as 'nap' | 'long' | 'shade' | 'tend' | 'fire') ?? 'nap', report);
      break;
    case 'rule': {
      const r = arg as RuleId;
      if (!s.rules.includes(r)) s.rules.push(r);
      report.title = '규칙 회의';
      report.text = pickLine(ctx, 'rule', { name: content.ruleMap[r].name });
      changeLeadership(ctx, 2);
      if (s.rules.includes('vote') || s.facilities.includes('town_hall')) {
        for (const m of companions(s)) m.trust = Math.min(100, m.trust + 3);
      }
      break;
    }
    case 'distill':
      report.title = '바닷물 증류';
      changeRes(ctx, 'wood', -1);
      changeRes(ctx, 'water', bal(s).distillWater);
      report.text = pickLine(ctx, 'distill');
      if (hasItem(s, 'lighter')) markFound(ctx, 'lighter');
      break;
    case 'dig':
      doDig(ctx, report);
      fieldChance = 0.2;
      break;
    case 'night': {
      if (arg === 'talk') {
        report.title = '저녁 이야기';
        for (const m of s.people) changeGauge(ctx, m, 'mental', 4);
        for (const m of companions(s)) m.trust = Math.min(100, m.trust + 3);
        changeLeadership(ctx, 1);
        const m = ctx.rng.pick(companions(s));
        if (m.trait && !m.traitRevealed && ctx.rng.chance(0.25)) {
          m.traitRevealed = true;
          ctx.notes.push(`${m.name}에 대해 조금 알게 됐다. 어떤 사람인지 감이 온다.`);
        }
        report.text = s.facilities.includes('campfire')
          ? `불꽃이 튀는 소리 사이로 ${m.name}이(가) 집 이야기를 꺼냈다. 다들 한동안 말이 없었다.`
          : `캄캄한 어둠 속에서 목소리만으로 이야기를 나눴다. ${m.name}이(가) 웃었다.`;
      } else if (arg === 'stoke') {
        report.title = '장작 넣기';
        changeRes(ctx, 'wood', -2);
        s.flags.stoke = s.day;
        report.text = '굵은 장작을 엇갈려 쌓았다. 새벽까지는 꺼지지 않을 것이다.';
      } else if (arg === 'beacon') {
        report.title = '봉화 당번';
        changeRes(ctx, 'wood', -BALANCE.beaconWood);
        s.flags.beaconLit = s.day;
        s.flags.beaconNights = (s.flags.beaconNights ?? 0) + 1;
        report.text = ctx.rng.pick([
          '탑에 올라 불을 붙였다. 불꽃이 밤의 한 귀퉁이를 잡아당겼다. 누군가 이쪽을 보고 있기를.',
          '장작이 타는 동안 수평선만 봤다. 별 하나가 움직이는 것 같았는데, 눈물이었다.',
          '봉화 아래에 앉아 지난 며칠을 셌다. 불은 오늘도 성실하게 탔다.',
        ]);
      } else if (arg === 'thermos') {
        report.title = '보온병 채우기';
        changeRes(ctx, 'water', -1);
        changeRes(ctx, 'wood', -1);
        s.flags.thermos = 3;
        report.text = '끓인 물을 보온병에 부었다. 뚜껑을 닫는 소리가 든든하다.';
      } else {
        report.title = '별 보기';
        changeGauge(ctx, player(s), 'mental', 4);
        report.text = ctx.rng.pick([
          '모래에 누워 별을 셌다. 도시에서는 한 번도 못 본 은하수가 머리 위로 흐른다.',
          '별똥별이 하나 떨어졌다. 소원은 말하지 않기로 했다.',
          '파도 소리와 별빛뿐이다. 무섭다가, 이상하게 편안했다.',
        ]);
      }
      break;
    }
    case 'consume': {
      const me = player(s);
      if (arg === 'water') {
        report.title = '물 마시기';
        changeRes(ctx, 'water', -1);
        changeGauge(ctx, me, 'thirst', bal(s).waterRestore);
        report.text = s.weather === 'hot' ? '미지근한 물을 벌컥벌컥 들이켰다. 살 것 같다.' : '물을 아껴 가며 몇 모금 마셨다.';
      } else {
        report.title = '요기';
        const kind = s.res.food > 0 ? 'food' : 'ramen';
        changeRes(ctx, kind, -1);
        changeGauge(ctx, me, 'hunger', bal(s).foodRestore + (s.job === 'chef' ? 10 : 0));
        if (kind === 'ramen') {
          changeGauge(ctx, me, 'mental', 3);
          s.stats.ramenEaten++;
          creditItem(ctx, 'ramen');
          report.text = '컵라면을 생으로 부숴 먹었다. 그래도 맛있다.';
        } else report.text = '앉은 자리에서 대충 요기를 했다. 배가 좀 든든하다.';
      }
      break;
    }
    case 'cook':
      doCook(ctx, arg!, report);
      break;
    case 'sleep': {
      const f = nightForecast(s, arg as PlaceId);
      s.bed = arg as PlaceId;
      report.title = `${f.bed.name}에서 밤을 보내다`;
      report.text = pickLine(ctx, `bed.${arg}`);
      break;
    }
    case 'voyage':
      doVoyage(ctx, report);
      break;
    case 'prep':
      doPrep(ctx, arg!, report);
      break;
    case 'people':
      doPeople(ctx, arg!, report);
      break;
    case 'craft':
      minutes = doCraft(ctx, mix, report, goal);
      break;
  }
  if (kind === 'travel') minutes = 0; // doTravel 이 구간마다 직접 시간을 흘린다
  if (minutes) passTime(ctx, minutes, o.effort);
  report.to = s.clock;
  // 낮에 쓰러질 수도 있다 (피로·추락·일사병·길 잃음)
  checkDeath(ctx);
  syncArcs(s);

  if (kind === 'build' && campRank(s) > campRank(state)) {
    ctx.notes.push('거점 성장 · ' + campNames[campRank(s)]);
  }
  report.title = fixJosa(report.title);
  report.text = fixJosa(report.text);
  report.notes = ctx.notes.map(fixJosa);
  report.deltas = ctx.deltas;
  addLine(s, `${fmtClock(report.from!)} ${[report.text, ...ctx.notes].filter(Boolean).join(' ')}`, kind === 'survey' && state.loc !== 'camp' && expeditionAt(state, state.loc) ? 'bonus' : 'action');
  s.lastReport = { ...report, notes: [...report.notes], deltas: { ...report.deltas } };
  if (report.to! > report.from!) {
    (s.timeline ??= []).push({ from: report.from!, to: report.to!, emoji: o.emoji, title: report.title, kind });
  }
  // 현장 사건: 방금 한 일에 걸린 사건이 그 자리에서 벌어진다
  if (s.flags.brink) startNow(ctx, 'R9');
  else if (ctx.urgent) startNow(ctx, ctx.urgent.event, ctx.urgent.actorId);
  else if (!s.pendingEnding && startOnSite(ctx, s.today.slice(tagsBefore))) {
    // 꼭 벌어져야 하는 일이 먼저
  } else if (fieldChance && !s.pendingEnding) startFieldEvent(ctx, s.today.slice(tagsBefore), fieldChance);
  commit(ctx);
  // 이곳에서 밤을 보내기로 했으면 바로 저녁이 온다
  if (kind === 'sleep' && s.phase === 'actions' && !s.pendingEnding) return { state: endActions(s), report };
  return { state: s, report };
}

function doTravel(ctx: Ctx, to: PlaceId, report: ActionReport): void {
  const s = ctx.s;
  const route = findRoute(s, s.loc, to)!;
  report.title = `이동: ${PLACE_NAMES[to]}`;
  const p = player(s);
  let hurt = false;
  for (let i = 1; i < route.path.length; i++) {
    const a = route.path[i - 1];
    const b = route.path[i];
    const tr = neighbors(a).find((n) => n.to === b)!.trail;
    const m = Math.round(tr.min * walkFactor(s, tr.terrain, s.clock));
    const dark = isDark(s.clock);
    const stormSurf = tr.terrain === 'surf' && s.weather === 'storm';
    passTime(ctx, m, tr.terrain === 'climb' ? 2 : 1);
    s.stats.walkedMin = (s.stats.walkedMin ?? 0) + m;
    (s.walkedToday ??= []).push([a, b]);
    if (b !== 'camp') s.today.push(`at:${b}`);
    if (!hurt && ((dark && tr.terrain !== 'sand' && ctx.rng.chance(0.2)) || (stormSurf && ctx.rng.chance(hasItem(s, 'life_vest') ? 0.06 : 0.3)))) {
      hurt = true;
      changeGauge({ ...ctx, hurtKind: dark ? 'wild' : 'water' }, p, 'health', -6);
      ctx.notes.push(dark ? '어둠 속에서 나무뿌리에 걸려 넘어졌다.' : '파도에 휩쓸려 갯바위에 부딪혔다.');
    }
  }
  s.loc = to;
  const t = Math.round(((report.from !== undefined ? s.clock - report.from : 0) / 5)) * 5;
  const via = route.path.slice(1, -1).map((x) => PLACE_NAMES[x]);
  report.text = `${via.length ? `${via.join(', ')}을(를) 지나 ` : ''}${PLACE_NAMES[to]}에 도착했다. (${fmtDuration(t)} 걸림)`;
  if (s.weather === 'storm' && wetOf(s) >= 30) report.text += ' 비바람을 뚫고 오느라 온몸이 젖었다.';
  else if (s.weather === 'rain' && wetOf(s) >= 40) report.text += ' 빗물이 옷 속까지 스몄다.';
  else if (isDark(s.clock)) report.text += ' 사방이 캄캄하다.';
}

/** 길 내기에 성공하면 true */
function doExplore(ctx: Ctx, z: ZoneId, report: ActionReport): boolean {
  const s = ctx.s;
  const zs = s.zones[z];
  report.title = `길 개척: ${ZONE_NAMES[z]}`;
  const { chance, items } = computeChance(ctx, exploreCheck(z));
  for (const id of items) creditItem(ctx, id);
  const r = rollCheck(ctx, chance, `${ZONE_NAMES[z]} 탐험`);
  if (r.result === 'ok' || r.result === 'crit') {
    zs.found = true;
    zs.visits++;
    s.stats.explored++;
    (s.walkedToday ??= []).push([s.loc, z]);
    s.loc = z;
    s.today.push(`explore:${z}`, `at:${z}`);
    report.text = pickLine(ctx, 'explore.found', { zone: ZONE_NAMES[z] });
    if (r.result === 'crit') {
      gainItem(ctx, 'random');
      report.text += ' 게다가 길에서 뭔가를 주웠다!';
    }
    return true;
  }
  report.text = `${pickLine(ctx, 'explore.lost')} 결국 왔던 곳으로 되돌아왔다.`;
  changeGauge({ ...ctx, hurtKind: 'wild' }, player(s), 'health', -exploreLoss(s));
  if (r.result === 'fumble') addStatus(ctx, player(s), 'injury');
  // 지친 몸으로 크게 헤매거나, 궂은 날씨에 바닥난 체력으로 헤매면 귀로를 잃는다
  const hp = player(s).health;
  const murky = s.weather === 'fog' || s.weather === 'rain' || s.weather === 'storm';
  if (s.day > 3 && ((r.result === 'fumble' && hp <= 35) || (murky && hp <= 25 && ctx.rng.chance(0.3)))) {
    ctx.urgent = { event: 'X14' };
    report.text += ' 그런데 돌아가는 길이 보이지 않는다.';
  }
  return false;
}

function doSurvey(ctx: Ctx, report: ActionReport): void {
  const s = ctx.s;
  const z = s.loc as ZoneId;
  s.zones[z].visits++;
  report.title = `둘러보기: ${ZONE_NAMES[z]}`;
  s.today.push(`explore:${z}`, `at:${z}`);
  report.text = pickLine(ctx, 'explore.revisit', { zone: ZONE_NAMES[z] });
  if (ctx.rng.chance(0.4)) changeRes(ctx, ['jungle', 'palm', 'bamboo'].includes(z) ? 'wood' : ['beach', 'mangrove'].includes(z) ? 'food' : z === 'falls' ? 'water' : 'materials', 1);
  gatherFromSurvey(ctx, z);
  const goal = expeditionAt(s, z);
  if (goal) {
    s.flags['survey_' + z] = s.day;
    const clue = goal.clues[goal.sites.indexOf(z)];
    const finished = completed(s, goal);
    if (finished) changeRes(ctx, goal.reward, 2);
    const note = '「' + goal.title + '」 ' + clue + (finished ? ' 캠프에 깃발을 달았다. ' + goal.prize + ' +2' : ' (1/2)');
    ctx.notes.push(note);
  }
}

function doTask(ctx: Ctx, t: TaskDef, report: ActionReport): void {
  const s = ctx.s;
  const z = t.place;
  const rich = s.zones[z].rich;
  report.title = `${PLACE_NAMES[z]}: ${t.label}`;
  s.today.push(`gather:${z}`, `at:${z}`);
  const storm = s.weather === 'storm';
  // 같은 곳을 여러 번 훑으면 남은 게 줄어든다 (하룻밤에 다 차지는 않는다)
  const picked = s.flags[`hv_${z}`] ?? 0;
  const left = harvestRatio(s, z);
  s.flags[`hv_${z}`] = Math.min(BALANCE.harvestMax, picked + 1);
  if (left < 0.7) ctx.notes.push(fixJosa(`🍃 ${PLACE_NAMES[z]}은(는) 이미 꽤 훑었다. 다른 곳으로 가 보는 게 낫겠다.`));
  const amt = (a: number, b: number) => {
    let v = Math.round(ctx.rng.int(a, b) * rich * left);
    if (storm) v = Math.floor(v / 2);
    return Math.max(0, v);
  };
  const add: Record<string, number> = {};
  const put = (k: string, v: number) => {
    add[k] = (add[k] ?? 0) + v;
  };
  report.text = t.run(ctx, put, amt, left);
  // 동료들은 캠프 근처에서 같은 시간만큼 일손을 보탠다
  const labor = helperLabor(s);
  if (labor > 0 && t.effort > 0) {
    const main = Object.keys(add).sort((a, b) => add[b] - add[a])[0];
    if (main) {
      const extra = Math.round(Math.ceil(Math.min(labor, 4) / 2) * left);
      if (extra > 0) {
        put(main, extra);
        ctx.notes.push(`동료들이 거들어 ${extra}만큼 더 모았다.`);
      }
    }
  }
  if (s.job === 'chef' && add.food) {
    put('food', 1);
    ctx.notes.push('🧑‍🍳 요리사 솜씨: 먹을 수 있는 걸 하나 더 골라냈다 (식량 +1).');
  }
  if (s.weather === 'rain' && add.wood) put('wood', -1);
  for (const [k, v] of Object.entries(add)) changeRes(ctx, k as never, v);
  // 일하는 김에 손수 만들기 재료도 챙긴다
  gatherFromTask(ctx, t.id);
}

function doFish(ctx: Ctx, report: ActionReport): void {
  const s = ctx.s;
  const rng = ctx.rng;
  report.title = '낚시';
  s.today.push('fish', 'at:beach');
  s.seen.I6 = s.day;
  if ((s.flags.jelly ?? -1) >= s.day && rng.chance(0.3)) {
    changeGauge({ ...ctx, hurtKind: 'beast' }, player(s), 'health', -8);
    ctx.notes.push('해파리에 쏘였다.');
  }
  if ((s.flags.shark ?? -1) >= s.day) {
    report.text = pickLine(ctx, 'fish.blocked');
    if (rng.chance(0.2)) {
      changeGauge({ ...ctx, hurtKind: 'beast' }, player(s), 'health', -10);
      ctx.notes.push('물가에서 상어와 눈이 마주쳤다. 넘어지며 다쳤다.');
    }
    return;
  }
  creditItem(ctx, 'fishing_rod');
  // 물때와 시각: 해 뜰 녘·해 질 녘, 물이 드는 때 잘 문다
  const hour = s.clock / 60;
  const golden = hour < 8.5 || hour > 16.5;
  const tide = tideName(s.day, s.clock);
  const bonus = (golden ? 1 : 0) + (!tide.low && !tide.high ? 1 : 0);
  const left = harvestRatio(s, 'beach');
  s.flags.hv_beach = Math.min(BALANCE.harvestMax, (s.flags.hv_beach ?? 0) + 1);
  const roll = rng.int(0, 99);
  if (roll < Math.round((5 + bonus * 2) * left)) {
    report.text = pickLine(ctx, 'fish.big');
    changeRes(ctx, 'food', 5);
    s.stats.fish += 1;
    s.stats.crits++;
    s.moments.push({ day: s.day, text: '낚시 대박 — 사흘 치 큰 물고기', good: true });
    return;
  }
  if (roll >= 95) {
    report.text = pickLine(ctx, 'fish.boot');
    changeGauge(ctx, player(s), 'mental', -3);
    s.stats.fumbles++;
    s.moments.push({ day: s.day, text: '낚시로 장화 한 짝을 건졌다', good: false });
    return;
  }
  const w = bonus ? [8, 20, 26, 22, 15, 9] : [14, 24, 26, 18, 11, 7];
  const n = Math.round(rng.weighted([0, 1, 2, 3, 4, 5], (x) => w[x])! * left);
  if (n === 0) report.text = pickLine(ctx, 'fish.zero');
  else {
    report.text = pickLine(ctx, 'fish.some', { n });
    changeRes(ctx, 'food', n);
    s.stats.fish += n;
  }
  if (bonus) ctx.notes.push(golden ? '🌅 물고기가 잘 무는 시간이었다.' : `🌊 ${tide.name} — 물고기가 잘 무는 물때였다.`);
}

function doBuild(ctx: Ctx, id: FacilityId, report: ActionReport): void {
  const s = ctx.s;
  const f = content.facilityMap[id];
  report.title = `건설: ${f.name}`;
  let progress = s.buildProgress[id] ?? 0;
  if (progress === 0) {
    for (const [k, v] of Object.entries(f.cost)) changeRes(ctx, k as never, -(v ?? 0));
    for (const [k, v] of Object.entries(f.mats ?? {})) applyEffects(ctx, [{ mat: k, count: -(v ?? 0) }]);
  }
  if (id === 'campfire') {
    let lit = false;
    if (hasItem(s, 'lighter')) {
      useItemCharge(ctx, 'lighter');
      lit = true;
    } else if (hasItem(s, 'matches')) {
      useItemCharge(ctx, 'matches');
      lit = !(s.weather === 'rain' || s.weather === 'storm') || ctx.rng.chance(0.6);
    } else if (hasItem(s, 'magnifier') && s.weather === 'sunny') lit = true;
    else if (hasItem(s, 'fire_drill')) {
      creditItem(ctx, 'fire_drill');
      lit = ctx.rng.chance(isWetWeather(s.weather) ? 0.5 : 0.85);
      if (lit && isWetWeather(s.weather)) markFound(ctx, 'fire_drill');
    } else if (hasItem(s, 'torch')) {
      useItemCharge(ctx, 'torch');
      lit = true;
    }
    else if ((s.flags.fireByHand ?? 0) > 0) lit = ctx.rng.chance(0.7);
    else {
      const r = rollCheck(ctx, s.job === 'reservist' ? 35 : 25, '나무 비비기');
      lit = r.result === 'ok' || r.result === 'crit';
      if (lit) s.flags.fireByHand = 1;
      changeGauge(ctx, player(s), 'health', -3);
    }
    if (!lit) {
      s.buildProgress[id] = 0;
      changeRes(ctx, 'wood', 1);
      report.text = pickLine(ctx, 'build.fire_fail');
      return;
    }
  }
  const started = progress === 0;
  progress += 1 + workBonus(s, id);
  s.buildProgress[id] = progress;
  if (progress >= f.work) {
    s.facilities.push(id);
    delete s.buildProgress[id];
    s.stats.built++;
    report.text = pickLine(ctx, 'build.done', { name: f.name });
    if (id === 'garden') {
      s.gardenDay = s.day;
      s.items = s.items.filter((it) => it.id !== 'seeds');
      markFound(ctx, 'seeds');
      ctx.notes.push(
        `🌱 챙겨 온 씨앗을 텃밭에 전부 심었다 (가방에서 빠짐). ${BALANCE.gardenDays}일 뒤, ${s.day + BALANCE.gardenDays}일째 밤부터 매일 수확할 수 있다.`,
      );
    }
    if (id === 'well') markFound(ctx, 'shovel');
    if (companions(s).length) changeLeadership(ctx, f.stage);
    if (id === 'raft') ctx.notes.push('⛵ 뼈대가 섰다. 이제 시작이다 — 돛과 노를 달고, 앞바다에서 시험해 보고, 산 정상에서 항로를 정해야 떠날 수 있다.');
    if (id === 'signal_tower') ctx.notes.push('🗼 탑이 섰다. 탑만으로는 아무도 오지 않는다 — 저녁마다 봉화를 지켜 빛을 보내야 한다.');
    if (!s.flags.firstBuild) {
      s.flags.firstBuild = 1;
      s.chains.push({ id: 'H8', day: s.day });
    }
  } else {
    report.text = started
      ? `${pickLine(ctx, 'build.start', { name: f.name })} (${progress}/${f.work})`
      : pickLine(ctx, 'build.progress', { name: f.name, left: f.work - progress });
  }
}

function doSignal(ctx: Ctx, method: string, report: ActionReport): void {
  const s = ctx.s;
  report.title = '신호 보내기';
  s.today.push('signal');
  const power = (n: number) => {
    s.flags.signal = (s.flags.signal ?? 0) + n;
  };
  switch (method) {
    case 'smoke':
      changeRes(ctx, 'wood', -2);
      power(2);
      report.text = pickLine(ctx, 'signal.smoke');
      break;
    case 'mirror':
      power(s.loc === 'peak' ? 2 : 1);
      creditItem(ctx, 'mirror');
      report.text = pickLine(ctx, 'signal.mirror');
      if (ctx.rng.chance(0.05)) s.eveningQueue.unshift('I2');
      break;
    case 'bottle':
      s.flags.bottles = Math.max(0, (s.flags.bottles ?? 0) - 1);
      report.text = pickLine(ctx, 'signal.bottle');
      markFound(ctx, 'bottled_water');
      if (ctx.rng.chance(0.04)) {
        // 다른 신호와 같다: 단서가 모이기 전에는 구조 대신 수색 단서가 쌓인다 (D-rescue.yaml 의 READY).
        // 단서가 모였으면 며칠 뒤 답장(R8)이 오고, 거기서 배를 기다리는 국면이 열린다
        const lead = s.flags.rescueLead ?? 0;
        const ready = lead >= 3 || (lead >= 2 && (s.facilities.includes('signal_tower') || !!s.flags.lightOn || s.day >= 25));
        if (ready) s.chains.push({ id: 'R8', day: s.day + ctx.rng.int(2, 4) });
        else {
          s.flags.rescueLead = (s.flags.rescueLead ?? 0) + 1;
          ctx.notes.push('🧭 병이 해류를 타고 곧장 먼바다로 나아갔다. 누군가 주울 것 같다 (수색 단서 +1).');
        }
        s.moments.push({ day: s.day, text: '띄워 보낸 편지병이 누군가에게 닿았다', good: true });
      }
      break;
    case 'flashlight':
      useItemCharge(ctx, 'flashlight');
      power(isDark(s.clock) || s.clock >= 17 * 60 ? 2 : 1);
      report.text = pickLine(ctx, 'signal.flashlight');
      markFound(ctx, 'flashlight');
      break;
    case 'firework':
      useItemCharge(ctx, 'firework');
      power(s.clock >= 17 * 60 ? 4 : 2);
      markFound(ctx, 'firework');
      if (s.arcs?.beacon || s.flags.lightOn) applyEffects(ctx, [{ beacon: 8 }]);
      report.text = '불꽃이 하늘로 올라가 커다란 꽃이 됐다. 아무도 없는 축제였다. 누군가는 봤기를.';
      break;
    case 'radio':
      report.text = s.loc === 'peak' ? '산꼭대기에서 무전기를 켜고 주파수를 돌렸다. 잡음이 한결 덜하다.' : '무전기를 켜고 주파수를 돌렸다.';
      s.eveningQueue.unshift('D5');
      break;
    case 'phone':
      report.text = '스마트폰을 높이 들고 바위 위를 오갔다.';
      if (ctx.rng.chance(0.4)) {
        s.eveningQueue.unshift('I1');
        report.text += ' 신호가 한 칸 떴다!';
      } else report.text += ' 신호는 끝내 잡히지 않았다.';
      break;
    case 'pot':
      power(1);
      report.text = pickLine(ctx, 'signal.pot');
      markFound(ctx, 'pot');
      break;
    default:
      report.text = pickLine(ctx, 'signal.shout');
      changeGauge(ctx, player(s), 'mental', 2);
  }
}

function doRest(ctx: Ctx, kind: 'nap' | 'long' | 'shade' | 'tend' | 'fire', report: ActionReport): void {
  const s = ctx.s;
  const p = player(s);
  if (kind === 'fire') {
    report.title = '불 쬐기';
    s.today.push('warmup');
    changeRes(ctx, 'wood', -1);
    s.flags.wet = Math.max(0, wetOf(s) - 85);
    changeGauge(ctx, p, 'warmth', 32);
    changeGauge(ctx, p, 'mental', 2);
    if (warmthOf(p) >= 45) cureStatus(ctx, p, 'hypothermia');
    report.text = isWetWeather(s.weather)
      ? '불 앞에 앉자 옷에서 김이 올랐다. 빗소리가 이제야 조금 듣기 좋아졌다.'
      : '손바닥을 불에 펴고 앞뒤로 구웠다. 굳었던 손가락이 하나씩 돌아왔다.';
    return;
  }
  if (kind === 'tend') {
    report.title = '상처 돌보기';
    s.today.push('tend');
    changeRes(ctx, 'water', -1);
    // 깨끗이 돌본 상처는 '방치'가 아니다 (상처 감염 사건 H2 는 방치 이틀째에 온다)
    s.flags.injuryDays = 0;
    if (ctx.rng.chance(BALANCE.tendCure)) {
      cureStatus(ctx, p, 'injury');
      report.text = '상처를 물로 씻고 천을 찢어 단단히 동여맸다. 붓기가 빠지고 새살이 돋았다. 이제 괜찮다.';
    } else {
      report.text = '상처를 물로 씻고 천을 찢어 단단히 동여맸다. 아직 욱신거리지만 덧나지는 않을 것이다.';
    }
    return;
  }
  s.today.push('rest');
  // 같은 날 거듭 쉬면 회복이 준다
  const scale = restScale(s);
  s.flags.restCount = (s.flags.restCount ?? 0) + (kind === 'shade' ? 0.5 : 1);
  // 쉬면 피로가 풀린다
  s.flags.workMin = Math.max(0, (s.flags.workMin ?? 0) - (kind === 'shade' ? 30 : kind === 'nap' ? 90 : 240));
  if (kind === 'shade') {
    report.title = '그늘에서 쉬기';
    changeGauge(ctx, p, 'health', Math.round(2 * scale));
    changeGauge(ctx, p, 'mental', Math.round(scale));
    report.text = s.weather === 'hot' ? '나무 그늘에 등을 붙이고 숨을 골랐다. 땀이 좀 식는다.' : '바위에 걸터앉아 잠시 숨을 돌렸다.';
    return;
  }
  if (kind === 'nap') {
    report.title = '낮잠';
    if (hasItem(s, 'sleeping_bag')) creditItem(ctx, 'sleeping_bag');
    changeGauge(ctx, p, 'health', Math.round((5 + (hasItem(s, 'sleeping_bag') ? 1 : 0)) * scale));
    changeGauge(ctx, p, 'mental', Math.round(3 * scale));
    report.text = '그늘진 잠자리에 누워 눈을 붙였다. 파도 소리가 자장가다.';
    return;
  }
  report.title = '휴식';
  let heal: number = bal(s).restHeal;
  if (s.flags.hotspring) heal += 5;
  if (hasItem(s, 'sleeping_bag')) {
    heal += 3;
    creditItem(ctx, 'sleeping_bag', '🛌 침낭 덕에 더 푹 잤다 (체력 +3).');
  }
  changeGauge(ctx, p, 'health', Math.round(heal * scale));
  changeGauge(ctx, p, 'mental', Math.round(BALANCE.restMental * scale));
  coolDown(ctx);
  const infected = p.statuses.some((st) => st.id === 'infection');
  if (infected && ctx.rng.chance(BALANCE.restInfectionCure)) {
    cureStatus(ctx, p, 'infection');
    ctx.notes.push('푹 자고 일어나니 열이 내렸다. 감염이 가라앉았다.');
  }
  const pois = p.statuses.find((st) => st.id === 'poisoning');
  if (pois) pois.days++;
  const flu = p.statuses.find((st) => st.id === 'cold');
  if (flu) {
    flu.days++;
    if (ctx.rng.chance(0.25)) cureStatus(ctx, p, 'cold');
  }
  if (hasItem(s, 'magnifier')) {
    report.text = pickLine(ctx, 'rest_magnifier');
    changeGauge(ctx, p, 'mental', 5);
    markFound(ctx, 'magnifier');
  } else report.text = pickLine(ctx, 'rest');
}

function doDig(ctx: Ctx, report: ActionReport): void {
  const s = ctx.s;
  report.title = '모래 파기';
  s.today.push('dig', 'at:beach');
  creditItem(ctx, 'shovel');
  if (s.flags.oldMap && !s.chains.some((c) => c.id === 'X2') && !s.eveningQueue.includes('X2')) {
    s.eveningQueue.unshift('X2');
    report.text = '옛 지도의 X 표시를 찾아 해변을 팠다.';
    return;
  }
  const r = ctx.rng.weighted(['nothing', 'materials', 'item', 'gold'] as const, (x) => ({ nothing: 40, materials: 35, item: 20, gold: 5 })[x])!;
  if (r === 'nothing') report.text = pickLine(ctx, 'dig.nothing');
  else if (r === 'materials') {
    report.text = pickLine(ctx, 'dig.materials');
    changeRes(ctx, 'materials', 2);
  } else if (r === 'item') {
    report.text = pickLine(ctx, 'dig.item');
    gainItem(ctx, 'random');
  } else {
    report.text = '삽 끝에 동전 몇 닢이 걸렸다. 금화다!';
    changeRes(ctx, 'gold', 3);
    markFound(ctx, 'shovel');
  }
  gatherFromDig(ctx);
}

/** 출항일을 잡는다: 오늘 밤은 전야(V0), 내일 새벽은 출항(V1) */
function doVoyage(ctx: Ctx, report: ActionReport): void {
  const s = ctx.s;
  report.title = '출항일을 잡다';
  for (const id of ['water_jug', 'tarp', 'volleyball', 'solar_charger', 'rope', 'sea_map']) {
    if (hasItem(s, id)) markFound(ctx, id);
  }
  s.eveningQueue.unshift('V0');
  s.chains.push({ id: 'V1', day: s.day + 1 });
  const boat = boatKind(s)!;
  report.text = `${BOAT_NAME[boat]}을(를) 물가로 끌어다 놓았다. 내일 새벽, 물이 빠질 때 떠난다. 정하고 나니 파도 소리가 다르게 들린다.`;
}

/** 국면의 준비 하나를 마친다 */
function doPrep(ctx: Ctx, key: string, report: ActionReport): void {
  const s = ctx.s;
  const d = prepDef(key);
  if (!d) return;
  report.title = d.prep.label;
  for (const [k, v] of Object.entries(d.prep.cost ?? {})) changeRes(ctx, k as never, -(v ?? 0));
  for (const [k, v] of Object.entries(d.prep.mats ?? {})) applyEffects(ctx, [{ mat: k, count: -(v ?? 0) }]);
  s.arcs![d.arc.id]!.done.push(d.prep.id);
  report.text = d.prep.text;
  s.today.push(`prep:${key}`);
  const before = s.eveningQueue.length;
  applyEffects(ctx, d.prep.fx);
  // 준비하다 알게 된 일(해골 깃발 …)은 그 자리에서 벌어진다
  if (s.eveningQueue.length > before) ctx.urgent = { event: s.eveningQueue.shift()! };
  const run = s.arcs?.[d.arc.id];
  if (run) ctx.notes.push(`${d.arc.emoji} ${d.arc.name}: 준비 ${run.done.length}/${d.arc.prep.length}`);
  if (companions(s).length) changeLeadership(ctx, 1);
}

/** 사람들과의 일: talk 이야기 / watch 미행 / expel 추방 회의 / campaign 리더 투표 / leave 몰래 떠날 채비 */
function doPeople(ctx: Ctx, arg: string, report: ActionReport): void {
  const s = ctx.s;
  const [what, id] = arg.split(':');
  const m = companions(s).find((x) => x.id === id);
  if (what === 'campaign') {
    report.title = '리더 투표';
    s.flags.campaignAt = s.day;
    const { chance } = computeChance(ctx, { base: 52, kind: 'vote' });
    const r = rollCheck(ctx, chance, '리더 투표');
    if (r.result === 'ok' || r.result === 'crit') {
      s.leader = undefined;
      changeLeadership(ctx, 6);
      report.text = '손을 셌다. 생각보다 많은 손이 올라와 있었다. 물고기 꿰던 막대기가 다시 내 손에 돌아왔다.';
    } else {
      changeLeadership(ctx, -5);
      report.text = '손을 셌다. 세는 데 오래 걸리지 않았다.';
    }
    return;
  }
  if (what === 'leave') {
    report.title = '떠날 채비';
    s.eveningQueue.unshift('S8');
    report.text = '다들 일하는 사이 짐을 추렸다. 다섯 칸에 들어갈 것, 들어가지 않을 것. 해가 지면 정해야 한다.';
    return;
  }
  if (!m) return;
  if (what === 'talk') {
    report.title = `${m.name}와(과) 이야기`;
    s.today.push(arg);
    changeTrust(m, 7);
    changeLeadership(ctx, 1);
    changeGauge(ctx, m, 'mental', 4);
    changeGauge(ctx, player(s), 'mental', 2);
    report.text = ctx.rng.pick([
      `${m.name}와(과) 나란히 앉아 그물을 손질했다. 말은 손보다 느렸고, 손보다 깊었다.`,
      `${m.name}이(가) 집 이야기를 했다. 끝까지 들었다. 듣는 것 말고는 해 줄 게 없었는데, 그걸로 됐다고 했다.`,
      `${m.name}와(과) 해변을 걸었다. 발자국 두 줄이 나란히 남았다가 파도에 지워졌다.`,
    ]);
    if (m.trait && !m.traitRevealed && ctx.rng.chance(0.35)) {
      m.traitRevealed = true;
      ctx.notes.push(`${m.name}이(가) 어떤 사람인지 감이 온다.`);
    }
    if (m.spy === 'hidden' && ctx.rng.chance(0.22)) {
      ctx.notes.push(`어제 한 이야기와 오늘 한 이야기가 조금 다르다.`);
      if (raiseSuspicion(ctx, m)) ctx.urgent = { event: 'S5', actorId: m.id };
    }
    return;
  }
  if (what === 'watch') {
    report.title = `${m.name}의 뒤를 밟다`;
    s.today.push('watch');
    const check: CheckDef = { base: 52, kind: 'normal', mods: [{ weather: ['fog', 'rain'], add: 12 }, { pet: 'dog', add: 8 }] };
    const { chance } = computeChance(ctx, check);
    const r = rollCheck(ctx, chance, '미행');
    if (r.result === 'ok' || r.result === 'crit') {
      const by = r.result === 'crit' || (m.suspect ?? 0) > 0 ? 2 : 1;
      report.text = m.spy
        ? `${m.name}은(는) 일을 하다 말고 자꾸 바다 쪽을 봤다. 해변 바위 밑에 무언가를 숨기는 것도 같았다.`
        : `${m.name}은(는) 하루 종일 일하고, 하품하고, 혼자 노래를 흥얼거렸다.`;
      if (!m.traitRevealed && ctx.rng.chance(0.5)) {
        m.traitRevealed = true;
        ctx.notes.push(`${m.name}이(가) 어떤 사람인지 알 것 같다.`);
      }
      if (m.spy || by === 2) {
        if (raiseSuspicion(ctx, m, by)) ctx.urgent = { event: 'S5', actorId: m.id };
      } else {
        m.cleared = true;
        ctx.notes.push(`👀 ${m.name}은(는) 결백해 보인다.`);
      }
    } else {
      changeTrust(m, r.result === 'fumble' ? -16 : -8);
      report.text = `${m.name}이(가) 홱 돌아봤다. "뭐 하세요?" 조개를 줍는 중이라고 했다. 숲 한가운데였다.`;
      if (m.spy === 'hidden') s.flags.spyHeat = (s.flags.spyHeat ?? 0) + 1;
    }
    return;
  }
  // 추방 회의
  const info = expelInfo(s, m);
  report.title = `추방 회의: ${m.name}`;
  s.flags.expelAt = s.day;
  if (m.spy === 'known') m.spy = 'exposed';
  const yes: string[] = ['나'];
  const no: string[] = [];
  for (const v of info.voters) (ctx.rng.chance(v.chance / 100) ? yes : no).push(v.person.name);
  const passed = votePasses(s, yes.length - 1, info.voters.length);
  no.push(m.name);
  ctx.notes.push(`✋ 찬성 ${yes.length} (${yes.join(', ')}) · 반대 ${no.length} (${no.join(', ')})`);
  if (passed) {
    const surprise = info.evidence === 'none' && !!m.spy;
    report.text = `모닥불 앞에서 손을 들었다. ${m.name}은(는) 아무 말 없이 짐을 쌌다. 짐은 작았다.`;
    if (surprise) ctx.notes.push(`짐 사이에서 해골이 새겨진 등불이 굴러 나왔다. ${m.name}은(는) 해적의 끄나풀이었다.`);
    expelCompanion(ctx, m, info.evidence !== 'none' || surprise);
    s.moments.push({ day: s.day, text: `${m.name}을(를) 투표로 추방했다`, good: info.evidence !== 'none' || surprise });
  } else {
    report.text = `손이 모자랐다. ${m.name}이(가) 나를 똑바로 봤다. 앞으로 매일 저 눈과 밥을 먹어야 한다.`;
    changeLeadership(ctx, -8);
    changeTrust(m, -25);
    for (const o of companions(s)) if (o.id !== m.id) changeTrust(o, -4);
    if (m.spy && m.spy !== 'turned') {
      ctx.notes.push('그날 밤을 기다릴 것도 없었다.');
      spyFlees(ctx, m, 3);
    }
  }
}

/** 캠프로 돌아가는 길 (하루 마무리 때) */
export function returnToCamp(ctx: Ctx): string | null {
  const s = ctx.s;
  if (s.loc === 'camp') return null;
  const route = findRoute(s, s.loc, 'camp');
  if (!route) {
    s.loc = 'camp';
    return null;
  }
  const from = s.clock;
  const report: ActionReport = { title: '', text: '', notes: [], deltas: {}, from };
  doTravel(ctx, 'camp', report);
  return `${fmtClock(from)} 짐을 챙겨 캠프로 돌아왔다. (${fmtDuration(s.clock - from)} 걸림)${ctx.notes.length ? ' ' + ctx.notes.join(' ') : ''}`;
}

/**
 * 사건 데이터(YAML)의 조건·효과·판정을 해석하는 작은 인터프리터.
 * 모든 함수는 ctx.s(RunState 사본)를 직접 고친다 — 엔진이 매 단계마다 사본을 만들어 넘긴다.
 */
import { content } from '../content';
import type { ArcId, CheckDef, CheckKind, Cond, Effect, HurtKind, MatId, Outcome, ResId, SpyState, StatusId, Weather, ZoneId } from '../content/types';
import { RES_IDS, ZONE_IDS } from '../content/types';
import { arcLeft, endArc, prepDef, prepDone, startArc } from './arcs';
import { nightForecast, canFire } from './climate';
import { fixJosa } from './journal';
import { avgTrust, depart, leaderIsMe, leadershipOf, rivalLeader, spyChanceFor, spyOf } from './party';
import { Rng } from '../core/rng';
import { landfallBonus, makeVoyage } from './voyage';
import { daylightLowTide, fmtClock, herePlace, isDark } from './world';
import {
  BALANCE,
  type CheckResult,
  type Departed,
  type Person,
  type RunState,
  RES_INFO,
  STATUS_INFO,
  TRAIT_INFO,
  ZONE_NAMES,
  bal,
  baseStage,
  byDay,
  seasonOf,
  warmthOf,
  wetOf,
  clamp,
  companions,
  getItem,
  hasItem,
  player,
} from './state';

export interface Ctx {
  s: RunState;
  rng: Rng;
  actor?: Person;
  /** 결과 텍스트 뒤에 붙는 부가 문장 (물건 획득 등) */
  notes: string[];
  /** 이번 해결에서 생긴 수치 변화 (결과 화면 표시용) */
  deltas: Record<string, number>;
  /** 대성공·대실패 때 수치 배율 */
  scalePos?: number;
  scaleNeg?: number;
  good?: boolean;
  /** 지금 처리 중인 큐 (연쇄 delay 0 삽입 위치) */
  queue?: 'morning' | 'evening';
  /** 낮의 행동 도중 그 자리에서 바로 벌어져야 하는 사건 (정체를 알아챔, 길을 잃음 …) */
  urgent?: { event: string; actorId?: string };
  /** 절정 사건을 처리하는 중인가 (날이 갈수록 커지는 피해를 덜 받는다) */
  climax?: boolean;
  /** 위기 사건을 처리하는 중인가 (커지는 피해를 crisisHarm 만큼 받는다) */
  crisis?: boolean;
  /** 지금 깎이는 체력의 원인 (기본: 사고) */
  hurtKind?: HurtKind;
  /** 이번 처리에서 이미 활약으로 센 물건 */
  credited?: Set<string>;
}

export function makeCtx(s: RunState, extra: Partial<Ctx> = {}): Ctx {
  const rng = new Rng(0);
  rng.state = s.rng;
  return { s, rng, notes: [], deltas: {}, ...extra };
}

/** ctx 사용이 끝나면 난수 상태를 저장 */
export function commit(ctx: Ctx): void {
  ctx.s.rng = ctx.rng.state;
}

const arr = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

export function petPresent(s: RunState): boolean {
  return !!s.pet && s.pet.alive && !s.pet.missing;
}

function flagValue(s: RunState, name: string): number {
  if (name === 'hasLost') return s.lostItems.length > 0 ? 1 : 0;
  // 끄나풀이 합류한 지 며칠째인가, 두고 온 동료가 있는가
  if (name === 'seaLeg') return s.voyage?.leg ?? 0;
  if (name === 'spyAge') return s.flags.spyDay ? s.day - s.flags.spyDay : 0;
  if (name === 'leftBehind') return (s.departed ?? []).filter((d) => d.how === 'abandoned').length;
  return s.flags[name] ?? 0;
}

export function evalCond(ctx: Ctx, c: Cond | undefined): boolean {
  if (!c) return true;
  const s = ctx.s;
  const p = player(s);
  if (c.dayMin !== undefined && s.day < c.dayMin) return false;
  if (c.dayMax !== undefined && s.day > c.dayMax) return false;
  if (c.weather && !c.weather.includes(s.weather)) return false;
  for (const id of arr(c.has)) if (!hasItem(s, id)) return false;
  if (c.hasAny && !c.hasAny.some((id) => hasItem(s, id))) return false;
  for (const id of arr(c.lacks)) if (hasItem(s, id)) return false;
  for (const f of arr(c.facility)) if (!s.facilities.includes(f)) return false;
  if (c.facilityAny && !c.facilityAny.some((f) => s.facilities.includes(f))) return false;
  for (const f of arr(c.noFacility)) if (s.facilities.includes(f)) return false;
  for (const z of arr(c.zone)) if (!s.zones[z].found) return false;
  if (c.noZone && s.zones[c.noZone].found) return false;
  if (c.today !== undefined && !arr(c.today).some((t) => s.today.includes(t))) return false;
  if (c.people !== undefined && s.people.length < c.people) return false;
  if (c.peopleMax !== undefined && s.people.length > c.peopleMax) return false;
  if (c.pet) {
    if (!petPresent(s)) return false;
    if (c.pet !== 'any' && s.pet!.kind !== c.pet) return false;
  }
  if (c.noPet && petPresent(s)) return false;
  if (c.status && !p.statuses.some((st) => st.id === c.status)) return false;
  if (c.noStatus && p.statuses.some((st) => st.id === c.noStatus)) return false;
  if (c.mentalMax !== undefined && p.mental > c.mentalMax) return false;
  if (c.mentalMin !== undefined && p.mental < c.mentalMin) return false;
  if (c.hpMax !== undefined && p.health > c.hpMax) return false;
  if (c.hpMin !== undefined && p.health < c.hpMin) return false;
  for (const [k, v] of Object.entries(c.res ?? {})) if (s.res[k as ResId] < (v ?? 0)) return false;
  for (const [k, v] of Object.entries(c.resMax ?? {})) if (s.res[k as ResId] > (v ?? 0)) return false;
  for (const f of arr(c.flag)) if (flagValue(s, f) <= 0) return false;
  for (const f of arr(c.noFlag)) if (flagValue(s, f) > 0) return false;
  for (const [k, v] of Object.entries(c.flagMin ?? {})) if (flagValue(s, k) < v) return false;
  if (c.timer && (s.flags[c.timer] ?? -1) < s.day) return false;
  if (c.noTimer && (s.flags[c.noTimer] ?? -1) >= s.day) return false;
  if (c.rule && !s.rules.includes(c.rule)) return false;
  if (c.noRule && s.rules.includes(c.noRule)) return false;
  if (c.rulesMin !== undefined && s.rules.length < c.rulesMin) return false;
  if (c.rulesMax !== undefined && s.rules.length > c.rulesMax) return false;
  if (c.trait && !companions(s).some((m) => m.trait === c.trait)) return false;
  if (c.actorTrait && ctx.actor?.trait !== c.actorTrait) return false;
  if (c.drifted !== undefined && s.drifted !== c.drifted) return false;
  if (c.stage !== undefined && baseStage(s) < c.stage) return false;
  if (c.path && s.path !== c.path) return false;
  if (c.job && s.job !== c.job) return false;
  if (c.arc && !arr(c.arc).some((id) => s.arcs?.[id])) return false;
  if (c.noArc && arr(c.noArc).some((id) => s.arcs?.[id])) return false;
  for (const [id, n] of Object.entries(c.arcLeft ?? {})) {
    const left = arcLeft(s, id as ArcId);
    if (left === null || left > (n ?? 0)) return false;
  }
  for (const key of arr(c.prep)) if (!prepDone(s, key)) return false;
  for (const [id, n] of Object.entries(c.prepMin ?? {})) if ((s.arcs?.[id as ArcId]?.done.length ?? 0) < (n ?? 0)) return false;
  if (c.leadershipMin !== undefined && leadershipOf(s) < c.leadershipMin) return false;
  if (c.leadershipMax !== undefined && leadershipOf(s) > c.leadershipMax) return false;
  if (c.trustMin !== undefined && (companions(s).length === 0 || avgTrust(s) < c.trustMin)) return false;
  if (c.actorTrustMin !== undefined && (ctx.actor?.trust ?? 0) < c.actorTrustMin) return false;
  if (c.leader && (c.leader === 'me') !== leaderIsMe(s)) return false;
  if (c.spy) {
    if (c.spy === 'none') {
      if (spyOf(s)) return false;
    } else if (!spyOf(s, arr(c.spy as SpyState | SpyState[]))) return false;
  }
  if (c.actorSpy !== undefined && !!ctx.actor?.spy !== c.actorSpy) return false;
  if (c.warmMax !== undefined && warmthOf(p) > c.warmMax) return false;
  if (c.warmMin !== undefined && warmthOf(p) < c.warmMin) return false;
  if (c.wetMin !== undefined && wetOf(s) < c.wetMin) return false;
  if (c.bed && !arr(c.bed).includes(s.bed ?? 'camp')) return false;
  if (c.nightMax !== undefined && nightForecast(s).warm > c.nightMax) return false;
  if (c.fire !== undefined && canFire(s, s.bed ?? 'camp') !== c.fire) return false;
  if (c.night !== undefined && isNightScene(ctx) !== c.night) return false;
  if (c.lowTide !== undefined && (daylightLowTide(s.day) !== undefined) !== c.lowTide) return false;
  if (c.season && !arr(c.season).includes(seasonOf(s))) return false;
  if (c.dish && !arr(c.dish).some((d) => s.dishes?.includes(d))) return false;
  if (c.dishesMin !== undefined && (s.dishes?.length ?? 0) < c.dishesMin) return false;
  for (const [k, v] of Object.entries(c.mat ?? {})) if ((s.mats?.[k as MatId] ?? 0) < (v ?? 0)) return false;
  if (c.voyage !== undefined && !!s.voyage !== c.voyage) return false;
  if (c.hullMax !== undefined && (s.voyage?.hull ?? 100) > c.hullMax) return false;
  if (c.any && !c.any.some((sub) => evalCond(ctx, sub))) return false;
  if (c.not && evalCond(ctx, c.not)) return false;
  // 무작위 관문은 맨 마지막에 (다른 조건이 맞을 때만 난수를 소비)
  if (c.chance !== undefined && !ctx.rng.chance(c.chance)) return false;
  return true;
}

// ─────────────── 수치 변화 ───────────────

export function addDelta(ctx: Ctx, key: string, n: number): void {
  if (!n) return;
  ctx.deltas[key] = (ctx.deltas[key] ?? 0) + n;
  ctx.s.page.deltas[key] = (ctx.s.page.deltas[key] ?? 0) + n;
}

/** 사건에서 깎이는 체력: 날이 갈수록 커진다 */
/** 사건의 체력 피해: 날이 갈수록 커진다 (BALANCE.eventHarm) */
export function harm(ctx: Ctx, n: number): number {
  const v = scaled(ctx, n);
  if (v >= 0) return v;
  const mul = byDay(bal(ctx.s).eventHarm, ctx.s.day, 1);
  // 절정 사건(대단원·해적·항해)은 처음부터 막바지를 보고 쓴 수치라 조금만 더한다
  const rate = ctx.climax ? BALANCE.climaxHarm : ctx.crisis ? bal(ctx.s).crisisHarm : 1;
  return Math.round(v * (1 + (mul - 1) * rate));
}

function scaled(ctx: Ctx, n: number): number {
  if (n > 0 && ctx.scalePos) return Math.ceil(n * ctx.scalePos);
  if (n < 0 && ctx.scaleNeg) return Math.floor(n * ctx.scaleNeg);
  return n;
}

export function changeRes(ctx: Ctx, key: ResId, n: number): void {
  const before = ctx.s.res[key];
  ctx.s.res[key] = Math.max(0, before + n);
  addDelta(ctx, key, ctx.s.res[key] - before);
}

export function changeGauge(
  ctx: Ctx,
  person: Person,
  gauge: 'health' | 'mental' | 'hunger' | 'thirst' | 'warmth',
  n: number,
): void {
  const before = person[gauge] ?? warmthOf(person);
  person[gauge] = clamp(before + n);
  if (!person.isPlayer) return;
  addDelta(ctx, gauge, gauge === 'warmth' ? Math.round(person[gauge]!) - Math.round(before) : person[gauge]! - before);
  if (gauge === 'health' && person.health < before) {
    recordHurt(ctx.s, ctx.hurtKind ?? 'accident', before - person.health);
    // 쓰러진 자리가 캠프 밖이었는가 (험한 곳에서 다쳐 돌아오지 못하면 '탐험 중 실종')
    if (person.health <= 0 && before > 0) {
      if (herePlace(ctx.s) !== 'camp') ctx.s.flags.fellAway = 1;
      else delete ctx.s.flags.fellAway;
    }
  }
}

/** 주인공이 무엇에 얼마나 다쳤는지 적어 둔다 (죽으면 요즘 가장 크게 다친 것이 사인이 된다) */
export function recordHurt(s: RunState, kind: HurtKind, n: number): void {
  const hurt = (s.hurt ??= {});
  hurt[kind] = (hurt[kind] ?? 0) + n;
}

export function changeLeadership(ctx: Ctx, n: number): void {
  const before = leadershipOf(ctx.s);
  // 높을수록 더디게 쌓이고, 잃을 때는 그대로 잃는다
  const gain = n > 0 ? n * clamp(1.1 - before / 100, 0.15, 1) : n;
  ctx.s.leadership = clamp(before + gain);
  addDelta(ctx, 'leadership', Math.round(ctx.s.leadership - before));
}

export function changeTrust(who: Person | undefined, n: number): void {
  if (who && !who.isPlayer) who.trust = clamp(who.trust + n);
}

export function addStatus(ctx: Ctx, person: Person, id: StatusId): void {
  const existing = person.statuses.find((st) => st.id === id);
  if (existing) existing.days = 0;
  else {
    person.statuses.push({ id, days: 0 });
    if (person.isPlayer) ctx.notes.push(`${STATUS_INFO[id].emoji} ${STATUS_INFO[id].name} 상태가 되었다.`);
  }
  if (id === 'heatstroke' && person.isPlayer && !ctx.s.flags.heatSkip) {
    const add = Math.max(0, 2 - ctx.s.skipNext);
    ctx.s.skipNext += add;
    ctx.s.flags.heatSkip = add; // 오늘 안에 다스리면 내일 늦잠은 없던 일이 된다
    ctx.notes.push('이대로 자면 내일은 한낮이 되어서야 일어난다. 오늘 캠프에서 푹 쉬면 낫는다.');
  }
  if (id === 'injury' && person.isPlayer) ctx.s.flags.injuryDays = 0;
}

/** 낮에 일사병을 다스렸다: 다음 날 늦잠도 함께 걷힌다 */
export function coolDown(ctx: Ctx): void {
  const s = ctx.s;
  const p = player(s);
  if (!p.statuses.some((st) => st.id === 'heatstroke')) return;
  cureStatus(ctx, p, 'heatstroke');
  s.skipNext = Math.max(0, s.skipNext - (s.flags.heatSkip ?? 0));
  s.flags.heatSkip = 0;
  ctx.notes.push('🥵 열이 내렸다. 내일은 제시간에 일어날 수 있다.');
}

export function cureStatus(ctx: Ctx, person: Person, id: StatusId): void {
  const before = person.statuses.length;
  person.statuses = person.statuses.filter((st) => st.id !== id);
  if (person.isPlayer && before !== person.statuses.length) {
    ctx.notes.push(`${STATUS_INFO[id].name}이(가) 나았다.`);
    if (id === 'injury') ctx.s.flags.injuryDays = 0;
  }
}

// ─────────────── 물건 ───────────────

export function itemName(id: string): string {
  const def = content.itemMap[id];
  return def ? `${def.emoji} ${def.name}` : id;
}

function josa(word: string, withBatchim: string, without: string): string {
  const last = word.charCodeAt(word.length - 1);
  if (last < 0xac00 || last > 0xd7a3) return withBatchim;
  return (last - 0xac00) % 28 === 0 ? without : withBatchim;
}

export function eul(word: string): string {
  return word + josa(word, '을', '를');
}

export function addItem(ctx: Ctx, id: string, fromBag = false): void {
  const def = content.itemMap[id];
  if (!def) return;
  const s = ctx.s;
  const existing = s.items.find((it) => it.id === id);
  if (existing && existing.charges !== undefined && def.charges) {
    existing.charges += ctx.rng.int(def.charges[0], def.charges[1]);
    return;
  }
  if (existing) return; // 같은 물건 중복 소유는 하지 않는다
  const item = { uid: s.nextUid++, id, fromBag, charges: undefined as number | undefined, secret: undefined as number | undefined };
  if (def.charges) item.charges = ctx.rng.int(def.charges[0], def.charges[1]);
  if (id === 'handbag') item.secret = ctx.rng.chance(0.5) ? 1 : 0;
  s.items.push(item);
}

function randomItemId(ctx: Ctx, mode: 'random' | 'wreck'): string | undefined {
  const owned = new Set(ctx.s.items.map((i) => i.id));
  const pool = content.items.filter((i) => i.tag !== 'pet' && !i.craftOnly && !owned.has(i.id) && !['seeds'].includes(i.id));
  return ctx.rng.weighted(pool, (i) => {
    if (mode === 'wreck' && ['tool', 'signal', 'medical', 'shelter'].includes(i.tag)) return 3;
    if (i.tag === 'food' || i.tag === 'water') return 0.6; // 식량·물 물건은 자원으로 바뀌므로 덜 나오게
    return 1;
  })?.id;
}

export function gainItem(ctx: Ctx, what: string): void {
  const s = ctx.s;
  let id: string | undefined = what;
  if (what === 'lost') {
    if (s.lostItems.length === 0) id = randomItemId(ctx, 'random');
    else {
      id = ctx.rng.pick(s.lostItems);
      s.lostItems = s.lostItems.filter((x) => x !== id);
    }
  } else if (what === 'random' || what === 'wreck') {
    id = randomItemId(ctx, what);
  }
  if (!id) {
    changeRes(ctx, 'materials', 3);
    ctx.notes.push('쓸 만한 물건 대신 자재를 챙겼다.');
    return;
  }
  // 식량·물 물건은 바로 자원으로
  const converted = convertConsumable(ctx, id);
  if (!converted) addItem(ctx, id);
  ctx.notes.push(`${eul(itemName(id))} 얻었다.`);
}

/** 식량·물 물건은 상륙/획득 시 자원으로 바뀐다. 바뀌었으면 true */
export function convertConsumable(ctx: Ctx, id: string): boolean {
  const s = ctx.s;
  if (['ramen', 'canned', 'rice', 'chocolate', 'bottled_water'].includes(id)) creditItem(ctx, id);
  switch (id) {
    case 'ramen':
      changeRes(ctx, 'ramen', 7);
      return true;
    case 'canned':
      changeRes(ctx, 'food', 5);
      s.flags.cans = 1;
      if (ctx.rng.chance(0.1)) s.chains.push({ id: 'H1', day: s.day + 1 });
      return true;
    case 'rice':
      changeRes(ctx, 'rice', 12);
      return true;
    case 'chocolate': {
      const melted = ctx.rng.chance(0.3);
      changeRes(ctx, 'food', melted ? 1 : 2);
      changeGauge(ctx, player(s), 'mental', 12);
      if (melted) ctx.notes.push('초콜릿이 녹아서 반쯤 흘러내렸다.');
      return true;
    }
    case 'bottled_water':
      changeRes(ctx, 'water', 6);
      s.flags.bottles = (s.flags.bottles ?? 0) + 6;
      return true;
    default:
      return false;
  }
}

export function loseItem(ctx: Ctx, what: string): void {
  const s = ctx.s;
  let target = what === 'random' ? undefined : s.items.find((it) => it.id === what);
  if (what === 'random') {
    if (s.items.length === 0) {
      // 잃을 물건이 없으면 자원을 잃는다
      const k = ctx.rng.pick<ResId>(['food', 'water', 'materials', 'wood']);
      const before = s.res[k];
      changeRes(ctx, k, -2);
      if (before > s.res[k]) ctx.notes.push(fixJosa(`${RES_INFO[k].emoji} ${RES_INFO[k].name} ${before - s.res[k]}을(를) 잃었다.`));
      return;
    }
    target = ctx.rng.pick(s.items);
  }
  if (!target) return;
  s.items = s.items.filter((it) => it.uid !== target!.uid);
  ctx.notes.push(`${eul(itemName(target.id))} 잃었다.`);
}

/** 물건이 도움이 된 순간을 센다 (엔딩의 '가방 속 물건 활약'). note가 있으면 결과에 한 줄 보탠다 */
export function creditItem(ctx: Ctx, id: string, note?: string): void {
  if (!content.itemMap[id]) return;
  if (note) ctx.notes.push(note);
  // 한 번의 행동·선택에서는 한 번만 센다
  ctx.credited ??= new Set();
  if (ctx.credited.has(id)) return;
  ctx.credited.add(id);
  const st = ctx.s.stats;
  st.itemHelps ??= {};
  st.itemHelps[id] = (st.itemHelps[id] ?? 0) + 1;
}

export function useItemCharge(ctx: Ctx, id: string, n = 1): void {
  const it = getItem(ctx.s, id);
  if (it) creditItem(ctx, id);
  if (!it || it.charges === undefined) return;
  it.charges = Math.max(0, it.charges - n);
  if (it.charges === 0) {
    if (id === 'lighter') ctx.s.chains.push({ id: 'I4', day: ctx.s.day });
    else ctx.notes.push(`${itemName(id)}: 다 썼다.`);
  }
}

// ─────────────── 동료 ───────────────

const NAMES = ['민수', '지영', '박 씨', '김 과장', '레오', '순자 할머니', '태호', '유진', '마이크', '하루', '도윤', '서연', '봉구', '미란'];
const EMOJIS = ['🧑', '👩', '🧔', '👵', '👨‍🦱', '👱', '🧑‍🦰', '👨‍🦳'];

export function makeCompanion(ctx: Ctx, template: string): Person {
  const s = ctx.s;
  const used = new Set(s.people.map((p) => p.name));
  const free = NAMES.filter((n) => !used.has(n));
  let name = free.length ? ctx.rng.pick(free) : `생존자${s.people.length}`;
  let emoji = ctx.rng.pick(EMOJIS);
  if (template === 'cook') {
    name = `요리사 ${name}`;
    emoji = '🧑‍🍳';
  } else if (template === 'crew') {
    name = `승무원 ${name}`;
    emoji = '👮';
  } else if (template === 'expert') {
    name = `전문가 ${name}`;
    emoji = '🤓';
  } else if (template === 'hermit') {
    name = '먼저 온 노인';
    emoji = '🧙';
  }
  const trait = template === 'hermit'
    ? 'diligent'
    : ctx.rng.weighted(['diligent', 'lazy', 'thief', 'liar'] as const, (t) => ({ diligent: 35, lazy: 25, thief: 20, liar: 20 })[t])!;
  const spy = ctx.rng.chance(spyChanceFor(s, trait, template));
  if (spy) {
    s.flags.spyIn = 1;
    s.flags.spyDay = s.day;
  }
  return {
    id: `c${s.nextUid++}`,
    name,
    emoji,
    spy: spy ? 'hidden' : undefined,
    hunger: 45,
    thirst: 45,
    health: template === 'crew' ? 45 : 70,
    mental: 55,
    statuses: [],
    trait,
    traitRevealed: false,
    trust: 50,
    template: template as Person['template'],
    joinedDay: s.day,
    zeroMentalDays: 0,
  };
}

export function removeCompanion(ctx: Ctx, who: Person | undefined, reason: string, how: Departed['how'] = 'left'): void {
  if (!who || who.isPlayer) return;
  ctx.s.people = ctx.s.people.filter((p) => p.id !== who.id);
  depart(ctx.s, who, how);
  if (reason) ctx.notes.push(fixJosa(reason.replace('{name}', who.name)));
}

/** 의심이 쌓인다. 2가 되면 그 사람의 정체를 알아챈다 (결백하면 의심을 거둔다). 알아챘으면 true */
export function raiseSuspicion(ctx: Ctx, who: Person | undefined, n = 1): boolean {
  if (!who || who.isPlayer || who.cleared) return false;
  who.suspect = Math.min(2, (who.suspect ?? 0) + n);
  if (who.suspect < 2) {
    ctx.notes.push(fixJosa(`👀 ${who.name}이(가) 수상하다.`));
    return false;
  }
  if (!who.spy) {
    who.cleared = true;
    who.suspect = 0;
    ctx.notes.push(fixJosa(`👀 ${who.name}은(는) 결백하다. 의심한 게 미안해졌다.`));
    return false;
  }
  if (who.spy === 'hidden') {
    who.spy = 'known';
    return true;
  }
  return false;
}

/** 쫓아낸다. 명분 없는 추방은 남은 사람들을 겁먹게 한다 */
export function expelCompanion(ctx: Ctx, who: Person, just: boolean): void {
  const s = ctx.s;
  removeCompanion(ctx, who, '{name}은(는) 정글 쪽으로 걸어갔다.', 'expelled');
  s.stats.companionsLost++;
  if (just) {
    changeLeadership(ctx, 5);
    for (const m of companions(s)) changeTrust(m, 4);
  } else {
    changeLeadership(ctx, -4);
    changeGauge(ctx, player(s), 'mental', -6);
    for (const m of companions(s)) changeTrust(m, -10);
    ctx.notes.push('다음은 누구 차례인지, 다들 속으로 세고 있다.');
  }
  if (who.spy && who.spy !== 'turned') {
    // 길잡이를 잃은 해적은 섬을 찾는 데 더 오래 걸린다. 쫓겨난 끄나풀은 돌아올 수도 있다
    s.flags.spyGone = 1;
    delete s.flags.guide;
    const raid = s.arcs?.raid;
    if (raid) {
      raid.due += 2;
      ctx.notes.push('🏴‍☠️ 길잡이를 잃은 해적은 이틀쯤 늦어질 것이다.');
    } else if (ctx.rng.chance(0.5)) s.chains.push({ id: 'S10', day: s.day + ctx.rng.int(3, 5) });
  } else if (who.trait === 'thief' && s.res.food > 0) {
    changeRes(ctx, 'food', -2);
    ctx.notes.push('가면서도 식량을 한 움큼 챙겨 갔다.');
  }
}

/** 끄나풀이 달아난다: 식량을 챙겨 사라지고, 곧 해적을 데리고 온다 */
export function spyFlees(ctx: Ctx, who: Person | undefined, days = 2): void {
  const s = ctx.s;
  const spy = who?.spy ? who : spyOf(s, ['hidden', 'known', 'exposed']);
  if (!spy) return;
  removeCompanion(ctx, spy, '{name}은(는) 어둠 속으로 사라졌다.', 'fled');
  s.stats.companionsLost++;
  changeRes(ctx, 'food', -2);
  s.flags.guide = 1;
  openArc(ctx, 'raid', days);
}

/** 몰래 떠난다: 캠프와 시설, 들고 갈 수 없는 것을 두고 은신처에서 다시 시작한다 */
export function fleeCamp(ctx: Ctx, mode: 'alone' | 'trusted' | 'all'): void {
  const s = ctx.s;
  const mates = companions(s);
  const loyal = mates.filter((m) => !m.spy || m.spy === 'turned').sort((a, b) => b.trust - a.trust);
  const take = mode === 'all' ? loyal : mode === 'trusted' ? loyal.slice(0, 1) : [];
  for (const m of mates) {
    if (take.includes(m)) continue;
    removeCompanion(ctx, m, '', m.spy && m.spy !== 'turned' ? 'fled' : 'abandoned');
    s.stats.companionsLost++;
  }
  if (take.length) ctx.notes.push(fixJosa(`${take.map((m) => m.name).join(', ')}와(과) 함께 떠났다.`));
  if (s.facilities.length) ctx.notes.push(`🏚️ 두고 온 것: ${s.facilities.map((f) => content.facilityMap[f]?.name ?? f).join(', ')}`);
  s.facilities = [];
  s.buildProgress = {};
  s.gardenDay = undefined;
  s.leader = undefined;
  // 등에 질 수 있는 만큼만 (한 사람에 여섯 개씩, 금화는 전부)
  const carry = 6 * s.people.length;
  for (const k of RES_IDS) if (k !== 'gold' && s.res[k] > carry) changeRes(ctx, k, carry - s.res[k]);
  delete s.flags.guide;
  s.flags.hideout = 1;
  if (s.arcs?.raid) endArc(s, 'raid');
  s.chains.push({ id: 'S9', day: s.day + 2 });
  if (mode === 'alone' && mates.length) changeLeadership(ctx, -15);
  else if (mode === 'all') changeLeadership(ctx, 10);
}

/** 국면을 열고 알린다 */
export function openArc(ctx: Ctx, id: ArcId, days: number): void {
  const s = ctx.s;
  if (s.voyage) return;
  // 한 번 물러간 해적은 며칠은 다시 오지 않는다
  const wait = id === 'raid' ? Math.max(days, (s.flags.raidCalm ?? 0) - s.day) : days;
  const finale = id === 'storm' || id === 'volcano';
  const fresh = startArc(s, id, finale ? Math.min(wait, Math.max(1, BALANCE.maxDays - s.day)) : wait);
  const def = content.arcMap[id];
  const left = arcLeft(s, id);
  if (fresh && def) ctx.notes.push(`${def.emoji} 국면이 열렸다: ${def.name}${left ? ` (${left}일 뒤)` : ''}`);
}

// ─────────────── 효과 적용 ───────────────

export function heldName(s: RunState): string {
  const h = s.held;
  if (!h) return '뭔가';
  if (h.kind === 'item') return itemName(h.id);
  return `${RES_INFO[h.res].emoji} ${RES_INFO[h.res].name} ${h.n}`;
}

/** 지금 벌어지는 일이 해 진 뒤의 장면인가: 저녁 사건 자리이거나, 이미 어두워졌다 */
export function isNightScene(ctx: Ctx): boolean {
  const s = ctx.s;
  return ctx.queue === 'evening' || s.phase === 'evening' || isDark(s.clock);
}

export function fmt(ctx: Ctx, text: string): string {
  const low = text.includes('{lowtide}') ? daylightLowTide(ctx.s.day) : undefined;
  return fixJosa(
    text
      .replace(/\{lowtide\}/g, low === undefined ? '한낮' : fmtClock(low))
      .replace(/\{actor\}/g, ctx.actor?.name ?? '누군가')
      .replace(/\{pet\}/g, ctx.s.pet?.name ?? '녀석')
      .replace(/\{stolen\}/g, heldName(ctx.s)),
  );
}

/** 원숭이 등이 낚아챌 대상을 정한다. 실제로 잃는 건 { lose: stolen } 효과에서 */
function pickStolen(ctx: Ctx): void {
  const s = ctx.s;
  // 원숭이가 좋아하는 물건 (냄비·핸드백·반짝이는 것) 우선
  const favored = ['pot', 'handbag', 'mirror', 'smartphone', 'charm', 'whistle'];
  const items = s.items.filter((it) => it.charges === undefined || it.charges > 0);
  if (items.length && ctx.rng.chance(0.65)) {
    const it = ctx.rng.weighted(items, (x) => (favored.includes(x.id) ? 3 : 1))!;
    s.held = { kind: 'item', id: it.id };
    return;
  }
  const res = (['ramen', 'food', 'water'] as ResId[]).filter((k) => s.res[k] > 0);
  if (res.length) {
    const k = res[0];
    s.held = { kind: 'res', res: k, n: Math.min(s.res[k], k === 'ramen' ? 2 : 2) };
    return;
  }
  s.held = { kind: 'res', res: 'materials', n: Math.max(1, Math.min(2, s.res.materials)) };
}

function loseHeld(ctx: Ctx): void {
  const s = ctx.s;
  const h = s.held;
  if (!h) return;
  if (h.kind === 'item') loseItem(ctx, h.id);
  else changeRes(ctx, h.res, -h.n);
  // s.held 는 사건 카드를 닫을 때(continueEvent) 지운다 — 결과 화면에서도 무엇을 잃었는지 보이게
}

function scheduleChain(ctx: Ctx, id: string, delayRaw: unknown): void {
  const s = ctx.s;
  let delay = 1;
  if (Array.isArray(delayRaw)) delay = ctx.rng.int(Number(delayRaw[0]), Number(delayRaw[1]));
  else if (typeof delayRaw === 'number') delay = delayRaw;
  if (delay <= 0) {
    const def = content.eventMap[id];
    // 낮의 현장에서 이어지는 일은 그 자리에서 (발자국을 따라가니 사람이, 동굴 소리를 쫓아가니 상자가)
    if (s.phase === 'field') (s.fieldQueue ??= []).unshift(id);
    else if (ctx.queue === 'morning' && def?.time === 'morning') s.morningQueue.unshift(id);
    else s.eveningQueue.unshift(id);
    if (ctx.actor) s.queueActors[id] = ctx.actor.id;
    return;
  }
  s.chains.push({ id, day: s.day + delay, actorId: ctx.actor?.id });
}

/**
 * 독사에 물렸다: 어느 사건에서 물렸든 결과는 하나다. 체력이 깎이고(짐승에게 다친 것으로 센다) 물린 자리가 부상이 된다.
 * 위기 사건이라고 덜 다치지 않는다 (같은 날이면 같은 상처)
 */
function snakeBite(ctx: Ctx): void {
  const p = player(ctx.s);
  const sub = { ...ctx, hurtKind: 'beast' as const, crisis: false, climax: false };
  changeGauge(sub, p, 'health', harm(sub, bal(ctx.s).snakeBite));
  addStatus(ctx, p, 'injury');
}

export function applyEffects(ctx: Ctx, fx: Effect[] | undefined): void {
  if (!fx) return;
  const s = ctx.s;
  const p = player(s);
  for (const e of fx) {
    if ('if' in e) {
      if (evalCond(ctx, e.if as Cond)) applyEffects(ctx, e.fx as Effect[]);
      else applyEffects(ctx, e.else as Effect[]);
      continue;
    }
    if ('res' in e) {
      for (const [k, v] of Object.entries(e.res as Record<string, number>)) {
        if (RES_IDS.includes(k as ResId)) changeRes(ctx, k as ResId, scaled(ctx, v));
      }
    } else if ('hp' in e) changeGauge(ctx, p, 'health', harm(ctx, e.hp as number));
    else if ('warm' in e) changeGauge(ctx, p, 'warmth', scaled(ctx, e.warm as number));
    else if ('allWarm' in e) for (const m of s.people) changeGauge(ctx, m, 'warmth', scaled(ctx, e.allWarm as number));
    else if ('bedAt' in e) s.bed = e.bedAt as RunState['bed'];
    else if ('wet' in e) s.flags.wet = clamp(wetOf(s) + (e.wet as number));
    else if ('path' in e) s.path = e.path as RunState['path'];
    else if ('undo' in e) {
      const d = prepDef(e.undo as string);
      const a = d && s.arcs?.[d.arc.id];
      if (d && a?.done.includes(d.prep.id)) {
        a.done = a.done.filter((x) => x !== d.prep.id);
        ctx.notes.push(`💥 다시 해야 한다: ${d.prep.label}`);
      }
    } else if ('seaReturn' in e) seaReturn(ctx);
    else if ('beacon' in e) addBeacon(ctx, e.beacon as number);
    else if ('shipKind' in e) {
      // 직접 고른 배와 약속한 배는 그대로 둔다. 우연히 마주친 배에만 최근 기록을 반영한다.
      const ships = ['rescue_ship', 'rescue_fisher', 'rescue_cargo', 'rescue_cruise'];
      s.flags.shipKind = e.shipKind === 'random'
        ? ctx.rng.weighted([0, 1, 2, 3], k => [45, 22, 17, 16][k] * (s.recentEndings?.includes(ships[k]) ? 0.45 : 1))!
        : (e.shipKind as number);
    }
    else if ('mental' in e) changeGauge(ctx, p, 'mental', scaled(ctx, e.mental as number));
    else if ('hunger' in e) changeGauge(ctx, p, 'hunger', scaled(ctx, e.hunger as number));
    else if ('thirst' in e) changeGauge(ctx, p, 'thirst', scaled(ctx, e.thirst as number));
    else if ('allHp' in e) for (const m of s.people) changeGauge(ctx, m, 'health', harm(ctx, e.allHp as number));
    else if ('allMental' in e) for (const m of s.people) changeGauge(ctx, m, 'mental', scaled(ctx, e.allMental as number));
    else if ('compMental' in e) for (const m of companions(s)) changeGauge(ctx, m, 'mental', e.compMental as number);
    else if ('trust' in e) {
      for (const m of companions(s)) m.trust = clamp(m.trust + (e.trust as number));
      if (companions(s).length) addDelta(ctx, 'trust', e.trust as number);
    } else if ('bite' in e) snakeBite(ctx);
    else if ('status' in e) addStatus(ctx, p, e.status as StatusId);
    else if ('cure' in e) cureStatus(ctx, p, e.cure as StatusId);
    else if ('gain' in e) gainItem(ctx, e.gain as string);
    else if ('mat' in e) {
      const id = e.mat as MatId;
      const n = (e.count as number | undefined) ?? 1;
      (s.mats ??= {})[id] = (s.mats[id] ?? 0) + n;
      addDelta(ctx, `mat_${id}`, n);
    } else if ('steal' in e) pickStolen(ctx);
    else if ('recover' in e) {
      if (s.held) ctx.notes.push(fixJosa(`${heldName(s)}을(를) 되찾았다.`));
    } else if ('lose' in e) {
      if (e.lose === 'stolen') loseHeld(ctx);
      else loseItem(ctx, e.lose as string);
    }
    else if ('use' in e) useItemCharge(ctx, e.use as string);
    else if ('chain' in e) scheduleChain(ctx, e.chain as string, e.delay);
    else if ('flag' in e) s.flags[e.flag as string] = (e.value as number | undefined) ?? 1;
    else if ('inc' in e) s.flags[e.inc as string] = (s.flags[e.inc as string] ?? 0) + ((e.by as number | undefined) ?? 1);
    else if ('unflag' in e) delete s.flags[e.unflag as string];
    else if ('timer' in e) {
      const until = s.day + ((e.days as number | undefined) ?? 1) - 1;
      s.flags[e.timer as string] = Math.max(s.flags[e.timer as string] ?? -1, until);
    } else if ('join' in e) {
      const n = (e.count as number | undefined) ?? 1;
      for (let i = 0; i < n; i++) {
        const c = makeCompanion(ctx, e.join as string);
        s.people.push(c);
        ctx.notes.push(`${c.emoji} ${c.name}${josa(c.name, '이', '가')} 합류했다.`);
      }
    } else if ('leave' in e) {
      const comps = companions(s);
      const who = e.leave === 'actor'
        ? ctx.actor
        : e.leave === 'random'
          ? comps.length ? ctx.rng.pick(comps) : undefined
          : comps.find((m) => m.trait === e.leave);
      const how = (e.how as Departed['how'] | undefined) ?? 'left';
      removeCompanion(ctx, who, how === 'dead' ? '{name}을(를) 잃었다.' : how === 'held' ? '{name}을(를) 묶어 두었다.' : '{name}와(과) 헤어졌다.', how);
      if (who && !who.isPlayer) s.stats.companionsLost++;
    } else if ('leadership' in e) changeLeadership(ctx, scaled(ctx, e.leadership as number));
    else if ('actorTrust' in e) changeTrust(ctx.actor, e.actorTrust as number);
    else if ('leader' in e) setLeader(ctx, e.leader as string);
    else if ('arc' in e) {
      const d = e.days;
      openArc(ctx, e.arc as ArcId, Array.isArray(d) ? ctx.rng.int(Number(d[0]), Number(d[1])) : Number(d ?? 0));
    } else if ('arcDelay' in e) {
      const a = s.arcs?.[e.arcDelay as ArcId];
      if (a && a.due) a.due = Math.max(s.day + 1, a.due + ((e.by as number | undefined) ?? 1));
    } else if ('endArc' in e) endArc(s, e.endArc as ArcId);
    else if ('prepare' in e) {
      const key = e.prepare as string;
      const d = prepDef(key);
      const a = d && s.arcs?.[d.arc.id];
      if (d && a && !a.done.includes(d.prep.id)) {
        a.done.push(d.prep.id);
        ctx.notes.push(`✅ 준비: ${d.prep.label}`);
      }
    } else if ('sabotage' in e) {
      // 끄나풀이 밤사이 준비 하나를 망쳐 놓는다
      const open = (Object.keys(s.arcs ?? {}) as ArcId[]).filter((id) => id !== 'raid' && s.arcs![id]!.done.length > 0);
      const id = open.length ? ctx.rng.pick(open) : undefined;
      if (id) {
        const prepId = ctx.rng.pick(s.arcs![id]!.done);
        s.arcs![id]!.done = s.arcs![id]!.done.filter((x) => x !== prepId);
        ctx.notes.push(`💥 망가졌다: ${prepDef(`${id}.${prepId}`)?.prep.label ?? prepId}`);
      } else changeRes(ctx, 'materials', -2);
    } else if ('suspect' in e) {
      const who = e.suspect === 'actor' ? ctx.actor : spyOf(s, ['hidden']);
      if (raiseSuspicion(ctx, who, (e.by as number | undefined) ?? 1) && who) {
        const sub = { ...ctx, actor: who };
        scheduleChain(sub, 'S5', 0);
      }
    } else if ('spy' in e) {
      const who = ctx.actor?.spy ? ctx.actor : spyOf(s);
      if (e.spy === 'flee') spyFlees(ctx, who, (e.days as number | undefined) ?? 2);
      else if (who) {
        who.spy = e.spy as SpyState;
        if (e.spy === 'turned') {
          who.trust = Math.max(who.trust, 70);
          ctx.notes.push(fixJosa(`🤝 ${who.name}이(가) 이쪽으로 돌아섰다.`));
        }
      }
    } else if ('expel' in e) {
      if (ctx.actor && !ctx.actor.isPlayer) expelCompanion(ctx, ctx.actor, e.expel !== 'unjust');
    } else if ('flee' in e) fleeCamp(ctx, e.flee as 'alone' | 'trusted' | 'all');
    else if ('rescueLeft' in e) {
      // 두고 온 사람들을 데려온다
      const left = (s.departed ?? []).filter((d) => d.how === 'abandoned' && d.person);
      for (const d of left) {
        s.people.push({ ...d.person!, trust: clamp(d.person!.trust + 20) });
        ctx.notes.push(fixJosa(`${d.name}이(가) 돌아왔다.`));
      }
      s.departed = (s.departed ?? []).filter((d) => !left.includes(d));
      s.stats.companionsLost = Math.max(0, s.stats.companionsLost - left.length);
    } else if ('loseLeft' in e) {
      for (const d of s.departed ?? []) if (d.how === 'abandoned') d.how = 'taken';
    } else if ('voyage' in e) {
      makeVoyage(s, e.voyage === 'chased');
      if (e.voyage === 'chased') s.flags.seaChased = 1;
      for (const id of Object.keys(s.arcs ?? {}) as ArcId[]) if (id !== 'voyage') endArc(s, id);
    } else if ('hull' in e) {
      if (s.voyage) {
        const before = s.voyage.hull;
        s.voyage.hull = clamp(before + scaled(ctx, e.hull as number));
        addDelta(ctx, 'hull', Math.round(s.voyage.hull - before));
      }
    } else if ('dist' in e) {
      if (s.voyage) {
        const before = s.voyage.dist;
        s.voyage.dist = clamp(before + scaled(ctx, e.dist as number));
        addDelta(ctx, 'dist', Math.round(s.voyage.dist - before));
      }
    } else if ('revive' in e) {
      p.health = clamp(Math.max(p.health, (e.revive as number) || BALANCE.reviveHealth));
      p.thirst = Math.max(p.thirst, 25);
      p.hunger = Math.max(p.hunger, 25);
      p.warmth = Math.max(warmthOf(p), 48);
      p.statuses = p.statuses.filter((st) => st.id !== 'hypothermia');
      delete s.flags.brink;
    } else if ('die' in e) {
      delete s.flags.brink;
      s.pendingEnding = { id: deathEnding(s), cause: deathCause(s) };
    } else if ('reveal' in e) {
      const who = ctx.actor;
      if (who && who.trait && !who.traitRevealed) {
        who.traitRevealed = true;
        ctx.notes.push(`${who.name}의 성향이 드러났다: ${TRAIT_INFO[who.trait].emoji} ${TRAIT_INFO[who.trait].name}`);
      }
    } else if ('rule' in e) {
      const r = e.rule as RunState['rules'][number];
      if (!s.rules.includes(r)) {
        s.rules.push(r);
        ctx.notes.push(`📜 규칙 추가: ${content.ruleMap[r].name}`);
      }
    } else if ('discoverZone' in e) {
      const zs: ZoneId[] = e.discoverZone === 'all' ? ZONE_IDS : [e.discoverZone as ZoneId];
      const newly = zs.filter((z) => !s.zones[z].found);
      for (const z of zs) s.zones[z].found = true;
      if (newly.length) ctx.notes.push(`🗺️ 새 구역: ${newly.map((z) => ZONE_NAMES[z]).join(', ')}`);
    } else if ('facility' in e) {
      const f = e.facility as RunState['facilities'][number];
      if (!s.facilities.includes(f)) s.facilities.push(f);
    } else if ('breakFacility' in e) {
      const breakable = s.facilities.filter((f) => !['raft', 'signal_tower', 'town_hall', 'storehouse', 'well', 'garden'].includes(f));
      const target = e.breakFacility === 'random'
        ? breakable.length ? ctx.rng.pick(breakable) : undefined
        : s.facilities.includes(e.breakFacility as never) ? (e.breakFacility as RunState['facilities'][number]) : undefined;
      if (target) {
        s.facilities = s.facilities.filter((f) => f !== target);
        delete s.buildProgress[target];
        ctx.notes.push(`💥 ${content.facilityMap[target].name}${josa(content.facilityMap[target].name, '이', '가')} 부서졌다.`);
      }
    } else if ('pet' in e) {
      const pet = s.pet;
      if (pet) {
        if (e.pet === 'lose') pet.missing = true;
        else if (e.pet === 'return') pet.missing = false;
        else if (e.pet === 'die') pet.alive = false;
        else if (e.pet === 'hurt') pet.health = clamp(pet.health - 30);
        else if (e.pet === 'heal') pet.health = 100;
      }
    } else if ('curse' in e) {
      s.cursedUntil = Math.max(s.cursedUntil, s.day + (e.curse as number));
      ctx.notes.push(`🌑 ${e.curse}일간 불운`);
    } else if ('blessing' in e) {
      s.blessedUntil = Math.max(s.blessedUntil, s.day + (e.blessing as number));
      ctx.notes.push(`🍀 ${e.blessing}일간 대실패 없음 (아마도)`);
    } else if ('skipActions' in e) s.skipNext += e.skipActions as number;
    else if ('actions' in e) {
      // 행동 1회 ≈ 두 시간 반. 아침 사건이면 출발이 늦어지고, 보너스면 해가 져도 더 버틴다
      const n = e.actions as number;
      if (n < 0) s.clock = Math.min(s.dayEnd - 30, s.clock + -n * 150);
      else s.dayEnd += n * 120;
    }
    else if ('weatherNext' in e) s.forcedWeather = e.weatherNext as Weather;
    else if ('ending' in e) s.pendingEnding = { id: resolveEndingId(s, e.ending as string) };
    else if ('exile' in e) exile(ctx, e.exile === 'rebellion' ? 'rebellion' : 'pirates');
    else if ('found' in e) markFound(ctx, e.found as string);
    else if ('moment' in e) s.moments.push({ day: s.day, text: e.moment as string, good: !!ctx.good });
    else if ('spring' in e) {
      s.flags.spring = e.spring === 'safe' ? 1 : 2;
    }
  }
}

/** 봉화·등대의 빛이 닿은 만큼 '발견'이 쌓인다. 문턱을 넘을 때마다 저녁에 사건이 온다 */
export const BEACON_STEPS: [number, string][] = [
  [30, 'W1'],
  [65, 'W2'],
  [100, 'W3'],
];
export function addBeacon(ctx: Ctx, n: number): void {
  const s = ctx.s;
  const before = s.flags.beaconSeen ?? 0;
  const after = clamp(before + n);
  s.flags.beaconSeen = after;
  for (const [at, id] of BEACON_STEPS) {
    if (before < at && after >= at && s.seen[id] === undefined && !s.chains.some((c) => c.id === id)) s.chains.push({ id, day: s.day + 1 });
  }
}

/** 바다가 돌려보냈다: 배는 부서졌고, 낯익은 해변에서 다시 시작한다 */
function seaReturn(ctx: Ctx): void {
  const s = ctx.s;
  if (!s.voyage) return;
  s.facilities = s.facilities.filter((f) => f !== 'raft');
  delete s.flags.boat;
  delete s.flags.pirateShip;
  s.voyage = undefined;
  if (s.arcs?.voyage) endArc(s, 'voyage');
  delete s.flags.course;
  for (const k of ['water', 'food', 'ramen', 'wood', 'materials'] as ResId[]) changeRes(ctx, k, -Math.ceil(s.res[k] / 2));
  s.flags.returned = (s.flags.returned ?? 0) + 1;
  s.flags.wet = 70;
  // 바다에 나가 있는 동안에도 우기의 끝은 다가온다
  if (s.day >= BALANCE.stormSign && !s.flags.stormDone) openArc(ctx, s.flags.volcanoIsle ? 'volcano' : 'storm', 3);
}

/** 무리의 리더를 정한다: me 나 / other 다른 사람 / vote 투표 (리더십과 신뢰가 가른다) / lottery 제비 */
function setLeader(ctx: Ctx, how: string): void {
  const s = ctx.s;
  const rival = rivalLeader(s);
  const wasMe = leaderIsMe(s);
  let mine = how === 'me';
  if (how === 'vote') mine = leadershipOf(s) + (avgTrust(s) - 50) * 0.6 >= 32;
  else if (how === 'lottery') mine = ctx.rng.chance(1 / Math.max(1, s.people.length));
  if (mine || !rival) {
    s.leader = undefined;
    if (!wasMe || how === 'vote') ctx.notes.push('🚩 무리의 리더는 나다.');
    return;
  }
  s.leader = rival.id;
  ctx.notes.push(fixJosa(`🚩 이제 ${rival.name}이(가) 무리를 이끈다.`));
}

/** 그 원인으로 쓰러졌을 때의 엔딩 (병은 중독이면 poisoned) */
const HURT_ENDING = {
  thirst: 'dehydrate',
  hunger: 'starve',
  cold: 'frozen',
  illness: 'disease',
  beast: 'beast',
  accident: 'accident',
  overwork: 'overwork',
  wild: 'lost',
  water: 'drowned',
  violence: 'assault',
} as const satisfies Record<HurtKind, string>;

export type DeathCause = (typeof HURT_ENDING)[HurtKind] | 'poisoned';

/** 몸이 무너진 까닭: 요즘 가장 크게 다친 원인. 기록이 없는 옛 저장은 게이지와 상태로 정한다 */
export function deathCause(s: RunState): DeathCause {
  const p = player(s);
  const hurts = (Object.entries(s.hurt ?? {}) as [HurtKind, number][]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  // 이미 물을 마셨고 배를 채웠다면 며칠 전의 갈증·굶주림은 사인이 아니다 (다른 원인이 있을 때만 가린다)
  const stale = (k: HurtKind) => (k === 'thirst' && p.thirst > 30) || (k === 'hunger' && p.hunger > 30);
  const worst = (hurts.find(([k]) => !stale(k)) ?? hurts[0])?.[0];
  // 중독된 채 쓰러졌고 병으로도 크게 다쳤다면(가장 큰 원인의 절반 이상) 중독이 사인이다
  const poisoned = p.statuses.some((x) => x.id === 'poisoning');
  if (poisoned && worst && (worst === 'illness' || (s.hurt?.illness ?? 0) * 2 >= (s.hurt?.[worst] ?? 0))) return 'poisoned';
  // 험한 곳에서 다쳤어도 캠프까지 돌아와 쓰러졌다면 실종이 아니다
  if (worst === 'wild' && !s.flags.fellAway) return 'accident';
  if (worst) return HURT_ENDING[worst];
  if (p.thirst <= 0) return 'dehydrate';
  if (p.hunger <= 0) return 'starve';
  if (p.statuses.some((x) => x.id === 'hypothermia') || warmthOf(p) <= 8) return 'frozen';
  if (p.statuses.some((x) => x.id === 'poisoning')) return 'poisoned';
  return 'disease';
}

/** 죽음의 이름: 태풍 속이면 태풍, 해적이 들이닥친 날이면 등 뒤의 칼, 쫓겨난 뒤면 거점을 빼앗김 */
export function deathEnding(s: RunState): string {
  if (s.voyage) return 'raft_lost';
  if (s.flags.inStorm) return 'swept';
  if (s.flags.inAsh) return 'ash';
  if ((s.flags.raidDay ?? -1) === s.day && s.flags.guide) return 'betrayed';
  if ((s.flags.exiledUntil ?? -1) >= s.day) return 'base_lost';
  return deathCause(s);
}

/**
 * 거점을 빼앗겼다: 시설·자원·물건 절반을 잃고 맨손으로 다시 시작한다.
 * 그 뒤 BALANCE.exileDays 안에 쓰러지면 '거점을 빼앗김' 엔딩이 된다.
 */
function exile(ctx: Ctx, by: 'pirates' | 'rebellion'): void {
  const s = ctx.s;
  if (by === 'rebellion') {
    for (const who of companions(s)) {
      removeCompanion(ctx, who, '{name}은(는) 캠프에 남았다.', 'stayed');
      s.stats.companionsLost++;
    }
    s.rules = [];
    s.leader = undefined;
    changeLeadership(ctx, -15);
  }
  if (s.facilities.length) ctx.notes.push(`🏚️ 거점을 잃었다: ${s.facilities.map((f) => content.facilityMap[f]?.name ?? f).join(', ')}`);
  s.facilities = [];
  s.buildProgress = {};
  s.gardenDay = undefined;
  for (const k of RES_IDS) {
    if (k === 'gold' && by === 'rebellion') continue;
    changeRes(ctx, k, -s.res[k]);
  }
  const keep = s.items.filter((it) => content.itemMap[it.id]?.tag === 'pet');
  const loose = s.items.filter((it) => content.itemMap[it.id]?.tag !== 'pet');
  for (let n = Math.floor(loose.length / 2); n > 0; n--) {
    const it = ctx.rng.pick(s.items.filter((x) => !keep.includes(x)));
    s.items = s.items.filter((x) => x.uid !== it.uid);
    ctx.notes.push(`${eul(itemName(it.id))} 잃었다.`);
  }
  s.flags.exiledUntil = s.day + BALANCE.exileDays;
}

export function markFound(ctx: Ctx, itemId: string): void {
  if (hasItem(ctx.s, itemId)) creditItem(ctx, itemId);
  if (!ctx.s.discoveries.includes(itemId)) {
    ctx.s.discoveries.push(itemId);
    const def = content.itemMap[itemId];
    if (def) ctx.notes.push(`💡 숨은 용도 발견 — ${def.name}: ${def.hidden}`);
  }
}

export function resolveEndingId(s: RunState, id: string): string {
  if (id !== 'rescue') return id;
  if (hasItem(s, 'diary')) return 'memoir';
  if (s.flags.lightOn) return 'rescue_lighthouse';
  if (s.flags.shipKind === 1) return 'rescue_fisher';
  if (s.flags.shipKind === 2) return 'rescue_cargo';
  if (s.flags.shipKind === 3) return 'rescue_cruise';
  if (s.flags.radioRescue) return 'rescue_radio';
  return 'rescue_ship';
}

/** 보물 상자를 파낸 뒤 금화를 잔뜩 지닌 채 무사히 섬을 떠나면, 어떻게 떠났든 '보물섬의 주인'이 된다. */
const LEAVE_ISLAND_ENDINGS = [
  'rescue_ship', 'rescue_heli', 'rescue_radio', 'rescue_fisher', 'rescue_cargo', 'rescue_cruise', 'rescue_lighthouse',
  'memoir', 'raft_home', 'raft_lane', 'neighbor', 'pirate_ship', 'storm_dawn', 'volcano_dawn',
];
export function finalEndingId(s: RunState, raw: string): string {
  // 해적선을 몰고 돌아왔다면 '빼앗은 해적선'
  const id = raw === 'raft_home' && s.flags.pirateShip ? 'pirate_ship' : raw;
  if (s.flags.treasure && !s.flags.treasureLeft && s.res.gold >= BALANCE.treasureGold && LEAVE_ISLAND_ENDINGS.includes(id)) return 'treasure';
  return id;
}

// ─────────────── 판정 ───────────────

export interface ChanceBreakdown {
  chance: number;
  parts: { why: string; add: number }[];
  /** 판정을 거든 가진 물건 (활약 기록용) */
  items: string[];
}

export function computeChance(ctx: Ctx, check: CheckDef): ChanceBreakdown {
  const s = ctx.s;
  const p = player(s);
  const kind: CheckKind = check.kind ?? 'normal';
  const parts: { why: string; add: number }[] = [];
  const items: string[] = [];
  let chance = check.base;
  for (const m of check.mods ?? []) {
    const { add, ...cond } = m;
    // 보정 조건에는 무작위 관문을 쓰지 않는다
    if (evalCond({ ...ctx, rng: new Rng(0) }, cond)) {
      chance += add;
      parts.push({ why: describeMod(cond), add });
      if (add > 0) for (const id of [...arr(cond.has), ...(cond.hasAny ?? [])]) if (hasItem(s, id)) items.push(id);
    }
  }
  if ((kind === 'social' || kind === 'vote') && s.rules.includes('lottery')) {
    return { chance: 50, parts: [{ why: '제비뽑기 규칙', add: 0 }], items };
  }
  // 연속 실패 보정: 운이 계속 나쁘면 다음 판정이 조금씩 쉬워진다
  const streak = Math.min(BALANCE.failStreakMax, (s.flags.failStreak ?? 0) * BALANCE.failStreakBonus);
  if (streak > 0) {
    chance += streak;
    parts.push({ why: '연속 실패 보정', add: streak });
  }
  const put = (why: string, add: number) => {
    const n = Math.round(add);
    if (!n) return;
    chance += n;
    parts.push({ why, add: n });
  };
  if (kind === 'vote') {
    put('리더십', (leadershipOf(s) - 40) * 0.6);
    if (companions(s).length) put('동료들의 신뢰', (avgTrust(s) - 50) * 0.5);
  } else if (kind === 'social' && companions(s).length) {
    put('리더십', clamp((leadershipOf(s) - BALANCE.leadershipStart) / 5, -6, 12));
  } else if (kind === 'voyage') put('지나온 바다', landfallBonus(s));
  // 투표와 항해의 끝은 몸이 아니라 사람과 바다가 정한다
  if (kind === 'vote') {
    if (s.rules.includes('vote')) put('다수결 규칙', 10);
  } else if (kind !== 'luck' && kind !== 'voyage') {
    if (p.health <= 30) {
      chance -= 15;
      parts.push({ why: '체력 낮음', add: -15 });
    }
    if (p.statuses.some((st) => st.id === 'cold')) put('감기', -6);
    if (kind === 'physical' && p.statuses.some((st) => st.id === 'hypothermia')) put('저체온', -10);
    const weary = byDay(bal(s).wearyCheck, s.day, 0);
    if (weary) {
      chance -= weary;
      parts.push({ why: '쌓인 피로', add: -weary });
    }
    if (kind === 'physical' && p.statuses.some((st) => st.id === 'injury')) {
      chance -= 10;
      parts.push({ why: '부상', add: -10 });
    }
    if (kind === 'physical' && s.job === 'reservist') {
      chance += 10;
      parts.push({ why: '군필 체력', add: 10 });
    }
    if (kind === 'physical' && s.weather === 'storm') {
      chance -= 10;
      parts.push({ why: '폭풍', add: -10 });
    } else if (kind === 'physical' && s.weather === 'rain') {
      chance -= 5;
      parts.push({ why: '비', add: -5 });
    }
    if (kind === 'social' && s.rules.includes('vote')) {
      chance += 10;
      parts.push({ why: '다수결 규칙', add: 10 });
    }
    const advice = s.flags.adviceMod ?? 0;
    if (advice) {
      chance += advice;
      parts.push({ why: '전문가의 조언', add: advice });
    }
  }
  if (s.cursedUntil >= s.day) {
    chance -= 10;
    parts.push({ why: '불운', add: -10 });
  }
  return { chance: clamp(chance, BALANCE.checkMin, BALANCE.checkMax), parts, items };
}

function describeMod(c: Cond): string {
  if (c.dayMin !== undefined) return `${c.dayMin}일째 이후`;
  if (c.flagMin) return Object.keys(c.flagMin).map((f) => FLAG_NAMES[f] ?? f).join('+');
  if (c.has) return arr(c.has).map((id) => content.itemMap[id]?.name ?? id).join('+');
  if (c.hasAny) return c.hasAny.map((id) => content.itemMap[id]?.name ?? id).join('/');
  if (c.facility) return arr(c.facility).map((f) => content.facilityMap[f]?.name ?? f).join('+');
  if (c.weather) return c.weather.map((w) => ({ sunny: '맑음', cloudy: '흐림', rain: '비', storm: '폭풍', hot: '무더위', fog: '안개' })[w]).join('/');
  if (c.pet) return '반려동물';
  if (c.rule) return content.ruleMap[c.rule]?.name ?? c.rule;
  if (c.flag) return arr(c.flag).map((f) => FLAG_NAMES[f] ?? f).join('+');
  if (c.timer) return FLAG_NAMES[c.timer] ?? c.timer;
  if (c.zone) return arr(c.zone).map((z) => ZONE_NAMES[z]).join('+');
  if (c.people) return `생존자 ${c.people}명 이상`;
  if (c.res) return Object.keys(c.res).map((k) => RES_INFO[k as ResId].name).join('·') + ' 넉넉함';
  if (c.rulesMin) return `규칙 ${c.rulesMin}개 이상`;
  if (c.prep) return arr(c.prep).map((k) => prepDef(k)?.prep.label ?? k).join('+');
  if (c.prepMin) return '넉넉한 준비';
  if (c.leadershipMin) return '리더십';
  if (c.trustMin || c.actorTrustMin) return '신뢰';
  if (c.spy) return '끄나풀';
  if (c.fire !== undefined) return c.fire ? '불' : '불이 없음';
  if (c.mat) return Object.keys(c.mat).map((m) => content.matMap[m]?.name ?? m).join('+');
  if (c.dish || c.dishesMin) return '요리 솜씨';
  if (c.warmMin || c.warmMax) return '체온';
  return '상황';
}

const FLAG_NAMES: Record<string, string> = {
  sos: '모래 위 SOS',
  crewJoined: '승무원 동료',
  typhoonReady: '태풍 대비',
  shark: '상어 출몰',
  shortcut: '지름길',
  guide: '해적의 길잡이',
  ambush: '매복',
  hostage: '인질',
  hideout: '은신처',
  rescueLead: '수색 단서',
  lightOn: '켜진 등대',
  birdWay: '새들이 간 방향',
  laneKnown: '뱃길을 안다',
};

export function verbalChance(chance: number): string {
  if (chance >= 80) return '거의 확실';
  if (chance >= 60) return '해볼 만함';
  if (chance >= 40) return '반반';
  if (chance >= 15) return '무모함';
  return '기적이 필요함';
}

export function rollCheck(ctx: Ctx, chance: number, label: string): CheckResult {
  const s = ctx.s;
  const roll = ctx.rng.int(0, 99);
  let fumbleFrom: number = BALANCE.fumbleFrom;
  const charm = hasItem(s, 'charm');
  if (charm) fumbleFrom = BALANCE.charmFumbleFrom;
  if (s.cursedUntil >= s.day) fumbleFrom = BALANCE.cursedFumbleFrom;
  if (s.blessedUntil >= s.day) fumbleFrom = 100;
  let result: CheckResult['result'];
  if (roll < chance) result = roll < BALANCE.critRange ? 'crit' : 'ok';
  else result = roll >= fumbleFrom ? 'fumble' : 'fail';
  if (charm && result === 'fail' && roll >= BALANCE.fumbleFrom && roll < fumbleFrom) {
    ctx.notes.push('🧿 부적 덕분인지 대실패는 면했다.');
    markFound(ctx, 'charm');
  }
  // 판정 단위 보호: 섬에 온 첫 며칠, 그리고 대실패 직후 며칠은 대실패가 그냥 실패로 끝난다
  if (result === 'fumble') {
    const lastFumble = s.flags.lastFumbleDay;
    const cooling = lastFumble !== undefined && s.day - lastFumble < BALANCE.fumbleCooldown;
    if (s.day <= bal(s).graceDays || cooling) result = 'fail';
    else s.flags.lastFumbleDay = s.day;
  }
  s.flags.failStreak = result === 'ok' || result === 'crit' ? 0 : (s.flags.failStreak ?? 0) + 1;
  s.stats.checks++;
  if (result === 'crit') {
    s.stats.crits++;
    s.moments.push({ day: s.day, text: `${label} — 대성공`, good: true });
  } else if (result === 'fumble') {
    s.stats.fumbles++;
    s.moments.push({ day: s.day, text: `${label} — 대실패`, good: false });
  }
  return { chance, roll, result };
}

/** pick/cases를 풀어 최종 결과를 적용하고 텍스트를 돌려준다 */
export function resolveOutcome(ctx: Ctx, o: Outcome | undefined): string {
  if (!o) return '';
  let texts: string[] = [];
  if (o.text) texts.push(fmt(ctx, o.text));
  applyEffects(ctx, o.fx);
  if (o.cases) {
    const hit = o.cases.find((c) => !c.when || evalCond(ctx, c.when));
    if (hit) texts.push(resolveOutcome(ctx, hit));
  }
  if (o.pick && o.pick.length) {
    const chosen = ctx.rng.weighted(o.pick, (x) => x.w ?? 1);
    if (chosen) texts.push(resolveOutcome(ctx, chosen));
  }
  texts = texts.filter(Boolean);
  return texts.join(' ');
}

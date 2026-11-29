/**
 * 생존 단계 상태 머신.
 * 하루 = 배분(allocate) → 아침 사건(morning) → 06:30~해 질 녘까지 시계가 흐르는 행동(actions, 현장 사건 field) → 저녁 사건(evening) → 밤 정산 → 일지(journal)
 * 모든 공개 함수는 RunState를 받아 새 RunState를 돌려준다 (입력은 바꾸지 않는다).
 */
import { content } from '../content';
import type { Difficulty, EventDef, JobId, ResId, Weather } from '../content/types';
import { WEATHERS, ZONE_IDS } from '../content/types';
import { Rng } from '../core/rng';
import { addLine, pickLine } from './journal';
import {
  addStatus,
  applyEffects,
  changeGauge,
  changeRes,
  commit,
  computeChance,
  convertConsumable,
  type Ctx,
  cureStatus,
  eul,
  evalCond,
  finalEndingId,
  fmt,
  itemName,
  makeCtx,
  markFound,
  petPresent,
  resolveOutcome,
  rollCheck,
  useItemCharge,
  verbalChance,
} from './rules';
import {
  type Allocation,
  BALANCE,
  type CheckResult,
  type CompanionJob,
  JOB_INFO,
  RES_INFO,
  type Person,
  type RunState,
  STATUS_INFO,
  WEATHER_INFO,
  baseStage,
  clamp,
  companions,
  hasItem,
  player,
} from './state';
import { computeTitles } from './titles';
import { wearCraftedTools } from './craft';
import { passTime, returnToCamp } from './actions';
import { DAY_START, SUNSET, WEATHER_SHIFTS, fmtClock } from './world';

const clone = (s: RunState): RunState => structuredClone(s);

// ─────────────── 새 판 ───────────────

export interface NewRunOptions {
  seed: string;
  job: JobId;
  difficulty: Difficulty;
  /** 가방 속 물건 (반려동물 포함) */
  bag: string[];
  /** 표류로 잃은 물건 */
  lostItems: string[];
  drifted: boolean;
  prepTimeLeft: number;
}

const JOB_EMOJI: Record<JobId, string> = { office: '🧑‍💼', chef: '🧑‍🍳', reservist: '🪖' };

export function createRun(o: NewRunOptions): RunState {
  const rng = new Rng(`${o.seed}:island`);
  const blank: RunState = {
    v: 1,
    seed: o.seed,
    rng: rng.state,
    scenario: 'cruise',
    job: o.job,
    difficulty: o.difficulty,
    day: 1,
    phase: 'allocate',
    bagItems: [...o.bag],
    lostItems: [...o.lostItems],
    drifted: o.drifted,
    prepTimeLeft: o.prepTimeLeft,
    items: [],
    nextUid: 1,
    people: [
      {
        id: 'p',
        name: '나',
        emoji: JOB_EMOJI[o.job],
        isPlayer: true,
        hunger: 70,
        thirst: 60,
        health: o.drifted ? 55 : 85,
        mental: 60,
        statuses: [],
        trust: 100,
        zeroMentalDays: 0,
      },
    ],
    pet: null,
    res: { water: 0, food: 0, ramen: 0, rice: 0, wood: 1, materials: 1, gold: 0 },
    facilities: [],
    buildProgress: {},
    path: 'none',
    zones: Object.fromEntries(ZONE_IDS.map((z) => [z, { found: z === 'beach', rich: 1, visits: 0 }])) as RunState['zones'],
    layout: 0,
    rules: [],
    flags: {},
    weather: 'sunny',
    loc: 'camp',
    clock: DAY_START,
    dayEnd: SUNSET,
    skipNext: 0,
    today: [],
    morningQueue: [],
    eveningQueue: [],
    current: null,
    queueActors: {},
    chains: [],
    seen: {},
    badStreak: 0,
    dayBad: false,
    dayGood: false,
    cursedUntil: -1,
    blessedUntil: -1,
    journal: [],
    page: { day: 1, weather: 'sunny', lines: [], deltas: {} },
    moments: [],
    stats: { ramenEaten: 0, crits: 0, fumbles: 0, explored: 0, built: 0, fish: 0, checks: 0, companionsLost: 0 },
    discoveries: [],
    fedToday: false,
  };
  const s = blank;
  const ctx = makeCtx(s);
  // 섬 생성: 구역 자원량·배치 변형
  for (const z of ZONE_IDS) s.zones[z].rich = 0.8 + ctx.rng.next() * 0.5;
  s.layout = ctx.rng.int(0, 1);

  // 상륙
  const p = player(s);
  const petId = o.bag.find((id) => id === 'dog' || id === 'cat') as 'dog' | 'cat' | undefined;
  if (petId) {
    s.pet = {
      kind: petId,
      name: petId === 'dog' ? ctx.rng.pick(['뭉치', '보리', '해피', '초코']) : ctx.rng.pick(['나비', '치즈', '까망이', '두부']),
      hunger: 70,
      health: 100,
      missing: false,
      alive: true,
    };
  }
  addLine(s, pickLine(ctx, o.drifted ? 'landing.drift' : 'landing.boat'), 'event');
  if (o.drifted) {
    addStatus(ctx, p, 'injury');
    if (s.pet) addLine(s, pickLine(ctx, 'landing.drift_pet'), 'event');
    if (o.lostItems.length) {
      addLine(s, `표류하다 ${o.lostItems.map(itemName).join(', ')}을(를) 잃었다. 어딘가로 떠밀려 갔을지도.`, 'alert');
    }
  }
  const nonPet = o.bag.filter((id) => id !== 'dog' && id !== 'cat');
  if (nonPet.length === 0) addLine(s, pickLine(ctx, 'landing.empty'), 'event');
  for (const id of nonPet) {
    if (!convertConsumable(ctx, id)) {
      const def = content.itemMap[id];
      if (!def) continue;
      const it = { uid: s.nextUid++, id, fromBag: true, charges: undefined as number | undefined, secret: undefined as number | undefined };
      if (def.charges) it.charges = ctx.rng.int(def.charges[0], def.charges[1]);
      if (id === 'first_aid' && ctx.rng.chance(0.3)) it.charges = 2; // 열어 보니 절반
      if (id === 'sunscreen' && ctx.rng.chance(0.3)) it.charges = 2;
      if (id === 'handbag') it.secret = ctx.rng.chance(0.5) ? 1 : 0;
      s.items.push(it);
    }
  }
  if (hasItem(s, 'tent')) {
    s.facilities.push('shelter');
    addLine(s, '텐트를 쳤다. 첫날부터 지붕이 있다. 이게 문명이다.', 'event');
  }
  if (s.pet?.kind === 'dog' && o.bag.includes('chocolate')) {
    addLine(s, pickLine(ctx, 'landing.chocolate_dog'), 'alert');
    s.pet.health = 60;
    markFound(ctx, 'chocolate');
  }
  const summary = Object.entries(s.res)
    .filter(([, v]) => v > 0)
    .map(([k, v]) => `${({ water: '물', food: '식량', ramen: '컵라면', rice: '쌀', wood: '땔감', materials: '자재', gold: '금화' } as Record<string, string>)[k]} ${v}`)
    .join(', ');
  if (summary) addLine(s, `챙겨 온 것을 정리했다: ${summary}.`, 'action');
  commit(ctx);
  startDay(s, true);
  return s;
}

// ─────────────── 하루 시작 ───────────────

function rollWeather(ctx: Ctx): Weather {
  const s = ctx.s;
  if (s.day === 1) return ctx.rng.chance(0.6) ? 'sunny' : 'cloudy';
  const w: Record<Weather, number> = {
    sunny: 30,
    cloudy: 22,
    rain: 18,
    storm: s.day >= 21 ? 9 : 6,
    hot: 14,
    fog: 10,
  };
  return ctx.rng.weighted(Object.keys(w) as Weather[], (k) => w[k])!;
}

function startDay(s: RunState, first = false): void {
  const ctx = makeCtx(s);
  if (!first) s.day++;
  s.weather = s.forcedWeather ?? rollWeather(ctx);
  s.forcedWeather = undefined;
  s.today = [];
  s.flags.labor = 0;
  delete s.flags.adviceMod;
  s.page = { day: s.day, weather: s.weather, lines: s.page.day === s.day ? s.page.lines : [], deltas: s.page.day === s.day ? s.page.deltas : {} };
  s.dayBad = false;
  s.dayGood = false;
  s.morningQueue = [];
  s.eveningQueue = [];
  s.queueActors = {};
  s.current = null;
  s.fedToday = false;

  addLine(s, `${WEATHER_INFO[s.weather].emoji} ${pickLine(ctx, `weather.${s.weather}`)}`, 'weather');

  // 시계: 해 뜨면 캠프에서 시작한다. 몸이 안 좋으면 늦게 일어난다
  s.loc = 'camp';
  s.lastReport = undefined;
  s.timeline = [];
  s.walkedToday = [];
  s.flags.workMin = 0;
  // 밤사이 열매가 다시 열리고 파도가 새 표류물을 가져온다
  for (const k of Object.keys(s.flags)) if (k.startsWith('hv_')) delete s.flags[k];
  s.flags.fieldEvents = 0;
  s.dayEnd = SUNSET;
  let start = DAY_START + s.skipNext * 180;
  if (s.job === 'office' && ctx.rng.chance(0.3)) {
    s.dayEnd += 90;
    addLine(s, '야근 체질 발동. 오늘은 해가 져도 한 시간 반은 더 버틸 수 있다.', 'bonus');
  }
  if (s.skipNext > 0) addLine(s, `몸이 말을 듣지 않아 ${fmtClock(start)}이 되어서야 겨우 일어났다.`, 'alert');
  s.skipNext = 0;
  const p = player(s);
  // 일사병은 그날 밤에 낫지만 skipNext(2 = 여섯 시간)로 다음 날 낮 12시 반까지 누워 있게 된다
  if (p.statuses.some((st) => st.id === 'poisoning')) {
    start += 120;
    addLine(s, '배를 움켜쥐고 오전 내내 끙끙 앓았다.', 'alert');
  }
  s.clock = Math.min(start, s.dayEnd - 60);

  // 하루 중 날씨 변화 (안개는 대개 오전에 걷히고, 무더운 날은 오후에 소나기 폭풍이 온다)
  delete s.flags.wxAt;
  delete s.flags.wxTo;
  for (const [to, chance, from, until] of WEATHER_SHIFTS[s.weather]) {
    if (ctx.rng.chance(chance)) {
      s.flags.wxAt = ctx.rng.int(from, until);
      s.flags.wxTo = WEATHERS.indexOf(to);
      break;
    }
  }

  // 자칭 생존 전문가의 조언 (절반은 틀린다)
  const expert = companions(s).find((m) => m.template === 'expert');
  if (expert) {
    const advice = ctx.rng.pick(content.lines.expert_advice as string[]);
    const right = ctx.rng.chance(0.5);
    s.flags.adviceMod = right ? 8 : -8;
    addLine(s, pickLine(ctx, right ? 'night.expert_right' : 'night.expert_wrong', { name: expert.name, advice }), 'bonus');
  }

  // 예정된 연쇄 사건
  const due = s.chains.filter((c) => c.day <= s.day);
  s.chains = s.chains.filter((c) => c.day > s.day);
  for (const c of due) {
    const def = content.eventMap[c.id];
    if (!def) continue;
    (def.time === 'morning' ? s.morningQueue : s.eveningQueue).push(c.id);
    if (c.actorId) s.queueActors[c.id] = c.actorId;
  }

  // 오늘의 사건 장수 (1~3)
  s.flags.eventBudget = ctx.rng.weighted([1, 2, 3], (n) => BALANCE.eventCountWeights[n - 1])!;
  s.flags.drawn = 0;

  // 아침 사건: 우선 사건 + 가끔 무작위 하나
  for (const ev of content.events) {
    if (ev.time === 'morning' && ev.priority && isEligible(ctx, ev)) {
      s.morningQueue.push(ev.id);
      s.flags.drawn++;
    }
  }
  if (ctx.rng.chance(0.35)) {
    const pick = drawRandom(ctx, 'morning');
    if (pick) {
      s.morningQueue.push(pick);
      s.flags.drawn++;
    }
  }
  s.phase = 'allocate';
  commit(ctx);
}

// ─────────────── 사건 뽑기 ───────────────

function pickActor(ctx: Ctx, ev: EventDef): Person | undefined | null {
  if (!ev.actor) return undefined;
  const comps = companions(ctx.s);
  if (comps.length === 0) return null;
  if (ev.actor === 'any') return ctx.rng.pick(comps);
  if (ev.actor.startsWith('prefer:')) {
    const t = ev.actor.slice(7);
    const match = comps.filter((m) => m.trait === t);
    return match.length ? ctx.rng.pick(match) : ctx.rng.pick(comps);
  }
  const match = comps.filter((m) => m.trait === ev.actor);
  return match.length ? ctx.rng.pick(match) : null;
}

function isEligible(ctx: Ctx, ev: EventDef): boolean {
  const s = ctx.s;
  if (ev.trigger) return false;
  const last = s.seen[ev.id];
  if (last !== undefined) {
    if (!ev.repeat) return false;
    if (s.day - last < ev.repeat) return false;
  }
  if (s.morningQueue.includes(ev.id) || s.eveningQueue.includes(ev.id)) return false;
  if (ev.actor) {
    // 성향 필수 사건은 그 성향의 동료가 있어야 한다
    const comps = companions(s);
    if (comps.length === 0) return false;
    if (!ev.actor.startsWith('prefer:') && ev.actor !== 'any' && !comps.some((m) => m.trait === ev.actor)) return false;
  }
  return evalCond(ctx, ev.when);
}

function eventWeight(s: RunState, ev: EventDef): number {
  let w = ev.weight ?? 1;
  if (ev.when?.today) w *= 4;
  if (ev.cat === 'D') {
    w *= 1 + (s.flags.signal ?? 0) * 0.3;
    if (s.facilities.includes('signal_tower')) w *= 3;
    if (s.path === 'settle') w *= 0.5;
  }
  if (s.badStreak >= 3 && ev.tone === 'good') w *= 3; // 불운 보정
  if (ev.id === 'G5' && s.rules.includes('festival')) w *= 2;
  if (ev.cat === 'F' && s.drifted) w *= 1.2;
  return w;
}

function drawRandom(ctx: Ctx, time: 'morning' | 'evening'): string | undefined {
  const s = ctx.s;
  const pool = content.events.filter(
    (ev) => !ev.priority && (ev.time ?? 'evening') === time && isEligible(ctx, ev),
  );
  return ctx.rng.weighted(pool, (ev) => eventWeight(s, ev))?.id;
}

function setCurrent(ctx: Ctx, id: string): void {
  const s = ctx.s;
  const def = content.eventMap[id];
  let actorId = s.queueActors[id];
  if (!actorId && def.actor) {
    const a = pickActor(ctx, def);
    if (a) actorId = a.id;
  }
  // 사건 주인공이 떠났으면 다른 동료로
  if (actorId && !s.people.some((p) => p.id === actorId)) {
    const comps = companions(s);
    actorId = comps.length ? ctx.rng.pick(comps).id : '';
  }
  s.current = { id, actorId: actorId || undefined };
  s.seen[id] = s.day;
  if (def.fx) {
    const actor = s.people.find((p) => p.id === actorId);
    const sub = { ...ctx, actor, notes: [] as string[], deltas: {} };
    applyEffects(sub, def.fx);
  }
}

/** 큐에서 다음 사건을 꺼낸다. 없으면 false */
function advanceQueue(ctx: Ctx, queue: 'morning' | 'evening'): boolean {
  const s = ctx.s;
  const q = queue === 'morning' ? s.morningQueue : s.eveningQueue;
  while (q.length) {
    const id = q.shift()!;
    const def = content.eventMap[id];
    if (!def) continue;
    // 연쇄가 아닌 사건은 직전 상황 변화로 조건이 깨졌을 수 있다
    if (!def.trigger && !evalCond({ ...ctx, rng: new Rng(1) }, stripChance(def.when))) continue;
    if (def.actor && companions(s).length === 0) continue;
    setCurrent(ctx, id);
    return true;
  }
  s.current = null;
  return false;
}

function stripChance(c: EventDef['when']): EventDef['when'] {
  if (!c || c.chance === undefined) return c;
  const { chance: _drop, ...rest } = c;
  void _drop;
  return rest;
}

// ─────────────── 사건 화면 ───────────────

export interface ChoiceView {
  index: number;
  label: string;
  odds?: { chance: number; verbal: string };
  cost?: string;
  disabled?: string;
  hint?: string;
  usesItem?: string;
}

export interface EventView {
  id: string;
  cat: string;
  title: string;
  text: string;
  tone?: string;
  actorName?: string;
  choices: ChoiceView[];
  resolved?: NonNullable<RunState['current']>['resolved'] & { notes?: string[] };
  showNumbers: boolean;
}

const RES_NAME: Record<ResId, string> = { water: '물', food: '식량', ramen: '컵라면', rice: '쌀', wood: '땔감', materials: '자재', gold: '금화' };

export function eventView(s: RunState): EventView | null {
  if (!s.current) return null;
  const def = content.eventMap[s.current.id];
  if (!def) return null;
  const actor = s.people.find((p) => p.id === s.current!.actorId);
  const ctx = makeCtx(clone(s), { actor });
  ctx.rng = new Rng(7); // 보기용: 실제 난수 상태를 건드리지 않는다
  const showNumbers = hasItem(s, 'encyclopedia');
  const choices: ChoiceView[] = [];
  def.choices.forEach((ch, index) => {
    if (ch.need && !evalCond(ctx, stripChance(ch.need))) return;
    const v: ChoiceView = { index, label: fmt(ctx, ch.label) };
    if (ch.cost) {
      v.cost = Object.entries(ch.cost).map(([k, n]) => `${RES_NAME[k as ResId]} ${n}`).join(', ');
      for (const [k, n] of Object.entries(ch.cost)) {
        if (s.res[k as ResId] < (n ?? 0)) v.disabled = `${RES_NAME[k as ResId]} 부족`;
      }
    }
    if (ch.check) {
      const { chance } = computeChance(ctx, ch.check);
      v.odds = { chance, verbal: verbalChance(chance) };
    }
    if (ch.use) v.usesItem = itemName(ch.use);
    if (ch.hint && showNumbers) v.hint = ch.hint;
    choices.push(v);
  });
  if (choices.length === 0) choices.push({ index: -1, label: '어쩔 수 없다' });
  return {
    id: def.id,
    cat: def.cat,
    title: def.title,
    text: fmt(ctx, def.text),
    tone: def.tone,
    actorName: actor?.name,
    choices,
    resolved: s.current.resolved,
    showNumbers,
  };
}

export function chooseOption(state: RunState, index: number): RunState {
  if (!state.current || state.current.resolved) return state;
  const s = clone(state);
  const def = content.eventMap[s.current!.id];
  const actor = s.people.find((p) => p.id === s.current!.actorId);
  const queue = s.phase === 'morning' ? 'morning' : 'evening';
  const ctx = makeCtx(s, { actor, queue });
  let text = '';
  let check: CheckResult | undefined;
  const ch = index >= 0 ? def.choices[index] : undefined;
  if (!ch) {
    text = '어쩔 수 없었다.';
  } else {
    for (const [k, n] of Object.entries(ch.cost ?? {})) changeRes(ctx, k as ResId, -(n ?? 0));
    let misfire = false;
    if (ch.use) {
      useItemCharge(ctx, ch.use);
      if (ch.use === 'flare' && ctx.rng.chance(0.1)) {
        misfire = true;
        ctx.notes.push('💨 불발! 조명탄이 피식 소리만 냈다.');
        s.moments.push({ day: s.day, text: '조명탄 불발', good: false });
      }
    }
    if (ch.check) {
      const { chance } = computeChance(ctx, ch.check);
      check = misfire ? { chance, roll: 99, result: 'fail' } : rollCheck(ctx, chance, `${def.title}: ${ch.label}`);
      const r = check.result;
      if (r === 'crit') {
        ctx.good = true;
        if (ch.crit) text = resolveOutcome(ctx, ch.crit);
        else {
          ctx.scalePos = 1.5;
          text = `대성공! ${resolveOutcome(ctx, ch.ok)}`;
        }
      } else if (r === 'ok') {
        ctx.good = true;
        text = resolveOutcome(ctx, ch.ok);
      } else if (r === 'fumble') {
        if (ch.fumble) text = resolveOutcome(ctx, ch.fumble);
        else {
          ctx.scaleNeg = 1.5;
          text = `대실패. ${resolveOutcome(ctx, ch.fail)}`;
          changeGauge(ctx, player(s), 'health', -5);
        }
      } else text = resolveOutcome(ctx, ch.fail);
    } else {
      ctx.good = def.tone !== 'bad';
      text = resolveOutcome(ctx, ch.out);
    }
  }
  if (def.tone === 'bad' && !(check && (check.result === 'ok' || check.result === 'crit'))) s.dayBad = true;
  if (def.tone === 'good' || (check && (check.result === 'ok' || check.result === 'crit'))) s.dayGood = true;

  s.current!.resolved = { choiceIndex: index, text, check, deltas: ctx.deltas };
  (s.current!.resolved as { notes?: string[] }).notes = [...ctx.notes];
  addLine(s, `「${def.title}」 ${[text, ...ctx.notes].filter(Boolean).join(' ')}`, 'event');
  checkDeath(ctx);
  commit(ctx);
  return s;
}

export function continueEvent(state: RunState): RunState {
  const s = clone(state);
  const ctx = makeCtx(s);
  if (s.pendingEnding) {
    // 결말이 정해졌으면 남은 사건은 건너뛰고 밤으로
    s.morningQueue = [];
    s.eveningQueue = [];
    s.current = null;
    runNight(ctx);
    commit(ctx);
    return s;
  }
  if (s.phase === 'morning') {
    if (!advanceQueue(ctx, 'morning')) s.phase = 'actions';
  } else if (s.phase === 'field') {
    // 현장 사건을 수습하느라 반 시간쯤 흘렀다
    passTime(ctx, FIELD_EVENT_MINUTES, 1);
    if (ctx.notes.length) addLine(s, ctx.notes.join(' '), 'alert');
    ctx.notes = [];
    checkDeath(ctx);
    s.current = null;
    s.phase = 'actions';
  } else if (s.phase === 'evening') {
    if (!advanceQueue(ctx, 'evening')) runNight(ctx);
  }
  commit(ctx);
  return s;
}

// ─────────────── 배분 ───────────────

export function foodSupply(s: RunState): number {
  return s.res.food + s.res.ramen + (s.facilities.includes('campfire') ? s.res.rice : 0);
}

export function defaultAllocation(s: RunState): Allocation {
  const alloc: Allocation = { food: {}, water: {} };
  let food = foodSupply(s);
  let water = s.res.water;
  for (const m of s.people) {
    // 배부르면 아낀다
    const wantFood = m.hunger < 75;
    const wantWater = m.thirst < 70;
    alloc.food[m.id] = wantFood && food > 0;
    if (alloc.food[m.id]) food--;
    alloc.water[m.id] = wantWater && water > 0;
    if (alloc.water[m.id]) water--;
  }
  if (s.pet && petPresent(s)) {
    alloc.food.pet = s.pet.hunger < 60 && food > 0;
  }
  return alloc;
}

function consumeFood(ctx: Ctx, eater: Person): 'food' | 'rice' | 'ramen' | null {
  const s = ctx.s;
  let kind: 'food' | 'rice' | 'ramen' | null = null;
  if (s.res.food > 0) kind = 'food';
  else if (s.res.rice > 0 && s.facilities.includes('campfire')) kind = 'rice';
  else if (s.res.ramen > 0) kind = 'ramen';
  if (!kind) return null;
  changeRes(ctx, kind, -1);
  let restore: number = BALANCE.foodRestore;
  if (s.job === 'chef') restore += 10;
  if (companions(s).some((m) => m.template === 'cook')) restore += 10;
  changeGauge(ctx, eater, 'hunger', restore);
  if (kind === 'ramen') {
    changeGauge(ctx, eater, 'mental', 3);
    if (eater.isPlayer) s.stats.ramenEaten++;
    const cook = companions(s).find((m) => m.template === 'cook');
    if (cook) {
      cook.mental = clamp(cook.mental - 5);
      s.flags.cookSad = 1;
    }
  }
  return kind;
}

export function applyAllocation(state: RunState, alloc: Allocation): RunState {
  if (state.phase !== 'allocate') return state;
  const s = clone(state);
  const ctx = makeCtx(s);
  s.lastAllocation = alloc;
  const eaten = new Set<string>();
  let fed = 0;
  let wanted = 0;
  for (const m of s.people) {
    if (alloc.food[m.id]) {
      wanted++;
      const k = consumeFood(ctx, m);
      if (k) {
        fed++;
        eaten.add(k);
      }
    }
    if (alloc.water[m.id]) {
      wanted++;
      if (s.res.water > 0) {
        changeRes(ctx, 'water', -1);
        changeGauge(ctx, m, 'thirst', BALANCE.waterRestore);
        fed++;
      }
    }
  }
  if (alloc.food.pet && s.pet && petPresent(s)) {
    const before = { ...s.res };
    if (s.res.food > 0) changeRes(ctx, 'food', -1);
    else if (s.res.ramen > 0) changeRes(ctx, 'ramen', -1);
    if (before.food !== s.res.food || before.ramen !== s.res.ramen) s.pet.hunger = clamp(s.pet.hunger + 50);
  }
  const p = player(s);
  const playerAte = !!alloc.food[p.id];
  if (playerAte && companions(s).some((m) => !alloc.food[m.id] && m.hunger < 75)) {
    s.flags.unfair = (s.flags.unfair ?? 0) + 1;
    for (const m of companions(s)) if (!alloc.food[m.id]) m.trust = clamp(m.trust - 4);
  }
  s.fedToday = fed > 0;
  let line = pickLine(ctx, fed === 0 ? 'ration.none' : fed < wanted ? 'ration.partial' : 'ration.full');
  if (eaten.has('ramen')) line += ' ' + pickLine(ctx, 'ration.ramen');
  if (eaten.has('rice')) line += ' ' + pickLine(ctx, 'ration.rice');
  if (s.flags.cookSad) {
    const cook = companions(s).find((m) => m.template === 'cook');
    if (cook) line += ' ' + pickLine(ctx, 'ration.cook_hates', { name: cook.name });
    delete s.flags.cookSad;
  }
  addLine(s, line, 'action');
  s.phase = 'morning';
  if (!advanceQueue(ctx, 'morning')) s.phase = 'actions';
  commit(ctx);
  return s;
}

// ─────────────── 행동 끝 → 저녁 ───────────────

/**
 * 낮에 하던 일 자리에서 사건이 벌어진다. 방금 한 일(tags)이 조건에 걸린 저녁 사건 중 하나를 바로 꺼낸다.
 * 하루 사건 예산을 같이 쓰므로, 낮에 많이 겪으면 저녁은 조용해진다.
 */
// ─────────────── 동료 일 맡기기 ───────────────

export function setCompanionJob(state: RunState, id: string, job: CompanionJob): RunState {
  const s = clone(state);
  s.jobs = { ...(s.jobs ?? {}), [id]: job };
  return s;
}

/** 해 질 녘, 일을 맡긴 동료들이 캠프로 돌아와 가져온 것을 내놓는다 */
function companionsReturn(ctx: Ctx): void {
  const s = ctx.s;
  for (const m of companions(s)) {
    const job = s.jobs?.[m.id] ?? 'help';
    if (job === 'help') continue;
    const info = JOB_INFO[job];
    if (job === 'rest') {
      changeGauge(ctx, m, 'health', 6);
      changeGauge(ctx, m, 'mental', 6);
      addLine(s, `${info.emoji} ${m.name}은(는) 하루 푹 쉬었다. 얼굴이 한결 낫다.`, 'action');
      continue;
    }
    if (m.trait === 'lazy' && !s.rules.includes('work') && ctx.rng.chance(0.6)) {
      addLine(s, `😴 ${m.name}은(는) ${info.name}에 나간다더니 그늘에서 자고 있었다.`, 'alert');
      continue;
    }
    let n = ctx.rng.int(1, 2);
    if (m.trait === 'diligent') n++;
    if (m.template === 'hermit') n++;
    if (s.weather === 'storm') n = Math.floor(n / 2);
    const res: ResId = job === 'water' ? 'water' : job === 'food' ? 'food' : 'wood';
    if (job === 'water' && !s.zones.palm.found) n = Math.max(0, n - 1);
    if (job === 'wood' && hasItem(s, 'axe')) n++;
    let note = '';
    if (m.trait === 'thief' && n > 1 && ctx.rng.chance(0.25)) {
      n--;
      note = ' 그런데 어째 말하는 것보다 양이 적다.';
    }
    changeGauge(ctx, m, 'hunger', -4);
    changeGauge(ctx, m, 'thirst', -5);
    if (n > 0) {
      changeRes(ctx, res, n);
      addLine(s, `${info.emoji} ${m.name}이(가) ${info.name}에서 돌아왔다: ${RES_INFO[res].name} +${n}.${note}`, 'action');
    } else {
      addLine(s, `${info.emoji} ${m.name}이(가) ${info.name}에 나갔다가 빈손으로 돌아왔다. ${s.weather === 'storm' ? '이 폭풍에는 어쩔 수 없다.' : '마땅한 곳을 못 찾았단다.'}`, 'action');
    }
  }
}

/** 현장 사건 하나를 겪는 데 드는 시간(분) */
export const FIELD_EVENT_MINUTES = 30;

export function startFieldEvent(ctx: Ctx, tags: string[], chance: number): boolean {
  const s = ctx.s;
  if (s.phase !== 'actions' || s.current || !tags.length) return false;
  if ((s.flags.fieldEvents ?? 0) >= 2) return false;
  if ((s.flags.drawn ?? 0) >= (s.flags.eventBudget ?? 1) + 1) return false;
  if (!ctx.rng.chance(chance)) return false;
  const pool = content.events.filter((ev) => {
    if (ev.priority || (ev.time ?? 'evening') !== 'evening' || !ev.when?.today) return false;
    const want = Array.isArray(ev.when.today) ? ev.when.today : [ev.when.today];
    return want.some((t) => tags.includes(t)) && isEligible(ctx, ev);
  });
  const pick = ctx.rng.weighted(pool, (ev) => eventWeight(s, ev));
  if (!pick) return false;
  s.flags.fieldEvents = (s.flags.fieldEvents ?? 0) + 1;
  s.flags.drawn = (s.flags.drawn ?? 0) + 1;
  s.phase = 'field';
  setCurrent(ctx, pick.id);
  return true;
}

export function endActions(state: RunState): RunState {
  if (state.phase !== 'actions') return state;
  const s = clone(state);
  const ctx = makeCtx(s, { queue: 'evening' });
  // 결말이 정해졌으면 (출항, 길을 잃음, 쓰러짐) 캠프로 돌아오지 않고 바로 마지막 밤으로
  if (s.pendingEnding) {
    runNight(ctx);
    commit(ctx);
    return s;
  }
  const back = returnToCamp(ctx);
  if (back) addLine(s, back, 'action');
  ctx.notes = [];
  // 일찍 접어도 해 질 녘까지는 캠프에서 시간이 흐른다 (그만큼 목도 마르고 배도 고프다)
  if (s.clock < SUNSET - 30) passTime(ctx, SUNSET - 30 - s.clock, 0);
  ctx.notes = [];
  checkDeath(ctx);
  if (s.pendingEnding) {
    runNight(ctx);
    commit(ctx);
    return s;
  }
  companionsReturn(ctx);
  // 우선 사건 (폭풍, 첫 회의, 상처 감염…)
  for (const ev of content.events) {
    if ((ev.time ?? 'evening') === 'evening' && ev.priority && isEligible(ctx, ev)) {
      s.eveningQueue.push(ev.id);
      s.flags.drawn = (s.flags.drawn ?? 0) + 1;
    }
  }
  let budget = (s.flags.eventBudget ?? 1) - (s.flags.drawn ?? 0);
  if (s.eveningQueue.length === 0 && s.morningQueue.length === 0) budget = Math.max(budget, 1);
  for (let i = 0; i < budget; i++) {
    const id = drawRandom(ctx, 'evening');
    if (!id) break;
    s.eveningQueue.push(id);
  }
  s.phase = 'evening';
  if (!advanceQueue(ctx, 'evening')) runNight(ctx);
  commit(ctx);
  return s;
}

// ─────────────── 밤 정산 ───────────────

export function checkDeath(ctx: Ctx): void {
  const s = ctx.s;
  const p = player(s);
  if (p.health > 0 || s.pendingEnding) return;
  let cause = 'disease';
  if (p.thirst <= 0) cause = 'dehydrate';
  else if (p.hunger <= 0) cause = 'starve';
  s.pendingEnding = { id: cause, cause };
}

function runNight(ctx: Ctx): void {
  const s = ctx.s;
  const rng = ctx.rng;
  const p = player(s);
  const night = (key: string, vars: Record<string, string | number> = {}, kind: 'night' | 'alert' | 'bonus' = 'night') =>
    addLine(s, pickLine(ctx, key, vars), kind);

  // 손수 만든 도구는 쓰다 보면 망가진다
  for (const id of wearCraftedTools(ctx)) {
    addLine(s, `손수 만든 ${itemName(id)}이(가) 끝내 망가졌다. 만드는 법은 손이 기억한다.`, 'alert');
  }

  // 모닥불 연료
  let fireLit = false;
  if (s.facilities.includes('campfire')) {
    if (s.res.wood > 0) {
      changeRes(ctx, 'wood', -1);
      fireLit = true;
    } else {
      night('night.fire_out', {}, 'alert');
      changeGauge(ctx, p, 'mental', -3);
    }
  }

  const alone = companions(s).length === 0;
  // 주인공은 낮 동안 움직인 만큼 이미 줄었다. 동료는 하루치 보통 일을 한 것으로 친다
  const dayHours = Math.max(0, (Math.min(s.clock, SUNSET) - DAY_START) / 60);
  for (const m of s.people) {
    let hungerDrain: number = BALANCE.hungerDrain;
    let thirstDrain: number = BALANCE.thirstDrain + (s.weather === 'hot' ? BALANCE.thirstDrainHot : 0);
    if (s.weather === 'rain') thirstDrain -= 3;
    if (!m.isPlayer) {
      hungerDrain += Math.round(BALANCE.hungerPerHour[1] * dayHours);
      thirstDrain += Math.round(BALANCE.thirstPerHour[1] * dayHours * (s.weather === 'hot' ? BALANCE.thirstHotMul : 1));
    }
    changeGauge(ctx, m, 'hunger', -hungerDrain);
    changeGauge(ctx, m, 'thirst', -thirstDrain);
    if (m.hunger <= 0) changeGauge(ctx, m, 'health', -BALANCE.starveDamage);
    if (m.thirst <= 0) changeGauge(ctx, m, 'health', -BALANCE.dehydrateDamage);

    // 상태이상
    for (const st of [...m.statuses]) {
      st.days++;
      if (st.id === 'injury') {
        changeGauge(ctx, m, 'health', -3);
        if (st.days >= 4 && rng.chance(0.3)) cureStatus(ctx, m, 'injury');
      } else if (st.id === 'infection') changeGauge(ctx, m, 'health', -8);
      else if (st.id === 'poisoning') {
        changeGauge(ctx, m, 'health', -6);
        if (st.days >= 2) cureStatus(ctx, m, 'poisoning');
      } else if (st.id === 'heatstroke') {
        if (st.days >= 1) cureStatus(ctx, m, 'heatstroke');
      } else if (st.id === 'depression') {
        changeGauge(ctx, m, 'mental', -4);
        if (m.mental > 50) cureStatus(ctx, m, 'depression');
      }
    }

    // 회복
    if (m.hunger > 40 && m.thirst > 40) changeGauge(ctx, m, 'health', BALANCE.naturalHeal);
    if (s.facilities.includes('hut')) changeGauge(ctx, m, 'health', BALANCE.hutHeal);
    else if (s.facilities.includes('shelter')) changeGauge(ctx, m, 'health', BALANCE.shelterHeal);
    if (m.isPlayer && hasItem(s, 'sleeping_bag')) changeGauge(ctx, m, 'health', BALANCE.sleepingBagHeal);
    if (s.flags.hotspring) {
      changeGauge(ctx, m, 'health', 3);
      changeGauge(ctx, m, 'mental', 3);
    }
    if (s.rules.includes('hygiene')) changeGauge(ctx, m, 'health', 1);

    // 멘탈
    let mental: number = alone ? BALANCE.lonelyMental : BALANCE.groupMental;
    if (m.isPlayer) {
      if (petPresent(s)) mental += s.pet!.kind === 'cat' ? 6 : 4;
      if (hasItem(s, 'volleyball')) mental += alone ? 3 : 1;
      if (hasItem(s, 'diary')) mental += 2;
      if (hasItem(s, 'charm')) mental += 1;
      if (s.rules.includes('leader')) mental += 2;
    }
    if (!alone && hasItem(s, 'cards')) mental += 2;
    if (hasItem(s, 'guitar')) mental += m.isPlayer ? 1 : 3;
    if (s.facilities.includes('hut')) mental += 2;
    if (fireLit) mental += 1;
    if (s.rules.includes('festival')) mental += 1;
    if (s.weather === 'storm' || s.weather === 'rain') mental -= 2;
    changeGauge(ctx, m, 'mental', mental);
    if (m.mental < 20 && !m.statuses.some((st) => st.id === 'depression')) addStatus(ctx, m, 'depression');
  }

  // 동료: 사망·이탈·도둑질
  for (const m of companions(s)) {
    if (m.health <= 0) {
      night('night.companion_dead', { name: m.name }, 'alert');
      s.people = s.people.filter((x) => x.id !== m.id);
      s.stats.companionsLost++;
      for (const o of s.people) changeGauge(ctx, o, 'mental', -10);
    } else if (m.mental <= 0 || m.trust <= 0) {
      night('night.companion_left', { name: m.name }, 'alert');
      s.people = s.people.filter((x) => x.id !== m.id);
      s.stats.companionsLost++;
    } else {
      if (m.trait === 'thief' && s.res.food > 0 && rng.chance(0.15) && !s.rules.includes('watch')) {
        changeRes(ctx, 'food', -1);
        s.flags.theft = (s.flags.theft ?? 0) + 1;
      }
      if (m.trait === 'lazy' && s.rules.includes('work')) m.trust = clamp(m.trust - 2);
      if (s.rules.includes('leader')) m.trust = clamp(m.trust - 1);
    }
  }

  // 반려동물
  if (s.pet && s.pet.alive) {
    const pet = s.pet;
    if (pet.missing) {
      if (rng.chance(0.3)) {
        pet.missing = false;
        if (rng.chance(0.3)) {
          night('night.pet_back_gift', {}, 'bonus');
          const sub = { ...ctx, notes: [] as string[] };
          gainRandomQuiet(sub);
          addLine(s, sub.notes.join(' '), 'bonus');
        } else night('night.pet_back', {}, 'bonus');
      }
    } else {
      pet.hunger = clamp(pet.hunger - 25);
      if (pet.hunger <= 0) {
        pet.health = clamp(pet.health - 20);
        night('night.pet_hungry', {}, 'alert');
      } else if (pet.hunger > 40) pet.health = clamp(pet.health + 5);
      if (pet.health <= 0) {
        pet.alive = false;
        night('night.pet_dead', {}, 'alert');
        changeGauge(ctx, p, 'mental', -20);
      }
    }
  }

  // 쥐, 부패, 젖은 쌀
  const catHere = petPresent(s) && s.pet!.kind === 'cat';
  if (s.res.food >= 3 && !s.facilities.includes('storehouse') && rng.chance(0.12)) {
    if (catHere) night('night.rats_cat');
    else {
      changeRes(ctx, 'food', -rng.int(1, 2));
      night('night.rats', {}, 'alert');
    }
  }
  if (s.weather === 'hot' && s.res.food > 6 && !hasItem(s, 'salt') && !s.facilities.includes('smoker') && !s.facilities.includes('storehouse')) {
    changeRes(ctx, 'food', -1);
    night('night.spoil', {}, 'alert');
  }
  if ((s.weather === 'rain' || s.weather === 'storm') && s.res.rice > 0 && !s.facilities.includes('shelter') && !s.facilities.includes('hut')) {
    changeRes(ctx, 'rice', -2);
    night('night.rice_wet', {}, 'alert');
  }

  // 시설 생산
  if ((s.weather === 'rain' || s.weather === 'storm') && s.facilities.includes('rain_catcher')) {
    let w = s.weather === 'rain' ? 2 : 1;
    if (hasItem(s, 'pot')) w += 1;
    if (hasItem(s, 'water_jug')) w *= 2;
    changeRes(ctx, 'water', w);
  }
  if (s.facilities.includes('garden') && s.gardenDay !== undefined && s.day - s.gardenDay >= BALANCE.gardenDays) {
    const n = rng.int(1, 4);
    changeRes(ctx, 'food', n);
    night('night.garden', { n }, 'bonus');
  }
  if (s.facilities.includes('well')) {
    const salty = rng.chance(0.1);
    changeRes(ctx, 'water', salty ? 1 : 2);
    if (salty) night('night.well_salty');
  }
  if (s.flags.waterskin) changeRes(ctx, 'water', 1);
  if (s.weather === 'sunny' && hasItem(s, 'solar_charger')) {
    const caps: Record<string, number> = { smartphone: 4, flashlight: 8, radio: 3 };
    for (const it of s.items) {
      if (caps[it.id] !== undefined && it.charges !== undefined && it.charges < caps[it.id]) it.charges++;
    }
  }

  // 모래 위 SOS
  if (s.flags.sos && !s.pendingEnding && rng.chance(BALANCE.sosDailyChance)) {
    s.pendingEnding = { id: 'rescue_heli' };
    night('night.heli_sos', {}, 'bonus');
  }

  // 카운터
  if (s.weather === 'storm') delete s.flags.typhoonReady;
  s.flags.signal = Math.max(0, (s.flags.signal ?? 0) - 1);
  s.flags.dryDays = s.weather === 'rain' || s.weather === 'storm' ? 0 : (s.flags.dryDays ?? 0) + 1;
  s.flags.injuryDays = p.statuses.some((st) => st.id === 'injury') ? (s.flags.injuryDays ?? 0) + 1 : 0;

  // 사망·정신 붕괴
  checkDeath(ctx);
  if (p.mental <= 0) {
    p.zeroMentalDays++;
    if (p.zeroMentalDays === 1) night('night.madness_warn', {}, 'alert');
    if (p.zeroMentalDays >= BALANCE.madnessDays && !s.pendingEnding) s.pendingEnding = { id: 'madness' };
  } else p.zeroMentalDays = 0;

  // 정착 엔딩
  if (!s.pendingEnding) {
    if (
      s.facilities.includes('garden') &&
      s.facilities.includes('town_hall') &&
      s.people.length >= BALANCE.villagePeople &&
      s.rules.length >= BALANCE.villageRules
    ) {
      s.pendingEnding = { id: s.flags.islandNamed ? 'republic' : 'village' };
    } else if (
      companions(s).length === 0 &&
      s.facilities.includes('garden') &&
      s.facilities.includes('hut') &&
      s.day >= BALANCE.paradiseDays
    ) {
      s.pendingEnding = { id: 'paradise' };
    }
  }
  if (!s.pendingEnding && s.day >= BALANCE.maxDays) s.pendingEnding = { id: 'still_here' };

  // 밤의 한 줄
  if (!s.pendingEnding || !content.endingMap[s.pendingEnding.id] || content.endingMap[s.pendingEnding.id].grade !== 'dead') {
    if (p.thirst <= 0) night('night.parched', {}, 'alert');
    else if (p.hunger <= 0) night('night.starving', {}, 'alert');
    else if (p.statuses.some((st) => st.id === 'infection' || st.id === 'poisoning')) night('night.sick');
    else if (p.statuses.some((st) => st.id === 'injury')) night('night.injured');
    else if (p.thirst < 30) night('night.thirsty');
    else if (p.hunger < 30) night('night.hungry');
    else if (p.statuses.some((st) => st.id === 'depression')) night('night.depression');
    else if (alone && rng.chance(0.5)) night('night.lonely');
    else if (p.health > 50 && p.mental > 50) night('night.good');
    if (petPresent(s) && rng.chance(0.45)) night(`night.${s.pet!.kind}`, {}, 'bonus');
    if (alone && hasItem(s, 'volleyball') && rng.chance(0.3)) night('night.volleyball', {}, 'bonus');
    if (hasItem(s, 'diary')) night('diary_bonus', {}, 'bonus');
  }

  // 불운 보정 카운터
  if (s.dayBad && !s.dayGood) s.badStreak++;
  else if (s.dayGood) s.badStreak = 0;

  s.current = null;
  s.phase = 'journal';
}

function gainRandomQuiet(ctx: Ctx): void {
  // 반려동물이 물어 온 선물
  const r = ctx.rng.next();
  if (r < 0.5) changeRes(ctx, 'food', 2);
  else if (r < 0.8) changeRes(ctx, 'materials', 2);
  else {
    const owned = new Set(ctx.s.items.map((i) => i.id));
    const pool = content.items.filter((i) => i.tag !== 'pet' && !owned.has(i.id) && !['ramen', 'rice', 'canned', 'chocolate', 'bottled_water', 'seeds'].includes(i.id));
    if (pool.length) {
      const it = ctx.rng.pick(pool);
      ctx.s.items.push({ uid: ctx.s.nextUid++, id: it.id, fromBag: false, charges: it.charges ? it.charges[0] : undefined });
      ctx.notes.push(`${eul(itemName(it.id))} 물고 왔다.`);
    }
  }
}

// ─────────────── 다음 날 / 엔딩 ───────────────

export function nextDay(state: RunState): RunState {
  if (state.phase !== 'journal') return state;
  const s = clone(state);
  s.journal.push(s.page);
  if (s.pendingEnding) {
    const id = finalEndingId(s, s.pendingEnding.id);
    s.ending = { id, day: s.day, titles: computeTitles(s, id) };
    s.phase = 'ended';
    return s;
  }
  startDay(s);
  return s;
}

// ─────────────── 물건 직접 사용 (행동 소모 없음) ───────────────

export interface UsableItem {
  id: string;
  label: string;
  reason?: string;
}

export function usableItems(s: RunState): UsableItem[] {
  const p = player(s);
  const out: UsableItem[] = [];
  const has = (st: string) => p.statuses.some((x) => x.id === st);
  if (hasItem(s, 'first_aid')) out.push({ id: 'first_aid', label: '구급상자로 부상 치료', reason: has('injury') ? undefined : '부상이 없다' });
  if (hasItem(s, 'antibiotics')) out.push({ id: 'antibiotics', label: '항생제로 감염 치료', reason: has('infection') ? undefined : '감염이 없다' });
  if (hasItem(s, 'duct_tape')) {
    const broken = s.facilities.length === 0;
    out.push({ id: 'duct_tape', label: '청테이프로 수리 (체력 +5, 멘탈 +3)', reason: broken ? '고칠 것이 없다' : undefined });
  }
  return out;
}

export function useItemNow(state: RunState, id: string): { state: RunState; text: string } {
  const s = clone(state);
  const ctx = makeCtx(s);
  const p = player(s);
  let text = '';
  if (id === 'first_aid' && p.statuses.some((x) => x.id === 'injury')) {
    useItemCharge(ctx, 'first_aid');
    cureStatus(ctx, p, 'injury');
    changeGauge(ctx, p, 'health', 5);
    text = '붕대를 감았다. 섬에서 받은 첫 진료다.';
  } else if (id === 'antibiotics' && p.statuses.some((x) => x.id === 'infection')) {
    useItemCharge(ctx, 'antibiotics');
    cureStatus(ctx, p, 'infection');
    if (ctx.rng.chance(0.2)) {
      changeGauge(ctx, p, 'health', -3);
      text = '항생제를 삼켰다. 열은 내렸고, 배가 아프다. 부작용이다.';
    } else text = '항생제를 삼켰다. 열이 내렸다.';
  } else if (id === 'duct_tape' && s.facilities.length) {
    useItemCharge(ctx, 'duct_tape');
    changeGauge(ctx, p, 'health', 5);
    changeGauge(ctx, p, 'mental', 3);
    if (ctx.rng.chance(0.15)) {
      const it = s.items.find((x) => x.id === 'duct_tape');
      if (it && it.charges !== undefined) it.charges++;
      text = '청테이프가 기적처럼 잘 붙었다. 한 번 더 쓸 수 있겠다.';
    } else text = '거점 곳곳을 청테이프로 보강했다. 마음이 놓인다.';
  } else return { state, text: '지금은 쓸 일이 없다.' };
  addLine(s, text + (ctx.notes.length ? ' ' + ctx.notes.join(' ') : ''), 'action');
  commit(ctx);
  return { state: s, text };
}

// ─────────────── 보조 ───────────────

export function statusList(p: Person): { id: string; name: string; emoji: string; desc: string }[] {
  return p.statuses.map((st) => ({ id: st.id, ...STATUS_INFO[st.id] }));
}

export { baseStage };

/** 결과 화면: 이번 판의 행운·불운 순간 3개 */
export function luckHighlights(s: RunState): { day: number; text: string; good: boolean }[] {
  const explicit = s.moments.filter((m) => !m.text.includes('대성공') && !m.text.includes('대실패'));
  const rolls = s.moments.filter((m) => m.text.includes('대성공') || m.text.includes('대실패'));
  const out = [...explicit, ...rolls];
  const seen = new Set<string>();
  return out.filter((m) => (seen.has(m.text) ? false : (seen.add(m.text), true))).slice(0, 3);
}

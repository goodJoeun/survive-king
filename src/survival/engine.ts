/**
 * 생존 단계 상태 머신.
 * 하루 = 배분(allocate) → 아침 사건(morning) → 06:30~해 질 녘까지 시계가 흐르는 행동(actions, 현장 사건 field) → 저녁 사건(evening) → 밤 정산 → 일지(journal)
 * 모든 공개 함수는 RunState를 받아 새 RunState를 돌려준다 (입력은 바꾸지 않는다).
 */
import { eveningStory, expeditions } from './islandStories';
import { content } from '../content';
import type { ChoiceDef, Cond, Difficulty, Effect, EventDef, HurtKind, JobId, Outcome, ResId, Weather } from '../content/types';
import { WEATHERS, ZONE_IDS, type Season } from '../content/types';
import { Rng } from '../core/rng';
import { addLine, fixJosa, pickLine } from './journal';
import { chillAlert, coverOf, nightForecast, NIGHT_HARM, isWetWeather } from './climate';
import {
  addBeacon,
  addStatus,
  applyEffects,
  addDelta,
  changeGauge,
  changeLeadership,
  changeRes,
  commit,
  computeChance,
  convertConsumable,
  deathCause,
  deathEnding,
  openArc,
  creditItem,
  type Ctx,
  cureStatus,
  eul,
  evalCond,
  finalEndingId,
  fmt,
  harm,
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
  SEASON_INFO,
  WARM_START,
  type Person,
  type RunState,
  STATUS_INFO,
  WEATHER_INFO,
  bal,
  baseStage,
  boardingBonus,
  byDay,
  clamp,
  companions,
  hasItem,
  player,
  seasonOf,
  warmthOf,
} from './state';
import { computeTitles } from './titles';
import { wearCraftedTools } from './craft';
import { potId } from './cook';
import { passTime, returnToCamp } from './actions';
import { activeArcs, endArc, prepDef, prepDone, syncArcs } from './arcs';
import { depart, leadershipOf, spyOf } from './party';
import { seaSpeed } from './voyage';
import { DAY_START, SUNSET, WEATHER_SHIFTS, fmtClock, fmtDuration, happensAt, herePlace, todayTags } from './world';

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
  /** 지난 판까지 알아낸 레시피 재료 (craft.ts의 startParts) */
  recentEndings?: string[];
  recipeParts?: RunState['recipeParts'];
}

const JOB_EMOJI: Record<JobId, string> = { office: '🧑‍💼', chef: '🧑‍🍳', reservist: '🪖' };

export function createRun(o: NewRunOptions): RunState {
  const rng = new Rng(`${o.seed}:island`);
  const blank: RunState = {
    v: 1,
    seed: o.seed,
    rng: rng.state,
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
        warmth: o.drifted ? 45 : WARM_START,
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
    stats: { ramenEaten: 0, crits: 0, fumbles: 0, explored: 0, built: 0, fish: 0, checks: 0, companionsLost: 0, itemHelps: {} },
    discoveries: [],
    ...(o.recentEndings?.length && { recentEndings: o.recentEndings.slice(0, 3) }),
    ...(o.recipeParts && { recipeParts: structuredClone(o.recipeParts) }),
    fedToday: false,
    seenCount: {},
    alerts: [],
    usedToday: [],
  };
  const s = blank;
  const ctx = makeCtx(s);
  // 섬 생성: 구역 자원량·배치 변형
  for (const z of ZONE_IDS) s.zones[z].rich = 0.8 + ctx.rng.next() * 0.5;
  s.layout = ctx.rng.int(0, 1);
  // 이 섬의 성격: 장마와 무더위의 순서, 그리고 우기의 끝에 오는 것(대태풍 또는 화산)
  if (ctx.rng.chance(0.45)) s.flags.dryFirst = 1;
  if (ctx.rng.chance(0.4)) s.flags.volcanoIsle = 1;
  if (o.drifted) s.flags.wet = 60;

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
      // 열어 보니 절반: 말없이 줄이지 않고 첫날 일지에 적는다 (도착 화면의 횟수 칩에도 표시)
      if (id === 'first_aid' && ctx.rng.chance(0.3)) {
        it.charges = 2;
        addLine(s, `⛑️ 구급상자를 열어 보니 절반이 비어 있다. 붕대와 소독약은 ${it.charges}번 쓸 만큼뿐이다.`, 'alert');
      }
      if (id === 'sunscreen' && ctx.rng.chance(0.3)) {
        it.charges = 2;
        addLine(s, `🧴 선크림의 유통기한이 지나 있다. 제대로 듣는 건 ${it.charges}번 바를 만큼뿐이다.`, 'alert');
      }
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
  // 일찍 탄 보상: 구명보트 비상 보관함
  if (!o.drifted) {
    const b = boardingBonus(o.prepTimeLeft);
    if (b.water + b.food > 0) {
      s.res.water += b.water;
      s.res.food += b.food;
      addLine(s, `일찍 탄 덕에 구명보트 비상 보관함을 챙겼다 (${[b.water ? `물 ${b.water}` : '', b.food ? `식량 ${b.food}` : ''].filter(Boolean).join(', ')}).`, 'bonus');
    }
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

/** 계절마다 다른 하늘 */
const SEASON_SKY: Record<Season, Record<Weather, number>> = {
  mild: { sunny: 32, cloudy: 24, rain: 16, storm: 4, hot: 12, fog: 10 },
  rainy: { sunny: 14, cloudy: 25, rain: 36, storm: 10, hot: 4, fog: 12 },
  dry: { sunny: 34, cloudy: 17, rain: 8, storm: 3, hot: 32, fog: 6 },
  storm: { sunny: 22, cloudy: 26, rain: 22, storm: 14, hot: 8, fog: 10 },
};

function rollWeather(ctx: Ctx, yesterday: Weather): Weather {
  const s = ctx.s;
  if (s.day === 1) return ctx.rng.chance(0.6) ? 'sunny' : 'cloudy';
  const w: Record<Weather, number> = { ...SEASON_SKY[seasonOf(s)] };
  w.storm = Math.max(w.storm, byDay(bal(s).stormWeight, s.day, 6) * 0.8);
  // 궂은 날씨는 잇달아 오지 않게: 어제와 같으면 확 줄이고, 최근 나흘에 두 번 왔으면 쉰다
  const recent = s.journal.slice(-4).map((p) => p.weather);
  for (const k of ['fog', 'hot', 'storm'] as const) {
    if (yesterday === k) w[k] *= 0.2;
    if (recent.filter((x) => x === k).length >= 2) w[k] = 0;
  }
  return ctx.rng.weighted(Object.keys(w) as Weather[], (k) => w[k])!;
}

function startDay(s: RunState, first = false): void {
  const ctx = makeCtx(s);
  if (!first) s.day++;
  s.weather = s.forcedWeather ?? rollWeather(ctx, s.page.weather);
  s.forcedWeather = undefined;
  // 대태풍이 오는 날은 하늘도 안다
  if (s.arcs?.storm && s.arcs.storm.due <= s.day) s.weather = 'storm';
  s.flags.rainToday = s.weather === 'rain' || s.weather === 'storm' ? 1 : 0;
  syncArcs(s);
  s.today = [];
  s.flags.labor = 0;
  delete s.flags.adviceMod;
  s.alerts = [];
  s.usedToday = [];
  s.held = undefined;
  s.page = { day: s.day, weather: s.weather, lines: s.page.day === s.day ? s.page.lines : [], deltas: s.page.day === s.day ? s.page.deltas : {} };
  s.dayBad = false;
  s.dayGood = false;
  s.morningQueue = [];
  s.eveningQueue = [];
  s.fieldQueue = undefined;
  s.queueActors = {};
  s.current = null;
  s.fedToday = false;

  addLine(s, `${WEATHER_INFO[s.weather].emoji} ${pickLine(ctx, `weather.${s.weather}`)}`, 'weather');

  // 시계: 해 뜨면 캠프에서 시작한다. 몸이 안 좋으면 늦게 일어난다
  // 어젯밤 잔 곳에서 눈을 뜬다
  s.loc = s.bed ?? 'camp';
  s.bed = undefined;
  s.lastReport = undefined;
  s.timeline = [];
  s.walkedToday = [];
  s.flags.workMin = 0;
  s.flags.restCount = 0;
  const expedition = expeditions.find(e => e.day === s.day);
  if (expedition) s.alerts.push('🧭 새 탐험 「' + expedition.title + '」 · 목표에서 두 장소를 확인하자.');
  if (bal(s).harvestLate.some(([d]) => d === s.day)) s.alerts.push('🍂 섬이 야위어 간다. 채집한 곳이 예전만큼 빨리 차지 않는다.');
  if (bal(s).eventHarm.some(([d]) => d > 1 && d === s.day)) s.alerts.push('⚠️ 섬이 거칠어진다. 이제 사건에서 다치면 더 크게 다친다.');
  if (s.day > 1 && seasonOf(s) !== seasonOf(s, s.day - 1)) {
    const info = SEASON_INFO[seasonOf(s)];
    s.alerts.push(`${info.emoji} 계절이 바뀌었다 — ${info.name}. ${info.desc}`);
    addLine(s, `${info.emoji} ${info.name}이(가) 시작됐다. ${info.desc}`, 'weather');
  }
  const chill = chillAlert(s);
  if (chill) s.alerts.push(chill);
  // 밤사이 열매가 다시 열리고 파도가 새 표류물을 가져온다. 많이 훑은 곳은 하룻밤에 다 차지 않는다
  const regrow = bal(s).harvestRegrow * byDay(bal(s).harvestLate, s.day, 1) * (s.weather === 'rain' || s.weather === 'storm' ? 1.5 : 1);
  for (const k of Object.keys(s.flags)) {
    if (!k.startsWith('hv_')) continue;
    const left = s.flags[k] - regrow;
    if (left > 0.01) s.flags[k] = left;
    else delete s.flags[k];
  }
  s.flags.fieldEvents = 0;
  s.dayEnd = SUNSET;
  let start = DAY_START + s.skipNext * 180;
  if (s.job === 'office' && ctx.rng.chance(0.3)) {
    s.dayEnd += 90;
    addLine(s, '야근 체질 발동. 오늘은 해가 져도 한 시간 반은 더 버틸 수 있다.', 'bonus');
    s.alerts.push('🧑‍💼 회사원 특성 「야근 체질」 발동! 오늘은 해가 져도 한 시간 반 더 움직인다');
  }
  if (s.skipNext > 0) {
    const why = s.flags.heatSkip ? '어제 더위를 먹은 탓에 ' : '';
    addLine(s, `${why}몸이 말을 듣지 않아 ${fmtClock(start)}이 되어서야 겨우 일어났다.`, 'alert');
  }
  s.skipNext = 0;
  s.flags.heatSkip = 0;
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
  const typhoon = !!s.arcs?.storm && s.arcs.storm.due <= s.day; // 대태풍은 낮에 잦아들지 않는다
  for (const [to, chance, from, until] of typhoon ? [] : WEATHER_SHIFTS[s.weather]) {
    if (ctx.rng.chance(chance)) {
      s.flags.wxAt = ctx.rng.int(from, until);
      s.flags.wxTo = WEATHERS.indexOf(to);
      break;
    }
  }

  // 자칭 생존 전문가의 조언 (절반은 틀린다)
  const expert = companions(s).find((m) => m.template === 'expert');
  if (expert) {
    const all = content.lines.expert_advice as string[];
    let i = all.indexOf(ctx.rng.pick(all));
    ctx.rng.chance(0.5); // 예전의 맞고 틀림 굴림: 난수 흐름을 그대로 둔다
    if (i === s.flags.adviceLast) i = (i + 1) % all.length; // 이틀 내리 같은 말은 하지 않는다
    s.flags.adviceLast = i;
    const advice = all[i];
    const right = adviceIsRight(s.seed, i, all.length);
    s.flags.adviceMod = right ? 8 : -8;
    const line = pickLine(ctx, right ? 'night.expert_right' : 'night.expert_wrong', { name: expert.name, advice });
    addLine(s, line, 'bonus');
    s.alerts.push(`🤓 ${line} (오늘 판정 ${right ? '+8' : '-8'}%)`);
  }

  // 국면: 남은 날을 알리고, 정해진 날이면 결말 사건을 앞세운다
  for (const { def, run, left } of activeArcs(s)) {
    if (left === null) continue;
    if (run.due <= s.day && def.final) {
      const ev = content.eventMap[def.final];
      (ev.time === 'morning' ? s.morningQueue : s.eveningQueue).push(def.final);
    } else if (left === 1) addLine(s, `${def.emoji} ${pickLine(ctx, 'arc_eve', { name: def.name })}`, def.tone === 'bad' ? 'alert' : 'bonus');
    else if (run.start < s.day) addLine(s, `${def.emoji} ${pickLine(ctx, def.tone === 'bad' ? 'arc_wait_bad' : 'arc_wait_good', { name: def.name, n: left })}`, def.tone === 'bad' ? 'alert' : 'bonus');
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

  // 요즘 다친 기억은 날마다 옅어진다 (오래된 상처가 사인이 되지 않게)
  for (const k of Object.keys(s.hurt ?? {}) as HurtKind[]) {
    const left = Math.floor(s.hurt![k]! * 0.6);
    if (left > 0) s.hurt![k] = left;
    else delete s.hurt![k];
  }

  // 위기: 오늘 저녁 벌어질 일을 정하고 아침에 조짐을 알린다. 결말 사건이 오는 날은 쉰다
  s.crisis = undefined;
  const crisisChance = byDay(bal(s).crisisChance, s.day, 0);
  const climaxToday = [...s.morningQueue, ...s.eveningQueue].some((id) => CLIMAX_CATS.has(content.eventMap[id]?.cat ?? ''));
  if (crisisChance > 0 && !s.voyage && !climaxToday && s.day - (s.flags.lastCrisis ?? -99) >= bal(s).crisisGap && ctx.rng.chance(crisisChance)) {
    const pool = content.events.filter((ev) => ev.cat === 'U' && isEligible(ctx, ev));
    const ev = ctx.rng.weighted(pool, (x) => x.weight ?? 1);
    if (ev) {
      s.crisis = ev.id;
      s.flags.lastCrisis = s.day;
      s.alerts.push(`🌘 조짐: ${fmt(ctx, ev.omen ?? '')}`);
    }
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
  if (ev.actor === 'spy') return spyOf(ctx.s) ?? null;
  if (ev.actor === 'innocent') {
    const clean = comps.filter((m) => !m.spy);
    return clean.length ? ctx.rng.pick(clean) : null;
  }
  if (ev.actor.startsWith('prefer:')) {
    const t = ev.actor.slice(7);
    const match = comps.filter((m) => m.trait === t);
    return match.length ? ctx.rng.pick(match) : ctx.rng.pick(comps);
  }
  const match = comps.filter((m) => m.trait === ev.actor);
  return match.length ? ctx.rng.pick(match) : null;
}

/** 사건 주인공이 될 사람이 일행에 있는가 */
function actorAvailable(s: RunState, actor: string): boolean {
  const comps = companions(s);
  if (actor === 'any' || actor.startsWith('prefer:')) return comps.length > 0;
  if (actor === 'spy') return !!spyOf(s);
  if (actor === 'innocent') return comps.some((m) => !m.spy);
  return comps.some((m) => m.trait === actor);
}

/** anywhere: 오늘 한 일에 묶인 곳은 따지지 않는다 (저녁 뽑기가 따로 본다) */
function isEligible(ctx: Ctx, ev: EventDef, anywhere = false): boolean {
  const s = ctx.s;
  if (ev.trigger) return false;
  const last = s.seen[ev.id];
  if (last !== undefined) {
    if (!ev.repeat) return false;
    if (s.day - last < ev.repeat) return false;
  }
  if (s.morningQueue.includes(ev.id) || s.eveningQueue.includes(ev.id)) return false;
  // 오늘 한 일에 걸린 사건은 그 일을 한 곳에서만: 저녁에 캠프로 돌아온 뒤 정글의 뱀을 만나지 않는다
  if (!anywhere && !happensAt(ev.when, s.today, herePlace(s))) return false;
  if (ev.actor) {
    // 성향 필수 사건은 그 성향의 동료가 있어야 한다
    const comps = companions(s);
    if (comps.length === 0) return false;
    if (!actorAvailable(s, ev.actor)) return false;
  }
  // 자연스럽게 자격을 갖춘 새 섬에서만 조수표의 발견 시점을 조정한다.
  if (ev.id === 'D9' && s.recentEndings?.length) {
    const chance = tideTableChance(s.recentEndings, ev.when?.chance ?? 0);
    return evalCond(ctx, { ...ev.when, chance });
  }
  return evalCond(ctx, ev.when);
}

export function tideTableChance(recent: string[], base: number): number {
  const last = recent[0];
  if (['new_land', 'still_here', 'volcano_dawn', 'storm_dawn'].includes(last)) return base * 2;
  if (['rescue_fisher', 'rescue_cargo', 'research', 'last_seat', 'memoir', 'rescue_lighthouse'].includes(last)) return base * 0.5;
  return base;
}

function eventWeight(s: RunState, ev: EventDef): number {
  let w = ev.weight ?? 1;
  if (ev.when?.today) w *= 4;
  if (ev.cat === 'D') {
    w *= (1 + (s.flags.signal ?? 0) * 0.3) * bal(s).rescueWeight;
    if (s.facilities.includes('signal_tower')) w *= 1.8;
    if (s.flags.lightOn) w *= 1.6;
    if (s.path === 'settle') w *= 0.6;
    else if (s.path === 'escape') w *= 1.25;
  }
  if (s.badStreak >= 3 && ev.tone === 'good') w *= 3; // 불운 보정
  if (ev.id === 'G5' && s.rules.includes('festival')) w *= 2;
  if (ev.cat === 'F' && s.drifted) w *= 1.2;
  return w;
}

function drawRandom(ctx: Ctx, time: 'morning' | 'evening', skip?: Set<string>): string | undefined {
  const s = ctx.s;
  const pool = content.events.filter(
    (ev) => !ev.priority && ev.cat !== 'U' && (ev.time ?? 'evening') === time && !skip?.has(ev.id) && isEligible(ctx, ev, true),
  );
  return ctx.rng.weighted(pool, (ev) => eventWeight(s, ev))?.id;
}

/** 지금 하던 일을 멈추고 이 사건을 그 자리에서 겪는다 (낮의 행동 중) */
export function startNow(ctx: Ctx, id: string, actorId?: string): void {
  const s = ctx.s;
  if (actorId) s.queueActors[id] = actorId;
  s.phase = 'field';
  setCurrent(ctx, id);
}

/** 이 사건에서 다치면 무엇 때문에 다친 것인가 */
function harmOf(def: EventDef): HurtKind {
  if (def.harm) return def.harm;
  return def.cat === 'E' ? 'beast' : def.cat === 'H' || def.cat === 'M' ? 'illness' : def.cat === 'N' ? 'cold' : def.cat === 'B' || def.cat === 'Z' ? 'wild'
    : def.cat === 'C' || def.cat === 'V' ? 'water' : def.cat === 'S' ? 'violence' : 'accident';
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
    const other = def.actor ? pickActor(ctx, def) : undefined;
    const comps = companions(s);
    actorId = other?.id ?? (comps.length ? ctx.rng.pick(comps).id : '');
  }
  s.current = { id, actorId: actorId || undefined };
  s.seen[id] = s.day;
  s.seenCount ??= {};
  s.seenCount[id] = (s.seenCount[id] ?? 0) + 1;
  s.held = undefined;
  if (def.fx) {
    const actor = s.people.find((p) => p.id === actorId);
    const sub = { ...ctx, actor, notes: [] as string[], deltas: {}, hurtKind: harmOf(def), crisis: def.cat === 'U' };
    applyEffects(sub, def.fx);
    s.current.notes = sub.notes.length ? sub.notes : undefined;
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
    // 위기는 저녁이 될 때 따로 확인했다 (endActions)
    if (!def.trigger && def.cat !== 'U' && !evalCond({ ...ctx, rng: new Rng(1) }, stripChance(def.when))) continue;
    if (def.actor && !actorAvailable(s, def.actor)) continue;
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
  /** 물건·시설이 없어 잠긴 선택지: "🔒 항생제가 있다면…" (다음 판에 챙길 이유) */
  locked?: string;
  /** 고르면 확실히 드는 대가 (행동 소모 등) */
  tags?: string[];
}

/** need 조건 중 '갖춘 것'(물건·시설·반려동물·자원·리더십·국면 준비) 때문에만 막혔으면 이유를, 다른 이유로 막혔으면 null */
function lockReason(ctx: Ctx, need: Cond): { locked?: string; short?: string } | null {
  const s = ctx.s;
  const { has, hasAny, facility, facilityAny, pet, res, leadershipMin, prep, ...rest } = need;
  if (Object.keys(rest).length && !evalCond(ctx, stripChance(rest))) return null;
  const arr = <T,>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
  const missing: string[] = [];
  const missingItems = arr(has).filter((id) => !hasItem(s, id));
  if (missingItems.length) missing.push(missingItems.map((id) => content.itemMap[id]?.name ?? id).join('·'));
  if (hasAny && !hasAny.some((id) => hasItem(s, id))) missing.push(hasAny.map((id) => content.itemMap[id]?.name ?? id).join('·'));
  const missingFac = arr(facility).filter((f) => !s.facilities.includes(f));
  if (missingFac.length) missing.push(missingFac.map((f) => content.facilityMap[f]?.name ?? f).join('·'));
  if (facilityAny && !facilityAny.some((f) => s.facilities.includes(f))) {
    missing.push(facilityAny.map((f) => content.facilityMap[f]?.name ?? f).join('·'));
  }
  if (pet) {
    if (s.pet && s.pet.alive && !s.pet.missing && (pet === 'any' || s.pet.kind === pet)) {
      /* 충족 */
    } else if (s.pet && (pet === 'any' || s.pet.kind === pet)) return null; // 데려왔지만 지금 곁에 없다
    else missing.push(pet === 'dog' ? '강아지' : pet === 'cat' ? '고양이' : '반려동물');
  }
  if (leadershipMin !== undefined && leadershipOf(s) < leadershipMin) missing.push(`리더십 ${leadershipMin}`);
  if (missing.length) {
    const names = missing.join(' + ');
    return { locked: fixJosa(`🔒 ${names}이(가) 있다면…`) };
  }
  // 국면에서 해 두지 않은 준비
  const undone = arr(prep).filter((k) => !prepDone(s, k));
  if (undone.length) {
    const defs = undone.map((k) => prepDef(k));
    if (defs.some((d) => !d || !s.arcs?.[d.arc.id])) return null;
    return { locked: `🔒 ‘${defs.map((d) => d!.prep.label).join('’, ‘')}’ 준비를 해 두었다면…` };
  }
  for (const [k, v] of Object.entries(res ?? {})) {
    if (s.res[k as ResId] < (v ?? 0)) return { short: `${RES_NAME[k as ResId]} ${v} 필요` };
  }
  return {};
}

/** 결과에 상관없이 확실히 드는 시간 대가 (오늘 몇 시간, 내일 아침 몇 시간) */
function timeTags(ch: ChoiceDef): string[] {
  const top = (o: Outcome | undefined, key: string): number | undefined => {
    const e = o?.fx?.find((x) => key in x);
    return e ? Number(e[key]) : undefined;
  };
  const sure = (key: string): number | undefined => {
    if (ch.out) return top(ch.out, key);
    const a = top(ch.ok, key);
    return a !== undefined && a === top(ch.fail, key) ? a : undefined;
  };
  const tags: string[] = [];
  const today = sure('actions');
  if (today && today < 0) tags.push(`⏳ 오늘 ${fmtDuration(-today * 150)} 소모`);
  const tomorrow = sure('skipActions');
  if (tomorrow && tomorrow > 0) tags.push(`⏳ 내일 아침 ${fmtDuration(tomorrow * 180)} 잃음`);
  return tags;
}

/** 실패하면 일사병: 내일 반나절이 걸린 도박임을 고르기 전에 알린다 */
function heatTags(ch: ChoiceDef): string[] {
  const hit = (o: Outcome | undefined) => !!o?.fx?.some((x) => x.status === 'heatstroke');
  if (hit(ch.out)) return ['🥵 일사병 — 내일 한낮까지 못 일어난다'];
  if (hit(ch.fail)) return ['🥵 실패하면 일사병 — 내일 한낮까지 못 일어난다'];
  return [];
}

/** 합류하는 사람마다 지닌 재주 — 받아들이기 전에 알 수 있는 만큼만 */
const JOIN_PERK: Record<string, string> = {
  cook: '🍳 한 끼가 더 든든해진다',
  expert: '🤓 매일 조언 (맞으면 판정 +8%, 틀리면 -8%)',
  hermit: '🌿 섬을 잘 안다 (일손 두 몫)',
  crew: '🩹 다친 몸이라 한동안 돌봐야 한다',
};

/** 사람을 들이는 선택지: 일손이 느는 만큼 입도 는다는 것을 고르기 전에 보여 준다 */
export function joinTags(ch: ChoiceDef): string[] {
  let heads = 0;
  const kinds = new Set<string>();
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    if (typeof o.join === 'string') {
      heads = Math.max(heads, Number(o.count ?? 1));
      kinds.add(o.join);
    }
    Object.values(o).forEach(walk);
  };
  walk([ch.out, ch.ok, ch.fail, (ch as unknown as Record<string, unknown>).branches]);
  if (!heads) return [];
  const n = heads > 1 ? `${heads}` : '한';
  const tags = [`👥 일손 +${heads} · 매일 물·식량이 ${n} 몫씩 더 든다`];
  for (const k of kinds) if (JOIN_PERK[k]) tags.push(JOIN_PERK[k]);
  return tags;
}

/** 며칠씩 묶이는 제약: 어느 결과가 나와도 걸리는 것만 (안전해 보이는 '피한다'가 실은 사흘 바다를 막는다) */
function limitTags(ch: ChoiceDef): string[] {
  const tags: string[] = [];
  for (const [id, n] of Object.entries(sureTimer(ch))) {
    const what = TIMER_LIMIT[id];
    if (what) tags.push(`⏳ ${n <= 1 ? '오늘' : `${DAY_WORD[n] ?? `${n}일`}간`} ${what}`);
  }
  return tags;
}

/** 이벤트 타이머가 걸려 있는 동안 막히거나 위험해지는 일 */
const TIMER_LIMIT: Record<string, string> = {
  shark: '낚시·잠수 못 함',
  oil: '낚시 못 함',
  jelly: '낚시하면 쏘일 수 있다',
  sprain: '길 개척 못 함',
};
const DAY_WORD: Record<number, string> = { 2: '이틀', 3: '사흘', 4: '나흘', 5: '닷새' };

/** 고르면 어떤 결과든 걸리는 타이머 (id → 일수) */
function sureTimer(ch: ChoiceDef): Record<string, number> {
  const branches = (o: Outcome | undefined): Effect[][] => {
    if (!o) return [];
    if (o.cases?.length) return o.cases.flatMap((c) => branches(c).map((fx) => [...(o.fx ?? []), ...fx]));
    if (o.pick?.length) return o.pick.flatMap((c) => branches(c).map((fx) => [...(o.fx ?? []), ...fx]));
    return [o.fx ?? []];
  };
  const all = ch.out ? branches(ch.out) : ch.ok && ch.fail ? [...branches(ch.ok), ...branches(ch.fail)] : [];
  if (!all.length) return {};
  const timersOf = (fx: Effect[]): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const e of fx) if ('timer' in e && typeof e.days === 'number') out[e.timer as string] = Math.max(out[e.timer as string] ?? 0, e.days);
    return out;
  };
  const [first, ...rest] = all.map(timersOf);
  const sure: Record<string, number> = {};
  for (const [id, n] of Object.entries(first)) {
    if (rest.every((r) => r[id] !== undefined)) sure[id] = Math.min(n, ...rest.map((r) => r[id]));
  }
  return sure;
}

/** 위기 카드: 고르면 확실히 잃는 것 (판정 없는 선택지만). 급할 때는 무엇을 내주는지 알고 골라야 한다 */
function lossTags(ctx: Ctx, ch: ChoiceDef): string[] {
  const s = ctx.s;
  const tags: string[] = [];
  for (const e of ch.out?.fx ?? []) {
    if ('res' in e) {
      for (const [k, v] of Object.entries(e.res as Record<string, number>)) {
        const n = Math.min(-v, s.res[k as ResId] ?? 0);
        if (v < 0 && n > 0) tags.push(`${RES_INFO[k as ResId].emoji} ${RES_NAME[k as ResId]} -${n}`);
      }
    } else if (typeof e.mental === 'number' && e.mental < 0) tags.push(`🧠 멘탈 ${e.mental}`);
    else if (typeof e.hp === 'number' && e.hp < 0) tags.push(`❤️ 체력 ${harm({ ...ctx, crisis: true }, e.hp)}`);
    else if (typeof e.allHp === 'number' && e.allHp < 0) tags.push(`❤️ 모두 체력 ${harm({ ...ctx, crisis: true }, e.allHp)}`);
    else if ('lose' in e) tags.push('🎒 물건 하나');
    else if ('breakFacility' in e && s.facilities.length) tags.push('🏕️ 시설 하나');
  }
  return tags;
}

export interface EventView {
  id: string;
  cat: string;
  title: string;
  text: string;
  tone?: string;
  actorName?: string;
  /** 카드가 나타나며 생긴 일 (망가진 준비, 열린 국면 …) */
  notes?: string[];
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
  const locked: ChoiceView[] = [];
  def.choices.forEach((ch, index) => {
    const v: ChoiceView = { index, label: fmt(ctx, ch.label) };
    if (ch.need && !evalCond(ctx, stripChance(ch.need))) {
      const why = lockReason(ctx, ch.need);
      if (!why) return; // 물건과 상관없는 이유로 막힌 선택지는 숨긴다
      if (why.locked) {
        v.locked = why.locked;
        v.disabled = '없음';
        locked.push(v);
        return;
      }
      if (why.short) v.disabled = why.short;
    }
    // 라벨에 이미 '(오늘 다섯 시간)'처럼 적혀 있으면 겹쳐 쓰지 않는다
    const tags = [...(/\((오늘|내일)/.test(v.label) ? [] : timeTags(ch)), ...limitTags(ch), ...joinTags(ch), ...heatTags(ch)];
    if (def.cat === 'U') tags.push(...lossTags(ctx, ch));
    if (tags.length) v.tags = tags;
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
  if (choices.every((c) => c.disabled)) choices.push({ index: -1, label: '어쩔 수 없다' });
  // 잠긴 선택지는 맨 아래에
  choices.push(...locked);
  const texts = [def.text, ...(def.textAlt ?? [])];
  const nth = Math.max(0, (s.seenCount?.[def.id] ?? 1) - 1);
  return {
    id: def.id,
    cat: def.cat,
    title: def.title,
    text: fmt(ctx, texts[nth % texts.length]),
    tone: def.tone,
    actorName: actor?.name,
    notes: s.current.notes,
    choices,
    resolved: s.current.resolved,
    showNumbers,
  };
}

/** 결말의 문턱에서 겪는 사건: 대단원·끄나풀과 해적·항해·화산 */
const CLIMAX_CATS = new Set(['R', 'S', 'V', 'K']);

export function chooseOption(state: RunState, index: number): RunState {
  if (!state.current || state.current.resolved) return state;
  const s = clone(state);
  const def = content.eventMap[s.current!.id];
  const actor = s.people.find((p) => p.id === s.current!.actorId);
  const queue = s.phase === 'morning' ? 'morning' : 'evening';
  const ctx = makeCtx(s, { actor, queue, climax: CLIMAX_CATS.has(def.cat), crisis: def.cat === 'U', hurtKind: harmOf(def) });
  let text = '';
  let check: CheckResult | undefined;
  const ch = index >= 0 ? def.choices[index] : undefined;
  // 잠긴 선택지·비용이 모자란 선택지는 고를 수 없다
  if (ch?.need && !evalCond({ ...ctx, rng: new Rng(7) }, stripChance(ch.need))) return state;
  if (ch && Object.entries(ch.cost ?? {}).some(([k, n]) => s.res[k as ResId] < (n ?? 0))) return state;
  if (!ch) {
    text = '어쩔 수 없었다.';
  } else {
    for (const [k, n] of Object.entries(ch.cost ?? {})) changeRes(ctx, k as ResId, -(n ?? 0));
    // 이 선택지를 열어 준 물건은 활약으로 센다
    const needs = [...(Array.isArray(ch.need?.has) ? ch.need.has : ch.need?.has ? [ch.need.has] : []), ...(ch.need?.hasAny ?? [])];
    for (const id of needs) if (hasItem(s, id)) creditItem(ctx, id);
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
      const { chance, items } = computeChance(ctx, ch.check);
      for (const id of items) creditItem(ctx, id);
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
  if (ch && actor && def.id.startsWith('BOND_')) {
    actor.memory = { day: s.day, title: def.title, text };
    s.flags.lastBond = s.day;
    const before = state.people.find(m => m.id === actor.id)?.trust;
    const change = before != null && before !== actor.trust ? before + ' → ' : '';
    ctx.notes.push(actor.name + ' · 신뢰 ' + change + actor.trust);
  }
  // 사람들 앞에서 한 말과 행동은 리더십으로 쌓인다
  if (check && companions(s).length) {
    const kind = ch?.check?.kind;
    const won = check.result === 'ok' || check.result === 'crit';
    if (kind === 'social') changeLeadership(ctx, won ? (check.result === 'crit' ? 4 : 2) : check.result === 'fumble' ? -4 : -2);
    else if (kind === 'physical' && def.tone === 'bad' && won) changeLeadership(ctx, 1);
  }
  syncArcs(s);
  if (def.tone === 'bad' && !(check && (check.result === 'ok' || check.result === 'crit'))) s.dayBad = true;
  if (def.tone === 'good' || (check && (check.result === 'ok' || check.result === 'crit'))) s.dayGood = true;

  s.current!.resolved = { choiceIndex: index, text, check, deltas: ctx.deltas };
  (s.current!.resolved as { notes?: string[] }).notes = ctx.notes.map(fixJosa);
  addLine(s, `「${def.title}」 ${[text, ...ctx.notes].filter(Boolean).join(' ')}`, 'event');
  s.page.lines[s.page.lines.length - 1].scene = fixJosa(text.replace(/^(대성공! |대실패\. )/, ''));
  checkDeath(ctx);
  commit(ctx);
  return s;
}

export function continueEvent(state: RunState): RunState {
  const s = clone(state);
  const ctx = makeCtx(s);
  s.held = undefined;
  if (s.pendingEnding) {
    // 결말이 정해졌으면 남은 사건은 건너뛰고 밤으로
    s.morningQueue = [];
    s.eveningQueue = [];
    s.current = null;
    if (s.flags.nightDone) {
      delete s.flags.nightDone;
      s.phase = 'journal';
    } else runNight(ctx);
    commit(ctx);
    return s;
  }
  // 쓰러졌다면 먼저 고비를 넘겨야 한다
  if (s.flags.brink && s.current?.id !== 'R9') {
    setCurrent(ctx, 'R9');
    commit(ctx);
    return s;
  }
  // 바다가 되돌려 보냈다: 낯익은 해변에서 하루를 접는다
  if (s.phase === 'voyage' && !s.voyage) {
    s.current = null;
    s.phase = 'journal';
    commit(ctx);
    return s;
  }
  // 배를 띄웠다: 섬에서의 하루는 여기서 끝난다
  if (s.voyage) {
    if (s.phase !== 'voyage') setSail(ctx);
    nextSeaDay(ctx);
    commit(ctx);
    return s;
  }
  if (s.phase === 'morning') {
    if (!advanceQueue(ctx, 'morning')) {
      closeDueArcs(s);
      s.phase = 'actions';
    }
  } else if (s.phase === 'field') {
    // 현장 사건을 수습하느라 반 시간쯤 흘렀다 (오늘 시간을 쓰는 선택지면 그 시간에 이미 들어 있다)
    if (fieldEventSpan(s)[0] <= FIELD_EVENT_MINUTES) passTime(ctx, FIELD_EVENT_MINUTES, 1);
    if (ctx.notes.length) addLine(s, ctx.notes.join(' '), 'alert');
    ctx.notes = [];
    checkDeath(ctx);
    s.current = null;
    const next = s.pendingEnding ? undefined : s.fieldQueue?.shift();
    if (s.flags.brink) setCurrent(ctx, 'R9');
    else if (next && content.eventMap[next]) setCurrent(ctx, next);
    else s.phase = 'actions';
  } else if (s.phase === 'evening') {
    // 밤사이 쓰러졌다가 고비를 넘긴 아침: 밤 정산은 이미 끝났다
    if (s.flags.nightDone) {
      s.current = null;
      s.phase = 'journal';
      delete s.flags.nightDone;
    } else if (!advanceQueue(ctx, 'evening')) {
      closeDueArcs(s);
      runNight(ctx);
    }
  }
  commit(ctx);
  return s;
}

/** 결말 사건이 지나간 국면을 닫는다 (미뤄진 것은 남는다) */
function closeDueArcs(s: RunState): void {
  for (const { def, run } of activeArcs(s)) {
    if (!run.due || run.due > s.day || !def.final) continue;
    // 저녁에 올 결말 사건(대태풍)은 저녁까지 기다린다
    if (s.phase === 'morning' && content.eventMap[def.final].time !== 'morning') continue;
    endArc(s, def.id);
    if (def.id === 'raid') s.flags.raidCalm = s.day + BALANCE.raidCalmDays;
  }
}

// ─────────────── 항해 ───────────────

/** 섬을 떠나는 순간: 남은 사건을 접고 바다 위의 첫날로 */
function setSail(ctx: Ctx): void {
  const s = ctx.s;
  s.morningQueue = [];
  s.eveningQueue = [];
  s.chains = [];
  s.phase = 'voyage';
  s.loc = 'beach';
  addLine(s, '섬이 점이 되어 사라졌다. 앞에는 바다뿐이다.', 'event');
}

const SEA_WEATHER: Record<Weather, number> = { sunny: 34, cloudy: 26, rain: 14, storm: 8, hot: 12, fog: 6 };

/** 바다 위의 하루가 저물고 다음 날이 온다: 먹고 마시고, 배가 닳고, 앞으로 나아간다 */
function nextSeaDay(ctx: Ctx): void {
  const s = ctx.s;
  const v = s.voyage!;
  // 배가 풀렸으면 그 자리에서 붙들어야 한다
  if (v.hull <= 0 && s.current?.id !== 'V8') {
    setCurrent(ctx, 'V8');
    return;
  }
  // 이어지는 사건 (구명정이 내려온다 …)
  const follow = s.eveningQueue.shift();
  if (follow && content.eventMap[follow]) {
    setCurrent(ctx, follow);
    return;
  }
  if (v.leg >= BALANCE.seaLegs || v.dist >= 100 || s.day >= BALANCE.maxDays - 1) {
    if (s.seen.V9 !== undefined && s.seen.V9 >= v.startDay) {
      // 마지막 장면까지 왔는데 결말이 없다면 (있어서는 안 되는 길) 다른 섬에 닿는다
      s.pendingEnding = { id: 'raft_other_island' };
      endAtSea(ctx);
      return;
    }
    if (s.day < BALANCE.maxDays) newSeaPage(ctx);
    setCurrent(ctx, 'V9');
    return;
  }
  v.leg++;
  newSeaPage(ctx);
  seaToll(ctx);
  checkDeath(ctx);
  if (s.pendingEnding) {
    endAtSea(ctx);
    return;
  }
  if (s.flags.brink) {
    setCurrent(ctx, 'R9');
    return;
  }
  const pool = content.events.filter((ev) => ev.cat === 'V' && isEligible(ctx, ev));
  const urgent = pool.find((ev) => ev.priority);
  const ev = urgent ?? ctx.rng.weighted(pool, (e) => e.weight ?? 1);
  setCurrent(ctx, ev?.id ?? 'V9');
}

function newSeaPage(ctx: Ctx): void {
  const s = ctx.s;
  s.journal.push(s.page);
  s.day++;
  s.weather = ctx.rng.weighted(Object.keys(SEA_WEATHER) as Weather[], (w) => SEA_WEATHER[w])!;
  s.page = { day: s.day, weather: s.weather, lines: [], deltas: {} };
  s.timeline = [];
  s.alerts = [];
  s.usedToday = [];
  addLine(s, `⛵ 바다 위, ${s.day - s.voyage!.startDay}일째. ${WEATHER_INFO[s.weather].name}.`, 'weather');
}

/** 하루 치 물과 식량, 선체, 나아간 거리 */
function seaToll(ctx: Ctx): void {
  const s = ctx.s;
  const v = s.voyage!;
  // 바다에서도 섬의 난이도를 따른다 (쉬움이 기준)
  const b = bal(s);
  const dryness = b.thirstDrain / BALANCE.thirstDrain;
  const appetite = b.hungerDrain / BALANCE.hungerDrain;
  const sip = Math.round(26 * (b.waterRestore / BALANCE.waterRestore));
  const bite = Math.round(18 * (b.foodRestore / BALANCE.foodRestore));
  for (const m of s.people) {
    changeGauge(ctx, m, 'thirst', -Math.round((s.weather === 'hot' ? 30 : 22) * dryness));
    changeGauge(ctx, m, 'hunger', -Math.round(16 * appetite));
    if (s.res.water > 0) {
      changeRes(ctx, 'water', -1);
      changeGauge(ctx, m, 'thirst', sip);
    }
    if (s.res.food > 0) {
      changeRes(ctx, 'food', -1);
      changeGauge(ctx, m, 'hunger', bite);
    } else if (s.res.ramen > 0) {
      changeRes(ctx, 'ramen', -1);
      changeGauge(ctx, m, 'hunger', bite);
      if (m.isPlayer) s.stats.ramenEaten++;
    }
    if (m.thirst <= 0) changeGauge({ ...ctx, hurtKind: 'thirst' }, m, 'health', -18);
    if (m.hunger <= 0) changeGauge({ ...ctx, hurtKind: 'hunger' }, m, 'health', -8);
  }
  for (const m of companions(s)) {
    if (m.health > 0) continue;
    addLine(s, pickLine(ctx, 'night.companion_dead', { name: m.name }), 'alert');
    s.people = s.people.filter((x) => x.id !== m.id);
    depart(s, m, 'dead');
    s.stats.companionsLost++;
    changeGauge(ctx, player(s), 'mental', -10);
  }
  const rough = s.weather === 'storm' ? 5 : s.weather === 'rain' ? 2 : 0;
  const wear = BALANCE.hullWear + rough;
  const go = Math.max(4, seaSpeed(s, v.boat) + (s.weather === 'storm' ? -3 : s.weather === 'sunny' ? 1 : s.weather === 'fog' ? -2 : 0));
  addDelta(ctx, 'hull', -Math.min(wear, v.hull));
  v.hull = clamp(v.hull - wear);
  addDelta(ctx, 'dist', Math.min(go, 100 - v.dist));
  v.dist = clamp(v.dist + go);
}

function endAtSea(ctx: Ctx): void {
  ctx.s.current = null;
  ctx.s.phase = 'journal';
}

// ─────────────── 배분 ───────────────

export function foodSupply(s: RunState): number {
  return s.res.food + s.res.ramen + (s.facilities.includes('campfire') ? s.res.rice : 0);
}

/** 한 사람이 한 끼에 회복하는 양 */
export function foodRestore(s: RunState): number {
  let restore: number = bal(s).foodRestore;
  if (s.job === 'chef') restore += 10;
  if (companions(s).some((m) => m.template === 'cook')) restore += 10;
  return restore;
}

export const MAX_PORTIONS = 3;

/** 오늘 낮에 움직이고 밤을 지나며 줄어들 양 (어림). 하루 열 시간 보통 일을 한다고 친다 */
export function expectedDrain(s: RunState, kind: 'food' | 'water'): number {
  if (kind === 'food') return bal(s).hungerDrain + Math.round(bal(s).hungerPerHour[1] * 10);
  const day = bal(s).thirstPerHour[1] * 10 * (s.weather === 'hot' ? BALANCE.thirstHotMul : s.weather === 'rain' ? 0.7 : 1);
  return bal(s).thirstDrain + (s.weather === 'hot' ? BALANCE.thirstDrainHot : 0) - (s.weather === 'rain' ? 3 : 0) + Math.round(day);
}

/**
 * 기본 배분: 넘쳐서 버리는 양이 거의 없을 만큼 먹이고, 오늘 밤 위험해질 것 같으면 조금 넘쳐도 먹인다.
 * 예) 배부름 11에 식량 5 → 2몫 (81). 수분 61 → 0몫 (낮에 목마르면 「몸 챙기기」에서 마시면 된다)
 */
function portionsFor(gauge: number, restore: number, drain: number, available: number): number {
  let n = 0;
  while (n < MAX_PORTIONS && n < available) {
    const now = gauge + n * restore;
    const waste = Math.max(0, now + restore - 100);
    if (waste <= 2) n++; // 거의 안 넘친다
    else if (now - drain < 25) n++; // 넘치더라도 오늘 밤 위험하면 먹는다
    else break;
  }
  return n;
}

/**
 * 기본 배분: 가장 굶주린 사람부터. 다만 주인공이 쓰러지면 판이 끝나므로,
 * 몸이 위태로운 주인공은 물·식량을 맨 먼저 받는다.
 */
export function defaultAllocation(s: RunState): Allocation {
  const alloc: Allocation = { food: {}, water: {} };
  let food = foodSupply(s);
  let water = s.res.water;
  const fr = foodRestore(s);
  const need = (m: Person) => m.hunger + m.thirst - (m.isPlayer && m.health <= BALANCE.allocPlayerFirstHp ? 1000 : 0);
  const order = [...s.people].sort((a, b) => need(a) - need(b));
  for (const m of order) {
    const f = portionsFor(m.hunger, fr, expectedDrain(s, 'food'), food);
    alloc.food[m.id] = f;
    food -= f;
    const w = portionsFor(m.thirst, bal(s).waterRestore, expectedDrain(s, 'water'), water);
    alloc.water[m.id] = w;
    water -= w;
  }
  if (s.pet && petPresent(s)) {
    alloc.food.pet = s.pet.hunger < 60 && food > 0 ? 1 : 0;
  }
  return alloc;
}

/**
 * 물이 사람 수만큼도 없는데 물 구하러 가는 동료가 없으면, 맡길 만한 사람을 짚어 준다 (나를 돕던 사람부터).
 * 아침 배분 화면에서 한 번 눌러 맡길 수 있게 한다.
 */
export function waterJobHint(s: RunState): Person | null {
  const mates = companions(s);
  if (!mates.length || s.res.water >= s.people.length) return null;
  const jobOf = (m: Person) => s.jobs?.[m.id] ?? 'help';
  if (mates.some((m) => jobOf(m) === 'water')) return null;
  return mates.find((m) => jobOf(m) === 'help') ?? mates.find((m) => jobOf(m) !== 'rest') ?? null;
}

/**
 * 오늘 밤 빗물받이에 고일 물. 낮에 비가 그쳤어도 내린 만큼은 고인다
 * (종일 비 2, 폭풍 1 — 바람에 쏟긴다, 오다 그친 비 1. 냄비나 질그릇 +1, 방수포 +1, 그다음 물통 두 배).
 */
export function rainCatch(s: RunState): number {
  if (!s.facilities.includes('rain_catcher')) return 0;
  const now = s.weather === 'rain' || s.weather === 'storm';
  if (!now && !s.flags.rainToday) return 0;
  let w = s.weather === 'rain' ? 2 : 1;
  if (potId(s)) w += 1;
  if (hasItem(s, 'tarp')) w += 1;
  if (hasItem(s, 'water_jug')) w *= 2;
  return w;
}

/** 아침 예보에 덧붙이는 빗물 안내: 빗물받이가 있을 때만 물이 생긴다 */
export function rainHint(s: RunState): string | null {
  if (s.weather !== 'rain' && s.weather !== 'storm') return null;
  const n = rainCatch(s);
  return n > 0 ? `오늘 밤 빗물받이에 물이 ${n}쯤 고인다.` : '빗물받이가 없어 빗물을 받지 못한다 (건설: 자재 2).';
}

/**
 * 전문가의 조언은 섬마다 절반이 맞고 절반이 틀리되, 같은 말은 그 섬에서 늘 같은 쪽이다
 * (어제 틀렸던 말이 오늘 맞으면 조언이 아니라 동전 던지기다).
 */
export function adviceIsRight(seed: string, index: number, total: number): boolean {
  const score = (i: number) => {
    let h = 2166136261;
    for (const c of `${seed}#advice${i}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return (h >>> 0) + i / 1000;
  };
  const mine = score(index);
  let below = 0;
  for (let i = 0; i < total; i++) if (i !== index && score(i) < mine) below++;
  return below < Math.floor(total / 2);
}

/** 옛 세이브(true/false)도 몫 수로 읽는다 */
export function portions(v: number | boolean | undefined): number {
  return typeof v === 'boolean' ? (v ? 1 : 0) : (v ?? 0);
}

function consumeFood(ctx: Ctx, eater: Person): 'food' | 'rice' | 'ramen' | null {
  const s = ctx.s;
  let kind: 'food' | 'rice' | 'ramen' | null = null;
  const canCook = s.res.rice > 0 && s.facilities.includes('campfire');
  // 날것이 넘쳐 썩기 직전이면 날것부터, 아니면 모닥불에 지은 밥이 먼저 (든든하다). 컵라면은 마지막
  if (s.res.food > 6) kind = 'food';
  else if (canCook) kind = 'rice';
  else if (s.res.food > 0) kind = 'food';
  else if (s.res.ramen > 0) kind = 'ramen';
  if (!kind) return null;
  changeRes(ctx, kind, -1);
  changeGauge(ctx, eater, 'hunger', foodRestore(s) + (kind === 'rice' ? 10 : 0));
  if (kind === 'rice') changeGauge(ctx, eater, 'mental', 2);
  if (kind !== 'food') {
    // 컵라면·쌀은 챙겨 온 물건이 끼니가 된 것 — 끼니마다 활약으로 센다
    const st = s.stats;
    st.itemHelps ??= {};
    st.itemHelps[kind] = (st.itemHelps[kind] ?? 0) + 1;
  }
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

/** 불 없이 날것을 먹고 있는가 */
export function rawEating(s: RunState): boolean {
  const cooked = (s.facilities.includes('campfire') && s.res.wood > 0) || s.facilities.includes('stove') || s.facilities.includes('smoker');
  return !cooked && !hasItem(s, 'salt') && !hasItem(s, 'burner');
}

/** 아침 배분의 한 줄: 실제로 나눈 것과 남은 것에 맞는 문장을 고른다 */
export function rationKey(
  s: RunState,
  meal: { food: number; foodWanted: number; water: number; waterWanted: number; mine: number },
): 'none' | 'water_only' | 'food_only' | 'partial' | 'enough' | 'full' | 'full_last' {
  if (meal.food + meal.water === 0) return 'none';
  if (meal.food === 0) return 'water_only';
  if (meal.water === 0) return 'food_only';
  if (meal.food < meal.foodWanted || meal.water < meal.waterWanted) return 'partial';
  // '배가 부르다'는 내가 먹었고 정말 배가 찼을 때만
  if (meal.mine === 0 || player(s).hunger < 60) return 'enough';
  return s.res.food + s.res.ramen + s.res.rice === 0 ? 'full_last' : 'full';
}

export function applyAllocation(state: RunState, alloc: Allocation): RunState {
  if (state.phase !== 'allocate') return state;
  const s = clone(state);
  const ctx = makeCtx(s);
  s.lastAllocation = alloc;
  const eaten = new Set<string>();
  // 먹을 것과 마실 것을 따로 센다: 물만 나눈 아침에 '배가 부르다'고 쓰지 않게
  const meal = { food: 0, foodWanted: 0, water: 0, waterWanted: 0, mine: 0 };
  for (const m of s.people) {
    for (let i = 0; i < Math.min(MAX_PORTIONS, portions(alloc.food[m.id])); i++) {
      meal.foodWanted++;
      const k = consumeFood(ctx, m);
      if (k) {
        meal.food++;
        if (m.isPlayer) meal.mine++;
        eaten.add(k);
      }
    }
    for (let i = 0; i < Math.min(MAX_PORTIONS, portions(alloc.water[m.id])); i++) {
      meal.waterWanted++;
      if (s.res.water > 0) {
        changeRes(ctx, 'water', -1);
        changeGauge(ctx, m, 'thirst', bal(s).waterRestore);
        meal.water++;
      }
    }
  }
  const fed = meal.food + meal.water;
  if (portions(alloc.food.pet) > 0 && s.pet && petPresent(s)) {
    const before = { ...s.res };
    if (s.res.food > 0) changeRes(ctx, 'food', -1);
    else if (s.res.ramen > 0) changeRes(ctx, 'ramen', -1);
    if (before.food !== s.res.food || before.ramen !== s.res.ramen) s.pet.hunger = clamp(s.pet.hunger + 50);
  }
  const p = player(s);
  const playerAte = portions(alloc.food[p.id]) > 0;
  // 한 몫이 넘치지 않고 들어갈 만큼 배고픈데 굶겼으면 불공평하다 (배부른 사람을 건너뛴 건 아니다)
  const full = Math.min(75, 103 - foodRestore(s));
  const starved = companions(s).filter((m) => portions(alloc.food[m.id]) === 0 && m.hunger < full);
  if (playerAte && starved.length) {
    s.flags.unfair = (s.flags.unfair ?? 0) + 1;
    for (const m of starved) m.trust = clamp(m.trust - 4);
    changeLeadership(ctx, -2);
  } else if (companions(s).length && fed > 0 && !starved.length) {
    // 골고루 나눈 하루가 쌓여 리더를 만든다. 내가 굶으면서 나눴다면 더
    changeLeadership(ctx, !playerAte && p.hunger < 60 ? 2 : 0.7);
  }
  s.fedToday = fed > 0;
  // 불도 소금도 없이 날것을 먹으면 탈이 날 수 있다
  if (eaten.has('food') && rawEating(s) && s.day > 1 && ctx.rng.chance(bal(s).rawRisk)) {
    addStatus(ctx, player(s), 'poisoning');
    addLine(s, `불에 익히지 않은 것을 먹고 배가 뒤틀린다. ${ctx.notes.splice(0).join(' ')}`, 'alert');
  }
  const key = rationKey(s, meal);
  let line = pickLine(ctx, `ration.${key}`);
  if (s.res.water === 0 && s.people.some((m) => m.thirst < 40)) line += ' 그런데 물이 한 방울도 없다. 오늘은 물부터 구해야 한다.';
  else if (key !== 'full_last' && s.res.food + s.res.ramen === 0 && s.people.some((m) => m.hunger < 40)) line += ' 먹을 것이 바닥났다.';
  if (eaten.has('ramen')) line += ' ' + pickLine(ctx, 'ration.ramen');
  if (eaten.has('rice')) line += ' ' + pickLine(ctx, 'ration.rice');
  if (s.flags.cookSad) {
    const cook = companions(s).find((m) => m.template === 'cook');
    if (cook) line += ' ' + pickLine(ctx, 'ration.cook_hates', { name: cook.name });
    delete s.flags.cookSad;
  }
  addLine(s, line, 'action');
  s.phase = 'morning';
  if (!advanceQueue(ctx, 'morning')) {
    closeDueArcs(s);
    s.phase = 'actions';
  }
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

/**
 * 현장 사건에 드는 시간 [가장 짧게, 가장 길게] (분). 고른 뒤면 그 선택지의 시간 하나.
 * 수습에 반 시간쯤, 오늘 시간을 쓰는 선택지({ actions: -1 })면 그 시간이 전부다 (반 시간을 따로 더하지 않는다)
 */
export function fieldEventSpan(s: RunState): [number, number] {
  const def = s.current && content.eventMap[s.current.id];
  if (!def) return [FIELD_EVENT_MINUTES, FIELD_EVENT_MINUTES];
  const lost = (o: Outcome | undefined) => {
    const e = o?.fx?.find((x) => 'actions' in x);
    const n = e ? Number(e.actions) : 0;
    return n < 0 ? -n * 150 : 0;
  };
  const choiceSpan = (ch: ChoiceDef) => {
    const outs = [ch.out, ch.ok, ch.fail, ch.crit, ch.fumble].filter(Boolean) as Outcome[];
    return outs.length ? outs.map(lost) : [0];
  };
  const r = s.current!.resolved;
  let spans: number[];
  if (r) {
    const ch = def.choices[r.choiceIndex];
    const res = r.check?.result;
    const o = ch && (ch.out ?? (res === 'crit' ? (ch.crit ?? ch.ok) : res === 'fumble' ? (ch.fumble ?? ch.fail) : res === 'ok' ? ch.ok : ch.fail));
    spans = [lost(o)];
  } else spans = def.choices.flatMap(choiceSpan);
  return [Math.max(FIELD_EVENT_MINUTES, Math.min(...spans)), Math.max(FIELD_EVENT_MINUTES, ...spans)];
}

/** 꼭 벌어져야 하는 사건이 방금 한 일에 걸렸으면 (처음 들어선 등대) 그 자리에서 바로 겪는다 */
export function startOnSite(ctx: Ctx, tags: string[]): boolean {
  const s = ctx.s;
  if (s.phase !== 'actions' || s.current || !tags.length) return false;
  const ev = content.events.find(
    (e) => e.priority && (e.time ?? 'evening') === 'evening' && todayTags(e.when).some((t) => tags.includes(t)) && isEligible(ctx, e),
  );
  if (!ev) return false;
  s.flags.drawn = (s.flags.drawn ?? 0) + 1;
  startNow(ctx, ev.id);
  return true;
}

export function startFieldEvent(ctx: Ctx, tags: string[], chance: number): boolean {
  const s = ctx.s;
  if (s.phase !== 'actions' || s.current || !tags.length) return false;
  if ((s.flags.fieldEvents ?? 0) >= 2) return false;
  if ((s.flags.drawn ?? 0) >= (s.flags.eventBudget ?? 1) + bal(s).fieldEventSlack) return false;
  if (!ctx.rng.chance(Math.min(1, chance * bal(s).fieldEventMul))) return false;
  // 오늘 한 일에 걸린 사건 (any 안쪽의 조건까지): 저녁에는 그 자리에 없으면 오지 않으므로 여기서 뽑는다
  const pool = content.events.filter((ev) => {
    if (ev.priority || (ev.time ?? 'evening') !== 'evening') return false;
    return todayTags(ev.when).some((t) => tags.includes(t)) && isEligible(ctx, ev);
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
  if (!s.bed) {
    const back = returnToCamp(ctx);
    if (back) addLine(s, back, 'action');
  }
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
  // 개인 이야기는 다른 사건이 기다리지 않는 저녁에 한 자리만 쓴다.
  const story = !s.eveningQueue.length && herePlace(s) === 'camp' ? eveningStory(s) : undefined;
  if (story) {
    s.queueActors[story.id] = story.actor;
    s.eveningQueue.push(story.id);
    s.flags.drawn = (s.flags.drawn ?? 0) + 1;
  }
  let budget = (s.flags.eventBudget ?? 1) - (s.flags.drawn ?? 0);
  if (s.eveningQueue.length === 0 && s.morningQueue.length === 0) budget = Math.max(budget, 1);
  // 오늘 한 일에 묶인 사건(정글의 뱀)이 뽑혔는데 지금 그곳에 없으면 그 몫은 조용히 지나간다.
  // 다른 사건으로 채우지 않는다: 그러면 캠프의 사건(원숭이 도둑, 멧돼지)만 잦아진다. 묶인 사건은 낮의 현장에서 겪는다
  const passed = new Set<string>();
  for (let i = 0; i < budget; i++) {
    const id = drawRandom(ctx, 'evening', passed);
    if (!id) break;
    if (!happensAt(content.eventMap[id].when, s.today, herePlace(s))) {
      passed.add(id);
      continue;
    }
    s.eveningQueue.push(id);
  }
  // 아침에 조짐이 보였던 위기. 사건 예산과 따로 센다 (구조·발견 사건을 밀어내지 않게)
  if (s.crisis) {
    const ev = content.eventMap[s.crisis];
    s.crisis = undefined;
    if (ev && evalCond({ ...ctx, rng: new Rng(1) }, { ...stripChance(ev.when), weather: undefined, res: undefined })) s.eveningQueue.push(ev.id);
    else addLine(s, '🌘 아침의 조짐은 별일 없이 지나갔다.', 'bonus');
  }
  s.phase = 'evening';
  if (s.flags.brink) setCurrent(ctx, 'R9');
  else if (!advanceQueue(ctx, 'evening')) {
    closeDueArcs(s);
    runNight(ctx);
  }
  commit(ctx);
  return s;
}

// ─────────────── 밤 정산 ───────────────

export function checkDeath(ctx: Ctx): void {
  const s = ctx.s;
  const p = player(s);
  if (p.health > 0 || s.pendingEnding) return;
  // 처음 쓰러진 순간은 끝이 아니라 고비다 (R9). 두 번은 없다
  if (!s.flags.lastStand) {
    s.flags.lastStand = 1;
    s.flags.brink = 1;
    p.health = 1;
    addLine(s, pickLine(ctx, 'brink'), 'alert');
    return;
  }
  if (s.flags.brink) {
    p.health = 1;
    return;
  }
  s.pendingEnding = { id: deathEnding(s), cause: deathCause(s) };
}

function runNight(ctx: Ctx): void {
  const s = ctx.s;
  const rng = ctx.rng;
  const p = player(s);
  if (s.voyage) {
    endAtSea(ctx);
    return;
  }
  // 결말이 이미 정해졌으면 (섬을 떠났다, 쓰러졌다) 그날 밤은 없다: 마지막 장면이 일지의 마지막 줄이다
  if (s.pendingEnding) {
    s.current = null;
    s.phase = 'journal';
    return;
  }
  const night = (key: string, vars: Record<string, string | number> = {}, kind: 'night' | 'alert' | 'bonus' = 'night') =>
    addLine(s, pickLine(ctx, key, vars), kind);

  // 손수 만든 도구는 쓰다 보면 망가진다
  for (const id of wearCraftedTools(ctx)) {
    addLine(s, `손수 만든 ${itemName(id)}이(가) 끝내 망가졌다. 만드는 법은 손이 기억한다.`, 'alert');
  }

  // 잠자리와 불: 어디서 자는지, 불이 살아 있는지가 밤의 온기를 정한다
  const bed = s.bed ?? 'camp';
  const cold = nightForecast(s, bed);
  const fireLit = cold.fire;
  const fireDied = !fireLit && bed === 'camp' && s.facilities.includes('campfire');
  if (fireLit) changeRes(ctx, 'wood', -1);
  else if (fireDied) {
    if (s.res.wood > 0) addLine(s, '빗줄기에 모닥불이 죽었다. 젖은 장작에서 김만 올랐다.', 'alert');
    else night('night.fire_out', {}, 'alert');
    changeGauge(ctx, p, 'mental', -3);
  }
  if (bed !== 'camp') {
    s.flags[`slept_${bed}`] = (s.flags[`slept_${bed}`] ?? 0) + 1;
    night(`night.bed_${bed}${bed === 'cave' && fireLit ? '_fire' : ''}`);
    // 비워 둔 캠프에는 손님이 온다
    if (s.res.food >= 3 && !s.facilities.includes('fence') && !s.facilities.includes('storehouse') && rng.chance(0.18)) {
      changeRes(ctx, 'food', -rng.int(1, 3));
      night('night.empty_camp', {}, 'alert');
    }
  }
  nightChill(ctx, cold, fireDied);
  // 급히 지은 집은 비바람에 무너진다
  for (const [f, storm, rain] of [['lean_to', 0.4, 0.07], ['shelter', hasItem(s, 'tent') ? 0.06 : 0.14, 0.02]] as const) {
    if (!s.facilities.includes(f) || s.facilities.includes('hut')) continue;
    if (!rng.chance((s.weather === 'storm' ? storm : s.weather === 'rain' ? rain : 0) * bal(s).wearHome)) continue;
    s.facilities = s.facilities.filter((x) => x !== f);
    delete s.buildProgress[f];
    addLine(s, `${content.facilityMap[f].name}이(가) 밤사이 비바람에 무너졌다. 더 튼튼한 집이 필요하다.`, 'alert');
  }

  const hit = (m: Person, n: number, kind: HurtKind) => changeGauge({ ...ctx, hurtKind: kind }, m, 'health', -n);
  const alone = companions(s).length === 0;
  // 주인공은 낮 동안 움직인 만큼 이미 줄었다. 동료는 하루치 보통 일을 한 것으로 친다
  const dayHours = Math.max(0, (Math.min(s.clock, SUNSET) - DAY_START) / 60);
  /** 오늘 밤 물건이 해 준 일 (일지에 한 줄로) */
  const perks: string[] = [];
  const perk = (id: string, text: string) => {
    creditItem(ctx, id);
    perks.push(`${content.itemMap[id]?.emoji ?? ''} ${text}`);
  };
  for (const m of s.people) {
    let hungerDrain: number = bal(s).hungerDrain;
    let thirstDrain: number = bal(s).thirstDrain + (s.weather === 'hot' ? BALANCE.thirstDrainHot : 0);
    if (s.weather === 'rain') thirstDrain -= 3;
    if (!m.isPlayer) {
      hungerDrain += Math.round(bal(s).hungerPerHour[1] * dayHours);
      thirstDrain += Math.round(bal(s).thirstPerHour[1] * dayHours * (s.weather === 'hot' ? BALANCE.thirstHotMul : 1));
    }
    changeGauge(ctx, m, 'hunger', -hungerDrain);
    changeGauge(ctx, m, 'thirst', -thirstDrain);
    if (m.hunger <= 0) hit(m, BALANCE.starveDamage, 'hunger');
    if (m.thirst <= 0) hit(m, BALANCE.dehydrateDamage, 'thirst');

    // 상태이상
    for (const st of [...m.statuses]) {
      st.days++;
      if (st.id === 'injury') {
        hit(m, 3, 'illness');
        if (st.days >= 4 && rng.chance(0.3)) cureStatus(ctx, m, 'injury');
      } else if (st.id === 'infection') {
        hit(m, 8, 'illness');
        // 사흘째부터는 몸이 스스로 이겨 낼 수도 있다 (쉼터·위생 규칙이 있으면 조금 더)
        let heal: number = BALANCE.infectionHeal;
        if (s.facilities.includes('hut') || s.facilities.includes('shelter')) heal += 0.05;
        if (s.rules.includes('hygiene')) heal += 0.05;
        if (st.days >= 3 && rng.chance(heal)) {
          cureStatus(ctx, m, 'infection');
          if (m.isPlayer) addLine(s, '밤새 식은땀을 흘리고 나니 열이 내렸다. 몸이 감염을 이겨 냈다.', 'bonus');
        }
      } else if (st.id === 'poisoning') {
        hit(m, 6, 'illness');
        if (st.days >= 2) cureStatus(ctx, m, 'poisoning');
      } else if (st.id === 'heatstroke') {
        if (st.days >= 1) cureStatus(ctx, m, 'heatstroke');
      } else if (st.id === 'cold') {
        hit(m, 2, 'illness');
        const warmNight = cold.level === 'cozy' || cold.level === 'fine';
        if (st.days >= 3 && warmNight && rng.chance(0.5)) cureStatus(ctx, m, 'cold');
        else if (st.days >= 2 && (cold.level === 'cold' || cold.level === 'frozen') && rng.chance(0.18)) {
          cureStatus(ctx, m, 'cold');
          addStatus(ctx, m, 'infection');
          if (m.isPlayer) addLine(s, '기침이 가슴 깊은 곳으로 내려갔다. 감기가 폐렴이 됐다.', 'alert');
        }
      } else if (st.id === 'hypothermia') {
        hit(m, 4, 'cold');
        if (warmthOf(m) >= 45) cureStatus(ctx, m, 'hypothermia');
      } else if (st.id === 'depression') {
        changeGauge(ctx, m, 'mental', -4);
        if (m.mental > 50) cureStatus(ctx, m, 'depression');
      }
    }

    // 회복: 추위에 떤 밤에는 몸이 낫지 않는다
    const rested = cold.level === 'cozy' || cold.level === 'fine';
    if (rested && m.hunger > 40 && m.thirst > 40) changeGauge(ctx, m, 'health', bal(s).naturalHeal);
    if (rested && bed === 'camp' && s.facilities.includes('hut')) changeGauge(ctx, m, 'health', bal(s).hutHeal);
    else if (rested && bed === 'camp' && s.facilities.includes('shelter')) {
      changeGauge(ctx, m, 'health', bal(s).shelterHeal);
      if (m.isPlayer && hasItem(s, 'tent')) perk('tent', `텐트 쉼터 체력 +${bal(s).shelterHeal}`);
    }
    if (rested && bed === 'camp' && s.facilities.includes('bed')) changeGauge(ctx, m, 'health', 2);
    if (m.isPlayer && hasItem(s, 'sleeping_bag')) {
      changeGauge(ctx, m, 'health', BALANCE.sleepingBagHeal);
      perk('sleeping_bag', `침낭 체력 +${BALANCE.sleepingBagHeal}`);
    }
    if (s.flags.hotspring) {
      changeGauge(ctx, m, 'health', 3);
      changeGauge(ctx, m, 'mental', 3);
    }
    if (s.rules.includes('hygiene')) changeGauge(ctx, m, 'health', 1);

    // 멘탈
    let mental: number = alone ? BALANCE.lonelyMental : BALANCE.groupMental;
    if (m.isPlayer) {
      if (petPresent(s)) mental += s.pet!.kind === 'cat' ? 6 : 4;
      if (hasItem(s, 'volleyball')) {
        mental += alone ? 3 : 1;
        perk('volleyball', `배구공 멘탈 +${alone ? 3 : 1}`);
      }
      if (hasItem(s, 'diary')) {
        mental += 2;
        perk('diary', '일기장 멘탈 +2');
      }
      if (hasItem(s, 'charm')) mental += 1;
      if (s.rules.includes('leader')) mental += 2;
      if (!alone && hasItem(s, 'cards')) perk('cards', '카드 놀이 모두 멘탈 +2');
      if (hasItem(s, 'guitar')) perk('guitar', `기타 ${alone ? '' : '동료 멘탈 +3, '}내 멘탈 +1`);
    }
    if (!alone && hasItem(s, 'cards')) mental += 2;
    if (hasItem(s, 'guitar')) mental += m.isPlayer ? 1 : 3;
    if (bed === 'camp' && s.facilities.includes('hut')) mental += 2;
    if (fireLit) mental += 1;
    if (cold.level === 'cold' || cold.level === 'frozen') mental -= 2;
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
      depart(s, m, 'dead');
      changeLeadership(ctx, -5);
      s.stats.companionsLost++;
      for (const o of s.people) changeGauge(ctx, o, 'mental', -10);
    } else if (m.mental <= 0 || m.trust <= 0) {
      s.people = s.people.filter((x) => x.id !== m.id);
      s.stats.companionsLost++;
      if (m.spy && m.spy !== 'turned') {
        // 믿음을 잃은 끄나풀은 해적에게 돌아간다
        night('night.spy_gone', { name: m.name }, 'alert');
        depart(s, m, 'fled');
        s.flags.guide = 1;
        openArc(ctx, 'raid', 4);
        addLine(s, ctx.notes.join(' '), 'alert');
        ctx.notes = [];
      } else {
        night('night.companion_left', { name: m.name }, 'alert');
        depart(s, m, 'left');
      }
      changeLeadership(ctx, -4);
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
  if (s.res.food >= 3 && !s.facilities.includes('storehouse') && rng.chance(s.facilities.includes('fence') ? 0.05 : 0.12)) {
    if (catHere) night('night.rats_cat');
    else {
      changeRes(ctx, 'food', -rng.int(1, 2));
      night('night.rats', {}, 'alert');
    }
  }
  // 날것은 쌓아 두면 썩는다 (소금·훈제대·공동 창고가 있으면 괜찮다). 쌀·컵라면은 썩지 않는다
  const preserved = hasItem(s, 'salt') || s.facilities.includes('smoker') || s.facilities.includes('storehouse');
  const spoilFrom: number = s.weather === 'hot' ? BALANCE.spoilFromHot : BALANCE.spoilFrom;
  if (s.res.food > spoilFrom) {
    if (preserved) {
      const by = hasItem(s, 'salt') ? 'salt' : undefined;
      if (by) perk(by, '소금에 절여 식량이 상하지 않았다');
    } else {
      const n = Math.max(1, Math.floor((s.res.food - spoilFrom) / 4));
      changeRes(ctx, 'food', -n);
      night('night.spoil', {}, 'alert');
    }
  }
  if ((s.weather === 'rain' || s.weather === 'storm') && s.res.rice > 0 && !s.facilities.includes('shelter') && !s.facilities.includes('hut')) {
    changeRes(ctx, 'rice', -2);
    night('night.rice_wet', {}, 'alert');
  }

  // 시설 생산
  const rain = rainCatch(s);
  if (rain > 0) {
    changeRes(ctx, 'water', rain);
    addLine(s, `🪣 빗물받이에 빗물이 고였다 (물 +${rain}).`, 'bonus');
  }
  if (s.facilities.includes('garden') && s.gardenDay !== undefined && s.day - s.gardenDay >= BALANCE.gardenDays) {
    const n = rng.int(1, 4);
    changeRes(ctx, 'food', n);
    night('night.garden', { n }, 'bonus');
  }
  // 밤사이 덫과 그물에 걸린 것
  for (const [have, id, odds, max, key] of [
    [s.facilities.includes('fish_weir'), '', 0.7, 3, 'weir'],
    [hasItem(s, 'net'), 'net', 0.55, 3, 'net'],
    [hasItem(s, 'fish_trap'), 'fish_trap', 0.5, 2, 'trap'],
    [hasItem(s, 'snare'), 'snare', 0.4, 2, 'snare'],
  ] as const) {
    if (!have || s.weather === 'storm' || !rng.chance(odds * byDay(bal(s).harvestLate, s.day, 1) ** 0.5)) continue;
    const n = rng.int(1, max);
    changeRes(ctx, 'food', n);
    if (id) creditItem(ctx, id);
    if (id === 'snare' && rng.chance(0.4)) {
      (s.mats ??= {}).hide = (s.mats.hide ?? 0) + 1;
      addDelta(ctx, 'mat_hide', 1);
    }
    night(`night.${key}`, { n }, 'bonus');
  }
  // 원숭이 왕의 공물
  if (s.flags.monkeyKing) {
    changeRes(ctx, 'food', 2);
    night('night.monkey_tribute', {}, 'bonus');
  }
  if (s.facilities.includes('well')) {
    const salty = rng.chance(0.1);
    changeRes(ctx, 'water', salty ? 1 : 2);
    if (salty) night('night.well_salty');
  }
  if (s.flags.waterskin) changeRes(ctx, 'water', 1);
  beaconNight(ctx);
  if (s.weather === 'sunny' && hasItem(s, 'solar_charger')) {
    const charged: string[] = [];
    for (const it of s.items) {
      const cap = CHARGE_CAPS[it.id];
      if (cap !== undefined && it.charges !== undefined && it.charges < cap) {
        it.charges++;
        charged.push(content.itemMap[it.id].name);
      }
    }
    if (charged.length) perk('solar_charger', `햇볕에 ${charged.join('·')} 1칸 충전`);
  }
  // 빗물받이 보탬: 펼친 방수포가 모으고, 냄비·질그릇이 받는다
  if (rainCatch(s) > 0) {
    const pot = potId(s);
    if (pot) perk(pot, `${content.itemMap[pot].name}${pot === 'pot' ? '로' : '으로'} 빗물 +1`);
    if (hasItem(s, 'tarp')) perk('tarp', '방수포를 펼쳐 빗물 +1');
    if (hasItem(s, 'water_jug')) perk('water_jug', '물통에 빗물 두 배');
  }
  if (perks.length) addLine(s, `물건 덕분에: ${perks.join(' · ')}`, 'bonus');

  // 모래 위 SOS
  if (s.flags.sos && !s.pendingEnding && !s.arcs?.heli && s.day >= BALANCE.sosMinDay && rng.chance(bal(s).sosDailyChance)) {
    night('night.heli_sos', {}, 'bonus');
    openArc(ctx, 'heli', 3);
    s.chains.push({ id: 'R1', day: s.day + 1 });
    ctx.notes = [];
  }

  // 말하지 않아도 앞장서 온 일은 조금씩 잊힌다
  if (companions(s).length && leadershipOf(s) > 50) s.leadership = leadershipOf(s) - 0.4;

  // 카운터
  if (s.weather === 'storm') delete s.flags.typhoonReady;
  s.flags.signal = Math.max(0, (s.flags.signal ?? 0) - 1);
  s.flags.dryDays = s.weather === 'rain' || s.weather === 'storm' ? 0 : (s.flags.dryDays ?? 0) + 1;
  s.flags.injuryDays = p.statuses.some((st) => st.id === 'injury') ? (s.flags.injuryDays ?? 0) + 1 : 0;

  // 사망·정신 붕괴
  checkDeath(ctx);
  if (p.mental <= 0) {
    p.zeroMentalDays++;
    if (p.zeroMentalDays === 1) night(hasItem(s, 'volleyball') ? 'night.madness_warn' : 'night.madness_warn_alone', {}, 'alert');
    if (p.zeroMentalDays === 2) s.chains.push({ id: 'X15', day: s.day + 1 });
    if (p.zeroMentalDays >= BALANCE.madnessDays && !s.pendingEnding) s.pendingEnding = { id: 'madness' };
  } else p.zeroMentalDays = 0;

  // 정착 엔딩은 조건이 갖춰진 다음 날 아침 사건(X8 마을 투표, X9 한 달째 아침)에서 직접 고른다
  // 30일째의 결말은 대태풍 또는 화산이 정한다. 예고가 늦어진 판은 일지를 닫을 때 마무리한다.
  if (!s.pendingEnding && s.day >= BALANCE.maxDays && !s.arcs?.storm && !s.arcs?.volcano) s.pendingEnding = { id: 'still_here' };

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
    else if (p.health > 50 && p.mental > 50) night(CLEAR_SKY.has(s.weather) && rng.chance(0.5) ? 'night.good_sunset' : 'night.good');
    if (petPresent(s) && rng.chance(0.45)) {
      const shiver = s.pet!.kind === 'dog' && (cold.level === 'cold' || cold.level === 'frozen');
      night(`night.${s.pet!.kind}${shiver ? '_cold' : ''}`, {}, 'bonus');
    }
    if (alone && hasItem(s, 'volleyball') && rng.chance(0.3)) night('night.volleyball', {}, 'bonus');
    if (hasItem(s, 'diary')) night('diary_bonus', {}, 'bonus');
  }

  // 길들인 새는 내일 하늘을 먼저 안다
  if (s.flags.weatherBird && !s.forcedWeather && !s.arcs?.storm) {
    s.forcedWeather = rollWeather(ctx, s.weather);
    const cry = { sunny: '맑게 운다', cloudy: '낮게 운다', rain: '젖은 소리로 운다', storm: '밤새 울부짖는다', hot: '목이 쉬게 운다', fog: '울지 않는다' }[s.forcedWeather];
    addLine(s, `어깨의 새가 ${cry}. 내일은 ${WEATHER_INFO[s.forcedWeather].name}.`, 'bonus');
  }

  // 불운 보정 카운터
  if (s.dayBad && !s.dayGood) s.badStreak++;
  else if (s.dayGood) s.badStreak = 0;

  s.current = null;
  // 밤사이 쓰러졌다: 일지를 쓰기 전에 고비를 넘겨야 한다
  if (s.flags.brink && !s.pendingEnding) {
    s.flags.nightDone = 1;
    s.phase = 'evening';
    setCurrent(ctx, 'R9');
    return;
  }
  s.phase = 'journal';
}

/** 노을이 보이는 날씨 */
const CLEAR_SKY = new Set<Weather>(['sunny', 'hot']);

/** 포근한 밤의 한 줄: 무엇이 따뜻하게 했는지에 맞춘다. 불이 꺼진 밤에 불을, 덮을 것이 없는데 이불을 말하지 않는다 */
export function cozyKey(s: RunState, f: Pick<ReturnType<typeof nightForecast>, 'fire'>, fireDied: boolean): { key: string; item?: string } {
  if (f.fire) return { key: 'night.cozy_fire' };
  const item = coverOf(s);
  if (item) return { key: fireDied ? 'night.cozy_cover_dark' : 'night.cozy_cover', item };
  return { key: fireDied ? 'night.cozy_dark' : 'night.cozy' };
}

/** 추운 밤: 체온이 밤의 온기에 맞춰지고, 추우면 체력이 깎이며 감기·저체온이 온다 */
function nightChill(ctx: Ctx, f: ReturnType<typeof nightForecast>, fireDied: boolean): void {
  const s = ctx.s;
  const b = bal(s);
  // 섬에 온 첫 사흘은 몸에 남은 온기로 버틴다
  const early = s.day <= 3;
  const hurt = Math.round(NIGHT_HARM[f.level] * b.chillHarm * (early ? 0.5 : 1));
  const wetNight = isWetWeather(s.weather);
  for (const m of s.people) {
    const own = m.isPlayer ? warmthOf(m) : f.warm;
    m.warmth = clamp(own * 0.25 + f.warm * 0.75);
    if (hurt) changeGauge({ ...ctx, hurtKind: 'cold' }, m, 'health', -hurt);
    if (f.level === 'cold' || f.level === 'frozen') {
      const odds = b.coldChance[f.level === 'cold' ? 0 : 1];
      if (f.level === 'frozen' && !early && ctx.rng.chance(0.4)) addStatus(ctx, m, 'hypothermia');
      else if (!m.statuses.some((x) => x.id === 'cold' || x.id === 'infection') && ctx.rng.chance(odds)) addStatus(ctx, m, 'cold');
    } else if (f.level === 'chilly' && wetNight && !m.statuses.some((x) => x.id === 'cold') && ctx.rng.chance(b.coldChance[0] * 0.4)) addStatus(ctx, m, 'cold');
  }
  const p = player(s);
  if (f.level === 'cozy') {
    const { key, item } = cozyKey(s, f, fireDied);
    addLine(s, pickLine(ctx, key, item ? { item } : {}), 'night');
  } else if (f.level !== 'fine') addLine(s, pickLine(ctx, `night.${f.level}${wetNight ? '_wet' : ''}`), 'alert');
  if (hurt) addLine(s, `${f.bed.name}에서 보낸 밤이 ${f.word.replace(/다$/, '')}다 (온기 ${f.warm}, 체력 -${hurt}).`, 'alert');
  if (ctx.notes.length) addLine(s, ctx.notes.splice(0).join(' '), 'alert');
  // 자는 동안 옷이 마른다
  s.flags.wet = Math.max(0, (s.flags.wet ?? 0) - (f.fire ? 80 : f.bed.dry ? 40 : wetNight ? 0 : 25));
  if (p.statuses.some((x) => x.id === 'hypothermia') && warmthOf(p) >= 45) cureStatus(ctx, p, 'hypothermia');
  ctx.notes = [];
}

/** 봉화와 등대: 불을 지킨 밤마다 누군가에게 '발견'될 가능성이 쌓인다 */
function beaconNight(ctx: Ctx): void {
  const s = ctx.s;
  const tower = s.facilities.includes('signal_tower') && !!s.arcs?.beacon;
  const light = !!s.flags.lightOn;
  if ((!tower && !light) || s.flags.beaconOver) return;
  const done = new Set(s.arcs?.beacon?.done ?? []);
  // 당번표가 있으면 동료가 대신 불을 지킨다
  if (tower && (s.flags.beaconLit ?? -1) !== s.day && done.has('duty') && s.people.length > 1 && s.res.wood >= BALANCE.beaconWood) {
    changeRes(ctx, 'wood', -BALANCE.beaconWood);
    s.flags.beaconLit = s.day;
    addLine(s, '당번이 밤새 봉화를 지켰다.', 'bonus');
  }
  let gain = 0;
  if (tower && (s.flags.beaconLit ?? -1) === s.day) {
    gain += BALANCE.beaconGain + (done.has('lens') ? 5 : 0) + (done.has('oil') ? 4 : 0) + (done.has('code') ? 3 : 0);
  }
  if (light && s.res.wood >= 1) {
    changeRes(ctx, 'wood', -1);
    gain += 11;
  }
  if (!gain) return;
  const sky = { sunny: 1.25, cloudy: 1, hot: 1.1, rain: 0.6, fog: 0.3, storm: 0.25 }[s.weather];
  const got = Math.round((gain + ctx.rng.int(-2, 3)) * sky * bal(s).rescueWeight ** 0.5);
  addBeacon(ctx, got);
  addLine(s, `${light ? '🏮 등대' : '🔥 봉화'}의 빛이 밤바다를 건넜다 (발견 ${Math.round(s.flags.beaconSeen ?? 0)}/100${s.weather === 'fog' || s.weather === 'storm' ? ' · 궂은 날씨에 멀리 가지 못했다' : ''}).`, 'bonus');
}

function gainRandomQuiet(ctx: Ctx): void {
  // 반려동물이 물어 온 선물
  const r = ctx.rng.next();
  if (r < 0.5) changeRes(ctx, 'food', 2);
  else if (r < 0.8) changeRes(ctx, 'materials', 2);
  else {
    const owned = new Set(ctx.s.items.map((i) => i.id));
    const pool = content.items.filter((i) => i.tag !== 'pet' && !i.craftOnly && !owned.has(i.id) && !['ramen', 'rice', 'canned', 'chocolate', 'bottled_water', 'seeds'].includes(i.id));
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
  // 마지막 날의 귀항, 늦은 예고, 이전 버전의 일지도 다음 날로 넘어가지 않는다.
  if (s.day >= BALANCE.maxDays && !s.pendingEnding) {
    const disaster = s.arcs?.volcano ? 'volcano' : s.arcs?.storm ? 'storm' : undefined;
    if (disaster && !s.flags.stormDone) {
      const ctx = makeCtx(s);
      s.phase = 'evening';
      s.eveningQueue = [];
      setCurrent(ctx, content.arcMap[disaster].final!);
      commit(ctx);
      return s;
    }
    s.pendingEnding = { id: 'still_here' };
  }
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

// ─────────────── 물건 직접 사용 (시간 소모 없음) ───────────────

/** 태양광 충전기로 채울 수 있는 기기와 최대 칸 */
const CHARGE_CAPS: Record<string, number> = { smartphone: 4, flashlight: 8, radio: 3 };

export interface UsableItem {
  /** 사용 키 (물건 하나에 쓰임이 둘일 수 있다: duct_tape:wound) */
  key: string;
  id: string;
  label: string;
  /** 쓰면 어떻게 되는지 */
  effect: string;
  /** 지금 못 쓰는 이유 */
  reason?: string;
}

/** 가방에서 시간을 쓰지 않고 바로 쓸 수 있는 물건 */
export function usableItems(s: RunState): UsableItem[] {
  const p = player(s);
  const out: UsableItem[] = [];
  const has = (st: string) => p.statuses.some((x) => x.id === st);
  const usedToday = (key: string) => (s.usedToday ?? []).includes(key);
  const busy = s.phase === 'ended' ? '이미 끝났다' : undefined;
  const add = (u: UsableItem) => out.push({ ...u, reason: busy ?? u.reason });
  if (hasItem(s, 'first_aid')) {
    add({ key: 'first_aid', id: 'first_aid', label: '부상 치료', effect: '부상이 낫고 체력 +5', reason: has('injury') ? undefined : '부상이 없다' });
  }
  if (hasItem(s, 'antibiotics')) {
    add({ key: 'antibiotics', id: 'antibiotics', label: '감염 치료', effect: '감염이 낫는다 (가끔 복통)', reason: has('infection') ? undefined : '감염이 없다' });
  }
  if (hasItem(s, 'salt')) {
    add({ key: 'salt', id: 'salt', label: '상처 소독', effect: '부상이 낫는다 · 아프다 (멘탈 -10)', reason: has('injury') ? undefined : '부상이 없다' });
  }
  if (hasItem(s, 'duct_tape')) {
    add({ key: 'duct_tape:wound', id: 'duct_tape', label: '상처 봉합', effect: '부상이 낫는다 (멘탈 -6)', reason: has('injury') ? undefined : '부상이 없다' });
    add({
      key: 'duct_tape:fix',
      id: 'duct_tape',
      label: '거점 보수',
      effect: '체력 +5, 멘탈 +3',
      reason: s.facilities.length === 0 ? '고칠 시설이 없다' : usedToday('duct_tape:fix') ? '오늘은 이미 했다' : undefined,
    });
  }
  if (hasItem(s, 'purifier')) {
    add({ key: 'purifier', id: 'purifier', label: '웅덩이 물 정화', effect: '물 +1 (하루 한 번, 알약 1)', reason: usedToday('purifier') ? '오늘은 이미 했다' : undefined });
  }
  if (hasItem(s, 'cold_medicine')) {
    add({ key: 'cold_medicine', id: 'cold_medicine', label: '감기 치료', effect: '감기가 낫는다 (조금 졸리다)', reason: has('cold') ? undefined : '감기에 걸리지 않았다' });
  }
  if (hasItem(s, 'salve')) {
    add({ key: 'salve', id: 'salve', label: '상처에 바르기', effect: '부상 치료 60%, 덧나지 않는다', reason: has('injury') ? undefined : '부상이 없다' });
  }
  if (hasItem(s, 'hot_pack')) {
    add({ key: 'hot_pack', id: 'hot_pack', label: '몸을 데운다', effect: '체온 +30, 오늘 밤 온기 +12', reason: (s.flags.hotpackDay ?? -1) === s.day ? '오늘은 이미 뜯었다' : undefined });
  }
  if (hasItem(s, 'thermos') && (s.flags.thermos ?? 0) > 0) {
    add({ key: 'thermos', id: 'thermos', label: '뜨거운 물 마시기', effect: `수분 +16, 체온 +22 (남은 ${s.flags.thermos}잔)`, reason: undefined });
  }
  if (hasItem(s, 'whiskey')) {
    add({ key: 'whiskey:wound', id: 'whiskey', label: '상처 소독', effect: '부상이 낫는다 (아깝다, 멘탈 -5)', reason: has('injury') ? undefined : '부상이 없다' });
  }
  if (hasItem(s, 'sewing_kit')) {
    add({ key: 'sewing_kit:wound', id: 'sewing_kit', label: '상처 꿰매기', effect: '부상이 낫는다 (아프다, 멘탈 -8)', reason: has('injury') ? undefined : '부상이 없다' });
    add({ key: 'sewing_kit', id: 'sewing_kit', label: '옷 꿰매기', effect: '오늘 밤까지 체온 +12, 멘탈 +3 (하루 한 번)', reason: usedToday('sewing_kit') ? '오늘은 이미 했다' : undefined });
  }
  if (hasItem(s, 'harmonica')) {
    add({ key: 'harmonica', id: 'harmonica', label: '하모니카 불기', effect: '모두 멘탈 +4 (하루 한 번)', reason: usedToday('harmonica') ? '오늘은 이미 불었다' : undefined });
  }
  if (hasItem(s, 'smartphone')) {
    add({ key: 'smartphone', id: 'smartphone', label: '사진 보기', effect: '멘탈 +8 (하루 한 번, 배터리 1)', reason: usedToday('smartphone') ? '오늘은 이미 봤다' : undefined });
  }
  if (hasItem(s, 'solar_charger')) {
    const devices = s.items.filter((it) => CHARGE_CAPS[it.id] !== undefined && it.charges !== undefined && it.charges < CHARGE_CAPS[it.id]);
    add({
      key: 'solar_charger',
      id: 'solar_charger',
      label: '기기 충전',
      effect: '손전등·무전기·스마트폰 배터리 +1씩 (맑은 날 하루 한 번)',
      reason:
        s.weather !== 'sunny' ? '맑은 날에만' : usedToday('solar_charger') ? '오늘은 이미 했다' : devices.length === 0 ? '충전할 기기가 없다 (또는 가득 찼다)' : undefined,
    });
  }
  return out;
}

export function useItemNow(state: RunState, key: string): { state: RunState; text: string } {
  const u = usableItems(state).find((x) => x.key === key);
  if (!u || u.reason) return { state, text: u?.reason ?? '지금은 쓸 일이 없다.' };
  const s = clone(state);
  const ctx = makeCtx(s);
  const p = player(s);
  let text = '';
  switch (key) {
    case 'first_aid':
      useItemCharge(ctx, 'first_aid');
      cureStatus(ctx, p, 'injury');
      changeGauge(ctx, p, 'health', 5);
      text = '붕대를 감았다. 섬에서 받은 첫 진료다.';
      break;
    case 'antibiotics':
      useItemCharge(ctx, 'antibiotics');
      cureStatus(ctx, p, 'infection');
      if (ctx.rng.chance(0.2)) {
        changeGauge({ ...ctx, hurtKind: 'illness' }, p, 'health', -3);
        text = '항생제를 삼켰다. 열은 내렸고, 배가 아프다. 부작용이다.';
      } else text = '항생제를 삼켰다. 열이 내렸다.';
      break;
    case 'salt':
      creditItem(ctx, 'salt');
      cureStatus(ctx, p, 'injury');
      changeGauge(ctx, p, 'mental', -10);
      text = '상처에 소금을 문질렀다. 섬 전체에 내 비명이 울렸다. 그래도 붓기는 가라앉았다.';
      markFound(ctx, 'salt');
      break;
    case 'duct_tape:wound':
      useItemCharge(ctx, 'duct_tape');
      cureStatus(ctx, p, 'injury');
      changeGauge(ctx, p, 'mental', -6);
      text = '청테이프로 상처를 꽉 붙였다. 청테이프는 모든 것을 고친다. 사람도.';
      markFound(ctx, 'duct_tape');
      break;
    case 'duct_tape:fix':
      useItemCharge(ctx, 'duct_tape');
      changeGauge(ctx, p, 'health', 5);
      changeGauge(ctx, p, 'mental', 3);
      if (ctx.rng.chance(0.15)) {
        const it = s.items.find((x) => x.id === 'duct_tape');
        if (it && it.charges !== undefined) it.charges++;
        text = '청테이프가 기적처럼 잘 붙었다. 한 번 더 쓸 수 있겠다.';
      } else text = '거점 곳곳을 청테이프로 보강했다. 마음이 놓인다.';
      break;
    case 'purifier':
      useItemCharge(ctx, 'purifier');
      changeRes(ctx, 'water', 1);
      text = '바위 웅덩이 물에 알약을 넣었다. 알약 맛이 났다. 안전한 맛이다.';
      break;
    case 'cold_medicine':
      useItemCharge(ctx, 'cold_medicine');
      cureStatus(ctx, p, 'cold');
      text = '알약 두 개를 삼키고 눈을 감았다. 코가 뚫리자 섬 냄새가 났다.';
      break;
    case 'salve':
      useItemCharge(ctx, 'salve');
      s.flags.injuryDays = 0;
      if (ctx.rng.chance(0.6)) {
        cureStatus(ctx, p, 'injury');
        text = '송진과 약초를 개어 만든 연고를 발랐다. 상처가 꾸덕하게 아물었다.';
      } else text = '연고를 발랐다. 아직 욱신거리지만 덧나지는 않을 것이다.';
      break;
    case 'hot_pack':
      useItemCharge(ctx, 'hot_pack');
      changeGauge(ctx, p, 'warmth', 30);
      s.flags.hotpackDay = s.day;
      if (warmthOf(p) >= 45) cureStatus(ctx, p, 'hypothermia');
      text = '핫팩을 흔들어 품에 넣었다. 작은 해 하나가 배 위에서 빛났다.';
      break;
    case 'thermos':
      s.flags.thermos = Math.max(0, (s.flags.thermos ?? 0) - 1);
      creditItem(ctx, 'thermos');
      changeGauge(ctx, p, 'thirst', 16);
      changeGauge(ctx, p, 'warmth', 22);
      if (warmthOf(p) >= 45) cureStatus(ctx, p, 'hypothermia');
      markFound(ctx, 'thermos');
      text = '보온병 뚜껑에 김이 올랐다. 손부터 녹이고, 천천히 마셨다.';
      break;
    case 'whiskey:wound':
      useItemCharge(ctx, 'whiskey');
      cureStatus(ctx, p, 'injury');
      changeGauge(ctx, p, 'mental', -5);
      markFound(ctx, 'whiskey');
      text = '십이 년산을 상처에 부었다. 상처보다 마음이 아팠다.';
      break;
    case 'sewing_kit:wound':
      creditItem(ctx, 'sewing_kit');
      cureStatus(ctx, p, 'injury');
      changeGauge(ctx, p, 'mental', -8);
      markFound(ctx, 'sewing_kit');
      text = '실을 바늘에 꿰고 이를 악물었다. 세 땀. 살을 꿰매는 건 옷보다 빨리 끝났다. 빨리 끝나야 했다.';
      break;
    case 'sewing_kit':
      creditItem(ctx, 'sewing_kit');
      changeGauge(ctx, p, 'warmth', 12);
      changeGauge(ctx, p, 'mental', 3);
      text = '터진 솔기를 꿰매고 단추를 다시 달았다. 바람이 덜 들어온다.';
      break;
    case 'harmonica':
      creditItem(ctx, 'harmonica');
      for (const m of s.people) changeGauge(ctx, m, 'mental', 4);
      text = '아는 노래가 세 곡뿐이라 세 곡을 돌려 불었다. 파도가 후렴을 맡았다.';
      break;
    case 'smartphone':
      useItemCharge(ctx, 'smartphone');
      changeGauge(ctx, p, 'mental', 8);
      text = '사진첩을 넘겼다. 대부분 음식 사진이었다. 그래도 기분은 나아졌다.';
      break;
    case 'solar_charger': {
      creditItem(ctx, 'solar_charger');
      const names: string[] = [];
      for (const it of s.items) {
        const cap = CHARGE_CAPS[it.id];
        if (cap !== undefined && it.charges !== undefined && it.charges < cap) {
          it.charges++;
          names.push(content.itemMap[it.id].name);
        }
      }
      text = `충전기를 햇볕에 펼쳤다. ${names.join('·')} 배터리가 한 칸씩 찼다.`;
      break;
    }
    default:
      return { state, text: '지금은 쓸 일이 없다.' };
  }
  s.usedToday = [...(s.usedToday ?? []), key];
  addLine(s, text + (ctx.notes.length ? ' ' + ctx.notes.join(' ') : ''), 'action');
  commit(ctx);
  return { state: s, text: [text, ...ctx.notes].join(' ') };
}

// ─────────────── 보조 ───────────────

export function statusList(p: Person): { id: string; name: string; emoji: string; desc: string }[] {
  return p.statuses.map((st) => ({ id: st.id, ...STATUS_INFO[st.id] }));
}

export { baseStage };

/**
 * 결과 화면: 이번 판의 행운·불운 순간 3개.
 * 칭호와 어긋나지 않게 고른다: 행운과 불운이 다 있으면 둘 다 보이고, 더 많이 겪은 쪽이 두 칸을 얻는다.
 * '불운의 아이콘'(대실패 3번)이면 대실패 한 줄, '럭키 서바이버'(대성공 3번)면 대성공 한 줄은 꼭 들어간다.
 */
export function luckHighlights(s: RunState): { day: number; text: string; good: boolean }[] {
  const isRoll = (m: { text: string }) => m.text.includes('대성공') || m.text.includes('대실패');
  const seen = new Set<string>();
  const all = [...s.moments.filter((m) => !isRoll(m)), ...s.moments.filter(isRoll)].filter((m) =>
    seen.has(m.text) ? false : (seen.add(m.text), true),
  );
  const good = all.filter((m) => m.good);
  const bad = all.filter((m) => !m.good);
  const pick: typeof all = [];
  const take = (m: (typeof all)[number] | undefined) => {
    if (m && pick.length < 3 && !pick.includes(m)) pick.push(m);
  };
  if (s.stats.fumbles >= 3) take(bad.find((m) => m.text.includes('대실패')));
  if (s.stats.crits >= 3) take(good.find((m) => m.text.includes('대성공')));
  const badFirst = s.stats.fumbles > s.stats.crits;
  const [more, less] = badFirst ? [bad, good] : [good, bad];
  take(more[0]);
  take(less[0]);
  for (const m of [...more, ...less]) take(m);
  return pick.sort((a, b) => a.day - b.day);
}

/**
 * 밸런스를 재는 봇. 사람처럼 하루를 꾸리고, 실력만 다르다.
 * - expert: 선택지의 결과를 여러 번 미리 겪어 보고 고른다. 물·땔감·잠자리를 먼저 챙긴다
 * - normal: 필요한 것부터 챙기지만 선택지는 대개 말로 된 확률만 보고 고른다
 * - novice: 눈에 띄는 일을 한다. 국면 준비·잠자리를 자주 잊는다
 * `npm run balance` 로 난이도 × 봇의 생존율·성공률·엔딩 분포를 출력한다.
 */
import { content } from '../src/content';
import type { Difficulty } from '../src/content/types';
import { Rng } from '../src/core/rng';
import { completed, expeditions } from '../src/survival/islandStories';
import { type ActionOption, findOption, listActions, performAction } from '../src/survival/actions';
import { activeArcs } from '../src/survival/arcs';
import {
  applyAllocation,
  chooseOption,
  continueEvent,
  createRun,
  defaultAllocation,
  endActions,
  eventView,
  nextDay,
  setCompanionJob,
  useItemNow,
  usableItems,
} from '../src/survival/engine';
import { BALANCE, type RunState, player } from '../src/survival/state';
import { type PlaceId, findRoute, isKnown, neighbors } from '../src/survival/world';

export type Skill = 'expert' | 'normal' | 'novice';

/** 사람이 60초 동안 챙길 법한 가방: 실력이 좋을수록 쓸모 있는 것부터 */
const GOOD = [
  'pot', 'lighter', 'knife', 'axe', 'bottled_water', 'tent', 'ramen', 'first_aid', 'rope', 'fishing_rod',
  'canned', 'water_jug', 'sleeping_bag', 'tarp', 'matches', 'purifier', 'rice', 'burner', 'blanket', 'raincoat',
];

export function botBag(skill: Skill, rng: Rng): string[] {
  const all = content.items.filter((i) => i.tag !== 'pet' && !(i as { craftOnly?: boolean }).craftOnly).map((i) => i.id);
  if (skill === 'novice') return rng.shuffle([...all]).slice(0, 5);
  const bag = rng.shuffle(GOOD.filter((id) => all.includes(id))).slice(0, skill === 'expert' ? 5 : 4);
  if (skill === 'normal') bag.push(rng.pick(all.filter((id) => !bag.includes(id))));
  // 가끔은 쓸모보다 재미로 스마트폰과 충전기를 챙긴다
  if (rng.chance(0.1)) bag.splice(-2, 2, 'smartphone', 'solar_charger');
  return bag;
}

function worth(s: RunState): number {
  if (s.pendingEnding) {
    const g = content.endingMap[s.pendingEnding.id]?.grade;
    return g === 'dead' ? -900 : g === 'maybe' ? 150 : 700;
  }
  if (s.flags.brink) return -500;
  const p = player(s);
  let v = Math.min(p.health, 100) * 1.4 + p.mental * 0.5 + Math.min(p.hunger, 80) * 0.3 + Math.min(p.thirst, 80) * 0.45;
  const warm = (p as { warmth?: number }).warmth;
  if (warm !== undefined) v += Math.min(warm, 70) * 0.3;
  v -= p.statuses.length * 16;
  v += Math.min(s.res.water, 14) * 4 + Math.min(s.res.food + s.res.ramen, 14) * 3 + Math.min(s.res.wood, 8) * 1.5 + Math.min(s.res.materials, 14);
  v += s.items.length * 5 + s.facilities.length * 14 + (s.people.length - 1) * 8 + (s.flags.rescueLead ?? 0) * 22;
  // 끝마친 국면의 결실: 켜진 등대는 진행 중인 수리보다 값지다
  if (s.flags.lightOn) v += 120;
  for (const [id, a] of Object.entries(s.arcs ?? {})) {
    v += (a?.done.length ?? 0) * 8;
    v += ['raid', 'storm', 'volcano'].includes(id) ? -30 : 45;
  }
  if (s.voyage) v += s.voyage.hull * 0.8 + s.voyage.dist * 2.2;
  for (const c of [...s.chains.map((x) => x.id), ...s.eveningQueue, ...s.morningQueue]) {
    const t = content.eventMap[c]?.tone;
    v += t === 'good' ? 10 : t === 'bad' ? -14 : 0;
  }
  return v;
}

/** 선택지를 여러 번 겪어 본 평균 */
function tryChoice(s: RunState, index: number, n: number): number {
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const c = structuredClone(s);
    c.rng = (s.rng + 7919 * (i + 1) + index * 131) >>> 0;
    sum += worth(chooseOption(c, index));
  }
  return sum / n;
}

/** 정착형 봇이 남는 쪽을 고르는 사건 (원숭이 왕관, 혼자 정착, 조사선의 책상, 방송 출연) */
const STAY: Record<string, RegExp> = {
  E1K: /왕관을 쓴다/, E1Q: /왕좌를 지킨다/, X9: /내 집/, X13: /고개를 젓고/, Z17: /살아 보자/,
  W8: /기록자/, I1S: /카메라 앞에 선다/,
};

function pickChoice(s: RunState, skill: Skill, rng: Rng, settler = false): number {
  const v = eventView(s)!;
  const open = v.choices.filter((c) => !c.disabled);
  if (!open.length) return v.choices[0].index;
  if (open.length === 1) return open[0].index;
  if (settler) {
    // 조사선이 온 날에만 배를 보내고 남는다
    const stay = v.id === 'D8' && s.flags.shipKind === 4 ? /^남는다/ : STAY[v.id];
    const c = stay && open.find((o) => stay.test(o.label));
    if (c) return c.index;
  }
  if (skill === 'novice') return rng.pick(open).index;
  if (skill === 'normal' && !rng.chance(0.4)) {
    return rng.weighted(open, (c) => (c.odds ? Math.max(8, c.odds.chance) : 55) * (c.usesItem ? 1.3 : 1))!.index;
  }
  const n = skill === 'expert' ? 6 : 2;
  return open.map((c) => ({ c, w: tryChoice(s, c.index, n) })).sort((a, b) => b.w - a.w)[0].c.index;
}

type Want = [kind: string, arg: string | undefined, place: PlaceId];
const at = (list: [string, string | undefined, string][]): Want[] => list as Want[];
const WATER = at([['task', 'spring', 'jungle'], ['task', 'fallwater', 'falls'], ['distill', undefined, 'camp'], ['task', 'coconut', 'palm'], ['task', 'drip', 'cave']]);
const FOOD = at([['fish', undefined, 'beach'], ['task', 'shellfish', 'beach'], ['task', 'mudcrab', 'mangrove'], ['task', 'fruit', 'jungle'], ['task', 'shoots', 'bamboo'], ['task', 'coconut', 'palm']]);
const WOOD = at([['task', 'fronds', 'palm'], ['task', 'chop', 'jungle'], ['task', 'deadwood', 'peak'], ['task', 'culm', 'bamboo']]);
const MATS = at([['task', 'driftwood', 'beach'], ['task', 'vines', 'jungle'], ['task', 'salvage', 'wreck'], ['task', 'delve', 'cave'], ['task', 'culm', 'bamboo']]);
/** 짓는 순서 */
const BUILDS = [
  'shelter', 'campfire', 'lean_to', 'rain_catcher', 'hut', 'smoker', 'stove', 'bed', 'well', 'garden', 'fish_weir', 'fence',
  'signal_tower', 'raft', 'storehouse', 'town_hall',
];

type Act = { kind: string; arg?: string };

function plan(s: RunState, skill: Skill, rng: Rng): Act | null {
  const groups = listActions(s);
  const options = groups.flatMap((g) => g.options).filter((o) => !o.disabled);
  if (!options.length) return null;
  const p = player(s);
  const find = (kind: string, arg?: string) => options.find((o) => (o.kind as string) === kind && (arg === undefined || o.arg === arg));
  const careful = skill !== 'novice';
  const home = s.loc === 'camp' ? 0 : (findRoute(s, s.loc, 'camp')?.minutes ?? 0);
  const left = s.dayEnd - s.clock;
  const backFrom = (place: PlaceId) => (place === 'camp' ? 0 : (findRoute(s, place, 'camp')?.minutes ?? 0));
  const fits = (o: ActionOption) => !careful || o.minutes + home <= left + 20;
  const warm = (p as { warmth?: number }).warmth ?? 70;

  // 잠자리: 다른 곳이 더 따뜻하면 거기서 잔다
  const bed = options.filter((o) => (o.kind as string) === 'sleep');
  const better = bed.find((o) => (o as { better?: boolean }).better);
  if (better && careful && left <= 150 && (skill === 'expert' || rng.chance(0.6))) return better;
  if (careful && s.loc !== 'camp' && left <= home + 30) return find('travel', 'camp') ?? null;

  const want = (list: Want[]): Act | undefined => {
    const score = (w: Want) => (s.flags[`hv_${w[2]}`] ?? 0) + (w[2] === s.loc ? -1.2 : 0);
    for (const [k, a, place] of [...list].sort((x, y) => score(x) - score(y))) {
      if (place === s.loc) {
        const o = find(k, a);
        if (o && fits(o)) return o;
        continue;
      }
      if (place !== 'camp' && !s.zones[place as never]) continue;
      if (!isKnown(s, place)) continue;
      const t = find('travel', place);
      if (!t) continue;
      const there = findOption({ ...s, loc: place, clock: s.clock + t.minutes }, k as never, a);
      if (!there || there.disabled) continue;
      if (careful && t.minutes + there.minutes + backFrom(place) > left) continue;
      return t;
    }
    return find('explore');
  };

  /** 아직 모르는 곳을 찾아 나선다: 맞닿은 아는 곳까지 걸어가 길을 낸다 */
  const seek = (zones: string[]): Act | undefined => {
    for (const z of zones) {
      if (!s.zones[z as never] || isKnown(s, z as PlaceId)) continue;
      const here = find('explore', z);
      if (here && fits(here)) return here;
      for (const { to, trail } of neighbors(z as PlaceId)) {
        if (to === s.loc || !isKnown(s, to)) continue;
        const t = find('travel', to);
        if (t && t.minutes + trail.min * 2.2 + backFrom(to) + trail.min <= left) return t;
      }
    }
    return undefined;
  };
  const n = s.people.length;
  const tired = careful && (s.flags.workMin ?? 0) > 8 * 60 + (skill === 'expert' ? 30 : 60);
  const drink = find('consume', 'water');
  if (drink && p.thirst < 45) return drink;
  const dishes = options.filter((o) => (o.kind as string) === 'cook');
  if (dishes.length && careful && (p.hunger < 58 || warm < 45) && s.res.water >= n * 2 + 1 && rng.chance(0.75)) {
    return [...dishes].sort((a, b) => ((b as { score?: number }).score ?? 0) - ((a as { score?: number }).score ?? 0))[0];
  }
  const eat = find('consume', 'food');
  if (eat && p.hunger < 35) return eat;
  if (careful && s.loc === 'camp' && warm < 35) {
    const o = find('rest', 'fire');
    if (o) return o;
  }
  if (s.loc === 'camp' && careful) {
    const tend = find('rest', 'tend');
    if (tend && s.res.water > 1) return tend;
  }
  if (p.health < 35) {
    const o = find('rest', 'long') ?? find('travel', 'camp');
    if (o) return o;
  }
  if (tired) {
    if (s.loc !== 'camp') return find('travel', 'camp') ?? null;
    const rest = find('rest', 'long') ?? find('rest', 'nap');
    if (rest && p.health < 92) return rest;
    return find('night', 'talk') ?? null;
  }
  const voyage = find('voyage');
  if (voyage?.odds && voyage.odds.chance >= (skill === 'expert' ? 62 : skill === 'normal' ? 45 : 5) && rng.chance(0.8)) return voyage;
  // 아침에는 국면 준비부터: 먼 곳(등대 곶 등)의 긴 작업은 하루를 통째로 써야 끝난다
  if (careful && s.clock < 10 * 60 && p.health >= 50 && rng.chance(0.6)) {
    const here = options.find((o) => o.kind === 'prep' && fits(o));
    if (here) return here;
    for (const { def, run } of activeArcs(s)) {
      const next = def.prep.find((x) => !run.done.includes(x.id) && x.place !== s.loc && isKnown(s, x.place) &&
        Object.entries(x.cost ?? {}).every(([k, v]) => (s.res as Record<string, number>)[k] >= (v ?? 0)));
      const go = next && find('travel', next.place);
      if (go && go.minutes + next!.minutes + backFrom(next!.place) <= left + 20) return go;
    }
  }
  if (s.loc === 'camp') {
    for (const id of BUILDS) {
      const o = find('build', id);
      if (!o || !fits(o)) continue;
      if (id === 'lean_to' && (s.facilities.includes('shelter') || s.facilities.includes('hut'))) continue;
      if (skill === 'novice' && rng.chance(0.5)) continue;
      // 자재가 귀하다: 오두막이 먼저, 그다음은 신호탑이나 뗏목
      if (careful && s.day >= 5 && !s.facilities.includes('hut') && !['shelter', 'campfire', 'lean_to', 'rain_catcher', 'hut'].includes(id)) continue;
      if (careful && s.day >= 15 && ['fence', 'smoker', 'fish_weir', 'storehouse', 'town_hall'].includes(id)) continue;
      return o;
    }
  }
  if (s.res.water < (careful ? n * 3 : 2)) {
    // 물 나올 곳이 말라 가면 새 물을 찾아 나선다
    if (careful && s.day >= 3 && (s.flags.hv_palm ?? 0) >= 1.5 && (skill === 'expert' || rng.chance(0.5))) {
      const o = seek(['jungle', 'falls', 'cave']);
      if (o) return o;
    }
    const o = want(WATER);
    if (o) return o;
  }
  if (s.res.food + s.res.ramen + s.res.rice < (careful ? n * 3 : 2)) {
    const o = want(FOOD);
    if (o) return o;
  }
  if (careful || rng.chance(0.4)) {
    const prep = options.filter((o) => o.kind === 'prep' && fits(o));
    if (prep.length) return prep[0];
    for (const { def, run } of activeArcs(s)) {
      const next = def.prep.find(
        (x) =>
          !run.done.includes(x.id) &&
          x.place !== s.loc &&
          isKnown(s, x.place) &&
          Object.entries(x.cost ?? {}).every(([k, v]) => (s.res as Record<string, number>)[k] >= (v ?? 0)),
      );
      const go = next && find('travel', next.place);
      if (go && careful && go.minutes * 2 + next!.minutes <= left) return go;
    }
  }
  if (s.res.wood < (careful ? 5 : 1)) {
    const o = want(WOOD);
    if (o) return o;
  }
  const unknown = find('explore');
  if (unknown && (unknown.odds?.chance ?? 0) >= 45 && fits(unknown) && rng.chance(skill === 'expert' ? 0.7 : 0.45)) return unknown;
  if (s.res.materials < (careful ? 14 : 8)) {
    const o = want(MATS);
    if (o) return o;
  }
  // 저녁: 봉화를 지킨다
  if (careful && s.arcs?.beacon && s.loc === 'camp' && s.res.wood >= 3) {
    const b = find('night', 'beacon');
    if (b) return b;
    if (s.clock < 17 * 60 + 30 && s.clock > 13 * 60 && (s.flags.beaconLit ?? -1) !== s.day) {
      const o = find('rest', 'nap');
      if (o) return o;
    }
  }
  const signal = options.filter((o) => o.kind === 'signal' && o.arg !== 'shout');
  if (signal.length && rng.chance(0.5)) return rng.pick(signal);
  const survey = find('survey');
  if (survey && fits(survey) && rng.chance(0.4)) return survey;
  const people = options.filter((o) => o.kind === 'people' && /^(talk|watch)/.test(o.arg ?? ''));
  if (people.length && rng.chance(0.5)) return rng.pick(people);
  const rest = find('rest', 'long') ?? find('rest', 'shade');
  if (rest && p.health < 80) return rest;
  if (careful && s.loc !== 'camp' && rng.chance(0.4)) return find('travel', 'camp') ?? null;
  const idle = options.filter((o) => !['voyage', 'craft', 'travel', 'sleep', 'people'].includes(o.kind as string) && fits(o));
  return idle.length ? rng.pick(idle) : null;
}

export function playBot(seed: string, skill: Skill, difficulty: Difficulty, bag?: string[], decisionSeed?: string,
  recentEndings?: string[], preferredChoices?: Record<string, number>): RunState {
  let rng = new Rng(`${seed}:${skill}:bot`);
  // 넷 중 하나는 정착형: 섬에 남는 선택을 마다하지 않는다 (판의 흐름과 무관한 별도 난수)
  const settler = new Rng(`${seed}:${skill}:settler`).chance(0.25);
  const drifted = skill === 'novice' && rng.chance(0.25);
  let s = createRun({
    seed,
    recentEndings,
    job: rng.pick(['office', 'chef', 'reservist'] as const),
    difficulty,
    bag: bag ?? botBag(skill, rng),
    lostItems: [],
    drifted,
    prepTimeLeft: drifted ? 0 : skill === 'expert' ? 12 : 6,
  });
  // 같은 섬과 출발 조건에서 봇의 의사결정만 달리해 재도전을 비교한다.
  if (decisionSeed !== undefined) rng = new Rng(decisionSeed);
  for (let step = 0; step < 8000; step++) {
    switch (s.phase) {
      case 'allocate':
        if (skill !== 'novice') {
          s.people.slice(1).forEach((m, i) => {
            s = setCompanionJob(s, m.id, s.res.water < s.people.length * 2 ? 'water' : i % 2 ? 'food' : s.res.wood < 4 ? 'wood' : 'water');
          });
        }
        for (const u of usableItems(s)) {
          if (!u.reason && /부상|감염|감기|몸을 데/.test(u.label + u.effect)) s = useItemNow(s, u.key).state;
        }
        s = applyAllocation(s, defaultAllocation(s));
        break;
      case 'actions': {
        const a = s.clock >= s.dayEnd + 120 || s.pendingEnding ? null : plan(s, skill, rng);
        const next = a ? performAction(s, a.kind as never, a.arg).state : s;
        s = next === s ? endActions(s) : next;
        break;
      }
      case 'journal':
        s = nextDay(s);
        break;
      case 'ended':
        return s;
      default:
        if (!s.current) throw new Error(`no event in ${s.phase} (${seed})`);
        if (s.current.resolved) s = continueEvent(s);
        else {
          const preferred = preferredChoices?.[s.current.id];
          const available = preferred !== undefined && eventView(s)?.choices.some(c => c.index === preferred && !c.disabled);
          s = chooseOption(s, available ? preferred : pickChoice(s, skill, rng, settler));
        }
    }
  }
  throw new Error(`bot run ${seed} did not end (day ${s.day}, ${s.phase})`);
}

export interface BotReport {
  reachedFinalDay: number;
  withStory: number;
  withFlag: number;
  n: number;
  alive: number;
  win: number;
  early: number;
  days: number;
  endings: Record<string, number>;
}

export function measure(skill: Skill, difficulty: Difficulty, n: number, from = 0, freshIslands = false): BotReport {
  const r: BotReport = { n, alive: 0, win: 0, early: 0, days: 0, endings: {}, reachedFinalDay: 0, withStory: 0, withFlag: 0 };
  const recent: string[] = [];
  for (let i = from; i < from + n; i++) {
    const s = playBot(`BAL${i}`, skill, difficulty, undefined, undefined, freshIslands ? recent : undefined);
    recent.unshift(s.ending!.id);
    recent.length = Math.min(recent.length, 3);
    if (s.ending!.day > BALANCE.maxDays) throw Error('생존 기한 초과 BAL' + i);
    if (s.ending!.day === BALANCE.maxDays) r.reachedFinalDay++;
    if (s.flags.lastBond) r.withStory++;
    if (expeditions.some(e => completed(s, e))) r.withFlag++;
    const e = content.endingMap[s.ending!.id];
    if (e.grade !== 'dead') r.alive++;
    else if (s.ending!.day <= 10) r.early++;
    if (e.grade === 'survived') r.win++;
    r.days += s.ending!.day / n;
    r.endings[e.id] = (r.endings[e.id] ?? 0) + 1;
  }
  return r;
}

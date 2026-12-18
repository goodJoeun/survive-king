/**
 * 엔진 스모크 테스트 + 간단한 밸런스 리포트.
 * 무작위(조금 똑똑한) 정책으로 수백 판을 끝까지 돌려 크래시 없이 엔딩에 도달하는지 본다.
 * `npm run sim` 으로 엔딩 분포와 평균 생존 일수를 출력한다.
 */
import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import { Rng } from '../src/core/rng';
import { findOption, listActions, performAction } from '../src/survival/actions';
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
} from '../src/survival/engine';
import type { RunState } from '../src/survival/state';
import { BALANCE, player } from '../src/survival/state';
import { activeArcs } from '../src/survival/arcs';
import { type PlaceId, isKnown } from '../src/survival/world';

const NON_PET = content.items.filter((i) => i.tag !== 'pet' && !i.craftOnly).map((i) => i.id);

function randomBag(rng: Rng): string[] {
  const pool = [...NON_PET];
  rng.shuffle(pool);
  const n = rng.int(2, 5);
  const bag = pool.slice(0, n);
  if (rng.chance(0.3)) bag[bag.length - 1] = rng.chance(0.5) ? 'dog' : 'cat';
  return bag;
}

type Want = [kind: string, arg: string | undefined, place: PlaceId];
const WATER: Want[] = [
  ['task', 'coconut', 'palm'],
  ['distill', undefined, 'camp'],
  ['task', 'spring', 'jungle'],
  ['task', 'drip', 'cave'],
];
const FOOD: Want[] = [
  ['fish', undefined, 'beach'],
  ['task', 'shellfish', 'beach'],
  ['task', 'coconut', 'palm'],
  ['task', 'fruit', 'jungle'],
];

/** 조금 똑똑한 정책: 필요한 게 있으면 그걸 할 수 있는 곳으로 걸어간다 */
function smartAction(s: RunState, rng: Rng): { kind: string; arg?: string } | null {
  const groups = listActions(s);
  const options = groups.flatMap((g) => g.options).filter((o) => !o.disabled);
  if (options.length === 0) return null;
  const p = player(s);
  const find = (kind: string, arg?: string) => options.find((o) => o.kind === kind && (arg === undefined || o.arg === arg));
  const want = (list: Want[]) => {
    for (const [k, a] of list) {
      const o = find(k, a);
      if (o) return o;
    }
    // 그 일을 실제로 할 수 있는 곳으로만 걸어간다
    for (const [k, a, place] of list) {
      if (place === s.loc || !isKnown(s, place)) continue;
      const there = findOption({ ...s, loc: place }, k as never, a);
      if (!there || there.disabled) continue;
      const t = find('travel', place);
      if (t) return t;
    }
    // 갈 곳이 없으면 새 길을 낸다
    return find('explore');
  };
  if (p.health < 30 && rng.chance(0.7)) {
    const o = find('rest', 'long') ?? find('travel', 'camp');
    if (o) return o;
  }
  if (s.res.water < 2) {
    const o = want(WATER);
    if (o) return o;
  }
  if (s.res.food + s.res.ramen < 2) {
    const o = want(FOOD);
    if (o) return o;
  }
  // 열린 국면이 있으면 준비를 챙긴다
  const prep = options.filter((o) => o.kind === 'prep');
  if (prep.length && rng.chance(0.7)) return rng.pick(prep);
  for (const { def, run } of activeArcs(s)) {
    const next = def.prep.find((p2) => !run.done.includes(p2.id) && p2.place !== s.loc && isKnown(s, p2.place));
    const go = next && find('travel', next.place);
    if (go && rng.chance(0.25)) return go;
  }
  const builds = options.filter((o) => o.kind === 'build');
  if (builds.length && rng.chance(0.45)) return rng.pick(builds);
  if (s.loc !== 'camp' && rng.chance(0.15)) {
    const home = find('travel', 'camp');
    if (home) return home;
  }
  const voyage = find('voyage');
  if (voyage && s.res.water >= s.people.length * 3 && (s.arcs?.voyage?.done.length ?? 0) >= 2 && rng.chance(0.5)) return voyage;
  // 사람은 목적 없이 섬을 헤매지 않는다: 대부분은 지금 있는 곳에서 일을 한다
  // 작업대는 재료 조합을 골라야 하는 화면이라 무작위 정책에서는 뺀다. 사람 일은 가끔만
  const people = options.filter((o) => o.kind === 'people');
  if (people.length && rng.chance(0.15)) return rng.pick(people);
  const work = options.filter((o) => !['voyage', 'travel', 'craft', 'people', 'prep'].includes(o.kind));
  if (work.length && rng.chance(0.8)) return rng.pick(work);
  const nonVoyage = options.filter((o) => o.kind !== 'voyage');
  return rng.pick(nonVoyage.length ? nonVoyage : options);
}

export function playRun(seed: string): RunState {
  const rng = new Rng(seed + ':policy');
  const drifted = rng.chance(0.2);
  const bag = randomBag(rng);
  const lost = drifted ? bag.filter((b) => b !== 'dog' && b !== 'cat').slice(0, 2) : [];
  let s = createRun({
    seed,
    job: rng.pick(['office', 'chef', 'reservist'] as const),
    difficulty: 'normal',
    bag: bag.filter((b) => !lost.includes(b)),
    lostItems: lost,
    drifted,
    prepTimeLeft: drifted ? 0 : rng.int(0, 20),
  });
  for (let step = 0; step < 5000; step++) {
    switch (s.phase) {
      case 'allocate':
        // 동료 절반에게는 오늘 일을 맡긴다
        for (const m of s.people.slice(1)) {
          if (rng.chance(0.5)) s = setCompanionJob(s, m.id, rng.pick(['help', 'water', 'food', 'wood', 'rest'] as const));
        }
        s = applyAllocation(s, defaultAllocation(s));
        break;
      case 'morning':
      case 'field':
      case 'voyage':
      case 'evening': {
        if (!s.current) throw new Error(`no current event in ${s.phase}`);
        if (s.current.resolved) s = continueEvent(s);
        else {
          const v = eventView(s)!;
          const enabled = v.choices.filter((c) => !c.disabled);
          const pick = enabled.length ? rng.pick(enabled) : v.choices[0];
          s = chooseOption(s, pick.index);
        }
        break;
      }
      case 'actions': {
        if (s.clock >= s.dayEnd || s.pendingEnding) {
          s = endActions(s);
          break;
        }
        const a = smartAction(s, rng);
        if (!a) {
          s = endActions(s);
          break;
        }
        s = performAction(s, a.kind as never, a.arg).state;
        break;
      }
      case 'journal':
        s = nextDay(s);
        break;
      case 'ended':
        return s;
    }
  }
  throw new Error(`run ${seed} did not end (day ${s.day}, phase ${s.phase})`);
}

describe('생존 엔진 시뮬레이션', () => {
  it('300판이 모두 크래시 없이 엔딩에 도달한다', () => {
    const endings: Record<string, number> = {};
    const days: number[] = [];
    const seenEvents = new Set<string>();
    const arcs: Record<string, number> = {};
    const trail: Record<string, number> = {};
    let spies = 0;
    let plain = 0;
    let lead = 0;
    for (let i = 0; i < 300; i++) {
      const s = playRun(`SIM${i}`);
      expect(s.ending, `SIM${i}`).toBeDefined();
      expect(content.endingMap[s.ending!.id], `엔딩 id ${s.ending!.id}`).toBeDefined();
      endings[s.ending!.id] = (endings[s.ending!.id] ?? 0) + 1;
      days.push(s.ending!.day);
      for (const id of Object.keys(s.seen)) {
        seenEvents.add(id);
        trail[id] = (trail[id] ?? 0) + 1;
      }
      for (const a of [...(s.arcLog ?? []).map((x) => x.id), ...Object.keys(s.arcs ?? {})]) arcs[a] = (arcs[a] ?? 0) + 1;
      if (s.ending!.id === 'still_here' && s.seen.T6 === undefined) plain++;
      if (s.flags.spyIn) spies++;
      lead += s.leadership ?? 30;
    }
    const avg = days.reduce((a, b) => a + b, 0) / days.length;
    const sorted = [...days].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const neverSeen = content.events.filter((e) => !seenEvents.has(e.id)).map((e) => e.id);
    console.log('\n[시뮬레이션] 엔딩 분포:', Object.entries(endings).sort((a, b) => b[1] - a[1]));
    console.log(`[시뮬레이션] 생존 일수 평균 ${avg.toFixed(1)}, 중앙값 ${median}, 최소 ${sorted[0]}, 최대 ${sorted[sorted.length - 1]}`);
    const watch = ['S1', 'S2', 'S3', 'S5', 'S7', 'S8', 'S9', 'S11', 'S12', 'P1', 'P2', 'P4', 'R3', 'R3B', 'R5', 'D8', 'T1', 'T4', 'T6', 'V1', 'V9', 'R9', 'X14', 'X17', 'X11', 'X8'];
    console.log(`[시뮬레이션] 국면: ${JSON.stringify(arcs)} · 끄나풀이 섞인 판 ${spies} · 평균 리더십 ${(lead / 300).toFixed(0)}`);
    console.log(`[시뮬레이션] 주요 사건을 본 판: ${watch.map((id) => `${id} ${trail[id] ?? 0}`).join(', ')}`);
    console.log(`[시뮬레이션] 등장한 사건 ${seenEvents.size}/${content.events.length}, 안 나온 사건: ${neverSeen.join(', ')}`);
    expect(Math.max(...days)).toBeLessThanOrEqual(BALANCE.maxDays);
    expect(avg).toBeGreaterThan(5);
    // 30일째는 대태풍을 겪지 않고 그냥 끝나지 않는다
    expect(plain, '태풍 없이 끝난 판').toBe(0);
  }, 600_000);

  it('같은 시드 + 같은 선택이면 같은 결과 (시드 재현성)', () => {
    const a = playRun('SAME-SEED');
    const b = playRun('SAME-SEED');
    expect(a.ending).toEqual(b.ending);
    expect(a.day).toBe(b.day);
    expect(a.res).toEqual(b.res);
  });
});

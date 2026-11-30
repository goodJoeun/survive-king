/**
 * 무리를 이끄는 일: 리더십과 신뢰, 해적의 끄나풀, 추방 회의, 몰래 도망.
 */
import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import { listActions, performAction } from '../src/survival/actions';
import { startArc } from '../src/survival/arcs';
import { applyAllocation, chooseOption, createRun, defaultAllocation, eventView } from '../src/survival/engine';
import { evidenceOf, expelInfo, leaderIsMe, leadershipOf, votePasses } from '../src/survival/party';
import { applyEffects, changeLeadership, computeChance, evalCond, makeCompanion, makeCtx, raiseSuspicion } from '../src/survival/rules';
import { BALANCE, type Person, type RunState, companions, player } from '../src/survival/state';

function mate(over: Partial<Person> = {}): Person {
  return { id: 'c1', name: '민수', emoji: '🧑', hunger: 60, thirst: 60, health: 70, mental: 60, statuses: [], trust: 60, trait: 'diligent', zeroMentalDays: 0, template: 'generic', ...over };
}

function camp(people: Person[], seed = 'PARTY'): RunState {
  const r = createRun({ seed, job: 'office', difficulty: 'normal', bag: [], lostItems: [], drifted: false, prepTimeLeft: 0 });
  r.day = 10;
  r.people.push(...people);
  r.phase = 'actions';
  r.current = null;
  r.morningQueue = [];
  r.eveningQueue = [];
  r.loc = 'camp';
  r.clock = 8 * 60;
  Object.assign(r.res, { water: 10, food: 10, wood: 5, materials: 5 });
  return r;
}

const three = (over: Partial<Person> = {}) => [mate(over), mate({ id: 'c2', name: '지영' }), mate({ id: 'c3', name: '봉구' })];
const peopleOpts = (s: RunState) => listActions(s).find((g) => g.kind === 'people')?.options ?? [];
const expelOpt = (s: RunState, id = 'c1') => peopleOpts(s).find((o) => o.arg === `expel:${id}`);

describe('리더십', () => {
  it('골고루 나누면 오르고, 나만 먹으면 내린다', () => {
    const s = camp(three({ hunger: 40 }));
    s.phase = 'allocate';
    const fair = applyAllocation(s, defaultAllocation(s));
    expect(leadershipOf(fair)).toBeGreaterThan(leadershipOf(s));
    const selfish = applyAllocation(s, { food: { p: 1 }, water: { p: 1 } });
    expect(leadershipOf(selfish)).toBeLessThan(leadershipOf(s));
  });

  it('식량이 넉넉할 때 기본 배분대로 나누면 불공평하다는 말을 듣지 않는다', () => {
    for (let hunger = 30; hunger < 100; hunger += 3) {
      const s = camp(three({ hunger }));
      s.phase = 'allocate';
      s.res.food = 20;
      player(s).hunger = 40;
      const after = applyAllocation(s, defaultAllocation(s));
      expect(after.flags.unfair, `배부름 ${hunger}`).toBeUndefined();
      expect(leadershipOf(after)).toBeGreaterThanOrEqual(leadershipOf(s));
    }
  });

  it('높을수록 더디게 오르고, 잃을 때는 그대로 잃는다', () => {
    const gain = (from: number) => {
      const s = camp([]);
      s.leadership = from;
      changeLeadership(makeCtx(s), 10);
      return leadershipOf(s) - from;
    };
    expect(gain(20)).toBeGreaterThan(gain(80));
    const s = camp([]);
    s.leadership = 80;
    changeLeadership(makeCtx(s), -10);
    expect(leadershipOf(s)).toBe(70);
  });

  it('설득과 투표 판정에 들어간다', () => {
    const s = camp(three());
    const chance = (lead: number, kind: 'social' | 'vote') => {
      s.leadership = lead;
      return computeChance(makeCtx(s), { base: 50, kind }).chance;
    };
    expect(chance(80, 'social')).toBeGreaterThan(chance(20, 'social'));
    expect(chance(80, 'vote') - chance(20, 'vote')).toBeGreaterThan(30);
  });

  it('리더 자리를 내주면 추방도 규칙도 정할 수 없고, 리더십을 쌓아 되찾는다', () => {
    const s = camp(three({ traitRevealed: true, trait: 'thief' }));
    s.leadership = 60;
    expect(leaderIsMe(s)).toBe(true);
    expect(expelOpt(s)?.disabled).toBeUndefined();
    applyEffects(makeCtx(s), [{ leader: 'other' }]);
    expect(leaderIsMe(s)).toBe(false);
    expect(expelOpt(s)?.disabled).toContain('리더');
    expect(listActions(s).flatMap((g) => g.options).filter((o) => o.kind === 'rule').every((o) => o.disabled)).toBe(true);
    expect(peopleOpts(s).find((o) => o.arg === 'campaign')?.disabled).toBeUndefined();
    s.leadership = BALANCE.campaignNeed - 1;
    expect(peopleOpts(s).find((o) => o.arg === 'campaign')?.disabled).toContain('리더십');
  });
});

describe('추방 회의', () => {
  it('셋 이상이어야 하고, 리더십이 모자라면 열 수 없다', () => {
    const two = camp([mate()]);
    two.leadership = 100;
    expect(expelOpt(two)).toBeUndefined();
    const s = camp(three());
    s.leadership = BALANCE.expelNeed.none - 1;
    expect(expelOpt(s)?.disabled).toContain('리더십');
    s.leadership = BALANCE.expelNeed.none;
    expect(expelOpt(s)?.disabled).toBeUndefined();
  });

  it('명분이 뚜렷할수록 문턱이 낮다: 정체가 드러난 끄나풀 < 나만 아는 끄나풀 < 도둑 < 명분 없음', () => {
    const need = (over: Partial<Person>) => expelInfo(camp(three(over)), mate({ ...over })).need;
    const order = [need({ spy: 'exposed' }), need({ spy: 'known' }), need({ trait: 'thief', traitRevealed: true }), need({ trait: 'lazy', traitRevealed: true }), need({})];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(order[0]).toBeLessThan(order[4]);
    expect(evidenceOf(mate({ trait: 'thief', traitRevealed: false }))).toBe('none');
    expect(evidenceOf(mate({ spy: 'hidden' }))).toBe('none');
  });

  it("'도둑질은 추방' 규칙이 있으면 문턱이 더 낮다", () => {
    const s = camp(three({ trait: 'thief', traitRevealed: true }));
    const before = expelInfo(s, s.people[1]).need;
    s.rules.push('exile');
    expect(expelInfo(s, s.people[1]).need).toBe(before - BALANCE.expelRuleBonus);
  });

  it('리더십과 신뢰가 높을수록 표가 모인다', () => {
    const chance = (lead: number, trust: number) => {
      const s = camp(three({ spy: 'exposed' }).map((m) => ({ ...m, trust })));
      s.leadership = lead;
      return expelInfo(s, s.people[1]).chance;
    };
    expect(chance(80, 80)).toBeGreaterThan(chance(30, 60));
    expect(chance(30, 60)).toBeGreaterThan(chance(30, 15));
  });

  it('찬성이 많아야 가결이고, 동수면 리더십이 가른다', () => {
    const s = camp(three());
    s.leadership = 30;
    expect(votePasses(s, 2, 2)).toBe(true);
    expect(votePasses(s, 0, 2)).toBe(false);
    expect(votePasses(s, 1, 2)).toBe(false);
    s.leadership = 60;
    expect(votePasses(s, 1, 2)).toBe(true);
  });

  it('가결되면 떠나고, 부결되면 리더십과 신뢰를 잃는다', () => {
    let passed = 0;
    let failed = 0;
    for (let i = 0; i < 60; i++) {
      const s = camp(three({ trait: 'thief', traitRevealed: true }), `VOTE${i}`);
      s.leadership = 46;
      for (const m of companions(s)) m.trust = 45;
      const { state } = performAction(s, 'people', 'expel:c1');
      if (!state.people.some((p) => p.id === 'c1')) {
        passed++;
        expect(leadershipOf(state)).toBeGreaterThan(46);
        expect(state.departed?.[0]).toMatchObject({ name: '민수', how: 'expelled' });
      } else {
        failed++;
        expect(leadershipOf(state)).toBeLessThan(46);
        expect(state.people.find((p) => p.id === 'c1')!.trust).toBe(20);
      }
    }
    expect(passed).toBeGreaterThan(0);
    expect(failed).toBeGreaterThan(0);
  });

  it('명분 없이 쫓아내면 남은 사람들이 나를 두려워한다', () => {
    for (let i = 0; i < 20; i++) {
      const s = camp(three(), `UNJUST${i}`);
      s.leadership = 95;
      for (const m of companions(s)) m.trust = 90;
      const { state } = performAction(s, 'people', 'expel:c1');
      if (state.people.some((p) => p.id === 'c1')) continue;
      expect(companions(state).every((m) => m.trust < 90)).toBe(true);
      expect(leadershipOf(state)).toBeLessThan(95);
      return;
    }
    throw new Error('한 번도 가결되지 않았다');
  });

  it('끄나풀을 쫓아내면 해적이 길잡이를 잃어 늦어진다', () => {
    for (let i = 0; i < 20; i++) {
      const s = camp(three({ spy: 'exposed' }), `SPYOUT${i}`);
      s.leadership = 80;
      for (const m of companions(s)) m.trust = 90;
      startArc(s, 'raid', 3);
      s.flags.guide = 1;
      const { state } = performAction(s, 'people', 'expel:c1');
      if (state.people.some((p) => p.id === 'c1')) continue;
      expect(state.arcs!.raid!.due).toBe(s.day + 5);
      expect(state.flags.guide).toBeUndefined();
      return;
    }
    throw new Error('한 번도 가결되지 않았다');
  });

  it('부결되면 끄나풀은 달아나 해적을 부른다', () => {
    for (let i = 0; i < 80; i++) {
      const s = camp(three({ spy: 'known' }), `SPYSTAY${i}`);
      s.leadership = 40;
      for (const m of companions(s)) m.trust = 12;
      const { state } = performAction(s, 'people', 'expel:c1');
      if (state.departed?.[0]?.how !== 'fled') continue;
      expect(state.people.some((p) => p.id === 'c1')).toBe(false);
      expect(state.arcs?.raid).toBeDefined();
      expect(state.flags.guide).toBe(1);
      return;
    }
    throw new Error('한 번도 부결되지 않았다');
  });
});

describe('해적의 끄나풀', () => {
  it('한 판에 많아야 한 명이고, 노인은 아니다', () => {
    let spies = 0;
    for (let i = 0; i < 120; i++) {
      const s = camp([], `SPY${i}`);
      const ctx = makeCtx(s);
      for (let k = 0; k < 4; k++) s.people.push(makeCompanion(ctx, 'generic'));
      const n = companions(s).filter((m) => m.spy).length;
      expect(n).toBeLessThanOrEqual(1);
      spies += n;
      expect(makeCompanion(makeCtx(camp([], `H${i}`)), 'hermit').spy).toBeUndefined();
    }
    expect(spies).toBeGreaterThan(30);
    expect(spies).toBeLessThan(120);
  });

  it('의심이 쌓이면 정체를 알아채고, 결백한 사람은 의심을 거둔다', () => {
    const s = camp([mate({ spy: 'hidden' }), mate({ id: 'c2', name: '지영' })]);
    const ctx = makeCtx(s);
    expect(raiseSuspicion(ctx, s.people[1])).toBe(false);
    expect(raiseSuspicion(ctx, s.people[1])).toBe(true);
    expect(s.people[1].spy).toBe('known');
    expect(raiseSuspicion(ctx, s.people[2], 2)).toBe(false);
    expect(s.people[2].cleared).toBe(true);
  });

  it('미행하다 보면 그 자리에서 정체가 드러난다', () => {
    for (let i = 0; i < 60; i++) {
      const s = camp([mate({ spy: 'hidden', suspect: 1 })], `WATCH${i}`);
      const { state } = performAction(s, 'people', 'watch:c1');
      if (state.current?.id !== 'S5') continue;
      expect(state.phase).toBe('field');
      expect(state.current.actorId).toBe('c1');
      const labels = eventView(state)!.choices.map((c) => c.label);
      // 둘뿐이면 몰래 떠날 수는 있어도 쫓아낼 수는 없다
      expect(labels.some((l) => l.includes('몰래 떠날'))).toBe(true);
      expect(labels.some((l) => l.includes('모두를 깨워'))).toBe(false);
      return;
    }
    throw new Error('한 번도 정체가 드러나지 않았다');
  });

  it('셋 이상이면 모두에게 밝히고 재판을 열 수 있다. 추방은 리더십이 있어야 한다', () => {
    const s = camp(three({ spy: 'known' }));
    s.phase = 'evening';
    s.current = { id: 'S5', actorId: 'c1' };
    expect(eventView(s)!.choices.some((c) => c.label.includes('모두를 깨워'))).toBe(true);
    s.current = { id: 'S7', actorId: 'c1' };
    const choice = () => eventView(s)!.choices.find((c) => c.label.includes('추방을 표결'));
    const has = () => !!choice() && !choice()!.locked;
    s.leadership = 24;
    expect(has()).toBe(false);
    // 왜 못 고르는지 보이고, 억지로 고를 수도 없다
    expect(choice()!.locked).toContain('리더십 25');
    expect(chooseOption(s, choice()!.index)).toBe(s);
    s.leadership = 25;
    expect(has()).toBe(true);
    s.leader = 'c2';
    expect(has()).toBe(false);
  });

  it('끝내 들키지 않으면 해적을 부른다', () => {
    const s = camp([mate({ spy: 'hidden' })]);
    s.day = 20;
    s.flags.spyIn = 1;
    s.flags.spyDay = 20 - BALANCE.spyPatience;
    expect(evalCond(makeCtx(s), content.eventMap['S12'].when)).toBe(true);
    s.flags.spyDay = 19;
    expect(evalCond(makeCtx(s), content.eventMap['S12'].when)).toBe(false);
    s.flags.spyDay = 5;
    s.people[1].spy = 'turned';
    expect(evalCond(makeCtx(s), content.eventMap['S12'].when)).toBe(false);
  });

  it('돌아선 끄나풀과 매복하면 해적선을 빼앗을 길이 열린다', () => {
    const s = camp(three({ spy: 'turned' }));
    applyEffects(makeCtx(s), [{ flag: 'ambush' }]);
    startArc(s, 'raid', 1);
    const fight = content.eventMap['P1'].choices[0];
    const without = computeChance(makeCtx(s), fight.check!).chance;
    delete s.flags.ambush;
    expect(without).toBeGreaterThan(computeChance(makeCtx(s), fight.check!).chance + 15);
    expect(JSON.stringify(fight.ok)).toContain('"chain":"P2"');
  });
});

describe('몰래 도망', () => {
  it('끄나풀을 알거나 해적이 온다는 걸 알면 떠날 채비를 할 수 있고, 저녁에 고른다', () => {
    const s = camp([mate({ spy: 'known' })]);
    const o = peopleOpts(s).find((x) => x.arg === 'leave');
    expect(o?.disabled).toBeUndefined();
    const { state } = performAction(s, 'people', 'leave');
    expect(state.eveningQueue[0]).toBe('S8');
    expect(peopleOpts(camp([mate()])).find((x) => x.arg === 'leave')).toBeUndefined();
  });

  it('혼자 떠나면 캠프와 동료를 두고, 믿는 사람과 떠나면 함께 간다', () => {
    const base = () => {
      const s = camp([mate({ spy: 'known', trust: 90 }), mate({ id: 'c2', name: '지영', trust: 70 }), mate({ id: 'c3', name: '봉구', trust: 40 })]);
      s.facilities = ['campfire', 'hut'];
      s.res.food = 30;
      startArc(s, 'raid', 3);
      return s;
    };
    const alone = base();
    applyEffects(makeCtx(alone), [{ flee: 'alone' }]);
    expect(companions(alone)).toEqual([]);
    expect(alone.facilities).toEqual([]);
    expect(alone.res.food).toBe(6);
    expect(alone.arcs?.raid).toBeUndefined();
    expect(alone.departed!.map((d) => d.how).sort()).toEqual(['abandoned', 'abandoned', 'fled']);
    expect(alone.chains.some((c) => c.id === 'S9')).toBe(true);

    const trusted = base();
    applyEffects(makeCtx(trusted), [{ flee: 'trusted' }]);
    // 신뢰가 가장 높아도 끄나풀은 데려가지 않는다
    expect(companions(trusted).map((m) => m.id)).toEqual(['c2']);

    const all = base();
    applyEffects(makeCtx(all), [{ flee: 'all' }]);
    expect(companions(all).map((m) => m.id)).toEqual(['c2', 'c3']);
  });

  it('두고 온 사람이 있으면 구하러 갈 수 있다', () => {
    const s = camp([mate({ spy: 'known' }), mate({ id: 'c2', name: '지영' })]);
    applyEffects(makeCtx(s), [{ flee: 'alone' }]);
    s.phase = 'evening';
    s.current = { id: 'S9' };
    expect(eventView(s)!.choices.some((c) => c.label.includes('구하러'))).toBe(true);
    applyEffects(makeCtx(s), [{ rescueLeft: true }]);
    expect(companions(s).map((m) => m.id)).toEqual(['c2']);
  });

  it('노나 돛이라도 갖춘 배가 있으면 밤바다로 달아나 바로 항해가 시작된다', () => {
    let s = camp([mate({ spy: 'known' })]);
    s.facilities = ['raft'];
    startArc(s, 'voyage', 0);
    s.phase = 'evening';
    s.current = { id: 'S8' };
    const row = () => eventView(s)!.choices.find((x) => x.label.includes('배를 띄워') && !x.disabled);
    // 뼈대뿐인 배로는 떠날 수 없다
    expect(row()).toBeUndefined();
    s.arcs!.voyage!.done = ['oars'];
    s = chooseOption(s, row()!.index);
    expect(s.voyage?.chased).toBe(true);
    expect(s.flags.seaChased).toBe(1);
  });
});

describe('예전 저장', () => {
  it('새 값이 없는 저장도 그대로 이어진다', () => {
    const s = camp(three());
    delete s.leadership;
    delete s.leader;
    delete s.arcs;
    delete s.departed;
    expect(leadershipOf(s)).toBe(BALANCE.leadershipStart);
    expect(leaderIsMe(s)).toBe(true);
    expect(() => listActions(s)).not.toThrow();
    expect(player(s).isPlayer).toBe(true);
  });
});

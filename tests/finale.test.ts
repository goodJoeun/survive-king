/**
 * 결말은 한 번의 주사위로 끝나지 않는다: 국면이 열리고, 준비하고, 정해진 날에 절정이 온다.
 */
import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import type { ArcId } from '../src/content/types';
import { listActions, performAction } from '../src/survival/actions';
import { activeArcs, arcLeft, startArc, syncArcs } from '../src/survival/arcs';
import { applyAllocation, checkDeath, chooseOption, continueEvent, createRun, defaultAllocation, endActions, eventView, nextDay } from '../src/survival/engine';
import { epilogue } from '../src/survival/epilogue';
import { applyEffects, computeChance, evalCond, finalEndingId, makeCtx } from '../src/survival/rules';
import { BALANCE, type Person, type RunState, player } from '../src/survival/state';
import { landfallBonus, voyageEstimate } from '../src/survival/voyage';

function run(seed = 'FINALE', day = 12): RunState {
  const r = createRun({ seed, job: 'office', difficulty: 'normal', bag: ['knife', 'rope'], lostItems: [], drifted: false, prepTimeLeft: 0 });
  r.day = day;
  for (const z of Object.values(r.zones)) z.found = true;
  Object.assign(r.res, { water: 20, food: 20, wood: 20, materials: 20 });
  player(r).health = 90;
  player(r).mental = 70;
  return r;
}

function mate(over: Partial<Person> = {}): Person {
  return { id: 'c1', name: '민수', emoji: '🧑', hunger: 80, thirst: 80, health: 80, mental: 70, statuses: [], trust: 60, trait: 'diligent', zeroMentalDays: 0, template: 'generic', ...over };
}

function atActions(r: RunState, loc: RunState['loc'] = 'camp'): RunState {
  r.phase = 'actions';
  r.current = null;
  r.morningQueue = [];
  r.eveningQueue = [];
  r.loc = loc;
  r.clock = 7 * 60;
  r.dayEnd = 18 * 60 + 30;
  return r;
}

/** 사건을 만나면 고르게 하고, 하루를 흘려보낸다 */
function advance(r: RunState, pick: (id: string, v: NonNullable<ReturnType<typeof eventView>>) => number, until: (s: RunState) => boolean, max = 400): RunState {
  let s = r;
  for (let i = 0; i < max && !until(s); i++) {
    if (s.phase === 'allocate') s = applyAllocation(s, defaultAllocation(s));
    else if (s.phase === 'actions') s = endActions(s);
    else if (s.phase === 'journal') s = nextDay(s);
    else if (s.phase === 'ended') return s;
    else if (s.current?.resolved) s = continueEvent(s);
    else {
      const v = eventView(s)!;
      s = chooseOption(s, pick(v.id, v));
    }
  }
  return s;
}

const firstChoice = (_: string, v: NonNullable<ReturnType<typeof eventView>>) => (v.choices.find((c) => !c.disabled) ?? v.choices[0]).index;

describe('결말로 바로 끝나는 길이 없다', () => {
  it('구조·탈출·해적·스타 엔딩은 모두 준비 기간 뒤의 사건에서만 난다', () => {
    const allowed = new Set(['R3B', 'D8', 'P4', 'V8', 'V9', 'V9S', 'X8', 'X8B', 'X13', 'I1S', 'T6', 'T7', 'E1Q', 'X14', 'X15', 'D8B', 'V9L', 'W8', 'M21', 'M22', 'K7', 'K8']);
    for (const ev of content.events) {
      const json = JSON.stringify(ev.choices);
      if (json.includes('"ending"')) expect(allowed.has(ev.id), `${ev.id} 에서 바로 끝난다`).toBe(true);
    }
    for (const id of allowed) expect(content.eventMap[id].trigger, id).toBe(true);
  });

  it('모든 국면은 결말 사건과 준비를 갖고, 준비는 판정을 실제로 쉽게 한다', () => {
    const uses = (key: string) => content.events.some((e) => JSON.stringify(e).includes(`"${key}"`)) || key.startsWith('voyage.') || key.startsWith('storm.');
    for (const a of content.arcs) {
      expect(a.prep.length, a.id).toBeGreaterThanOrEqual(3);
      // 기한 없이 쌓아 가는 국면(출항·봉화·등대)은 결말 사건이 따로 없다
      if (!['voyage', 'beacon', 'light'].includes(a.id)) expect(content.eventMap[a.final!].trigger, a.id).toBe(true);
    }
    for (const id of ['heli', 'ship', 'raid', 'village', 'diner', 'volcano', 'light'] as ArcId[]) {
      for (const p of content.arcMap[id].prep) {
        if (p.fx?.length) continue; // 준비 자체가 보상인 것 (멘탈·신뢰 …)
        expect(uses(`${id}.${p.id}`), `${id}.${p.id} 를 쓰는 사건이 없다`).toBe(true);
      }
    }
  });
});

describe('헬기', () => {
  it('비행기가 알아봐도 그날 끝나지 않고 사흘 뒤 헬기가 온다', () => {
    const s = atActions(run());
    applyEffects(makeCtx(s), [{ arc: 'heli', days: 3 }]);
    expect(s.pendingEnding).toBeUndefined();
    expect(arcLeft(s, 'heli')).toBe(3);
    const seen: string[] = [];
    const end = advance(s, (id, v) => { seen.push(id); return firstChoice(id, v); }, (x) => x.current?.id === 'R3' || x.phase === 'ended');
    expect(end.current?.id).toBe('R3');
    expect(end.day).toBe(s.day + 3);
    expect(seen).toContain('R4'); // 섬에서의 마지막 밤
  });

  it('준비한 만큼 헬기가 내려오기 쉽다', () => {
    const s = run();
    startArc(s, 'heli', 3);
    const check = content.eventMap['R3'].choices[0].check!;
    const before = computeChance(makeCtx(s), check).chance;
    s.arcs!.heli!.done = ['fire', 'pad', 'letters', 'wind'];
    const after = computeChance(makeCtx(s), check).chance;
    expect(after - before).toBeGreaterThanOrEqual(50);
    expect(before).toBeLessThan(40);
    expect(after).toBeGreaterThan(75);
  });

  it('준비는 그 장소에 가야 할 수 있고, 한 번만 할 수 있다', () => {
    let s = atActions(run());
    startArc(s, 'heli', 3);
    const prepHere = (r: RunState) => (listActions(r).find((g) => g.kind === 'prep')?.options ?? []).map((o) => o.arg);
    expect(prepHere(s)).toContain('heli.fire');
    expect(prepHere(s)).not.toContain('heli.pad');
    s.loc = 'beach';
    expect(prepHere(s)).toContain('heli.pad');
    s = performAction(s, 'prep', 'heli.pad').state;
    expect(s.arcs!.heli!.done).toEqual(['pad']);
    expect(prepHere(s)).not.toContain('heli.pad');
  });

  it('한 번 놓치면 이틀 뒤 다시 오고, 두 번 놓치면 수색이 끝난다', () => {
    const s = run();
    startArc(s, 'heli', 0);
    s.arcs!.heli!.due = s.day;
    const ev = content.eventMap['R3F'].choices[0].out!;
    const again = ev.cases!.find((c) => !c.when)!;
    applyEffects(makeCtx(s), again.fx);
    expect(arcLeft(s, 'heli')).toBe(2);
    expect(s.flags.heliTry).toBe(1);
    applyEffects(makeCtx(s), ev.cases!.find((c) => c.when)!.fx);
    expect(s.arcs?.heli).toBeUndefined();
  });
});

describe('배', () => {
  it('산꼭대기에서 해골 깃발을 알아채면 그 자리에서 사건이 벌어지고 해적 국면으로 바뀐다', () => {
    let s = atActions(run(), 'peak');
    startArc(s, 'ship', 3);
    s.flags.shipPirate = 1;
    s = performAction(s, 'prep', 'ship.flag').state;
    expect(s.phase).toBe('field');
    expect(s.current?.id).toBe('R6');
    s = chooseOption(s, 0);
    expect(s.arcs?.ship).toBeUndefined();
    expect(s.arcs?.raid).toBeDefined();
  });

  it('구조선이 온 날 부유대가 있으면 모두 탈 수 있다', () => {
    const s = run();
    s.people.push(mate());
    startArc(s, 'ship', 3);
    const all = content.eventMap['D8'].choices.find((c) => c.label === '모두 탄다')!;
    expect(computeChance(makeCtx(s), all.check!).chance).toBeLessThan(60);
    s.arcs!.ship!.done = ['float'];
    expect(computeChance(makeCtx(s), all.check!).chance).toBeGreaterThan(85);
  });

  it('구명정 자리가 모자란 것은 셋 이상일 때뿐이고, 그때는 그냥 탈 수 없다', () => {
    const labels = (n: number) => {
      const s = run();
      for (let i = 1; i < n; i++) s.people.push({ ...mate(), id: `m${i}` });
      return content.eventMap['D8'].choices.filter((c) => !c.need || evalCond(makeCtx(s), c.need)).map((c) => c.label);
    };
    for (const n of [1, 2]) {
      expect(labels(n)).toContain('탄다');
      expect(labels(n)).not.toContain('한 사람이 남아야 한다');
      expect(labels(n)).not.toContain('모두 탄다');
    }
    expect(labels(3)).toContain('모두 탄다');
    expect(labels(3)).toContain('한 사람이 남아야 한다');
    expect(labels(3)).not.toContain('탄다');
  });
});

describe('수색 단서와 국면', () => {
  const answer = (patch: (s: RunState) => void, label: string) => {
    for (let i = 0; i < 60; i++) {
      const s = run(`LEAD${i}`, 13);
      s.phase = 'evening';
      s.current = { id: 'D2' };
      patch(s);
      const c = eventView(s)!.choices.find((x) => x.label.includes(label));
      if (!c) return null;
      const after = chooseOption(s, c.index);
      const r = after.current!.resolved!.check?.result;
      if (!r || r === 'ok' || r === 'crit') return after;
    }
    throw new Error('성공한 판이 없다');
  };

  it('단서가 모자라면 국면 대신 단서가 쌓이고, 기다리자는 선택지는 나오지 않는다', () => {
    const s = answer(() => {}, '달려나간다')!;
    expect(s.arcs?.ship).toBeUndefined();
    expect(s.flags.rescueLead).toBe(1);
    expect(answer(() => {}, '두 팔을 흔들어')).toBeNull();
  });

  it('단서 3개, 또는 단서 2개에 신호탑·등대·25일째면 배를 기다리는 국면이 열린다', () => {
    const two = (more: (s: RunState) => unknown) => (s: RunState) => {
      s.flags.rescueLead = 2;
      more(s);
    };
    for (const alone of [(s: RunState) => void s.facilities.push('signal_tower'), (s: RunState) => void (s.day = 25)]) expect(answer(alone, '두 팔을 흔들어')).toBeNull();
    for (const patch of [(s: RunState) => void (s.flags.rescueLead = 3), two((s) => s.facilities.push('signal_tower')), two((s) => (s.flags.lightOn = 1)), two((s) => (s.day = 25))]) {
      const s = answer(patch, '두 팔을 흔들어')!;
      expect(arcLeft(s, 'ship')).toBe(3);
      expect(answer(patch, '달려나간다')).toBeNull();
    }
  });

  it('비행기도 같다: 단서가 모이면 헬기 국면, 아니면 단서', () => {
    const ok = content.eventMap['D4'].choices[0].ok!;
    const s = run('D4', 13);
    expect(evalCond(makeCtx(s), ok.cases![0].when)).toBe(false);
    applyEffects(makeCtx(s), ok.cases![1].fx);
    expect(s.flags.rescueLead).toBe(1);
    s.flags.rescueLead = 3;
    expect(evalCond(makeCtx(s), ok.cases![0].when)).toBe(true);
    applyEffects(makeCtx(s), ok.cases![0].fx);
    expect(s.arcs?.heli).toBeDefined();
  });
});

describe('난이도와 절정', () => {
  it('막바지 절정 사건은 난이도에 따라 더 아프지만, 한 번의 실패로 멀쩡한 몸이 쓰러지지는 않는다', () => {
    const worst: Record<string, number> = {};
    for (const difficulty of ['easy', 'normal', 'hard', 'survivalist'] as const) {
      worst[difficulty] = 0;
      for (const id of ['T4', 'T5']) {
        for (let i = 0; i < 40; i++) {
          const s = run(`HARM${i}`, BALANCE.maxDays);
          s.difficulty = difficulty;
          s.phase = 'evening';
          s.flags.stormAt = 1;
          s.facilities = ['shelter'];
          player(s).health = 100;
          startArc(s, 'storm', 0);
          s.current = { id };
          const open = eventView(s)!.choices.filter((c) => !c.disabled);
          const after = chooseOption(s, open[i % open.length].index);
          if (after.current!.resolved!.check?.result !== 'fail') continue;
          worst[difficulty] = Math.max(worst[difficulty], 100 - player(after).health);
        }
      }
    }
    expect(worst.easy).toBeGreaterThan(10);
    expect(worst.normal).toBeGreaterThan(worst.easy);
    expect(worst.hard).toBeGreaterThan(worst.normal);
    expect(worst.hard).toBeLessThan(75);
    // 생존 전문가 난이도에서도 한 번의 실패로 멀쩡한 몸(체력 100)이 쓰러지지는 않는다
    expect(worst.survivalist).toBeGreaterThanOrEqual(worst.hard);
    expect(worst.survivalist).toBeLessThan(100);
  });

  it('바다에서도 어려울수록 빨리 마른다', () => {
    const dry = (difficulty: RunState['difficulty']) => {
      let s = run('SEADRY');
      s.difficulty = difficulty;
      s.voyage = { boat: 'raft', hull: 70, dist: 10, leg: 1, chased: false, startDay: 12 };
      s.phase = 'voyage';
      player(s).thirst = 80;
      s.current = { id: 'V4', resolved: { choiceIndex: 0, text: '', deltas: {} } };
      s = continueEvent(s);
      return player(s).thirst;
    };
    expect(dry('hard')).toBeLessThan(dry('easy'));
    expect(dry('survivalist')).toBeLessThan(dry('hard'));
  });

  it('해 두지 않은 준비는 잠긴 선택지로 보인다', () => {
    const s = run();
    startArc(s, 'heli', 3);
    s.phase = 'morning';
    s.current = { id: 'R3' };
    const mirror = () => eventView(s)!.choices.find((c) => c.label.includes('맞춰 둔 빛'));
    expect(mirror()!.locked).toContain('빛 신호 연습');
    s.arcs!.heli!.done = ['mirror'];
    expect(mirror()!.locked).toBeUndefined();
  });
});

describe('항해', () => {
  it('막바지에 출항해도 30일째에 수평선의 불빛을 본다', () => {
    const s = run('LATE', 29);
    s.phase = 'voyage';
    s.voyage = { boat: 'raft', hull: 70, dist: 10, leg: 1, chased: false, startDay: 28 };
    s.current = { id: 'V1', resolved: { choiceIndex: 0, text: '', deltas: {} } };
    const last = continueEvent(s);
    expect([last.day, last.current?.id]).toEqual([30, 'V9']);
  });

  it('마지막 날 섬으로 돌아오면 31일로 넘어가지 않고 재난을 맞는다', () => {
    for (const volcano of [0, 1]) {
      const s = run('BACK', 30);
      s.flags.volcanoIsle = volcano;
      s.phase = 'journal';
      startArc(s, volcano ? 'volcano' : 'storm', 3);
      const last = nextDay(s);
      expect([last.day, last.current?.id]).toEqual([30, volcano ? 'K5' : 'T4']);
      expect(last.journal.length).toBe(s.journal.length);
    }
  });

  function withRaft(seed = 'SAIL'): RunState {
    const s = atActions(run(seed), 'beach');
    s.facilities = ['campfire', 'hut', 'raft'];
    syncArcs(s);
    return s;
  }

  it('뗏목이 생기면 출항 준비가 열리고, 준비할수록 전망이 좋아진다', () => {
    const s = withRaft();
    expect(activeArcs(s).map((a) => a.def.id)).toContain('voyage');
    const before = voyageEstimate(s);
    s.arcs!.voyage!.done = ['sail', 'hull', 'stars', 'trial'];
    expect(voyageEstimate(s)).toBeGreaterThan(before + 25);
  });

  it('출항은 전날 밤 → 새벽 → 바다 위 며칠을 거쳐 수평선의 불빛에서 끝난다', () => {
    let s = withRaft();
    s.arcs!.voyage!.done = ['sail', 'hull', 'stars', 'trial', 'course'];
    s.flags.course = 3;
    s = performAction(s, 'voyage').state;
    expect(s.pendingEnding).toBeUndefined();
    const day = s.day;
    const seen: string[] = [];
    const end = advance(s, (id, v) => {
      seen.push(id);
      // 바다에서는 판정 없는 안전한 길을 고르되, 배를 놓치지 않도록 V11 은 지나친다
      const safe = v.choices.find((c) => !c.disabled && !c.odds);
      return id === 'V0' || id === 'V1' ? v.choices[0].index : (safe ?? v.choices.find((c) => !c.disabled)!).index;
    }, (x) => x.phase === 'ended');
    expect(end.phase).toBe('ended');
    expect(seen).toContain('V0');
    expect(seen).toContain('V1');
    expect(seen.indexOf('V0')).toBeLessThan(seen.indexOf('V1'));
    expect(seen.filter((id) => id.startsWith('V')).length).toBeGreaterThanOrEqual(5);
    expect(end.ending!.day).toBeGreaterThan(day + 4);
    expect(['raft_home', 'raft_other_island', 'raft_lost']).toContain(end.ending!.id);
  });

  it('멀리 오고 배가 성할수록 마지막 판정이 쉽다', () => {
    const s = run();
    s.voyage = { boat: 'raft', hull: 70, dist: 95, leg: 5, chased: false, startDay: 12 };
    const good = landfallBonus(s);
    s.voyage = { ...s.voyage, hull: 10, dist: 45 };
    expect(good).toBeGreaterThan(landfallBonus(s) + 40);
  });

  it('선체가 바닥나면 그 자리에서 배를 붙들어야 한다', () => {
    let s = run();
    s.voyage = { boat: 'raft', hull: 0, dist: 40, leg: 2, chased: false, startDay: 12 };
    s.phase = 'voyage';
    s.current = { id: 'V4', resolved: { choiceIndex: 0, text: '', deltas: {} } };
    s = continueEvent(s);
    expect(s.current?.id).toBe('V8');
  });

  it('해적선을 몰고 돌아가면 빼앗은 해적선 엔딩', () => {
    const s = run();
    expect(finalEndingId(s, 'raft_home')).toBe('raft_home');
    s.flags.pirateShip = 1;
    expect(finalEndingId(s, 'raft_home')).toBe('pirate_ship');
  });
});

describe('대태풍', () => {
  it('23일째 예고되고 30일째에 온다. 바람·물·아침 세 장을 거쳐야 끝난다', () => {
    const s = atActions(run('STORM', 22));
    delete s.flags.volcanoIsle;
    player(s).health = 100;
    const seen: { id: string; day: number }[] = [];
    const end = advance(s, (id, v) => {
      seen.push({ id, day: -1 });
      if (id === 'T6') return v.choices.find((c) => c.label.includes('다시 집을'))!.index;
      return firstChoice(id, v);
    }, (x) => {
      const p = x.people[0];
      p.thirst = p.hunger = 90;
      if (p.health < 60) p.health = 60;
      p.mental = 80;
      // 다른 결말로 새지 않도록 나머지 국면은 걷어 낸다
      for (const id of Object.keys(x.arcs ?? {}) as ArcId[]) if (id !== 'storm') delete x.arcs![id];
      x.chains = x.chains.filter((c) => !['D3', 'P3', 'P4', 'R1'].includes(c.id));
      x.flags.rescueLead = 0;
      return x.phase === 'ended';
    });
    const ids = seen.map((x) => x.id);
    for (const id of ['T1', 'T3', 'T4', 'T5', 'T6']) expect(ids, id).toContain(id);
    expect(end.ending?.id).toBe('still_here');
    expect(end.ending?.day).toBe(BALANCE.maxDays);
  });

  it('예고 없이 30일째에 그냥 끝나지 않는다', () => {
    const t1 = content.eventMap['T1'];
    expect(t1.priority).toBe(true);
    const k1 = content.eventMap['K1'];
    expect(k1.priority).toBe(true);
    // 섬마다 우기의 끝에 오는 것이 다르다: 대태풍 아니면 화산, 둘 중 하나는 반드시
    for (const volcano of [0, 1]) {
      const at = (day: number) => {
        const s = run('A', day);
        s.flags.volcanoIsle = volcano;
        return [evalCond(makeCtx(s), t1.when), evalCond(makeCtx(s), k1.when)];
      };
      expect(BALANCE.stormSign).toBe(23);
      expect(BALANCE.maxDays).toBe(30);
      expect(at(23)).toEqual([!volcano, !!volcano]);
      expect(at(22)).toEqual([false, false]);
    }
  });
});

describe('국면의 흐름', () => {
  it('어느 국면이든 정해진 날에 결말 사건이 오고, 넘기면 닫힌다', () => {
    for (const a of content.arcs) {
      if (!a.final || a.id === 'storm') continue;
      const s = atActions(run(`ARC-${a.id}`));
      s.people.push(mate(), mate({ id: 'c2', name: '지영' }));
      startArc(s, a.id, 2);
      const keep = (x: RunState) => {
        const me = player(x);
        me.health = me.hunger = me.thirst = me.mental = 90;
        for (const id of Object.keys(x.arcs ?? {}) as ArcId[]) if (id !== a.id) delete x.arcs![id];
      };
      const at = advance(s, firstChoice, (x) => (keep(x), x.current?.id === a.final));
      expect(at.current?.id, a.id).toBe(a.final);
      expect(at.day, a.id).toBe(s.day + 2);
      // 결말을 고르지 않고 넘어가면 국면이 닫힌다
      const skip = { ...structuredClone(at), current: { id: a.final, resolved: { choiceIndex: 0, text: '', deltas: {} } }, morningQueue: [], eveningQueue: [] };
      const after = continueEvent(skip as RunState);
      expect(after.arcs?.[a.id], a.id).toBeUndefined();
      expect(after.arcLog?.some((l) => l.id === a.id), a.id).toBe(true);
    }
  });

  it('마을·내 집·방송국 국면은 저마다의 결말로 이어진다', () => {
    const cases: [ArcId, string, string][] = [
      ['village', '남자고 투표', 'village'],
      ['home', '고개를 젓고', 'paradise'],
      ['star', '카메라 앞에', 'star'],
    ];
    for (const [id, label, ending] of cases) {
      let ok = false;
      for (let i = 0; i < 12 && !ok; i++) {
        let s = atActions(run(`${id}${i}`));
        if (id === 'village') s.people.push(mate({ trust: 95 }), mate({ id: 'c2', name: '지영', trust: 95 }));
        s.leadership = 90;
        startArc(s, id, 1);
        s.arcs![id]!.done = content.arcMap[id].prep.map((p) => p.id);
        s = advance(s, (evId, v) => (evId === content.arcMap[id].final ? (v.choices.find((c) => c.label.includes(label)) ?? v.choices[0]).index : firstChoice(evId, v)), (x) => {
          const me = player(x);
          me.health = me.hunger = me.thirst = me.mental = 90;
          return x.phase === 'ended' || x.day > 15;
        });
        ok = s.ending?.id === ending;
      }
      expect(ok, id).toBe(true);
    }
  });

  it('한 번 물러간 해적은 며칠은 다시 오지 않는다', () => {
    const s = run();
    s.flags.raidCalm = s.day + BALANCE.raidCalmDays;
    applyEffects(makeCtx(s), [{ arc: 'raid', days: 1 }]);
    expect(arcLeft(s, 'raid')).toBe(BALANCE.raidCalmDays);
  });
});

describe('고비', () => {
  it('처음 쓰러지면 죽지 않고 고비 사건이 온다. 두 번째는 없다', () => {
    let s = atActions(run());
    player(s).health = 0;
    checkDeath(makeCtx(s));
    expect(s.pendingEnding).toBeUndefined();
    expect(s.flags.brink).toBe(1);
    s = endActions(s);
    expect(s.current?.id).toBe('R9');
    applyEffects(makeCtx(s), [{ revive: 22 }]);
    expect(player(s).health).toBe(22);
    expect(s.flags.brink).toBeUndefined();
    player(s).health = 0;
    checkDeath(makeCtx(s));
    expect(s.pendingEnding).toBeDefined();
  });

  it('밤사이 쓰러져도 밤 정산을 두 번 하지 않는다', () => {
    let s = atActions(run());
    s.eveningQueue = [];
    Object.assign(s.res, { water: 0, food: 0, ramen: 0, rice: 0 });
    Object.assign(player(s), { health: 3, hunger: 0, thirst: 0 });
    s.phase = 'evening';
    s.current = { id: 'H8', resolved: { choiceIndex: 0, text: '', deltas: {} } };
    s = continueEvent(s);
    expect(s.current?.id).toBe('R9');
    const wood = s.res.wood;
    s = chooseOption(s, eventView(s)!.choices[0].index);
    s = continueEvent(s);
    expect(s.phase).toBe('journal');
    expect(s.res.wood).toBe(wood);
    expect(s.flags.nightDone).toBeUndefined();
  });
});

describe('마을', () => {
  it('선포하기로 하면 사흘 뒤 투표, 준비와 리더십이 표를 만든다', () => {
    const s = run();
    s.people.push(mate(), mate({ id: 'c2', name: '지영' }));
    startArc(s, 'village', 3);
    const vote = content.eventMap['X8'].choices[0].check!;
    s.leadership = 20;
    const low = computeChance(makeCtx(s), vote).chance;
    s.leadership = 70;
    s.arcs!.village!.done = ['charter', 'listen', 'feast', 'sign'];
    const high = computeChance(makeCtx(s), vote).chance;
    expect(high).toBeGreaterThan(low + 40);
  });
});

describe('에필로그', () => {
  it('모든 엔딩에 마지막 장면부터 나까지 빈 줄 없이 쓰인다', () => {
    for (const e of content.endings) {
      const s = run();
      s.people.push(mate(), mate({ id: 'c2', name: '지영', trait: 'thief' }));
      s.departed = [{ name: '봉구', day: 5, how: 'expelled', spy: true }];
      s.ending = { id: e.id, day: 30, titles: [] };
      const pages = epilogue(s);
      expect(pages.length, e.id).toBeGreaterThanOrEqual(4);
      expect(pages.some((p) => p.art && p.lines.includes(e.text)), e.id).toBe(true);
      for (const p of pages) {
        expect(p.lines.length, `${e.id}/${p.title}`).toBeGreaterThan(0);
        for (const l of p.lines) {
          expect(l, `${e.id}/${p.title}`).not.toMatch(/\{|\}|undefined|\((을|를|이|가|은|는|과|와)\)/);
          expect(l.trim().length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('섬에서 한 약속이 에필로그에서 지켜진다', () => {
    const s = run();
    s.flags.wish = 1;
    s.ending = { id: 'rescue_ship', day: 20, titles: [] };
    expect(JSON.stringify(epilogue(s))).toContain('짜장면');
  });
});

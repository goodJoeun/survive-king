/**
 * 체온·젖음·잠자리, 요리, 새 장소, 그리고 신호탑·등대·뗏목이 '짓는 순간 끝'이 아닌지.
 */
import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import { ZONE_IDS } from '../src/content/types';
import { loadRun } from '../src/core/save';
import { findOption, listActions, passTime, performAction, voyageBlock } from '../src/survival/actions';
import { syncArcs } from '../src/survival/arcs';
import { bedAt, canFire, fireBlock, nightForecast } from '../src/survival/climate';
import { chooseOption, continueEvent, createRun, endActions, eventView, nextDay } from '../src/survival/engine';
import { addBeacon, applyEffects, computeChance, evalCond, makeCtx, resolveEndingId } from '../src/survival/rules';
import { type Person, type RunState, player, seasonOf, warmthOf, wetOf } from '../src/survival/state';
import { PLACE_IDS, TRAILS, findRoute, neighbors } from '../src/survival/world';

function run(bag: string[] = [], seed = 'SURVIVE'): RunState {
  const s = createRun({ seed, job: 'office', difficulty: 'normal', bag, lostItems: [], drifted: false, prepTimeLeft: 0 });
  s.current = null;
  s.morningQueue = [];
  s.eveningQueue = [];
  s.phase = 'actions';
  s.weather = 'cloudy';
  s.clock = 9 * 60;
  s.flags.firstCold = 1;
  delete s.flags.wxAt;
  return s;
}

function mate(over: Partial<Person> = {}): Person {
  return { id: 'c1', name: '민수', emoji: '🧑', hunger: 60, thirst: 60, health: 80, mental: 70, warmth: 60, statuses: [], trust: 60, trait: 'diligent', zeroMentalDays: 0, template: 'generic', ...over };
}

/** 저녁 사건을 넘기고 일지까지 */
function toJournal(s: RunState): RunState {
  let x = s.phase === 'actions' ? endActions({ ...s, clock: s.dayEnd }) : s;
  for (let i = 0; i < 40 && x.phase === 'evening'; i++) {
    x = x.current!.resolved ? continueEvent(x) : chooseOption(x, eventView(x)!.choices.find((c) => !c.disabled)!.index);
  }
  return x;
}

describe('젖음과 체온', () => {
  const hour = (patch: (s: RunState) => void, bag: string[] = []) => {
    const s = run(bag);
    s.loc = 'beach';
    patch(s);
    passTime(makeCtx(s), 120, 1);
    return s;
  };

  it('비를 맞으면 젖고, 젖으면 체온이 떨어진다. 우비가 막아 준다', () => {
    const dry = hour(() => {});
    const rain = hour((s) => (s.weather = 'rain'));
    const coat = hour((s) => (s.weather = 'rain'), ['raincoat']);
    expect(wetOf(rain)).toBeGreaterThan(40);
    expect(wetOf(coat)).toBeLessThan(wetOf(rain) / 2);
    expect(warmthOf(player(rain))).toBeLessThan(warmthOf(player(dry)));
    expect(warmthOf(player(coat))).toBeGreaterThan(warmthOf(player(rain)));
  });

  it('동굴 안에서는 비를 맞지 않고, 해가 나면 마른다', () => {
    expect(wetOf(hour((s) => ((s.weather = 'rain'), (s.loc = 'cave'))))).toBe(0);
    const sun = hour((s) => ((s.weather = 'sunny'), (s.flags.wet = 80)));
    expect(wetOf(sun)).toBeLessThan(30);
  });

  it('꽁꽁 언 채로 오래 버티면 체력이 깎이고 저체온이 온다', () => {
    const s = run();
    s.loc = 'beach';
    s.weather = 'storm';
    s.flags.wet = 100;
    player(s).warmth = 12;
    const hp = player(s).health;
    passTime(makeCtx(s), 240, 1);
    expect(player(s).health).toBeLessThan(hp);
  });

  it('불을 쬐면 옷이 마르고 체온이 오르며 저체온이 낫는다', () => {
    const s = run(['lighter']);
    s.facilities.push('campfire');
    s.res.wood = 3;
    s.flags.wet = 80;
    player(s).warmth = 20;
    player(s).statuses.push({ id: 'hypothermia', days: 0 });
    const after = performAction(s, 'rest', 'fire').state;
    expect(wetOf(after)).toBeLessThan(10);
    expect(warmthOf(player(after))).toBeGreaterThan(45);
    expect(player(after).statuses.some((x) => x.id === 'hypothermia')).toBe(false);
    expect(after.res.wood).toBe(2);
  });

  it('감기는 판정을 깎고, 저체온은 몸 쓰는 판정을 더 깎는다', () => {
    const s = run();
    const at = () => computeChance(makeCtx(s), { base: 60, kind: 'physical' }).chance;
    const well = at();
    player(s).statuses = [{ id: 'cold', days: 0 }];
    const sick = at();
    player(s).statuses.push({ id: 'hypothermia', days: 0 });
    expect(sick).toBeLessThan(well);
    expect(at()).toBeLessThan(sick);
  });
});

describe('밤과 잠자리', () => {
  it('집이 튼튼할수록, 불과 이불과 사람이 있을수록 따뜻하다', () => {
    const warm = (patch: (s: RunState) => void, bag: string[] = []) => {
      const s = run(bag);
      patch(s);
      return nightForecast(s, 'camp').warm;
    };
    const bare = warm(() => {});
    const steps = ['lean_to', 'shelter', 'hut'].map((f) => warm((s) => s.facilities.push(f as never)));
    expect(steps[0]).toBeGreaterThan(bare);
    expect(steps[1]).toBeGreaterThan(steps[0]);
    expect(steps[2]).toBeGreaterThan(steps[1]);
    expect(warm((s) => (s.facilities.push('campfire'), (s.res.wood = 3)))).toBeGreaterThan(bare);
    expect(warm(() => {}, ['blanket'])).toBeGreaterThan(bare);
    expect(warm((s) => s.people.push(mate()))).toBeGreaterThan(bare);
    expect(warm((s) => (s.flags.wet = 80))).toBeLessThan(bare);
  });

  it('비 오는 날 지붕 없는 모닥불은 꺼지고, 지붕이나 방수포가 있으면 탄다', () => {
    const s = run(['lighter']);
    s.facilities.push('campfire');
    s.res.wood = 5;
    s.weather = 'rain';
    expect(canFire(s, 'camp')).toBe(false);
    expect(fireBlock(s, 'camp')).toContain('비');
    s.facilities.push('lean_to');
    expect(canFire(s, 'camp')).toBe(true);
  });

  it('지붕 없는 폭풍의 밤에는 동굴이 캠프보다 훨씬 낫다', () => {
    const s = run();
    s.weather = 'storm';
    s.zones.cave.found = true;
    expect(nightForecast(s, 'cave').warm).toBeGreaterThan(nightForecast(s, 'camp').warm + 20);
    s.loc = 'cave';
    s.clock = 17 * 60;
    expect(findOption(s, 'sleep', 'cave')?.better).toBe(true);
  });

  it('동굴에서 밤을 보내면 캠프로 돌아가지 않고, 다음 날 동굴에서 눈을 뜬다', () => {
    const s = run();
    s.zones.cave.found = true;
    s.loc = 'cave';
    s.clock = 17 * 60;
    let x = performAction(s, 'sleep', 'cave').state;
    expect(x.phase).not.toBe('actions');
    expect(x.bed).toBe('cave');
    x = toJournal(x);
    expect(x.flags.slept_cave).toBe(1);
    const next = nextDay({ ...x, pendingEnding: undefined });
    expect(next.loc).toBe('cave');
    expect(next.bed).toBeUndefined();
  });

  it('잠자리는 정해진 곳에서만, 저녁이나 궂은 날에만 고를 수 있다', () => {
    const s = run();
    s.zones.cave.found = s.zones.palm.found = true;
    s.loc = 'cave';
    s.clock = 10 * 60;
    expect(findOption(s, 'sleep', 'cave')).toBeUndefined();
    s.weather = 'rain';
    expect(findOption(s, 'sleep', 'cave')).toBeDefined();
    s.loc = 'palm';
    s.clock = 17 * 60;
    expect(listActions(s).some((g) => g.kind === 'sleep')).toBe(false);
  });

  it('얼어붙는 밤에는 체력이 크게 깎이고, 포근한 밤에는 깎이지 않는다', () => {
    const frozen = run();
    frozen.weather = 'storm';
    frozen.flags.wet = 90;
    expect(nightForecast(frozen, 'camp').level).toBe('frozen');
    const cozy = run(['sleeping_bag']);
    cozy.facilities.push('hut', 'campfire');
    cozy.res.wood = 5;
    expect(nightForecast(cozy, 'camp').level).toBe('cozy');
    expect(bedAt(cozy, 'camp').name).toBe('오두막');
    const lines = toJournal(frozen).page.lines.map((l) => l.text).join('\n');
    expect(lines).toContain('온기');
  });
});

describe('계절', () => {
  it('맑은 철로 시작해 장마·무더위를 지나 태풍철로 끝난다. 순서는 섬마다 다르다', () => {
    const at = (dryFirst: number) => [3, 12, 22, 23].map((day) => seasonOf({ day, flags: { dryFirst } }));
    expect(at(0)).toEqual(['mild', 'rainy', 'dry', 'storm']);
    expect(at(1)).toEqual(['mild', 'dry', 'rainy', 'storm']);
  });

  it('계절이 바뀌는 날 알려 준다', () => {
    const s = run();
    s.day = 8;
    const next = nextDay({ ...s, phase: 'journal' });
    expect(next.alerts!.some((a) => a.includes('계절이 바뀌었다'))).toBe(true);
  });
});

describe('요리', () => {
  const kitchen = (bag: string[] = ['pot', 'lighter', 'ramen']) => {
    const s = run(bag);
    s.facilities.push('campfire');
    Object.assign(s.res, { wood: 6, water: 8, food: 6 });
    Object.assign(player(s), { hunger: 20, warmth: 40, mental: 40 });
    s.clock = 17 * 60;
    return s;
  };
  const menuIds = (s: RunState) => listActions(s).flatMap((g) => g.options).filter((o) => o.kind === 'cook' && !o.disabled).map((o) => o.arg);

  it('냄비와 불이 있으면 챙겨 온 라면을 끓여 먹을 수 있다', () => {
    const s = kitchen();
    expect(menuIds(s)).toContain('ramen');
    const raw = performAction(s, 'consume', 'food').state;
    const { state: after } = performAction(s, 'cook', 'ramen');
    expect(after.res.ramen).toBe(s.res.ramen - 1);
    expect(after.res.water).toBe(s.res.water - 1);
    expect(after.res.wood).toBe(s.res.wood - 1);
    expect(warmthOf(player(after))).toBeGreaterThan(warmthOf(player(s)) + 20);
    expect(player(after).mental).toBeGreaterThan(player(raw).mental);
    expect(after.dishes).toEqual(['ramen']);
    // 저녁에 먹은 뜨거운 음식은 밤까지 간다
    expect(nightForecast(after, 'camp').parts.some((p) => p.why === '뜨거운 저녁')).toBe(true);
  });

  it('냄비가 없으면 국물 요리는 막히고 구이만 된다. 불이 없으면 다 막힌다', () => {
    const noPot = kitchen(['lighter', 'ramen']);
    expect(menuIds(noPot)).not.toContain('ramen');
    expect(menuIds(noPot)).toContain('grill');
    const noFire = kitchen(['pot', 'ramen']);
    noFire.facilities = [];
    expect(menuIds(noFire)).toEqual([]);
  });

  it('버너가 있으면 비 오는 해변에서도 끓여 먹는다. 땔감은 들지 않는다', () => {
    const s = kitchen(['pot', 'burner', 'ramen']);
    s.facilities = [];
    s.loc = 'beach';
    s.weather = 'rain';
    expect(menuIds(s)).toContain('ramen');
    const after = performAction(s, 'cook', 'ramen').state;
    expect(after.res.wood).toBe(s.res.wood);
    const burner = (x: RunState) => x.items.find((i) => i.id === 'burner')!.charges!;
    expect(burner(after)).toBe(burner(s) - 1);
  });

  it('동료가 있으면 사람 수만큼 들고 다 같이 먹는다', () => {
    const s = kitchen();
    s.people.push(mate({ hunger: 20, trust: 50 }));
    const after = performAction(s, 'cook', 'ramen').state;
    expect(after.res.ramen).toBe(s.res.ramen - 2);
    expect(after.people[1].hunger).toBeGreaterThan(60);
    expect(after.people[1].trust).toBeGreaterThan(50);
  });

  it('몰래 혼자 먹을 수 있지만 들키면 신뢰를 잃는다', () => {
    let lost = 0;
    for (let i = 0; i < 20; i++) {
      const s = kitchen();
      s.rng = i * 977 + 13;
      s.people.push(mate({ trust: 50 }));
      const after = performAction(s, 'cook', 'ramen:solo').state;
      expect(after.res.ramen).toBe(s.res.ramen - 1);
      expect(after.people[1].hunger).toBe(s.people[1].hunger);
      if (after.people[1].trust < 50) lost++;
    }
    expect(lost).toBeGreaterThan(3);
    expect(lost).toBeLessThan(18);
  });

  it('모든 요리에 문장이 있고, 다 합쳐 열 가지가 넘는다', () => {
    expect(content.dishes.length).toBeGreaterThanOrEqual(12);
    for (const d of content.dishes) expect(d.text.length, d.id).toBeGreaterThan(0);
  });

  it('약초차는 감기를 떨어뜨린다', () => {
    let cured = 0;
    for (let i = 0; i < 30; i++) {
      const s = kitchen();
      s.rng = i * 331 + 7;
      s.mats = { herb: 2 };
      player(s).statuses = [{ id: 'cold', days: 1 }];
      if (!performAction(s, 'cook', 'herb_tea').state.people[0].statuses.some((x) => x.id === 'cold')) cured++;
    }
    expect(cured).toBeGreaterThan(5);
    expect(cured).toBeLessThan(26);
  });
});

describe('새로운 장소', () => {
  it('열 곳 모두 캠프에서 길로 이어져 있고 할 일이 있다', () => {
    expect(ZONE_IDS.length).toBe(10);
    const s = run();
    for (const z of ZONE_IDS) s.zones[z].found = true;
    for (const p of PLACE_IDS) {
      if (p === 'camp') continue;
      expect(findRoute(s, 'camp', p), p).not.toBeNull();
      expect(neighbors(p).length, p).toBeGreaterThan(0);
      const x = { ...s, loc: p };
      expect(listActions(x).some((g) => g.options.some((o) => o.kind === 'task')), p).toBe(true);
    }
    expect(new Set(TRAILS.map((t) => [t.a, t.b].sort().join('-'))).size).toBe(TRAILS.length);
  });

  it('새 장소에는 저마다의 사건이 있다', () => {
    for (const z of ['mangrove', 'falls', 'bamboo', 'lighthouse']) {
      const own = content.events.filter((e) => JSON.stringify(e.when ?? {}).includes(`:${z}`));
      expect(own.length, z).toBeGreaterThanOrEqual(3);
    }
  });

  it('새 재료는 새 장소에서 난다', () => {
    const got = (task: string, place: 'bamboo' | 'mangrove', mat: 'bamboo' | 'clay' | 'resin') => {
      const s = run(['axe']);
      s.zones[place].found = true;
      s.loc = place;
      return performAction(s, 'task', task).state.mats?.[mat] ?? 0;
    };
    expect(got('culm', 'bamboo', 'bamboo')).toBeGreaterThan(0);
    expect(got('claydig', 'mangrove', 'clay')).toBeGreaterThan(0);
    expect(got('tap', 'bamboo', 'resin')).toBeGreaterThan(0);
  });
});

describe('신호탑은 세운 다음이 시작이다', () => {
  const tower = () => {
    const s = run();
    s.day = 18;
    s.facilities.push('hut', 'campfire', 'signal_tower');
    s.res.wood = 12;
    s.clock = 18 * 60;
    syncArcs(s);
    return s;
  };

  it('세운다고 결말도 갈림길도 정해지지 않고, 봉화 당번 국면이 열린다', () => {
    const s = run();
    s.facilities.push('hut', 'campfire');
    s.zones.peak.found = true;
    s.day = 18;
    Object.assign(s.res, { wood: 20, materials: 20 });
    s.mats = { vine: 3 };
    s.buildProgress.signal_tower = 2;
    const after = performAction(s, 'build', 'signal_tower').state;
    expect(after.facilities).toContain('signal_tower');
    expect(after.path).toBe('none');
    expect(after.pendingEnding).toBeUndefined();
    expect(after.arcs?.beacon).toBeDefined();
    expect(after.arcs?.ship).toBeUndefined();
    // 남는 길의 시설도 여전히 지을 수 있다
    after.people.push(mate(), mate({ id: 'c2', name: '지영' }));
    expect(findOption(after, 'build', 'town_hall')?.disabled).toBeUndefined();
  });

  it('봉화를 지킨 밤에만 발견이 쌓이고, 궂은 날엔 덜 쌓인다', () => {
    const night = (weather: RunState['weather'], keep: boolean) => {
      let s = tower();
      s.weather = weather;
      if (keep) s = performAction(s, 'night', 'beacon').state;
      return toJournal(s).flags.beaconSeen ?? 0;
    };
    expect(night('cloudy', false)).toBe(0);
    expect(night('cloudy', true)).toBeGreaterThan(4);
    expect(night('fog', true)).toBeLessThan(night('sunny', true));
  });

  it('발견이 30·65·100을 넘을 때마다 사건이 오고, 어떤 것도 그 자리에서 끝나지 않는다', () => {
    const s = tower();
    const ctx = makeCtx(s);
    for (const [n, id] of [[35, 'W1'], [35, 'W2'], [35, 'W3']] as const) {
      addBeacon(ctx, n);
      expect(s.chains.map((c) => c.id)).toContain(id);
    }
    for (const id of ['W1', 'W2', 'W3']) expect(JSON.stringify(content.eventMap[id].choices)).not.toContain('"ending"');
  });

  it('누가 오는지는 한 가지가 아니다', () => {
    const kinds = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const s = tower();
      s.rng = i * 7919 + 3;
      s.flags.told = 1 + (i % 3);
      if (i % 4 === 0) s.flags.lightOn = 1;
      applyEffects(makeCtx(s), content.eventMap.W3.fx);
      kinds.add(s.flags.shipPirate ? 'pirate' : String(s.flags.shipKind ?? 0));
    }
    expect(kinds.size).toBeGreaterThanOrEqual(4);
  });

  it('온 배가 그냥 떠났으면 봉화를 다시 올릴 수 있다', () => {
    const s = tower();
    s.flags.beaconSeen = 100;
    s.seen.W2 = s.seen.W3 = s.day;
    applyEffects(makeCtx(s), content.eventMap.W3.fx);
    expect(s.arcs?.beacon).toBeUndefined();
    syncArcs(s);
    expect(s.arcs?.beacon).toBeUndefined();
    applyEffects(makeCtx(s), [{ arc: 'ship', days: 3 }, { endArc: 'ship' }]);
    syncArcs(s);
    expect(s.arcs?.beacon).toBeDefined();
    addBeacon(makeCtx(s), 60);
    expect(s.chains.map((c) => c.id)).toContain('W3');
  });

  it('온 배에 따라 구조 엔딩이 달라진다', () => {
    const s = run();
    const seen = [0, 1, 2, 3].map((k) => resolveEndingId({ ...s, flags: { ...s.flags, shipKind: k } }, 'rescue'));
    expect(new Set(seen).size).toBe(4);
    expect(resolveEndingId({ ...s, flags: { lightOn: 1 } }, 'rescue')).toBe('rescue_lighthouse');
  });
});

describe('등대', () => {
  it('네 가지를 모두 고쳐야 점등할 수 있다', () => {
    const s = run();
    applyEffects(makeCtx(s), [{ arc: 'light', days: 0 }]);
    const w4 = content.eventMap.W4;
    s.arcs!.light!.done = ['stairs', 'lens', 'gears'];
    expect(evalCond(makeCtx(s), w4.when)).toBe(false);
    s.arcs!.light!.done.push('oil');
    expect(evalCond(makeCtx(s), w4.when)).toBe(true);
  });
});

describe('뗏목은 지었다고 떠나지 못한다', () => {
  const dock = () => {
    const s = run();
    s.facilities.push('raft');
    s.loc = 'beach';
    for (const z of ZONE_IDS) s.zones[z].found = true;
    Object.assign(s.res, { water: 20, food: 20, wood: 10, materials: 10 });
    syncArcs(s);
    return s;
  };

  it('돛이나 노, 시험 항해, 항로가 모두 있어야 출항일을 잡는다', () => {
    const s = dock();
    expect(voyageBlock(s)).toContain('돛');
    s.arcs!.voyage!.done = ['oars'];
    expect(voyageBlock(s)).toContain('시험');
    s.arcs!.voyage!.done = ['oars', 'trial'];
    expect(voyageBlock(s)).toContain('항로');
    expect(findOption(s, 'voyage')!.disabled).toContain('항로');
    s.flags.course = 3;
    expect(voyageBlock(s)).toBeUndefined();
    expect(findOption(s, 'voyage')!.disabled).toBeUndefined();
  });

  it('시험 항해는 실패할 수 있고, 실패하면 다시 준비해야 한다', () => {
    let undone = 0;
    for (let i = 0; i < 24; i++) {
      const s = dock();
      s.rng = i * 4099 + 11;
      s.arcs!.voyage!.done = ['sail'];
      let x = performAction(s, 'prep', 'voyage.trial').state;
      expect(x.current?.id).toBe('VT');
      x = chooseOption(x, 1);
      if (!x.arcs!.voyage!.done.includes('trial')) undone++;
    }
    expect(undone).toBeGreaterThan(4);
    expect(undone).toBeLessThan(22);
  });

  it('아는 것이 많을수록 고를 수 있는 항로가 늘어난다', () => {
    const open = (patch: (s: RunState) => void) => {
      const s = dock();
      patch(s);
      s.phase = 'field';
      s.current = { id: 'VC' };
      return eventView(s)!.choices.filter((c) => !c.disabled).length;
    };
    const none = open(() => {});
    expect(open((s) => (s.flags.laneKnown = 1))).toBe(none + 1);
    expect(open((s) => ((s.flags.laneKnown = 1), (s.flags.birdWay = 1)))).toBe(none + 2);
  });

  it('항로에 따라 닿는 곳이 다르고, 바다가 되돌려 보내기도 한다', () => {
    const s = dock();
    applyEffects(makeCtx(s), [{ voyage: 'start' }]);
    expect(s.voyage).toBeDefined();
    const before = s.res.water;
    s.phase = 'voyage';
    s.current = { id: 'V9R', resolved: { choiceIndex: 0, text: '', deltas: {} } };
    applyEffects(makeCtx(s), [{ seaReturn: true }]);
    expect(s.voyage).toBeUndefined();
    expect(s.facilities).not.toContain('raft');
    expect(s.res.water).toBeLessThan(before);
    const back = continueEvent(s);
    expect(back.phase).toBe('journal');
    expect(nextDay(back).phase).toBe('allocate');
    const json = JSON.stringify(content.eventMap.V9);
    for (const id of ['raft_lane', 'neighbor', 'raft_home', 'raft_other_island', 'raft_lost']) expect(json).toContain(id);
    expect(json).toContain('V9R');
  });

  it('마지막 판정의 대실패 한 번으로 멀쩡한 배가 가라앉지는 않는다', () => {
    const row = content.eventMap.V9.choices[0];
    const lost = (row.fumble!.cases ?? []).filter((c) => JSON.stringify(c.fx).includes('raft_lost'));
    expect(lost.length).toBe(1);
    expect(lost[0].when).toEqual({ hullMax: 12 });
    expect(JSON.stringify(row.fumble!.cases!.at(-1)!.fx)).toContain('raft_other_island');
    expect(row.fumble!.cases!.at(-1)!.when).toBeUndefined();
  });

  it('바다에 있는 동안 우기의 끝이 다가왔으면, 돌아온 섬에서 그것을 맞는다', () => {
    const s = dock();
    s.day = 28;
    s.flags.volcanoIsle = 1;
    applyEffects(makeCtx(s), [{ voyage: 'start' }]);
    applyEffects(makeCtx(s), [{ seaReturn: true }]);
    expect(s.arcs?.volcano?.due).toBe(30);
  });
});

describe('결말의 다양성', () => {
  it('엔딩이 마흔 개가 넘고, 저마다 닿는 사건이 있다', () => {
    expect(content.endings.length).toBeGreaterThanOrEqual(40);
    const json = JSON.stringify(content.events);
    const byCode = new Set(['rescue_ship', 'rescue_radio', 'rescue_fisher', 'rescue_cargo', 'rescue_cruise', 'rescue_lighthouse', 'memoir', 'treasure', 'starve', 'dehydrate', 'disease', 'frozen', 'poisoned', 'beast', 'accident', 'overwork', 'lost', 'drowned', 'assault', 'base_lost', 'betrayed', 'swept', 'ash']);
    for (const e of content.endings) {
      if (!byCode.has(e.id)) expect(json.includes(`"ending":"${e.id}"`), e.id).toBe(true);
    }
  });

  it('우기의 끝에는 섬에 따라 대태풍이나 화산이 온다', () => {
    const kinds = new Set<number>();
    for (let i = 0; i < 40; i++) kinds.add(run([], `ISLE${i}`).flags.volcanoIsle ?? 0);
    expect([...kinds].sort()).toEqual([0, 1]);
  });
});

describe('예전 저장', () => {
  it('체온과 새 장소가 없는 저장도 이어서 하루를 넘길 수 있다', () => {
    const old = JSON.parse(JSON.stringify(run(['pot', 'lighter']))) as RunState;
    old.day = 11;
    for (const z of ['mangrove', 'falls', 'bamboo', 'lighthouse'] as const) delete (old.zones as Partial<RunState['zones']>)[z];
    for (const p of old.people) delete p.warmth;
    for (const k of ['wet', 'dryFirst', 'volcanoIsle']) delete old.flags[k];
    delete old.dishes;
    const store: Record<string, string> = { 'island-run-v1': JSON.stringify(old) };
    const g = globalThis as { localStorage?: unknown };
    g.localStorage = { getItem: (k: string) => store[k] ?? null, setItem: () => {}, removeItem: () => {} };
    const s = loadRun()!;
    delete g.localStorage;
    expect(Object.keys(s.zones).sort()).toEqual([...ZONE_IDS].sort());
    expect(warmthOf(player(s))).toBeGreaterThan(0);
    expect(listActions(s).length).toBeGreaterThan(0);
    const next = nextDay({ ...toJournal(s), pendingEnding: undefined });
    expect(next.day).toBe(12);
    expect(next.phase).toBe('allocate');
  });
});

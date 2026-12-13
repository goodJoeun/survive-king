/**
 * 난이도 규칙: 과로, 거듭 쉬기, 지붕 없는 밤, 야위어 가는 섬.
 */
import { describe, expect, it } from 'vitest';
import { FATIGUE_LIMIT, harvestRatio, listActions, overworkDamage, passTime, performAction, restScale } from '../src/survival/actions';
import { nightForecast } from '../src/survival/climate';
import { applyAllocation, chooseOption, continueEvent, createRun, endActions, eventView, nextDay } from '../src/survival/engine';
import { applyEffects, computeChance, makeCtx } from '../src/survival/rules';
import { DIFFICULTY, DIFFICULTY_NAME, RULES, bal, byDay, player, type RunState } from '../src/survival/state';

function run(bag: string[] = [], seed = 'DIFF'): RunState {
  const s = createRun({ seed, job: 'chef', difficulty: 'normal', bag, lostItems: [], drifted: false, prepTimeLeft: 0 });
  s.current = null;
  s.morningQueue = [];
  s.phase = 'actions';
  s.weather = 'cloudy';
  delete s.flags.wxAt;
  return s;
}

/** 저녁 사건을 넘기고 일지까지 */
function toJournal(s: RunState): RunState {
  let x = endActions({ ...s, clock: s.dayEnd });
  for (let i = 0; i < 30 && x.phase === 'evening'; i++) {
    x = x.current!.resolved ? continueEvent(x) : chooseOption(x, eventView(x)!.choices.find((c) => !c.disabled)!.index);
  }
  return x;
}

describe('과로', () => {
  it('여덟 시간까지는 괜찮고, 넘긴 뒤 처음엔 조금, 무리할수록 크게 깎인다', () => {
    expect(overworkDamage(0, FATIGUE_LIMIT)).toBe(0);
    expect(overworkDamage(FATIGUE_LIMIT, FATIGUE_LIMIT + 59)).toBe(0);
    expect(overworkDamage(FATIGUE_LIMIT, FATIGUE_LIMIT + 60)).toBe(1);
    expect(overworkDamage(FATIGUE_LIMIT, FATIGUE_LIMIT + 120)).toBe(2);
    expect(overworkDamage(FATIGUE_LIMIT, FATIGUE_LIMIT + 240)).toBe(6);
    expect(overworkDamage(FATIGUE_LIMIT, FATIGUE_LIMIT + 360)).toBe(12);
  });

  it('체력이 깎이기 전에 미리 알려 준다', () => {
    const ctx = makeCtx(run());
    ctx.s.flags.workMin = FATIGUE_LIMIT * 0.75;
    const hp = player(ctx.s).health;
    passTime(ctx, 60, 1);
    expect(ctx.notes.some((n) => n.includes('슬슬 지친다'))).toBe(true);
    passTime(ctx, 90, 1);
    expect(ctx.notes.some((n) => n.includes('천근만근'))).toBe(true);
    expect(player(ctx.s).health).toBe(hp);
    passTime(ctx, 120, 1);
    expect(player(ctx.s).health).toBeLessThan(hp);
  });

  it('선택지에 과로로 깎일 체력이 미리 적혀 있고, 실제로 그만큼 깎인다', () => {
    const s = run();
    s.loc = 'beach';
    s.clock = 8 * 60;
    s.flags.workMin = FATIGUE_LIMIT + 30;
    const o = listActions(s).flatMap((g) => g.options).find((x) => x.arg === 'shellfish')!;
    expect(o.strain).toBe(2);
    const after = performAction(s, 'task', 'shellfish').state;
    expect(player(s).health - player(after).health).toBe(2);
    // 가벼운 일에는 붙지 않는다
    expect(listActions(s).flatMap((g) => g.options).find((x) => x.arg === 'shade')!.strain).toBeUndefined();
  });
});

describe('거듭 쉬기', () => {
  it('같은 날 여러 번 쉬면 회복이 줄고, 다음 날 돌아온다', () => {
    let s = run();
    s.clock = 7 * 60;
    player(s).health = 20;
    const gains: number[] = [];
    for (let i = 0; i < 4; i++) {
      const before = player(s).health;
      s = performAction({ ...s, clock: 7 * 60 }, 'rest', 'long').state;
      gains.push(player(s).health - before);
    }
    expect(gains[0]).toBe(bal(s).restHeal);
    for (let i = 1; i < gains.length; i++) expect(gains[i]).toBeLessThan(gains[i - 1]);
    s = nextDay({ ...s, phase: 'journal', pendingEnding: undefined });
    expect(restScale(s)).toBe(1);
  });
});

describe('추운 밤', () => {
  const hit = (patch: (s: RunState) => void, bag: string[] = []) => {
    const s = run(bag);
    s.day = 5;
    s.page.day = 5;
    s.flags.firstCold = 1;
    patch(s);
    const line = toJournal(s).page.lines.map((l) => l.text).find((l) => l.includes('온기'));
    return line ? Number(/체력 -(\d+)/.exec(line)![1]) : 0;
  };

  it('지붕도 불도 없으면 깎이고, 집을 지으면 괜찮다', () => {
    expect(hit((s) => (s.weather = 'rain'))).toBeGreaterThan(0);
    expect(hit((s) => ((s.weather = 'rain'), s.facilities.push('shelter')))).toBe(0);
    expect(hit((s) => ((s.weather = 'rain'), s.facilities.push('hut')))).toBe(0);
  });

  it('비 오는 밤은 마른 밤보다, 어려움은 쉬움보다 춥다', () => {
    const warm = (w: RunState['weather'], d: RunState['difficulty'] = 'normal') => nightForecast({ ...run(), weather: w, difficulty: d }, 'camp').warm;
    expect(warm('rain')).toBeLessThan(warm('cloudy'));
    expect(warm('storm')).toBeLessThan(warm('rain'));
    expect(warm('cloudy', 'hard')).toBeLessThan(warm('cloudy', 'easy'));
  });

  it('추운 밤이 될 것 같으면 아침에 미리 알려 준다', () => {
    const s = run();
    s.day = 2;
    s.forcedWeather = 'rain';
    const next = nextDay({ ...s, phase: 'journal' });
    expect(next.alerts!.some((a) => a.includes('온기'))).toBe(true);
  });
});

describe('야위어 가는 섬', () => {
  it('날이 갈수록 채집한 곳이 느리게 차고, 그날 알림이 뜬다', () => {
    const morning = (day: number) => {
      const s = run();
      s.day = day - 1;
      s.forcedWeather = 'cloudy';
      s.flags.hv_beach = 4;
      return nextDay({ ...s, phase: 'journal' });
    };
    const [first, second] = RULES.normal.harvestLate.map(([d]) => d);
    expect(harvestRatio(morning(first), 'beach')).toBeLessThan(harvestRatio(morning(5), 'beach'));
    expect(harvestRatio(morning(second), 'beach')).toBeLessThan(harvestRatio(morning(first), 'beach'));
    expect(morning(first).alerts!.some((a) => a.includes('야위어'))).toBe(true);
  });
});

describe('난이도별 섬 규칙', () => {
  const D = ['easy', 'normal', 'hard', 'survivalist'] as const;
  const at = (difficulty: (typeof D)[number], patch: (s: RunState) => void = () => {}) => {
    const s = run();
    s.difficulty = difficulty;
    patch(s);
    return s;
  };

  it('어려울수록 물·식량이 빨리 줄고, 구역이 느리게 찬다', () => {
    const [e, n, h, x] = D.map((d) => RULES[d]);
    for (const k of ['thirstDrain', 'hungerDrain'] as const) {
      expect(n[k]).toBeGreaterThan(e[k]);
      expect(h[k]).toBeGreaterThan(n[k]);
      expect(x[k]).toBeGreaterThan(h[k]);
    }
    // 물은 낮에 일할 때도 더 들고, 한 몫의 효과도 작다
    for (const effort of [0, 1, 2]) expect(x.thirstPerHour[effort]).toBeGreaterThan(h.thirstPerHour[effort]);
    expect(x.waterRestore).toBeLessThan(h.waterRestore);
    expect(n.harvestRegrow).toBeLessThan(e.harvestRegrow);
    expect(h.harvestRegrow).toBeLessThan(n.harvestRegrow);
    expect(x.harvestRegrow).toBeLessThan(h.harvestRegrow);
    const night = D.map((d) => {
      const s = at(d, (x) => ((x.day = 5), (x.page.day = 5), (player(x).thirst = 90)));
      return player(toJournal(s)).thirst;
    });
    expect(night[0]).toBeGreaterThan(night[2]);
  });

  it('쉬움은 날이 가도 사건이 더 아파지지 않고, 어려움은 점점 크게 다친다', () => {
    const hurt = (difficulty: (typeof D)[number], day: number) => {
      const s = at(difficulty, (x) => ((x.day = day), (player(x).health = 100)));
      const ctx = makeCtx(s);
      applyEffects(ctx, [{ hp: -10 }]);
      return 100 - player(s).health;
    };
    expect(hurt('easy', 25)).toBe(10);
    expect(hurt('hard', 1)).toBe(10);
    for (const day of [12, 25]) expect(hurt('hard', day)).toBe(Math.round(10 * byDay(RULES.hard.eventHarm, day, 1)));
    expect(hurt('hard', 25)).toBeGreaterThan(hurt('hard', 12));
    expect(hurt('normal', 25)).toBeGreaterThan(hurt('normal', 1));
    // 생존 전문가는 첫날부터 더 아프고, 어느 날이든 어려움보다 아프다
    expect(hurt('survivalist', 1)).toBeGreaterThan(10);
    for (const day of [1, 5, 12, 25]) expect(hurt('survivalist', day), `${day}일째`).toBeGreaterThan(hurt('hard', day));
  });

  it('날이 가면 운이 아닌 판정이 어려워진다 (운 판정은 그대로)', () => {
    const chance = (difficulty: (typeof D)[number], day: number, kind: 'normal' | 'luck') =>
      computeChance(makeCtx(at(difficulty, (x) => (x.day = day))), { base: 60, kind }).chance;
    expect(chance('easy', 25, 'normal')).toBe(chance('easy', 1, 'normal'));
    expect(chance('hard', 25, 'normal')).toBeLessThan(chance('hard', 1, 'normal'));
    expect(chance('hard', 25, 'luck')).toBe(chance('hard', 1, 'luck'));
  });

  it('밤사이 회복(자연·쉼터·오두막)이 난이도를 따른다', () => {
    /** 저녁 사건 없이 밤만 보내고 주인공과 동료가 회복한 체력 */
    const healed = (difficulty: (typeof D)[number], facility: 'hut' | 'shelter') => {
      const s = at(difficulty, (x) => {
        x.facilities.push(facility);
        Object.assign(player(x), { health: 40, hunger: 95, thirst: 95, mental: 60, statuses: [] });
        x.people.push({ ...player(x), id: 'c1', name: '민수', isPlayer: false, trait: 'diligent', trust: 60 });
        x.phase = 'evening';
        x.eveningQueue = [];
        x.current = { id: 'H8', resolved: { choiceIndex: 0, text: '', deltas: {} } };
      });
      const after = continueEvent(s);
      expect(after.phase).toBe('journal');
      return after.people.map((p) => p.health - 40);
    };
    for (const d of D) {
      expect(healed(d, 'hut'), `${d} 오두막`).toEqual([RULES[d].naturalHeal + RULES[d].hutHeal, RULES[d].naturalHeal + RULES[d].hutHeal]);
      expect(healed(d, 'shelter'), `${d} 쉼터`).toEqual([RULES[d].naturalHeal + RULES[d].shelterHeal, RULES[d].naturalHeal + RULES[d].shelterHeal]);
    }
    expect(healed('hard', 'hut')[0]).toBeLessThan(healed('easy', 'hut')[0]);
    expect(healed('survivalist', 'hut')[0]).toBeLessThan(healed('hard', 'hut')[0]);
  });

  it('증류와 물 마시기: 선택지에 적힌 값 그대로 얻는다', () => {
    for (const d of D) {
      const s = at(d, (x) => {
        x.facilities.push('campfire');
        x.items.push({ uid: 99, id: 'pot', fromBag: true });
        Object.assign(x.res, { wood: 5, water: 5 });
        x.loc = 'camp';
        x.clock = 8 * 60;
        x.flags.accT = 0;
        player(x).thirst = 30;
      });
      const label = (kind: string, arg?: string) => listActions(s).flatMap((g) => g.options).find((o) => o.kind === kind && o.arg === arg)!.desc;
      expect(label('distill'), d).toContain(`물 ${RULES[d].distillWater}`);
      expect(performAction(s, 'distill').state.res.water - 5, `${d} 증류`).toBe(RULES[d].distillWater);
      expect(label('consume', 'water'), d).toContain(`수분 +${RULES[d].waterRestore} `);
      expect(player(performAction(s, 'consume', 'water').state).thirst - 30, `${d} 마시기`).toBe(RULES[d].waterRestore);
    }
  });

  it('아침 배급의 물도 난이도를 따른다', () => {
    for (const d of D) {
      const s = at(d, (x) => {
        x.phase = 'allocate';
        x.res.water = 5;
        player(x).thirst = 10;
      });
      expect(player(applyAllocation(s, { food: {}, water: { p: 2 } })).thirst - 10, d).toBe(2 * RULES[d].waterRestore);
    }
  });

  it('난이도가 바꾸는 값은 어디서도 쉬움 값(BALANCE)을 직접 읽지 않는다', () => {
    const files = import.meta.glob('../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    expect(Object.keys(files).length).toBeGreaterThan(20);
    const keys = [...new Set(D.flatMap((d) => Object.keys(DIFFICULTY[d])))];
    expect(keys).toContain('hutHeal');
    const found: string[] = [];
    for (const [file, raw] of Object.entries(files)) {
      const code = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      for (const k of keys) {
        // '쉬움 대비 몇 배'를 구하는 나눗셈은 괜찮다
        for (const m of code.matchAll(new RegExp(`.*BALANCE\\.${k}\\b.*`, 'g'))) if (!m[0].includes(`/ BALANCE.${k}`)) found.push(`${file}: ${m[0].trim()}`);
      }
    }
    expect(found, '쉬움 값을 직접 읽는 곳 — bal(s) 를 쓴다').toEqual([]);
  });

  it('난이도마다 이름이 있고, 옛 저장의 모르는 값은 보통으로 본다', () => {
    for (const d of D) expect(DIFFICULTY_NAME[d]).toBeTruthy();
    expect(bal({ difficulty: 'nope' as never })).toBe(RULES.normal);
  });
});

describe('고갈은 모든 공급원에 걸린다', () => {
  it('샘물·물방울·칼·낚시도 많이 훑으면 준다', () => {
    const sum = (task: string, place: 'jungle' | 'cave' | 'palm', hv: number, bag: string[], key: 'water') => {
      let n = 0;
      for (let i = 0; i < 40; i++) {
        const s = run(bag, `HV${i}`);
        s.zones[place].found = true;
        s.zones[place].rich = 1;
        s.loc = place;
        s.clock = 8 * 60;
        s.flags.spring = 1;
        s.flags[`hv_${place}`] = hv;
        const before = s.res[key];
        n += performAction(s, 'task', task).state.res[key] - before;
      }
      return n;
    };
    expect(sum('spring', 'jungle', 3, [], 'water')).toBeLessThan(sum('spring', 'jungle', 0, [], 'water'));
    expect(sum('drip', 'cave', 3, ['pot'], 'water')).toBeLessThan(sum('drip', 'cave', 0, ['pot'], 'water'));
    expect(sum('coconut', 'palm', 3, ['knife'], 'water')).toBeLessThan(sum('coconut', 'palm', 0, ['knife'], 'water'));
    const fish = (hv: number) => {
      let n = 0;
      for (let i = 0; i < 60; i++) {
        const s = run(['fishing_rod'], `FISH${i}`);
        s.loc = 'beach';
        s.clock = 12 * 60;
        s.flags.hv_beach = hv;
        n += performAction(s, 'fish').state.res.food - s.res.food;
      }
      return n;
    };
    expect(fish(3)).toBeLessThan(fish(0));
  });
});

/**
 * 위기(U): 아침에 조짐이 보이고 그날 저녁 벌어진다. 그리고 무엇 때문에 죽었는지에 따라 엔딩이 갈린다.
 */
import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import { HURT_KINDS } from '../src/content/types';
import { FATIGUE_LIMIT, passTime } from '../src/survival/actions';
import { checkDeath, chooseOption, continueEvent, createRun, endActions, eventView, nextDay } from '../src/survival/engine';
import { changeGauge, makeCtx } from '../src/survival/rules';
import { RULES, byDay, player, type RunState } from '../src/survival/state';

const CRISES = content.events.filter((e) => e.cat === 'U');

function run(seed = 'CRISIS', difficulty: 'easy' | 'normal' | 'hard' | 'survivalist' = 'hard'): RunState {
  const s = createRun({ seed, job: 'chef', difficulty, bag: [], lostItems: [], drifted: false, prepTimeLeft: 0 });
  s.current = null;
  s.morningQueue = [];
  s.eveningQueue = [];
  s.phase = 'actions';
  s.weather = 'cloudy';
  s.flags.firstCold = 1;
  delete s.flags.wxAt;
  return s;
}

/** day 일째 아침을 맞는다 */
function morning(day: number, seed: string, difficulty: 'easy' | 'normal' | 'hard' | 'survivalist' = 'hard', patch: (s: RunState) => void = () => {}): RunState {
  const s = run(seed, difficulty);
  s.day = day - 1;
  patch(s);
  return nextDay({ ...s, phase: 'journal' });
}

/** 저녁 사건을 아무 선택지나 골라 끝까지 넘기고, 본 사건을 돌려준다 */
function playEvening(x: RunState): { x: RunState; seen: string[] } {
  const seen: string[] = [];
  for (let i = 0; i < 40 && x.phase === 'evening' && x.current; i++) {
    if (!x.current.resolved) seen.push(x.current.id);
    x = x.current.resolved ? continueEvent(x) : chooseOption(x, eventView(x)!.choices.find((c) => !c.disabled)!.index);
  }
  return { x, seen };
}

describe('위기 카드', () => {
  it('조짐과 원인이 있고, 준비하지 못해도 고를 수 있는 길과 준비한 사람의 길이 있다', () => {
    expect(CRISES.length).toBeGreaterThanOrEqual(10);
    for (const ev of CRISES) {
      expect(ev.omen, ev.id).toBeTruthy();
      expect(ev.harm, ev.id).toBeTruthy();
      expect(ev.trigger, ev.id).toBeFalsy();
      expect(ev.priority, ev.id).toBeFalsy();
      expect(ev.repeat, ev.id).toBeGreaterThan(0);
      expect(ev.choices.some((c) => !c.need && !c.cost), `${ev.id}: 맨손으로 고를 길`).toBe(true);
      expect(ev.choices.some((c) => c.need || c.cost), `${ev.id}: 준비한 사람의 길`).toBe(true);
    }
  });

  it('사인이 한쪽에 몰리지 않게 원인이 네 가지 이상이다', () => {
    expect(new Set(CRISES.map((e) => e.harm)).size).toBeGreaterThanOrEqual(4);
  });

  it('조짐은 위기 카드에만 있다', () => {
    for (const ev of content.events) if (ev.cat !== 'U') expect(ev.omen, ev.id).toBeUndefined();
  });
});

describe('조짐 → 그날 저녁', () => {
  const found = () => {
    for (let i = 0; i < 80; i++) {
      const s = morning(16, `OMEN${i}`);
      if (s.crisis) return s;
    }
    throw new Error('위기가 한 번도 예정되지 않았다');
  };

  it('아침에 조짐이 알림으로 뜨고, 그날 저녁 벌어진다', () => {
    const s = found();
    const id = s.crisis!;
    expect(s.alerts!.some((a) => a.startsWith('🌘 조짐'))).toBe(true);
    const { x, seen } = playEvening(endActions({ ...s, phase: 'actions', morningQueue: [], current: null, clock: s.dayEnd, loc: 'camp' }));
    if (!x.pendingEnding || seen.includes(id)) expect(seen).toContain(id);
    expect(x.crisis).toBeUndefined();
  });

  it('저녁에 조건이 깨졌으면 (캠프를 비웠으면) 조짐만 남기고 지나간다', () => {
    const s = run();
    s.day = 16;
    s.crisis = 'U1';
    s.bed = 'cave';
    s.loc = 'cave';
    const x = endActions({ ...s, clock: s.dayEnd });
    expect([x.current?.id, ...x.eveningQueue]).not.toContain('U1');
    expect(x.page.lines.some((l) => l.text.includes('조짐은 별일 없이'))).toBe(true);
    expect(x.crisis).toBeUndefined();
  });

  it('무작위 사건으로는 나오지 않는다 (예정된 것만)', () => {
    for (let i = 0; i < 60; i++) {
      const s = run(`RAND${i}`);
      s.day = 20;
      const x = endActions({ ...s, clock: s.dayEnd });
      for (const id of [x.current?.id, ...x.eveningQueue, ...x.morningQueue]) if (id) expect(content.eventMap[id].cat, id).not.toBe('U');
    }
  });

  it('위기는 그날의 사건 수를 줄이지 않는다', () => {
    const count = (crisis: string | undefined) => {
      let n = 0;
      for (let i = 0; i < 40; i++) {
        const s = run(`BUDGET${i}`);
        s.day = 16;
        s.flags.eventBudget = 2;
        s.crisis = crisis;
        const x = endActions({ ...s, clock: s.dayEnd });
        n += [x.current?.id, ...x.eveningQueue].filter((id) => id && content.eventMap[id].cat !== 'U').length;
      }
      return n;
    };
    expect(count('U1')).toBe(count(undefined));
  });

  it('첫 며칠은 없고, 어려울수록·날이 갈수록 잦다', () => {
    const rate = (d: 'easy' | 'normal' | 'hard' | 'survivalist', day: number) => Array.from({ length: 120 }, (_, i) => morning(day, `RATE${i}`, d)).filter((s) => s.crisis).length;
    for (const d of ['easy', 'normal', 'hard', 'survivalist'] as const) {
      expect(byDay(RULES[d].crisisChance, 2, 1)).toBe(0);
      expect(rate(d, 2)).toBe(0);
      expect(rate(d, 25)).toBeGreaterThan(rate(d, 8) * 0.9);
    }
    // 어느 날이든 어려울수록 잦고, 날이 갈수록 줄지 않는다
    const chance = (d: 'easy' | 'normal' | 'hard' | 'survivalist', day: number) => byDay(RULES[d].crisisChance, day, 0);
    for (let day = 2; day <= 30; day++) {
      expect(chance('survivalist', day), `${day}일째`).toBeGreaterThanOrEqual(chance('hard', day));
      expect(chance('hard', day), `${day}일째`).toBeGreaterThanOrEqual(chance('normal', day));
      expect(chance('normal', day), `${day}일째`).toBeGreaterThanOrEqual(chance('easy', day));
      for (const d of ['easy', 'normal', 'hard', 'survivalist'] as const) expect(chance(d, day)).toBeGreaterThanOrEqual(chance(d, day - 1));
    }
    expect(rate('hard', 22)).toBeGreaterThan(rate('easy', 22));
  });

  it('쉬움·보통은 위기 사이에 쉴 날이 있다', () => {
    for (const d of ['easy', 'normal'] as const) {
      for (let i = 0; i < 40; i++) {
        const s = morning(22, `GAP${i}`, d, (x) => (x.flags.lastCrisis = 21));
        expect(s.crisis).toBeUndefined();
      }
    }
  });
});

describe('위기 선택지의 대가', () => {
  it('판정 없이 확실히 잃는 것은 가진 만큼만 선택지에 보인다', () => {
    const s = run();
    s.day = 4;
    s.phase = 'evening';
    s.current = { id: 'U1' };
    s.res.food = 3;
    s.res.ramen = 0;
    const give = eventView(s)!.choices.find((c) => c.label.includes('식량을 던져'))!;
    expect(give.tags).toEqual(['🍖 식량 -3', '🧠 멘탈 -5']);
    // 실제로도 그만큼 잃는다
    const after = chooseOption(s, give.index);
    expect(after.res.food).toBe(0);
    // 결과가 갈리는 선택지에는 붙지 않는다
    expect(eventView(s)!.choices.find((c) => c.label.includes('나무 위로'))!.tags).toBeUndefined();
  });
});

describe('무엇 때문에 죽었나', () => {
  const die = (patch: (s: RunState) => void) => {
    const s = run();
    s.flags.lastStand = 1; // 고비(R9)는 이미 한 번 넘겼다
    patch(s);
    player(s).health = 0;
    checkDeath(makeCtx(s));
    return s.pendingEnding?.id;
  };

  it('요즘 가장 크게 다친 원인이 엔딩이 되고, 그 엔딩은 모두 있다', () => {
    const got = HURT_KINDS.map((k) => die((s) => (s.hurt = { thirst: 1, [k]: 50 })));
    expect(got).toEqual(['dehydrate', 'starve', 'frozen', 'disease', 'beast', 'accident', 'overwork', 'accident', 'drowned', 'assault']);
    for (const id of got) expect(content.endingMap[id!].grade, id).toBe('dead');
  });

  it('험한 곳에서 다친 채 캠프 밖에서 쓰러지면 탐험 중 실종, 캠프까지 돌아왔으면 한순간', () => {
    const fall = (loc: RunState['loc']) => {
      const s = run();
      s.flags.lastStand = 1;
      s.loc = loc;
      s.bed = undefined;
      player(s).health = 6;
      changeGauge({ ...makeCtx(s), hurtKind: 'wild' }, player(s), 'health', -10);
      checkDeath(makeCtx(s));
      return s.pendingEnding;
    };
    expect(fall('jungle')).toEqual({ id: 'lost', cause: 'lost' });
    expect(fall('camp')).toEqual({ id: 'accident', cause: 'accident' });
  });

  it('탐험·장소 사건의 피해는 험한 곳, 악어와 해파리는 짐승 탓이다', () => {
    expect(content.eventMap.Z2.harm).toBe('beast');
    expect(content.eventMap.C8.harm).toBe('beast');
  });

  it('물에 휩쓸린 피해는 물, 해적과 약탈자에게 맞은 피해는 사람 탓이다', () => {
    for (const id of ['A7', 'Z7', 'U5', 'T2', 'B7']) expect(content.eventMap[id].harm, id).toBe('water');
    for (const id of ['D3', 'U11', 'F1R', 'F8R']) expect(content.eventMap[id].harm, id).toBe('violence');
    const hit = (kind: 'water' | 'violence') => {
      const s = run();
      s.flags.lastStand = 1;
      player(s).health = 6;
      changeGauge({ ...makeCtx(s), hurtKind: kind }, player(s), 'health', -10);
      checkDeath(makeCtx(s));
      return s.pendingEnding?.id;
    };
    expect(hit('water')).toBe('drowned');
    expect(hit('violence')).toBe('assault');
  });

  it('병으로 쓰러졌는데 중독 중이면 마지막 만찬', () => {
    expect(die((s) => ((s.hurt = { illness: 20 }), player(s).statuses.push({ id: 'poisoning', days: 1 })))).toBe('poisoned');
  });

  it('목을 축인 뒤에 쓰러졌으면 며칠 전의 갈증은 사인이 아니다', () => {
    const hungry = (s: RunState) => ((s.hurt = { thirst: 30, hunger: 12, illness: 5 }), (player(s).thirst = 67), (player(s).hunger = 0));
    expect(die(hungry)).toBe('starve');
    // 아직 목이 타는 중이면 그대로 탈수다
    expect(die((s) => (hungry(s), (player(s).thirst = 0)))).toBe('dehydrate');
  });

  it('기록이 없는 옛 저장은 예전처럼 게이지로 정한다', () => {
    expect(die((s) => ((s.hurt = undefined), (player(s).thirst = 0)))).toBe('dehydrate');
    expect(die((s) => ((s.hurt = undefined), (player(s).thirst = 50), (player(s).hunger = 0)))).toBe('starve');
    expect(die((s) => (s.hurt = undefined))).toBe('disease');
  });

  it('사건에서 다치면 그 사건의 원인으로, 과로는 과로로 쌓인다', () => {
    const s = run();
    s.day = 4;
    s.phase = 'evening';
    s.current = { id: 'U1' };
    const c = eventView(s)!.choices.find((x) => x.label.includes('나무 위로'))!;
    let hurt: RunState['hurt'];
    for (let i = 0; i < 60 && !hurt?.beast; i++) hurt = chooseOption({ ...s, rng: i * 7919 }, c.index).hurt;
    expect(hurt!.beast).toBeGreaterThan(0);
    const ctx = makeCtx(run());
    ctx.s.flags.workMin = FATIGUE_LIMIT;
    passTime(ctx, 180, 1);
    expect(ctx.s.hurt!.overwork).toBeGreaterThan(0);
  });

  it('밤에 목말라 깎인 체력은 갈증으로 쌓인다', () => {
    const s = run('THIRST');
    s.day = 6;
    player(s).thirst = 0;
    player(s).health = 90;
    const { x } = playEvening(endActions({ ...s, clock: s.dayEnd }));
    expect(x.phase).toBe('journal');
    expect(x.hurt?.thirst ?? 0).toBeGreaterThan(0);
  });

  it('다친 기억은 날마다 옅어져, 오래된 상처가 사인이 되지 않는다', () => {
    const s = run();
    changeGauge({ ...makeCtx(s), hurtKind: 'beast' }, player(s), 'health', -30);
    expect(s.hurt!.beast).toBe(30);
    let x: RunState = s;
    for (let i = 0; i < 8; i++) x = nextDay({ ...x, phase: 'journal', pendingEnding: undefined });
    expect(x.hurt?.beast ?? 0).toBeLessThan(3);
  });
});

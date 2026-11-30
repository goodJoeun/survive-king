/**
 * 플레이 피드백(2026-11-27, 4~20번)으로 들어온 생존 단계 규칙.
 */
import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import { harvestRatio, listActions, performAction } from '../src/survival/actions';
import {
  applyAllocation,
  chooseOption,
  continueEvent,
  createRun,
  defaultAllocation,
  endActions,
  eventView,
  nextDay,
  usableItems,
  useItemNow,
} from '../src/survival/engine';
import { addStatus, makeCtx, rollCheck } from '../src/survival/rules';
import { BALANCE, GAUGE_INFO, STATUS_INFO, bal, player, type RunState } from '../src/survival/state';

function run(seed = 'FB', bag: string[] = []): RunState {
  const s = createRun({ seed, job: 'office', difficulty: 'normal', bag, lostItems: [], drifted: false, prepTimeLeft: 0 });
  s.current = null;
  return s;
}

function atEvent(id: string, bag: string[] = [], seed = 'FB'): RunState {
  const s = run(seed, bag);
  s.phase = 'evening';
  s.current = { id };
  return s;
}

describe('배급 (17)', () => {
  it('넘치지 않을 만큼 기본값을 잡는다: 배부름 11 → 2몫, 수분 61 → 0몫', () => {
    const s = run();
    s.difficulty = 'easy';
    s.weather = 'sunny';
    s.res.food = 5;
    s.res.water = 5;
    player(s).hunger = 11;
    player(s).thirst = 61;
    const a = defaultAllocation(s);
    expect(a.food.p).toBe(2);
    expect(a.water.p).toBe(0);
    s.morningQueue = [];
    const next = applyAllocation(s, a);
    expect(player(next).hunger).toBe(11 + 2 * bal(s).foodRestore);
    expect(next.res.food).toBe(3);
    expect(next.res.water).toBe(5);
  });

  it('옛 저장의 참/거짓 배급도 읽는다', () => {
    const s = run();
    s.res.food = 2;
    player(s).hunger = 30;
    s.morningQueue = [];
    const next = applyAllocation(s, { food: { p: true }, water: {} } as never);
    expect(next.res.food).toBe(1);
  });
});

describe('채집 고갈 (9)', () => {
  it('같은 곳을 훑으면 수확이 줄고, 하룻밤에 다 차지 않으며, 며칠 쉬면 다시 찬다', () => {
    let s = run();
    s.phase = 'actions';
    s.loc = 'beach';
    s.clock = 7 * 60;
    expect(harvestRatio(s, 'beach')).toBe(1);
    for (let i = 0; i < 3; i++) {
      s = performAction({ ...s, phase: 'actions', current: null, loc: 'beach', clock: 7 * 60 }, 'task', 'shellfish').state;
    }
    const low = harvestRatio(s, 'beach');
    expect(low).toBeLessThan(0.5);
    const sleep = (x: RunState) => {
      x = { ...x, phase: 'journal', pendingEnding: undefined };
      return nextDay(x);
    };
    s = sleep(s);
    const morning = harvestRatio(s, 'beach');
    expect(morning).toBeGreaterThan(low);
    expect(morning).toBeLessThan(1);
    s = sleep(sleep(sleep(s)));
    expect(harvestRatio(s, 'beach')).toBe(1);
  });
});

describe('사건 선택지 (11·12·14)', () => {
  it('물건이 없어 못 고르는 선택지는 잠긴 채 맨 아래에 보이고, 고를 수 없다', () => {
    const s = atEvent('H2');
    addStatus(makeCtx(s), player(s), 'injury');
    const v = eventView(s)!;
    const locked = v.choices.filter((c) => c.locked);
    expect(locked.map((c) => c.locked)).toContain('🔒 항생제가 있다면…');
    expect(v.choices.slice(-locked.length)).toEqual(locked);
    expect(chooseOption(s, locked[0].index)).toBe(s);
    // 물건이 있으면 열린다
    const own = atEvent('H2', ['antibiotics']);
    expect(eventView(own)!.choices.find((c) => c.label.includes('항생제'))!.locked).toBeUndefined();
  });

  it('확실히 드는 시간은 태그로 보인다', () => {
    const v = eventView(atEvent('A5'))!;
    const rest = v.choices.find((c) => c.label.includes('쉰다'))!;
    expect(rest.tags).toEqual(['⏳ 오늘 2시간 30분 소모']);
  });

  it('원숭이는 무엇을 훔쳤는지 말하고, 포기하면 바로 그것을 잃는다', () => {
    const s = atEvent('E1', ['pot']);
    s.held = { kind: 'item', id: 'pot' };
    const v = eventView(s)!;
    expect(v.text).toContain('냄비');
    const after = chooseOption(s, v.choices.find((c) => c.label === '포기한다')!.index);
    expect(after.items.some((i) => i.id === 'pot')).toBe(false);
    expect(after.current!.resolved!.text).toContain('냄비');
  });

  it('반복되는 사건은 문장이 바뀐다', () => {
    const a = eventView({ ...atEvent('A5'), seenCount: { A5: 1 } })!.text;
    const b = eventView({ ...atEvent('A5'), seenCount: { A5: 2 } })!.text;
    expect(a).not.toBe(b);
  });

  it('동료 이름 뒤 조사는 받침에 맞춘다 (사건 문장에 {actor}가/는/를 을 쓰지 않는다)', () => {
    expect(JSON.stringify(content.events)).not.toMatch(/\{actor\}(가|는|를)/);
  });
});

describe('구조 단서 (15)', () => {
  const callShip = (patch: (s: RunState) => void) => {
    for (let i = 0; i < 60; i++) {
      const s = atEvent('D2', [], `D2-${i}`);
      s.day = 12;
      patch(s);
      const after = chooseOption(s, 0);
      const r = after.current!.resolved!.check!.result;
      if (r === 'ok' || r === 'crit') return after;
    }
    throw new Error('성공한 판이 없다');
  };

  it('21일 전, 단서가 없으면 구조 대신 단서가 쌓인다', () => {
    const s = callShip(() => {});
    expect(s.eveningQueue).not.toContain('D8');
    expect(s.flags.rescueLead).toBeGreaterThanOrEqual(1);
  });

  it('단서 2개, 신호탑, 21일째 중 하나면 구조선이 온다', () => {
    expect(callShip((s) => (s.flags.rescueLead = 2)).eveningQueue).toContain('D8');
    expect(callShip((s) => s.facilities.push('signal_tower')).eveningQueue).toContain('D8');
    expect(callShip((s) => (s.day = 21)).eveningQueue).toContain('D8');
  });
});

describe('편지병도 수색 단서를 거친다 (15)', () => {
  const float = (patch: (s: RunState) => void) => {
    for (let i = 0; i < 400; i++) {
      const s = run(`BOTTLE${i}`);
      s.phase = 'actions';
      s.morningQueue = [];
      s.weather = 'sunny';
      delete s.flags.wxAt;
      s.day = 10;
      s.loc = 'beach';
      s.clock = 9 * 60;
      s.flags.bottles = 1;
      patch(s);
      const leads = s.flags.rescueLead ?? 0;
      const after = performAction(s, 'signal', 'bottle').state;
      const ship = after.chains.some((c) => c.id === 'D8');
      const lead = (after.flags.rescueLead ?? 0) - leads;
      if (ship || lead) return { ship, lead };
    }
    throw new Error('닿은 병이 없다');
  };

  it('단서가 모이기 전에는 단서 +1, 모였거나 21일째부터는 구조선', () => {
    expect(float(() => {})).toEqual({ ship: false, lead: 1 });
    expect(float((s) => (s.flags.rescueLead = 2))).toEqual({ ship: true, lead: 0 });
    expect(float((s) => (s.day = 21))).toEqual({ ship: true, lead: 0 });
  });
});

describe('판정 보호 (20)', () => {
  const fumbles = (day: number, prep: (s: RunState) => void = () => {}) => {
    const ctx = makeCtx(run());
    ctx.s.day = day;
    prep(ctx.s);
    let n = 0;
    for (let i = 0; i < 400; i++) {
      const before = { ...ctx.s.flags };
      if (rollCheck(ctx, 5, 't').result === 'fumble') n++;
      ctx.s.flags = before;
    }
    return n;
  };

  it('닷새째까지, 그리고 대실패 직후에는 대실패가 없다', () => {
    expect(fumbles(BALANCE.graceDays)).toBe(0);
    expect(fumbles(10, (s) => (s.flags.lastFumbleDay = 9))).toBe(0);
    expect(fumbles(10)).toBeGreaterThan(0);
  });
});

describe('화면 정보 (10·13·16·18·19)', () => {
  it('게이지는 높을수록 좋은 이름, 상태마다 치료법이 있다', () => {
    expect(GAUGE_INFO.hunger.name).toBe('배부름');
    expect(GAUGE_INFO.thirst.name).toBe('수분');
    for (const st of Object.values(STATUS_INFO)) expect(st.cure.length).toBeGreaterThan(5);
  });

  it('가방에서 바로 쓰는 물건: 쓸 수 없으면 이유를, 쓰면 하루 한 번만', () => {
    const s = run('USE', ['purifier', 'first_aid']);
    expect(usableItems(s).find((u) => u.key === 'first_aid')!.reason).toBe('부상이 없다');
    const w = s.res.water;
    const after = useItemNow(s, 'purifier').state;
    expect(after.res.water).toBe(w + 1);
    expect(after.stats.itemHelps?.purifier).toBe(1);
    expect(useItemNow(after, 'purifier').state).toBe(after);
  });

  it('야근 체질이 발동하면 알림이 뜬다', () => {
    const shown = Array.from({ length: 30 }, (_, i) => run(`OT${i}`)).filter((s) => s.dayEnd > 18 * 60 + 30);
    expect(shown.length).toBeGreaterThan(0);
    for (const s of shown) expect(s.alerts!.some((a) => a.includes('야근 체질'))).toBe(true);
  });

  it('단계·조건 때문에 못 짓는 시설만 접고, 자원만 모자란 시설은 보인다', () => {
    const s = run();
    s.phase = 'actions';
    s.res.materials = 0;
    s.res.wood = 0;
    const build = listActions(s).find((g) => g.kind === 'build')!.options;
    const of = (id: string) => build.find((o) => o.arg === id)!;
    expect(of('raft').folded).toBe(true);
    expect(of('shelter').folded).toBeFalsy();
    expect(of('shelter').disabled).toContain('비용 부족');
  });

  it('밤에 물건이 해 준 일이 일지에 남는다', () => {
    const s = run('NIGHT', ['sleeping_bag', 'diary']);
    s.phase = 'actions';
    s.clock = s.dayEnd;
    let x = endActions(s);
    for (let i = 0; i < 20 && x.phase === 'evening'; i++) {
      x = x.current!.resolved ? continueEvent(x) : chooseOption(x, eventView(x)!.choices.find((c) => !c.disabled)!.index);
    }
    expect(x.phase).toBe('journal');
    const line = x.page.lines.map((l) => l.text).find((l) => l.startsWith('물건 덕분에'));
    expect(line).toContain('침낭 체력 +3');
    expect(line).toContain('일기장 멘탈 +2');
  });
});

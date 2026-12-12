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
  setCompanionJob,
  waterJobHint,
  adviceIsRight,
  rainCatch,
  rainHint,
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

  it('몸이 위태로운 주인공은 기본 배분에서 물을 맨 먼저 받는다', () => {
    const s = run();
    s.weather = 'sunny';
    s.people.push({ ...player(s), id: 'a', name: '가', isPlayer: false });
    player(s).thirst = 3;
    s.people[1].thirst = 0;
    s.res.water = 1;
    // 몸이 멀쩡하면 더 마른 사람이 먼저다
    expect(defaultAllocation(s).water).toEqual({ p: 0, a: 1 });
    player(s).health = 11;
    expect(defaultAllocation(s).water).toEqual({ p: 1, a: 0 });
  });

  it('물이 사람 수보다 적은데 물 구하는 동료가 없으면 맡길 사람을 짚어 준다', () => {
    const s = run();
    expect(waterJobHint(s)).toBeNull(); // 혼자면 맡길 사람이 없다
    s.people.push({ ...player(s), id: 'a', name: '가', isPlayer: false }, { ...player(s), id: 'b', name: '나', isPlayer: false });
    s.res.water = 1;
    expect(waterJobHint(s)?.id).toBe('a');
    expect(waterJobHint(setCompanionJob(s, 'a', 'water'))).toBeNull();
    s.res.water = 3;
    expect(waterJobHint(s)).toBeNull();
  });

  it('사람을 들이는 선택지는 늘어나는 일손과 입을 고르기 전에 보여 준다', () => {
    const tagsOf = (id: string, label: RegExp) => eventView(atEvent(id))!.choices.find((c) => label.test(c.label))?.tags ?? [];
    expect(tagsOf('F1', /받아들인다/).join(' ')).toMatch(/일손 \+1 · 매일 물·식량이 한 몫씩 더 든다/);
    expect(tagsOf('F1', /거절한다/).join(' ')).not.toMatch(/일손/);
    expect(tagsOf('F3', /받아들인다/).join(' ')).toMatch(/든든해진다/);
    expect(tagsOf('F4', /받아들인다/).join(' ')).toMatch(/매일 조언/);
    // 결과가 갈리는 경우(cases)에도 합류가 있으면 보여 준다
    expect(tagsOf('F1R', /받아준다/).join(' ')).toMatch(/일손 \+1/);
  });

  it('무더위에 그대로 일하는 선택지는 일사병과 내일 늦잠을 미리 알린다', () => {
    const v = eventView(atEvent('A2'))!;
    expect(v.choices.find((c) => /그대로 일한다/.test(c.label))!.tags!.join(' ')).toMatch(/실패하면 일사병 — 내일 한낮까지/);
    expect((v.choices.find((c) => /그늘에서 쉰다/.test(c.label))!.tags ?? []).join(' ')).not.toMatch(/일사병/);
  });

  it('일사병은 그날 푹 쉬면 내일 늦잠까지 걷히고, 그냥 자면 한낮에야 일어난다', () => {
    const s = run();
    s.phase = 'actions';
    const ctx = makeCtx(s);
    addStatus(ctx, player(s), 'heatstroke');
    expect(s.skipNext).toBe(2);
    expect(ctx.notes.join(' ')).toMatch(/내일은 한낮이 되어서야/);
    const rest = listActions(s).flatMap((g) => g.options).find((o) => /푹 쉬기/.test(o.label))!;
    const after = performAction(s, rest.kind, rest.arg).state;
    expect(player(after).statuses.some((x) => x.id === 'heatstroke')).toBe(false);
    expect(after.skipNext).toBe(0);
  });

  it('낮에 그친 비도 빗물받이에는 고이고, 아침 안내는 빗물받이가 있을 때만 물을 약속한다', () => {
    const s = run();
    s.weather = 'rain';
    s.flags.rainToday = 1;
    expect(rainCatch(s)).toBe(0);
    expect(rainHint(s)).toMatch(/빗물받이가 없어/);
    s.facilities.push('rain_catcher');
    expect(rainCatch(s)).toBe(2);
    expect(rainHint(s)).toMatch(/물이 2쯤 고인다/);
    s.weather = 'cloudy'; // 한낮에 그쳤다
    expect(rainCatch(s)).toBe(1);
    expect(rainHint(s)).toBeNull();
    s.flags.rainToday = 0;
    expect(rainCatch(s)).toBe(0);
  });

  it('빗물받이는 설명대로 냄비·질그릇·방수포·물통이 있으면 더 받는다', () => {
    const withItems = (...ids: string[]) => {
      const s = run();
      s.weather = 'rain';
      s.facilities.push('rain_catcher');
      s.items = ids.map((id, i) => ({ uid: 900 + i, id, fromBag: false }));
      return rainCatch(s);
    };
    expect(withItems()).toBe(2);
    expect(withItems('pot')).toBe(3);
    expect(withItems('clay_pot')).toBe(3);
    expect(withItems('pot', 'clay_pot')).toBe(3); // 질그릇은 냄비 대신이지 보탬이 아니다
    expect(withItems('tarp')).toBe(3);
    expect(withItems('clay_pot', 'tarp')).toBe(4);
    expect(withItems('water_jug')).toBe(4);
    expect(withItems('pot', 'tarp', 'water_jug')).toBe(8);
  });

  it('떨어지는 코코넛: 일주일은 띄우고, 한 번 맞아 본 뒤로는 덜 다치고 더 잘 받는다', () => {
    const def = content.eventMap.A9;
    expect(def.repeat).toBeGreaterThanOrEqual(7);
    expect(def.textAlt?.length).toBeGreaterThanOrEqual(2);
    const first = eventView(atEvent('A9'))!.choices[0].odds!.chance;
    const hit = atEvent('A9');
    hit.flags.coconutHit = 1;
    expect(eventView(hit)!.choices[0].odds!.chance).toBeGreaterThan(first);
    // 두 번째로 맞을 때는 부상이 아니라 멍이다
    let hurtAgain = false;
    for (let i = 0; i < 40 && !hurtAgain; i++) {
      const s = atEvent('A9', [], `CO${i}`);
      s.flags.coconutHit = 1;
      const r = chooseOption(s, 0);
      if (r.current?.resolved?.check?.result === 'fail') {
        hurtAgain = true;
        expect(player(r).statuses.some((x) => x.id === 'injury')).toBe(false);
      }
    }
    expect(hurtAgain).toBe(true);
  });

  it('전문가의 조언: 같은 말은 그 섬에서 늘 같은 쪽이고, 절반만 맞는다', () => {
    const n = (content.lines.expert_advice as string[]).length;
    for (const seed of ['FB', 'VG7N8U', 'X1']) {
      const truth = Array.from({ length: n }, (_, i) => adviceIsRight(seed, i, n));
      expect(truth.filter(Boolean).length).toBe(Math.floor(n / 2));
      expect(Array.from({ length: n }, (_, i) => adviceIsRight(seed, i, n))).toEqual(truth);
    }
    // 섬이 다르면 맞는 말도 달라진다
    const sig = (seed: string) => Array.from({ length: n }, (_, i) => Number(adviceIsRight(seed, i, n))).join('');
    expect(new Set(['A', 'B', 'C', 'D', 'E', 'F'].map(sig)).size).toBeGreaterThan(1);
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

// 배·비행기의 수색 단서는 국면과 함께 tests/finale.test.ts '수색 단서와 국면' 에서 검사한다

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
      // 닿은 병에는 답장(R8)이 오고, 거기서 배를 기다리는 국면이 열린다
      const ship = after.chains.some((c) => c.id === 'R8');
      const lead = (after.flags.rescueLead ?? 0) - leads;
      if (ship || lead) return { ship, lead };
    }
    throw new Error('닿은 병이 없다');
  };

  it('단서가 모이기 전에는 단서 +1, 셋이 모였거나 둘 + 신호탑이면 구조선', () => {
    expect(float(() => {})).toEqual({ ship: false, lead: 1 });
    expect(float((s) => (s.flags.rescueLead = 2))).toEqual({ ship: false, lead: 1 });
    expect(float((s) => (s.flags.rescueLead = 3))).toEqual({ ship: true, lead: 0 });
    expect(float((s) => ((s.flags.rescueLead = 2), s.facilities.push('signal_tower')))).toEqual({ ship: true, lead: 0 });
    // 신호탑을 세운 것만으로는 아무도 오지 않는다
    expect(float((s) => s.facilities.push('signal_tower'))).toEqual({ ship: false, lead: 1 });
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

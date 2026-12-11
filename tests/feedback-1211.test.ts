/**
 * 플레이 피드백(2026-12-11, 8~18번): 시각·물때·기록이 화면과 맞고, 예고가 실제와 같다.
 */
import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import { generateShip } from '../src/prep/shipGen';
import { listActions, performAction } from '../src/survival/actions';
import { nextRunTips } from '../src/survival/advice';
import { createRun, eventView, fieldEventSpan, luckHighlights } from '../src/survival/engine';
import { epilogue } from '../src/survival/epilogue';
import { evalCond, makeCtx } from '../src/survival/rules';
import { type RunState, player } from '../src/survival/state';
import { daylightLowTide, fmtClock, lowTides, tideName } from '../src/survival/world';

function run(seed = 'FB1211', bag: string[] = []): RunState {
  const s = createRun({ seed, job: 'office', difficulty: 'normal', bag, lostItems: [], drifted: false, prepTimeLeft: 0 });
  s.current = null;
  s.morningQueue = [];
  s.phase = 'actions';
  return s;
}

const options = (s: RunState) => listActions(s).flatMap((g) => g.options);

describe('밤 장면은 낮에 오지 않는다 (8)', () => {
  it('낮의 현장 사건 후보에는 달빛·밤하늘 장면이 없다', () => {
    const NIGHT = /달빛|밤하늘|한밤|별이 비처럼/;
    for (const ev of content.events) {
      const field = (ev.time ?? 'evening') === 'evening' && !ev.priority && !ev.trigger && JSON.stringify(ev.when ?? {}).includes('"today"');
      if (!field || ev.when?.night) continue;
      expect(NIGHT.test(ev.text), `${ev.id} ${ev.title}`).toBe(false);
    }
  });

  it('유성우는 08:50의 할 일 중에는 조건이 맞지 않고, 저녁 사건 자리에서는 맞는다', () => {
    const s = run();
    s.clock = 8 * 60 + 50;
    s.weather = 'sunny';
    const cond = { ...content.eventMap.A8.when, chance: undefined };
    expect(evalCond(makeCtx(s), cond)).toBe(false);
    expect(evalCond(makeCtx(s, { queue: 'evening' }), cond)).toBe(true);
  });

  it('거북의 보답(아침 해변)은 아침 사건이다', () => {
    expect(content.eventMap.E3B.time).toBe('morning');
  });
});

describe('썰물 사건은 예보의 물때와 같다 (9)', () => {
  it('낮에 썰물이 있는 날에만 오고, 글에 그 시각을 적는다', () => {
    let shown = 0;
    for (let day = 2; day < 30; day++) {
      const s = run();
      s.day = day;
      const low = daylightLowTide(day);
      expect(evalCond(makeCtx(s), { lowTide: true }), `day ${day}`).toBe(low !== undefined);
      if (low === undefined) continue;
      expect(lowTides(day)).toContain(low);
      expect(tideName(day, low).low).toBe(true);
      s.phase = 'morning';
      s.current = { id: 'A7' };
      expect(eventView(s)!.text).toContain(fmtClock(low));
      shown++;
    }
    expect(shown).toBeGreaterThan(10);
  });
});

describe('에필로그는 하지 않은 일을 말하지 않는다 (10)', () => {
  const lastScene = (s: RunState) => epilogue(s).find((p) => p.title === '마지막 장면')?.lines.join(' ') ?? '';
  const withLight = (done: string[]) => {
    const s = run();
    s.day = 12;
    s.arcs = { light: { start: 8, due: 0, done } };
    s.ending = { id: 'dehydrate', day: 12, titles: [] };
    return s;
  };
  it('등대를 찾기만 했으면 고치던 날들이라 쓰지 않는다', () => {
    const text = lastScene(withLight([]));
    expect(text).not.toContain('고치던');
    expect(text).toContain(content.arcMap.light.epilogueIdle!);
  });
  it('하나라도 고쳤으면 고치던 날들을 쓴다', () => {
    expect(lastScene(withLight(['stairs']))).toContain('등대를 고치던 날들');
  });
});

describe('칭호와 행운·불운 기록이 맞는다 (11)', () => {
  it('불운의 아이콘이면 대실패가 목록에 들어간다 (행운 순간이 더 많아도)', () => {
    const s = run();
    s.stats.fumbles = 3;
    s.stats.crits = 1;
    s.moments = [
      { day: 1, text: '섬에서의 첫 요리: 꼬치구이', good: true },
      { day: 2, text: '해변에서 병을 주웠다', good: true },
      { day: 3, text: '거북이 알을 돌려줬다', good: true },
      { day: 4, text: '낚시 — 대성공', good: true },
      { day: 5, text: '길 개척 — 대실패', good: false },
      { day: 6, text: '나무 비비기 — 대실패', good: false },
      { day: 7, text: '수영 — 대실패', good: false },
    ];
    const luck = luckHighlights(s);
    expect(luck).toHaveLength(3);
    expect(luck.some((m) => m.text.includes('대실패'))).toBe(true);
    // 대실패가 더 많으면 불운이 두 칸
    expect(luck.filter((m) => !m.good)).toHaveLength(2);
  });
});

describe('반쯤 빈 구급상자는 첫날 알린다 (12)', () => {
  it('구급상자가 2회짜리면 일지에 적는다', () => {
    let found = false;
    for (let i = 0; i < 40 && !found; i++) {
      const s = createRun({ seed: `AID${i}`, job: 'office', difficulty: 'normal', bag: ['first_aid'], lostItems: [], drifted: false, prepTimeLeft: 0 });
      const kit = s.items.find((it) => it.id === 'first_aid')!;
      const said = s.page.lines.some((l) => l.text.includes('구급상자를 열어 보니 절반'));
      expect(said, `seed AID${i}`).toBe(kit.charges === 2);
      found = kit.charges === 2;
    }
    expect(found).toBe(true);
  });
});

describe('배의 가구는 절반쯤 뭔가 들어 있다 (13)', () => {
  it('보통 난이도에서 가구의 40% 이상이 비어 있지 않다', () => {
    let furn = 0;
    let filled = 0;
    for (let i = 0; i < 60; i++) {
      const f = generateShip(`FILL${i}`, 'normal').furniture.filter((x) => x.kind !== 'boat');
      furn += f.length;
      filled += f.filter((x) => x.contents.length > 0).length;
    }
    expect(filled / furn).toBeGreaterThan(0.4);
  });
});

describe('할 일 탭 정리 (15)', () => {
  const camp = () => {
    const s = run('TABS', ['ramen', 'pot']);
    s.people.push({ ...player(s), id: 'm1', name: '가', isPlayer: false } as never, { ...player(s), id: 'm2', name: '나', isPlayer: false } as never);
    s.clock = 18 * 60;
    return s;
  };
  it('회의는 사람들 탭에, 해 질 녘 저녁 일은 캠프 일 탭(저녁)에 있다', () => {
    const groups = listActions(camp());
    const campTab = groups.find((g) => g.kind === 'camp')!;
    expect(campTab.options.some((o) => o.kind === 'rule')).toBe(false);
    expect(groups.find((g) => g.kind === 'people')?.options.some((o) => o.kind === 'rule')).toBe(true);
    expect(groups.some((g) => g.kind === 'night')).toBe(false);
    expect(campTab.label).toBe('저녁');
    expect(groups.length).toBeLessThanOrEqual(7);
  });
  it('불이 없으면 요리를 늘어놓지 않고, 있으면 먹고 마시기 탭에 둔다', () => {
    const s = camp();
    expect(options(s).some((o) => o.kind === 'cook')).toBe(false);
    s.facilities.push('campfire');
    s.res.wood = 3;
    const body = listActions(s).find((g) => g.kind === 'body')!;
    expect(body.options.some((o) => o.kind === 'cook')).toBe(true);
    expect(listActions(s).some((g) => g.kind === 'cook')).toBe(false);
  });
});

describe('결과 예고가 실제와 같다 (16)', () => {
  it('이미 배부르면 넘치는 양을 적고, 실제로 그만큼만 오른다', () => {
    const s = run('GRILL', ['lighter']);
    s.facilities.push('campfire');
    Object.assign(s.res, { wood: 4, food: 4, water: 4 });
    player(s).hunger = 80;
    const grill = options(s).find((o) => o.kind === 'cook' && o.arg === 'grill')!;
    expect(grill.desc).toMatch(/배부름 \+20 \(\d+ 넘침\)/);
    const after = performAction(s, 'cook', 'grill').state;
    expect(player(after).hunger).toBe(100);
  });

  it('불씨 없이 모닥불을 지으면 나무 비비기 체력 -3을 예고한다', () => {
    const s = run('FIRE');
    s.res.wood = 5;
    s.res.materials = 5;
    const fire = options(s).find((o) => o.kind === 'build' && o.arg === 'campfire')!;
    expect(fire.desc).toContain('체력 -3');
  });

  it('현장 사건 머리말의 시간은 선택지의 시간과 같다', () => {
    const ev = content.events.find((e) => e.choices.some((c) => (c.out ?? c.ok)?.fx?.some((x) => 'actions' in x && Number(x.actions) === -1)))!;
    const s = run();
    s.phase = 'field';
    s.current = { id: ev.id };
    const [lo, hi] = fieldEventSpan(s);
    expect(lo).toBe(30);
    expect(hi).toBe(150);
  });
});

describe('마지막 땔감 경고 (17)', () => {
  it('요리에 마지막 땔감을 쓰면 오늘 밤 불이 없다고 알린다', () => {
    const s = run('WOOD', ['lighter']);
    s.facilities.push('campfire');
    Object.assign(s.res, { wood: 1, food: 4, water: 4 });
    const grill = options(s).find((o) => o.kind === 'cook' && o.arg === 'grill')!;
    expect(grill.warn).toContain('오늘 밤 불을 못 피운다');
    s.res.wood = 2;
    expect(options(s).find((o) => o.kind === 'cook' && o.arg === 'grill')!.warn).toBeUndefined();
  });
});

describe('엔딩의 다음 판 한마디 (18)', () => {
  it('탈수로 죽으면 물을 찾는 법을 말한다', () => {
    const s = run();
    s.ending = { id: 'dehydrate', day: 4, titles: [] };
    const tips = nextRunTips(s);
    expect(tips.length).toBeGreaterThan(0);
    expect(tips.join(' ')).toMatch(/물/);
  });
  it('모든 사망 결말에 한마디가 있다', () => {
    for (const e of content.endings.filter((x) => x.grade === 'dead')) {
      const s = run();
      s.ending = { id: e.id, day: 15, titles: [] };
      expect(nextRunTips(s).length, e.id).toBeGreaterThan(0);
    }
  });
});

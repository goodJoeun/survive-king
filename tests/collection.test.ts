import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import { dailySeed } from '../src/core/rng';
import { advanceDaily, dailyGoal, newStamps, selectedStamp, stamps } from '../src/core/collection';
import { emptyMeta, recordRun } from '../src/core/save';
import { chooseOption, createRun, nextDay, startNow } from '../src/survival/engine';
import { evalCond, makeCtx } from '../src/survival/rules';

const run = (bag: string[] = [], seed = 'BOOK') =>
  createRun({ seed, job: 'office', difficulty: 'normal', bag, lostItems: [], drifted: false, prepTimeLeft: 0 });

describe('현지 날짜 기준 일일 목표', () => {
  it('오늘의 섬과 같은 날짜를 쓰고 해를 넘겨도 다섯 목표가 순환한다', () => {
    const goals = Array.from({ length: 6 }, (_, i) => dailyGoal(emptyMeta(), dailySeed(new Date(2026, 11, 29 + i))).label);
    expect(new Set(goals).size).toBe(5);
    expect(goals[0]).toBe(goals[5]);
  });

  it('서로 다른 판에서 얻은 물만 더하고 하루에 한 번 보상한다', () => {
    const day = 'DAY-20261219';
    const a = run();
    const b = run([], 'SECOND');
    const gain = (s: typeof a) => ({ ...s, res: { ...s.res, water: s.res.water + 1 } });
    const partial = advanceDaily(emptyMeta(), a, gain(a), day);
    expect(dailyGoal(partial, day).progress).toBe(1);
    expect(advanceDaily(partial, a, gain(b), day)).toBe(partial);
    const full = advanceDaily(partial, b, gain(b), day);
    expect(dailyGoal(full, day).done).toBe(true);
    expect(advanceDaily(full, a, gain(a), day)).toBe(full);
    expect(dailyGoal(full, 'DAY-20261220').progress).toBe(0);
    expect(newStamps(partial, full).map((s) => s.id)).toEqual(['day']);
    expect(full.daily?.completed).toEqual([day]);
  });

  it('기존 도감에서 수집한 도장을 계산하고 잠긴 도장은 카드에 찍지 않는다', () => {
    const meta = { ...emptyMeta(), runs: 3, stamp: 'seven' };
    expect(selectedStamp(meta)).toBeUndefined();
    expect(selectedStamp({ ...meta, stamp: 'first' })?.id).toBe('first');
    const s = run();
    s.phase = 'journal';
    s.pendingEnding = { id: 'still_here' };
    const ending = recordRun(emptyMeta(), nextDay(s)).meta;
    expect(stamps(ending).find((s) => s.id === 'first')?.unlocked).toBe(true);
  });
});

describe('물건 전용 사건', () => {
  it.each([['I9', 'magnifier'], ['I10', 'pot'], ['I11', 'radio'], ['I12', 'whistle']])('%s는 %s을 챙겼을 때만 만나며 숨은 용도를 기록한다', (id, item) => {
    const s = run([item]);
    s.day = 3;
    s.weather = id === 'I12' ? 'fog' : 'rain';
    const ctx = makeCtx(s);
    expect(evalCond(ctx, content.eventMap[id].when)).toBe(true);
    expect(evalCond(makeCtx({ ...s, items: [] }), content.eventMap[id].when)).toBe(false);
    startNow(ctx, id);
    const result = chooseOption(s, 0);
    expect(result.discoveries).toContain(item);
    expect(result.stats.itemHelps?.[item]).toBe(1);
    expect(chooseOption(s, 1).current?.resolved).toBeTruthy();
  });
});

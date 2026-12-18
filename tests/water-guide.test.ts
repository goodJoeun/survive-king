import { describe, expect, it } from 'vitest';
import { listActions } from '../src/survival/actions';
import { createRun } from '../src/survival/engine';
import { waterGuide } from '../src/ui/waterGuide';

function camp() {
  const s = createRun({ seed: 'WATER', job: 'office', difficulty: 'normal', bag: [], lostItems: [], drifted: false, prepTimeLeft: 0 });
  s.phase = 'actions';
  s.current = null;
  s.weather = 'cloudy';
  s.clock = 390;
  s.res.water = 0;
  s.zones.palm.found = true;
  return s;
}

describe('물이 없을 때 행동 안내', () => {
  it('수확이 바닥난 야자숲은 피하고 회복된 뒤 다시 안내한다', () => {
    const s = camp();
    s.flags.hv_palm = 4;
    expect(waterGuide(s, listActions(s))?.key).not.toBe('travel-palm');
    s.loc = 'palm';
    const groups = listActions(s);
    expect(groups.flatMap(g => g.options).find(o => o.arg === 'coconut')?.warn).toContain('물을 못');
    expect(waterGuide(s, groups)?.key).not.toBe('task-coconut');
    s.flags.hv_palm = 1;
    expect(waterGuide(s, listActions(s))?.key).toBe('task-coconut');
    s.flags.workMin = 490;
    expect(waterGuide(s, listActions(s))?.text).toContain('과로');
  });

  it('직업별 길 개척 손실을 미리 보여 주고 실패 시 쓰러지는 길은 추천하지 않는다', () => {
    const s = camp();
    s.zones.palm.found = false;
    s.people[0].health = 8;
    expect(listActions(s).flatMap(g => g.options).find(o => o.kind === 'explore')?.confirm).toContain('쓰러질');
    expect(waterGuide(s, listActions(s))).toBeNull();
    s.job = 'reservist';
    expect(waterGuide(s, listActions(s))?.text).toContain('체력 −5');
    s.flags.workMin = 480;
    expect(waterGuide(s, listActions(s))).toBeNull();
  });

  it('이동과 채집을 합산하며 미리보기는 시간을 쓰지 않는다', () => {
    const s = camp();
    const guide = waterGuide(s, listActions(s));
    expect(guide?.key).toBe('travel-palm');
    expect(guide?.text).toContain('20분 + 코코넛 따기 2시간');
    expect(guide?.text).toContain('08:50');
    expect(s.clock).toBe(390);
    expect(s.loc).toBe('camp');
  });

  it('도착한 시각에 끝내지 못하는 채집은 추천하지 않는다', () => {
    const s = camp();
    s.clock = s.dayEnd - 60;
    expect(waterGuide(s, listActions(s))?.key).not.toBe('travel-palm');
  });

  it('아직 모르는 곳은 길 내기 카드로, 현지에서는 채집 카드로 안내한다', () => {
    const s = camp();
    s.zones.palm.found = false;
    expect(waterGuide(s, listActions(s))?.key).toBe('explore-palm');
    s.zones.palm.found = true;
    s.loc = 'palm';
    expect(waterGuide(s, listActions(s))?.key).toBe('task-coconut');
    s.res.water = 1;
    expect(waterGuide(s, listActions(s))).toBeNull();
  });
});

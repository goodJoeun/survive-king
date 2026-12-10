/**
 * 보물섬의 주인: 보물을 파낸 순간이 아니라, 금화를 잔뜩 지니고 섬을 떠날 때 엔딩이 된다.
 */
import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import { createRun, nextDay } from '../src/survival/engine';
import { finalEndingId } from '../src/survival/rules';
import { BALANCE, type RunState } from '../src/survival/state';

function run(): RunState {
  return createRun({ seed: 'TREASURE', job: 'office', difficulty: 'normal', bag: [], lostItems: [], drifted: false, prepTimeLeft: 0 });
}

describe('보물섬의 주인', () => {
  it('보물을 파내는 선택지는 게임을 끝내지 않고 상자 사건으로 이어진다', () => {
    const dig = content.eventMap['X2'];
    const json = JSON.stringify(dig);
    expect(json).not.toContain('"ending":"treasure"');
    expect(json).toContain('"chain":"X7"');
    expect(content.eventMap['X7'].trigger).toBe(true);
  });

  it('금화를 잔뜩 지니고 구조되거나 뗏목으로 돌아가면 보물 엔딩', () => {
    const s = run();
    s.flags.treasure = 1;
    s.res.gold = BALANCE.treasureGold;
    for (const id of ['rescue_ship', 'rescue_heli', 'rescue_radio', 'memoir', 'raft_home']) expect(finalEndingId(s, id)).toBe('treasure');
    for (const id of ['raft_lost', 'pirate', 'starve', 'village']) expect(finalEndingId(s, id)).toBe(id);
  });

  it('금화가 모자라거나 상자를 두고 왔으면 평범한 구조', () => {
    const s = run();
    s.flags.treasure = 1;
    s.res.gold = BALANCE.treasureGold - 1;
    expect(finalEndingId(s, 'rescue_ship')).toBe('rescue_ship');
    s.res.gold = 40;
    s.flags.treasureLeft = 1;
    expect(finalEndingId(s, 'rescue_ship')).toBe('rescue_ship');
    // 상자를 파내지 않고 모은 금화는 해당 없음
    const t = run();
    t.res.gold = 40;
    expect(finalEndingId(t, 'rescue_heli')).toBe('rescue_heli');
  });

  it('하루를 마칠 때 구조 엔딩이 보물 엔딩으로 확정된다', () => {
    const s = run();
    s.flags.treasure = 1;
    s.res.gold = 30;
    s.phase = 'journal';
    s.pendingEnding = { id: 'rescue_ship' };
    const done = nextDay(s);
    expect(done.phase).toBe('ended');
    expect(done.ending?.id).toBe('treasure');
    expect(content.endingMap['treasure'].branch).toBe('rescue');
    // 헬기로도 뗏목으로도 이 결말에 닿는다: 글이 구조선을 전제하면 안 된다
    expect(content.endingMap['treasure'].text).not.toMatch(/갑판|선원/);
  });
});

/**
 * 사건 선택지: 며칠씩 묶이는 제약(상어·기름띠·해파리·염좌)은 어느 결과가 나와도 걸릴 때만 고르기 전에 보여 준다.
 */
import { describe, expect, it } from 'vitest';
import { createRun, eventView } from '../src/survival/engine';
import type { RunState } from '../src/survival/state';

function at(id: string): RunState {
  const s = createRun({ seed: 'LIMITS', job: 'chef', difficulty: 'normal', bag: [], lostItems: [], drifted: false, prepTimeLeft: 0 });
  s.morningQueue = [];
  s.eveningQueue = [];
  s.phase = 'evening';
  s.current = { id };
  return s;
}

const tagsOf = (id: string, label: string) => eventView(at(id))!.choices.find((c) => c.label.includes(label))?.tags ?? [];

describe('사건 선택지의 여러 날 제약', () => {
  it('해파리 떼: 피해도 사흘간 바다가 위험하다고 미리 보인다', () => {
    expect(tagsOf('C8', '피한다')).toContain('⏳ 사흘간 낚시하면 쏘일 수 있다');
  });
  it('판정으로 갈리는 선택지는 실패할 때만 걸리는 제약을 미리 못 박지 않는다', () => {
    expect(tagsOf('C8', '무시하고').some((t) => t.includes('사흘'))).toBe(false);
  });
  it('상어: 바다를 피하면 사흘간 낚시·잠수가 막힌다', () => {
    const view = eventView(at('C4'))!;
    const avoid = view.choices.find((c) => c.label.includes('바다를 피한다'));
    expect(avoid?.tags).toContain('⏳ 사흘간 낚시·잠수 못 함');
  });
  it('고래 사체: 경우가 갈려도 모든 경우에 걸리면 보여 준다', () => {
    expect(tagsOf('C3', '고기를 챙긴다')).toContain('⏳ 사흘간 낚시·잠수 못 함');
  });
});

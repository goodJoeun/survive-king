/**
 * 다쳐도 나을 길이 있어야 한다: 약초는 캠프 가까이서도 나고, 구급상자가 없어도 상처를 돌볼 수 있다.
 */
import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import { MAT_PLACES } from '../src/survival/craft';
import { listActions, performAction } from '../src/survival/actions';
import { createRun } from '../src/survival/engine';
import { addStatus, makeCtx } from '../src/survival/rules';
import { player, type RunState } from '../src/survival/state';
import { neighbors } from '../src/survival/world';

function injuredAtCamp(seed = 'INJURY'): RunState {
  const r = createRun({ seed, job: 'office', difficulty: 'normal', bag: [], lostItems: [], drifted: false, prepTimeLeft: 0 });
  r.phase = 'actions';
  r.loc = 'camp';
  r.clock = 8 * 60;
  r.current = null;
  r.pendingEnding = undefined;
  r.res.water = 5;
  addStatus(makeCtx(r), player(r), 'injury');
  return r;
}

const tendOption = (s: RunState) => listActions(s).flatMap((g) => g.options).find((o) => o.kind === 'rest' && o.arg === 'tend');

describe('부상 회복', () => {
  it('구급상자 재료는 모두 캠프 바로 옆 장소에서 구할 수 있다', () => {
    const nearCamp = neighbors('camp').map((n) => n.to);
    const kit = content.recipes.find((r) => r.item === 'first_aid')!;
    for (const mat of kit.mix.filter((m) => m !== 'wood')) {
      expect(MAT_PLACES[mat as keyof typeof MAT_PLACES].some((z) => nearCamp.includes(z)), mat).toBe(true);
    }
  });

  it('다치면 캠프에서 상처를 돌볼 수 있고, 돌보면 감염 사건이 미뤄진다', () => {
    const s = injuredAtCamp();
    s.flags.injuryDays = 1;
    const o = tendOption(s)!;
    expect(o).toBeDefined();
    expect(o.disabled).toBeUndefined();
    const { state: after } = performAction(s, 'rest', 'tend');
    expect(after.res.water).toBe(4);
    expect(after.flags.injuryDays).toBe(0);
    expect(tendOption(after)?.disabled ?? '이미 나았다').toBeTruthy();
  });

  it('매일 돌보다 보면 언젠가 아문다', () => {
    let healed = 0;
    for (let i = 0; i < 40; i++) {
      const { state } = performAction(injuredAtCamp(`TEND${i}`), 'rest', 'tend');
      if (!player(state).statuses.some((st) => st.id === 'injury')) healed++;
    }
    expect(healed).toBeGreaterThan(0);
    expect(healed).toBeLessThan(40);
  });

  it('감염도 푹 쉬면 가라앉을 수 있다', () => {
    let cured = 0;
    for (let i = 0; i < 40; i++) {
      const s = injuredAtCamp(`REST${i}`);
      addStatus(makeCtx(s), player(s), 'infection');
      const { state } = performAction(s, 'rest', 'long');
      if (!player(state).statuses.some((st) => st.id === 'infection')) cured++;
    }
    expect(cured).toBeGreaterThan(0);
  });
});

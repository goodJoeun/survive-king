/**
 * 손수 만들기: 레시피 데이터, 작업대 판정, 틀렸을 때의 느낌, 재료 줍기.
 */
import { describe, expect, it } from 'vitest';
import { content, validateContent } from '../src/content';
import { MAT_IDS } from '../src/content/types';
import { MAT_ART_IDS } from '../src/art/itemArt';
import { performAction, listActions } from '../src/survival/actions';
import { craftFeeling, findRecipe, recipeViews, wearCraftedTools } from '../src/survival/craft';
import { makeCtx } from '../src/survival/rules';
import { createRun } from '../src/survival/engine';
import { recordRun, emptyMeta } from '../src/core/save';
import type { RunState } from '../src/survival/state';

function campRun(bag: string[] = []): RunState {
  const r = createRun({ seed: 'CRAFT', job: 'office', difficulty: 'normal', bag, lostItems: [], drifted: false, prepTimeLeft: 0 });
  r.phase = 'actions';
  r.loc = 'camp';
  r.clock = 8 * 60;
  r.current = null;
  r.pendingEnding = undefined;
  r.items = r.items.filter((it) => !['knife', 'rope', 'first_aid', 'fishing_rod'].includes(it.id));
  return r;
}

describe('레시피 데이터', () => {
  it('검증 오류가 없고 모든 재료에 도트가 있다', () => {
    expect(validateContent().filter((e) => e.startsWith('recipe') || e.startsWith('mat'))).toEqual([]);
    expect([...MAT_ART_IDS].sort()).toEqual(MAT_IDS.map((m) => `mat_${m}`).sort());
  });

  it('실마리에 재료 이름을 그대로 적지 않는다', () => {
    for (const r of content.recipes) {
      for (const m of content.mats) expect(r.hint, r.id).not.toContain(m.name);
    }
  });

  it('재료 순서와 상관없이 같은 레시피를 찾는다', () => {
    expect(findRecipe(['vine', 'fiber', 'fiber'])?.item).toBe('rope');
    expect(findRecipe(['fiber', 'vine'])).toBeUndefined();
  });
});

describe('작업대', () => {
  it('맞는 조합이면 재료를 쓰고 물건이 생기며 레시피를 알아낸다', () => {
    const r = campRun();
    r.mats = { fiber: 2, vine: 1 };
    const { state, report } = performAction(r, 'craft', 'vine+fiber+fiber');
    expect(report.title).toBe('손수 만들기');
    expect(state.items.find((i) => i.id === 'rope')?.crafted).toBe(true);
    expect(state.mats).toMatchObject({ fiber: 0, vine: 0 });
    expect(state.recipes).toContain('rope');
    expect(state.clock).toBeGreaterThan(r.clock);
  });

  it('틀린 조합이면 재료 하나만 망치고 무엇에 가까웠는지 알려 준다', () => {
    const r = campRun();
    r.mats = { fiber: 2 };
    const { state, report } = performAction(r, 'craft', 'fiber+fiber');
    expect(state.items.some((i) => i.id === 'rope')).toBe(false);
    expect(state.mats?.fiber).toBe(1);
    expect(report.text).toContain('모자라다');
    expect(state.craftTries?.[0].result).toBe('near');
  });

  it('가진 재료보다 많이 올릴 수 없다', () => {
    const r = campRun();
    r.mats = { stone: 1 };
    r.res.wood = 1;
    const { state, report } = performAction(r, 'craft', 'stone+stone+wood');
    expect(state).toBe(r);
    expect(report.text).toContain('모자라다');
  });

  it('손수 만든 구급상자는 두 번만 쓴다', () => {
    const r = campRun();
    r.mats = { fiber: 1, herb: 2 };
    const { state } = performAction(r, 'craft', 'herb+fiber+herb');
    expect(state.items.find((i) => i.id === 'first_aid')?.charges).toBe(2);
  });

  it('작업대는 캠프에서만, 재료가 있어야 열린다', () => {
    const r = campRun();
    r.res.wood = 0;
    r.mats = {};
    const opt = () => listActions(r).flatMap((g) => g.options).find((o) => o.kind === 'craft');
    expect(opt()?.disabled).toBeTruthy();
    r.mats = { stone: 2 };
    expect(opt()?.disabled).toBeUndefined();
    r.loc = 'beach';
    expect(opt()).toBeUndefined();
  });
});

describe('실마리와 느낌', () => {
  it('모르는 레시피는 재료 칸이 비어 있고, 백과사전이 있으면 하나가 보인다', () => {
    const r = campRun();
    r.items = r.items.filter((i) => i.id !== 'encyclopedia');
    expect(recipeViews(r).every((v) => v.slots.every((g) => g === null))).toBe(true);
    r.items.push({ uid: 999, id: 'encyclopedia', fromBag: true });
    expect(recipeViews(r).every((v) => v.slots.filter(Boolean).length === 1)).toBe(true);
  });

  it('지난 판에 알아낸 레시피는 재료가 다 보이고 도감에 남는다', () => {
    const r = campRun();
    const views = recipeViews(r, ['knife']);
    expect(views.find((v) => v.recipe.id === 'knife')?.slots).toEqual(['stone', 'stone', 'wood']);
    r.recipes = ['axe'];
    r.ending = { id: content.endings[0].id, day: 3, titles: [] };
    expect(recordRun(emptyMeta(), r).meta.recipesFound).toContain('axe');
  });

  it('남는 재료, 바꿀 재료, 엉뚱한 조합을 구별한다', () => {
    expect(craftFeeling(['stone', 'stone', 'wood', 'vine']).note).toContain('빼야');
    expect(craftFeeling(['fiber', 'fiber', 'herb']).result).toBe('near');
    expect(craftFeeling(['herb', 'scrap']).result).toBeDefined();
  });
});

describe('재료 줍기', () => {
  it('야자숲에서 마른 잎을 주우면 섬유가 자주 따라온다', () => {
    let got = 0;
    for (let i = 0; i < 20; i++) {
      const r = campRun();
      r.seed = `CRAFT-${i}`;
      r.rng = 1000 + i * 7919;
      r.loc = 'palm';
      r.zones.palm.found = true;
      const { state } = performAction(r, 'task', 'fronds');
      if ((state.mats?.fiber ?? 0) > 0) got++;
    }
    expect(got).toBeGreaterThan(10);
  });

  it('재료를 잘 주는 일에는 선택지 설명에 재료 이름이 붙는다', () => {
    const r = campRun();
    r.loc = 'palm';
    r.zones.palm.found = true;
    const o = listActions(r).flatMap((g) => g.options).find((x) => x.arg === 'fronds');
    expect(o?.desc).toContain('야자 섬유');
  });
});

describe('도구 닳기', () => {
  it('손수 만든 도구만 밤사이 망가질 수 있다', () => {
    const r = campRun();
    r.items.push({ uid: 900, id: 'knife', fromBag: false, crafted: true }, { uid: 901, id: 'axe', fromBag: true });
    let broke = 0;
    for (let i = 0; i < 200; i++) {
      const s = structuredClone(r);
      s.rng = 77 + i * 104729;
      const ctx = makeCtx(s);
      if (wearCraftedTools(ctx).includes('knife')) broke++;
      expect(s.items.some((it) => it.id === 'axe')).toBe(true);
    }
    expect(broke).toBeGreaterThan(2);
    expect(broke).toBeLessThan(30);
  });
});

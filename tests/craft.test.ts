/**
 * 손수 만들기: 레시피 데이터, 작업대 판정, 틀렸을 때의 느낌, 재료 줍기.
 */
import { describe, expect, it } from 'vitest';
import { content, validateContent } from '../src/content';
import { MAT_IDS } from '../src/content/types';
import { MAT_ART_IDS } from '../src/art/itemArt';
import { performAction, listActions } from '../src/survival/actions';
import { craftFeeling, findRecipe, mergeParts, recipeViews, startParts, wearCraftedTools } from '../src/survival/craft';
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

describe('틀려도 맞게 넣은 재료는 밝혀진다', () => {
  const stocked = () => {
    const r = campRun();
    r.items = r.items.filter((i) => i.id !== 'encyclopedia');
    r.res.wood = 9;
    r.mats = { fiber: 9, vine: 9, stone: 9, shell: 9, scrap: 9, herb: 9, bamboo: 9, clay: 9, resin: 9, hide: 9 };
    return r;
  };
  const view = (s: RunState, id: string, meta: string[] = []) => recipeViews(s, meta).find((v) => v.recipe.id === id)!;
  const open = (s: RunState, id: string) => view(s, id).slots;

  it('구급상자 재료 셋 중 둘을 맞게 넣으면 그 둘만 물음표가 풀린다', () => {
    const { state, report } = performAction(stocked(), 'craft', 'fiber+herb+scrap>first_aid');
    expect(open(state, 'first_aid')).toEqual(['fiber', 'herb', null]);
    expect(report.text).toContain('구급상자에 거의 다 왔다');
    expect(report.notes.some((n) => n.includes('구급상자의 재료를 알아냈다: 야자 섬유, 약초.'))).toBe(true);
    expect(view(state, 'first_aid').known).toBe(false);
    expect(view(state, 'first_aid').fresh).toBe(true);
    expect(state.recipes ?? []).not.toContain('first_aid');
  });

  it('만들 것을 고르지 않아도 두 개 이상 맞은 설계도는 모두 밝혀진다', () => {
    const { state } = performAction(stocked(), 'craft', 'herb+vine+fiber');
    expect(open(state, 'first_aid')).toEqual(['fiber', 'herb', null]);
    expect(open(state, 'rope')).toEqual(['fiber', null, 'vine']);
    expect(open(state, 'knife')).toEqual([null, null, null]);
  });

  it('고른 것은 하나만 맞아도 밝혀지고, 고르지 않은 것은 하나로는 밝혀지지 않는다', () => {
    const { state } = performAction(stocked(), 'craft', 'herb+stone+scrap>first_aid');
    expect(open(state, 'first_aid')).toEqual([null, 'herb', null]);
    expect(open(state, 'salve')).toEqual([null, null]);
    expect(view(state, 'mirror').known).toBe(true); // 쇳조각+돌은 둘 다 맞았다
  });

  it('고른 것에 들어갈 재료가 하나도 없으면 그렇게 말하고 아무것도 밝히지 않는다', () => {
    const { state, report } = performAction(stocked(), 'craft', 'clay+hide>first_aid');
    expect(report.text).toContain('구급상자에 들어갈 재료는 하나도 없는');
    expect(state.recipeParts ?? {}).toEqual({});
  });

  it('같은 재료가 두 개 들면 넣은 개수만큼만 밝혀진다', () => {
    const { state } = performAction(stocked(), 'craft', 'herb+herb+stone>first_aid');
    expect(open(state, 'first_aid')).toEqual([null, 'herb', 'herb']);
  });

  it('여러 번 틀리며 모은 재료가 합쳐지고, 다 풀리면 만드는 법을 아는 것이 된다', () => {
    const a = performAction(stocked(), 'craft', 'herb+herb+stone>first_aid').state;
    const b = performAction(a, 'craft', 'fiber+clay>first_aid');
    expect(open(b.state, 'first_aid')).toEqual(['fiber', 'herb', 'herb']);
    expect(view(b.state, 'first_aid')).toMatchObject({ known: true, ready: true });
    expect(b.report.notes.join()).toContain('이제 만드는 법을 다 알 것 같다');
    // 만들어 본 것은 아니다. 처음 만들 때의 기쁨은 남는다
    const c = performAction(b.state, 'craft', 'fiber+herb+herb');
    expect(c.state.recipes).toContain('first_aid');
    expect(c.report.text).toContain('됐다!');
  });

  it('이미 아는 재료만 또 맞으면 새로 알아냈다고 하지 않는다', () => {
    const a = performAction(stocked(), 'craft', 'fiber+herb+scrap>first_aid').state;
    const b = performAction(a, 'craft', 'fiber+herb+scrap>first_aid');
    expect(b.report.notes.some((n) => n.includes('구급상자의 재료를'))).toBe(false);
    expect(view(b.state, 'first_aid').fresh).toBe(false);
    expect(open(b.state, 'first_aid')).toEqual(['fiber', 'herb', null]);
  });

  it('맞지 않은 재료는 밝히지 않고, 성공했을 때는 다른 설계도를 건드리지 않는다', () => {
    for (const a of ['fiber+herb+scrap', 'bamboo+clay+vine', 'wood+stone+shell', 'hide+resin']) {
      const { state } = performAction(stocked(), 'craft', a);
      const mix = a.split('+');
      for (const r of content.recipes) for (const g of state.recipeParts?.[r.id] ?? []) {
        expect(mix).toContain(g);
        expect(r.mix).toContain(g);
      }
    }
    const { state } = performAction(stocked(), 'craft', 'fiber+fiber+vine');
    expect(state.recipeParts).toBeUndefined();
  });

  it('없는 설계도를 골랐다고 해도 고르지 않은 것으로 친다', () => {
    for (const bad of ['nope', '__proto__', '']) {
      const { state } = performAction(stocked(), 'craft', `fiber+herb+scrap>${bad}`);
      expect(state.craftTries?.[0].goal).toBeUndefined();
      expect(open(state, 'first_aid')).toEqual(['fiber', 'herb', null]);
    }
  });

  it('백과사전의 실마리와 겹쳐도 칸을 두 번 채우지 않는다', () => {
    const r = stocked();
    r.items.push({ uid: 999, id: 'encyclopedia', fromBag: true });
    expect(open(r, 'first_aid')).toEqual(['fiber', null, null]);
    r.recipeParts = { first_aid: ['fiber'] };
    expect(open(r, 'first_aid')).toEqual(['fiber', null, null]);
    r.recipeParts = { first_aid: ['herb', 'herb'] };
    expect(view(r, 'first_aid').known).toBe(true);
  });

  it('밝혀진 재료는 도감에 남아 다음 판으로 이어진다', () => {
    const { state } = performAction(stocked(), 'craft', 'fiber+herb+scrap>first_aid');
    state.ending = { id: content.endings[0].id, day: 3, titles: [] };
    const meta = recordRun({ ...emptyMeta(), recipesFound: ['axe'], recipeParts: { first_aid: ['herb', 'herb'] } }, state).meta;
    expect(meta.recipeParts.first_aid).toEqual(['fiber', 'herb', 'herb']);
    const next = createRun({
      seed: 'NEXT', job: 'office', difficulty: 'normal', bag: [], lostItems: [], drifted: false, prepTimeLeft: 0,
      recipeParts: startParts(['axe'], { first_aid: ['fiber', 'herb'] }),
    });
    expect(open(next, 'first_aid').filter(Boolean)).toEqual(['fiber', 'herb']);
    expect(view(next, 'axe').known).toBe(true);
    expect(view(next, 'knife').known).toBe(false);
  });

  it('지난 판의 지식이 있어도 섬의 운은 그대로다', () => {
    const o = { seed: 'SAME', job: 'office', difficulty: 'normal', bag: [], lostItems: [], drifted: false, prepTimeLeft: 0 } as const;
    const a = createRun({ ...o, bag: [], lostItems: [] });
    const b = createRun({ ...o, bag: [], lostItems: [], recipeParts: startParts(['axe']) });
    expect({ ...b, recipeParts: undefined }).toEqual({ ...a, recipeParts: undefined });
  });

  it('예전 저장(밝혀진 재료 기록 없음)도 그대로 열린다', () => {
    const r = stocked();
    delete r.recipeParts;
    expect(recipeViews(r).every((v) => v.slots.every((g) => g === null))).toBe(true);
    r.ending = { id: content.endings[0].id, day: 3, titles: [] };
    const old = { ...emptyMeta() } as Partial<ReturnType<typeof emptyMeta>>;
    delete old.recipeParts;
    expect(recordRun(old as ReturnType<typeof emptyMeta>, r).meta.recipeParts).toEqual({});
  });

  it('알아낸 재료를 합칠 때 레시피에 든 개수를 넘지 않는다', () => {
    const kit = content.recipeMap.first_aid;
    expect(mergeParts(kit, ['herb', 'herb', 'herb'], ['stone'])).toEqual(['herb', 'herb']);
    expect(mergeParts(kit, ['herb'], ['herb'])).toEqual(['herb']);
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

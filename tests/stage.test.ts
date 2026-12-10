/**
 * 사건 무대: 어디서(scene), 누가(cast), 어떤 모습(look)으로 보일지 계산하는 부분.
 * 그림(islandArt.ts)은 캔버스가 필요해 여기서 다루지 않는다.
 */
import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import { PROP_IDS, SCENE_IDS } from '../src/content/types';
import { WEAR_DAYS, campModel, eventScene, lookFor, madeItems, placeStage, stageModel, wearOf } from '../src/island/scene';
import { CAMP_FACILITIES, ITEM_ART, YARD_H, campSpot, drawCampBack, drawCampYard, drawFresh, type Camp, type Spot } from '../src/island/campArt';
import { createRun } from '../src/survival/engine';
import type { Person, RunState } from '../src/survival/state';

function newRun(bag: string[] = []): RunState {
  return createRun({ seed: 'STAGE', job: 'office', difficulty: 'normal', bag, lostItems: [], drifted: false, prepTimeLeft: 0 });
}

function mate(over: Partial<Person> = {}): Person {
  return {
    id: 'c1', name: '민수', emoji: '🧑', hunger: 60, thirst: 60, health: 60, mental: 60,
    statuses: [], trust: 50, zeroMentalDays: 0, template: 'generic', ...over,
  };
}

describe('사건 무대 배경', () => {
  const at = (phase: RunState['phase'], loc: RunState['loc'], bed?: RunState['bed']) => ({ phase, loc, bed });

  it('scene 에 구역을 적은 사건은 그곳으로 간다', () => {
    expect(eventScene(at('evening', 'camp'), content.eventMap.B5)).toBe('cave');
    expect(eventScene(at('evening', 'camp'), content.eventMap.F2)).toBe('wreck');
  });

  it("그 밖의 사건은 지도의 '지금 여기'에서 벌어진다: 오늘 어디를 다녀왔든, 무슨 분류든", () => {
    // 정글에서 뱀을 밟은 날도, 저녁에 캠프로 돌아왔으면 저녁 사건은 캠프에서
    expect(eventScene(at('evening', 'camp'), content.eventMap.E8)).toBe('camp');
    expect(eventScene(at('evening', 'camp'), content.eventMap.D1)).toBe('camp');
    // 낮의 현장 사건은 서 있는 곳, 밖에서 자는 밤은 그곳, 아침엔 잔 곳
    expect(eventScene(at('field', 'jungle'), content.eventMap.E8)).toBe('jungle');
    expect(eventScene(at('evening', 'cave', 'cave'), content.eventMap.G2)).toBe('cave');
    expect(eventScene(at('morning', 'cave'), content.eventMap.G2)).toBe('cave');
    // 폭풍을 피해 동굴로 옮긴 밤 (잠자리만 정해지고 아직 캠프에 서 있다)
    expect(eventScene(at('evening', 'camp', 'cave'), content.eventMap.G2)).toBe('cave');
    // 'camp'라고 적은 사건은 '우리가 머무는 곳'
    const campScene = content.events.find((e) => e.scene === 'camp')!;
    expect(eventScene(at('evening', 'wreck', 'wreck'), campScene)).toBe('wreck');
  });

  it('배를 띄운 뒤에는 바다 위, 되돌아온 해변만 해변', () => {
    expect(eventScene(at('voyage', 'beach'), content.eventMap.G2)).toBe('sea');
    expect(eventScene(at('voyage', 'beach'), content.eventMap.V9R)).toBe('beach');
  });

  it('모든 사건이 그릴 수 있는 무대로 떨어진다', () => {
    const places = SCENE_IDS.filter((s) => s !== 'sea') as RunState['loc'][];
    for (const ev of content.events) {
      for (const phase of ['morning', 'field', 'evening', 'voyage'] as const) {
        for (const loc of places) expect(SCENE_IDS, ev.id).toContain(eventScene(at(phase, loc), ev));
      }
    }
  });
});

describe('사건 무대 등장인물', () => {
  it('주인공은 직업 옷, 동료는 유형 옷을 입는다', () => {
    const run = newRun();
    expect(lookFor(run.people[0], 'chef').outfit).toBe('chef');
    expect(lookFor(mate({ template: 'crew' }), 'chef').outfit).toBe('crew');
    expect(lookFor(mate({ template: undefined }), 'chef').outfit).toBe('generic');
  });

  it('같은 동료는 늘 같은 생김새, 다른 동료는 구분된다', () => {
    const a = lookFor(mate({ id: 'c1', name: '민수' }), 'office');
    expect(lookFor(mate({ id: 'c1', name: '민수', hunger: 5 }), 'office').variant).toBe(a.variant);
    expect(lookFor(mate({ id: 'c2', name: '지영' }), 'office').variant).not.toBe(a.variant);
  });

  it('상태이상과 바닥난 게이지가 모습에 드러난다', () => {
    const fine = lookFor(mate(), 'office');
    expect(fine).toMatchObject({ face: 'normal', bandage: false, cloud: false, sweat: false, germ: false, hunched: false, sitting: false });
    expect(lookFor(mate({ statuses: [{ id: 'injury', days: 1 }] }), 'office').bandage).toBe(true);
    expect(lookFor(mate({ statuses: [{ id: 'poisoning', days: 1 }] }), 'office').face).toBe('green');
    expect(lookFor(mate({ statuses: [{ id: 'heatstroke', days: 1 }] }), 'office')).toMatchObject({ face: 'red', sweat: true });
    expect(lookFor(mate({ statuses: [{ id: 'infection', days: 1 }] }), 'office')).toMatchObject({ face: 'pale', germ: true });
    expect(lookFor(mate({ statuses: [{ id: 'depression', days: 1 }] }), 'office').cloud).toBe(true);
    expect(lookFor(mate({ hunger: 10, thirst: 10, health: 20, mental: 15 }), 'office')).toMatchObject({
      hunched: true, sweat: true, sitting: true, cloud: true,
    });
  });

  it('사건이 없으면 무대도 없다', () => {
    expect(stageModel({ ...newRun(), current: null })).toBeNull();
  });

  it('캠프에는 일행 전원, 다른 구역에는 주인공과 사건 주인공만 선다', () => {
    const base = newRun();
    const people = [base.people[0], mate({ id: 'c1', name: '민수' }), mate({ id: 'c2', name: '지영' })];
    const atCamp = stageModel({ ...base, people, phase: 'evening', current: { id: 'G2', actorId: 'c2' } })!;
    expect(atCamp.scene).toBe('camp');
    expect(atCamp.time).toBe('evening');
    expect(atCamp.cast.map((c) => c.id)).toEqual([people[0].id, 'c2', 'c1']);
    expect(atCamp.cast[0].isPlayer).toBe(true);

    const away = stageModel({ ...base, people, phase: 'morning', current: { id: 'B5', actorId: 'c2' } })!;
    expect(away.scene).toBe('cave');
    expect(away.time).toBe('morning');
    expect(away.cast.map((c) => c.id)).toEqual([people[0].id, 'c2']);
  });

  it('개는 탐험에 따라오고 고양이는 캠프에 남는다. 실종 중이면 안 보인다', () => {
    const base = newRun();
    const pet = (kind: 'dog' | 'cat', missing = false) => ({ kind, name: '초코', hunger: 50, health: 50, missing, alive: true });
    const at = (id: string, p: RunState['pet']) => stageModel({ ...base, pet: p, current: { id } })!.pet;
    expect(at('B5', pet('dog'))).toBe('dog');
    expect(at('B5', pet('cat'))).toBeNull();
    expect(at('G2', pet('cat'))).toBe('cat');
    expect(at('G2', pet('dog', true))).toBeNull();
  });

  it('캠프 모습은 지은 시설을 따른다', () => {
    const base = { ...newRun(), current: { id: 'G2' } };
    expect(stageModel({ ...base, facilities: [] })!.camp).toMatchObject({ shelter: 'bag', fire: false, built: [], made: [], yard: false });
    expect(stageModel({ ...base, facilities: ['campfire', 'shelter'] })!.camp).toMatchObject({ shelter: 'shelter', fire: true });
    expect(stageModel({ ...base, facilities: ['shelter', 'hut'] })!.camp.shelter).toBe('hut');
  });
});

describe('캠프에 보이는 시설과 물건', () => {
  const houses = ['campfire', 'lean_to', 'shelter', 'hut'];
  const made = content.recipes.map((r) => r.item);
  const widths = [123, 128, 140, 155, 190, 230, 287];
  const full = (over: Partial<Camp> = {}): Camp => ({ shelter: 'hut', fire: true, built: CAMP_FACILITIES, wip: [], made, yard: true, ...over });
  /** 칠해진 점을 모은다 */
  const paint = (draw: (ctx: never) => void) => {
    const px = new Map<string, string>();
    const alphas = new Set<number>();
    const ctx = {
      fillStyle: '', globalAlpha: 1,
      fillRect(x: number, y: number, w: number, h: number) {
        expect([x, y, w, h].every(Number.isInteger)).toBe(true);
        alphas.add(ctx.globalAlpha);
        for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) px.set(`${x + i},${y + j}`, ctx.fillStyle);
      },
    };
    draw(ctx as never);
    expect(ctx.globalAlpha).toBe(1);
    const inside = (s: Spot) => [...px.keys()].filter((k) => {
      const [x, y] = k.split(',').map(Number);
      return x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h;
    }).length;
    return { px, inside, alphas };
  };

  it('집과 불을 뺀 모든 시설, 만들 수 있는 모든 물건에 캠프의 자리와 그림이 있다', () => {
    for (const f of content.facilities) {
      if (houses.includes(f.id)) continue;
      expect(CAMP_FACILITIES, f.id).toContain(f.id);
      expect(campSpot(f.id, 160), f.id).not.toBeNull();
    }
    for (const id of made) {
      expect(ITEM_ART[id], id).toBeDefined();
      expect(new Set(ITEM_ART[id].rows.map((r) => r.length)).size, `${id} 줄 길이`).toBe(1);
      expect(campSpot(id, 160), id).not.toBeNull();
    }
    expect(Object.keys(ITEM_ART).sort()).toEqual([...made].sort());
  });

  it('어느 화면 너비에서도 캠프 안에 들어간다', () => {
    for (const W of widths) for (const id of [...CAMP_FACILITIES, ...made]) {
      const s = campSpot(id, W)!;
      expect(s.x, `${id} ${W}`).toBeGreaterThanOrEqual(0);
      expect(s.x + s.w, `${id} ${W}`).toBeLessThanOrEqual(W);
      expect(s.y + s.h, `${id} ${W}`).toBeLessThanOrEqual(YARD_H);
    }
  });

  it('물건끼리 겹쳐 가리지 않는다', () => {
    for (const W of widths) made.forEach((a, i) => made.slice(i + 1).forEach((b) => {
      const p = campSpot(a, W)!;
      const q = campSpot(b, W)!;
      const over = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x);
      const tall = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y);
      expect(over > 1 && tall > 1, `${a} ${b} ${W}`).toBe(false);
    }));
  });

  it('하나만 만들어도 제자리에 그려지고, 만들지 않은 것은 그려지지 않는다', () => {
    const none = paint((c) => { drawCampBack(c, full({ built: [], made: [] }), 160); drawCampYard(c, full({ built: [], made: [] }), 160); });
    expect(none.px.size).toBe(0);
    for (const id of CAMP_FACILITIES) {
      const one = paint((c) => { drawCampBack(c, full({ built: [id], made: [] }), 160); drawCampYard(c, full({ built: [id], made: [] }), 160); });
      expect(one.inside(campSpot(id, 160)!), id).toBeGreaterThan(20);
    }
    for (const id of made) {
      const one = paint((c) => drawCampYard(c, full({ built: [], made: [id] }), 160));
      expect(one.inside(campSpot(id, 160)!), id).toBeGreaterThan(5);
    }
  });

  it('짓다 만 시설은 흐릿하게, 방금 생긴 것은 잠깐만 반짝인다', () => {
    const wip = paint((c) => drawCampBack(c, full({ built: [], wip: ['raft'], made: [] }), 160));
    expect(Math.max(...wip.alphas)).toBeLessThan(0.6);
    const camp = full({ fresh: ['axe'] });
    expect(paint((c) => drawFresh(c, camp, 160, 1)).px.size).toBeGreaterThan(0);
    expect(paint((c) => drawFresh(c, camp, 160, 40)).px.size).toBe(0);
    expect(paint((c) => drawFresh(c, full({ yard: false, fresh: ['axe'] }), 160, 1)).px.size).toBe(0);
  });

  it('손수 만든 것만 보인다: 챙겨 온 것·다 쓴 것은 빼고, 챙겨 온 것에 보태 만든 것은 넣는다', () => {
    const run = newRun(['axe']);
    expect(madeItems(run)).toEqual([]);
    const item = (id: string, over = {}) => ({ uid: 900, id, fromBag: false, crafted: true, ...over });
    expect(madeItems({ ...run, items: [item('rope')] })).toEqual(['rope']);
    expect(madeItems({ ...run, items: [item('torch', { charges: 0 })] })).toEqual([]);
    expect(madeItems({ ...run, items: [item('first_aid', { crafted: undefined, fromBag: true, charges: 4 })], recipes: ['first_aid'] })).toEqual(['first_aid']);
  });

  it('낮의 캠프에는 앞마당이 열리고, 사건 카드와 결말 장면은 뒷줄까지만 보인다', () => {
    const base = { ...newRun(), phase: 'actions' as const, loc: 'camp' as const, facilities: ['well' as const] };
    expect(placeStage(base)!.camp).toMatchObject({ built: ['well'], yard: true });
    expect(placeStage({ ...base, facilities: ['raft'] })!.camp.yard).toBe(false);
    expect(placeStage({ ...base, facilities: [], buildProgress: { garden: 1 } })!.camp).toMatchObject({ wip: ['garden'], yard: true });
    expect(stageModel({ ...base, current: { id: 'G2' } })!.camp).toMatchObject({ built: ['well'], yard: false });
    expect(campModel(base, false).yard).toBe(false);
  });
});

describe('사건 무대 반응', () => {
  const base = { ...newRun(), facilities: ['campfire' as const] };

  it('저녁 캠프에 모닥불이 있을 때만 불가에 둘러앉는다', () => {
    const at = (over: Partial<RunState>) => stageModel({ ...base, current: { id: 'G2' }, ...over })!.fireside;
    expect(at({ phase: 'evening' })).toBe(true);
    expect(at({ phase: 'morning' })).toBe(false);
    expect(at({ phase: 'evening', facilities: [] })).toBe(false);
    // 캠프 밖 사건은 모닥불이 있어도 서서 겪는다
    expect(at({ phase: 'evening', current: { id: 'B5' } })).toBe(false);
  });

  it('고르기 전과 판정 없는 선택지에는 반응이 없다', () => {
    expect(stageModel({ ...base, current: { id: 'G2' } })!.reaction).toBeNull();
    const plain = { choiceIndex: 0, text: '', deltas: {} };
    expect(stageModel({ ...base, current: { id: 'G2', resolved: plain } })!.reaction).toBeNull();
  });

  it('판정 결과가 그대로 반응이 된다', () => {
    for (const result of ['crit', 'ok', 'fail', 'fumble'] as const) {
      const resolved = { choiceIndex: 0, text: '', deltas: {}, check: { chance: 50, roll: 10, result } };
      expect(stageModel({ ...base, current: { id: 'G2', resolved } })!.reaction).toBe(result);
    }
  });
});

describe('사건 무대 세월과 소품', () => {
  it('날이 갈수록 외모가 한 단계씩 바뀐다', () => {
    expect(wearOf(1)).toBe(0);
    expect(WEAR_DAYS.map((d) => wearOf(d - 1))).toEqual([0, 1, 2]);
    expect(WEAR_DAYS.map(wearOf)).toEqual([1, 2, 3]);
    expect(wearOf(40)).toBe(3);
  });

  it('무대에 선 모두가 오늘 날짜만큼 꾀죄죄하고, 수염은 주인공만 자란다', () => {
    const run = { ...newRun(), day: WEAR_DAYS[1], current: { id: 'G2' } };
    const cast = stageModel({ ...run, people: [run.people[0], mate()] })!.cast;
    expect(cast.map((c) => c.look.wear)).toEqual([2, 2]);
    expect(cast.map((c) => c.look.beardGrows)).toEqual([true, false]);
    expect(stageModel({ ...run, day: 1 })!.cast[0].look.wear).toBe(0);
  });

  it('사건에 적힌 소품이 무대에 선다', () => {
    const base = newRun();
    expect(stageModel({ ...base, current: { id: 'E2' } })!.prop).toBe('boar');
    expect(stageModel({ ...base, current: { id: 'G2' } })!.prop).toBeNull();
    for (const ev of content.events) if (ev.prop) expect(PROP_IDS, ev.id).toContain(ev.prop);
  });
});

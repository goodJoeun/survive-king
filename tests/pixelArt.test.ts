import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import { ITEM_ART_IDS, ITEM_ICON_SIZE, RESOURCE_ART, paintItem } from '../src/art/itemArt';
import { ENDING_SCENES, endingStage } from '../src/island/endingScene';
import { SCENE_IDS, WEATHERS } from '../src/content/types';
import { UI_ICON_IDS, STATUS_ART, WEATHER_ART, FACILITY_ART } from '../src/art/uiArt';
import { STATUS_INFO } from '../src/survival/state';
import { createRun } from '../src/survival/engine';

function pixels(id: string): string {
  const buffer = Array<string>(ITEM_ICON_SIZE ** 2).fill('');
  const ctx = {
    fillStyle: '' as string | CanvasGradient | CanvasPattern,
    clearRect() { buffer.fill(''); },
    fillRect(x: number, y: number, w: number, h: number) {
      expect([x, y, w, h].every(Number.isInteger), id).toBe(true);
      expect(x, id).toBeGreaterThanOrEqual(0); expect(y, id).toBeGreaterThanOrEqual(0);
      expect(w, id).toBeGreaterThan(0); expect(h, id).toBeGreaterThan(0);
      expect(x + w, id).toBeLessThanOrEqual(ITEM_ICON_SIZE);
      expect(y + h, id).toBeLessThanOrEqual(ITEM_ICON_SIZE);
      for (let py = y; py < y + h; py++) for (let px = x; px < x + w; px++) buffer[py * ITEM_ICON_SIZE + px] = String(ctx.fillStyle);
    },
  };
  paintItem(ctx, id);
  expect(buffer.filter(Boolean).length, id).toBeGreaterThan(20);
  return buffer.join(',');
}
describe('공용 픽셀 아이템 원화', () => {
  it('모든 콘텐츠 물건에 도트가 있고 각 아이템을 다른 모양으로 구별한다', () => {
    expect([...ITEM_ART_IDS].sort()).toEqual(content.items.map(i => i.id).sort());
    expect(new Set(ITEM_ART_IDS.map(pixels)).size).toBe(content.items.length);
  });
  it('모르는 물건은 같은 미지 아이콘으로 표시한다', () => {
    expect(pixels('not-an-item')).toBe(pixels('unknown'));
    expect(pixels('__proto__')).toBe(pixels('unknown'));
  });
});
describe('엔딩의 마지막 장면', () => {
  it('모든 엔딩을 그림으로 표현하고 실패 엔딩에 살아 있는 일행을 세우지 않는다', () => {
    expect(Object.keys(ENDING_SCENES).sort()).toEqual(content.endings.map(e => e.id).sort());
    for (const e of content.endings) {
      const run = createRun({ seed: 'ENDING-ART', job: 'chef', difficulty: 'normal', bag: ['dog'], lostItems: [], drifted: false, prepTimeLeft: 0 });
      run.ending = { id: e.id, day: 28, titles: [] };
      const model = endingStage(run);
      expect(SCENE_IDS).toContain(model.scene);
      expect(ENDING_SCENES[e.id].label.length).toBeGreaterThan(0);
      if (e.grade === 'dead') {
        expect(model.cast).toHaveLength(0); expect(model.pet).toBeNull(); expect(model.reaction).toBeNull();
      } else {
        expect(model.cast[0].look.outfit).toBe('chef'); expect(model.cast[0].look.wear).toBe(3);
      }
    }
  });
});

describe('공통 날씨·상태·메뉴 아이콘', () => {
  it('HUD 원화가 24px 경계 안에서 그려지고 서로 다른 역할을 구별한다', () => {
    expect(new Set(UI_ICON_IDS.map(pixels)).size).toBe(UI_ICON_IDS.length);
  });
  it('모든 날씨와 상태 이상에 픽셀 아이콘이 연결되어 있다', () => {
    const known = new Set([...UI_ICON_IDS, ...ITEM_ART_IDS, ...Object.values(RESOURCE_ART)]);
    for (const facility of content.facilities) expect(known.has(FACILITY_ART[facility.id])).toBe(true);
    for (const weather of WEATHERS) expect(UI_ICON_IDS).toContain(WEATHER_ART[weather]);
    for (const status of Object.keys(STATUS_INFO) as (keyof typeof STATUS_ART)[]) expect(UI_ICON_IDS).toContain(STATUS_ART[status]);
    for (const id of ['ui-health','ui-mental','ui-trust','ui-bag','ui-journal','ui-menu','ui-close','ui-back','ui-dice','ui-sound-on','ui-sound-off','ui-pause']) expect(UI_ICON_IDS).toContain(id);
  });
});

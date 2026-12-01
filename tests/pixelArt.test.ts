import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import { ITEM_ART_IDS, ITEM_ICON_SIZE, RESOURCE_ART, paintItem } from '../src/art/itemArt';
import { ENDING_SCENES, endingStage } from '../src/island/endingScene';
import { SCENE_IDS, WEATHERS } from '../src/content/types';
import { UI_ICON_IDS, STATUS_ART, WEATHER_ART, FACILITY_ART } from '../src/art/uiArt';
import { STATUS_INFO } from '../src/survival/state';
import { createRun } from '../src/survival/engine';
import { COVER_H, COVER_W, renderCover } from '../src/art/coverArt';
import { Raster } from '../src/art/raster';
import { BUST, CAST, characterAt, characterSprite, JOB_ART_H, JOB_ART_W, poseOf } from '../src/art/heroArt';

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

describe('표지의 세 사람', () => {
  const JOBS = ['office', 'chef', 'reservist'] as const;
  const diff = (a: Raster, b: Raster) => a.px.reduce((n, c, i) => n + (c !== b.px[i] ? 1 : 0), 0);
  it('세 직업 모두 먹선까지 잘리지 않고, 저마다 다르게 촘촘히 그려진다', () => {
    for (const job of JOBS) {
      const r = characterSprite(job);
      expect([r.w, r.h]).toEqual([JOB_ART_W, JOB_ART_H]);
      const filled = [...r.px].filter((c) => c >= 0);
      expect(filled.length, job).toBeGreaterThan(6000);
      expect(new Set(filled).size, job).toBeGreaterThan(40);
      r.px.forEach((c, i) => {
        const x = i % r.w, y = Math.floor(i / r.w);
        if (c >= 0) expect(x > 0 && y > 0 && x < r.w - 1 && y < r.h - 1, `${job} ${x},${y}`).toBe(true);
      });
    }
    expect(diff(characterSprite('office'), characterSprite('chef'))).toBeGreaterThan(3000);
  });
  it('직업 카드의 상반신과 표지의 자리가 원화 안에 있다', () => {
    expect(BUST.x + BUST.w).toBeLessThanOrEqual(JOB_ART_W);
    expect(BUST.y + BUST.h).toBeLessThanOrEqual(JOB_ART_H);
    expect(CAST.map((c) => c.job)).toEqual(JOBS);
    for (const c of CAST) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x + JOB_ART_W).toBeLessThanOrEqual(COVER_W);
      expect(c.y + JOB_ART_H).toBeLessThanOrEqual(COVER_H);
    }
  });
  it('정지 화면(tick 1)에서는 눈을 뜨고, 이따금 깜빡이고 넥타이가 날린다', () => {
    for (const job of JOBS) {
      expect(diff(characterAt(job, 1), characterSprite(job))).toBe(0);
      const blink = diff(characterSprite(job, true), characterSprite(job));
      expect(blink, job).toBeGreaterThan(20);
      expect(blink, job).toBeLessThan(250);
      expect(Array.from({ length: 26 }, (_, t) => poseOf(job, t)).filter((p) => p.startsWith('true'))).toHaveLength(1);
    }
    expect(diff(characterSprite('office', false, true), characterSprite('office'))).toBeGreaterThan(50);
  });
});

describe('표지 원화', () => {
  it('빈 곳 없이 채워지고, 같은 순간은 늘 같으며, 물결과 연기만 조금 움직인다', () => {
    const a = renderCover(1);
    expect([a.w, a.h]).toEqual([COVER_W, COVER_H]);
    expect(a.px.every((c) => c >= 0 && c <= 0xffffff)).toBe(true);
    expect(new Set(a.px).size).toBeGreaterThan(300);
    expect([...renderCover(1).px]).toEqual([...a.px]);
    const moved = renderCover(4).px.reduce((n, c, i) => n + (c !== a.px[i] ? 1 : 0), 0);
    expect(moved).toBeGreaterThan(50);
    expect(moved).toBeLessThan(a.px.length * 0.05);
  });
  it('겹을 얹어도 다른 곳을 더럽히지 않고, 빈 겹을 다시 써도 앞 그림이 남지 않는다', () => {
    const r = new Raster(20, 20);
    r.part((l) => l.rect(2, 2, 4, 4, '#ff0000'));
    r.part((l) => l.rect(12, 12, 4, 4, '#00ff00'));
    expect(r.get(3, 3)).toBe(0xff0000);
    expect(r.get(13, 13)).toBe(0x00ff00);
    expect(r.get(9, 9)).toBe(-1);
    expect([...r.px].filter((c) => c === 0xff0000)).toHaveLength(16);
    expect([...r.px].filter((c) => c >= 0)).toHaveLength(2 * (16 + 16));
    expect([...r.minus(new Raster(20, 20)).px]).toEqual([...r.px]);
  });
});

/**
 * 캠프에 놓인 것들: 지은 시설과 손수 만든 물건.
 * 자리는 시설·물건마다 정해져 있어 무엇을 먼저 만들어도 그 자리에 놓인다.
 * - 뒷줄(사람 뒤): 울타리·돌그물·뗏목·창고·신호탑·회관
 * - 앞마당 1열: 침상·빗물받이·텃밭·우물·훈제대·화덕
 * - 앞마당 2열: 공구 걸이·살림 자리·빨랫줄·덫
 * 앞마당은 낮에 캠프에 서 있는 큰 무대에만 펼친다 (사건 카드와 결말 장면은 뒷줄까지).
 */
import type { FacilityId } from '../content/types';

type Ctx = Pick<CanvasRenderingContext2D, 'fillStyle' | 'fillRect' | 'globalAlpha'>;

/** 앞마당까지 펼친 캠프 무대의 높이 (보통 무대는 64) */
export const YARD_H = 97;
/** 뒷줄이 서는 땅 */
const BACK = 51;
const ROW1 = 75;
const ROW2 = 95;
const INK = '#2b2220';

export interface Camp {
  shelter: 'bag' | 'lean_to' | 'shelter' | 'hut';
  fire: boolean;
  /** 다 지은 시설 / 짓다 만 시설 */
  built: FacilityId[];
  wip: FacilityId[];
  /** 손수 만들어 지금 가지고 있는 물건 */
  made: string[];
  /** 앞마당까지 보이는 무대인가 */
  yard: boolean;
  /** 방금 새로 생긴 것 (반짝인다) */
  fresh?: string[];
  rank?: number;
  pennants?: string[];
}

/** 무대에서 차지하는 칸. 아래(y+h)가 땅에 닿는다 */
export interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const YARD_FACILITIES: FacilityId[] = ['bed', 'rain_catcher', 'garden', 'well', 'smoker', 'stove'];
const BACK_FACILITIES: FacilityId[] = ['fence', 'fish_weir', 'raft', 'storehouse', 'signal_tower', 'town_hall'];
export const CAMP_FACILITIES: FacilityId[] = [...BACK_FACILITIES, ...YARD_FACILITIES];

/** 공구 걸이·살림 자리·빨랫줄·덫: 모둠 안에서의 자리 (모둠 왼쪽 위 기준) */
const GROUPS: { w: number; h: number; items: Record<string, [x: number, y: number]> }[] = [
  { w: 42, h: 18, items: { knife: [3, 5], axe: [8, 5], shovel: [13, 5], spear: [19, 5], fishing_rod: [23, 5], net: [29, 5], rope: [34, 5] } },
  {
    w: 40,
    h: 17,
    items: { pot: [1, 2], clay_pot: [11, 2], bamboo_flask: [21, 1], first_aid: [26, 2], torch: [36, 0], salve: [2, 11], mirror: [9, 10], whistle: [16, 12], fire_drill: [22, 10], necklace: [32, 10] },
  },
  { w: 34, h: 18, items: { straw_cape: [1, 4], hide_vest: [8, 4], grass_blanket: [17, 4], tarp: [26, 4] } },
  { w: 10, h: 18, items: { fish_trap: [0, 0], snare: [0, 10] } },
];

const SIZE: Record<string, [w: number, h: number]> = {
  bed: [20, 8], rain_catcher: [11, 14], garden: [24, 9], well: [13, 14], smoker: [13, 13], stove: [12, 10],
  storehouse: [18, 18], signal_tower: [12, 34], town_hall: [24, 22], raft: [22, 18], fish_weir: [22, 5],
};

/** 같은 간격으로 늘어놓는다. 자리가 좁으면 조금 겹친다 */
function spread(widths: number[], W: number): number[] {
  const gap = Math.max(-3, (W - 3 - widths.reduce((a, b) => a + b, 0)) / (widths.length - 1));
  let x = 1.5;
  return widths.map((w) => {
    const at = Math.round(x);
    x += w + gap;
    return at;
  });
}

function groupSpots(W: number): Spot[] {
  const xs = spread(GROUPS.map((g) => g.w), W);
  return GROUPS.map((g, i) => ({ x: xs[i], y: ROW2 - g.h, w: g.w, h: g.h }));
}

/** 시설과 물건이 놓이는 자리. 캠프 그림에 없는 것은 null */
export function campSpot(id: string, W: number): Spot | null {
  if (id === 'fence') return { x: 0, y: BACK - 7, w: W, h: 6 };
  const size = SIZE[id];
  if (size) {
    const [w, h] = size;
    const row = YARD_FACILITIES.indexOf(id as FacilityId);
    if (row >= 0) return { x: spread(YARD_FACILITIES.map((f) => SIZE[f][0]), W)[row], y: ROW1 - h, w, h };
    if (id === 'fish_weir') return { x: W - 44, y: 37, w, h };
    // 뗏목은 회관 왼쪽 물가에 매어 둔다
    if (id === 'raft') return { x: campSpot('town_hall', W)!.x - w, y: 47 - h, w, h };
    // 가방과 야자수 사이에 창고 · 신호탑 · 회관
    const free = W - 19 - 43;
    const at = { storehouse: 0.15, signal_tower: 0.5, town_hall: 0.82 }[id] ?? 0.5;
    return { x: Math.round(43 + free * at - w / 2), y: BACK - h, w, h };
  }
  const gi = GROUPS.findIndex((g) => g.items[id]);
  if (gi < 0) return null;
  const [dx, dy] = GROUPS[gi].items[id];
  const [w, h] = [ITEM_ART[id].rows[0].length, ITEM_ART[id].rows.length];
  const g = groupSpots(W)[gi];
  return { x: g.x + dx, y: g.y + dy, w, h };
}

// ─────────────── 손수 만든 물건 ───────────────

const PAL: Record<string, string> = {
  K: INK, w: '#8a6239', W: '#b9875a', d: '#5a3a22', s: '#8d8a84', S: '#c9d3d9', g: '#3f9a54', G: '#2c6e3c', l: '#8fb862',
  y: '#d9b45a', Y: '#f0d488', r: '#d9493a', R: '#a8321f', o: '#f2762e', O: '#ffd84d', c: '#b5653f', C: '#d98a5e',
  b: '#6fc3ee', B: '#3b6fd1', t: '#f3f0e6', n: '#7a4e2c', N: '#a06a3c',
};

export const ITEM_ART: Record<string, { rows: string[] }> = {
  // 공구 걸이
  knife: { rows: ['.w.', '.w.', 'KKK', 'SSs', 'SSs', 'SSs', '.S.'] },
  axe: { rows: ['.w...', 'KwKK.', 'KwSSK', 'KwSsK', '.wKK.', '.w...', '.w...', '.w...', '.w...', '.w...'] },
  shovel: { rows: ['.w..', '.w..', '.w..', '.w..', '.w..', 'KKKK', 'KSsK', 'KSsK', 'KSsK', '.KK.'] },
  spear: { rows: ['.S.', 'SSs', 'SSs', '.y.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.'] },
  fishing_rod: { rows: ['wt...', 'w.t..', 'w..t.', 'w..t.', 'w..t.', 'w..t.', 'w..t.', 'wK.s.', 'wK.ss', 'w..s.', 'w....', 'w....'] },
  net: { rows: ['ttttt', 't.t.t', '.t.t.', 't.t.t', '.t.t.', 't.t.t', '.t.t.', 's.s.s'] },
  rope: { rows: ['.yyyy.', 'yY..Yy', 'y....y', 'y....y', 'yY..Yy', '.yyyy.', '..yy..', '..yy..', '...y..'] },
  // 살림 자리
  pot: { rows: ['.KKKKKK.', 'KSSSSSSK', 'KKKKKKKK', 'KsSsssSK', 'KsSssssK', 'KsssssSK', '.KKKKKK.'] },
  clay_pot: { rows: ['..KKKK..', '..KCCK..', '.KCCccK.', 'KCCccccK', 'KCCccccK', 'KCcccccK', '.KKKKKK.'] },
  bamboo_flask: { rows: ['.K.', 'KdK', 'KlK', 'KKK', 'KlK', 'KgK', 'KKK', 'KlK', 'KgK'] },
  first_aid: { rows: ['..KKKK..', '.K....K.', 'KKKKKKKK', 'KtttrttK', 'KttrrrtK', 'KtttrttK', 'KKKKKKKK'] },
  torch: { rows: ['.O.', 'OoO', 'oro', 'KKK', '.w.', '.w.', '.w.', '.w.', '.w.'] },
  salve: { rows: ['KKKKK', 'KgglK', 'KcccK', '.KKK.'] },
  mirror: { rows: ['.KKK.', 'KbtbK', 'KtbbK', 'KbbbK', '.KKK.'] },
  whistle: { rows: ['KKKK.', 'KllgK', 'KKKK.'] },
  fire_drill: { rows: ['...w....', '.y.w..y.', '..yww.y.', '...w.y..', 'KKKKKKKK', 'KnnnnnNK'] },
  necklace: { rows: ['.ttt.', 't...t', 't...t', '.t.t.', '..b..'] },
  // 빨랫줄
  straw_cape: { rows: ['.KKKK.', 'KyYyYK', 'KYyYyK', 'KyYyYK', 'KYyYyK', 'KyYyYK', 'yYyYyY', 'Y.yY.y'] },
  hide_vest: { rows: ['KK..KKK', 'KNKKKNK', 'KNNdNNK', 'KNNdNNK', 'KNNdNNK', 'KNNdNNK', 'KKKKKKK'] },
  grass_blanket: { rows: ['KKKKKKK', 'KglglgK', 'KlglglK', 'KglglgK', 'KlglglK', 'KglglgK', 'KlglglK', 'G.G.G.G'] },
  tarp: { rows: ['KKKKKKK', 'KBBBBBK', 'KBbBBBK', 'KBBBBBK', 'KBBBbBK', 'KBBBBBK', 'KBBBBBK', 'KKKKKKK'] },
  // 덫
  fish_trap: { rows: ['..KKKKKK..', '.KyYyYyYK.', 'KyKyKyKyKK', 'KYyYyYyYdK', 'KyKyKyKyKK', '.KYyYyYyK.', '..KKKKKK..'] },
  snare: { rows: ['w.......w.', 'w..yyy..w.', 'w.y...y.w.', 'wyy...yyw.', 'w.y...y.w.', 'w..yyy..w.', 'K.......K.'] },
};

// ─────────────── 그리기 ───────────────

function r(ctx: Ctx, color: string, x: number, y: number, w = 1, h = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function shadow(ctx: Ctx, s: Spot) {
  const a = ctx.globalAlpha;
  ctx.globalAlpha = a * 0.16;
  r(ctx, '#000000', s.x, s.y + s.h - 1, s.w, 2);
  ctx.globalAlpha = a;
}

function rows(ctx: Ctx, art: readonly string[], x: number, y: number) {
  art.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (PAL[row[i]]) r(ctx, PAL[row[i]], x + i, y + j);
  });
}

const FACILITY: Partial<Record<FacilityId, (ctx: Ctx, s: Spot) => void>> = {
  fence: (ctx, { x, y, w }) => {
    r(ctx, '#6b4a2a', x, y + 2, w, 1);
    r(ctx, '#6b4a2a', x, y + 4, w, 1);
    for (let i = 2; i < w - 2; i += 6) {
      r(ctx, INK, x + i, y, 2, 6);
      r(ctx, '#b9875a', x + i, y + 1, 1, 5);
    }
  },
  fish_weir: (ctx, { x, y, w }) => {
    for (let i = 0; i < w; i += 3) {
      const dy = Math.round(Math.sin((i / w) * Math.PI) * 3);
      r(ctx, '#55606a', x + i, y + dy, 3, 2);
      r(ctx, '#b3b0a8', x + i, y + dy, 2, 1);
    }
    r(ctx, '#dff3fb', x + 8, y, 3, 1);
  },
  raft: (ctx, { x, y, h, w }) => {
    r(ctx, INK, x + 9, y, 2, h - 4);
    for (let i = 0; i < 9; i++) r(ctx, i % 4 === 0 ? '#e8d9b0' : '#f3f0e6', x + 11, y + 1 + i, Math.max(1, Math.round(i * 0.9)), 1);
    for (let i = 0; i < 2; i++) {
      r(ctx, INK, x, y + h - 6 + i * 3, w, 3);
      r(ctx, '#a8743f', x + 1, y + h - 6 + i * 3, w - 2, 2);
    }
    r(ctx, '#e8d9b0', x + 4, y + h - 6, 1, 5);
    r(ctx, '#e8d9b0', x + w - 5, y + h - 6, 1, 5);
  },
  storehouse: (ctx, { x, y }) => {
    for (let i = 0; i < 6; i++) {
      r(ctx, INK, x + 3 - Math.ceil(i / 2), y + i, 12 + Math.ceil(i / 2) * 2, 1);
      r(ctx, i % 2 ? '#7c5333' : '#8c5a3c', x + 4 - Math.ceil(i / 2), y + i, 10 + Math.ceil(i / 2) * 2, 1);
    }
    r(ctx, INK, x + 1, y + 6, 16, 12);
    r(ctx, '#b9875a', x + 2, y + 6, 14, 11);
    for (let i = 8; i < 17; i += 3) r(ctx, '#8c5a3c', x + 2, y + i, 14, 1);
    r(ctx, INK, x + 6, y + 8, 7, 10);
    r(ctx, '#e8c06a', x + 7, y + 9, 2, 3);
    r(ctx, '#d9493a', x + 10, y + 13, 2, 4);
    r(ctx, '#8fb862', x + 7, y + 13, 2, 4);
  },
  signal_tower: (ctx, { x, y, h }) => {
    for (let i = 8; i < h; i++) {
      const in1 = Math.round((1 - (i - 8) / (h - 8)) * 3);
      r(ctx, INK, x + in1, y + i, 2, 1);
      r(ctx, '#8a6239', x + in1, y + i, 1, 1);
      r(ctx, INK, x + 10 - in1, y + i, 2, 1);
    }
    for (const i of [13, 20, 27]) r(ctx, '#6b4a2a', x + 2, y + i, 8, 1);
    r(ctx, INK, x, y + 6, 12, 3);
    r(ctx, '#b9875a', x + 1, y + 7, 10, 1);
    // 꼭대기의 화톳불
    r(ctx, '#6b4a2a', x + 3, y + 5, 6, 1);
    r(ctx, '#f2762e', x + 4, y + 2, 4, 3);
    r(ctx, '#ffd84d', x + 5, y + 1, 2, 4);
    r(ctx, '#f2762e', x + 6, y, 1, 1);
  },
  town_hall: (ctx, { x, y }) => {
    for (let i = 0; i < 9; i++) {
      r(ctx, INK, x + 11 - i, y + i, 2 + i * 2, 1);
      if (i) r(ctx, i % 2 ? '#c9663f' : '#a8482a', x + 12 - i, y + i, i * 2, 1);
    }
    r(ctx, INK, x + 1, y + 9, 22, 13);
    r(ctx, '#c79a6a', x + 2, y + 9, 20, 12);
    for (let i = 5; i < 21; i += 4) r(ctx, '#9a6f45', x + i, y + 9, 1, 12);
    r(ctx, INK, x + 9, y + 12, 6, 10);
    r(ctx, '#3a2a1c', x + 10, y + 13, 4, 9);
    // 규칙을 적은 판
    r(ctx, INK, x + 16, y + 12, 6, 6);
    r(ctx, '#f3f0e6', x + 17, y + 13, 4, 4);
    r(ctx, '#8d8a84', x + 17, y + 14, 3, 1);
    r(ctx, '#d9493a', x + 12, y + 2, 1, 1);
  },
  bed: (ctx, { x, y }) => {
    r(ctx, INK, x, y + 2, 20, 5);
    r(ctx, '#8fb862', x + 1, y + 3, 18, 1);
    r(ctx, '#5f9a4a', x + 1, y + 4, 18, 1);
    for (let i = 4; i < 19; i += 4) r(ctx, '#3f7a3a', x + i, y + 3, 1, 2);
    r(ctx, INK, x + 1, y + 1, 6, 3);
    r(ctx, '#f3e2bd', x + 2, y + 1, 4, 2);
    r(ctx, '#6b4a2a', x + 1, y + 6, 1, 2);
    r(ctx, '#6b4a2a', x + 18, y + 6, 1, 2);
  },
  rain_catcher: (ctx, { x, y }) => {
    r(ctx, INK, x, y, 2, 14);
    r(ctx, INK, x + 9, y, 2, 14);
    r(ctx, '#3b6fd1', x + 1, y + 1, 9, 1);
    r(ctx, '#6fa8e8', x + 2, y + 2, 7, 1);
    r(ctx, '#3b6fd1', x + 3, y + 3, 5, 1);
    r(ctx, '#3b6fd1', x + 4, y + 4, 3, 1);
    r(ctx, '#bfe6fa', x + 5, y + 6, 1, 2);
    r(ctx, INK, x + 2, y + 9, 7, 5);
    r(ctx, '#b9875a', x + 3, y + 10, 5, 3);
    r(ctx, '#6fc3ee', x + 3, y + 9, 5, 1);
  },
  garden: (ctx, { x, y, w, h }) => {
    r(ctx, INK, x, y + 3, w, h - 3);
    r(ctx, '#7a5230', x + 1, y + 4, w - 2, h - 5);
    r(ctx, '#5a3a22', x + 1, y + 6, w - 2, 1);
    for (let i = 2; i < w - 2; i += 4) {
      r(ctx, '#2c6e3c', x + i + 1, y + 2, 1, 3);
      r(ctx, '#5fb04a', x + i, y + 1 + ((i >> 2) % 2), 3, 1);
      r(ctx, '#8cd26a', x + i + 1, y + ((i >> 2) % 2), 1, 1);
      r(ctx, '#5fb04a', x + i, y + 7, 2, 1);
    }
    r(ctx, '#d9493a', x + 6, y + 3, 1, 1);
    r(ctx, '#d9493a', x + 15, y + 3, 1, 1);
  },
  well: (ctx, { x, y }) => {
    r(ctx, INK, x + 1, y, 11, 2);
    r(ctx, '#c08a2e', x + 2, y, 9, 1);
    r(ctx, '#6b4a2a', x + 2, y + 2, 1, 6);
    r(ctx, '#6b4a2a', x + 10, y + 2, 1, 6);
    r(ctx, '#e8d9b0', x + 6, y + 2, 1, 3);
    r(ctx, INK, x + 5, y + 5, 3, 3);
    r(ctx, '#b9875a', x + 6, y + 5, 1, 2);
    r(ctx, INK, x, y + 8, 13, 6);
    r(ctx, '#8d8a84', x + 1, y + 9, 11, 4);
    r(ctx, '#2a5a8a', x + 2, y + 8, 9, 1);
    for (const [dx, dy] of [[1, 9], [5, 9], [9, 9], [3, 11], [7, 11]]) r(ctx, '#b3b0a8', x + dx, y + dy, 2, 1);
  },
  smoker: (ctx, { x, y }) => {
    r(ctx, INK, x, y + 1, 1, 12);
    r(ctx, INK, x + 12, y + 1, 1, 12);
    r(ctx, '#8a6239', x, y + 2, 13, 1);
    for (const dx of [2, 5, 8]) {
      r(ctx, '#d99a6a', x + dx, y + 3, 2, 4);
      r(ctx, '#8c5a3c', x + dx, y + 6, 2, 1);
    }
    r(ctx, '#dfe3e3', x + 3, y + 8, 1, 2);
    r(ctx, '#dfe3e3', x + 8, y + 7, 1, 2);
    r(ctx, '#4a3626', x + 3, y + 11, 7, 2);
    r(ctx, '#f2762e', x + 5, y + 10, 3, 1);
  },
  stove: (ctx, { x, y }) => {
    r(ctx, INK, x, y + 1, 12, 9);
    r(ctx, '#8d8a84', x + 1, y + 2, 10, 7);
    r(ctx, '#b3b0a8', x + 1, y + 2, 4, 2);
    r(ctx, '#6a6761', x + 6, y + 3, 4, 1);
    r(ctx, '#b3b0a8', x + 8, y + 5, 3, 1);
    r(ctx, INK, x + 3, y + 5, 6, 5);
    r(ctx, '#f2762e', x + 4, y + 7, 4, 2);
    r(ctx, '#ffd84d', x + 5, y + 8, 2, 1);
    r(ctx, INK, x + 4, y, 4, 2);
  },
};

/** 물건이 걸리고 놓이는 틀 (그 모둠의 물건이 하나라도 있을 때만 선다) */
const FRAME: ((ctx: Ctx, s: Spot) => void)[] = [
  // 공구 걸이
  (ctx, { x, y, w, h }) => {
    r(ctx, '#4d3320', x + 2, y + 5, w - 4, h - 5);
    r(ctx, '#5f4029', x + 2, y + 10, w - 4, 1);
    r(ctx, '#3a2616', x + 2, y + h - 1, w - 4, 1);
    r(ctx, INK, x, y + 1, 2, h - 1);
    r(ctx, INK, x + w - 2, y + 1, 2, h - 1);
    r(ctx, INK, x, y + 2, w, 3);
    r(ctx, '#b9875a', x + 1, y + 3, w - 2, 1);
  },
  // 살림 자리 (풀로 짠 자리)
  (ctx, { x, y, w, h }) => {
    r(ctx, '#8a7238', x, y + 8, w, h - 8);
    r(ctx, '#d9b45a', x + 1, y + 9, w - 2, h - 10);
    for (let i = 2; i < w - 2; i += 4) r(ctx, '#c49a45', x + i, y + 9, 1, h - 10);
  },
  // 빨랫줄
  (ctx, { x, y, w, h }) => {
    r(ctx, INK, x - 1, y + 1, 1, h - 1);
    r(ctx, INK, x + w, y + 1, 1, h - 1);
    r(ctx, '#e8d9b0', x, y + 3, w, 1);
  },
  () => {},
];

/** 사람 뒤에 서는 것들 */
export function drawCampBack(ctx: Ctx, camp: Camp, W: number): void {
  const rank = camp.rank ?? 0;
  const flags = camp.pennants ?? [];
  if (rank || flags.length) {
    // 조수에 떠밀려 온 두 장대. 처음엔 밧줄, 자리가 잡히면 등불과 마을 문양을 단다.
    const x = Math.floor(W * 0.54);
    const y = 18 - rank;
    for (const dir of [-1, 1]) {
      const pole = x + dir * 25;
      r(ctx, INK, pole - 1, y - 3, 3, BACK - y + 3);
      r(ctx, '#c89151', pole, y - 2, 1, BACK - y + 1);
      r(ctx, '#fbe2a1', pole - 1, y, 3, 2);
      if (rank >= 2) {
        const lamp = pole - dir * 5;
        r(ctx, INK, lamp - 2, y + 1, 5, 8);
        r(ctx, '#cd492e', lamp - 2, y + 3, 5, 4);
        r(ctx, '#ffdb64', lamp - 1, y + 3, 3, 4);
        r(ctx, '#fff5c3', lamp, y + 3, 1, 3);
      }
      if (rank >= 3) {
        r(ctx, INK, pole - 3, y - 6, 7, 5);
        r(ctx, '#efb74c', pole - 2, y - 5, 5, 3);
        r(ctx, '#aa3627', pole - 1, y - 4, 3, 1);
      }
    }
    for (let i = -25; i <= 25; i++) r(ctx, '#513628', x + i, y + Math.round(4 - i * i / 156.25));
    if (!flags.length && rank === 1) {
      // 첫 탐험 전에는 말리는 수건 한 장.
      r(ctx, INK, x - 4, y + 4, 9, 8);
      r(ctx, '#fff2cf', x - 3, y + 5, 7, 6);
      r(ctx, '#428196', x - 3, y + 9, 7, 1);
    }
    flags.forEach((color, i) => {
      const px = x + (i - (flags.length - 1) / 2) * 10;
      const py = y + (px === x ? 4 : 3);
      for (let j = 0; j < 5; j++) {
        r(ctx, INK, px - 4 + j, py + j * 2, 9 - j * 2, 2);
        if (j < 4) r(ctx, color, px - 3 + j, py + 1 + j * 2, 7 - j * 2, 2);
      }
      r(ctx, '#fff4cd', px - 2, py + 2, 5, 1);
    });
  }
  for (const id of BACK_FACILITIES) drawFacility(ctx, camp, id, W);
}

/** 사람 앞, 앞마당 */
export function drawCampYard(ctx: Ctx, camp: Camp, W: number): void {
  for (const id of YARD_FACILITIES) drawFacility(ctx, camp, id, W);
  const spots = groupSpots(W);
  GROUPS.forEach((g, i) => {
    const have = Object.keys(g.items).filter((id) => camp.made.includes(id));
    if (!have.length) return;
    if (i !== 1 && i !== 3) shadow(ctx, spots[i]);
    FRAME[i](ctx, spots[i]);
    for (const id of have) {
      const s = campSpot(id, W)!;
      rows(ctx, ITEM_ART[id].rows, s.x, s.y);
    }
  });
}

/** 짓다 만 시설은 흐릿하게 서 있다 */
function drawFacility(ctx: Ctx, camp: Camp, id: FacilityId, W: number): void {
  const done = camp.built.includes(id);
  if (!done && !camp.wip.includes(id)) return;
  const s = campSpot(id, W)!;
  const a = ctx.globalAlpha;
  if (!done) ctx.globalAlpha = a * 0.42;
  if (id !== 'fence' && id !== 'fish_weir' && id !== 'raft') shadow(ctx, s);
  FACILITY[id]!(ctx, s);
  ctx.globalAlpha = a;
}

/** 방금 생긴 것 둘레의 반짝임 */
export function drawFresh(ctx: Ctx, camp: Camp, W: number, t: number): void {
  if (!camp.fresh?.length || t > 26) return;
  for (const id of camp.fresh) {
    const s = campSpot(id, W) ?? (['lean_to', 'shelter', 'hut'].includes(id) ? { x: Math.max(3, Math.floor(W / 2) - 94), y: 30, w: 26, h: 24 } : null);
    if (!s || (!camp.yard && s.y > 52)) continue;
    const w = Math.min(s.w, W);
    const pts: [number, number][] = [[s.x - 1, s.y + 1], [s.x + w, s.y + 3], [s.x + (w >> 1), s.y - 2], [s.x + w - 1, s.y + s.h - 2]];
    pts.forEach(([x, y], i) => {
      if ((t + i * 2) % 6 > 3) return;
      r(ctx, '#fffbe6', x, y - 1, 1, 3);
      r(ctx, '#ffd84d', x - 1, y, 3, 1);
      r(ctx, '#ffffff', x, y, 1, 1);
    });
  }
}

/**
 * 준비 단계용 도트 그래픽을 코드로 그린다 (외부 이미지 없음).
 * 모든 그림은 한 칸 = 16px 원본 해상도로 그리고, 씬에서 2배로 키워 쓴다.
 */
import type { RoomId } from '../content/types';
import type { ContainerKind, ShipLayout } from './shipGen';
import { H, T, W, idx } from './shipGen';

export const ART = 16;

type Ctx = CanvasRenderingContext2D;

const INK = '#2b2220';

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function r(ctx: Ctx, color: string, x: number, y: number, w = 1, h = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** 외곽선 있는 상자 */
function box(ctx: Ctx, x: number, y: number, w: number, h: number, fill: string, line = INK) {
  r(ctx, line, x, y, w, h);
  r(ctx, fill, x + 1, y + 1, w - 2, h - 2);
}

function hash(x: number, y: number, k = 0): number {
  let h = (x * 374761393 + y * 668265263 + k * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ─────────────── 바닥·벽 ───────────────

function planks(ctx: Ctx, ox: number, oy: number, tx: number, ty: number, base: string, seam: string, light: string) {
  r(ctx, base, ox, oy, ART, ART);
  for (let row = 0; row < 4; row++) {
    const y = oy + row * 4;
    r(ctx, light, ox, y, ART, 1);
    r(ctx, seam, ox, y + 3, ART, 1);
    const sx = Math.floor(hash(tx, ty * 4 + row) * ART);
    r(ctx, seam, ox + sx, y, 1, 3);
  }
}

function deck(ctx: Ctx, ox: number, oy: number, tx: number, ty: number) {
  r(ctx, '#c99157', ox, oy, ART, ART);
  for (let col = 0; col < 4; col++) {
    const x = ox + col * 4;
    r(ctx, '#dba66b', x, oy, 1, ART);
    r(ctx, '#7a4e2b', x + 3, oy, 1, ART);
    const sy = Math.floor(hash(tx * 4 + col, ty, 3) * ART);
    r(ctx, '#7a4e2b', x, oy + sy, 3, 1);
  }
}

function carpet(ctx: Ctx, ox: number, oy: number, ty: number) {
  r(ctx, '#5a3b2a', ox, oy, ART, ART);
  r(ctx, '#d9a441', ox + 1, oy, 1, ART);
  r(ctx, '#d9a441', ox + 14, oy, 1, ART);
  r(ctx, '#9c2f36', ox + 2, oy, 12, ART);
  r(ctx, '#b8434a', ox + 2, oy, 1, ART);
  // 마름모 무늬
  const cy = oy + 8;
  const cx = ox + 8;
  const c = ty % 2 ? '#d9a441' : '#e8c06a';
  r(ctx, c, cx - 1, cy - 3, 2, 1);
  r(ctx, c, cx - 2, cy - 2, 4, 1);
  r(ctx, c, cx - 3, cy - 1, 6, 2);
  r(ctx, c, cx - 2, cy + 1, 4, 1);
  r(ctx, c, cx - 1, cy + 2, 2, 1);
  r(ctx, '#9c2f36', cx - 1, cy - 1, 2, 2);
}

function checker(ctx: Ctx, ox: number, oy: number, tx: number, ty: number, a: string, b: string, size: number, grout?: string) {
  for (let y = 0; y < ART; y += size) {
    for (let x = 0; x < ART; x += size) {
      const odd = ((tx * ART + x) / size + (ty * ART + y) / size) % 2;
      r(ctx, odd ? b : a, ox + x, oy + y, size, size);
      if (grout) {
        r(ctx, grout, ox + x + size - 1, oy + y, 1, size);
        r(ctx, grout, ox + x, oy + y + size - 1, size, 1);
      }
    }
  }
}

function metal(ctx: Ctx, ox: number, oy: number) {
  r(ctx, '#7d848a', ox, oy, ART, ART);
  r(ctx, '#959ca1', ox, oy, ART, 1);
  r(ctx, '#959ca1', ox, oy, 1, ART);
  r(ctx, '#5f666b', ox, oy + 15, ART, 1);
  r(ctx, '#5f666b', ox + 15, oy, 1, ART);
  r(ctx, '#5f666b', ox + 7, oy + 1, 1, 14);
  for (const [x, y] of [
    [2, 2],
    [12, 2],
    [2, 12],
    [12, 12],
  ])
    r(ctx, '#b4bbc0', ox + x, oy + y, 1, 1);
  // 미끄럼 방지 무늬
  for (let i = 0; i < 3; i++) r(ctx, '#6c7378', ox + 3 + i * 4, oy + 6 + (i % 2) * 2, 2, 1);
}

function floorTile(ctx: Ctx, room: RoomId, ox: number, oy: number, tx: number, ty: number) {
  switch (room) {
    case 'my_cabin':
      planks(ctx, ox, oy, tx, ty, '#b9875a', '#7c5333', '#cf9d6c');
      break;
    case 'next_cabin':
      planks(ctx, ox, oy, tx, ty, '#a4785a', '#6c4a33', '#bb8e6c');
      break;
    case 'corridor':
      carpet(ctx, ox, oy, ty);
      break;
    case 'dining':
      checker(ctx, ox, oy, tx, ty, '#efe0bd', '#8c5a3c', 8);
      break;
    case 'kitchen':
      checker(ctx, ox, oy, tx, ty, '#eef4f1', '#9fcfc4', 4, '#c3d4cf');
      break;
    case 'infirmary':
      checker(ctx, ox, oy, tx, ty, '#e3edf2', '#e3edf2', 8, '#b4c5cf');
      break;
    case 'storage':
      metal(ctx, ox, oy);
      break;
    case 'lifeboat':
      deck(ctx, ox, oy, tx, ty);
      break;
  }
}

function wallFace(ctx: Ctx, ox: number, oy: number, tx: number, ty: number, below: RoomId | null) {
  const outside = below === 'lifeboat';
  if (outside) {
    // 갑판 난간
    r(ctx, '#2f4f6e', ox, oy, ART, ART);
    r(ctx, '#f3f0e6', ox, oy + 4, ART, 2);
    r(ctx, '#f3f0e6', ox, oy + 10, ART, 1);
    for (let x = 1; x < ART; x += 5) r(ctx, '#f3f0e6', ox + x, oy + 4, 1, 10);
    r(ctx, '#c9c3b4', ox, oy + 14, ART, 2);
    return;
  }
  r(ctx, '#3d3340', ox, oy, ART, 3);
  r(ctx, '#e6d2a6', ox, oy + 3, ART, 10);
  for (let x = 1; x < ART; x += 4) r(ctx, '#d4bd8c', ox + x, oy + 3, 1, 10);
  r(ctx, '#f2e2bf', ox, oy + 3, ART, 1);
  r(ctx, '#7a5236', ox, oy + 13, ART, 2);
  r(ctx, '#5a3a26', ox, oy + 15, ART, 1);
  // 둥근 창 (선실·식당에만 가끔)
  if ((below === 'my_cabin' || below === 'next_cabin' || below === 'dining') && hash(tx, ty, 9) < 0.35) {
    const cx = ox + 8;
    const cy = oy + 8;
    r(ctx, '#8c7440', cx - 2, cy - 4, 4, 8);
    r(ctx, '#8c7440', cx - 4, cy - 2, 8, 4);
    r(ctx, '#8c7440', cx - 3, cy - 3, 6, 6);
    r(ctx, '#d8c27a', cx - 2, cy - 3, 4, 6);
    r(ctx, '#d8c27a', cx - 3, cy - 2, 6, 4);
    r(ctx, '#4f9bd0', cx - 1, cy - 2, 2, 4);
    r(ctx, '#4f9bd0', cx - 2, cy - 1, 4, 2);
    r(ctx, '#bfe4f7', cx - 1, cy - 2, 1, 1);
  }
}

function wallTop(ctx: Ctx, ox: number, oy: number) {
  r(ctx, '#2a2531', ox, oy, ART, ART);
  r(ctx, '#3b3546', ox + 1, oy + 1, ART - 2, ART - 2);
  r(ctx, '#4d4659', ox + 1, oy + 1, ART - 2, 1);
}

function sea(ctx: Ctx, ox: number, oy: number, tx: number, ty: number) {
  r(ctx, '#245f93', ox, oy, ART, ART);
  for (let i = 0; i < 2; i++) {
    const x = Math.floor(hash(tx, ty, i + 20) * 12);
    const y = Math.floor(hash(tx, ty, i + 30) * 14);
    r(ctx, '#4b8cc4', ox + x, oy + y, 3, 1);
    r(ctx, '#4b8cc4', ox + x + 1, oy + y - 1, 2, 1);
  }
}

function door(ctx: Ctx, ox: number, oy: number, vertical: boolean) {
  r(ctx, '#6b4a32', ox, oy, ART, ART);
  if (vertical) {
    r(ctx, '#8a6446', ox + 1, oy, ART - 2, ART);
    for (let y = 1; y < ART; y += 3) r(ctx, '#6b4a32', ox + 2, oy + y, ART - 4, 1);
  } else {
    r(ctx, '#8a6446', ox, oy + 1, ART, ART - 2);
    for (let x = 1; x < ART; x += 3) r(ctx, '#6b4a32', ox + x, oy + 2, 1, ART - 4);
  }
  // 발판
  r(ctx, '#b84a3a', ox + 3, oy + 4, ART - 6, ART - 8);
  r(ctx, '#d9705c', ox + 4, oy + 5, ART - 8, 1);
}

/** 배 한 층 전체 (바닥·벽·문·바다) */
export function drawShipBase(layout: ShipLayout): HTMLCanvasElement {
  const [c, ctx] = canvas(W * ART, H * ART);
  const { tiles, roomOf } = layout;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? T.Wall : tiles[idx(x, y)]);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = tiles[idx(x, y)];
      const ox = x * ART;
      const oy = y * ART;
      if (t === T.Floor) floorTile(ctx, roomOf[idx(x, y)] ?? 'corridor', ox, oy, x, y);
      else if (t === T.Door) door(ctx, ox, oy, at(x, y - 1) === T.Wall && at(x, y + 1) === T.Wall ? false : true);
      else if (t === T.Sea) sea(ctx, ox, oy, x, y);
      else {
        const below = at(x, y + 1);
        if (below === T.Floor || below === T.Door) wallFace(ctx, ox, oy, x, y, y + 1 < H ? roomOf[idx(x, y + 1)] : null);
        else wallTop(ctx, ox, oy);
      }
    }
  }
  return c;
}

/** 바깥 바다 한 칸 (배경 타일) */
export function drawSeaTile(): HTMLCanvasElement {
  const [c, ctx] = canvas(ART * 2, ART * 2);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) sea(ctx, x * ART, y * ART, x + 7, y + 3);
  return c;
}

// ─────────────── 가구 ───────────────

type Painter = (ctx: Ctx) => void;

const FURN: Record<Exclude<ContainerKind, 'boat'>, Painter> = {
  bed: (c) => {
    box(c, 1, 0, 14, 16, '#7a5236');
    r(c, '#f6f1e4', 2, 1, 12, 15);
    box(c, 3, 2, 10, 4, '#ffffff', '#b9b2a2');
    r(c, '#3f7bd1', 2, 7, 12, 9);
    r(c, '#5b95e6', 2, 7, 12, 1);
    r(c, '#2f63ad', 2, 11, 12, 1);
    r(c, INK, 1, 15, 14, 1);
  },
  drawer: (c) => {
    box(c, 1, 2, 14, 13, '#a8743f');
    r(c, '#c58d52', 2, 3, 12, 1);
    for (const y of [5, 9]) {
      r(c, '#6e4a2a', 2, y + 3, 12, 1);
      r(c, '#e8c06a', 7, y + 1, 2, 1);
    }
    r(c, '#e8c06a', 7, 12, 2, 1);
    r(c, INK, 2, 15, 2, 1);
    r(c, INK, 12, 15, 2, 1);
  },
  wardrobe: (c) => {
    box(c, 1, 0, 14, 16, '#8a5a34');
    r(c, '#a8743f', 2, 1, 12, 14);
    r(c, '#6e4a2a', 7, 1, 2, 14);
    r(c, '#c58d52', 2, 1, 5, 1);
    r(c, '#c58d52', 9, 1, 5, 1);
    r(c, '#e8c06a', 6, 7, 1, 2);
    r(c, '#e8c06a', 9, 7, 1, 2);
    r(c, '#6e4a2a', 3, 3, 3, 3);
    r(c, '#6e4a2a', 10, 3, 3, 3);
  },
  suitcase: (c) => {
    box(c, 6, 2, 4, 3, '#3a3a3a');
    box(c, 2, 4, 12, 11, '#d9493a');
    r(c, '#f0705f', 3, 5, 10, 1);
    r(c, '#8a2a20', 5, 5, 1, 9);
    r(c, '#8a2a20', 10, 5, 1, 9);
    r(c, '#e8c06a', 7, 9, 2, 2);
  },
  table: (c) => {
    box(c, 1, 2, 14, 11, '#f6f1e4', '#8a6446');
    r(c, '#e3d9c0', 2, 11, 12, 1);
    r(c, '#d9493a', 2, 3, 12, 1);
    box(c, 5, 5, 6, 5, '#ffffff', '#b9b2a2');
    r(c, '#e8a03a', 7, 7, 2, 1);
    r(c, '#6e4a2a', 3, 13, 2, 3);
    r(c, '#6e4a2a', 11, 13, 2, 3);
  },
  bookshelf: (c) => {
    box(c, 1, 0, 14, 16, '#6e4a2a');
    const colors = ['#d9493a', '#3f7bd1', '#e8c06a', '#4c9a5a', '#9a5ad1', '#f0f0e0'];
    for (let s = 0; s < 3; s++) {
      const y = 1 + s * 5;
      r(c, '#4a301c', 2, y, 12, 4);
      for (let b = 0; b < 6; b++) {
        const hgt = 3 + (b + s) % 2;
        r(c, colors[(b + s * 2) % colors.length], 2 + b * 2, y + 4 - hgt, 2, hgt);
      }
      r(c, '#8a5a34', 2, y + 4, 12, 1);
    }
  },
  counter: (c) => {
    box(c, 0, 3, 16, 12, '#5a3420');
    r(c, '#7a4a2c', 1, 4, 14, 3);
    r(c, '#9a623c', 1, 4, 14, 1);
    r(c, '#3e2414', 1, 9, 14, 1);
    // 잔
    r(c, '#bfe4f7', 3, 1, 2, 3);
    r(c, '#bfe4f7', 10, 0, 2, 4);
    r(c, '#e8c06a', 10, 2, 2, 2);
  },
  fridge: (c) => {
    box(c, 2, 0, 12, 16, '#eef1f2');
    r(c, '#c8d0d4', 3, 6, 10, 1);
    r(c, '#ffffff', 3, 1, 10, 1);
    r(c, '#8a959b', 11, 2, 1, 3);
    r(c, '#8a959b', 11, 8, 1, 5);
    r(c, '#d9493a', 4, 2, 2, 2);
  },
  cupboard: (c) => {
    box(c, 1, 0, 14, 16, '#e6d2a6', '#7a5236');
    box(c, 2, 1, 6, 7, '#bfe4f7', '#a88a5a');
    box(c, 8, 1, 6, 7, '#bfe4f7', '#a88a5a');
    r(c, '#ffffff', 3, 3, 4, 2);
    r(c, '#ffffff', 9, 3, 4, 2);
    r(c, '#a88a5a', 2, 9, 12, 1);
    r(c, '#a88a5a', 7, 10, 2, 5);
    r(c, '#7a5236', 6, 12, 1, 1);
    r(c, '#7a5236', 9, 12, 1, 1);
  },
  shelf: (c) => {
    // 쓰러진 선반 (대각선)
    for (let i = 0; i < 12; i++) {
      r(c, INK, 1 + i, 12 - i, 3, 3);
      r(c, '#9aa3a8', 2 + i, 12 - i, 2, 2);
    }
    box(c, 2, 9, 5, 5, '#c58d52');
    box(c, 8, 10, 6, 5, '#d9b27a');
    r(c, '#a8743f', 10, 12, 2, 1);
    r(c, '#5f666b', 3, 14, 10, 1);
  },
  medcab: (c) => {
    box(c, 1, 1, 14, 14, '#f6f8f9');
    r(c, '#d6dde1', 2, 13, 12, 1);
    r(c, '#d9493a', 7, 3, 2, 8);
    r(c, '#d9493a', 4, 6, 8, 2);
    r(c, '#8a959b', 12, 7, 1, 2);
  },
  cot: (c) => {
    box(c, 2, 0, 12, 16, '#5a6a50', '#4a4a4a');
    r(c, '#8a9a6a', 3, 1, 10, 14);
    r(c, '#a6b585', 3, 1, 10, 1);
    box(c, 4, 1, 8, 3, '#f6f1e4', '#b9b2a2');
    r(c, '#6e7d55', 3, 9, 10, 1);
  },
  crate: (c) => {
    box(c, 1, 1, 14, 14, '#c58d52');
    r(c, '#8a5a34', 2, 2, 12, 1);
    r(c, '#8a5a34', 2, 13, 12, 1);
    for (let i = 0; i < 10; i++) {
      r(c, '#8a5a34', 3 + i, 3 + i, 1, 1);
      r(c, '#8a5a34', 12 - i, 3 + i, 1, 1);
    }
    r(c, '#e0a96a', 2, 2, 1, 11);
  },
  ebox: (c) => {
    box(c, 3, 1, 10, 14, '#d9493a');
    r(c, '#f0705f', 4, 2, 8, 1);
    box(c, 5, 3, 6, 6, '#bfe4f7', '#8a2a20');
    r(c, '#d9493a', 7, 4, 2, 4);
    r(c, '#ffd84d', 4, 11, 8, 2);
    r(c, INK, 5, 11, 1, 2);
    r(c, INK, 8, 11, 1, 2);
    r(c, INK, 11, 11, 1, 2);
  },
  locker: (c) => {
    box(c, 2, 0, 12, 16, '#5d7f99');
    r(c, '#7a9ab3', 3, 1, 10, 1);
    r(c, '#3f5a70', 7, 1, 1, 14);
    for (const x of [4, 9]) for (let y = 3; y < 8; y += 2) r(c, '#3f5a70', x, y, 3, 1);
    r(c, '#e8c06a', 5, 10, 1, 2);
    r(c, '#e8c06a', 9, 10, 1, 2);
  },
};

export function drawFurniture(kind: Exclude<ContainerKind, 'boat'>): HTMLCanvasElement {
  const [c, ctx] = canvas(ART, ART);
  // 그림자
  r(ctx, 'rgba(0,0,0,0.22)', 2, 13, 13, 3);
  FURN[kind](ctx);
  return c;
}

export function drawBoat(tilesWide: number): HTMLCanvasElement {
  const w = tilesWide * ART;
  const [c, ctx] = canvas(w, ART);
  r(ctx, 'rgba(0,0,0,0.25)', 4, 12, w - 6, 4);
  // 선체 (둥근 양 끝)
  r(ctx, INK, 3, 1, w - 6, 14);
  r(ctx, INK, 1, 3, w - 2, 10);
  r(ctx, '#f2762e', 4, 2, w - 8, 12);
  r(ctx, '#f2762e', 2, 4, w - 4, 8);
  r(ctx, '#ff9a55', 4, 2, w - 8, 1);
  r(ctx, '#c4561a', 4, 13, w - 8, 1);
  // 안쪽
  r(ctx, '#f3f0e6', 5, 4, w - 10, 8);
  for (let x = 12; x < w - 10; x += 14) r(ctx, '#a8743f', x, 4, 4, 8);
  // 줄
  for (let x = 6; x < w - 6; x += 6) r(ctx, '#f3f0e6', x, 1, 2, 1);
  return c;
}

/** 가구 머리 위 '!' 말풍선 (아직 남은 물건) */
export function drawBubble(): HTMLCanvasElement {
  const [c, ctx] = canvas(9, 11);
  r(ctx, INK, 1, 0, 7, 8);
  r(ctx, INK, 0, 1, 9, 6);
  r(ctx, '#ffffff', 1, 1, 7, 6);
  r(ctx, INK, 3, 8, 3, 1);
  r(ctx, INK, 4, 9, 1, 1);
  r(ctx, '#ffffff', 4, 7, 1, 1);
  r(ctx, '#e4472f', 4, 2, 1, 2);
  r(ctx, '#e4472f', 4, 5, 1, 1);
  return c;
}

// ─────────────── 주인공 ───────────────

const PAL: Record<string, string> = {
  K: INK,
  H: '#6b3f22',
  h: '#8f5a35',
  S: '#f5c9a0',
  s: '#d9a27a',
  E: INK,
  O: '#f2762e',
  o: '#c4561a',
  B: '#3b6fd1',
  P: '#34405e',
  F: INK,
};

const HEAD_DOWN = [
  '................',
  '.....KKKKKK.....',
  '....KhHHHHHK....',
  '...KHhHHHHHHK...',
  '...KHHHHHHHHK...',
  '...KHSSSSSSHK...',
  '...KSESSSSESK...',
  '...KSSSSSSSSK...',
  '....KSSssSSK....',
  '...KOOBBBBOOK...',
  '..KSKOOBBOOKSK..',
  '..KSKoOOOOoKSK..',
  '...KKPPPPPPKK...',
];
const HEAD_UP = [
  '................',
  '.....KKKKKK.....',
  '....KHHHHHHK....',
  '...KHHHHHHHHK...',
  '...KHHhHHhHHK...',
  '...KHHHHHHHHK...',
  '...KHHHHHHHHK...',
  '...KsHHHHHHsK...',
  '....KSSSSSSK....',
  '...KOOOOOOOOK...',
  '..KSKOooooOKSK..',
  '..KSKOOOOOOKSK..',
  '...KKPPPPPPKK...',
];
const LEGS_STAND = ['....KPPKKPPK....', '....KFFKKFFK....', '................'];
const LEGS_A = ['....KPPKKPPK....', '....KPPKKFFK....', '....KFFK........'];
const LEGS_B = ['....KPPKKPPK....', '....KFFKKPPK....', '........KFFK....'];

const SIDE_BODY = [
  '................',
  '.....KKKKK......',
  '....KHHHHHK.....',
  '...KHHHHHHHK....',
  '...KHHHHHSSK....',
  '...KHHHSSSEK....',
  '...KHHSSSSSK....',
  '....KHSSSSsK....',
  '.....KSSSKK.....',
  '....KOOBBOK.....',
  '....KOOSSOK.....',
  '....KoOSSoK.....',
];
const SIDE_STAND = ['.....KPPPPK.....', '.....KPPPK......', '.....KFFFFK.....', '................'];
const SIDE_WALK = ['.....KPPPPK.....', '....KPPKKPPK....', '...KFFK..KFFK...', '................'];

function paint(rows: string[]): HTMLCanvasElement {
  const [c, ctx] = canvas(ART, ART);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = PAL[row[x]];
      if (col) r(ctx, col, x, y);
    }
  });
  return c;
}

/** 방향별 [서기, 걷기1, 걷기2]. 왼쪽은 오른쪽을 뒤집어 쓴다. */
export function drawPlayerFrames(): Record<'down' | 'up' | 'right', HTMLCanvasElement[]> {
  return {
    down: [LEGS_STAND, LEGS_A, LEGS_B].map((l) => paint([...HEAD_DOWN, ...l])),
    up: [LEGS_STAND, LEGS_B, LEGS_A].map((l) => paint([...HEAD_UP, ...l])),
    right: [SIDE_STAND, SIDE_WALK, SIDE_WALK].map((l) => paint([...SIDE_BODY, ...l])),
  };
}

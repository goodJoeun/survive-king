/**
 * 준비 단계용 도트 그래픽을 코드로 그린다 (외부 이미지 없음).
 * 옆에서 자른 배 단면: 방 벽지·바닥판·칸막이·사다리·선체, 옆모습 가구, 옆모습 주인공.
 * 모든 그림은 한 칸 = 16px 원본 해상도로 그리고, 씬에서 2배로 키워 쓴다.
 */
import type { RoomId } from '../content/types';
import type { ContainerKind, Room, ShipLayout } from './shipGen';
import { H, T, W, WATERLINE, idx, ladderEnds } from './shipGen';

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

// ─────────────── 방 ───────────────

export interface RoomStyle {
  wall: string;
  wall2: string;
  wains: string;
  wainsHi: string;
  floor: string;
  floorHi: string;
  floorDk: string;
  porthole?: boolean;
  pattern: 'stripe' | 'tile' | 'metal' | 'damask' | 'pipes' | 'window' | 'none';
}

/** 방 종류별 색 (2D 그림과 3D 입체 화면의 바닥·벽이 같은 색을 쓴다) */
export const ROOM_STYLE: Record<RoomId, RoomStyle> = {
  my_cabin: { wall: '#ecd8ac', wall2: '#dfc48e', wains: '#a8743f', wainsHi: '#c58d52', floor: '#b9875a', floorHi: '#cf9d6c', floorDk: '#7c5333', porthole: true, pattern: 'stripe' },
  next_cabin: { wall: '#cfe0cf', wall2: '#b7cdb8', wains: '#8a6446', wainsHi: '#a8805e', floor: '#a4785a', floorHi: '#bb8e6c', floorDk: '#6c4a33', porthole: true, pattern: 'stripe' },
  corridor: { wall: '#e6d2a6', wall2: '#d4bd8c', wains: '#7a4a2c', wainsHi: '#9a623c', floor: '#9c2f36', floorHi: '#b8434a', floorDk: '#5a1f24', pattern: 'stripe' },
  dining: { wall: '#f2e2bf', wall2: '#e2c98f', wains: '#5a3420', wainsHi: '#7a4a2c', floor: '#efe0bd', floorHi: '#fff3d6', floorDk: '#8c5a3c', porthole: true, pattern: 'damask' },
  kitchen: { wall: '#eef4f1', wall2: '#c3d4cf', wains: '#9fcfc4', wainsHi: '#bfe4da', floor: '#d6e4e0', floorHi: '#eef4f1', floorDk: '#7fa69c', pattern: 'tile' },
  infirmary: { wall: '#e3edf2', wall2: '#c9d8e0', wains: '#8fb3c4', wainsHi: '#b0cbd8', floor: '#dfe8ec', floorHi: '#f2f7f9', floorDk: '#9fb5c0', porthole: true, pattern: 'tile' },
  storage: { wall: '#7d848a', wall2: '#6c7378', wains: '#5f666b', wainsHi: '#959ca1', floor: '#5f666b', floorHi: '#7d848a', floorDk: '#3f4549', pattern: 'metal' },
  lifeboat: { wall: '#000000', wall2: '#000000', wains: '#000000', wainsHi: '#000000', floor: '#c99157', floorHi: '#dba66b', floorDk: '#7a4e2b', pattern: 'none' },
  lounge: { wall: '#5a2f4f', wall2: '#6e3b61', wains: '#3a1f33', wainsHi: '#d9a441', floor: '#2f5f6b', floorHi: '#3f7a88', floorDk: '#1d3d45', porthole: true, pattern: 'damask' },
  engine: { wall: '#4a5258', wall2: '#3e454a', wains: '#2f3539', wainsHi: '#e8c06a', floor: '#3a3f44', floorHi: '#5a6268', floorDk: '#24282b', pattern: 'pipes' },
  bridge: { wall: '#dfe6ea', wall2: '#c9d3d9', wains: '#5d7f99', wainsHi: '#7a9ab3', floor: '#7d848a', floorHi: '#959ca1', floorDk: '#5f666b', pattern: 'window' },
};

function porthole(ctx: Ctx, cx: number, cy: number, under: boolean, tx: number) {
  r(ctx, INK, cx - 3, cy - 5, 6, 10);
  r(ctx, INK, cx - 5, cy - 3, 10, 6);
  r(ctx, INK, cx - 4, cy - 4, 8, 8);
  r(ctx, '#d8c27a', cx - 3, cy - 4, 6, 8);
  r(ctx, '#d8c27a', cx - 4, cy - 3, 8, 6);
  const glass = under ? '#1d4e7a' : '#8fd0f0';
  const glass2 = under ? '#2a6496' : '#c8ecfb';
  r(ctx, glass, cx - 2, cy - 3, 4, 6);
  r(ctx, glass, cx - 3, cy - 2, 6, 4);
  r(ctx, glass2, cx - 2, cy - 2, 2, 1);
  if (under && hash(tx, 3, 7) < 0.4) {
    // 물속: 물고기 한 마리
    r(ctx, '#ffd84d', cx - 1, cy + 1, 2, 1);
    r(ctx, '#ffd84d', cx + 1, cy, 1, 3);
  } else if (under) r(ctx, '#bfe4f7', cx + 1, cy - 1, 1, 1);
}

/** 방 안 한 칸 (벽지). row: 0 천장 쪽, 1 가운데, 2 걷는 줄 */
function roomTile(ctx: Ctx, room: Room, ox: number, oy: number, tx: number, ty: number) {
  const row = ty - room.y0;
  const s = ROOM_STYLE[room.kind];
  if (room.open) {
    if (row === 2) railing(ctx, ox, oy, tx, room);
    return;
  }
  r(ctx, s.wall, ox, oy, ART, ART);
  switch (s.pattern) {
    case 'stripe':
      for (let x = 1; x < ART; x += 4) r(ctx, s.wall2, ox + x, oy, 1, ART);
      break;
    case 'damask':
      for (let x = 0; x < ART; x += 8) {
        const cx = ox + x + 4;
        const cy = oy + 7;
        r(ctx, s.wall2, cx - 1, cy - 3, 2, 6);
        r(ctx, s.wall2, cx - 3, cy - 1, 6, 2);
        r(ctx, s.wall2, cx - 2, cy - 2, 4, 4);
        if (room.kind === 'lounge') r(ctx, '#d9a441', cx, cy, 1, 1);
      }
      break;
    case 'tile':
      for (let x = 0; x < ART; x += 4) r(ctx, s.wall2, ox + x, oy, 1, ART);
      for (let y = 0; y < ART; y += 4) r(ctx, s.wall2, ox, oy + y, ART, 1);
      break;
    case 'metal':
      r(ctx, s.wall2, ox, oy + 15, ART, 1);
      r(ctx, s.wall2, ox + 15, oy, 1, ART);
      r(ctx, '#959ca1', ox, oy, ART, 1);
      for (const [x, y] of [
        [2, 2],
        [12, 2],
        [2, 12],
        [12, 12],
      ])
        r(ctx, '#b4bbc0', ox + x, oy + y, 1, 1);
      break;
    case 'pipes':
      if (row === 0) {
        r(ctx, '#6c7378', ox, oy + 4, ART, 4);
        r(ctx, '#959ca1', ox, oy + 4, ART, 1);
        r(ctx, '#3a3f44', ox, oy + 7, ART, 1);
        if (tx % 4 === 0) r(ctx, '#d9493a', ox + 6, oy + 3, 3, 6);
      }
      if (row === 1 && tx % 5 === 2) {
        // 압력계
        r(ctx, INK, ox + 4, oy + 4, 8, 8);
        r(ctx, '#f3f0e6', ox + 5, oy + 5, 6, 6);
        r(ctx, '#d9493a', ox + 8, oy + 6, 1, 3);
        r(ctx, INK, ox + 7, oy + 8, 2, 1);
      }
      if (tx % 7 === 3) {
        r(ctx, '#5f666b', ox + 11, oy, 3, ART);
        r(ctx, '#7d848a', ox + 11, oy, 1, ART);
      }
      break;
    case 'window':
      if (row <= 1) {
        // 조타실 큰 창
        r(ctx, '#dfe6ea', ox, oy, ART, ART);
        const top = row === 0 ? 4 : 0;
        const bot = row === 0 ? ART : 10;
        r(ctx, INK, ox, oy + top, ART, bot - top);
        r(ctx, '#8fd0f0', ox + 1, oy + top + 1, ART - 2, bot - top - 2);
        if (row === 0) r(ctx, '#c8ecfb', ox + 2, oy + top + 2, 3, 1);
      }
      break;
    case 'none':
      break;
  }
  if (row === 0) {
    // 천장 그늘 + 몰딩
    r(ctx, 'rgba(0,0,0,0.28)', ox, oy, ART, 2);
    r(ctx, 'rgba(0,0,0,0.12)', ox, oy + 2, ART, 1);
    // 가운데 천장등
    if (tx === Math.floor((room.x0 + room.x1) / 2)) {
      r(ctx, INK, ox + 7, oy, 2, 3);
      r(ctx, INK, ox + 4, oy + 3, 8, 4);
      r(ctx, '#ffe9a8', ox + 5, oy + 4, 6, 2);
      r(ctx, '#fff6dc', ox + 6, oy + 6, 4, 1);
    }
  }
  if (row === 1 && s.porthole && tx % 3 === 1 && tx > room.x0 && tx < room.x1) {
    porthole(ctx, ox + 8, oy + 8, room.deck === 3, tx);
  }
  if (row === 2) {
    // 징두리 판벽
    r(ctx, s.wains, ox, oy + 8, ART, 8);
    r(ctx, s.wainsHi, ox, oy + 8, ART, 1);
    r(ctx, INK, ox, oy + 9, ART, 1);
    for (let x = 3; x < ART; x += 8) r(ctx, 'rgba(0,0,0,0.18)', ox + x, oy + 11, 1, 5);
    if (room.kind === 'bridge') {
      // 계기판
      r(ctx, '#3f5a70', ox + 1, oy + 11, ART - 2, 4);
      r(ctx, hash(tx, ty, 2) < 0.5 ? '#4cb05a' : '#e4472f', ox + 3 + (tx % 3) * 3, oy + 12, 2, 2);
      r(ctx, '#ffd84d', ox + 11, oy + 12, 2, 1);
    }
  }
}

function railing(ctx: Ctx, ox: number, oy: number, tx: number, room: Room) {
  r(ctx, INK, ox, oy + 3, ART, 3);
  r(ctx, '#f3f0e6', ox, oy + 4, ART, 1);
  r(ctx, INK, ox, oy + 9, ART, 2);
  r(ctx, '#c9c3b4', ox, oy + 9, ART, 1);
  for (let x = 0; x < ART; x += 8) {
    if (tx === room.x0 && x === 0) continue;
    r(ctx, INK, ox + x + 3, oy + 3, 2, 13);
    r(ctx, '#f3f0e6', ox + x + 3, oy + 4, 1, 12);
  }
}

/** 바닥판: 위는 위층 바닥, 아래는 아래층 천장 */
function slabTile(
  ctx: Ctx,
  ox: number,
  oy: number,
  tx: number,
  ty: number,
  above: Room | null,
  belowInside: boolean,
  at: (x: number, y: number) => T,
) {
  const s = above ? ROOM_STYLE[above.kind] : ROOM_STYLE.corridor;
  // 구조재 (아래가 방이면 강철 들보, 아니면 바깥 선체 판)
  if (belowInside) {
    r(ctx, '#3a3038', ox, oy, ART, ART);
    r(ctx, '#4d4250', ox, oy + 5, ART, 1);
    if ((tx + ty) % 2 === 0) r(ctx, '#5f5462', ox + 5, oy + 9, 1, 1);
    r(ctx, '#211b22', ox, oy + 13, ART, 3);
  } else hullTile(ctx, ox, oy, tx, ty, at);
  // 바닥 표면 (4px)
  if (above && above.kind === 'corridor') {
    r(ctx, s.floor, ox, oy, ART, 4);
    r(ctx, '#d9a441', ox, oy + 3, ART, 1);
  } else if (above && (above.kind === 'dining' || above.kind === 'kitchen')) {
    for (let x = 0; x < ART; x += 4) r(ctx, ((tx * ART + x) / 4) % 2 ? s.floorDk : s.floor, ox + x, oy, 4, 4);
  } else {
    r(ctx, s.floor, ox, oy, ART, 4);
    const seam = Math.floor(hash(tx, ty, 5) * ART);
    r(ctx, s.floorDk, ox + seam, oy, 1, 4);
  }
  r(ctx, s.floorHi, ox, oy, ART, 1);
  r(ctx, INK, ox, oy + 4, ART, 1);
}

/** 바깥 선체 판 (위는 흰색, 수면 근처 남색 띠, 아래는 붉은 방오 도료) */
function hullTile(ctx: Ctx, ox: number, oy: number, tx: number, ty: number, at: (x: number, y: number) => T) {
  for (let py = 0; py < ART; py++) {
    const wy = ty + py / ART;
    const c = wy < 5.4 ? '#f3f0e6' : wy < WATERLINE - 0.55 ? '#f3f0e6' : wy < WATERLINE ? '#2f4f6e' : '#b8433a';
    r(ctx, c, ox, oy + py, ART, 1);
  }
  if (ty === 5 || ty === 9) r(ctx, '#2f4f6e', ox, oy + 6, ART, 2);
  // 리벳
  if (ty >= 5 && (tx + ty) % 2 === 0) r(ctx, 'rgba(0,0,0,0.15)', ox + 7, oy + 11, 1, 1);
  const out = (x: number, y: number) => at(x, y) === T.Out;
  if (out(tx - 1, ty)) r(ctx, INK, ox, oy, 1, ART);
  if (out(tx + 1, ty)) r(ctx, INK, ox + ART - 1, oy, 1, ART);
  if (out(tx, ty - 1)) r(ctx, INK, ox, oy, ART, 1);
  if (out(tx, ty + 1)) r(ctx, INK, ox, oy + ART - 1, ART, 1);
  const inside = (t: T) => t === T.Room || t === T.Floor || t === T.Ladder;
  if (inside(at(tx - 1, ty))) r(ctx, 'rgba(0,0,0,0.35)', ox, oy, 2, ART);
  if (inside(at(tx + 1, ty))) r(ctx, 'rgba(0,0,0,0.35)', ox + ART - 2, oy, 2, ART);
}

/** 방 사이 칸막이 */
function wallTile(ctx: Ctx, ox: number, oy: number, ty: number, exterior: boolean) {
  if (exterior) {
    r(ctx, '#f3f0e6', ox, oy, ART, ART);
    r(ctx, INK, ox, oy, 1, ART);
    r(ctx, INK, ox + ART - 1, oy, 1, ART);
    r(ctx, '#c9c3b4', ox + 1, oy + ART - 2, ART - 2, 2);
    return;
  }
  r(ctx, '#3d3340', ox + 2, oy, ART - 4, ART);
  r(ctx, '#5a4e5e', ox + 3, oy, 2, ART);
  r(ctx, '#2a2531', ox + ART - 4, oy, 1, ART);
  r(ctx, '#7a6e7e', ox + 7, oy + 4 + (ty % 2) * 6, 1, 1);
  r(ctx, 'rgba(0,0,0,0.3)', ox, oy, 2, ART);
  r(ctx, 'rgba(0,0,0,0.3)', ox + ART - 2, oy, 2, ART);
}

/** 문 (위·아래 두 칸에 걸쳐 열린 문짝) */
function doorTile(ctx: Ctx, ox: number, oy: number, top: boolean, exterior: boolean) {
  const frame = exterior ? '#f3f0e6' : '#3d3340';
  r(ctx, '#2d2530', ox, oy, ART, ART);
  r(ctx, '#3d3440', ox + 4, oy, ART - 8, ART);
  r(ctx, frame, ox, oy, 3, ART);
  r(ctx, frame, ox + ART - 3, oy, 3, ART);
  r(ctx, INK, ox + 3, oy, 1, ART);
  r(ctx, INK, ox + ART - 4, oy, 1, ART);
  if (top) {
    r(ctx, frame, ox, oy, ART, 4);
    r(ctx, INK, ox, oy + 4, ART, 1);
    // 비상구 표시
    r(ctx, '#2f9a5a', ox + 5, oy + 1, 6, 2);
    r(ctx, '#e8f7ec', ox + 6, oy + 1, 1, 2);
    r(ctx, '#e8f7ec', ox + 8, oy + 1, 2, 1);
    // 열린 문짝 윗부분
    r(ctx, '#a8743f', ox + 4, oy + 5, 3, 11);
  } else {
    r(ctx, '#a8743f', ox + 4, oy, 3, ART);
    r(ctx, '#e8c06a', ox + 5, oy + 2, 1, 2);
  }
}

function ladderRails(ctx: Ctx, ox: number, oy: number, y0: number, y1: number) {
  for (const x of [3, 11]) {
    r(ctx, INK, ox + x - 1, oy + y0, 4, y1 - y0);
    r(ctx, '#9aa3a8', ox + x, oy + y0, 2, y1 - y0);
    r(ctx, '#c9d0d4', ox + x, oy + y0, 1, y1 - y0);
  }
  for (let y = y0 + 2; y < y1; y += 4) {
    r(ctx, INK, ox + 4, oy + y, 8, 2);
    r(ctx, '#b4bbc0', ox + 5, oy + y, 6, 1);
  }
}

/**
 * 배 단면 전체 (하늘·바다 칸은 투명하게 비워 둔다).
 * 3D 화면은 굴뚝과 사다리를 입체로 따로 세우므로 뒷벽 그림에서는 뺀다 (flat: false)
 */
export function drawShipBase(layout: ShipLayout, flat = true): HTMLCanvasElement {
  const [c, ctx] = canvas(W * ART, H * ART);
  const { tiles, roomOf } = layout;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? T.Out : tiles[idx(x, y)]);
  const roomAt = (x: number, y: number): Room | null => {
    if (x < 0 || y < 0 || x >= W || y >= H) return null;
    const k = roomOf[idx(x, y)];
    return k ? (layout.rooms.find((rm) => rm.key === k) ?? null) : null;
  };
  const isInside = (t: T) => t === T.Room || t === T.Floor || t === T.Ladder || t === T.Door || t === T.DoorTop;
  const nearOpen = (x: number, y: number) => !!roomAt(x - 1, y)?.open || !!roomAt(x + 1, y)?.open;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = tiles[idx(x, y)];
      const ox = x * ART;
      const oy = y * ART;
      const room = roomAt(x, y);
      switch (t) {
        case T.Out:
          break;
        case T.Room:
        case T.Floor:
          if (room) roomTile(ctx, room, ox, oy, x, y);
          break;
        case T.Ladder:
          if (room) {
            roomTile(ctx, room, ox, oy, x, y);
            if (flat) ladderRails(ctx, ox, oy, 0, ART);
          } else {
            // 바닥판 구멍
            slabTile(ctx, ox, oy, x, y, roomAt(x, y - 1), true, at);
            r(ctx, '#15111a', ox + 1, oy, ART - 2, ART);
            r(ctx, INK, ox, oy, 1, ART);
            r(ctx, INK, ox + ART - 1, oy, 1, ART);
            if (flat) ladderRails(ctx, ox, oy, 0, ART);
          }
          break;
        case T.Wall:
          wallTile(ctx, ox, oy, y, nearOpen(x, y));
          break;
        case T.Door:
        case T.DoorTop:
          doorTile(ctx, ox, oy, t === T.DoorTop, nearOpen(x, y));
          break;
        case T.Hull: {
          const up = at(x, y - 1);
          if (isInside(up) && up !== T.DoorTop) {
            const above = roomAt(x, y - 1) ?? roomAt(x - 1, y - 1) ?? roomAt(x + 1, y - 1);
            slabTile(ctx, ox, oy, x, y, above, isInside(at(x, y + 1)), at);
          } else hullTile(ctx, ox, oy, x, y, at);
          break;
        }
      }
    }
  }

  if (flat) {
    // 굴뚝 (바깥 갑판 한가운데, 먼 쪽 난간보다 앞)
    drawFunnel(ctx, layout.funnelX * ART);

    // 사다리 머리: 위층 바닥 위로 손잡이가 튀어나와 있다
    for (const l of layout.ladders) {
      const { head } = ladderEnds(l);
      const ox = head.x * ART;
      const oy = head.y * ART;
      ladderRails(ctx, ox, oy, 7, ART);
      r(ctx, INK, ox + 2, oy + 6, 4, 2);
      r(ctx, INK, ox + 10, oy + 6, 4, 2);
    }
  }

  // 조타실 지붕 위 돛대
  const mx = 41 * ART;
  r(ctx, INK, mx + 7, 1, 2, 15);
  r(ctx, INK, mx + 2, 5, 12, 2);
  r(ctx, '#ffd84d', mx + 7, 0, 2, 2);
  r(ctx, '#d9493a', mx + 9, 2, 5, 3);
  return c;
}

function drawFunnel(ctx: Ctx, x0: number) {
  const h = 5 * ART;
  for (let y = 0; y < h; y++) {
    const inset = Math.max(0, Math.round((h - y) / 26));
    const x = x0 + 4 + inset;
    const w = 3 * ART - 8 - inset * 2;
    const c = y < 4 ? INK : y < 16 ? '#d9493a' : y < 19 ? '#2f4f6e' : '#f3f0e6';
    r(ctx, INK, x - 1, y, w + 2, 1);
    r(ctx, c, x, y, w, 1);
    if (y >= 19) r(ctx, '#d4cfc2', x + w - 6, y, 5, 1);
  }
}

// ─────────────── 가구 (옆모습) ───────────────

type Painter = (ctx: Ctx) => void;

const FURN: Record<Exclude<ContainerKind, 'boat'>, Painter> = {
  bed: (c) => {
    box(c, 0, 2, 5, 14, '#7a5236');
    r(c, '#9a6a46', 1, 3, 3, 1);
    box(c, 3, 10, 28, 4, '#7a5236');
    r(c, INK, 4, 6, 26, 5);
    r(c, '#f6f1e4', 5, 7, 24, 3);
    box(c, 5, 4, 8, 4, '#ffffff', '#b9b2a2');
    box(c, 12, 5, 18, 6, '#3f7bd1');
    r(c, '#5b95e6', 13, 6, 16, 1);
    r(c, '#2f63ad', 13, 9, 16, 1);
    box(c, 28, 6, 4, 10, '#7a5236');
    r(c, INK, 6, 14, 2, 2);
    r(c, INK, 25, 14, 2, 2);
  },
  drawer: (c) => {
    box(c, 4, 0, 7, 4, '#f0d890');
    r(c, INK, 7, 4, 1, 2);
    box(c, 2, 5, 12, 11, '#a8743f');
    r(c, '#c58d52', 3, 6, 10, 1);
    r(c, '#6e4a2a', 3, 10, 10, 1);
    r(c, '#e8c06a', 7, 8, 2, 1);
    r(c, '#e8c06a', 7, 12, 2, 1);
  },
  wardrobe: (c) => {
    r(c, INK, 0, 0, 16, 3);
    r(c, '#6e4a2a', 1, 1, 14, 1);
    box(c, 1, 2, 14, 29, '#8a5a34');
    r(c, '#a8743f', 2, 3, 12, 27);
    r(c, '#6e4a2a', 7, 3, 2, 27);
    for (const [x, y] of [
      [3, 5],
      [9, 5],
      [3, 18],
      [9, 18],
    ])
      box(c, x, y, 4, 10, '#a8743f', '#6e4a2a');
    r(c, '#e8c06a', 6, 16, 1, 2);
    r(c, '#e8c06a', 9, 16, 1, 2);
    r(c, INK, 2, 31, 3, 1);
    r(c, INK, 11, 31, 3, 1);
  },
  suitcase: (c) => {
    r(c, INK, 6, 1, 5, 1);
    r(c, INK, 6, 1, 1, 4);
    r(c, INK, 10, 1, 1, 4);
    box(c, 3, 4, 11, 11, '#d9493a');
    r(c, '#f0705f', 4, 5, 9, 1);
    r(c, '#8a2a20', 6, 6, 1, 8);
    r(c, '#8a2a20', 10, 6, 1, 8);
    r(c, '#e8c06a', 8, 9, 1, 2);
    r(c, INK, 4, 15, 2, 1);
    r(c, INK, 11, 15, 2, 1);
  },
  table: (c) => {
    r(c, '#ffffff', 5, 4, 9, 2);
    r(c, '#b9b2a2', 5, 5, 9, 1);
    r(c, '#d9493a', 8, 3, 3, 1);
    box(c, 20, 0, 4, 6, '#bfe4f7');
    r(c, '#e8a03a', 21, 3, 2, 2);
    r(c, '#f6f1e4', 15, 2, 2, 4);
    r(c, '#ffd84d', 15, 0, 2, 2);
    box(c, 1, 6, 30, 6, '#f6f1e4', '#8a6446');
    r(c, '#d9493a', 2, 10, 28, 1);
    for (let x = 4; x < 28; x += 6) r(c, '#e3d9c0', x, 7, 1, 3);
    r(c, '#6e4a2a', 4, 12, 2, 4);
    r(c, '#6e4a2a', 26, 12, 2, 4);
  },
  bookshelf: (c) => {
    box(c, 1, 0, 14, 32, '#6e4a2a');
    const colors = ['#d9493a', '#3f7bd1', '#e8c06a', '#4c9a5a', '#9a5ad1', '#f0f0e0'];
    for (let s = 0; s < 4; s++) {
      const y = 2 + s * 7;
      r(c, '#4a301c', 2, y, 12, 6);
      for (let b = 0; b < 6; b++) {
        const hgt = 4 + ((b + s) % 3);
        if ((b + s) % 5 === 4) continue;
        r(c, colors[(b + s * 2) % colors.length], 2 + b * 2, y + 6 - hgt, 2, hgt);
      }
      r(c, '#8a5a34', 2, y + 6, 12, 1);
    }
  },
  counter: (c) => {
    r(c, '#4c9a5a', 3, 0, 3, 5);
    r(c, '#4c9a5a', 4, -1, 1, 2);
    r(c, '#d9493a', 25, 1, 3, 4);
    box(c, 12, 1, 3, 4, '#bfe4f7');
    box(c, 0, 5, 32, 11, '#5a3420');
    r(c, '#7a4a2c', 1, 6, 30, 2);
    r(c, '#9a623c', 1, 6, 30, 1);
    for (let x = 6; x < 30; x += 8) r(c, '#3e2414', x, 9, 1, 6);
    r(c, '#d9a441', 1, 13, 30, 1);
  },
  fridge: (c) => {
    box(c, 2, 1, 12, 31, '#eef1f2');
    r(c, '#ffffff', 3, 2, 1, 29);
    r(c, '#c8d0d4', 3, 11, 10, 1);
    r(c, '#8a959b', 11, 4, 1, 5);
    r(c, '#8a959b', 11, 14, 1, 8);
    r(c, '#d9493a', 5, 16, 2, 2);
    r(c, '#ffd84d', 7, 20, 2, 2);
  },
  cupboard: (c) => {
    box(c, 1, 1, 14, 14, '#e6d2a6', '#7a5236');
    box(c, 2, 2, 6, 12, '#bfe4f7', '#a88a5a');
    box(c, 8, 2, 6, 12, '#bfe4f7', '#a88a5a');
    for (const y of [5, 10]) {
      r(c, '#ffffff', 3, y, 4, 2);
      r(c, '#ffffff', 9, y, 4, 2);
    }
    r(c, INK, 0, 15, 16, 2);
    r(c, '#a88a5a', 0, 15, 16, 1);
    box(c, 1, 17, 14, 15, '#e6d2a6', '#7a5236');
    r(c, '#a88a5a', 7, 18, 2, 13);
    r(c, '#7a5236', 5, 23, 1, 2);
    r(c, '#7a5236', 10, 23, 1, 2);
  },
  shelf: (c) => {
    // 쓰러진 선반 + 쏟아진 상자
    box(c, 0, 10, 16, 6, '#9aa3a8');
    r(c, INK, 5, 10, 1, 6);
    r(c, INK, 10, 10, 1, 6);
    box(c, 1, 5, 6, 6, '#c58d52');
    r(c, '#8a5a34', 2, 7, 4, 1);
    box(c, 8, 3, 5, 5, '#d9b27a');
    box(c, 12, 7, 4, 4, '#3f7bd1');
  },
  medcab: (c) => {
    box(c, 1, 2, 14, 30, '#f6f8f9');
    box(c, 2, 3, 12, 12, '#d6eef7', '#b4c5cf');
    r(c, '#d9493a', 4, 9, 2, 5);
    r(c, '#4c9a5a', 7, 10, 2, 4);
    r(c, '#e8c06a', 10, 8, 2, 6);
    r(c, '#d6dde1', 2, 16, 12, 1);
    r(c, '#d9493a', 7, 19, 2, 8);
    r(c, '#d9493a', 4, 22, 8, 2);
    r(c, '#8a959b', 12, 23, 1, 3);
  },
  cot: (c) => {
    r(c, '#8a959b', 1, 1, 2, 15);
    r(c, '#8a959b', 29, 5, 2, 11);
    r(c, '#6c7378', 1, 11, 30, 2);
    r(c, INK, 3, 6, 26, 5);
    r(c, '#f6f8f9', 4, 7, 24, 3);
    box(c, 4, 4, 8, 4, '#ffffff', '#b9b2a2');
    box(c, 11, 5, 18, 5, '#8a9a6a');
    r(c, '#a6b585', 12, 6, 16, 1);
    r(c, INK, 4, 14, 2, 2);
    r(c, INK, 26, 14, 2, 2);
  },
  crate: (c) => {
    box(c, 1, 2, 14, 14, '#c58d52');
    r(c, '#8a5a34', 2, 6, 12, 1);
    r(c, '#8a5a34', 2, 11, 12, 1);
    for (let i = 0; i < 12; i++) r(c, '#8a5a34', 2 + i, 3 + i, 1, 1);
    r(c, '#e0a96a', 2, 3, 12, 1);
    r(c, INK, 5, 8, 6, 2);
  },
  ebox: (c) => {
    box(c, 2, 0, 9, 9, '#d9493a');
    box(c, 4, 1, 5, 5, '#bfe4f7', '#8a2a20');
    r(c, '#d9493a', 6, 2, 1, 3);
    r(c, '#ffd84d', 3, 7, 7, 1);
    // 소화기
    r(c, INK, 11, 7, 4, 9);
    r(c, '#d9493a', 12, 8, 2, 7);
    r(c, INK, 10, 6, 3, 1);
  },
  locker: (c) => {
    box(c, 2, 1, 12, 31, '#5d7f99');
    r(c, '#7a9ab3', 3, 2, 10, 1);
    r(c, '#3f5a70', 7, 2, 1, 29);
    for (const x of [4, 9]) for (let y = 4; y < 10; y += 2) r(c, '#3f5a70', x, y, 3, 1);
    r(c, '#e8c06a', 5, 16, 1, 3);
    r(c, '#e8c06a', 9, 16, 1, 3);
  },
  sofa: (c) => {
    box(c, 2, 3, 28, 8, '#2f8a7a');
    r(c, '#3fa592', 3, 4, 26, 1);
    for (const x of [11, 20]) r(c, '#256f62', x, 4, 1, 6);
    box(c, 2, 9, 28, 5, '#3aa592');
    box(c, 0, 6, 5, 9, '#256f62');
    box(c, 27, 6, 5, 9, '#256f62');
    box(c, 5, 5, 5, 4, '#e8c06a');
    r(c, INK, 4, 14, 2, 2);
    r(c, INK, 26, 14, 2, 2);
  },
  toolbox: (c) => {
    r(c, INK, 4, 5, 7, 1);
    r(c, INK, 4, 5, 1, 3);
    r(c, INK, 10, 5, 1, 3);
    box(c, 1, 8, 13, 8, '#d9493a');
    r(c, '#b8433a', 2, 9, 11, 2);
    r(c, '#e8c06a', 7, 12, 2, 2);
    // 렌치
    r(c, INK, 13, 2, 3, 14);
    r(c, '#b4bbc0', 14, 3, 1, 12);
    r(c, '#b4bbc0', 13, 2, 3, 2);
  },
  chart: (c) => {
    r(c, INK, 0, 4, 16, 4);
    r(c, '#f0e0b0', 1, 5, 14, 2);
    r(c, '#3f7bd1', 3, 5, 4, 1);
    r(c, '#d9493a', 9, 6, 3, 1);
    box(c, 1, 8, 14, 8, '#a8743f');
    r(c, '#6e4a2a', 2, 11, 12, 1);
    r(c, '#e8c06a', 7, 9, 2, 1);
    r(c, '#e8c06a', 7, 13, 2, 1);
  },
};

export function drawFurniture(kind: Exclude<ContainerKind, 'boat'>, w: number, h: number): HTMLCanvasElement {
  const [c, ctx] = canvas(w * ART, h * ART);
  FURN[kind](ctx);
  return c;
}

/** 구명보트: 갑판 위 기중기(대빗)에 매달린 주황 보트. 4칸 × 3칸 */
export function drawBoat(): HTMLCanvasElement {
  const w = 4 * ART;
  const h = 3 * ART;
  const [c, ctx] = canvas(w, h);
  // 대빗
  for (const [px, dir] of [
    [2, 1],
    [w - 5, -1],
  ] as const) {
    r(ctx, INK, px - 1, 5, 5, h - 5);
    r(ctx, '#c9d0d4', px, 6, 3, h - 6);
    r(ctx, '#f3f0e6', px, 6, 1, h - 6);
    const ax = dir > 0 ? px : px - 7;
    r(ctx, INK, ax - 1, 3, 12, 5);
    r(ctx, '#c9d0d4', ax, 4, 10, 3);
    // 밧줄
    const rx = dir > 0 ? px + 8 : px - 6;
    r(ctx, '#e8d9b0', rx, 7, 1, 12);
  }
  // 덮개
  r(ctx, INK, 12, 11, w - 24, 10);
  r(ctx, INK, 10, 13, w - 20, 8);
  r(ctx, '#f3f0e6', 13, 12, w - 26, 9);
  r(ctx, '#f3f0e6', 11, 14, w - 22, 7);
  for (let x = 16; x < w - 16; x += 8) r(ctx, '#2f4f6e', x, 15, 4, 3);
  r(ctx, '#d9493a', 11, 19, w - 22, 1);
  // 선체
  r(ctx, INK, 3, 20, w - 6, 3);
  r(ctx, INK, 4, 22, w - 8, 10);
  r(ctx, INK, 8, 31, w - 16, 4);
  r(ctx, '#f3f0e6', 4, 21, w - 8, 1);
  r(ctx, '#f2762e', 5, 22, w - 10, 9);
  r(ctx, '#ff9a55', 5, 22, w - 10, 1);
  r(ctx, '#c4561a', 9, 31, w - 18, 3);
  r(ctx, '#c4561a', 5, 29, w - 10, 2);
  // 구명환 무늬
  for (const x of [14, w - 20]) {
    r(ctx, '#f3f0e6', x, 24, 6, 4);
    r(ctx, '#d9493a', x + 2, 24, 2, 4);
    r(ctx, '#f2762e', x + 2, 25, 2, 2);
  }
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

// ─────────────── 주인공 (16 × 24) ───────────────

export const PLAYER_W = 16;
export const PLAYER_H = 24;

const PAL: Record<string, string> = {
  K: INK,
  H: '#6b3f22',
  h: '#8f5a35',
  S: '#f5c9a0',
  s: '#d9a27a',
  E: INK,
  O: '#f2762e',
  o: '#c4561a',
  W: '#f3f0e6',
  B: '#3b6fd1',
  P: '#34405e',
  F: INK,
};

const SIDE_HEAD = [
  '................',
  '......KKKKK.....',
  '.....KHHHHHK....',
  '....KHHhhHHHK...',
  '....KHHHHHSSK...',
  '....KHHHHSSEK...',
  '....KHHHSSSSSK..',
  '.....KHSSSSsK...',
  '......KKSSKK....',
];
const SIDE_BODY_STAND = [
  '.....KKOOOKK....',
  '....KOOWOOOOK...',
  '....KOOWBBOOK...',
  '....KOOWBBOOK...',
  '....KoOOBBOoK...',
  '....KoOOSSOoK...',
  '.....KBBBBBBK...',
];
const SIDE_BODY_A = [
  '.....KKOOOKK....',
  '....KOOWOOOOK...',
  '....KOOWOBBOK...',
  '....KOOWOOBBK...',
  '....KoOOOOBBKK..',
  '....KoOOOOOSSK..',
  '.....KBBBBBBK...',
];
const SIDE_BODY_B = [
  '.....KKOOOKK....',
  '....KOOWOOOOK...',
  '...KBBWOOOOOK...',
  '..KBBOWOOOOOK...',
  '..KSSOOOOOOoK...',
  '...KKoOOOOOoK...',
  '.....KBBBBBBK...',
];
const SIDE_LEGS_STAND = [
  '.....KPPPPPK....',
  '.....KPPPPPK....',
  '......KPPPK.....',
  '......KPPPK.....',
  '......KPPPK.....',
  '......KPPPK.....',
  '......KFFFFK....',
  '......KKKKKK....',
];
const SIDE_LEGS_A = [
  '.....KPPPPPK....',
  '.....KPPKPPK....',
  '....KPPK.KPPK...',
  '....KPPK.KPPK...',
  '...KPPK...KPPK..',
  '...KPPK...KPPK..',
  '..KFFFK...KFFFFK',
  '..KKKKK...KKKKKK',
];
const SIDE_LEGS_B = [
  '.....KPPPPPK....',
  '.....KPPPPPK....',
  '......KPPPK.....',
  '.....KPPPPK.....',
  '.....KPPKPPK....',
  '.....KPPKKPPK...',
  '.....KFFFKFFFK..',
  '.....KKKKKKKKK..',
];

/** 뒷모습 (사다리). 왼손을 위로 뻗고 오른발을 디딘 자세. 뒤집으면 반대 동작 */
const CLIMB = [
  '..KK............',
  '.KSSK.KKKKK.....',
  '.KSSKKHHHHHK....',
  '.KBBKHHhHhHHK...',
  '.KBBKHHHHHHHK...',
  '.KBBKHHHHHHHK...',
  '..KBKsHHHHHsK...',
  '..KBKKHHHHHK....',
  '..KBKOKSSSKOK...',
  '..KKOOOOOOOOKK..',
  '....KOWOOOWOKSK.',
  '....KOWOOOWOKSK.',
  '....KOOOOOOOKBK.',
  '....KoOOOOOoKK..',
  '.....KoooooK....',
  '.....KBBBBBK....',
  '.....KPPKPPK....',
  '.....KPPKPPK....',
  '.....KPPKPPK....',
  '.....KPPKFFK....',
  '.....KPPKKKK....',
  '.....KPPK.......',
  '.....KFFK.......',
  '.....KKKK.......',
];

function paint(rows: string[]): HTMLCanvasElement {
  const [c, ctx] = canvas(PLAYER_W, PLAYER_H);
  rows.forEach((row, y) => {
    for (let x = 0; x < Math.min(row.length, PLAYER_W); x++) {
      const col = PAL[row[x]];
      if (col) r(ctx, col, x, y);
    }
  });
  return c;
}

/** 옆모습(오른쪽) [서기, 걷기1, 걷기2] + 사다리 뒷모습. 왼쪽·반대 동작은 뒤집어 쓴다 */
export function drawPlayerFrames(): { side: HTMLCanvasElement[]; climb: HTMLCanvasElement } {
  return {
    side: [
      paint([...SIDE_HEAD, ...SIDE_BODY_STAND, ...SIDE_LEGS_STAND]),
      paint([...SIDE_HEAD, ...SIDE_BODY_A, ...SIDE_LEGS_A]),
      paint([...SIDE_HEAD, ...SIDE_BODY_B, ...SIDE_LEGS_B]),
    ],
    climb: paint(CLIMB),
  };
}

/** 섬 사건 무대(src/island)가 같은 주인공을 옷만 바꿔 다시 그릴 때 쓰는 원본 */
export const PLAYER_ROWS = { head: SIDE_HEAD, body: SIDE_BODY_STAND, legs: SIDE_LEGS_STAND } as const;
export const PLAYER_PAL: Readonly<Record<string, string>> = PAL;

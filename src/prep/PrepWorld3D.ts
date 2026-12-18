/**
 * 준비 단계 3D 입체 렌더러 (Three.js). 배를 실제 공간으로 세우고, 주인공이 방 안을 앞뒤좌우로 걸어 다닌다.
 * 카메라는 비스듬히 위에서 내려다보며 따라가고, 지금 층보다 위층은 들어 올려 치운다 (지붕을 걷어 낸 집을 내려다보는 시점).
 * 규칙은 PrepSim 그대로다: 발밑 칸 x(freeStep)와 손 닿는 것(focus)만 알려 주면 방·침수·사다리·뒤지기·구명보트가 2D와 같다.
 * 메뉴·대화창은 React HUD(PrepUi) 그대로다.
 *
 * 좌표: 월드 X = 칸 x, Y = -칸 y (층 바닥 = -(걷는 줄 + 1)), Z = 배의 폭 (뒷벽 -2.5 ~ 앞벽 2.5, 카메라는 +Z 쪽).
 * 둘러보기는 앞벽을 낮게 자른 배 단면을 정면에서 보고, 시작하면 주인공 쪽으로 날아 들어가 위에서 내려다본다.
 */
import * as THREE from 'three';
import { ITEM_ART_IDS, ITEM_ICON_SIZE, itemSprite } from '../art/itemArt';
import { type Dir, type Focus, type PrepSim, deckOfY } from './prepSim';
import type { PrepRenderer, PrepUi } from './prepUi';
import { ART, ROOM_STYLE, drawBubble, drawShipBase } from './pixelArt';
import { CONTAINERS, DECK_NAMES, type Furniture, H, type Ladder, type Room, type ShipLayout, T, W, WALK_ROWS, WATERLINE } from './shipGen';
import { CAPTURE, type Cutout, type Face, KEYS, type Label, Labels, Quads, SEA, SKY, type UV, type V3, bandTex, cutout, cutoutMesh, pixelTex, srgb } from './threeKit';

/** 방 안쪽 뒷벽·앞벽 z, 바깥 선체 z */
const Z_BACK = -2.5;
const Z_FRONT = 2.5;
const HULL_Z = 2.8;
const ROOM_H = 3;
/** 카메라 쪽 앞벽은 이만큼만 남기고 자른다 */
const FRONT_H = 0.55;
/** 칸막이 문이 뚫린 z 구간과 그 가운데를 지나는 통로 */
const DOOR_Z0 = 0.15;
const DOOR_Z1 = 1.85;
const AISLE_Z = 1.0;
/** 위층 바닥의 사다리 구멍 (뒷벽 ~ 이 z) */
const HATCH_Z1 = -1.45;
/** 사다리 가로대 z, 사다리 타는 몸의 z, 타고 나서 비켜서는 z */
const LADDER_Z = -2.3;
const CLIMB_Z = -1.98;
const EXIT_Z = -1.05;
/** 아래층에서 사다리 앞, 위층에서 구멍 앞 */
const LOW_ACCESS_Z = -1.35;
const UP_ACCESS_Z = -1.1;
/** 주인공 몸 반지름, 손 닿는 거리 */
const RADIUS = 0.27;
const REACH = 0.62;
const ITEM_REACH = 0.62;
const LADDER_REACH = 0.72;
/** 화살표로 사다리 타기: 사다리 가운데에서 이만큼 안이면 붙잡는다, 이만큼 안이면 사다리 쪽으로 끌어 준다 */
const GRAB_X = 0.6;
const PULL_X = 0.8;
/** 화면 안쪽(↑)으로 이만큼 이상 밀고 있어야 사다리로 들어가는 것으로 본다 (↑+옆 대각선 포함) */
const PUSH_IN = -0.55;
const PLAYER_TOP = 1.56;
const FOV = 32;
const PEEK_PITCH = 0.12;
const PEEK_YAW = 0.06;
const RUN_PITCH = 0.94;
const RUN_YAW = 0.1;
/** 따라가기 중 아래 대화창이 가릴 수 있는 높이 어림값(px). 2D와 같다 */
const DIALOG_ESTIMATE = 150;
/** 층 바닥 그림(바닥 무늬 모음)에서 한 층이 차지하는 높이(px): z -3 ~ 3 */
const FLOOR_STRIP = 96;

/** 레이어: 0 = 두 카메라 모두, 1 = 미니맵만, 2 = 큰 화면만 */
const L_MINI = 1;
const L_MAIN = 2;

const INK = '#2b2220';
const CAP = '#2a2430';

const floorY = (d: number) => -(WALK_ROWS[d] + 1);
const DIRV: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const focusKey = (f: Focus) => (!f ? '' : f.type === 'item' ? `i${f.uid}` : f.type === 'furniture' ? `f${f.fid}` : `l${f.x}`);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
const COL = new Map<string, THREE.Color>();
const col = (hex: string) => {
  let c = COL.get(hex);
  if (!c) {
    c = srgb(hex);
    COL.set(hex, c);
  }
  return c;
};

interface Box {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

type Paint = string | ((f: Face) => string | null);

/** 색 상자를 모아 한 덩어리 도형으로 (가구·사람·벽). 변환을 걸면 비스듬히 놓인 상자도 넣는다 */
class Vox {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private m: THREE.Matrix4 | null = null;
  private nm = new THREE.Matrix3();
  private v = new THREE.Vector3();

  get empty() {
    return this.idx.length === 0;
  }

  transform(m: THREE.Matrix4 | null): this {
    this.m = m;
    if (m) this.nm.getNormalMatrix(m);
    return this;
  }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, paint: Paint): this {
    const faces: [Face, V3, V3, V3, V3, V3][] = [
      ['front', [0, 0, 1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
      ['back', [0, 0, -1], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]],
      ['top', [0, 1, 0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]],
      ['bottom', [0, -1, 0], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
      ['left', [-1, 0, 0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
      ['right', [1, 0, 0], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]],
    ];
    for (const [f, n, a, b, c, d] of faces) {
      const hex = typeof paint === 'string' ? paint : paint(f);
      if (!hex) continue;
      const k = col(hex);
      const i = this.pos.length / 3;
      for (const p of [a, b, c, d]) {
        this.v.set(p[0], p[1], p[2]);
        if (this.m) this.v.applyMatrix4(this.m);
        this.pos.push(this.v.x, this.v.y, this.v.z);
        this.col.push(k.r, k.g, k.b);
      }
      this.v.set(n[0], n[1], n[2]);
      if (this.m) this.v.applyMatrix3(this.nm).normalize();
      for (let j = 0; j < 4; j++) this.nor.push(this.v.x, this.v.y, this.v.z);
      this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    return this;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// ─────────────── 그림 (바닥 무늬·바깥 선체판) ───────────────

/** 층마다 방 바닥 무늬를 한 장에 그린다. 층 d는 y = d*96 부터, z -3 → 3 이 위 → 아래 */
function paintFloors(layout: ShipLayout): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W * ART;
  c.height = 4 * FLOOR_STRIP;
  const ctx = c.getContext('2d')!;
  const r = (color: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  for (const room of layout.rooms) {
    const st = ROOM_STYLE[room.kind];
    const x0 = room.x0 * ART;
    const x1 = (room.x1 + 1) * ART;
    const y0 = room.deck * FLOOR_STRIP;
    const w = x1 - x0;
    const hh = FLOOR_STRIP;
    r(st.floor, x0, y0, w, hh);
    switch (room.kind) {
      case 'my_cabin':
      case 'next_cabin':
      case 'lifeboat': {
        // 길게 깐 널빤지 (갑판은 티크)
        for (let row = 0; row * 6 < hh; row++) {
          const y = y0 + row * 6;
          r(st.floorDk, x0, y, w, 1);
          const off = (row * 11) % 28;
          for (let x = x0 + off; x < x1; x += 28) r(st.floorDk, x, y, 1, 6);
          for (let x = x0 + ((row * 17) % 9); x < x1; x += 9 + (row % 3) * 4) r(st.floorHi, x, y + 3, 3, 1);
        }
        break;
      }
      case 'corridor':
      case 'lounge': {
        // 카펫: 테두리 + 마름모 무늬
        r(st.floorDk, x0, y0 + 8, w, 2);
        r(st.floorDk, x0, y0 + hh - 10, w, 2);
        for (let y = y0 + 14; y < y0 + hh - 12; y += 8) {
          for (let x = x0 + ((y / 8) % 2 ? 4 : 0); x < x1; x += 8) {
            r(st.floorHi, x + 3, y, 2, 1);
            r(st.floorHi, x + 2, y + 1, 4, 1);
            r(st.floorHi, x + 3, y + 2, 2, 1);
          }
        }
        break;
      }
      case 'dining': {
        // 쪽매 마루
        for (let y = y0; y < y0 + hh; y += 8) {
          for (let x = x0; x < x1; x += 8) {
            const alt = (x / 8 + y / 8) % 2 === 0;
            r(alt ? st.floorHi : st.floor, x, y, 8, 8);
            r(st.floorDk, x, y, 8, 1);
            r(st.floorDk, x, y, 1, 8);
          }
        }
        break;
      }
      case 'kitchen':
      case 'infirmary': {
        for (let y = y0; y < y0 + hh; y += 8) {
          for (let x = x0; x < x1; x += 8) {
            r((x / 8 + y / 8) % 2 === 0 ? st.floorHi : st.floor, x, y, 8, 8);
            r(st.floorDk, x, y, 8, 1);
            r(st.floorDk, x, y, 1, 8);
          }
        }
        break;
      }
      case 'storage':
      case 'engine': {
        // 철판: 판 이음매 + 미끄럼 방지 돌기
        for (let y = y0; y < y0 + hh; y += 16) r(st.floorDk, x0, y, w, 1);
        for (let x = x0; x < x1; x += 32) r(st.floorDk, x, y0, 1, hh);
        for (let y = y0 + 3; y < y0 + hh; y += 5) {
          for (let x = x0 + (((y - y0) / 5) % 2 ? 2 : 5); x < x1; x += 6) r(st.floorHi, x, y, 2, 1);
        }
        break;
      }
      default: {
        for (let i = 0; i < (w * hh) / 40; i++) {
          const x = x0 + Math.floor(hash(i + room.x0 * 31) * w);
          const y = y0 + Math.floor(hash(i * 7 + room.deck) * hh);
          r(i % 2 ? st.floorHi : st.floorDk, x, y, 1, 1);
        }
      }
    }
  }
  // 칸막이 문턱
  for (let d = 0; d < 4; d++) {
    const y = WALK_ROWS[d];
    for (let x = 0; x < W; x++) {
      if (layout.tiles[y * W + x] !== T.Door) continue;
      r('#4a4250', x * ART, d * FLOOR_STRIP, ART, FLOOR_STRIP);
      r('#6a6070', x * ART + 3, d * FLOOR_STRIP, 2, FLOOR_STRIP);
      r('#6a6070', x * ART + 11, d * FLOOR_STRIP, 2, FLOOR_STRIP);
    }
  }
  // 사다리 구멍 앞 노랑·검정 경고 띠
  for (const l of layout.ladders) {
    const y = l.top * FLOOR_STRIP + Math.round((HATCH_Z1 + 3) * ART);
    for (let i = 0; i < ART; i++) r(((i >> 2) % 2) ? INK : '#f2c230', l.x * ART + i, y, 1, 4);
  }
  return c;
}

/** 배 바깥 옆판: 물 위는 흰색, 물 아래는 붉은 선체, 층마다 둥근 창 */
function paintPlating(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W * ART;
  c.height = H * ART;
  const ctx = c.getContext('2d')!;
  const r = (color: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const wl = Math.round(WATERLINE * ART);
  r('#f3f0e6', 0, 0, c.width, wl);
  r('#b8373a', 0, wl, c.width, c.height - wl);
  for (let x = 0; x < c.width; x += 32) {
    r('#dcd6c8', x, 0, 1, wl);
    r('#9c2e31', x, wl, 1, c.height - wl);
  }
  for (let y = 0; y < H; y++) r(y * ART < wl ? '#dcd6c8' : '#9c2e31', 0, y * ART, c.width, 1);
  r('#2f4f6e', 0, wl - 2, c.width, 3);
  for (let d = 1; d < 4; d++) {
    const cy = (WALK_ROWS[d] - 1) * ART + 6;
    const under = cy > wl;
    for (let x = 1; x < W; x += 2) {
      const cx = x * ART + 8;
      r(INK, cx - 3, cy - 5, 6, 10);
      r(INK, cx - 5, cy - 3, 10, 6);
      r(INK, cx - 4, cy - 4, 8, 8);
      r('#d8c27a', cx - 3, cy - 4, 6, 8);
      r('#d8c27a', cx - 4, cy - 3, 8, 6);
      r(under ? '#1d4e7a' : '#8fd0f0', cx - 2, cy - 3, 4, 6);
      r(under ? '#1d4e7a' : '#8fd0f0', cx - 3, cy - 2, 6, 4);
      r(under ? '#2a6496' : '#c8ecfb', cx - 2, cy - 2, 2, 1);
    }
  }
  return c;
}

// ─────────────── 가구 모형 ───────────────

interface Model {
  vox: Vox;
  /** 바닥 발자리 (가구 x 기준, 뒷벽 기준 z) */
  foot: Box;
  /** 높이 */
  top: number;
}

/** 가구를 색 상자로 쌓는다. x는 0 ~ 가구 칸 수, z는 0(벽 쪽) → 앞으로 */
function furnModel(f: Furniture, room: Room): Model {
  const v = new Vox();
  const b = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Paint) => v.box(x0, y0, z0, x1, y1, z1, c);
  const st = ROOM_STYLE[room.kind];
  let n = f.fid * 13;
  const rnd = () => hash(n++);
  switch (f.kind) {
    case 'bed': {
      const blanket = room.kind === 'my_cabin' ? '#3b6fd1' : '#5f9e6e';
      b(0.04, 0, 0.02, 1.96, 0.3, 1.26, '#8a5a35');
      b(0, 0, 0, 0.12, 0.95, 1.28, '#a8743f');
      b(1.88, 0, 0, 2, 0.6, 1.28, '#a8743f');
      b(0.12, 0.3, 0.06, 1.88, 0.5, 1.22, '#f3f0e6');
      b(0.16, 0.5, 0.2, 0.52, 0.62, 1.08, '#fffaf0');
      b(0.6, 0.5, 0.04, 1.88, 0.57, 1.24, blanket);
      b(0.6, 0.24, 1.22, 1.88, 0.57, 1.27, blanket);
      return { vox: v, foot: { x0: 0, x1: 2, z0: 0, z1: 1.28 }, top: 0.95 };
    }
    case 'drawer': {
      b(0.08, 0, 0, 0.92, 0.82, 0.56, '#a8743f');
      for (let i = 0; i < 3; i++) {
        b(0.13, 0.07 + i * 0.25, 0.56, 0.87, 0.28 + i * 0.25, 0.59, '#c58d52');
        b(0.46, 0.15 + i * 0.25, 0.59, 0.54, 0.2 + i * 0.25, 0.63, INK);
      }
      b(0.05, 0.82, 0, 0.95, 0.88, 0.6, '#7a4a2c');
      b(0.42, 0.88, 0.15, 0.58, 1.02, 0.31, '#d8c27a');
      b(0.33, 1.02, 0.08, 0.67, 1.22, 0.38, '#fff3d6');
      return { vox: v, foot: { x0: 0.05, x1: 0.95, z0: 0, z1: 0.63 }, top: 1.22 };
    }
    case 'wardrobe': {
      b(0.05, 0, 0, 0.95, 1.95, 0.68, '#7a4a2c');
      b(0.1, 0.08, 0.68, 0.49, 1.86, 0.71, '#9a623c');
      b(0.51, 0.08, 0.68, 0.9, 1.86, 0.71, '#9a623c');
      b(0.42, 0.9, 0.71, 0.46, 1.1, 0.75, '#d8c27a');
      b(0.54, 0.9, 0.71, 0.58, 1.1, 0.75, '#d8c27a');
      b(0.02, 1.95, 0, 0.98, 2.05, 0.72, '#5a3420');
      return { vox: v, foot: { x0: 0.02, x1: 0.98, z0: 0, z1: 0.75 }, top: 2.05 };
    }
    case 'suitcase': {
      b(0.2, 0.06, 0.12, 0.8, 0.78, 0.48, '#d9493a');
      b(0.2, 0.38, 0.48, 0.8, 0.44, 0.5, '#f3f0e6');
      b(0.42, 0.78, 0.26, 0.58, 0.9, 0.34, INK);
      b(0.24, 0, 0.2, 0.32, 0.06, 0.28, INK);
      b(0.68, 0, 0.2, 0.76, 0.06, 0.28, INK);
      b(0.08, 0, 0.6, 0.62, 0.05, 0.95, '#3b6fd1');
      return { vox: v, foot: { x0: 0.18, x1: 0.82, z0: 0, z1: 0.52 }, top: 0.9 };
    }
    case 'table': {
      const dining = room.kind === 'dining';
      for (const [x, z] of [
        [0.2, 0.12],
        [1.7, 0.12],
        [0.2, 0.88],
        [1.7, 0.88],
      ])
        b(x, 0, z, x + 0.1, 0.74, z + 0.1, '#5a3420');
      b(0.08, 0.72, 0.02, 1.92, 0.8, 1.08, '#7a4a2c');
      if (dining) {
        b(0.04, 0.8, -0.02, 1.96, 0.83, 1.12, '#fff3d6');
        b(0.04, 0.6, 1.1, 1.96, 0.83, 1.13, '#fff3d6');
      }
      b(0.35, 0.83, 0.35, 0.65, 0.86, 0.65, '#f3f0e6');
      b(1.35, 0.83, 0.45, 1.65, 0.86, 0.75, '#f3f0e6');
      b(0.96, 0.83, 0.48, 1.04, 1.03, 0.56, '#d9493a');
      // 의자 둘 (식탁 양 끝)
      for (const x of [-0.32, 2.0]) {
        b(x + 0.02, 0, 0.3, x + 0.3, 0.42, 0.8, '#8a5a35');
        b(x < 0 ? x + 0.02 : x + 0.24, 0.42, 0.3, x < 0 ? x + 0.08 : x + 0.3, 0.95, 0.8, '#8a5a35');
      }
      return { vox: v, foot: { x0: -0.3, x1: 2.3, z0: 0, z1: 1.13 }, top: 1.03 };
    }
    case 'bookshelf': {
      b(0.05, 0, 0, 0.95, 1.95, 0.06, '#5a3420');
      b(0.05, 0, 0, 0.12, 1.95, 0.45, '#7a4a2c');
      b(0.88, 0, 0, 0.95, 1.95, 0.45, '#7a4a2c');
      for (const y of [0, 0.62, 1.24, 1.86]) b(0.05, y, 0, 0.95, y + 0.08, 0.45, '#7a4a2c');
      const books = ['#d9493a', '#3b6fd1', '#e8c06a', '#5f9e6e', '#8a4a8a', '#efe0bd', '#c4561a'];
      for (let s = 0; s < 3; s++) {
        const y0 = s * 0.62 + 0.08;
        for (let x = 0.13; x < 0.84; ) {
          const bw = 0.07 + rnd() * 0.05;
          const bh = 0.3 + rnd() * 0.2;
          const lean = rnd() > 0.85;
          b(x, y0, 0.08, Math.min(x + bw, 0.87), y0 + (lean ? bh * 0.7 : bh), 0.4, books[Math.floor(rnd() * books.length)]);
          x += bw + 0.012;
        }
      }
      return { vox: v, foot: { x0: 0.05, x1: 0.95, z0: 0, z1: 0.46 }, top: 1.95 };
    }
    case 'counter': {
      b(0.02, 0, 0.08, 1.98, 1.0, 0.72, '#5a3420');
      b(0, 1.0, 0.04, 2, 1.08, 0.8, '#d9a441');
      b(0.02, 0.12, 0.72, 1.98, 0.2, 0.76, '#7a4a2c');
      const bottles = ['#4f8a4a', '#c4861a', '#8a2f3a', '#4f8a4a', '#d8c27a'];
      [0.2, 0.45, 0.8, 1.3, 1.62].forEach((x, i) => {
        b(x, 1.08, 0.22, x + 0.09, 1.34, 0.31, bottles[i]);
        b(x + 0.03, 1.34, 0.25, x + 0.06, 1.42, 0.28, bottles[i]);
      });
      b(1.05, 1.08, 0.5, 1.12, 1.18, 0.57, '#bfe4f7');
      // 바 의자 둘
      for (const x of [0.45, 1.45]) {
        b(x, 0, 1.0, x + 0.06, 0.62, 1.06, '#5f666b');
        b(x - 0.14, 0.62, 0.86, x + 0.2, 0.7, 1.2, '#8a2f3a');
      }
      return { vox: v, foot: { x0: 0, x1: 2, z0: 0, z1: 1.2 }, top: 1.42 };
    }
    case 'fridge': {
      b(0.08, 0, 0, 0.92, 1.85, 0.72, '#e8eef0');
      b(0.08, 1.16, 0.72, 0.92, 1.2, 0.74, '#9fb5c0');
      b(0.78, 0.55, 0.72, 0.84, 1.02, 0.8, '#7d848a');
      b(0.78, 1.3, 0.72, 0.84, 1.68, 0.8, '#7d848a');
      return { vox: v, foot: { x0: 0.08, x1: 0.92, z0: 0, z1: 0.8 }, top: 1.85 };
    }
    case 'cupboard': {
      const c = st.wains;
      b(0.05, 0, 0, 0.95, 0.86, 0.58, c);
      b(0.03, 0.86, 0, 0.97, 0.92, 0.62, '#eef4f1');
      b(0.48, 0.06, 0.58, 0.52, 0.8, 0.6, st.floorDk);
      b(0.38, 0.4, 0.6, 0.44, 0.5, 0.63, INK);
      b(0.56, 0.4, 0.6, 0.62, 0.5, 0.63, INK);
      b(0.05, 1.3, 0, 0.95, 2.0, 0.36, c);
      b(0.48, 1.34, 0.36, 0.52, 1.96, 0.38, st.floorDk);
      b(0.15, 0.92, 0.15, 0.45, 1.1, 0.45, '#5f666b');
      b(0.12, 1.1, 0.28, 0.48, 1.13, 0.32, '#7d848a');
      return { vox: v, foot: { x0: 0.03, x1: 0.97, z0: 0, z1: 0.63 }, top: 2.0 };
    }
    case 'shelf': {
      // 쓰러져 벽에 기댄 철제 선반 + 쏟아진 깡통
      const m = new THREE.Matrix4().makeTranslation(0, 0, 1.5).multiply(new THREE.Matrix4().makeRotationX(0.42)).multiply(new THREE.Matrix4().makeTranslation(0, 0, -1.5));
      v.transform(m);
      b(0.08, 0, 0, 0.16, 0.32, 1.5, '#7d848a');
      b(0.84, 0, 0, 0.92, 0.32, 1.5, '#7d848a');
      for (const zz of [0.05, 0.5, 0.95, 1.4]) b(0.08, 0, zz, 0.92, 0.32, zz + 0.06, '#959ca1');
      b(0.2, 0.32, 0.6, 0.5, 0.5, 0.85, '#b07a45');
      v.transform(null);
      b(0.1, 0, 1.55, 0.32, 0.2, 1.74, '#b07a45');
      b(0.55, 0, 1.52, 0.66, 0.14, 1.63, '#d9493a');
      b(0.72, 0, 1.66, 0.83, 0.14, 1.77, '#4f8a4a');
      return { vox: v, foot: { x0: 0.05, x1: 0.95, z0: 0, z1: 1.62 }, top: 0.95 };
    }
    case 'medcab': {
      b(0.08, 0, 0, 0.92, 0.86, 0.5, '#f3f7f9');
      b(0.05, 0.86, 0, 0.95, 0.92, 0.52, '#c9d8e0');
      b(0.48, 0.06, 0.5, 0.52, 0.8, 0.52, '#9fb5c0');
      b(0.15, 1.2, 0, 0.85, 1.86, 0.3, '#f3f7f9');
      b(0.45, 1.36, 0.3, 0.55, 1.7, 0.32, '#d2402e');
      b(0.33, 1.48, 0.3, 0.67, 1.58, 0.32, '#d2402e');
      b(0.2, 0.92, 0.15, 0.3, 1.08, 0.25, '#8fb3c4');
      b(0.65, 0.92, 0.2, 0.73, 1.04, 0.28, '#e8c06a');
      return { vox: v, foot: { x0: 0.05, x1: 0.95, z0: 0, z1: 0.52 }, top: 1.86 };
    }
    case 'cot': {
      for (const x of [0.12, 1.81]) for (const z of [0.08, 0.78]) b(x, 0, z, x + 0.07, 0.38, z + 0.07, '#7d848a');
      b(0.1, 0.36, 0.05, 1.9, 0.44, 0.9, '#9aa3a8');
      b(0.14, 0.44, 0.08, 1.86, 0.58, 0.86, '#e3edf2');
      b(0.18, 0.58, 0.18, 0.5, 0.68, 0.76, '#f3f0e6');
      b(0.7, 0.58, 0.06, 1.88, 0.64, 0.88, '#8fb3c4');
      b(0.7, 0.3, 0.86, 1.88, 0.64, 0.9, '#8fb3c4');
      return { vox: v, foot: { x0: 0.1, x1: 1.9, z0: 0, z1: 0.9 }, top: 0.7 };
    }
    case 'crate': {
      const c = '#b07a45';
      const d = '#8a5a35';
      b(0.08, 0, 0.04, 0.92, 0.84, 0.88, c);
      b(0.08, 0.06, 0.88, 0.92, 0.16, 0.9, d);
      b(0.08, 0.68, 0.88, 0.92, 0.78, 0.9, d);
      b(0.1, 0, 0.88, 0.2, 0.84, 0.9, d);
      b(0.8, 0, 0.88, 0.9, 0.84, 0.9, d);
      b(0.08, 0.84, 0.3, 0.92, 0.86, 0.34, d);
      b(0.08, 0.84, 0.6, 0.92, 0.86, 0.64, d);
      b(0.4, 0.35, 0.9, 0.6, 0.5, 0.91, INK);
      let top = 0.86;
      if (rnd() > 0.45) {
        b(0.2, 0.86, 0.2, 0.7, 1.2, 0.7, '#c99157');
        b(0.2, 1.0, 0.7, 0.7, 1.04, 0.71, d);
        top = 1.2;
      }
      return { vox: v, foot: { x0: 0.08, x1: 0.92, z0: 0, z1: 0.9 }, top };
    }
    case 'ebox': {
      b(0.18, 0.82, 0, 0.82, 1.5, 0.26, '#d2402e');
      b(0.26, 0.9, 0.26, 0.74, 1.42, 0.28, '#f3f0e6');
      b(0.45, 1.0, 0.28, 0.55, 1.32, 0.3, '#d2402e');
      b(0.34, 1.11, 0.28, 0.66, 1.21, 0.3, '#d2402e');
      return { vox: v, foot: { x0: 0.18, x1: 0.82, z0: 0, z1: 0.3 }, top: 1.5 };
    }
    case 'locker': {
      const deck = room.kind === 'lifeboat';
      const c = deck ? '#e0703a' : '#5d7f99';
      const d = deck ? '#a94e22' : '#3f5a70';
      b(0.06, 0, 0, 0.94, 1.9, 0.56, c);
      b(0.49, 0.04, 0.56, 0.51, 1.86, 0.58, d);
      for (let i = 0; i < 3; i++) {
        b(0.16, 1.5 + i * 0.09, 0.56, 0.42, 1.54 + i * 0.09, 0.58, d);
        b(0.58, 1.5 + i * 0.09, 0.56, 0.84, 1.54 + i * 0.09, 0.58, d);
      }
      b(0.4, 0.85, 0.56, 0.44, 1.1, 0.61, '#d8dde0');
      b(0.56, 0.85, 0.56, 0.6, 1.1, 0.61, '#d8dde0');
      return { vox: v, foot: { x0: 0.06, x1: 0.94, z0: 0, z1: 0.6 }, top: 1.9 };
    }
    case 'sofa': {
      const c = '#3f7a88';
      b(0.05, 0, 0.05, 1.95, 0.4, 0.85, '#2f5f6b');
      b(0.05, 0.4, 0, 1.95, 0.98, 0.3, c);
      b(0.05, 0.4, 0.05, 0.25, 0.66, 0.88, c);
      b(1.75, 0.4, 0.05, 1.95, 0.66, 0.88, c);
      b(0.25, 0.4, 0.3, 0.99, 0.54, 0.86, '#5a96a4');
      b(1.01, 0.4, 0.3, 1.75, 0.54, 0.86, '#5a96a4');
      b(0.35, 0.54, 0.3, 0.65, 0.8, 0.42, '#d9a441');
      return { vox: v, foot: { x0: 0.05, x1: 1.95, z0: 0, z1: 0.88 }, top: 0.98 };
    }
    case 'toolbox': {
      b(0.05, 0, 0, 0.95, 0.68, 0.58, '#5f666b');
      b(0.03, 0.68, 0, 0.97, 0.74, 0.6, '#959ca1');
      b(0.18, 0.74, 0.12, 0.82, 0.98, 0.46, '#d2402e');
      b(0.4, 0.98, 0.26, 0.6, 1.06, 0.32, INK);
      b(0.18, 0.84, 0.46, 0.82, 0.87, 0.47, '#a8322a');
      b(0.1, 1.0, 0, 0.9, 1.6, 0.04, '#a08868');
      b(0.25, 1.15, 0.04, 0.3, 1.45, 0.07, '#c9d0d4');
      b(0.55, 1.2, 0.04, 0.75, 1.26, 0.07, '#c9d0d4');
      return { vox: v, foot: { x0: 0.03, x1: 0.97, z0: 0, z1: 0.6 }, top: 1.6 };
    }
    case 'chart': {
      b(0.05, 0, 0, 0.95, 0.84, 0.68, '#7a4a2c');
      b(0.03, 0.84, 0, 0.97, 0.9, 0.72, '#5a3420');
      b(0.1, 0.9, 0.08, 0.9, 0.92, 0.64, '#efe0bd');
      b(0.16, 0.92, 0.14, 0.52, 0.925, 0.42, '#8fd0f0');
      b(0.55, 0.92, 0.3, 0.8, 0.925, 0.33, '#d2402e');
      b(0.68, 0.92, 0.48, 0.8, 0.97, 0.58, '#d8c27a');
      return { vox: v, foot: { x0: 0.03, x1: 0.97, z0: 0, z1: 0.72 }, top: 0.97 };
    }
    case 'boat':
    default: {
      // 구명보트 (뱃전 밖에 매달려 있다)
      b(0.5, 0, 0.4, 3.5, 0.22, 1.05, '#c4561a');
      b(0.15, 0.22, 0.12, 3.85, 0.72, 1.33, '#f2762e');
      b(3.85, 0.3, 0.3, 4.1, 0.72, 1.15, '#f2762e');
      b(-0.1, 0.3, 0.3, 0.15, 0.72, 1.15, '#f2762e');
      b(0.1, 0.72, 0.08, 3.9, 0.8, 1.37, '#f3f0e6');
      b(0.6, 0.8, 0.22, 3.4, 1.28, 1.23, '#f2762e');
      for (let i = 0; i < 4; i++) b(0.85 + i * 0.7, 0.95, 1.23, 1.2 + i * 0.7, 1.12, 1.25, '#8fd0f0');
      b(0.6, 1.28, 0.3, 3.4, 1.34, 1.15, '#e0703a');
      return { vox: v, foot: { x0: 0.1, x1: 3.9, z0: 0, z1: 1.4 }, top: 1.34 };
    }
  }
}

/** 가구를 놓는 z (모형의 z = 0 이 놓이는 곳): 탁자는 방 가운데, 나머지는 뒷벽에 붙인다 */
function furnZ(f: Furniture): number {
  if (f.kind === 'table') return -1.68;
  if (f.kind === 'boat') return -4.4;
  return Z_BACK + 0.02;
}

// ─────────────── 렌더러 ───────────────

interface FurnView {
  f: Furniture;
  obj: THREE.Mesh;
  mat: THREE.MeshLambertMaterial;
  label: Label;
  bubble?: THREE.Sprite;
  /** 월드 발자리 (부딪힘·손 닿기) */
  box: Box;
  top: number;
  deck: number;
}

interface WaterView {
  body: THREE.Mesh;
  surf: THREE.Mesh;
  marks: THREE.Mesh[];
}

interface DeckView {
  d: number;
  group: THREE.Group;
  /** 아래층이 됐을 때 앞을 덮는 바깥 옆판 */
  plating: THREE.Mesh | null;
  lift: number;
  floor: number;
  bounds: Box;
  solids: Box[];
  /** 칸막이(문) 가운데 x */
  doors: number[];
  water: WaterView | null;
}

interface LidView {
  room: Room;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  label: Label;
  fade: number;
}

interface Auto {
  pts: { x: number; z: number }[];
  act: Focus;
  best: number;
  stuck: number;
}

class PrepWorld3D implements PrepRenderer {
  private sim: PrepSim;
  private ui: PrepUi;
  private host: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam: THREE.PerspectiveCamera;
  private mini: THREE.OrthographicCamera;
  private labels: Labels;
  private sun!: THREE.DirectionalLight;
  private skyTex!: THREE.Texture;
  private seaTex!: THREE.CanvasTexture;
  private clouds: THREE.Mesh[] = [];
  private smoke: THREE.Mesh[] = [];
  private decks: DeckView[] = [];
  private roof!: THREE.Group;
  private roofLift = 0;
  private furn = new Map<number, FurnView>();
  private items = new Map<number, THREE.Group>();
  private itemZ = new Map<number, number>();
  private itemCuts = new Map<string, { cut: Cutout; tex: THREE.Texture }>();
  private lids: LidView[] = [];
  private roomLabels = new Map<string, Label>();
  private picks: THREE.Object3D[] = [];
  private raycaster = new THREE.Raycaster();

  // 주인공
  private player!: THREE.Group;
  private body!: THREE.Group;
  private legL!: THREE.Group;
  private legR!: THREE.Group;
  private armL!: THREE.Group;
  private armR!: THREE.Group;
  private head!: THREE.Group;
  private pack!: THREE.Group;
  private playerShadow!: THREE.Mesh;
  private px = 0;
  private pz = 0;
  private vx = 0;
  private vz = 0;
  private heading = 0;
  private walkPhase = 0;
  private stepDist = 0;
  private wasClimbing = false;
  private exitLeft = 0;
  /** 방금 탄 사다리 x: ↑를 계속 누른 채 내리자마자 되돌아 타지 않게, 손을 떼거나 비켜설 때까지 잠근다 */
  private ladderLatch: number | null = null;
  private auto: Auto | null = null;
  private feetY = 0;

  // 표시
  private focusBox!: THREE.LineSegments;
  private arrow!: THREE.Mesh;
  private marker!: THREE.Mesh;
  private guideRing!: THREE.Mesh;
  private tapRing!: THREE.Mesh;
  private youTag!: Label;
  private guideText!: Label;
  private edgeText!: Label;
  private bar!: Label;
  private barFill!: HTMLElement;

  private raf = 0;
  private last = 0;
  private readonly mobile = window.matchMedia('(pointer: coarse), (max-width: 760px)').matches;
  private slowFrames = 0;
  private pausedFrame = false;
  private time0 = 0;
  private alive = true;
  private width = 1;
  private height = 1;
  private ro: ResizeObserver;

  // 입력
  private down = new Set<string>();
  private just = new Set<string>();
  private lastDir: Dir | null = null;
  private lastAlt: Dir | null = null;
  private drag: { x: number; pan: number } | null = null;
  private manualPanUntil = 0;
  private panX = W / 2;

  // 카메라
  private target = new THREE.Vector3(W / 2, -H / 2, 0);
  private dist = 40;
  private pitch = PEEK_PITCH;
  private yaw = PEEK_YAW;
  private angle = 0;
  private camRight = new THREE.Vector3(1, 0, 0);
  private camUp = new THREE.Vector3(0, 1, 0);
  private shakeUntil = 0;
  private shakeAmp = 0;
  private started = false;
  private runT = 0;
  private visW = W;

  // 연출 상태
  private lastAlarm = 99;
  private sunkCount = 0;

  constructor(host: HTMLElement, sim: PrepSim, ui: PrepUi) {
    this.host = host;
    this.sim = sim;
    this.ui = ui;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.mobile ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.autoClear = false;
    host.appendChild(this.renderer.domElement);
    this.labels = new Labels(host);

    this.cam = new THREE.PerspectiveCamera(FOV, 1, 0.3, 900);
    this.cam.layers.enable(L_MAIN);
    this.mini = new THREE.OrthographicCamera(-1, W + 1, 1, -(H + 1), 0.1, 200);
    this.mini.position.set(0, 0, 60);
    this.mini.layers.enable(L_MINI);

    this.px = sim.px + 0.5;
    this.pz = 0.4;
    this.feetY = floorY(sim.deck);

    this.build();
    this.bindInput();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.warmUp();
    // 여기까지 문제없이 만들어졌으면 판의 걷기를 이 화면이 맡는다
    sim.free = true;
    this.raf = requestAnimationFrame(this.frame);
    if (import.meta.env.DEV) Object.assign(window, { __prepView: this });
  }

  // ─────────── 만들기 ───────────

  private build() {
    const scene = this.scene;
    this.skyTex = bandTex(SKY, 128);
    scene.background = this.skyTex;
    scene.fog = new THREE.Fog(srgb('#f2a070'), 180, 520);
    scene.add(new THREE.HemisphereLight(srgb('#ffe2c4'), srgb('#3a4466'), 1.45));
    const sun = new THREE.DirectionalLight(srgb('#fff0d8'), 2.0);
    sun.castShadow = true;
    const shadowSize = this.mobile ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 120 });
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);
    this.sun = sun;

    this.buildSea();
    this.buildDecks();
    this.buildFurniture();
    this.buildPlayer();
    this.buildMarks();
  }

  /** 바닥에 까는 동그란 그림자 */
  private blob(w: number, d: number): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
    m.scale.set(w, 1, d);
    m.renderOrder = 2;
    return m;
  }

  /** 바다: 배 둘레·뒤로 펼쳐진 수면 + 카메라 쪽은 잘라 낸 바닷속 단면 */
  private buildSea() {
    const scene = this.scene;
    const tiles = this.sim.layout.tiles;
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = SEA[0];
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = '#3b78a8';
    ctx.fillRect(3, 6, 9, 1);
    ctx.fillRect(18, 20, 7, 1);
    ctx.fillStyle = '#9fd2ee';
    ctx.fillRect(20, 9, 5, 1);
    ctx.fillRect(5, 25, 4, 1);
    this.seaTex = pixelTex(c);
    this.seaTex.wrapS = this.seaTex.wrapT = THREE.RepeatWrapping;
    const seaMat = new THREE.MeshLambertMaterial({ map: this.seaTex });
    const surface = (x0: number, x1: number, z0: number, z1: number, rep: number) => {
      const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2);
      const uv = g.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * (x1 - x0) + x0) / rep, (uv.getY(i) * (z1 - z0) + z0) / rep);
      const m = new THREE.Mesh(g, seaMat);
      m.position.set((x0 + x1) / 2, -WATERLINE, (z0 + z1) / 2);
      m.receiveShadow = true;
      m.layers.set(L_MAIN);
      scene.add(m);
    };
    const row = Math.floor(WATERLINE);
    let hl = W;
    let hr = -1;
    for (let x = 0; x < W; x++) {
      if (tiles[row * W + x] !== T.Out) {
        hl = Math.min(hl, x);
        hr = Math.max(hr, x);
      }
    }
    surface(-500, 560, -700, -HULL_Z, 4);
    surface(-500, hl, -HULL_Z, HULL_Z, 4);
    surface(hr + 1, 560, -HULL_Z, HULL_Z, 4);

    // 카메라 쪽 단면: 선체 바깥만 바다색 띠
    const deep = -(H + 14);
    const band = bandTex(SEA, 64);
    const front = new Quads();
    const z = HULL_Z + 0.02;
    const vOf = (y: number) => 1 - Math.min(1, Math.max(0, (-WATERLINE - y) / (-WATERLINE - deep)));
    const rect = (x0: number, x1: number, y0: number, y1: number) => {
      if (x1 <= x0) return;
      front.add([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, 1], [0.5, vOf(y0), 0.5, vOf(y1)]);
    };
    for (let y = row; y < H; y++) {
      let l = W;
      let r = -1;
      for (let x = 0; x < W; x++) {
        if (tiles[y * W + x] !== T.Out) {
          l = Math.min(l, x);
          r = Math.max(r, x);
        }
      }
      const top = y === row ? -WATERLINE : -y;
      if (r < 0) rect(-500, 560, -(y + 1), top);
      else {
        rect(-500, l, -(y + 1), top);
        rect(r + 1, 560, -(y + 1), top);
      }
    }
    rect(-500, 560, -200, -H);
    const sea = new THREE.Mesh(front.geometry(), new THREE.MeshBasicMaterial({ map: band, fog: false }));
    sea.layers.set(L_MAIN);
    scene.add(sea);

    const sunDisk = new THREE.Mesh(new THREE.CircleGeometry(26, 40), new THREE.MeshBasicMaterial({ color: srgb('#fff2c4'), fog: false }));
    sunDisk.position.set(W + 70, -WATERLINE + 6, -600);
    sunDisk.layers.set(L_MAIN);
    scene.add(sunDisk);
    const cloudMat = new THREE.MeshBasicMaterial({ color: srgb('#ffe3c8'), transparent: true, opacity: 0.6, fog: false });
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(16 + (i % 3) * 9, 1.6, 1), cloudMat);
      const top = new THREE.Mesh(new THREE.BoxGeometry(7 + (i % 2) * 5, 1.4, 1), cloudMat);
      top.position.set(-2, 1.3, 0);
      m.add(top);
      m.position.set(i * 37 - 60, 8 + (i % 4) * 7, -260 - (i % 3) * 60);
      m.layers.set(L_MAIN);
      top.layers.set(L_MAIN);
      scene.add(m);
      this.clouds.push(m);
    }
  }

  /** 층마다 선체·바닥·벽·칸막이·사다리를 한 묶음으로 */
  private buildDecks() {
    const layout = this.sim.layout;
    const { tiles } = layout;
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? T.Out : tiles[y * W + x]);
    const roomAt = (x: number, y: number): Room | null => {
      if (x < 0 || y < 0 || x >= W || y >= H) return null;
      const k = layout.roomOf[y * W + x];
      return k ? (layout.rooms.find((r) => r.key === k) ?? null) : null;
    };
    const base = drawShipBase(layout, false);
    const TW = W * ART;
    const TH = H * ART;
    const rectUV = (px0: number, py0: number, px1: number, py1: number): UV => [px0 / TW, 1 - py1 / TH, px1 / TW, 1 - py0 / TH];
    const artMat = new THREE.MeshLambertMaterial({ map: pixelTex(base) });
    const colMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const floorCanvas = paintFloors(layout);
    const floorMat = new THREE.MeshLambertMaterial({ map: pixelTex(floorCanvas) });
    const plateMat = new THREE.MeshLambertMaterial({ map: pixelTex(paintPlating()) });
    const FH = floorCanvas.height;
    const floorV = (d: number, z: number) => 1 - (d * FLOOR_STRIP + (z + 3) * ART) / FH;
    const plateUV = (x0: number, y0: number, x1: number, y1: number): UV => [x0 / W, 1 - -y0 / H, x1 / W, 1 - -y1 / H];
    const pickMat = new THREE.MeshBasicMaterial({ visible: false });
    const bands = [
      [0, 5],
      [6, 9],
      [10, 13],
      [14, H - 1],
    ];
    const hatchAt = (d: number, x: number) => layout.ladders.some((l) => l.top === d && l.x === x);

    const roofArt = new Quads();
    for (let d = 0; d < 4; d++) {
      const group = new THREE.Group();
      this.scene.add(group);
      const art = new Quads();
      const vox = new Vox();
      const floor = new Quads();
      const plate = new Quads();
      const plating = new Quads();
      const fy = floorY(d);
      const rooms = layout.rooms.filter((r) => r.deck === d);
      const bx0 = Math.min(...rooms.map((r) => r.x0));
      const bx1 = Math.max(...rooms.map((r) => r.x1)) + 1;
      const solids: Box[] = [];
      const doors: number[] = [];

      // 선체·바닥판: 칸마다 배 폭 전체 상자. 앞면은 2D 단면 그림, 위·아래·옆은 그 칸 가장자리 색
      const [r0, r1] = bands[d];
      for (let y = r0; y <= r1; y++) {
        for (let x = 0; x < W; x++) {
          const t = at(x, y);
          const ox = x * ART;
          const oy = y * ART;
          const into = (q: Quads) => (y === 1 ? roofArt : q);
          if (t === T.Hull) {
            const edge = (nx: number, ny: number, f: Face): { uv: UV } | null => {
              const nt = at(nx, ny);
              // 맞닿은 선체가 다른 층 묶음이면 그 층을 들어 올렸을 때 드러나므로 면을 남긴다
              if (nt === T.Hull && ny >= r0 && ny <= r1 && (y === 1) === (ny === 1)) return null;
              const rm = roomAt(nx, ny);
              if ((f === 'left' || f === 'right') && rm && !rm.open) {
                // 방 안쪽으로 난 끝벽: 옆 방 벽지 그림을 넓게 편다
                return { uv: rectUV(nx * ART + 3, oy, nx * ART + 13, oy + ART) };
              }
              if (f === 'top' && (nt === T.Floor || nt === T.Door)) return null;
              if (f === 'top') return { uv: rectUV(ox, oy + 1, ox + ART, oy + 3) };
              if (f === 'bottom') return { uv: rectUV(ox, oy + 13, ox + ART, oy + 15) };
              return { uv: f === 'left' ? rectUV(ox, oy, ox + 2, oy + ART) : rectUV(ox + ART - 2, oy, ox + ART, oy + ART) };
            };
            into(art).box(x, -(y + 1), -HULL_Z, x + 1, -y, HULL_Z, (f) => {
              switch (f) {
                case 'front':
                  return { uv: rectUV(ox, oy, ox + ART, oy + ART) };
                case 'back':
                  return null;
                case 'top':
                  return edge(x, y - 1, f);
                case 'bottom':
                  return edge(x, y + 1, f);
                case 'left':
                  return edge(x - 1, y, f);
                case 'right':
                  return edge(x + 1, y, f);
              }
            });
          } else if (t === T.Ladder && y === WALK_ROWS[d] + 1) {
            // 사다리가 지나는 바닥판: 뒤쪽에 구멍을 낸다
            const nx = at(x - 1, y) === T.Hull ? x - 1 : x + 1;
            const side = rectUV(nx * ART, oy, nx * ART + ART, oy + 3);
            art.box(x, -(y + 1), HATCH_Z1, x + 1, -y, HULL_Z, (f) =>
              f === 'front' ? { uv: rectUV(nx * ART, oy, nx * ART + ART, oy + ART) } : f === 'top' || f === 'left' || f === 'right' ? null : { uv: side },
            );
            art.box(x, -(y + 1), -HULL_Z, x + 1, -y, Z_BACK, (f) => (f === 'front' || f === 'bottom' ? { uv: side } : null));
          }
        }
      }

      // 방 바닥 (걷는 줄 칸마다): 바닥 무늬 그림
      const wy = WALK_ROWS[d];
      for (let x = bx0; x < bx1; x++) {
        const t = at(x, wy);
        if (t !== T.Floor && t !== T.Door) continue;
        const u0 = x / W;
        const u1 = (x + 1) / W;
        const quad = (z0: number, z1: number) =>
          floor.add([x, fy, z1], [x + 1, fy, z1], [x + 1, fy, z0], [x, fy, z0], [0, 1, 0], [u0, floorV(d, z1), u1, floorV(d, z0)]);
        if (hatchAt(d, x)) {
          quad(-HULL_Z, Z_BACK);
          quad(HATCH_Z1, HULL_Z);
        } else quad(-HULL_Z, HULL_Z);
      }
      const pick = new THREE.Mesh(new THREE.PlaneGeometry(bx1 - bx0, Z_FRONT - Z_BACK).rotateX(-Math.PI / 2), pickMat);
      pick.position.set((bx0 + bx1) / 2, fy, 0);
      pick.userData.deck = d;
      group.add(pick);
      this.picks.push(pick);

      // 방: 뒷벽(2D 벽지 그림), 낮게 자른 앞벽, 바깥 옆판
      for (const r of rooms) {
        const x0 = r.x0;
        const x1 = r.x1 + 1;
        const st = ROOM_STYLE[r.kind];
        if (r.open) continue;
        art.add([x0, fy, Z_BACK], [x1, fy, Z_BACK], [x1, fy + ROOM_H, Z_BACK], [x0, fy + ROOM_H, Z_BACK], [0, 0, 1], rectUV(x0 * ART, r.y0 * ART, x1 * ART, (r.y1 + 1) * ART));
        vox.box(x0, fy, -HULL_Z, x1, fy + ROOM_H, Z_BACK, (f) => (f === 'top' ? CAP : null));
        vox.box(x0, fy, Z_FRONT, x1, fy + FRONT_H, HULL_Z, (f) => (f === 'top' ? CAP : f === 'back' ? st.wains : null));
        plate.add([x0, fy, HULL_Z], [x1, fy, HULL_Z], [x1, fy + FRONT_H, HULL_Z], [x0, fy + FRONT_H, HULL_Z], [0, 0, 1], plateUV(x0, fy, x1, fy + FRONT_H));
        if (d > 0) {
          const pz = HULL_Z + 0.01;
          plating.add([x0, fy + FRONT_H, pz], [x1, fy + FRONT_H, pz], [x1, fy + ROOM_H, pz], [x0, fy + ROOM_H, pz], [0, 0, 1], plateUV(x0, fy + FRONT_H, x1, fy + ROOM_H));
        }
      }

      // 칸막이: 문 구간만 뚫고 천장까지. 잘린 윗면·앞면은 어둡게 (집을 위에서 들여다보는 단면)
      for (let x = bx0; x < bx1; x++) {
        if (at(x, wy) !== T.Door) continue;
        const L = roomAt(x - 1, wy);
        const R = roomAt(x + 1, wy);
        const wall = (rm: Room | null) => (!rm || rm.open ? '#f3f0e6' : ROOM_STYLE[rm.kind].wall);
        const frame = '#7a4a2c';
        const xa = x + 0.35;
        const xb = x + 0.65;
        const paint = (doorSide: Face | null) => (f: Face) =>
          f === 'top' ? CAP : f === 'left' ? wall(L) : f === 'right' ? wall(R) : f === doorSide ? frame : f === 'front' ? CAP : null;
        vox.box(xa, fy, Z_BACK, xb, fy + ROOM_H, DOOR_Z0, paint('front'));
        vox.box(xa, fy, DOOR_Z1, xb, fy + ROOM_H, HULL_Z - 0.01, paint('back'));
        vox.box(xa, fy + 2.15, DOOR_Z0, xb, fy + ROOM_H, DOOR_Z1, (f) => (f === 'bottom' ? frame : f === 'top' ? CAP : f === 'left' ? wall(L) : f === 'right' ? wall(R) : null));
        solids.push({ x0: xa, x1: xb, z0: Z_BACK, z1: DOOR_Z0 }, { x0: xa, x1: xb, z0: DOOR_Z1, z1: Z_FRONT });
        doors.push(x + 0.5);
      }

      // 사다리 (아래층에서 위층 바닥 위까지) + 위층 구멍 난간
      for (const l of layout.ladders) {
        if (l.bottom === d) {
          const foot = fy;
          const head = floorY(l.top);
          const rail = '#9aa3a8';
          for (const rx of [0.14, 0.78]) vox.box(l.x + rx, foot, LADDER_Z - 0.05, l.x + rx + 0.08, head + 0.95, LADDER_Z + 0.05, rail);
          for (let y = foot + 0.25; y < head + 0.1; y += 0.28) vox.box(l.x + 0.2, y, LADDER_Z - 0.03, l.x + 0.8, y + 0.06, LADDER_Z + 0.03, '#c9d0d4');
          solids.push({ x0: l.x + 0.1, x1: l.x + 0.9, z0: Z_BACK, z1: LADDER_Z + 0.06 });
          const p = new THREE.Mesh(new THREE.BoxGeometry(1, head - foot + 1, 0.8), pickMat);
          p.position.set(l.x + 0.5, (foot + head + 1) / 2, LADDER_Z);
          p.userData.ladder = l;
          p.userData.deck = d;
          group.add(p);
          this.picks.push(p);
        }
        if (l.top === d) {
          const white = '#e6e2d6';
          for (const rx of [0, 0.94]) {
            vox.box(l.x + rx, fy, HATCH_Z1 - 0.06, l.x + rx + 0.06, fy + 0.9, HATCH_Z1, white);
            vox.box(l.x + rx, fy + 0.84, Z_BACK, l.x + rx + 0.06, fy + 0.9, HATCH_Z1, white);
            vox.box(l.x + rx, fy + 0.42, Z_BACK, l.x + rx + 0.06, fy + 0.46, HATCH_Z1, white);
          }
          solids.push({ x0: l.x - 0.02, x1: l.x + 1.02, z0: Z_BACK, z1: HATCH_Z1 });
          const p = new THREE.Mesh(new THREE.BoxGeometry(1, 0.6, 1.1), pickMat);
          p.position.set(l.x + 0.5, fy + 0.3, (Z_BACK + HATCH_Z1) / 2);
          p.userData.ladder = l;
          p.userData.deck = d;
          group.add(p);
          this.picks.push(p);
        }
      }

      if (d === 0) this.buildTopDeck(vox, solids);

      for (const [q, mat] of [
        [art, artMat],
        [floor, floorMat],
        [plate, plateMat],
      ] as const) {
        if (q.empty) continue;
        const m = new THREE.Mesh(q.geometry(), mat);
        m.castShadow = q !== floor;
        m.receiveShadow = true;
        group.add(m);
      }
      if (!vox.empty) {
        const m = new THREE.Mesh(vox.geometry(), colMat);
        m.castShadow = true;
        m.receiveShadow = true;
        group.add(m);
      }
      let platingMesh: THREE.Mesh | null = null;
      if (!plating.empty) {
        platingMesh = new THREE.Mesh(plating.geometry(), plateMat);
        platingMesh.receiveShadow = true;
        platingMesh.visible = false;
        group.add(platingMesh);
      }
      this.decks.push({ d, group, plating: platingMesh, lift: 0, floor: fy, bounds: { x0: bx0, x1: bx1, z0: Z_BACK, z1: Z_FRONT }, solids, doors, water: null });
    }

    // 조타실 지붕: 갑판에서 걸을 때는 걷어 낸다
    this.roof = new THREE.Group();
    const roofMesh = new THREE.Mesh(roofArt.geometry(), artMat);
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    this.roof.add(roofMesh);
    const mast = new Vox();
    mast.box(40.9, -1, -0.6, 41.1, 1.6, -0.4, '#c9d0d4');
    mast.box(40.3, 1.0, -0.55, 41.7, 1.08, -0.45, '#c9d0d4');
    mast.box(41.15, 0.4, -0.6, 41.45, 0.65, -0.4, '#f2c230');
    const mm = new THREE.Mesh(mast.geometry(), colMat);
    mm.castShadow = true;
    this.roof.add(mm);
    this.decks[0].group.add(this.roof);

    // 안 가 본 방: 위와 앞을 덮는 어두운 뚜껑 + 방 이름
    const dots = document.createElement('canvas');
    dots.width = dots.height = 16;
    const dctx = dots.getContext('2d')!;
    dctx.fillStyle = '#0b0f16';
    dctx.fillRect(0, 0, 16, 16);
    dctx.fillStyle = '#20252d';
    dctx.fillRect(6, 6, 2, 2);
    const dotTex = pixelTex(dots);
    dotTex.wrapS = dotTex.wrapT = THREE.RepeatWrapping;
    for (const r of layout.rooms) {
      const d = r.deck;
      const fy = floorY(d);
      const x0 = r.x0 - (r.x0 > 0 && at(r.x0 - 1, r.y1) === T.Door ? 0.35 : 0);
      const x1 = r.x1 + 1 + (at(r.x1 + 1, r.y1) === T.Door ? 0.65 : 0);
      if (!r.open) {
        const q = new Quads();
        const top = fy + ROOM_H + 0.02;
        q.add([x0, top, HULL_Z + 0.03], [x1, top, HULL_Z + 0.03], [x1, top, -HULL_Z], [x0, top, -HULL_Z], [0, 1, 0], [x0, -HULL_Z, x1, HULL_Z + 0.03]);
        const fz = HULL_Z + 0.03;
        q.add([x0, fy, fz], [x1, fy, fz], [x1, top, fz], [x0, top, fz], [0, 0, 1], [x0, fy, x1, top]);
        const mat = new THREE.MeshBasicMaterial({ map: dotTex, transparent: true, opacity: 0.96, fog: false });
        const mesh = new THREE.Mesh(q.geometry(), mat);
        mesh.renderOrder = 3;
        mesh.layers.set(L_MAIN);
        mesh.visible = false;
        this.decks[d].group.add(mesh);
        const label = this.labels.make(r.name, 'room');
        this.lids.push({ room: r, mesh, mat, label, fade: 0 });
      }
      const lbl = this.labels.make(r.name, 'room overview', 'tl');
      this.roomLabels.set(r.key, lbl);
    }

    // 차오르는 물 (층마다, 방 안쪽만)
    const waterMat = new THREE.MeshLambertMaterial({ color: srgb('#2f7fc0'), transparent: true, opacity: 0.5, depthWrite: false });
    const surfMat = new THREE.MeshLambertMaterial({ color: srgb('#bfe4f7'), transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
    const markMat = new THREE.MeshLambertMaterial({ color: srgb('#d2402e') });
    for (const fl of this.sim.floods) {
      const dv = this.decks[fl.deck];
      if (!dv) continue;
      const { x0, x1 } = dv.bounds;
      const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5), waterMat);
      body.position.set(x0, dv.floor, Z_BACK);
      body.scale.set(x1 - x0, 0.001, Z_FRONT - Z_BACK);
      body.visible = false;
      body.renderOrder = 4;
      const segs = Math.max(4, Math.round((x1 - x0) * 1.5));
      const surf = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, Z_FRONT - Z_BACK, segs, 4).rotateX(-Math.PI / 2), surfMat);
      surf.position.set((x0 + x1) / 2, dv.floor, 0);
      surf.visible = false;
      surf.renderOrder = 4;
      dv.group.add(body, surf);
      const marks: THREE.Mesh[] = [];
      for (const l of layout.ladders) {
        if (l.bottom !== fl.deck) continue;
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.1, HATCH_Z1 - Z_BACK), markMat);
        m.position.set(l.x + 0.5, floorY(l.top) + 0.05, (Z_BACK + HATCH_Z1) / 2);
        m.visible = false;
        this.decks[l.top].group.add(m);
        marks.push(m);
      }
      dv.water = { body, surf, marks };
    }
  }

  /** 맨 위 갑판: 난간, 굴뚝, 구명보트 받침대 */
  private buildTopDeck(vox: Vox, solids: Box[]) {
    const layout = this.sim.layout;
    const deck = layout.rooms.find((r) => r.open);
    const boat = layout.furniture.find((f) => f.kind === 'boat');
    const fy = floorY(0);
    const white = '#f3f0e6';
    if (deck) {
      const x0 = deck.x0;
      const x1 = deck.x1 + 1;
      const rail = (xa: number, xb: number, z: number) => {
        if (xb <= xa) return;
        vox.box(xa, fy + 0.92, z - 0.05, xb, fy + 0.98, z + 0.05, white);
        vox.box(xa, fy + 0.48, z - 0.03, xb, fy + 0.52, z + 0.03, white);
        for (let x = Math.ceil(xa); x <= xb; x++) vox.box(x - 0.03, fy, z - 0.03, x + 0.03, fy + 0.98, z + 0.03, white);
      };
      rail(x0, x1, HULL_Z - 0.12);
      if (boat) {
        rail(x0, boat.x + 0.3, -HULL_Z + 0.12);
        rail(boat.x + boat.w - 0.3, x1, -HULL_Z + 0.12);
      } else rail(x0, x1, -HULL_Z + 0.12);
      // 고물 쪽 난간
      vox.box(x0 - 0.05, fy + 0.92, -HULL_Z + 0.12, x0 + 0.05, fy + 0.98, HULL_Z - 0.12, white);
      vox.box(x0 - 0.03, fy + 0.48, -HULL_Z + 0.12, x0 + 0.03, fy + 0.52, HULL_Z - 0.12, white);
      for (let z = -2; z <= 2; z += 1) vox.box(x0 - 0.03, fy, z - 0.03, x0 + 0.03, fy + 0.98, z + 0.03, white);
    }
    // 구명보트 받침대 (뱃전 밖으로 내민 기둥 둘)
    if (boat) {
      const steel = '#c9d0d4';
      for (const bx of [boat.x + 0.55, boat.x + boat.w - 0.55]) {
        vox.box(bx - 0.07, fy, -HULL_Z + 0.02, bx + 0.07, fy + 2.25, -HULL_Z + 0.16, steel);
        vox.box(bx - 0.06, fy + 2.12, -3.85, bx + 0.06, fy + 2.25, -HULL_Z + 0.02, steel);
        vox.box(bx - 0.02, fy + 1.86, -3.72, bx + 0.02, fy + 2.12, -3.68, INK);
      }
    }
    // 굴뚝: 갑판 뒤쪽에 선다
    const fx = layout.funnelX + 1.5;
    const fz = -1.2;
    const g = new THREE.Group();
    const part = (y0: number, y1: number, color: string, r0: number, r1: number) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, y1 - y0, 20), new THREE.MeshLambertMaterial({ color: srgb(color) }));
      m.position.y = (y0 + y1) / 2;
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    };
    part(fy, fy + 1.6, '#f3f0e6', 1.0, 0.96);
    part(fy + 1.6, fy + 1.85, '#2f4f6e', 0.96, 0.95);
    part(fy + 1.85, fy + 3.1, '#d9493a', 0.95, 0.92);
    part(fy + 3.1, fy + 3.5, '#2b2220', 0.92, 0.9);
    g.position.set(fx, 0, fz);
    this.funnel = g;
    solids.push({ x0: fx - 0.95, x1: fx + 0.95, z0: fz - 0.95, z1: fz + 0.95 });
    const smokeMat = new THREE.MeshLambertMaterial({ color: srgb('#4a4450'), transparent: true, opacity: 0.4, flatShading: true, depthWrite: false });
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), smokeMat.clone());
      s.layers.set(L_MAIN);
      this.scene.add(s);
      this.smoke.push(s);
    }
  }

  private funnel: THREE.Group | null = null;

  /** 가구 + 구명보트 (층 묶음에 넣는다) */
  private buildFurniture() {
    const layout = this.sim.layout;
    const bubbleTex = pixelTex(drawBubble());
    for (const f of layout.furniture) {
      const room = layout.rooms.find((r) => r.key === f.room)!;
      const d = deckOfY(f.y);
      const dv = this.decks[d];
      const m = furnModel(f, room);
      const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
      const obj = new THREE.Mesh(m.vox.geometry(), mat);
      const boat = f.kind === 'boat';
      const zb = furnZ(f);
      const yb = dv.floor + (boat ? 0.55 : 0);
      obj.position.set(f.x, yb, zb);
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.userData.fid = f.fid;
      dv.group.add(obj);
      this.picks.push(obj);
      const box: Box = boat
        ? { x0: f.x + 0.1, x1: f.x + 3.9, z0: -3.0, z1: -2.72 }
        : { x0: f.x + m.foot.x0, x1: f.x + m.foot.x1, z0: zb + m.foot.z0, z1: zb + m.foot.z1 };
      if (!boat) dv.solids.push(box);
      const label = this.labels.make(boat ? '🛟 구명보트' : CONTAINERS[f.kind].label, boat ? 'boat' : 'small');
      const view: FurnView = { f, obj, mat, label, box, top: (boat ? 0.55 : 0) + m.top, deck: d };
      if (!boat) {
        const b = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubbleTex }));
        b.scale.set(9 / 16, 11 / 16, 1);
        b.layers.set(L_MAIN);
        b.visible = false;
        dv.group.add(b);
        view.bubble = b;
      }
      this.furn.set(f.fid, view);
    }
    if (this.funnel) this.decks[0].group.add(this.funnel);
  }

  /** 주인공: 2D 도트와 같은 색의 블록 인형 (머리·몸·팔다리를 따로 움직인다) */
  private buildPlayer() {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const P = { hair: '#6b3f22', hairL: '#8f5a35', skin: '#f5c9a0', vest: '#f2762e', white: '#f3f0e6', shirt: '#3b6fd1', pants: '#34405e', bag: '#7a4e2b', bagD: '#5a3420' };
    const part = (v: Vox) => {
      const m = new THREE.Mesh(v.geometry(), mat);
      m.castShadow = true;
      return m;
    };
    this.player = new THREE.Group();
    this.body = new THREE.Group();
    this.player.add(this.body);
    const leg = (sx: number) => {
      const g = new THREE.Group();
      g.position.set(sx, 0.62, 0);
      const v = new Vox();
      v.box(-0.085, -0.56, -0.09, 0.085, 0.02, 0.09, P.pants);
      v.box(-0.09, -0.62, -0.1, 0.09, -0.5, 0.15, INK);
      g.add(part(v));
      this.body.add(g);
      return g;
    };
    this.legL = leg(-0.1);
    this.legR = leg(0.1);
    const t = new Vox();
    t.box(-0.2, 0.56, -0.11, 0.2, 1.1, 0.11, P.shirt);
    const wrap = (c: string) => (f: Face) => (f === 'top' || f === 'bottom' ? null : c);
    t.box(-0.215, 0.6, -0.125, 0.215, 1.03, 0.125, wrap(P.vest));
    t.box(-0.217, 0.73, -0.127, 0.217, 0.78, 0.127, wrap(P.white));
    t.box(-0.06, 0.94, 0.125, 0.06, 1.03, 0.13, P.shirt);
    this.body.add(part(t));
    const arm = (sx: number) => {
      const g = new THREE.Group();
      g.position.set(sx, 1.02, 0);
      const v = new Vox();
      v.box(-0.065, -0.4, -0.07, 0.065, 0.06, 0.07, P.shirt);
      v.box(-0.068, -0.2, -0.073, 0.068, 0.06, 0.073, wrap(P.vest));
      v.box(-0.06, -0.5, -0.065, 0.06, -0.4, 0.065, P.skin);
      g.add(part(v));
      this.body.add(g);
      return g;
    };
    this.armL = arm(-0.27);
    this.armR = arm(0.27);
    this.head = new THREE.Group();
    this.head.position.set(0, 1.1, 0);
    const h = new Vox();
    h.box(-0.19, 0, -0.18, 0.19, 0.38, 0.18, P.skin);
    h.box(-0.205, 0.27, -0.2, 0.205, 0.45, 0.2, P.hair);
    h.box(-0.205, 0.06, -0.2, 0.205, 0.3, -0.1, P.hair);
    h.box(-0.205, 0.17, -0.12, -0.17, 0.3, 0.05, P.hair);
    h.box(0.17, 0.17, -0.12, 0.205, 0.3, 0.05, P.hair);
    h.box(-0.205, 0.34, 0.1, 0.1, 0.42, 0.21, P.hairL);
    h.box(-0.11, 0.17, 0.18, -0.05, 0.25, 0.19, INK);
    h.box(0.05, 0.17, 0.18, 0.11, 0.25, 0.19, INK);
    this.head.add(part(h));
    this.body.add(this.head);
    const bp = new Vox();
    bp.box(-0.17, -0.2, -0.17, 0.17, 0.2, 0, P.bag);
    bp.box(-0.175, 0.08, -0.18, 0.175, 0.21, 0.01, P.bagD);
    bp.box(-0.12, -0.16, -0.2, 0.12, 0.0, -0.17, P.bagD);
    this.pack = new THREE.Group();
    this.pack.position.set(0, 0.84, -0.11);
    this.pack.add(part(bp));
    this.body.add(this.pack);
    this.scene.add(this.player);
    this.playerShadow = this.blob(0.62, 0.5);
    this.scene.add(this.playerShadow);
  }

  /** 길잡이·손 닿는 것 표시·이름표 */
  private buildMarks() {
    const scene = this.scene;
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5));
    this.focusBox = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, fog: false, depthTest: false }));
    this.focusBox.renderOrder = 9;
    this.focusBox.layers.set(L_MAIN);
    this.focusBox.visible = false;
    scene.add(this.focusBox);

    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.5, 4).rotateY(Math.PI / 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffd84d, fog: false }));
    const edge = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.66, 4).rotateY(Math.PI / 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0x231d17, fog: false, side: THREE.BackSide }));
    this.arrow.add(edge);
    this.arrow.layers.set(L_MAIN);
    edge.layers.set(L_MAIN);
    this.arrow.visible = false;
    scene.add(this.arrow);

    this.tapRing = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.28, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, fog: false, depthWrite: false }));
    this.tapRing.layers.set(L_MAIN);
    this.tapRing.visible = false;
    scene.add(this.tapRing);

    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.25, 24), new THREE.MeshBasicMaterial({ color: 0xffd84d, transparent: true, fog: false }));
    this.marker.layers.set(L_MINI);
    this.guideRing = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.5, 24), new THREE.MeshBasicMaterial({ color: 0xffd84d, transparent: true, fog: false }));
    this.guideRing.layers.set(L_MINI);
    scene.add(this.marker, this.guideRing);

    this.youTag = this.labels.make('나', 'you');
    this.guideText = this.labels.make('', 'guide');
    this.edgeText = this.labels.make('', 'edge');
    this.bar = this.labels.make('', 'bar');
    this.barFill = document.createElement('i');
    this.bar.el.appendChild(this.barFill);
  }

  private glowGeo = new THREE.RingGeometry(0.3, 0.38, 24).rotateX(-Math.PI / 2);
  private glowMat = new THREE.MeshBasicMaterial({ color: 0xfff2a8, transparent: true, opacity: 0.7, depthWrite: false, fog: false });

  private itemMesh(id: string): THREE.Group {
    const key = ITEM_ART_IDS.includes(id) ? id : 'unknown';
    let c = this.itemCuts.get(key);
    if (!c) {
      const canvas = itemSprite(key);
      const px = 0.8 / ITEM_ICON_SIZE;
      c = { cut: cutout(canvas, 0.16, px), tex: pixelTex(canvas) };
      this.itemCuts.set(key, c);
    }
    const { obj } = cutoutMesh(c.cut, c.tex);
    obj.children.forEach((ch) => (ch.position.x = -c.cut.w / 2));
    const g = new THREE.Group();
    g.add(obj);
    const shadow = this.blob(0.5, 0.3);
    shadow.name = 'shadow';
    g.add(shadow);
    // 바닥에서 반짝이는 고리: 위에서 내려다보면 물건이 납작해 보여 눈에 띄게 한다
    const glow = new THREE.Mesh(this.glowGeo, this.glowMat);
    glow.name = 'glow';
    glow.position.y = 0.02;
    glow.layers.set(L_MAIN);
    g.add(glow);
    return g;
  }

  // ─────────── 입력 ───────────

  private onKeyDown = (e: KeyboardEvent) => {
    const k = KEYS[e.code];
    if (!k) return;
    if (CAPTURE.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (!this.down.has(k)) this.just.add(k);
    this.down.add(k);
  };
  private onKeyUp = (e: KeyboardEvent) => {
    const k = KEYS[e.code];
    if (k) this.down.delete(k);
  };
  private onBlur = () => {
    this.down.clear();
    this.just.clear();
    this.drag = null;
    this.vx = this.vz = this.last = 0;
  };

  private onPointerDown = (e: PointerEvent) => {
    if (e.button > 0) return;
    if (this.ui.menuOpen() && !this.ui.dismissMenu()) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const mm = this.miniRect();
    if (!this.peek && x >= mm.x && y >= mm.y && x <= mm.x + mm.w && y <= mm.y + mm.h) return;
    if (this.peek) {
      this.drag = { x, pan: this.target.x };
      this.renderer.domElement.setPointerCapture?.(e.pointerId);
      return;
    }
    // 이름표는 캔버스 위에 그려져 있어 광선 판정만으로는 뒤쪽 가구가 눌린다.
    if (this.sim.phase !== 'run' || this.sim.paused || this.sim.onLadder() || this.sim.path.length) return;
    const hit = (l: Label, pad = 0) => {
      if (!l.on) return false;
      const box = l.el.getBoundingClientRect();
      return e.clientX >= box.left - pad && e.clientX <= box.right + pad
        && e.clientY >= box.top - pad && e.clientY <= box.bottom + pad;
    };
    const gd = this.sim.guideTarget();
    if (gd && (hit(this.edgeText, 9) || hit(this.guideText, 9) || this.arrowHit(x, y))) {
      if (gd.kind === 'ladder') {
        this.routeTo(gd.x + 0.5, gd.dir === 'up' ? LOW_ACCESS_Z : UP_ACCESS_Z, { type: 'ladder', x: gd.x });
      } else {
        const boat = [...this.furn.values()].find(v => v.f.kind === 'boat');
        if (boat) this.visitFurniture(boat);
      }
      return;
    }
    for (const view of this.furn.values()) {
      if (view.deck === this.sim.deck && hit(view.label, 3)) {
        this.visitFurniture(view);
        return;
      }
    }
    this.tap(x, y);
  };
  private onPointerMove = (e: PointerEvent) => {
    if (!this.drag) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const upp = (2 * this.dist * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / this.height;
    this.panX = this.drag.pan - (e.clientX - rect.left - this.drag.x) * upp;
    this.manualPanUntil = this.time0 + 5000;
  };
  private onPointerUp = () => (this.drag = null);

  private bindInput() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('island-pause', this.onBlur);
    document.addEventListener('visibilitychange', this.onBlur);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerUp);
  }

  /** 탭한 곳으로 걸어간다: 가구·물건·사다리면 그 앞까지 가서 바로 쓴다 */
  private arrowHit(x: number, y: number) {
    if (!this.arrow.visible) return false;
    const v = this.arrow.position.clone().project(this.cam);
    return Math.abs(x - (1 + v.x) * this.width / 2) <= 22 && Math.abs(y - (1 - v.y) * this.height / 2) <= 22;
  }

  private visitFurniture(v: FurnView) {
    const tx = clamp(this.px, v.box.x0 + 0.35, v.box.x1 - 0.35);
    const tz = v.f.kind === 'boat' ? Z_BACK + RADIUS + 0.01 : v.box.z1 + RADIUS + 0.12;
    this.routeTo(tx, tz, { type: 'furniture', fid: v.f.fid });
  }

  private tap(x: number, y: number) {
    const sim = this.sim;
    if (sim.phase !== 'run') return;
    const ndc = new THREE.Vector2((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.cam);
    this.raycaster.layers.set(0);
    const hits = this.raycaster.intersectObjects([...this.picks, ...this.items.values()], true);
    const deckOf = (o: THREE.Object3D) => {
      for (let p: THREE.Object3D | null = o; p; p = p.parent) {
        const dv = this.decks.find((d) => d.group === p);
        if (dv) return dv;
      }
      return null;
    };
    for (const hit of hits) {
      const dv = deckOf(hit.object);
      if (!dv || dv.lift > 0.01 || dv.d !== sim.deck) continue;
      for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
        if (o.userData.fid !== undefined) {
          const v = this.furn.get(o.userData.fid);
          if (!v) return;
          this.visitFurniture(v);
          return;
        }
        if (o.userData.uid !== undefined) {
          const uid = o.userData.uid as number;
          const it = sim.layout.floorItems.find((i) => i.uid === uid);
          if (it) this.routeTo(it.x + 0.5, this.itemZ.get(uid) ?? 0, { type: 'item', uid });
          return;
        }
        if (o.userData.ladder) {
          const l = o.userData.ladder as Ladder;
          const up = l.bottom === dv.d;
          this.routeTo(l.x + 0.5, up ? LOW_ACCESS_Z : UP_ACCESS_Z, { type: 'ladder', x: l.x });
          return;
        }
      }
      const b = dv.bounds;
      this.routeTo(clamp(hit.point.x, b.x0 + RADIUS, b.x1 - RADIUS), clamp(hit.point.z, b.z0 + RADIUS, b.z1 - RADIUS), null);
      return;
    }
  }

  private routeTo(tx: number, tz: number, act: Focus) {
    const pts: { x: number; z: number }[] = [];
    if (Math.abs(tx - this.px) > 1.2) {
      if (Math.abs(this.pz - AISLE_Z) > 0.35) pts.push({ x: this.px, z: AISLE_Z });
      pts.push({ x: tx, z: AISLE_Z });
    }
    pts.push({ x: tx, z: tz });
    this.auto = { pts, act, best: Infinity, stuck: 0 };
    this.sim.dismissMenus();
  }

  private readKeys() {
    const d = this.down;
    const J = (k: string) => this.just.has(k);
    const up = J('UP') || J('W');
    const dn = J('DOWN') || J('S');
    const a = J('SPACE') || J('E') || J('ENTER') || J('Z');
    const b = J('ESC') || J('X') || J('BACKSPACE');
    const p = J('P');
    this.just.clear();

    if (this.ui.menuOpen()) {
      const sideways = d.has('LEFT') || d.has('RIGHT') || d.has('A') || d.has('D');
      if (!(sideways && this.ui.dismissMenu())) {
        if (this.lastDir !== null) {
          this.sim.setDir(null);
          this.lastDir = this.lastAlt = null;
        }
        if (up) this.ui.menuKey('up');
        if (dn) this.ui.menuKey('down');
        if (a) this.ui.menuKey('a');
        if (b) this.ui.menuKey('b');
        if (p && this.sim.paused) this.sim.togglePause();
        return;
      }
      this.lastDir = this.lastAlt = null;
    }

    // 8방향: 위·아래가 있으면 그것이 dir, 좌우는 alt (조이스틱과 같은 꼴)
    const vz = (d.has('DOWN') || d.has('S') ? 1 : 0) - (d.has('UP') || d.has('W') ? 1 : 0);
    const vx = (d.has('RIGHT') || d.has('D') ? 1 : 0) - (d.has('LEFT') || d.has('A') ? 1 : 0);
    let dir: Dir | null = null;
    let alt: Dir | null = null;
    if (vz) {
      dir = vz < 0 ? 'up' : 'down';
      if (vx) alt = vx < 0 ? 'left' : 'right';
    } else if (vx) dir = vx < 0 ? 'left' : 'right';
    if (dir !== this.lastDir || alt !== this.lastAlt) {
      this.sim.setDir(dir, alt);
      this.lastDir = dir;
      this.lastAlt = alt;
    }
    if (a) {
      if (this.sim.phase === 'peek') this.sim.startRun();
      else this.sim.interact();
    }
    if (p) this.sim.togglePause();
  }

  // ─────────── 매 프레임 ───────────

  private get peek() {
    return this.sim.phase === 'peek';
  }

  private frame = (now: number) => {
    if (!this.alive) return;
    this.raf = requestAnimationFrame(this.frame);
    if (document.hidden) return;
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.25) : 0;
    this.last = now;
    this.time0 = now;
    this.readKeys();
    if (this.sim.paused || this.sim.result) {
      if (!this.pausedFrame) this.draw(0);
      this.pausedFrame = true;
      return;
    }
    this.pausedFrame = false;
    // 일시적인 프레임 지연은 무시하고 지속적으로 느릴 때만 해상도를 낮춘다.
    if (this.mobile && this.renderer.getPixelRatio() > 1) {
      this.slowFrames = dt > 0.04 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1);
      if (this.slowFrames >= 24) this.renderer.setPixelRatio(1);
    }
    this.sim.update(dt);
    this.move(dt);
    this.draw(dt);
  };

  /** 들고 있는 방향 (키보드·조이스틱 모두 sim.heldDir/heldAlt): 위 = 화면 안쪽(-z) */
  private held(): { x: number; z: number } | null {
    const d = this.sim.heldDir;
    if (!d) return null;
    let [x, z] = DIRV[d];
    const a = this.sim.heldAlt;
    if (a) {
      x += DIRV[a][0];
      z += DIRV[a][1];
    }
    const n = Math.hypot(x, z) || 1;
    return { x: x / n, z: z / n };
  }

  private deckView(): DeckView {
    return this.decks[this.sim.deck];
  }

  /** 걷기: 손이 닿는 것(focus)과 발밑 칸을 PrepSim에 알려 준다 */
  private move(dt: number) {
    const sim = this.sim;
    if (sim.phase !== 'run') {
      this.vx = this.vz = 0;
      this.feetY = floorY(sim.deck);
      return;
    }
    const climbing = sim.path.length > 0 || sim.stepT < 1 || sim.onLadder();
    if (climbing) {
      // 사다리 칸에 붙어 오르내린다 (높이는 PrepSim이 칸 단위로 옮긴 것을 부드럽게)
      const k = 1 - Math.exp(-dt * 18);
      this.px += (sim.px + 0.5 - this.px) * k;
      this.pz += (CLIMB_Z - this.pz) * k;
      this.feetY = -(sim.renderPos().y + 1);
      this.vx = this.vz = 0;
      this.heading = this.turn(this.heading, Math.PI, dt * 14);
      sim.focus = null;
      this.auto = this.auto?.act?.type === 'ladder' ? null : this.auto;
      this.wasClimbing = true;
      this.ladderLatch = sim.px;
      return;
    }
    this.feetY = floorY(sim.deck);
    if (this.wasClimbing) {
      this.wasClimbing = false;
      this.exitLeft = 0.35;
    }
    const dv = this.deckView();
    if (this.exitLeft > 0) {
      // 다 오르내렸으면 사다리(구멍)에서 한 걸음 비켜선다
      this.exitLeft -= dt;
      const sp = sim.freeSpeed() * 0.8 * dt;
      this.pz = Math.min(EXIT_Z, this.pz + sp);
      if (this.pz >= EXIT_Z - 1e-3) this.exitLeft = 0;
      this.heading = this.turn(this.heading, 0, dt * 12);
      this.syncTile();
      return;
    }

    let want: { x: number; z: number } | null = null;
    const canWalk = sim.freeCanWalk();
    if (sim.heldDir) this.auto = null;
    if (canWalk) {
      want = this.held();
      if (!want || want.z > PUSH_IN || (this.ladderLatch !== null && Math.abs(this.px - this.ladderLatch - 0.5) > 0.9)) this.ladderLatch = null;
      if (want && this.arrowClimb(dv, want)) {
        this.vx = this.vz = 0;
        return;
      }
      if (want) want = this.doorAssist(dv, this.ladderPull(dv, want));
      else if (this.auto) want = this.followAuto(dt);
    } else if (sim.searching || sim.openFid !== null || sim.pendingSwap || sim.confirmBoard) {
      this.auto = null;
    }
    const speed = sim.freeSpeed();
    const tvx = want ? want.x * speed : 0;
    const tvz = want ? want.z * speed : 0;
    const acc = 1 - Math.exp(-dt * (want ? 16 : 22));
    this.vx += (tvx - this.vx) * acc;
    this.vz += (tvz - this.vz) * acc;
    if (!canWalk) this.vx = this.vz = 0;
    const ox = this.px;
    const oz = this.pz;
    this.px += this.vx * dt;
    this.pz += this.vz * dt;
    this.collide(dv);
    const moved = Math.hypot(this.px - ox, this.pz - oz);
    if (moved > 1e-4 && Math.hypot(this.vx, this.vz) > 0.3) this.heading = this.turn(this.heading, Math.atan2(this.vx, this.vz), dt * 14);
    else if (sim.searching) {
      const v = this.furn.get(sim.searching.fid);
      if (v) this.heading = this.turn(this.heading, Math.atan2((v.box.x0 + v.box.x1) / 2 - this.px, (v.box.z0 + v.box.z1) / 2 - this.pz), dt * 10);
    }
    this.walkPhase += moved * 5.4;
    this.stepDist += moved;
    if (this.stepDist > 0.95) {
      this.stepDist = 0;
      sim.footstep();
    }
    this.syncTile();
    if (canWalk) this.pickFocus(dv);
  }

  /**
   * 화살표만으로 사다리 타기: 사다리 앞에서 ↑(화면 안쪽)로 밀면 오르고, 바닥 구멍 쪽으로 밀어 들어가면 내려간다.
   * 사다리와 구멍은 둘 다 방 뒷벽에 붙어 있어서 '그쪽으로 걸어 들어간다'가 곧 ↑다.
   */
  private arrowClimb(dv: DeckView, want: { x: number; z: number }): boolean {
    if (want.z > PUSH_IN) return false;
    const sim = this.sim;
    for (const l of sim.layout.ladders) {
      const up = l.bottom === dv.d;
      if (!up && l.top !== dv.d) continue;
      if (Math.abs(l.x + 0.5 - this.px) > GRAB_X) continue;
      // 오르는 사다리는 발판 앞, 내려가는 구멍은 난간 입구에 닿으면
      if (this.pz > (up ? LOW_ACCESS_Z + 0.1 : HATCH_Z1 + RADIUS + 0.09)) continue;
      if (this.ladderLatch === l.x || !sim.ladderDirAt(l.x)) return false;
      // 한 번만 시도한다: 잠긴 층이라 못 내려가도 같은 말을 되풀이하지 않게
      this.ladderLatch = l.x;
      this.auto = null;
      sim.focus = { type: 'ladder', x: l.x };
      sim.interact();
      return sim.path.length > 0;
    }
    return false;
  }

  /** ↑만 누르고 있을 때 사다리 칸에 조금 비껴 서 있으면 사다리 쪽으로 끌어 준다 (옆 벽에 부딪혀 서지 않게) */
  private ladderPull(dv: DeckView, want: { x: number; z: number }): { x: number; z: number } {
    if (want.z > PUSH_IN || Math.abs(want.x) > 0.25) return want;
    for (const l of this.sim.layout.ladders) {
      if (l.bottom !== dv.d && l.top !== dv.d) continue;
      const dx = l.x + 0.5 - this.px;
      if (Math.abs(dx) > PULL_X || Math.abs(dx) < 0.05) continue;
      const x = clamp(dx * 2.2, -0.8, 0.8);
      const n = Math.hypot(x, want.z);
      return { x: x / n, z: want.z / n };
    }
    return want;
  }

  /**
   * 옆으로만 밀고 있는데 앞이 칸막이 벽이면 문 쪽으로 휘어 들어간다.
   * 키보드·조이스틱은 8방향이라 문 높이에 딱 맞추기 어렵다: 벽에 막혀 서 버리지 않게 한다.
   */
  private doorAssist(dv: DeckView, want: { x: number; z: number }): { x: number; z: number } {
    if (Math.abs(want.z) > 0.2) return want;
    const dir = Math.sign(want.x);
    const lo = DOOR_Z0 + RADIUS + 0.04;
    const hi = DOOR_Z1 - RADIUS - 0.04;
    if (this.pz >= lo && this.pz <= hi) return want;
    for (const x of dv.doors) {
      const ahead = (x - this.px) * dir;
      if (ahead <= 0 || ahead > 1.05) continue;
      return this.slide(dir, this.pz < lo ? 1 : -1);
    }
    // 가구·굴뚝·사다리 구멍에 옆으로 막히면 가까운 쪽 모서리로 돌아 나간다 (대개 앞쪽 통로)
    const R = RADIUS;
    const probe = this.px + dir * 0.1;
    for (const b of dv.solids) {
      if (dir > 0 ? b.x0 < this.px - 0.02 : b.x1 > this.px + 0.02) continue;
      const cx = clamp(probe, b.x0, b.x1);
      const cz = clamp(this.pz, b.z0, b.z1);
      if ((probe - cx) ** 2 + (this.pz - cz) ** 2 >= R * R) continue;
      const front = b.z1 + R + 0.03;
      const back = b.z0 - R - 0.03;
      const canFront = front <= Z_FRONT - R;
      const canBack = back >= Z_BACK + R;
      const goal = canFront && (!canBack || front - this.pz <= this.pz - back) ? front : canBack ? back : null;
      if (goal === null || Math.abs(goal - this.pz) > 1.8) return want;
      return this.slide(dir, Math.sign(goal - this.pz));
    }
    return want;
  }

  private slide(dir: number, toward: number): { x: number; z: number } {
    const n = Math.hypot(0.35, 1);
    return { x: (dir * 0.35) / n, z: toward / n };
  }

  /** 발밑 칸이 바뀌었으면 PrepSim에 알린다 (방·침수·길잡이가 칸으로 돈다) */
  private syncTile() {
    const x = Math.floor(this.px);
    if (x !== this.sim.px) this.sim.freeStep(x);
  }

  private turn(a: number, b: number, k: number): number {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * Math.min(1, k);
  }

  /** 탭한 곳까지 통로(문 높이)를 따라 걷는다. 막혀서 1초 넘게 못 가면 그만둔다 */
  private followAuto(dt: number): { x: number; z: number } | null {
    const a = this.auto!;
    const p = a.pts[0];
    const dx = p.x - this.px;
    const dz = p.z - this.pz;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.1) {
      a.pts.shift();
      a.best = Infinity;
      a.stuck = 0;
      if (!a.pts.length) {
        this.auto = null;
        if (a.act) {
          this.sim.focus = a.act;
          this.sim.interact();
        }
        return null;
      }
      return this.followAuto(dt);
    }
    if (dist < a.best - 0.02) {
      a.best = dist;
      a.stuck = 0;
    } else if ((a.stuck += dt) > 1.0) {
      this.auto = null;
      return null;
    }
    // 마지막 몇 걸음은 천천히 (지나치지 않게)
    const k = a.pts.length === 1 ? Math.min(1, dist / 0.35 + 0.25) : 1;
    return { x: (dx / dist) * k, z: (dz / dist) * k };
  }

  /** 벽·칸막이·가구·사다리에 부딪히면 밀려난다 (원 대 상자) */
  private collide(dv: DeckView) {
    const R = RADIUS;
    for (let pass = 0; pass < 2; pass++) {
      for (const b of dv.solids) {
        const cx = clamp(this.px, b.x0, b.x1);
        const cz = clamp(this.pz, b.z0, b.z1);
        const dx = this.px - cx;
        const dz = this.pz - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= R * R) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          this.px += (dx / d) * (R - d);
          this.pz += (dz / d) * (R - d);
        } else {
          const l = this.px - b.x0;
          const r = b.x1 - this.px;
          const f = b.z1 - this.pz;
          const k = this.pz - b.z0;
          const m = Math.min(l, r, f, k);
          if (m === f) this.pz = b.z1 + R;
          else if (m === l) this.px = b.x0 - R;
          else if (m === r) this.px = b.x1 + R;
          else this.pz = b.z0 - R;
        }
      }
      const bd = dv.bounds;
      this.px = clamp(this.px, bd.x0 + R, bd.x1 - R);
      this.pz = clamp(this.pz, bd.z0 + R, bd.z1 - R);
    }
  }

  /** 손 닿는 것 하나: 바닥 물건 > 마주 본 가구 > 사다리 */
  private pickFocus(dv: DeckView) {
    const sim = this.sim;
    if (!sim.freeCanWalk()) return;
    const room = sim.layout.roomOf[WALK_ROWS[dv.d] * W + sim.px];
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    let best: Focus = null;
    let score = Infinity;
    for (const it of sim.layout.floorItems) {
      if (deckOfY(it.y) !== dv.d) continue;
      const iz = this.itemZ.get(it.uid);
      if (iz === undefined) continue;
      const d = Math.hypot(it.x + 0.5 - this.px, iz - this.pz);
      if (d > ITEM_REACH) continue;
      const s = d - 0.5;
      if (s < score) {
        score = s;
        best = { type: 'item', uid: it.uid };
      }
    }
    for (const v of this.furn.values()) {
      if (v.deck !== dv.d) continue;
      if (room && v.f.room !== room && v.f.kind !== 'boat') continue;
      const b = v.box;
      const cx = clamp(this.px, b.x0, b.x1);
      const cz = clamp(this.pz, b.z0, b.z1);
      const dx = cx - this.px;
      const dz = cz - this.pz;
      const gap = Math.hypot(dx, dz) - RADIUS;
      if (gap > (room ? REACH : 0.3)) continue;
      const n = Math.hypot(dx, dz) || 1;
      const s = gap - 0.3 * ((dx / n) * fx + (dz / n) * fz);
      if (s < score) {
        score = s;
        best = { type: 'furniture', fid: v.f.fid };
      }
    }
    for (const l of sim.layout.ladders) {
      const z = l.bottom === dv.d ? LOW_ACCESS_Z : l.top === dv.d ? UP_ACCESS_Z : null;
      if (z === null) continue;
      const d = Math.hypot(l.x + 0.5 - this.px, z - this.pz);
      if (d > LADDER_REACH) continue;
      const s = d - 0.1;
      if (s < score) {
        score = s;
        best = { type: 'ladder', x: l.x };
      }
    }
    if (focusKey(sim.focus) !== focusKey(best)) sim.focus = best;
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.pausedFrame = false;
    this.renderer.setSize(w, h);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  private miniRect() {
    const mw = Math.round(Math.max(120, Math.min(260, this.width * 0.24)));
    const mh = Math.min(Math.round((mw * (H + 2)) / (W + 2)), this.height - 20);
    return { x: this.width - mw - 10, y: 10, w: mw, h: mh };
  }

  private draw(dt: number) {
    const sim = this.sim;
    const t = this.time0 / 1000;
    const peek = this.peek;
    if (!peek) this.runT += dt;

    this.seaTex.offset.set((t * 0.02) % 1, (t * 0.035) % 1);
    this.clouds.forEach((c, i) => {
      c.position.x += dt * (1.2 + i * 0.25);
      if (c.position.x > W + 260) c.position.x = -260;
    });

    // 지금 보는 층: 발 높이로 정한다 (사다리를 거의 다 올라오면 위층으로 넘어간다)
    let vd = 3;
    for (let d = 0; d < 4; d++) {
      if (this.feetY >= floorY(d) - 1.2) {
        vd = d;
        break;
      }
    }
    // 위층은 들어 올려 치우고, 아래층은 바깥 옆판으로 앞을 덮는다
    const step = dt / (this.runT < 1 ? 0.6 : 0.32);
    for (const dv of this.decks) {
      const want = !peek && dv.d < vd ? 1 : 0;
      dv.lift = want > dv.lift ? Math.min(want, dv.lift + step) : Math.max(want, dv.lift - step);
      const e = dv.lift * dv.lift;
      dv.group.position.y = e * 9;
      dv.group.visible = dv.lift < 0.999;
      if (dv.plating) dv.plating.visible = !peek && dv.d > vd;
    }
    const roofWant = peek ? 0 : 1;
    this.roofLift = roofWant > this.roofLift ? Math.min(1, this.roofLift + step) : Math.max(0, this.roofLift - step);
    this.roof.position.y = this.roofLift * this.roofLift * 7;
    this.roof.visible = this.roofLift < 0.999;
    const lift0 = this.decks[0].group.position.y;
    const fx = sim.layout.funnelX + 1.5;
    this.smoke.forEach((s, i) => {
      const k = (t * 0.35 + i / this.smoke.length) % 1;
      s.position.set(fx - k * 3, floorY(0) + 3.6 + k * 3.2 + lift0, -1.2 + k * 0.6);
      s.scale.setScalar(0.5 + k * 1.6);
      s.rotation.set(k * 2 + i, k * 3, 0);
      s.visible = this.decks[0].group.visible;
      (s.material as THREE.MeshLambertMaterial).opacity = 0.4 * (1 - k);
    });

    // 가구: 뒤져 본 것은 바랜 색, 남은 물건이 있으면 '!' 말풍선, 이름표는 보는 층만
    const faded = srgb('#a59d92');
    const white = new THREE.Color(0xffffff);
    for (const v of this.furn.values()) {
      const { f } = v;
      const visible = sim.isRoomVisible(f.room);
      const here = peek || (v.deck === vd && this.decks[v.deck].lift < 0.01);
      if (f.kind !== 'boat') v.mat.color.copy(f.searched ? faded : white);
      Labels.show(v.label, here && visible && (f.kind === 'boat' || (!f.searched && !peek)));
      const cx = (v.box.x0 + v.box.x1) / 2;
      const fy = this.decks[v.deck].floor;
      v.label.pos.set(cx, fy + v.top + 0.12, f.kind === 'boat' ? -3.6 : v.box.z1);
      if (v.bubble) {
        // 남은 물건 표시: 가구 뒤쪽 위에 띄워 앞에 선 주인공 머리와 겹치지 않게. 그 가구 메뉴가 열려 있으면 접는다
        v.bubble.visible = visible && f.searched && f.contents.length > 0 && sim.openFid !== f.fid;
        v.bubble.position.set(cx, fy + Math.max(v.top, 1.2) + 0.55 + Math.sin(t * 5 + f.fid) * 0.06, v.box.z0 + 0.15);
      }
    }

    this.syncItems(t);

    this.drawPlayer(dt, t);
    // 안 가 본 방 뚜껑 + 방 이름표
    for (const lid of this.lids) {
      const r = lid.room;
      // 사다리로 올라오는 중에는 머리가 구멍을 지나는 순간 그 방 뚜껑부터 연다: 들어가는 방이 깜깜하면 안 된다
      const entering = r.deck === vd && this.px >= r.x0 && this.px < r.x1 + 1;
      const visible = sim.isRoomVisible(r.key) || entering;
      lid.fade = visible ? Math.min(1, lid.fade + dt / 0.3) : 0;
      const onDeck = !peek && r.deck === vd;
      lid.mesh.visible = onDeck && lid.fade < 1;
      lid.mat.opacity = 0.96 * (1 - lid.fade);
      Labels.show(lid.label, onDeck && !visible && this.decks[r.deck].lift < 0.01);
      lid.label.pos.set((r.x0 + r.x1 + 1) / 2, floorY(r.deck) + ROOM_H + 0.05, 0.4);
    }
    for (const r of sim.layout.rooms) {
      const l = this.roomLabels.get(r.key)!;
      const mine = r.key === sim.currentRoom()?.key;
      Labels.show(l, peek && r.key !== 'deck' && !mine);
      if (peek) {
        // 배 전체가 보이는 동안 짧은 방 이름을 써서 옆방과 겹치지 않게 한다.
        const narrow = (r.x1 - r.x0 + 1) * this.width / this.visW < 65;
        Labels.text(l, narrow ? r.name.replace('계단 복도', '계단').replace('건너편 선실', '건너편') : r.name);
      }
      l.pos.set(r.x0 + 0.12, floorY(r.deck) + ROOM_H - 0.08, HULL_Z);
    }

    // 차오르는 물
    let sunk = 0;
    for (const dv of this.decks) {
      const w = dv.water;
      if (!w) continue;
      const level = sim.waterLevel(dv.d);
      const h = level * 2.4;
      w.body.visible = w.surf.visible = level > 0;
      if (level >= 1) sunk++;
      w.marks.forEach((m) => (m.visible = level >= 1));
      if (level <= 0) continue;
      w.body.scale.y = h;
      w.surf.position.y = dv.floor + h + 0.01;
      const pa = w.surf.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pa.count; i++) pa.setY(i, Math.sin(t * 3 + pa.getX(i) * 1.6 + pa.getZ(i) * 1.3) * 0.05);
      pa.needsUpdate = true;
    }
    if (sunk > this.sunkCount) {
      this.sunkCount = sunk;
      this.shake(500, 0.006);
    }

    this.drawFocus(t);

    Labels.show(this.bar, !!sim.searching);
    if (sim.searching) {
      this.bar.pos.set(this.px, this.feetY + PLAYER_TOP + 0.25, this.pz);
      this.barFill.style.width = `${Math.round(sim.searchProgress() * 100)}%`;
    }

    Labels.show(this.youTag, peek);
    if (peek) {
      Labels.text(this.youTag, this.width < 480 ? '나\n▼' : `나 · ${DECK_NAMES[sim.deck]}\n▼`);
      this.youTag.pos.set(this.px, this.feetY + PLAYER_TOP + 0.2 + Math.abs(Math.sin(t * 4)) * 0.15, this.pz);
    }

    const mat = this.marker.material as THREE.MeshBasicMaterial;
    mat.opacity = 0.5 + 0.5 * Math.abs(Math.sin(t * 4));
    this.marker.position.set(this.px, this.feetY + 0.75, 4);

    const a = this.auto;
    this.tapRing.visible = !!a;
    if (a) {
      const p = a.pts[a.pts.length - 1];
      this.tapRing.position.set(p.x, this.feetY + 0.03, p.z);
      this.tapRing.scale.setScalar(1 + Math.abs(Math.sin(t * 5)) * 0.3);
    }

    this.updateCamera(dt);
    this.drawGuide(t);

    const left = Math.ceil(sim.timeLeft);
    if (sim.phase === 'run' && left !== this.lastAlarm && (left === 10 || left === 5)) this.shake(350, 0.004);
    this.lastAlarm = left;

    this.renderAll();
  }

  /** 바닥 물건: 빙글 돌며 떠 있다. 새로 생긴 것(내려놓은 물건)은 만들고 없어진 것은 치운다 */
  private syncItems(t: number) {
    const sim = this.sim;
    const peek = this.peek;
    const alive = new Set<number>();
    for (const it of sim.layout.floorItems) {
      alive.add(it.uid);
      let g = this.items.get(it.uid);
      const d = deckOfY(it.y);
      if (!g) {
        g = this.itemMesh(it.id);
        g.userData.uid = it.uid;
        this.decks[d].group.add(g);
        this.items.set(it.uid, g);
        if (!this.itemZ.has(it.uid)) {
          // 방금 내려놓은 물건은 내 발치에, 처음부터 있던 물건은 방 바닥 여기저기
          const mine = !peek && sim.phase === 'run' && it.x === sim.px && d === sim.deck && this.runT > 0.2 && it.uid >= 1000;
          this.itemZ.set(it.uid, mine ? clamp(this.pz, -1.0, 2.0) : -0.9 + hash(it.uid * 3.7) * 2.5);
        }
      }
      const z = this.itemZ.get(it.uid)!;
      const bob = Math.abs(Math.sin(t * 3 + it.uid)) * 0.08;
      g.position.set(it.x + 0.5, this.decks[d].floor, z);
      const art = g.children[0];
      art.position.y = 0.06 + bob;
      // 위에서 내려다보는 카메라 쪽으로 눕히고 좌우로 살랑: 빙글 돌리면 옆으로 선 순간 얇은 막대로 보인다
      art.rotation.set(-0.5, RUN_YAW + Math.sin(t * 1.7 + it.uid) * 0.55, 0);
      g.getObjectByName('shadow')!.position.y = 0.012;
      g.getObjectByName('glow')!.scale.setScalar(1 + Math.abs(Math.sin(t * 2.5 + it.uid)) * 0.25);
      const room = sim.layout.roomOf[it.y * W + it.x];
      g.visible = !room || sim.isRoomVisible(room);
    }
    for (const [uid, g] of this.items) {
      if (!alive.has(uid)) {
        g.parent?.remove(g);
        this.items.delete(uid);
      }
    }

  }

  /** 걷기·사다리·뒤지기 몸짓 */
  private drawPlayer(dt: number, t: number) {
    const sim = this.sim;
    const climbing = sim.phase === 'run' && (sim.path.length > 0 || sim.stepT < 1 || sim.onLadder());
    const speed = Math.hypot(this.vx, this.vz);
    const amp = Math.min(1, speed / 4);
    const k = 1 - Math.exp(-dt * 16);
    const ease = (o: THREE.Object3D, x: number, z = 0) => {
      o.rotation.x += (x - o.rotation.x) * k;
      o.rotation.z += (z - o.rotation.z) * k;
    };
    let bodyY = 0;
    if (climbing) {
      const ph = this.feetY * 7;
      ease(this.armL, -2.7 + Math.sin(ph) * 0.35);
      ease(this.armR, -2.7 - Math.sin(ph) * 0.35);
      ease(this.legL, -0.5 + Math.sin(ph) * 0.45);
      ease(this.legR, -0.5 - Math.sin(ph) * 0.45);
      ease(this.head, -0.2);
    } else if (sim.searching) {
      bodyY = -0.14;
      ease(this.armL, -1.25 + Math.sin(t * 15) * 0.35);
      ease(this.armR, -1.25 - Math.sin(t * 15) * 0.35);
      ease(this.legL, -0.35);
      ease(this.legR, -0.35);
      ease(this.head, 0.35);
    } else {
      const s = Math.sin(this.walkPhase);
      ease(this.legL, s * 0.75 * amp);
      ease(this.legR, -s * 0.75 * amp);
      ease(this.armL, -s * 0.6 * amp, -0.06);
      ease(this.armR, s * 0.6 * amp, 0.06);
      ease(this.head, 0);
      bodyY = Math.abs(Math.cos(this.walkPhase)) * 0.05 * amp + (amp < 0.1 ? Math.sin(t * 2.2) * 0.008 : 0);
    }
    this.body.position.y += (bodyY - this.body.position.y) * k;
    const s = 0.55 + 0.11 * Math.min(5, sim.bag.length);
    this.pack.scale.setScalar(s);
    this.pack.visible = sim.bag.length > 0;
    const wade = sim.phase === 'run' ? sim.waterLevel(sim.deck) : 0;
    this.player.position.set(this.px, this.feetY, this.pz);
    this.player.rotation.y = this.heading;
    this.playerShadow.visible = !climbing && wade < 0.2;
    this.playerShadow.position.set(this.px, this.feetY + 0.012, this.pz);
  }

  /** 손 닿는 것의 테두리 (깜빡) */
  private drawFocus(t: number) {
    const sim = this.sim;
    const fc = sim.phase === 'run' && !sim.searching && !sim.paused ? sim.focus : null;
    const box = this.focusBox;
    box.visible = false;
    if (!fc || this.decks[sim.deck].lift > 0.01) return;
    const fy = this.decks[sim.deck].floor;
    const o = 0.05 + Math.max(0, Math.sin(t * 8)) * 0.05;
    let b: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number } | null = null;
    if (fc.type === 'furniture') {
      const v = this.furn.get(fc.fid);
      if (!v) return;
      const boat = v.f.kind === 'boat';
      b = boat
        ? { x0: v.f.x - 0.15, x1: v.f.x + 4.15, y0: fy + 0.5, y1: fy + 1.95, z0: -4.45, z1: -2.95 }
        : { x0: v.box.x0, x1: v.box.x1, y0: fy, y1: fy + v.top, z0: v.box.z0, z1: v.box.z1 };
    } else if (fc.type === 'item') {
      const it = sim.layout.floorItems.find((i) => i.uid === fc.uid);
      const z = this.itemZ.get(fc.uid);
      if (!it || z === undefined) return;
      b = { x0: it.x + 0.15, x1: it.x + 0.85, y0: fy, y1: fy + 0.8, z0: z - 0.35, z1: z + 0.35 };
    } else {
      const up = sim.ladderDirAt(fc.x) === 'up';
      b = up ? { x0: fc.x + 0.05, x1: fc.x + 0.95, y0: fy, y1: fy + 2.6, z0: Z_BACK, z1: LADDER_Z + 0.2 } : { x0: fc.x, x1: fc.x + 1, y0: fy, y1: fy + 0.95, z0: Z_BACK, z1: HATCH_Z1 };
    }
    box.visible = true;
    box.position.set(b.x0 - o, b.y0, b.z0 - o);
    box.scale.set(b.x1 - b.x0 + o * 2, b.y1 - b.y0 + o, b.z1 - b.z0 + o * 2);
    (box.material as THREE.LineBasicMaterial).opacity = 0.55 + 0.45 * Math.abs(Math.sin(t * 5));
  }

  private shake(ms: number, intensity: number) {
    this.shakeUntil = this.time0 + ms;
    this.shakeAmp = intensity;
  }

  /**
   * 둘러보기 = 배 단면 전체를 거의 정면에서 (좁은 화면이면 좌우로 훑기),
   * 시작 후 = 주인공 쪽으로 날아 들어가 비스듬히 위에서 내려다보며 따라간다.
   */
  private updateCamera(dt: number) {
    const sim = this.sim;
    const peek = this.peek;
    const w = this.width;
    const h = this.height;
    const aspect = w / h;
    const tanH = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const first = !this.started;
    this.started = true;
    let wantDist: number;
    const goal = new THREE.Vector3();
    if (peek) {
      const availH = Math.max(120, h - this.ui.bottomInset());
      const vH = ((H + 3) * h) / availH;
      const vA = Math.max(vH, (W + 2) / aspect);
      const visH = vA <= vH / 0.6 ? vA : vH;
      wantDist = visH / (2 * tanH);
      const visW = visH * aspect;
      this.visW = visW;
      const upp = visH / h;
      const spare = W + 2 - visW;
      goal.y = -(H / 2) + 1 - (this.ui.bottomInset() / 2) * upp;
      if (spare <= 0) goal.x = W / 2;
      else if (this.drag || this.time0 < this.manualPanUntil) {
        this.panX = Math.min(W + 1 - visW / 2, Math.max(-1 + visW / 2, this.panX));
        goal.x = this.panX;
      } else {
        const kk = (1 - Math.cos((this.time0 / 1000) * 0.45)) / 2;
        goal.x = -1 + visW / 2 + spare * kk;
        this.panX = goal.x;
      }
      goal.z = HULL_Z;
    } else {
      const spanW = aspect < 1 ? 9.5 : 15;
      wantDist = Math.max(9.5 / (2 * tanH), spanW / (2 * tanH * aspect));
      goal.set(this.px, this.feetY + 0.75, this.pz * 0.45);
    }
    // 둘러보기 → 시작: 1.5초쯤 걸려 날아 들어간다
    const rate = peek ? 6 : this.runT < 1.8 ? 2.4 : 9;
    const k = first ? 1 : 1 - Math.exp(-dt * rate);
    this.dist += (wantDist - this.dist) * k;
    this.pitch += ((peek ? PEEK_PITCH : RUN_PITCH) - this.pitch) * k;
    this.yaw += ((peek ? PEEK_YAW : RUN_YAW) - this.yaw) * k;
    const upp = (2 * this.dist * tanH) / h;
    if (!peek) {
      this.visW = 2 * this.dist * tanH * aspect;
      // 주인공 발이 화면 58% 높이쯤: 아래 대화창에 가리지 않는다
      const feetPx = Math.min(h * 0.58, h - DIALOG_ESTIMATE - 40);
      goal.addScaledVector(this.camUp, (feetPx - h / 2) * upp);
      const box = this.ui.menuOpen() && !sim.paused ? this.ui.menuRect() : null;
      if (box) {
        // 열린 메뉴가 가운데의 주인공을 덮으면 주인공을 메뉴 왼쪽 빈자리로 비켜 세운다
        const half = 0.5 / upp + 12;
        const headY = feetPx - PLAYER_TOP / upp - 12;
        const covers = box.left < w / 2 + half && box.right > w / 2 - half && box.top < feetPx && box.bottom > headY;
        if (covers) goal.addScaledVector(this.camRight, (w / 2 - Math.max(half, box.left / 2)) * upp);
      }
    }
    const kt = first ? 1 : peek ? 1 - Math.exp(-dt * 8) : 1 - Math.exp(-dt * (this.runT < 1.8 ? 2.4 : 10));
    this.target.lerp(goal, kt);

    const cam = this.cam;
    const cp = Math.cos(this.pitch);
    cam.position.set(
      this.target.x + Math.sin(this.yaw) * cp * this.dist,
      this.target.y + Math.sin(this.pitch) * this.dist,
      this.target.z + Math.cos(this.yaw) * cp * this.dist,
    );
    if (this.time0 < this.shakeUntil) {
      const amp = this.shakeAmp * this.dist * 1.2;
      cam.position.x += (Math.random() - 0.5) * 2 * amp;
      cam.position.y += (Math.random() - 0.5) * 2 * amp;
    }
    cam.lookAt(this.target);
    const targetAngle = 0.012 + Math.sin((this.time0 / 1000) * 0.8) * 0.006;
    this.angle += (targetAngle - this.angle) * 0.05;
    cam.rotateZ(this.angle);
    cam.updateMatrixWorld();
    this.camRight.setFromMatrixColumn(cam.matrixWorld, 0);
    this.camUp.setFromMatrixColumn(cam.matrixWorld, 1);

    // 해: 둘러보기는 앞에서, 내려다볼 때는 높이 떠서 방 바닥에 그림자를 드리운다
    const r = clamp((this.pitch - PEEK_PITCH) / (RUN_PITCH - PEEK_PITCH), 0, 1);
    const sd = new THREE.Vector3(0.45 - 0.1 * r, 0.45 + 0.75 * r, 1 - 0.35 * r).normalize();
    this.sun.target.position.copy(this.target);
    this.sun.position.copy(this.target).addScaledVector(sd, 45);
    const span = Math.max(13, (this.visW * 0.6) * (1 - r) + 13 * r);
    const sc = this.sun.shadow.camera;
    if (Math.abs(sc.right - span) > 0.5) {
      Object.assign(sc, { left: -span, right: span, top: span, bottom: -span });
      sc.updateProjectionMatrix();
    }
  }

  /**
   * 구명보트로 가는 다음 목표를 짚는다: 사다리(노랑)·구명보트(빨강). 목표가 화면 밖이면 화면 가장자리에 그쪽 화살표.
   * 미니맵에는 고리를 친다.
   */
  private drawGuide(t: number) {
    const sim = this.sim;
    this.arrow.visible = false;
    this.guideRing.visible = false;
    Labels.show(this.guideText, false);
    Labels.show(this.edgeText, false);
    const gd = this.peek || sim.paused || this.ui.menuOpen() || sim.onLadder() || sim.path.length ? null : sim.guideTarget();
    if (!gd) return;
    const boat = gd.kind === 'boat';
    const color = boat ? 0xff7a5c : 0xffd84d;
    const fy = floorY(deckOfY(gd.y));
    const up = !boat && gd.dir === 'up';
    const tx = boat ? gd.x : gd.x + 0.5;
    const tz = boat ? -3.6 : up ? LOW_ACCESS_Z - 0.4 : (Z_BACK + HATCH_Z1) / 2;
    const bob = Math.abs(Math.sin(t * 4)) * 0.15;
    const tipY = fy + (boat ? 2.4 : up ? 2.7 : 1.3) + bob;
    const here = Math.hypot(tx - this.px, tz - this.pz) < (boat ? 2.4 : 1.0);
    if (!here && this.decks[sim.deck].lift < 0.01) {
      this.arrow.visible = true;
      (this.arrow.material as THREE.MeshBasicMaterial).color.setHex(color);
      this.arrow.position.set(tx, tipY + 0.25, tz);
      this.arrow.rotation.y = t * 2;
      if (!boat) {
        Labels.text(this.guideText, up ? '위층으로' : '아래로');
        this.guideText.el.style.color = '#ffd84d';
        this.guideText.pos.set(tx, tipY + 0.6, tz);
        Labels.show(this.guideText, true);
      }
    }
    const v = new THREE.Vector3(tx, tipY + 0.6, tz).project(this.cam);
    const sx = ((v.x + 1) / 2) * this.width;
    const sy = ((1 - v.y) / 2) * this.height;
    const map = this.miniRect();
    const behindMap = sx > map.x - 36 && sy < map.y + map.h + 22;
    if (!here && (sx < 40 || sx > this.width - 40 || sy < 28 || v.z > 1 || behindMap)) {
      this.arrow.visible = false;
      Labels.show(this.guideText, false);
      const leftSide = v.z > 1 ? tx < this.px : sx < this.width / 2;
      const label = boat ? '구명보트' : up ? '위층 사다리' : '사다리';
      Labels.text(this.edgeText, leftSide ? `◀ ${label}` : `${label} ▶`);
      this.edgeText.el.style.color = boat ? '#ffb4a0' : '#ffd84d';
      this.edgeText.anchor = leftSide ? 'ml' : 'mr';
      const waist = new THREE.Vector3(this.px, this.feetY + 0.75, this.pz).project(this.cam);
      const px = ((waist.x + 1) / 2) * this.width;
      const room = this.edgeText.el.offsetWidth + 24;
      if (leftSide ? px < room : px > this.width - room) {
        waist.copy(new THREE.Vector3(this.px, this.feetY + PLAYER_TOP + 0.7, this.pz).project(this.cam));
      }
      const edge = new THREE.Vector3(leftSide ? -0.96 : 0.96, Math.min(waist.y, 1 - 2 * (map.y + map.h + 26) / this.height), waist.z).unproject(this.cam);
      this.edgeText.pos.copy(edge);
      Labels.show(this.edgeText, true);
    }
    const ring = this.guideRing;
    ring.visible = true;
    const rm = ring.material as THREE.MeshBasicMaterial;
    rm.color.setHex(color);
    rm.opacity = 0.6 + 0.4 * Math.abs(Math.sin(t * 4));
    ring.position.set(tx, boat ? fy + 1.2 : fy + 1.0, 4);
  }

  /** 판 도중에 처음 그려지는 것들(미니맵, 안내 화살표, 물, 뚜껑…)의 셰이더를 둘러보기 전에 미리 만든다 */
  private warmUp() {
    this.syncItems(0);
    const shown: THREE.Object3D[] = [];
    const culled: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (!o.visible) {
        o.visible = true;
        shown.push(o);
      }
      // 카메라가 아직 제자리가 아니라 화면 밖으로 잘려 나가는 것까지 모두 그린다
      if (o.frustumCulled) {
        o.frustumCulled = false;
        culled.push(o);
      }
    });
    const r = this.renderer;
    r.shadowMap.needsUpdate = true;
    r.setViewport(0, 0, this.width, this.height);
    r.render(this.scene, this.cam);
    const bg = this.scene.background;
    const fog = this.scene.fog;
    this.scene.background = null;
    this.scene.fog = null;
    r.render(this.scene, this.mini);
    this.scene.background = bg;
    this.scene.fog = fog;
    for (const o of shown) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
    r.clear();
  }

  private renderAll() {
    const r = this.renderer;
    const w = this.width;
    const h = this.height;
    r.setScissorTest(false);
    r.setViewport(0, 0, w, h);
    r.clear();
    r.shadowMap.needsUpdate = true;
    r.render(this.scene, this.cam);
    this.labels.place(this.cam, w, h);

    // 미니맵: 정면에서 본 배 단면 전체 (들어 올린 층·옆판·지붕을 잠깐 제자리로)
    if (!this.peek) {
      const m = this.miniRect();
      const y = h - m.y - m.h;
      const saved = this.decks.map((d) => [d.group.position.y, d.group.visible, d.plating?.visible ?? false] as const);
      const savedLids = this.lids.map((l) => l.mesh.visible);
      const roof = [this.roof.position.y, this.roof.visible] as const;
      for (const d of this.decks) {
        d.group.position.y = 0;
        d.group.visible = true;
        if (d.plating) d.plating.visible = false;
      }
      this.roof.position.y = 0;
      this.roof.visible = true;
      for (const l of this.lids) {
        l.mesh.visible = !this.sim.isRoomVisible(l.room.key);
        l.mat.opacity = 0.96;
      }
      r.setScissorTest(true);
      r.setViewport(m.x, y, m.w, m.h);
      r.setScissor(m.x, y, m.w, m.h);
      const bg = this.scene.background;
      const fog = this.scene.fog;
      this.scene.background = null;
      this.scene.fog = null;
      r.setClearColor(0x101422, 1);
      r.clear();
      r.render(this.scene, this.mini);
      this.scene.background = bg;
      this.scene.fog = fog;
      r.setScissorTest(false);
      this.decks.forEach((d, i) => {
        d.group.position.y = saved[i][0];
        d.group.visible = saved[i][1];
        if (d.plating) d.plating.visible = saved[i][2];
      });
      this.lids.forEach((l, i) => {
        l.mesh.visible = savedLids[i];
        l.mat.opacity = 0.96 * (1 - l.fade);
      });
      this.roof.position.y = roof[0];
      this.roof.visible = roof[1];
    }
  }

  destroy() {
    this.alive = false;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('island-pause', this.onBlur);
    document.removeEventListener('visibilitychange', this.onBlur);
    this.sim.free = false;
    this.sim.focus = null;
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!(o instanceof THREE.Sprite)) m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
        mat.dispose();
      }
    });
    this.skyTex.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labels.root.remove();
  }
}

export function createPrepWorld3D(parent: HTMLElement, sim: PrepSim, ui: PrepUi): PrepRenderer {
  return new PrepWorld3D(parent, sim, ui);
}

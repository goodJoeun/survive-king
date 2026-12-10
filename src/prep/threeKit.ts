/**
 * 3D 배 화면(PrepWorld3D)의 Three.js 도구:
 * 면 모아 만들기, 도트 그림 재질·두께 있게 뽑기, 화면 위 HTML 이름표, 하늘·바다 색, 키 이름.
 */
import * as THREE from 'three';

/** 노을 하늘 (위 → 수평선) — 2D와 같은 색 */
export const SKY = ['#2b2a5a', '#3a3874', '#51428a', '#6e4a98', '#9a5294', '#c25a86', '#e0706e', '#f28f5e', '#fab463', '#ffd88a'];
/** 바다 (수면 → 깊은 곳) */
export const SEA = ['#2a6496', '#225886', '#1b4b75', '#153e63', '#103251'];

export type V3 = [number, number, number];
/** [왼쪽 u, 아래 v, 오른쪽 u, 위 v] */
export type UV = [number, number, number, number];
export type Face = 'front' | 'back' | 'top' | 'bottom' | 'left' | 'right';

/** 네모 면을 모아 한 덩어리 도형으로 만든다 */
export class Quads {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];

  /** a·b·c·d: 바깥에서 봤을 때 왼아래·오른아래·오른위·왼위 */
  add(a: V3, b: V3, c: V3, d: V3, n: V3, uv?: UV, color?: THREE.Color) {
    const i = this.pos.length / 3;
    this.pos.push(...a, ...b, ...c, ...d);
    for (let k = 0; k < 4; k++) this.nor.push(...n);
    if (uv) {
      const [u0, v0, u1, v1] = uv;
      this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    }
    if (color) for (let k = 0; k < 4; k++) this.col.push(color.r, color.g, color.b);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  /** 상자. paint가 null을 돌려주는 면은 만들지 않는다 */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, paint: (f: Face) => { uv?: UV; color?: THREE.Color } | null) {
    const faces: [Face, V3, V3, V3, V3, V3][] = [
      ['front', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]],
      ['back', [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]],
      ['top', [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]],
      ['bottom', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]],
      ['left', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]],
      ['right', [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]],
    ];
    for (const [f, a, b, c, d, n] of faces) {
      const p = paint(f);
      if (p) this.add(a, b, c, d, n, p.uv, p.color);
    }
  }

  get empty() {
    return this.idx.length === 0;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    if (this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

export const srgb = (hex: string) => new THREE.Color().setStyle(hex, THREE.SRGBColorSpace);

export function pixelTex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}

/** 위 → 아래 색 띠 (하늘·바다) */
export function bandTex(colors: string[], h = 64): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = h;
  const ctx = c.getContext('2d')!;
  colors.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, Math.floor((i * h) / colors.length), 1, Math.ceil(h / colors.length) + 1);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  return t;
}

// ─────────────── 도트 그림을 두께 있게 뽑기 ───────────────

export interface Cutout {
  /** 앞·뒤 판 (도트 그림 그대로) */
  planes: THREE.BufferGeometry;
  /** 옆면 (도트 색) */
  sides: THREE.BufferGeometry;
  w: number;
  h: number;
}

/** 도트 그림을 두께 depth만큼 뽑는다. 왼아래가 (0,0), 가운데 z가 0. px = 도트 한 점의 크기 */
export function cutout(c: HTMLCanvasElement, depth: number, px: number): Cutout {
  const w = c.width;
  const h = c.height;
  const data = c.getContext('2d')!.getImageData(0, 0, w, h).data;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 127;
  const W_ = w * px;
  const H_ = h * px;
  const z0 = -depth / 2;
  const z1 = depth / 2;
  const planes = new Quads();
  planes.add([0, 0, z1], [W_, 0, z1], [W_, H_, z1], [0, H_, z1], [0, 0, 1], [0, 0, 1, 1]);
  planes.add([W_, 0, z0], [0, 0, z0], [0, H_, z0], [W_, H_, z0], [0, 0, -1], [1, 0, 0, 1]);
  const sides = new Quads();
  const color = new THREE.Color();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!solid(x, y)) continue;
      const i = (y * w + x) * 4;
      color.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, THREE.SRGBColorSpace);
      const X0 = x * px;
      const X1 = X0 + px;
      const Y1 = (h - y) * px;
      const Y0 = Y1 - px;
      sides.box(X0, Y0, z0, X1, Y1, z1, (f) => {
        if (f === 'front' || f === 'back') return null;
        const open = f === 'left' ? !solid(x - 1, y) : f === 'right' ? !solid(x + 1, y) : f === 'top' ? !solid(x, y - 1) : !solid(x, y + 1);
        return open ? { color } : null;
      });
    }
  }
  return { planes: planes.geometry(), sides: sides.geometry(), w: W_, h: H_ };
}

/** 뽑아 낸 그림 한 벌. 재질은 따로 둬서 가구마다 '뒤져 봄' 색을 입힐 수 있게 한다 */
export function cutoutMesh(cut: Cutout, tex: THREE.Texture): { obj: THREE.Group; mats: THREE.MeshLambertMaterial[] } {
  const face = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 });
  const side = new THREE.MeshLambertMaterial({ vertexColors: true });
  const obj = new THREE.Group();
  for (const [g, m] of [
    [cut.planes, face],
    [cut.sides, side],
  ] as const) {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    obj.add(mesh);
  }
  return { obj, mats: [face, side] };
}

// ─────────────── 화면 위 이름표 (HTML) ───────────────

/** 이름표의 어느 점을 3D 자리에 맞출지: 아래 가운데 · 왼위 · 왼쪽 가운데 · 오른쪽 가운데 */
export type Anchor = 'bc' | 'tl' | 'ml' | 'mr';
const ANCHOR: Record<Anchor, string> = { bc: 'translate(-50%, -100%)', tl: '', ml: 'translate(0, -50%)', mr: 'translate(-100%, -50%)' };

export interface Label {
  el: HTMLDivElement;
  pos: THREE.Vector3;
  on: boolean;
  text: string;
  anchor: Anchor;
}

export class Labels {
  readonly root: HTMLDivElement;
  private list: Label[] = [];
  private v = new THREE.Vector3();

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'p3-labels';
    parent.appendChild(this.root);
  }

  make(text: string, cls: string, anchor: Anchor = 'bc'): Label {
    const el = document.createElement('div');
    el.className = `p3-label ${cls}`;
    el.textContent = text;
    el.style.visibility = 'hidden';
    this.root.appendChild(el);
    const l: Label = { el, pos: new THREE.Vector3(), on: false, text, anchor };
    this.list.push(l);
    return l;
  }

  static show(l: Label, on: boolean) {
    if (l.on === on) return;
    l.on = on;
    l.el.style.visibility = on ? 'visible' : 'hidden';
  }

  static text(l: Label, s: string) {
    if (l.text === s) return;
    l.text = s;
    l.el.textContent = s;
  }

  /** 켜진 이름표를 3D 자리에서 화면 자리로 옮긴다 */
  place(cam: THREE.Camera, w: number, h: number) {
    for (const l of this.list) {
      if (!l.on) continue;
      this.v.copy(l.pos).project(cam);
      if (this.v.z > 1) {
        l.el.style.transform = 'translate(-9999px, 0)';
        continue;
      }
      const x = Math.round(((this.v.x + 1) / 2) * w);
      const y = Math.round(((1 - this.v.y) / 2) * h);
      l.el.style.transform = `translate(${x}px, ${y}px) ${ANCHOR[l.anchor]}`;
    }
  }
}

// ─────────────── 씬 ───────────────

export const CAPTURE = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
export const KEYS: Record<string, string> = {
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
  KeyW: 'W',
  KeyA: 'A',
  KeyS: 'S',
  KeyD: 'D',
  Space: 'SPACE',
  KeyE: 'E',
  Enter: 'ENTER',
  NumpadEnter: 'ENTER',
  KeyZ: 'Z',
  KeyX: 'X',
  KeyP: 'P',
  Escape: 'ESC',
  Backspace: 'BACKSPACE',
};

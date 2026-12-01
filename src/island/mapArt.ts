/**
 * 섬 지도 도트 그림 (외부 이미지 없음).
 * 원본 192×128 픽셀. IslandMap이 CSS로 키워 쓴다 (image-rendering: pixelated).
 * - 정적 층: 지형(바다 깊이·모래·풀·정글·바위산)·오솔길·나무·야자수·동굴·난파선·캠프와 시설. 미리 그려 캐시한다.
 * - 움직이는 층: 반짝이는 물결, 밀려오는 물보라, 모닥불과 연기, 흘러가는 안개, 날씨, 시간대 빛, 이동 경로, 내 위치.
 * 좌표는 world.ts 의 placePos를 따른다 (layout 1이면 좌우가 뒤집힌다).
 */
import type { Weather } from '../content/types';
import { PLACE_IDS, type PlaceId, TRAILS, type Terrain, placePos } from '../survival/world';

type Ctx = CanvasRenderingContext2D;

export const MAP_W = 192;
export const MAP_H = 128;
const W = MAP_W;
const H = MAP_H;
const INK = '#2b2220';

export interface MapModel {
  flip: boolean;
  found: Record<PlaceId, boolean>;
  /** 아는 곳과 맞닿은, 아직 모르는 구역 */
  frontier: PlaceId[];
  here: PlaceId;
  /** 마우스를 올린 곳까지의 길 미리보기 */
  route: PlaceId[] | null;
  clock: number;
  weather: Weather;
  camp: 'bag' | 'lean_to' | 'shelter' | 'hut';
  facilities: string[];
  /** 손수 만든 물건이 있어 공구 걸이가 서 있는가 */
  rack?: boolean;
  /** 등대에 불이 켜져 있는가 */
  lamp?: boolean;
  /** 산이 연기를 뿜는가 (화산 국면) */
  volcano?: boolean;
  /** 물때 0 = 가장 낮은 썰물, 1 = 가장 높은 밀물. 썰물이면 갯벌과 난파선 가는 모래톱이 드러난다 */
  tide?: number;
  /** 오늘 걸어 다닌 길 (발자국을 남긴다) */
  walked?: [PlaceId, PlaceId][];
}

// ─────────────── 도구 ───────────────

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
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

function hash(x: number, y: number, k = 0): number {
  let h = (x * 374761393 + y * 668265263 + k * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 부드러운 값 잡음 0~1 */
function vnoise(x: number, y: number, scale: number, k: number): number {
  const fx = x / scale;
  const fy = y / scale;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = hash(x0, y0, k);
  const b = hash(x0 + 1, y0, k);
  const c = hash(x0, y0 + 1, k);
  const d = hash(x0 + 1, y0 + 1, k);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function disc(ctx: Ctx, color: string, cx: number, cy: number, rad: number) {
  for (let dy = -rad; dy <= rad; dy++) {
    const half = Math.floor(Math.sqrt(rad * rad - dy * dy) + 0.3);
    r(ctx, color, cx - half, cy + dy, half * 2 + 1, 1);
  }
}

function mix(a: string, b: string, k: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * k).toString(16).padStart(2, '0')).join('')}`;
}

const rgbCache = new Map<string, [number, number, number]>();
function rgb(hex: string): [number, number, number] {
  let v = rgbCache.get(hex);
  if (!v) {
    v = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    rgbCache.set(hex, v);
  }
  return v;
}

/** 글자 그림을 칠한다. '.'은 빈칸. outline이 있으면 테두리를 두른다. mirror면 좌우를 뒤집는다 */
function paint(
  ctx: Ctx,
  rows: readonly string[],
  pal: Record<string, string>,
  ox: number,
  oy: number,
  mirror = false,
  outline: string | null = INK,
) {
  const w = rows[0].length;
  const at = (x: number, y: number): string | undefined => {
    if (x < 0 || x >= w || y < 0 || y >= rows.length) return undefined;
    return pal[rows[y][mirror ? w - 1 - x : x]];
  };
  if (outline) {
    for (let y = -1; y <= rows.length; y++) {
      for (let x = -1; x <= w; x++) {
        if (at(x, y)) continue;
        if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) r(ctx, outline, ox + x, oy + y);
      }
    }
  }
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < w; x++) {
      const c = at(x, y);
      if (c) r(ctx, c, ox + x, oy + y);
    }
  }
}

// ─────────────── 지형 계산 (layout마다 한 번) ───────────────

const SEA = 0;
const SAND = 1;
const GRASS = 2;
const JUNGLE = 3;
const ROCK = 4;
const CLEAR = 5;

interface Puff {
  x: number;
  y: number;
  r: number;
  ph: number;
}

interface TrailPts {
  a: PlaceId;
  b: PlaceId;
  terrain: Terrain;
  pts: [number, number][];
}

interface Geo {
  flip: boolean;
  sx: 1 | -1;
  pos: Record<PlaceId, [number, number]>;
  biome: Uint8Array;
  depth: Float32Array;
  landD: Float32Array;
  height: Float32Array;
  shore1: number[];
  shore2: number[];
  /** 썰물에 드러날 수 있는 얕은 바다 */
  flats: number[];
  glints: number[];
  reef: [number, number][];
  trails: TrailPts[];
  fog: Record<PlaceId, Puff[]>;
  trees: [number, number, number][];
  palms: [number, number, number][];
  fire: [number, number];
  terrain: HTMLCanvasElement | null;
}

/** 섬 모양을 이루는 덩어리 (장소 기준 상대 위치, layout 0 기준) */
const BLOBS: { at: PlaceId; dx: number; dy: number; rx: number; ry: number }[] = [
  { at: 'beach', dx: 7, dy: -7, rx: 17, ry: 12 },
  { at: 'camp', dx: 0, dy: 0, rx: 18, ry: 14 },
  { at: 'palm', dx: 0, dy: 0, rx: 20, ry: 16 },
  { at: 'jungle', dx: 0, dy: 2, rx: 26, ry: 20 },
  { at: 'peak', dx: 0, dy: 5, rx: 21, ry: 17 },
  { at: 'cave', dx: -5, dy: 0, rx: 18, ry: 16 },
  { at: 'jungle', dx: -18, dy: 18, rx: 18, ry: 14 },
  { at: 'peak', dx: 18, dy: 18, rx: 16, ry: 14 },
  { at: 'palm', dx: 22, dy: 10, rx: 19, ry: 13 },
  { at: 'mangrove', dx: -2, dy: -2, rx: 17, ry: 12 },
  { at: 'falls', dx: 2, dy: 2, rx: 15, ry: 13 },
  { at: 'bamboo', dx: -2, dy: 2, rx: 16, ry: 14 },
  { at: 'lighthouse', dx: 0, dy: 1, rx: 10, ry: 8 },
  { at: 'lighthouse', dx: 14, dy: 12, rx: 13, ry: 9 },
];

function chamfer(src: (i: number) => boolean): Float32Array {
  const d = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) d[i] = src(i) ? 0 : 1e6;
  const a = 1;
  const b = Math.SQRT2;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let v = d[i];
      if (x > 0) v = Math.min(v, d[i - 1] + a);
      if (y > 0) {
        v = Math.min(v, d[i - W] + a);
        if (x > 0) v = Math.min(v, d[i - W - 1] + b);
        if (x < W - 1) v = Math.min(v, d[i - W + 1] + b);
      }
      d[i] = v;
    }
  }
  for (let y = H - 1; y >= 0; y--) {
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      let v = d[i];
      if (x < W - 1) v = Math.min(v, d[i + 1] + a);
      if (y < H - 1) {
        v = Math.min(v, d[i + W] + a);
        if (x < W - 1) v = Math.min(v, d[i + W + 1] + b);
        if (x > 0) v = Math.min(v, d[i + W - 1] + b);
      }
      d[i] = v;
    }
  }
  return d;
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const l = vx * vx + vy * vy || 1;
  const k = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l));
  return Math.hypot(px - (ax + vx * k), py - (ay + vy * k));
}

const geoCache = new Map<boolean, Geo>();

function geo(flip: boolean): Geo {
  const hit = geoCache.get(flip);
  if (hit) return hit;
  const sx: 1 | -1 = flip ? -1 : 1;
  const pos = {} as Record<PlaceId, [number, number]>;
  for (const p of PLACE_IDS) {
    const [nx, ny] = placePos(p, flip ? 1 : 0);
    pos[p] = [Math.round(nx * W), Math.round(ny * H)];
  }
  const blobs = BLOBS.map((b) => ({ x: pos[b.at][0] + b.dx * sx, y: pos[b.at][1] + b.dy, rx: b.rx, ry: b.ry }));
  const N = W * H;

  // 1. 땅 모양
  const land = new Uint8Array(N);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = -9;
      for (const b of blobs) {
        const dx = (x - b.x) / b.rx;
        const dy = (y - b.y) / b.ry;
        v = Math.max(v, 1 - Math.sqrt(dx * dx + dy * dy));
      }
      v += (vnoise(x, y, 10, 1) - 0.5) * 0.4 + (vnoise(x, y, 4, 2) - 0.5) * 0.16;
      if (x < 3 || y < 3 || x >= W - 3 || y >= H - 3) v = -1;
      land[y * W + x] = v > 0 ? 1 : 0;
    }
  }
  // 난파선 자리는 바다
  {
    const [wx, wy] = pos.wreck;
    for (let y = wy - 6; y <= wy + 6; y++) for (let x = wx - 9; x <= wx + 9; x++) if (x >= 0 && y >= 0 && x < W && y < H) land[y * W + x] = 0;
  }
  // 바다와 이어지지 않은 웅덩이는 메운다
  {
    const seen = new Uint8Array(N);
    const stack: number[] = [0];
    seen[0] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % W;
      const y = (i / W) | 0;
      const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
      for (const j of nb) {
        if (j >= 0 && !seen[j] && !land[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    for (let i = 0; i < N; i++) if (!land[i] && !seen[i]) land[i] = 1;
  }

  const seaD = chamfer((i) => land[i] === 1);
  const landD = chamfer((i) => land[i] === 0);

  // 2. 바다 깊이 (난파선 둘레 산호초, 해변에서 이어지는 얕은 모래톱)
  const depth = new Float32Array(N);
  const [wx, wy] = pos.wreck;
  const [bx, by] = pos.beach;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (land[i]) continue;
      const reef = Math.hypot(x - wx, (y - wy) * 1.3) / 1.6 + 0.7;
      const bar = segDist(x, y, wx, wy, bx, by) * 0.9 + 1.9 + (vnoise(x, y, 5, 3) - 0.5) * 1.2;
      depth[i] = Math.min(seaD[i], reef, bar);
    }
  }

  // 3. 높이 (산과 동굴 절벽)
  const height = new Float32Array(N);
  const [px, py] = pos.peak;
  const [cx, cy] = pos.cave;
  const rx2 = px + (cx - px) * 0.55;
  const ry2 = py + (cy - py) * 0.55;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!land[i]) continue;
      const h1 = 1 - Math.hypot((x - px) / 21, (y - (py + 4)) / 17);
      const h2 = 0.62 * (1 - Math.hypot((x - rx2) / 12, (y - ry2) / 9));
      const h3 = 0.5 * (1 - Math.hypot((x - cx) / 11, (y - cy) / 9));
      height[i] = Math.max(h1, h2, h3, 0) + (vnoise(x, y, 6, 4) - 0.5) * 0.18;
    }
  }

  // 4. 지형 종류
  const biome = new Uint8Array(N);
  const [jx, jy] = pos.jungle;
  const [kx, ky] = pos.camp;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!land[i]) continue;
      const sandW = 2 + vnoise(x, y, 6, 5) * 2.2 + Math.max(0, 9 - Math.hypot(x - bx, y - by) * 0.38);
      const jd = Math.hypot((x - jx) / 24, (y - jy) / 17) + (vnoise(x, y, 7, 6) - 0.5) * 0.5;
      if (height[i] > 0.24) biome[i] = ROCK;
      else if (landD[i] < sandW) biome[i] = SAND;
      else if (Math.hypot(x - kx, (y - ky) * 1.3) < 5.5) biome[i] = CLEAR;
      else if (jd < 1) biome[i] = JUNGLE;
      else biome[i] = GRASS;
    }
  }

  // 5. 물보라·반짝임 자리
  const shore1: number[] = [];
  const shore2: number[] = [];
  const flats: number[] = [];
  const glints: number[] = [];
  for (let i = 0; i < N; i++) {
    if (land[i]) continue;
    if (depth[i] < 3.4) flats.push(i);
    if (seaD[i] <= 1.5) shore1.push(i);
    else if (seaD[i] <= 2.6) shore2.push(i);
    else if (depth[i] > 3.5 && hash(i, 0, 12) > 0.9) glints.push(i);
  }
  const reef: [number, number][] = [];
  for (let k = 0; k < 7; k++) {
    const x = wx + Math.round((hash(k, 1, 14) - 0.5) * 20);
    const y = wy + Math.round((hash(k, 2, 14) - 0.5) * 11);
    if (Math.abs(x - wx) < 5 && Math.abs(y - wy) < 3) continue;
    reef.push([x, y]);
  }

  // 6. 오솔길 (살짝 휜 곡선)
  const trails: TrailPts[] = TRAILS.map((tr, ti) => {
    const [x0, y0] = pos[tr.a];
    const [x2, y2] = pos[tr.b];
    const len = Math.hypot(x2 - x0, y2 - y0) || 1;
    const off = (hash(ti, 3, 13) - 0.5) * 0.36 * len;
    const mx = (x0 + x2) / 2 + (-(y2 - y0) / len) * off;
    const my = (y0 + y2) / 2 + ((x2 - x0) / len) * off * sx;
    const pts: [number, number][] = [];
    const n = Math.ceil(len * 1.6);
    for (let k = 0; k <= n; k++) {
      const u = k / n;
      const x = Math.round((1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * mx + u * u * x2);
      const y = Math.round((1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * my + u * u * y2);
      const last = pts[pts.length - 1];
      if (!last || last[0] !== x || last[1] !== y) pts.push([x, y]);
    }
    return { a: tr.a, b: tr.b, terrain: tr.terrain, pts };
  });

  // 7. 안개 뭉치
  const fog = {} as Record<PlaceId, Puff[]>;
  PLACE_IDS.forEach((p, pi) => {
    const R = p === 'jungle' ? 18 : p === 'peak' ? 16 : p === 'wreck' ? 13 : p === 'lighthouse' ? 12 : ['falls', 'bamboo', 'mangrove'].includes(p) ? 13 : 15;
    const [fx, fy] = pos[p];
    const puffs: Puff[] = [];
    for (let k = 0; k < 18; k++) {
      const ang = hash(k, pi, 21) * Math.PI * 2;
      const rad = Math.sqrt(hash(k, pi, 22)) * R;
      puffs.push({
        x: fx + Math.cos(ang) * rad * 1.2,
        y: fy + Math.sin(ang) * rad * 0.85,
        r: 4 + Math.floor(hash(k, pi, 23) * 4),
        ph: hash(k, pi, 24) * Math.PI * 2,
      });
    }
    fog[p] = puffs;
  });

  // 8. 나무와 야자수
  const trees: [number, number, number][] = [];
  for (let gy = 2; gy < H; gy += 4) {
    for (let gx = 2; gx < W; gx += 5) {
      const x = gx + ((gy / 4) % 2 ? 2 : 0) + Math.floor(hash(gx, gy, 15) * 3) - 1;
      const y = gy + Math.floor(hash(gx, gy, 16) * 3) - 1;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const b = biome[y * W + x];
      if (b === JUNGLE) trees.push([x, y, hash(gx, gy, 17) > 0.6 ? 4 : 3]);
    }
  }
  for (let gy = 4; gy < H; gy += 8) {
    for (let gx = 4; gx < W; gx += 8) {
      const x = gx + Math.floor(hash(gx, gy, 18) * 5) - 2;
      const y = gy + Math.floor(hash(gx, gy, 19) * 5) - 2;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      if (biome[y * W + x] !== GRASS || hash(gx, gy, 20) < 0.68) continue;
      if (Math.hypot(x - kx, y - ky) < 14 || Math.hypot(x - pos.palm[0], y - pos.palm[1]) < 12) continue;
      trees.push([x, y, 2]);
    }
  }
  const palms: [number, number, number][] = [];
  const [ppx, ppy] = pos.palm;
  for (let k = 0; k < 9; k++) {
    const ang = (k / 9) * Math.PI * 2 + hash(k, 0, 25);
    const rad = 3 + hash(k, 1, 25) * 9;
    const x = Math.round(ppx + Math.cos(ang) * rad * 1.2);
    const y = Math.round(ppy + Math.sin(ang) * rad * 0.8);
    const b = biome[y * W + x];
    if (b === SEA || b === ROCK) continue;
    palms.push([x, y, hash(k, 2, 25) > 0.5 ? 1 : -1]);
  }
  // 폭포 둘레의 큰 나무
  for (let k = 0; k < 7; k++) {
    const ang = (k / 7) * Math.PI * 2 + hash(k, 0, 27);
    const x = Math.round(pos.falls[0] + Math.cos(ang) * 10);
    const y = Math.round(pos.falls[1] + Math.sin(ang) * 7);
    const b = biome[y * W + x];
    if (b === GRASS) trees.push([x, y, 3]);
  }
  // 해변을 따라 몇 그루
  let coastal = 0;
  for (let k = 0; k < 80 && coastal < 5; k++) {
    const x = Math.round((bx + kx) / 2 + (hash(k, 3, 26) - 0.5) * 50);
    const y = Math.round((by + ky) / 2 + (hash(k, 4, 26) - 0.5) * 30);
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const i = y * W + x;
    if (biome[i] !== SAND || landD[i] < 3 || Math.hypot(x - kx, y - ky) < 8 || Math.hypot(x - bx, y - by) < 6) continue;
    if (palms.some(([qx, qy]) => Math.hypot(qx - x, qy - y) < 7)) continue;
    palms.push([x, y, (x < kx ? -1 : 1) * sx]);
    coastal++;
  }

  const g: Geo = {
    flip,
    sx,
    pos,
    biome,
    depth,
    landD,
    height,
    shore1,
    shore2,
    flats,
    glints,
    reef,
    trails,
    fog,
    trees,
    palms,
    fire: [kx + 7 * sx, ky + 3],
    terrain: null,
  };
  geoCache.set(flip, g);
  return g;
}

// ─────────────── 지형 칠하기 ───────────────

const SEA_COL = ['#9be6d3', '#62cfc6', '#3cadbc', '#2b8bb0', '#23709f', '#1d578a', '#1a4878'];
const SEA_EDGE = [1.5, 3, 5, 8, 12, 17];
const ROCK_COL = ['#4a453f', '#655e54', '#827a6c', '#a09786', '#bfb6a3', '#d9d1be'];

function seaBand(d: number): number {
  let b = 0;
  while (b < SEA_EDGE.length && d > SEA_EDGE[b]) b++;
  return b;
}

function terrainLayer(g: Geo): HTMLCanvasElement {
  if (g.terrain) return g.terrain;
  const [cv, ctx] = canvas(W, H);
  const img = ctx.createImageData(W, H);
  const data = img.data;
  const [bx, by] = g.pos.beach;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const chk = (x + y) & 1;
      const hs = hash(x, y, 9);
      let col: string;
      switch (g.biome[i]) {
        case SEA: {
          let band = seaBand(g.depth[i] + (chk ? 0.45 : -0.45));
          if (band >= 3) {
            for (let k = 0; k < 3; k++) if (hash(x - k, y, 8) > 0.988) band--;
            band = Math.max(2, band);
          }
          col = SEA_COL[band];
          break;
        }
        case SAND: {
          const ld = g.landD[i];
          if (ld < 1.5) col = '#c9a865';
          else if (ld < 2.5 && chk) col = '#d8bc7c';
          else col = hs > 0.93 ? '#f4e1a8' : hs < 0.06 ? '#d4b676' : '#e9d08f';
          // 풀과 맞닿은 곳
          const sandW = 2 + vnoise(x, y, 6, 5) * 2.2 + Math.max(0, 9 - Math.hypot(x - bx, y - by) * 0.38);
          if (ld > sandW - 1 && chk) col = '#c4c06e';
          break;
        }
        case CLEAR:
          col = hs > 0.85 ? '#bfa36c' : chk && hs < 0.3 ? '#d6bd88' : '#cdb27a';
          break;
        case JUNGLE: {
          const v = vnoise(x, y, 4, 7);
          col = v < 0.45 ? '#24502a' : '#2d6030';
          break;
        }
        case ROCK: {
          const h = g.height[i];
          const hn = x > 0 && y > 0 ? g.height[i - W - 1] : h;
          const lit = h - hn;
          let lvl = 2 + (lit > 0.015 ? 1 : lit < -0.012 ? -1 : 0);
          const step = Math.floor(h * 8);
          const below = y < H - 1 ? Math.floor(g.height[i + W] * 8) : step;
          if (below < step) lvl -= 1;
          if (h > 0.86) lvl += 1;
          if (hs > 0.94) lvl -= 1;
          col = ROCK_COL[Math.max(0, Math.min(ROCK_COL.length - 1, lvl))];
          if (h < 0.28 && chk) col = '#5c8a45';
          break;
        }
        default: {
          const v = vnoise(x, y, 5, 6) + (hs - 0.5) * 0.25;
          col = v < 0.33 ? '#5c9a43' : v < 0.66 ? '#6cab4d' : '#7fbb58';
          const tuft = hash(x, y, 10);
          if (tuft > 0.965) col = '#4f8a3b';
          else if (tuft < 0.006) col = '#f2d14b'; // 들꽃
          else if (tuft < 0.01) col = '#e86a8a';
          // 정글 가장자리는 어둡게
          const nb = [i - 1, i + 1, i - W, i + W, i - 2, i + 2, i - 2 * W, i + 2 * W];
          if (nb.some((j) => g.biome[j] === JUNGLE) && chk) col = '#4a8538';
        }
      }
      const [cr, cg, cb] = rgb(col);
      data[i * 4] = cr;
      data[i * 4 + 1] = cg;
      data[i * 4 + 2] = cb;
      data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  g.terrain = cv;
  return cv;
}

// ─────────────── 그림 조각 ───────────────

const TENT = ['....o....', '...ooO...', '..oodOO..', '.ooddOOO.', 'ooodddOOO'];
const TENT_PAL = { o: '#e8923a', O: '#b86a24', d: '#3a2412' };

const HUT = [
  '....ttt....',
  '..ttTTTtt..',
  '.tTTTTTTTt.',
  'tTtTtTtTtTt',
  '.wwwwwwwww.',
  '.wWWwddwWw.',
  '.wWWwddwWw.',
  '.wwwwddwww.',
];
const HUT_PAL = { t: '#c99a3a', T: '#e3bb55', w: '#7a4e25', W: '#9a6a35', d: '#2e1c0e' };
const HALL_PAL = { t: '#a8482a', T: '#c9663f', w: '#8a5a2b', W: '#b07a40', d: '#2e1c0e' };

const LEANTO = ['....l', '...lg', '..lgG', '.lgGg', 'lgGgG'];
const LEANTO_PAL = { l: '#8fb862', g: '#5f9a4a', G: '#2c6e3c' };

const LIGHTHOUSE = ['.LL.', 'KLLK', '.ww.', '.rr.', '.ww.', '.rr.', 'wwww', 'wwdw'];
const LIGHTHOUSE_PAL = { L: '#5f7680', K: '#2b2220', w: '#e6dfcf', r: '#b34a3a', d: '#3a2412' };
const LIGHTHOUSE_LIT = { ...LIGHTHOUSE_PAL, L: '#ffe27a' };

const BAG = ['.ccc.', 'cCCCc', 'cCsCc', 'cCCCc', 'ccccc'];
const BAG_PAL = { c: '#a8321f', C: '#d9493a', s: '#e9b949' };

const WRECK = [
  '.......m........',
  '.......mss......',
  '......m.sSs.....',
  '......m..sS.....',
  '.....m...s......',
  'rrrrrm..........',
  'HHHHHHHHrr......',
  'hHHHHHHHHHrr....',
  '.hhHHkkHHHHHr...',
  '..hhhhkhhhhhh...',
];
const WRECK_PAL = { m: '#5a3a1e', s: '#e8dfc6', S: '#c9bf9f', r: '#a8743a', H: '#7a4a22', h: '#55331a', k: '#1f140c' };

const CAVE = ['..aaaaa..', '.arrrrra.', 'arKrKrKra', 'rKKKKKKKr', 'rKKKKKKKr', 'rKKKKKKKr'];
const CAVE_PAL = { a: '#a49c8c', r: '#5a544c', K: '#120d0b' };

const TOWER = [
  '..fff..',
  '..FFF..',
  'ppppppp',
  '.l...l.',
  '..l.l..',
  '...l...',
  '..l.l..',
  '.l...l.',
  '.l...l.',
  'l.....l',
];
const TOWER_PAL = { f: '#ff8a2a', F: '#5a3a1e', p: '#9a6a35', l: '#6b4220' };

const RAFT = ['...m....', '...mss..', '...msS..', 'LLLLLLLL', 'llllllll', 'LLLLLLLL'];
const RAFT_PAL = { m: '#5a3a1e', s: '#e8dfc6', S: '#c9bf9f', L: '#9a6a35', l: '#7a4e25' };

const MINI = ['.hhh.', '.sss.', 'rrrrr', '.rrr.', '.bbb.', '.b.b.'];
const MINI_PAL = { h: '#4a2f1c', s: '#f5c9a0', r: '#d9493a', b: '#34405e' };

function drawTree(ctx: Ctx, x: number, y: number, rad: number) {
  if (rad <= 2) {
    r(ctx, '#5a3a1e', x, y - 1, 1, 2);
    disc(ctx, '#1d4422', x + 1, y - 3, 2);
    disc(ctx, '#2f7330', x, y - 4, 2);
    r(ctx, '#4f9a42', x - 1, y - 5, 2, 1);
    return;
  }
  disc(ctx, '#173d1e', x + 1, y - rad + 1, rad);
  disc(ctx, '#2a6a2e', x, y - rad, rad);
  disc(ctx, '#3d8a3a', x - 1, y - rad - 1, rad - 1);
  r(ctx, '#5aa64a', x - 2, y - rad - 2, 2, 1);
  r(ctx, '#5aa64a', x - 1, y - rad - 3, 1, 1);
}

function drawPalm(ctx: Ctx, x: number, y: number, l: number) {
  ctx.globalAlpha = 0.25;
  r(ctx, '#14301a', x - 2 + l * 2, y, 6, 1);
  ctx.globalAlpha = 1;
  const trunk: [number, number][] = [
    [0, 0],
    [0, -1],
    [l, -2],
    [l, -3],
    [l, -4],
    [2 * l, -5],
  ];
  trunk.forEach(([dx, dy], k) => r(ctx, k % 2 ? '#7a4e25' : '#9a6a35', x + dx, y + dy));
  const cx = x + 2 * l;
  const cy = y - 6;
  const dark = '#2a7030';
  const leaf = '#3c9a3a';
  const lite = '#5cbf4a';
  const fronds: [number, number, string][] = [
    [-1, 0, leaf], [-2, 0, leaf], [-3, 1, leaf], [-4, 2, dark],
    [1, 0, leaf], [2, 0, leaf], [3, 1, leaf], [4, 2, dark],
    [-1, -1, lite], [-2, -2, leaf], [1, -1, lite], [2, -2, leaf],
    [0, -1, lite], [-2, 1, dark], [2, 1, dark],
  ];
  r(ctx, dark, cx, cy);
  for (const [dx, dy, c] of fronds) r(ctx, c, cx + dx, cy + dy);
  r(ctx, '#6b4a1e', cx - 1, cy + 1);
  r(ctx, '#6b4a1e', cx + 1, cy + 1);
}

function anchored(rows: readonly string[], x: number, y: number): [number, number] {
  return [x - Math.floor(rows[0].length / 2), y - rows.length + 1];
}

// ─────────────── 정적 층 ───────────────

let staticCache: { key: string; cv: HTMLCanvasElement } | null = null;

/** 이 깊이보다 얕은 바다는 물이 빠져 드러나 있다 (네 단계로 끊어 캐시가 자주 깨지지 않게) */
function tideThreshold(m: MapModel): number {
  const raw = (1 - (m.tide ?? 0.6)) * 3.2 - 0.6;
  return Math.round(raw * 4) / 4;
}

function drawFlats(ctx: Ctx, g: Geo, thr: number) {
  if (thr <= 0) return;
  for (const i of g.flats) {
    const d = g.depth[i];
    if (d >= thr) continue;
    const x = i % W;
    const y = (i / W) | 0;
    const hs = hash(x, y, 34);
    let col = d > thr - 0.6 ? '#b39b62' : hs > 0.92 ? '#d9c088' : (x + y) & 1 ? '#c6aa6c' : '#bfa266';
    if (hs < 0.015) col = '#f4f0e4'; // 조개껍데기
    else if (d > thr - 1.2 && hs > 0.85) col = '#8fd3c4'; // 남은 물웅덩이
    r(ctx, col, x, y);
  }
}

function staticLayer(g: Geo, m: MapModel): HTMLCanvasElement {
  const thr = tideThreshold(m);
  const key = [
    m.flip ? 1 : 0,
    PLACE_IDS.filter((p) => m.found[p]).join(','),
    m.frontier.join(','),
    [...m.facilities].sort().join(','),
    m.camp,
    m.rack ? 1 : 0,
    m.lamp ? 1 : 0,
    thr,
  ].join('|');
  if (staticCache?.key === key) return staticCache.cv;
  const [cv, ctx] = canvas(W, H);
  ctx.drawImage(terrainLayer(g), 0, 0);
  drawFlats(ctx, g, thr);
  drawTrails(ctx, g, m, thr);
  drawSprites(ctx, g, m);
  staticCache = { key, cv };
  return cv;
}

function trailColor(g: Geo, x: number, y: number, thr: number): string | null {
  if (x < 0 || y < 0 || x >= W || y >= H) return null;
  switch (g.biome[y * W + x]) {
    case SEA:
      return g.depth[y * W + x] < thr ? '#9c8250' : '#e8faf4';
    case SAND:
      return '#c09a5c';
    case ROCK:
      return '#c2b8a2';
    case JUNGLE:
      return '#7a5a34';
    case CLEAR:
      return null;
    default:
      return '#b8945a';
  }
}

function drawTrails(ctx: Ctx, g: Geo, m: MapModel, thr: number) {
  for (const tr of g.trails) {
    const ka = m.found[tr.a];
    const kb = m.found[tr.b];
    const known = ka && kb;
    const hint = !known && ((ka && m.frontier.includes(tr.b)) || (kb && m.frontier.includes(tr.a)));
    if (!known && !hint) continue;
    const pts = tr.pts;
    for (let k = 2; k < pts.length - 2; k++) {
      const [x, y] = pts[k];
      const col = trailColor(g, x, y, thr);
      if (!col) continue;
      const sea = g.biome[y * W + x] === SEA && g.depth[y * W + x] >= thr;
      if (known) {
        if (sea ? k % 3 !== 0 : k % 4 === 3) continue;
        r(ctx, col, x, y);
        if (!sea && k % 4 === 1) {
          ctx.globalAlpha = 0.35;
          r(ctx, '#3a2a1a', x, y + 1);
          ctx.globalAlpha = 1;
        }
      } else {
        if (k % 3 !== 0) continue;
        ctx.globalAlpha = 0.6;
        r(ctx, col, x, y);
        ctx.globalAlpha = 1;
      }
    }
  }
}

function drawSprites(ctx: Ctx, g: Geo, m: MapModel) {
  const sx = g.sx;
  const mirror = g.flip;
  const list: { y: number; draw: () => void }[] = [];
  const add = (y: number, draw: () => void) => list.push({ y, draw });

  for (const [x, y, rad] of g.trees) add(y, () => drawTree(ctx, x, y, rad));
  for (const [x, y, l] of g.palms) add(y, () => drawPalm(ctx, x, y, l));

  // 정글 한가운데 큰 나무
  const [jx, jy] = g.pos.jungle;
  add(jy + 2, () => {
    r(ctx, '#4a3018', jx, jy - 1, 2, 3);
    disc(ctx, '#173d1e', jx + 2, jy - 5, 5);
    disc(ctx, '#2a6a2e', jx + 1, jy - 6, 5);
    disc(ctx, '#3d8a3a', jx, jy - 7, 3);
    r(ctx, '#6cbf55', jx - 2, jy - 9, 2, 1);
  });

  // 산꼭대기 돌탑
  const [px, py] = g.pos.peak;
  add(py, () => paint(ctx, ['.s.', 'sSs', 'SSS'], { s: '#e6dfcf', S: '#a09786' }, px - 1, py - 4));

  // 동굴 입구
  const [cx, cy] = g.pos.cave;
  add(cy, () => {
    const [ox, oy] = anchored(CAVE, cx, cy);
    paint(ctx, CAVE, CAVE_PAL, ox, oy, mirror);
  });

  // 해변: 떠밀려 온 나무와 불가사리
  const [bx, by] = g.pos.beach;
  add(by, () => {
    r(ctx, '#8a6a48', bx - 4 * sx - (sx < 0 ? 4 : 0), by + 2, 5, 1);
    r(ctx, '#6b4f33', bx - 4 * sx - (sx < 0 ? 4 : 0), by + 3, 5, 1);
    r(ctx, '#ff7a5a', bx + 4 * sx, by - 1);
    r(ctx, '#ff7a5a', bx + 3 * sx, by);
    r(ctx, '#ff7a5a', bx + 5 * sx, by);
    r(ctx, '#e0583f', bx + 4 * sx, by);
    r(ctx, '#ff7a5a', bx + 4 * sx, by + 1);
  });

  // 난파선
  const [wx, wy] = g.pos.wreck;
  for (const [x, y] of g.reef) {
    add(y, () => {
      r(ctx, '#5a544c', x, y, 2, 2);
      r(ctx, '#9c9486', x, y);
    });
  }
  add(wy + 3, () => {
    const [ox, oy] = anchored(WRECK, wx, wy + 3);
    paint(ctx, WRECK, WRECK_PAL, ox, oy, mirror);
  });

  // 맹그로브: 물가에 얽힌 뿌리
  const [mx, my] = g.pos.mangrove;
  for (let k = 0; k < 9; k++) {
    const x = mx + Math.round((hash(k, 1, 28) - 0.5) * 24);
    const y = my + Math.round((hash(k, 2, 28) - 0.5) * 12);
    add(y + 2, () => {
      for (const d of [-2, 0, 2]) r(ctx, '#4a3524', x + d, y, 1, 2);
      r(ctx, '#6f9fa0', x - 3, y + 2, 7, 1);
      disc(ctx, '#1f5638', x, y - 2, 3);
      disc(ctx, '#3a8458', x - 1, y - 3, 2);
      r(ctx, '#7fc07a', x - 2, y - 4);
    });
  }

  // 폭포: 바위벽과 물줄기
  const [vx, vy] = g.pos.falls;
  add(vy + 3, () => {
    r(ctx, INK, vx - 6, vy - 8, 13, 10);
    r(ctx, '#6f6a60', vx - 5, vy - 7, 11, 8);
    r(ctx, '#948d80', vx - 5, vy - 7, 11, 1);
    r(ctx, '#7fc4dc', vx - 2, vy - 7, 5, 9);
    r(ctx, '#f3fbff', vx - 1, vy - 7, 2, 9);
    r(ctx, '#3f93a8', vx - 5, vy + 2, 12, 3);
    r(ctx, '#bfe6f3', vx - 3, vy + 1, 7, 2);
  });

  // 대나무숲
  const [zx, zy] = g.pos.bamboo;
  for (let k = 0; k < 16; k++) {
    const x = zx + Math.round((hash(k, 3, 28) - 0.5) * 20);
    const y = zy + Math.round((hash(k, 4, 28) - 0.5) * 13);
    const h = 5 + Math.floor(hash(k, 5, 28) * 4);
    add(y, () => {
      r(ctx, '#2f5a2a', x + 1, y - h, 1, h);
      r(ctx, k % 3 ? '#7fb350' : '#a7d36f', x, y - h, 1, h);
      r(ctx, '#8cc763', x - 1, y - h, 1, 1);
      r(ctx, '#8cc763', x + 2, y - h + 1, 1, 1);
    });
  }

  // 등대
  const [lx, ly] = g.pos.lighthouse;
  add(ly, () => {
    const [ox, oy] = anchored(LIGHTHOUSE, lx, ly);
    paint(ctx, LIGHTHOUSE, m.lamp ? LIGHTHOUSE_LIT : LIGHTHOUSE_PAL, ox, oy, mirror);
  });

  // 캠프
  const [kx, ky] = g.pos.camp;
  const f = new Set(m.facilities);
  add(ky, () => {
    if (m.camp === 'hut') {
      const [ox, oy] = anchored(HUT, kx, ky);
      paint(ctx, HUT, HUT_PAL, ox, oy, mirror);
    } else if (m.camp === 'shelter') {
      const [ox, oy] = anchored(TENT, kx, ky);
      paint(ctx, TENT, TENT_PAL, ox, oy, mirror);
    } else if (m.camp === 'lean_to') {
      const [ox, oy] = anchored(LEANTO, kx, ky);
      paint(ctx, LEANTO, LEANTO_PAL, ox, oy, mirror);
    } else {
      const [ox, oy] = anchored(BAG, kx, ky);
      paint(ctx, BAG, BAG_PAL, ox, oy, mirror);
      r(ctx, '#7a4e25', kx + 4 * sx - (sx < 0 ? 3 : 0), ky, 4, 1);
    }
  });
  if (f.has('campfire')) {
    const [fx, fy] = g.fire;
    add(fy, () => {
      for (const [dx, dy] of [[-2, 0], [2, 0], [-1, 1], [1, 1], [0, 1]] as const) r(ctx, '#7d766a', fx + dx, fy + dy);
      r(ctx, '#5a3a1e', fx - 1, fy, 3, 1);
    });
  }
  if (f.has('garden')) {
    const gx = kx - 12 * sx - 4;
    const gy = ky + 3;
    add(gy + 4, () => {
      r(ctx, '#6b4a2a', gx, gy, 8, 5);
      for (let x = 0; x < 8; x += 2) {
        r(ctx, '#5fb04a', gx + x, gy + 1);
        r(ctx, '#7fd060', gx + x + 1, gy + 3);
      }
    });
  }
  if (f.has('rain_catcher')) {
    const ax = kx - 7 * sx - 2;
    const ay = ky - 8;
    add(ay + 3, () => {
      r(ctx, '#5a3a1e', ax, ay, 1, 4);
      r(ctx, '#5a3a1e', ax + 4, ay, 1, 4);
      r(ctx, '#3a8fd0', ax, ay - 1, 5, 1);
      r(ctx, '#6cb6ea', ax + 1, ay, 3, 1);
    });
  }
  if (f.has('well')) {
    const ax = kx + 11 * sx - 2;
    const ay = ky - 6;
    add(ay + 2, () => paint(ctx, ['.ggg.', 'gwwwg', '.ggg.'], { g: '#8f877a', w: '#2a5a8a' }, ax, ay));
  }
  if (f.has('smoker')) {
    const ax = kx - 11 * sx - 2;
    const ay = ky - 4;
    add(ay + 3, () => {
      r(ctx, '#5a3a1e', ax, ay - 1, 1, 5);
      r(ctx, '#5a3a1e', ax + 4, ay - 1, 1, 5);
      r(ctx, '#5a3a1e', ax, ay - 1, 5, 1);
      r(ctx, '#d99a6a', ax + 1, ay, 1, 2);
      r(ctx, '#d99a6a', ax + 3, ay, 1, 2);
    });
  }
  if (f.has('stove')) {
    const ax = kx + 8 * sx - 2;
    const ay = ky + 1;
    add(ay + 3, () => paint(ctx, ['.kkk.', 'ggGgg', 'gkokg', 'gkokg'], { g: '#8f877a', G: '#b5ad9f', k: '#2b2220', o: '#f2762e' }, ax, ay));
  }
  if (f.has('bed')) {
    const ax = kx - 6 * sx - 3;
    const ay = ky + 3;
    add(ay + 2, () => paint(ctx, ['tt.....', 'llglglg', 'b.....b'], { t: '#f3e2bd', l: '#8fb862', g: '#5f9a4a', b: '#6b4220' }, ax, ay));
  }
  if (m.rack) {
    const ax = kx + 5 * sx - 3;
    const ay = ky + 5;
    add(ay + 4, () => paint(ctx, ['wwwwwww', 'w.s.r.w', 'w.s.r.w', 'w.....w'], { w: '#6b4220', s: '#c9d3d9', r: '#e8c06a' }, ax, ay));
  }
  if (f.has('fence')) {
    for (const [dx, dy] of [[-15, 5], [-11, 6], [-7, 7], [-3, 7], [1, 7], [5, 7], [9, 6], [13, 5]] as const) {
      add(ky + dy, () => {
        r(ctx, '#5a3a1e', kx + dx * sx, ky + dy - 2, 1, 3);
        r(ctx, '#8a6239', kx + dx * sx, ky + dy - 1, 4, 1);
      });
    }
  }
  if (f.has('fish_weir')) {
    add(my + 9, () => {
      for (let k = -4; k <= 4; k++) r(ctx, '#8f877a', mx + k * 2, my + 9 - Math.round((16 - k * k) / 8), 2, 1);
    });
  }
  if (f.has('storehouse')) {
    const ax = kx + 13 * sx - 3;
    const ay = ky + 2;
    add(ay + 4, () => paint(ctx, ['.rrrrr.', 'rrrrrrr', '.bbbbb.', '.bdbbb.', '.bbbbb.'], { r: '#6b4220', b: '#9a6a35', d: '#2e1c0e' }, ax, ay));
  }
  if (f.has('town_hall')) {
    add(ky - 11, () => {
      const [ox, oy] = anchored(HUT, kx + 1 * sx, ky - 11);
      paint(ctx, HUT, HALL_PAL, ox, oy, mirror);
    });
  }
  if (f.has('signal_tower')) {
    const ax = kx - 16 * sx;
    const ay = ky - 5;
    add(ay, () => {
      const [ox, oy] = anchored(TOWER, ax, ay);
      paint(ctx, TOWER, TOWER_PAL, ox, oy, mirror);
    });
  }
  if (f.has('raft')) {
    const ax = bx - 8 * sx;
    const ay = by + 10;
    add(ay, () => {
      const [ox, oy] = anchored(RAFT, ax, ay);
      paint(ctx, RAFT, RAFT_PAL, ox, oy, mirror);
    });
  }

  list.sort((a, b) => a.y - b.y);
  for (const it of list) it.draw();
}

// ─────────────── 움직이는 층 ───────────────

function seaLife(ctx: Ctx, g: Geo, m: MapModel, t: number) {
  const calm = m.weather === 'sunny' || m.weather === 'hot';
  const period = calm ? 18 : m.weather === 'storm' ? 60 : 34;
  for (const i of g.glints) {
    const ph = Math.floor(hash(i, 0, 11) * period);
    if ((t + ph) % period >= 2) continue;
    const x = i % W;
    const y = (i / W) | 0;
    r(ctx, '#e6f8ff', x, y, (t + ph) % period === 0 ? 2 : 1, 1);
  }
  const rough = m.weather === 'storm' ? 0.15 : m.weather === 'rain' ? 0.05 : 0;
  // 물때: 썰물이면 얕은 바다가 젖은 모래로 드러나고, 물보라 선이 바깥으로 물러난다
  const thr = tideThreshold(m);
  const edge = thr + 0.9;
  if (thr > 0) {
    for (const i of g.flats) {
      const d = g.depth[i];
      if (d < thr || d >= edge) continue;
      const x = i % W;
      const y = (i / W) | 0;
      if (Math.sin(t * 0.55 + x * 0.4 + y * 0.3 + hash(i, 0, 30) * 2) > 0.2 - rough) r(ctx, '#f0fcf8', x, y);
    }
  }
  for (const i of g.shore1) {
    if (g.depth[i] < edge) continue;
    const x = i % W;
    const y = (i / W) | 0;
    const v = Math.sin(t * 0.55 + x * 0.4 + y * 0.3 + hash(i, 0, 30) * 2);
    if (v > 0.35 - rough) r(ctx, '#f0fcf8', x, y);
  }
  for (const i of g.shore2) {
    if (g.depth[i] < edge) continue;
    const x = i % W;
    const y = (i / W) | 0;
    const v = Math.sin(t * 0.55 + x * 0.4 + y * 0.3 - 1.6 + hash(i, 0, 30) * 2);
    if (v > 0.78 - rough) r(ctx, '#c8f0ea', x, y);
  }
  for (const [x, y] of g.reef) {
    const k = (t + x) % 6;
    if (k < 3) r(ctx, '#f0fcf8', x - 1, y + 1);
    if (k > 2) r(ctx, '#f0fcf8', x + 2, y);
    if (k === 4) r(ctx, '#f0fcf8', x, y + 2, 2, 1);
  }
  // 난파선 뱃전에 부딪히는 물
  const [wx, wy] = g.pos.wreck;
  const k = t % 4;
  r(ctx, '#f0fcf8', wx - 8 + k, wy + 4, 2, 1);
  r(ctx, '#c8f0ea', wx + 2 - k, wy + 4, 2, 1);
  if (m.weather === 'storm') {
    for (let n = 0; n < 30; n++) {
      const x = Math.floor(hash(n, t, 32) * W);
      const y = Math.floor(hash(n, t, 33) * H);
      if (g.biome[y * W + x] === SEA && g.depth[y * W + x] > 4) r(ctx, '#dff3f8', x, y, 2, 1);
    }
  }
}

function smoke(ctx: Ctx, g: Geo, t: number, wind: number) {
  const [fx, fy] = g.fire;
  for (let k = 0; k < 5; k++) {
    const age = (t + k * 4) % 20;
    const y = fy - 4 - age * 0.7;
    const x = fx + Math.round(Math.sin((t + k * 4) * 0.35) * 1.2 + age * 0.18 * wind);
    ctx.globalAlpha = 0.6 * (1 - age / 20);
    r(ctx, '#dcdcdc', x, y, age > 8 ? 2 : 1, age > 8 ? 2 : 1);
  }
  ctx.globalAlpha = 1;
}

function flame(ctx: Ctx, g: Geo, t: number) {
  const [fx, fy] = g.fire;
  const f = t % 3;
  r(ctx, '#e8452a', fx - 1, fy - 1, 3, 1);
  if (f === 0) {
    r(ctx, '#ff8a2a', fx - 1, fy - 2);
    r(ctx, '#ffd34d', fx, fy - 2);
    r(ctx, '#ff8a2a', fx, fy - 3);
  } else if (f === 1) {
    r(ctx, '#ffd34d', fx, fy - 2);
    r(ctx, '#ff8a2a', fx + 1, fy - 2);
    r(ctx, '#ff8a2a', fx + 1, fy - 3);
  } else {
    r(ctx, '#ff8a2a', fx - 1, fy - 2, 3, 1);
    r(ctx, '#ffd34d', fx, fy - 2);
    r(ctx, '#ffd34d', fx, fy - 3);
    r(ctx, '#ff8a2a', fx, fy - 4);
  }
}

let fogCanvas: [HTMLCanvasElement, Ctx] | null = null;

function drawFog(ctx: Ctx, g: Geo, m: MapModel, t: number) {
  if (!fogCanvas) fogCanvas = canvas(W, H);
  const [fcv, fctx] = fogCanvas;
  const pass = (zones: PlaceId[], alpha: number) => {
    if (!zones.length) return;
    fctx.clearRect(0, 0, W, H);
    const puffs = zones.flatMap((z) => g.fog[z]);
    const at = (p: Puff): [number, number] => [
      Math.round(p.x + Math.sin(t * 0.07 + p.ph) * 1.6),
      Math.round(p.y + Math.cos(t * 0.05 + p.ph) * 0.8),
    ];
    for (const p of puffs) {
      const [x, y] = at(p);
      disc(fctx, '#9aa8b3', x + 1, y + 2, p.r);
    }
    for (const p of puffs) {
      const [x, y] = at(p);
      disc(fctx, '#dfe7ec', x, y, p.r);
    }
    for (const p of puffs) {
      const [x, y] = at(p);
      if (p.r > 3) disc(fctx, '#f6fafc', x - 1, y - 1, p.r - 3);
    }
    ctx.globalAlpha = alpha;
    ctx.drawImage(fcv, 0, 0);
    ctx.globalAlpha = 1;
  };
  const unknown = PLACE_IDS.filter((p) => !m.found[p]);
  pass(unknown.filter((p) => !m.frontier.includes(p)), 0.95);
  pass(unknown.filter((p) => m.frontier.includes(p)), 0.72);
}

function weatherLayer(ctx: Ctx, m: MapModel, t: number) {
  const w = m.weather;
  if (w === 'cloudy') {
    ctx.globalAlpha = 0.13;
    for (let i = 0; i < 4; i++) {
      const cx = ((hash(i, 5, 40) * (W + 80) + t * 0.6) % (W + 80)) - 40;
      const cy = hash(i, 6, 40) * H;
      disc(ctx, '#10202c', cx, cy, 14 + Math.floor(hash(i, 7, 40) * 10));
    }
    ctx.globalAlpha = 1;
  }
  if (w === 'rain' || w === 'storm') {
    ctx.globalAlpha = w === 'storm' ? 0.3 : 0.16;
    r(ctx, w === 'storm' ? '#1e2838' : '#3d4f66', 0, 0, W, H);
    ctx.globalAlpha = 0.7;
    const n = w === 'storm' ? 110 : 60;
    const sp = w === 'storm' ? 9 : 6;
    for (let i = 0; i < n; i++) {
      const x0 = hash(i, 1, 31) * (W + 40);
      const y0 = hash(i, 2, 31) * H;
      const x = ((((x0 - t * sp * 0.5) % (W + 40)) + W + 40) % (W + 40)) - 20;
      const y = (y0 + t * sp) % H;
      r(ctx, '#b8d4ee', x, y);
      r(ctx, '#b8d4ee', x - 1, y + 1);
      if (w === 'storm') r(ctx, '#b8d4ee', x - 2, y + 2);
    }
    ctx.globalAlpha = 1;
    if (w === 'storm' && t % 4 === 0 && hash(Math.floor(t / 4), 0, 41) > 0.85) {
      ctx.globalAlpha = 0.35;
      r(ctx, '#ffffff', 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }
  if (w === 'fog') {
    ctx.globalAlpha = 0.28;
    r(ctx, '#dfe6ea', 0, 0, W, H);
    for (let y = 0; y < H; y += 2) {
      ctx.globalAlpha = 0.08 + 0.08 * Math.sin(y * 0.18 + t * 0.12);
      r(ctx, '#eef2f4', 0, y, W, 2);
    }
    ctx.globalAlpha = 1;
  }
  if (w === 'hot') {
    ctx.globalAlpha = 0.08;
    r(ctx, '#ffb347', 0, 0, W, H);
    ctx.globalAlpha = 1;
  }
}

/** 시간대 빛: [분, 노을 색, 노을 세기, 밤 정도] */
const LIGHT: [number, string, number, number][] = [
  [0, '#ff8c7a', 0, 1],
  [330, '#ff8c7a', 0, 1],
  [375, '#ff8c7a', 0.22, 0.35],
  [430, '#ffc89a', 0.1, 0],
  [540, '#ffc89a', 0, 0],
  [960, '#ffb060', 0, 0],
  [1050, '#ffb060', 0.14, 0],
  [1110, '#ff7a3c', 0.24, 0.15],
  [1150, '#8a4a9a', 0.2, 0.6],
  [1200, '#8a4a9a', 0, 1],
  [1440, '#8a4a9a', 0, 1],
];

function lightAt(clock: number): { warm: string; a: number; night: number } {
  const c = ((clock % 1440) + 1440) % 1440;
  for (let k = 1; k < LIGHT.length; k++) {
    const [t1, c1, a1, n1] = LIGHT[k];
    const [t0, c0, a0, n0] = LIGHT[k - 1];
    if (c <= t1) {
      const u = (c - t0) / (t1 - t0 || 1);
      return { warm: mix(c0, c1, u), a: a0 + (a1 - a0) * u, night: n0 + (n1 - n0) * u };
    }
  }
  return { warm: '#000000', a: 0, night: 1 };
}

function applyLight(ctx: Ctx, clock: number): number {
  const { warm, a, night } = lightAt(clock);
  if (a > 0.005) {
    ctx.globalAlpha = a;
    r(ctx, warm, 0, 0, W, H);
    ctx.globalAlpha = 1;
  }
  if (night > 0.01) {
    ctx.globalCompositeOperation = 'multiply';
    r(ctx, mix('#ffffff', '#3a4a8a', night), 0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
  }
  return night;
}

/** 깨어난 산의 연기 */
function ashCloud(ctx: Ctx, g: Geo, t: number) {
  const [px, py] = g.pos.peak;
  r(ctx, '#ff7a2a', px - 1, py - 4, 3, 1);
  r(ctx, '#ffd84d', px, py - 4);
  for (let k = 0; k < 7; k++) {
    const age = (t + k * 5) % 35;
    ctx.globalAlpha = 0.75 * (1 - age / 35);
    disc(ctx, k % 2 ? '#4f4a52' : '#6b656e', px + Math.round(Math.sin((t + k * 5) * 0.2) * 2 + age * 0.25), py - 5 - Math.round(age * 0.5), 1 + Math.floor(age / 9));
  }
  ctx.globalAlpha = 1;
}

/** 등대의 빛기둥이 바다를 쓸고 지나간다 */
function beam(ctx: Ctx, g: Geo, night: number, t: number) {
  const [lx, ly] = g.pos.lighthouse;
  const ang = (t * 0.16) % (Math.PI * 2);
  ctx.globalCompositeOperation = 'lighter';
  for (let d = 3; d < 60; d++) {
    ctx.globalAlpha = 0.16 * night * (1 - d / 60);
    const w = 1 + Math.floor(d / 9);
    r(ctx, '#fff1c2', lx + Math.cos(ang) * d - w / 2, ly - 8 + Math.sin(ang) * d * 0.6, w, w);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function glow(ctx: Ctx, g: Geo, night: number, t: number) {
  const [fx, fy] = g.fire;
  const flick = t % 3 === 1 ? 1 : 0;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.07 * night;
  disc(ctx, '#ff8a3c', fx, fy - 1, 14 + flick);
  ctx.globalAlpha = 0.1 * night;
  disc(ctx, '#ff8a3c', fx, fy - 1, 9);
  ctx.globalAlpha = 0.14 * night;
  disc(ctx, '#ffb060', fx, fy - 1, 5);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function routePts(g: Geo, route: PlaceId[]): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 1; k < route.length; k++) {
    const a = route[k - 1];
    const b = route[k];
    const tr = g.trails.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
    if (!tr) continue;
    const pts = tr.a === a ? tr.pts : [...tr.pts].reverse();
    out.push(...(out.length ? pts.slice(1) : pts));
  }
  return out;
}

function drawRoute(ctx: Ctx, g: Geo, route: PlaceId[], t: number) {
  const pts = routePts(g, route);
  if (pts.length < 2) return;
  for (let k = 3; k < pts.length - 3; k++) {
    const [x, y] = pts[k];
    const phase = (((k - t) % 4) + 4) % 4;
    if (phase === 0) {
      r(ctx, INK, x - 1, y - 1, 4, 4);
      r(ctx, '#ffe14d', x, y, 2, 2);
    } else if (phase === 2) r(ctx, '#fff3b0', x, y);
  }
  // 도착 깃발
  const [ex, ey] = g.pos[route[route.length - 1]];
  const wave = t % 2;
  r(ctx, INK, ex, ey - 9, 1, 8);
  r(ctx, '#ff5a3c', ex + 1, ey - 9, 4, 1);
  r(ctx, '#ff5a3c', ex + 1, ey - 8, 3 + wave, 1);
  r(ctx, '#c9361f', ex + 1, ey - 7, 2, 1);
}

/** 오늘 걸은 길 위의 발자국: 왼발·오른발이 번갈아 찍힌다 */
function drawFootprints(ctx: Ctx, g: Geo, walked: [PlaceId, PlaceId][]) {
  const seen = new Set<string>();
  ctx.globalAlpha = 0.9;
  for (const [a, b] of walked) {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const pts = routePts(g, [a, b]);
    for (let k = 3; k < pts.length - 3; k += 3) {
      const [x, y] = pts[k];
      const [nx, ny] = pts[Math.min(pts.length - 1, k + 1)];
      // 진행 방향에 수직으로 좌우를 번갈아
      const dx = nx - x;
      const dy = ny - y;
      const side = (k / 3) % 2 === 0 ? 1 : -1;
      const ox = Math.round(-dy * side);
      const oy = Math.round(dx * side);
      r(ctx, '#5a3f28', x + ox, y + oy, 1, 1);
      r(ctx, '#5a3f28', x + ox + (dx > 0 ? 1 : dx < 0 ? -1 : 0), y + oy + (dy > 0 ? 1 : dy < 0 ? -1 : 0), 1, 1);
    }
  }
  ctx.globalAlpha = 1;
}

function drawMarker(ctx: Ctx, g: Geo, here: PlaceId, t: number) {
  const [px, py] = g.pos[here];
  const ox = here === 'camp' ? 4 * g.sx : here === 'wreck' ? 6 * g.sx : 0;
  const x = px + ox;
  const y = py + 3;
  // 맥박 치는 고리
  const rx = 5 + (t % 6 < 3 ? 0 : 1);
  const ry = Math.max(2, Math.round(rx * 0.5));
  ctx.globalAlpha = 0.9;
  for (let a = 0; a < 28; a++) {
    const ang = (a / 28) * Math.PI * 2;
    r(ctx, a % 2 ? '#ffe14d' : '#fffbe6', x + Math.round(Math.cos(ang) * rx), y + Math.round(Math.sin(ang) * ry));
  }
  ctx.globalAlpha = 0.35;
  r(ctx, '#000000', x - 2, y, 5, 1);
  ctx.globalAlpha = 1;
  const bob = t % 4 < 2 ? 0 : -1;
  paint(ctx, MINI, MINI_PAL, x - 2, y - MINI.length + bob, g.flip);
}

// ─────────────── 그리기 ───────────────

export function drawIslandMap(ctx: Ctx, m: MapModel, t: number): void {
  const g = geo(m.flip);
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(staticLayer(g, m), 0, 0);
  seaLife(ctx, g, m, t);
  if (m.walked?.length) drawFootprints(ctx, g, m.walked);
  const fire = m.facilities.includes('campfire');
  if (fire) smoke(ctx, g, t, m.weather === 'storm' ? 3 : 1);
  if (m.volcano) ashCloud(ctx, g, t);
  drawFog(ctx, g, m, t);
  weatherLayer(ctx, m, t);
  const night = applyLight(ctx, m.clock);
  if (fire) {
    if (night > 0.05) glow(ctx, g, night, t);
    flame(ctx, g, t);
  }
  if (m.lamp && night > 0.1) beam(ctx, g, night, t);
  if (m.route && m.route.length > 1) drawRoute(ctx, g, m.route, t);
  drawMarker(ctx, g, m.here, t);
}

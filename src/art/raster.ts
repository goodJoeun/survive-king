/**
 * 고해상도 도트 원화용 그리기 도구. DOM 없이 픽셀 버퍼에 찍는다 (표지·인물).
 * 곡선과 음영을 계산하지만 가장자리는 늘 딱 떨어지는 1px 이고, 색은 정해진 단계(램프)에서만 고른다.
 */
export type Pt = readonly [x: number, y: number];
/** v: 밝기 0(그늘)~1(빛) */
export type Mat = (v: number, x: number, y: number) => number;

export const rgb = (hex: string): number => parseInt(hex.slice(1), 16);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** 0~1 의 점묘 무늬 */
export const bayer = (x: number, y: number) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

/** 어두운 색부터 밝은 색까지. dither 가 클수록 단계 사이를 점으로 섞는다 */
export function ramp(colors: readonly string[], dither = 0.35): Mat {
  const c = colors.map(rgb);
  return (v, x, y) => c[clamp(Math.floor(v * c.length + (bayer(x, y) - 0.5) * dither), 0, c.length - 1)];
}

export function mix(a: number, b: number, k: number): number {
  const m = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k) << s;
  return m(16) | m(8) | m(0);
}

export function hash(x: number, y: number, k = 0): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** 부드러운 무작위 무늬 0~1 */
export function noise(x: number, y: number, k = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), w = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, k), b = hash(ix + 1, iy, k), c = hash(ix, iy + 1, k), d = hash(ix + 1, iy + 1, k);
  return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
}
export const fbm = (x: number, y: number, k = 0) => noise(x, y, k) * 0.55 + noise(x * 2.1, y * 2.1, k + 1) * 0.29 + noise(x * 4.3, y * 4.3, k + 2) * 0.16;

/** 점들을 지나는 부드러운 닫힌 곡선 */
export function curve(pts: readonly Pt[], closed = true, step = 8): Pt[] {
  const n = pts.length;
  const at = (i: number) => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]);
  const out: Pt[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let j = 0; j < step; j++) {
      const t = j / step, t2 = t * t, t3 = t2 * t;
      const f = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}
export function oval(cx: number, cy: number, rx: number, ry = rx, turn = 0): Pt[] {
  const out: Pt[] = [];
  const n = Math.max(16, Math.ceil((rx + ry) * 2));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    out.push([cx + x * Math.cos(turn) - y * Math.sin(turn), cy + x * Math.sin(turn) + y * Math.cos(turn)]);
  }
  return out;
}
export const box = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

/** 빛은 오른쪽 위에서 */
const LX = 0.62;
const LY = -0.78;

interface Opts {
  /** 밝기를 직접 정한다 */
  v?: number | ((x: number, y: number) => number);
  /** 이미 칠해진 곳에만 */
  clip?: boolean;
  /** 음영의 세기 */
  k?: number;
}

export class Raster {
  readonly px: Int32Array;
  /** 칠해진 범위. 겹을 얹고 먹선을 두를 때 여기만 본다 */
  private x0 = Infinity;
  private x1 = -1;
  private y0 = Infinity;
  private y1 = -1;
  /** 다시 쓰는 빈 겹 */
  private spare: Raster | null = null;
  constructor(readonly w: number, readonly h: number) {
    this.px = new Int32Array(w * h).fill(-1);
  }
  get(x: number, y: number): number {
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? -1 : this.px[y * this.w + x];
  }
  set(x: number, y: number, c: number, clip = false): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || c < 0) return;
    const i = y * this.w + x;
    if (clip && this.px[i] < 0) return;
    this.px[i] = c;
    if (x < this.x0) this.x0 = x;
    if (x > this.x1) this.x1 = x;
    if (y < this.y0) this.y0 = y;
    if (y > this.y1) this.y1 = y;
  }
  private layer(): Raster {
    const l = this.spare ?? new Raster(this.w, this.h);
    this.spare = null;
    return l;
  }
  private release(l: Raster): void {
    for (let y = l.y0; y <= l.y1; y++) l.px.fill(-1, y * l.w + l.x0, y * l.w + l.x1 + 1);
    l.x0 = l.y0 = Infinity;
    l.x1 = l.y1 = -1;
    this.spare = l;
  }
  /** 다각형을 칠한다. 밝기를 안 정하면 둥근 덩어리처럼 음영을 넣는다 */
  poly(pts: readonly Pt[], mat: Mat | string, o: Opts = {}): this {
    const m: Mat = typeof mat === 'string' ? ((c) => () => c)(rgb(mat)) : mat;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.max(1, (x1 - x0) / 2), ry = Math.max(1, (y1 - y0) / 2), k = o.k ?? 0.42;
    const v = typeof o.v === 'number' ? ((n) => () => n)(o.v) : o.v ?? ((x: number, y: number) => 0.54 + k * (((x - cx) / rx) * LX + ((y - cy) / ry) * LY));
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(this.h - 1, Math.ceil(y1)); y++) {
      const yc = y + 0.5;
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= yc) !== (b[1] <= yc)) xs.push(a[0] + ((yc - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
      }
      xs.sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i += 2)
        for (let x = Math.max(0, Math.ceil(xs[i] - 0.5)); x < Math.min(this.w, xs[i + 1] - 0.5 + 1e-9); x++) this.set(x, y, m(v(x, y), x, y), o.clip);
    }
    return this;
  }
  blob(pts: readonly Pt[], mat: Mat | string, o?: Opts): this {
    return this.poly(curve(pts), mat, o);
  }
  /** 팔다리처럼 굵기가 변하는 둥근 막대 [x, y, 반지름] */
  limb(pts: readonly (readonly [number, number, number])[], mat: Mat | string, o: Opts = {}): this {
    const m: Mat = typeof mat === 'string' ? ((c) => () => c)(rgb(mat)) : mat;
    const R = Math.max(...pts.map((p) => p[2])) + 1;
    const x0 = Math.floor(Math.min(...pts.map((p) => p[0])) - R), x1 = Math.ceil(Math.max(...pts.map((p) => p[0])) + R);
    const y0 = Math.floor(Math.min(...pts.map((p) => p[1])) - R), y1 = Math.ceil(Math.max(...pts.map((p) => p[1])) + R);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      let best = Infinity, nx = 0, ny = 0;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, ay, ar] = pts[i], [bx, by, br] = pts[i + 1];
        const dx = bx - ax, dy = by - ay;
        const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
        const r = ar + (br - ar) * t, ex = px - ax - dx * t, ey = py - ay - dy * t;
        const d = Math.hypot(ex, ey) / r;
        if (d < best) { best = d; nx = ex / r; ny = ey / r; }
      }
      if (best > 1) continue;
      const v = typeof o.v === 'number' ? o.v : o.v ? o.v(x, y) : 0.52 + (o.k ?? 0.46) * (nx * LX + ny * LY);
      this.set(x, y, m(v, x, y), o.clip);
    }
    return this;
  }
  /** 1px 선 */
  line(pts: readonly Pt[], color: string | number, clip = true): this {
    const c = typeof color === 'string' ? rgb(color) : color;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay))));
      for (let j = 0; j <= n; j++) this.set(Math.round(ax + ((bx - ax) * j) / n), Math.round(ay + ((by - ay) * j) / n), c, clip);
    }
    return this;
  }
  rect(x: number, y: number, w: number, h: number, color: string, clip = false): this {
    const c = rgb(color);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c, clip);
    return this;
  }
  /** 글자 한 자가 도트 하나 */
  stamp(rows: readonly string[], pal: Record<string, string>, x: number, y: number, flip = false): this {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const c = pal[row[flip ? row.length - 1 - i : i]];
        if (c) this.set(x + i, y + j, rgb(c));
      }
    });
    return this;
  }
  /** 빈 곳과 맞닿은 둘레에 먹선. 이웃한 색을 어둡게 물들여 딱딱하지 않게 */
  outline(ink = '#24161c', tint = 0.3): this {
    const k = rgb(ink);
    const add: number[] = [];
    for (let y = Math.max(0, this.y0 - 1); y <= Math.min(this.h - 1, this.y1 + 1); y++) for (let x = Math.max(0, this.x0 - 1); x <= Math.min(this.w - 1, this.x1 + 1); x++) {
      if (this.px[y * this.w + x] >= 0) continue;
      const n = Math.max(this.get(x + 1, y), this.get(x - 1, y), this.get(x, y + 1), this.get(x, y - 1));
      if (n >= 0) add.push(x, y, mix(k, n, tint));
    }
    for (let i = 0; i < add.length; i += 3) this.set(add[i], add[i + 1], add[i + 2]);
    return this;
  }
  /** 새 겹에 그리고 먹선을 둘러 얹는다 */
  part(draw: (r: Raster) => void, tint = 0.3): this {
    const layer = this.layer();
    draw(layer);
    layer.outline('#24161c', tint);
    this.blit(layer, 0, 0);
    this.release(layer);
    return this;
  }
  blit(src: Raster, x: number, y: number, flip = false): this {
    for (let j = src.y0; j <= src.y1; j++) for (let i = src.x0; i <= src.x1; i++) {
      const c = src.px[j * src.w + i];
      if (c >= 0) this.set(x + (flip ? src.w - 1 - i : i), y + j, c);
    }
    return this;
  }
  /** 이미 있는 색에 색을 섞는다 (그림자·물든 빛) */
  tint(pts: readonly Pt[], color: string, k: number): this {
    const c = rgb(color);
    const mask = this.layer();
    mask.poly(pts, '#000000');
    for (let y = mask.y0; y <= mask.y1; y++) for (let x = mask.x0; x <= mask.x1; x++) {
      const i = y * this.w + x;
      if (mask.px[i] >= 0 && this.px[i] >= 0) this.px[i] = mix(this.px[i], c, k);
    }
    this.release(mask);
    return this;
  }
  clone(): Raster {
    const r = new Raster(this.w, this.h);
    r.px.set(this.px);
    r.x0 = this.x0; r.x1 = this.x1; r.y0 = this.y0; r.y1 = this.y1;
    return r;
  }
  /** 바탕과 달라진 곳만 떼어 낸다 */
  minus(base: Raster): Raster {
    const r = new Raster(this.w, this.h);
    for (let i = 0; i < this.px.length; i++) if (this.px[i] !== base.px[i]) r.set(i % this.w, Math.floor(i / this.w), this.px[i]);
    return r;
  }
  /** 캔버스에 옮길 RGBA */
  rgba(): Uint8ClampedArray<ArrayBuffer> {
    const out = new Uint8ClampedArray(this.px.length * 4);
    for (let i = 0; i < this.px.length; i++) {
      const c = this.px[i];
      if (c < 0) continue;
      out[i * 4] = c >> 16;
      out[i * 4 + 1] = (c >> 8) & 255;
      out[i * 4 + 2] = c & 255;
      out[i * 4 + 3] = 255;
    }
    return out;
  }
}

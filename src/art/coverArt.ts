/**
 * 표지 원화 512×416. 하늘·섬·앞 해변·준비물을 한 번 그려 두고(static), 물결·눈·넥타이·연기만 매 장 덧그린다.
 * 캔버스 없이 픽셀 버퍼에 찍으므로 테스트에서도 같은 그림을 검사한다.
 */
import { CAST, characterAt, poseOf } from './heroArt';
import { bayer, box, curve, fbm, hash, type Mat, mix, noise, oval, type Pt, ramp, Raster } from './raster';

export const COVER_W = 512;
export const COVER_H = 416;
const W = COVER_W;
const H = COVER_H;
/** 수평선 */
const SEA = 172;
const SUN = { x: 414, y: 66 };

const SKY = ramp(['#fbe9bd', '#f6eac4', '#e6eccd', '#d0e8d3', '#b4e0d6', '#98d5d7', '#7cc7d4', '#65b7cd', '#52a5c3'], 1);
const WATER = ramp(['#123f5a', '#174c68', '#1c5c77', '#237086', '#2c8594', '#3d9ba0', '#57b3ab', '#7ccbb8', '#a6dfc6', '#cdeed6'], 1);
const SAND = ramp(['#a87f52', '#c09763', '#d4ae77', '#e3c48e', '#efd7a6', '#f8e6c0', '#fff3d8'], 0.9);
const ROCK = ramp(['#2c3f45', '#3c5154', '#506765', '#6b8279', '#8c9f8c', '#b0bda0', '#d0d6b6'], 0.7);
const HILL = ramp(['#143232', '#1c4238', '#27553f', '#376a47', '#4d8250', '#6b9a58', '#91b368'], 0.7);
const LEAF = ramp(['#0f2b2a', '#173d33', '#22523a', '#336a40', '#4b8447', '#6da150', '#98be63', '#c3d982'], 0.35);
const TRUNK = ramp(['#2f1d18', '#4a2f22', '#6b472e', '#8d623d', '#b08350', '#cfa56d'], 0.4);
const INK = '#24161c';

// ─────────────── 하늘 ───────────────

function sky(r: Raster) {
  for (let y = 0; y < SEA + 2; y++) for (let x = 0; x < W; x++) {
    const d = Math.hypot(x - SUN.x, (y - SUN.y) * 1.15);
    // 해에 가까울수록 하늘이 따뜻해진다
    const halo = Math.max(0, 1 - d / 190);
    r.set(x, y, SKY((1 - y / SEA) * (1 - halo * halo * 0.95), x, y));
  }
  r.poly(oval(SUN.x, SUN.y, 27), ramp(['#ffd873', '#ffe08a', '#ffeba8', '#fff6d0'], 0.8), { v: (x, y) => 1 - Math.hypot(x - SUN.x - 3, y - SUN.y + 4) / 30 });
  cloud(r, 92, 76, 1.15, 3);
  cloud(r, 300, 92, 0.8, 8);
  cloud(r, 474, 124, 0.95, 5);
  cloud(r, 196, 136, 0.55, 12);
  cloud(r, 18, 140, 0.7, 21);
  for (const [x, y, s] of [[214, 44, 1], [240, 56, 0.8], [196, 62, 0.7], [352, 118, 0.6]] as const) {
    const w = Math.round(8 * s);
    r.line([[x - w, y - 3], [x - w / 2, y - 4], [x, y], [x + w / 2, y - 4], [x + w, y - 3]], '#3b6a78', false);
    r.line([[x - w / 2, y - 3], [x, y + 1], [x + w / 2, y - 3]], '#3b6a78', false);
  }
}

function cloud(r: Raster, cx: number, base: number, k: number, seed: number) {
  const m = ramp(['#a9cfd6', '#c4e0dc', '#dfeee2', '#f3f5e6', '#fffdf0'], 0.55);
  const puffs: [number, number, number][] = [];
  for (let i = 0; i < 9; i++) {
    const t = (i / 8 - 0.5) * 2;
    puffs.push([cx + t * 46 * k, base - 5 * k - hash(i, seed) * 6 * k, (9 + (1 - t * t) * 12 * (0.6 + hash(i, seed, 2) * 0.6)) * k]);
  }
  puffs.push([cx - 8 * k, base - 18 * k, 15 * k], [cx + 14 * k, base - 14 * k, 13 * k]);
  for (let y = Math.floor(base - 46 * k); y < base; y++) for (let x = Math.floor(cx - 66 * k); x < cx + 66 * k; x++) {
    let best = -1;
    for (const [px, py, s] of puffs) {
      const dx = (x - px) / s, dy = (y - py) / s;
      if (dx * dx + dy * dy > 1) continue;
      best = Math.max(best, 0.66 + dx * 0.24 - dy * 0.36);
    }
    if (best < 0) continue;
    r.set(x, y, m(Math.min(0.99, best - Math.max(0, (y - base + 9 * k) / (9 * k)) * 0.42), x, y));
  }
}

// ─────────────── 바다 ───────────────

/** 앞 해변의 물가 */
const shoreY = (x: number) => 306 + Math.sin(x / 61 + 0.6) * 7 + Math.sin(x / 23) * 2.4 - (x / W) * 12;
/** 섬 둘레의 얕은 물 (1 이면 섬 가운데) */
const reef = (x: number, y: number) => 1 - Math.hypot((x - 258) / 218, (y - 228) / 52) + (fbm(x / 30, y / 12, 41) - 0.5) * 0.28;

function sea(r: Raster) {
  for (let y = SEA; y < 330; y++) for (let x = 0; x < W; x++) {
    const depth = (y - SEA) / 140;
    let v = 0.1 + depth * 0.3 + (fbm(x / 34, y / 5, 31) - 0.5) * 0.16;
    const near = reef(x, y);
    if (near > 0) v += Math.min(0.5, near * 0.95);
    const s = shoreY(x) - y;
    if (s < 34) v += ((34 - s) / 34) * 0.46;
    // 해가 비치는 길
    const glit = Math.max(0, 1 - Math.abs(x - SUN.x) / (26 + depth * 70));
    v += glit * 0.22 * (0.5 + noise(x / 7, y / 1.6, 33));
    r.set(x, y, WATER(v, x, y));
  }
  r.line([[0, SEA], [W, SEA]], '#4f8fa3', false);
  r.line([[0, SEA + 1], [W, SEA + 1]], '#2d6c86', false);
  // 잔물결
  for (let i = 0; i < 210; i++) {
    const y = SEA + 4 + Math.floor(Math.pow(hash(i, 1, 51), 1.4) * 126);
    const x = Math.floor(hash(i, 2, 51) * W);
    if (reef(x, y) > 0.52 || y > shoreY(x) - 6) continue;
    const len = 3 + Math.floor(hash(i, 3, 51) * (5 + (y - SEA) / 9));
    for (let k = 0; k < len; k++) {
      const c = r.get(x + k, y);
      if (c >= 0) r.set(x + k, y, mix(c, 0xd8f2e2, 0.34));
      const d = r.get(x + k + 1, y + 1);
      if (d >= 0) r.set(x + k + 1, y + 1, mix(d, 0x0e3a55, 0.22));
    }
  }
}

// ─────────────── 섬 ───────────────

function island(r: Raster) {
  // 산
  const ridge = curve([[96, 226], [120, 206], [150, 176], [176, 146], [196, 116], [214, 92], [230, 78], [242, 73], [256, 80], [266, 78], [280, 94], [300, 120], [322, 148], [352, 176], [392, 204], [424, 226]], false, 6);
  const slope = (x: number, y: number) => {
    const t = (x - 246 + (fbm(x / 20, y / 20, 61) - 0.5) * 26) / (26 + (y - 70) * 0.9);
    const g = Math.sin(t * 8.5 + 0.8 + fbm(x / 26, y / 34, 62) * 3.4);
    return 0.5 + g * 0.2 + t * 0.2 + (fbm(x / 6, y / 8, 63) - 0.5) * 0.24;
  };
  r.poly([...ridge, [424, 232], [96, 232]], (v, x, y) => {
    const tree = 130 + (fbm(x / 15, y / 30, 64) - 0.5) * 46 + Math.abs(x - 246) * 0.12;
    return (y < tree ? ROCK : HILL)(v, x, y);
  }, { v: slope });
  // 꼭대기 빛받이
  for (let i = 0; i + 1 < ridge.length; i++) if (ridge[i][0] > 246 && ridge[i][0] < 330) r.line([ridge[i], ridge[i + 1]], '#dfe2c0');
  // 산허리의 안개
  for (let y = 150; y < 206; y++) for (let x = 90; x < 430; x++) {
    const n = fbm(x / 46, y / 11, 66) - 0.52 - Math.abs(y - 176) / 120;
    if (n > 0 && n * 4 > bayer(x, y)) { const c = r.get(x, y); r.set(x, y, mix(c, 0xd6ead8, 0.2)); }
  }
  // 모래섬
  const beach: Pt[] = [[52, 238], [86, 224], [140, 217], [250, 213], [360, 217], [430, 226], [462, 240], [440, 253], [380, 262], [280, 268], [170, 266], [90, 256]];
  r.blob(beach.map(([x, y]) => [x, y + 4] as Pt), '#8fd0ba');
  r.blob(beach, SAND, { v: (x, y) => 0.5 + (y - 236) / 80 + (fbm(x / 16, y / 6, 71) - 0.5) * 0.34 + ((x - 258) / 220) * 0.1 });
  // 물가의 흰 거품
  for (let y = 216; y < 280; y++) for (let x = 30; x < 490; x++) {
    const here = r.get(x, y), up = r.get(x, y - 3);
    if (here >= 0 && up >= 0 && (here & 255) > ((here >> 16) & 255) - 18 && ((up >> 16) & 255) > 190 && (up & 255) < 205 && y > 226 && hash(x >> 2, y >> 1, 72) > 0.22) r.set(x, y, 0xf2fbee);
  }
  // 밀림: 뒤에서 앞으로 잎 덩어리를 포갠다
  const clumps: [number, number, number][] = [];
  for (let i = 0; i < 260; i++) {
    const t = hash(i, 1, 81) * 2 - 1;
    const x = 254 + t * (t < 0 ? 150 : 164);
    const top = 190 + Math.pow(Math.abs(t), 1.6) * 24;
    clumps.push([x, top + hash(i, 2, 81) * (234 - top) * (1 - Math.abs(t) * 0.25), 5 + hash(i, 3, 81) * 7]);
  }
  clumps.sort((a, b) => a[1] - b[1]);
  for (const [x, y, s] of clumps) foliage(r, x, y - s, s, (y - 190) / 60);
  for (const [x, y, h, lean] of [[112, 240, 54, -9], [128, 242, 42, 7], [402, 240, 56, 10], [380, 243, 44, -7], [196, 244, 40, -6], [340, 244, 40, 6]] as const) smallPalm(r, x, y, h, lean);
  camp(r);
}

function foliage(r: Raster, cx: number, cy: number, s: number, near: number) {
  for (let y = Math.floor(cy - s); y <= cy + s; y++) for (let x = Math.floor(cx - s * 1.25); x <= cx + s * 1.25; x++) {
    const dx = (x - cx) / (s * 1.2), dy = (y - cy) / s;
    if (dx * dx + dy * dy > 0.82 + hash(x, y, 83) * 0.3) continue;
    r.set(x, y, LEAF(0.34 + dx * 0.2 - dy * 0.3 + (hash(x >> 1, y, 84) - 0.5) * 0.3 + near * 0.06, x, y));
  }
}

function smallPalm(r: Raster, x: number, y: number, h: number, lean: number) {
  const tx = x + lean, ty = y - h;
  r.part((l) => {
    l.limb([[x, y, 2], [x + lean * 0.2, y - h * 0.5, 1.7], [tx, ty, 1.4]], TRUNK);
    for (let i = 3; i < h; i += 4) l.set(Math.round(x + lean * Math.pow(i / h, 1.6)), y - i, 0x4a2f22, true);
  }, 0.5);
  r.part((l) => {
    for (const [a, len, drop] of [[-2.9, 19, 13], [-2.4, 20, 7], [-1.9, 15, 2], [-1.2, 15, 2], [-0.75, 20, 7], [-0.2, 19, 13]] as const) {
      const pts: [number, number, number][] = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        pts.push([tx + Math.cos(a) * len * t, ty + Math.sin(a) * len * 0.55 * t + drop * t * t, 2.4 * (1 - t) + 0.5]);
      }
      l.limb(pts, LEAF, { v: (px, py) => 0.66 + ((px - tx) / 20) * 0.2 - ((py - ty) / 12) * 0.24 + (hash(px, py, 85) - 0.5) * 0.2 });
    }
  }, 0.45);
  r.rect(tx - 1, ty + 1, 2, 2, '#7a4a2a');
}

function camp(r: Raster) {
  // 손님을 기다리는 작은 천막
  r.part((l) => {
    l.poly([[284, 250], [304, 221], [320, 252]], ramp(['#7a4526', '#a0622f', '#c5853f', '#dda456'], 0.3), { v: (x) => 0.2 + ((x - 284) / 36) * 0.5 });
    l.poly([[304, 221], [334, 224], [350, 250], [320, 252]], ramp(['#b87a2e', '#d99c3c', '#efbf58', '#fbdc88'], 0.4), { v: (x, y) => 0.5 + ((x - 304) / 46) * 0.4 - ((y - 221) / 30) * 0.25 });
    l.poly([[296, 252], [304, 232], [312, 252]], '#3a2018');
    l.line([[304, 221], [320, 252]], '#fbdc88').line([[304, 221], [334, 224]], '#fff0b8');
    l.line([[326, 230], [336, 250]], '#d99c3c');
  }, 0.35);
  r.line([[350, 250], [357, 255]], '#8d623d', false).line([[284, 250], [277, 255]], '#8d623d', false);
  // 모닥불
  for (const [x, y] of [[258, 256], [262, 258], [267, 258], [271, 256]]) r.rect(x, y, 4, 2, '#6b6862').rect(x, y, 3, 1, '#a09c90');
  r.line([[260, 256], [270, 252]], '#4a2f22', false).line([[260, 252], [270, 256]], '#6b472e', false);
}

// ─────────────── 앞 해변 ───────────────

function foreground(r: Raster) {
  for (let x = 0; x < W; x++) {
    const s = shoreY(x);
    for (let y = Math.floor(s); y < H; y++) {
      const d = y - s;
      if (d < 3 + noise(x / 9, 3, 91) * 5) { r.set(x, y, hash(x, y, 92) > 0.16 ? 0xf4fbf0 : 0xcfeedd); continue; }
      if (d < 13) { r.set(x, y, WATERY(0.3 + d / 17 + (fbm(x / 10, y / 4, 93) - 0.5) * 0.5, x, y)); continue; }
      let v = 0.8 - ((y - 320) / 96) * 0.3 + (fbm(x / 26, y / 9, 94) - 0.5) * 0.34 + (x / W - 0.5) * 0.1;
      // 바람결 무늬
      v += Math.sin(y / 2.6 + fbm(x / 40, y / 20, 95) * 9) * 0.035 * Math.min(1, d / 40);
      if (y > 384) v -= ((y - 384) / 32) * 0.16;
      r.set(x, y, SAND(v, x, y));
    }
  }
  for (let i = 0; i < 260; i++) {
    const x = Math.floor(hash(i, 1, 96) * W), y = 326 + Math.floor(hash(i, 2, 96) * 88);
    r.set(x, y, hash(i, 3, 96) > 0.5 ? 0xfff6de : 0xb58d5c);
  }
  // 발자국
  for (let i = 0; i < 6; i++) {
    const x = 452 - i * 11 + (i % 2) * 5, y = 336 + i * 11;
    r.tint(oval(x, y, 4, 2.4, 0.5), '#a87f52', 0.34);
  }
}
const WATERY: Mat = ramp(['#a8d8c0', '#c2d6b0', '#cdbd92', '#d4b585', '#dcbf8e', '#e6cb9a'], 0.8);

function bigPalm(r: Raster) {
  const bx = 38, by = 358, tx = 70, ty = 150;
  r.tint(oval(62, 360, 48, 7), '#7a5636', 0.36);
  r.part((l) => {
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      pts.push([bx + (tx - bx) * Math.pow(t, 1.7) - Math.sin(t * Math.PI) * 9, by + (ty - by) * t, 11.5 - t * 5.5 + (i === 0 ? 3 : 0)]);
    }
    l.limb(pts, TRUNK, { k: 0.5 });
    // 마디
    for (let y = by - 6; y > ty + 4; y -= 9) {
      const row: number[] = [];
      for (let x = 0; x < 120; x++) if (l.get(x, y) >= 0) row.push(x);
      for (const x of row) {
        const bow = Math.round(Math.sin(((x - row[0]) / Math.max(1, row.length - 1)) * Math.PI) * 2.4);
        l.set(x, y + bow, 0x3a241b, true);
        if (x > row[0] + row.length * 0.5) l.set(x, y + bow + 1, 0xcfa56d, true);
      }
    }
    for (let i = 0; i < 160; i++) { const x = Math.floor(hash(i, 1, 101) * 110), y = 150 + Math.floor(hash(i, 2, 101) * 210); if (l.get(x, y) >= 0 && l.get(x, y) !== 0x3a241b) l.set(x, y, mix(l.get(x, y), 0x2f1d18, 0.3)); }
  });
  const fronds: [angle: number, len: number, drop: number, back: boolean][] = [
    [-2.75, 112, 62, true], [-2.2, 100, 24, true], [-1.62, 84, 4, true], [-1.05, 104, 22, true], [-0.4, 118, 58, true],
    [-3.1, 98, 92, false], [-2.5, 112, 40, false], [-0.75, 122, 40, false], [-0.08, 104, 92, false], [-1.9, 66, 8, false],
  ];
  for (const [a, len, drop, back] of fronds) frond(r, tx, ty, a, len, drop, back);
  // 코코넛
  for (const [x, y] of [[62, 160], [76, 162], [69, 168]]) r.part((l) => {
    l.poly(oval(x, y, 7, 7.5), ramp(['#3a2015', '#5c3520', '#80502e', '#a5713f', '#c99657']));
    l.set(x - 1, y + 3, 0x24161c); l.set(x + 2, y + 3, 0x24161c);
  });
}

/** 잎대를 따라 작은 잎이 빗살처럼 난 야자잎 */
function frond(r: Raster, x: number, y: number, a: number, len: number, drop: number, back: boolean) {
  const at = (t: number): Pt => [x + Math.cos(a) * len * t, y + Math.sin(a) * len * 0.7 * t + drop * t * t];
  r.part((l) => {
    const n = Math.floor(len / 3);
    for (let i = 2; i <= n; i++) {
      const t = i / n;
      const [px, py] = at(t), [qx, qy] = at(Math.min(1.02, t + 0.03));
      const dir = Math.atan2(qy - py, qx - px);
      const size = 27 * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI * 0.86) + 4;
      for (const s of [-1, 1]) {
        const ang = dir + s * (0.95 - t * 0.45);
        const ex = px + Math.cos(ang) * size, ey = py + Math.sin(ang) * size * 0.85 + size * 0.28;
        const lit = (back ? 0.24 : 0.46) + (s * Math.sin(dir) < 0 ? 0 : 0.04) + (ey < py ? 0.18 : 0) + t * 0.12 + Math.cos(a) * 0.06 + (hash(i, s + 2, 111) - 0.5) * 0.16;
        l.limb([[px, py, 1.7], [(px + ex) / 2, (py + ey) / 2 - 1, 1.5], [ex, ey, 0.4]], LEAF, { v: lit });
      }
    }
    for (let i = 0; i < 24; i++) l.line([at(i / 24), at((i + 1) / 24)], back ? '#4b8447' : '#b9cf78');
  }, 0.22);
}

function grass(r: Raster, x: number, y: number, n: number, seed: number, tall: number) {
  r.part((l) => {
    for (let i = 0; i < n; i++) {
      const t = n > 1 ? i / (n - 1) - 0.5 : 0;
      const h = tall * (0.6 + hash(i, seed, 121) * 0.5), bend = t * tall * 1.3 + (hash(i, seed, 122) - 0.5) * 8;
      l.limb([[x + t * n * 1.6, y, 2.1], [x + t * n * 1.6 + bend * 0.35, y - h * 0.6, 1.7], [x + t * n * 1.6 + bend, y - h, 0.4]], LEAF, { v: 0.2 + hash(i, seed, 123) * 0.5 });
    }
  }, 0.2);
}

// ─────────────── 준비물 ───────────────

const shade = (r: Raster, x: number, y: number, rx: number, ry: number) => r.tint(oval(x, y, rx, ry), '#6d4a33', 0.4);

function bag(r: Raster) {
  const CANVAS = ramp(['#5c1519', '#831f20', '#ab2e28', '#cc4334', '#e35f48', '#f48766'], 0.4);
  const DARK = ramp(['#2a1512', '#42241b', '#5d3626', '#7b4c33'], 0.3);
  shade(r, 212, 394, 68, 8);
  // 벌어진 입구: 안이 비어 있다
  r.part((l) => {
    l.blob([[164, 330], [176, 318], [212, 313], [248, 318], [260, 330], [250, 344], [212, 348], [174, 344]], CANVAS, { v: (_x, y) => 0.4 + (330 - y) / 60 });
    l.blob([[171, 331], [182, 322], [212, 318], [242, 322], [253, 331], [244, 342], [212, 345], [180, 342]], DARK, { v: (x, y) => 0.1 + ((y - 318) / 28) * 0.5 + (x - 212) / 260 });
    // 다섯 칸
    for (const x of [187, 203, 220, 236]) l.line([[x + (212 - x) * 0.12, 321], [x, 344]], '#7b4c33');
    l.line([[180, 341], [212, 344], [244, 341]], '#7b4c33');
  });
  // 손잡이
  r.part((l) => l.limb([[188, 322, 2.6], [191, 305, 2.6], [212, 299, 2.8], [233, 305, 2.6], [236, 322, 2.6]], DARK, { k: 0.6 }));
  r.part((l) => {
    l.blob([[160, 336], [186, 344], [212, 346], [238, 344], [264, 336], [269, 362], [266, 386], [256, 394], [212, 396], [168, 394], [158, 386], [155, 362]], CANVAS, {
      v: (x, y) => 0.52 + ((x - 212) / 56) * 0.2 - ((y - 366) / 30) * 0.22 + (fbm(x / 9, y / 12, 131) - 0.5) * 0.14,
    });
    // 올이 보이는 천
    for (let y = 340; y < 396; y += 3) for (let x = 158 + (y % 2); x < 268; x += 5) { const c = l.get(x, y); if (c >= 0) l.set(x, y, mix(c, 0x5c1519, 0.2)); }
    l.line([[160, 339], [186, 347], [212, 349], [238, 347], [264, 339]], '#f48766');
    l.line([[170, 352], [166, 372], [168, 388]], '#831f20').line([[254, 352], [258, 372], [256, 388]], '#831f20');
  });
  // 앞주머니와 가죽끈
  r.part((l) => {
    l.blob([[184, 360], [212, 362], [240, 360], [243, 374], [240, 389], [212, 391], [184, 389], [181, 374]], CANVAS, { k: 0.34 });
    l.blob([[182, 358], [212, 360], [242, 358], [242, 367], [226, 373], [212, 375], [198, 373], [182, 367]], CANVAS, { v: (x) => 0.66 + (x - 212) / 160 });
    for (let x = 186; x < 240; x += 4) l.set(x, 387, 0xf4b48a, true);
    l.line([[184, 364], [198, 370], [212, 372], [226, 370], [240, 364]], '#f4b48a');
  });
  for (const x of [172, 248]) r.part((l) => {
    l.poly(box(x, 342, 8, 52), DARK, { v: (px) => 0.4 + (px - x) / 16 });
    for (let y = 346; y < 392; y += 4) l.set(x + 1, y, 0xb08350);
    l.poly(box(x - 1, 360, 10, 9), ramp(['#8a6420', '#c8983a', '#f0cb62', '#fff0b0'], 0.1), { v: 0.6 });
    l.rect(x + 2, 363, 4, 3, '#42241b');
  });
  r.part((l) => {
    l.poly(oval(212, 375, 4.5, 4.5), ramp(['#8a6420', '#c8983a', '#f0cb62', '#fff0b0'], 0.1));
  });
}

function ramen(r: Raster, x: number, y: number) {
  shade(r, x, y + 1, 24, 4);
  r.part((l) => {
    l.poly([[x - 18, y - 34], [x + 18, y - 34], [x + 13, y], [x - 13, y]], ramp(['#6f1a20', '#9c2a28', '#c83c32', '#e35a45', '#f58a68'], 0.3), { v: (px) => 0.5 + ((px - x) / 18) * 0.38 });
    l.poly([[x - 17, y - 28], [x + 17, y - 28], [x + 16, y - 22], [x - 16, y - 22]], ramp(['#b5822a', '#e0b048', '#f7d878']), { v: (px) => 0.5 + (px - x) / 40 });
    // 그릇 그림
    l.poly(oval(x, y - 12, 8, 6), '#fff6e0');
    l.poly(oval(x, y - 11, 6, 3.6), '#d95a3a');
    l.line([[x - 4, y - 13], [x - 1, y - 11], [x + 2, y - 13], [x + 4, y - 11]], '#f7d878');
  });
  r.part((l) => {
    l.poly(oval(x, y - 35, 20, 5), ramp(['#a79a94', '#cbbfb2', '#e7ddcd', '#f8f2e4', '#fffdf6'], 0.3), { v: (px) => 0.7 + (px - x) / 60 });
    // 살짝 벗긴 뚜껑
    l.poly([[x + 4, y - 38], [x + 22, y - 48], [x + 26, y - 42], [x + 16, y - 33]], ramp(['#8f9aa2', '#b9c4d2', '#e6eaec', '#ffffff'], 0.2), { k: 0.5 });
    l.line([[x - 14, y - 36], [x + 2, y - 37]], '#c83c32');
  });
}

function bottle(r: Raster, x: number, y: number) {
  shade(r, x, y + 1, 15, 3);
  const GLASS = ramp(['#2a6d9c', '#3f90bd', '#66b4d6', '#97d3e6', '#c9edf2', '#f2fcff'], 0.25);
  r.part((l) => {
    l.blob([[x - 4, y - 54], [x + 4, y - 54], [x + 5, y - 46], [x + 11, y - 38], [x + 11, y - 20], [x + 11, y - 3], [x, y], [x - 11, y - 3], [x - 11, y - 20], [x - 11, y - 38], [x - 5, y - 46]], GLASS, { v: (px) => 0.46 + ((px - x) / 12) * 0.34 });
    l.line([[x - 10, y - 33], [x + 10, y - 33]], '#3f90bd').line([[x - 10, y - 12], [x + 10, y - 12]], '#3f90bd');
    l.poly([[x - 12, y - 31], [x + 12, y - 31], [x + 12, y - 15], [x - 12, y - 15]], ramp(['#c3ccd6', '#e7ecee', '#ffffff']), { v: (px) => 0.6 + (px - x) / 40, clip: true });
    l.blob([[x, y - 29], [x + 4, y - 23], [x + 3, y - 18], [x - 3, y - 18], [x - 4, y - 23]], '#2f7fc0', { clip: true });
    l.line([[x - 8, y - 40], [x - 8, y - 5]], '#f2fcff').line([[x + 8, y - 11], [x + 8, y - 4]], '#f2fcff');
  });
  r.part((l) => {
    l.poly(box(x - 5, y - 62, 10, 8), ramp(['#143f78', '#1f5aa6', '#3b7fd0', '#79aeea']), { v: (px) => 0.5 + (px - x) / 14 });
    for (const dx of [-3, 0, 3]) l.line([[x + dx, y - 61], [x + dx, y - 55]], '#143f78');
  });
}

function radio(r: Raster, x: number, y: number) {
  shade(r, x, y + 1, 34, 4);
  r.part((l) => { l.limb([[x + 20, y - 38, 1.2], [x + 27, y - 70, 1]], ramp(['#6f7a84', '#aab6bd', '#f2f6f6'])); l.poly(oval(x + 27, y - 71, 2.4), '#d5dde0'); });
  r.part((l) => l.limb([[x - 18, y - 38, 2], [x - 15, y - 48, 2], [x + 12, y - 48, 2], [x + 15, y - 38, 2]], ramp(['#22222b', '#3e464f', '#6f7a84'])));
  r.part((l) => {
    const BODY = ramp(['#0e3c44', '#175660', '#23727a', '#36918f', '#5fb5a8', '#93d3c0'], 0.3);
    l.blob([[x - 29, y - 36], [x, y - 39], [x + 29, y - 36], [x + 31, y - 18], [x + 29, y - 2], [x, y], [x - 29, y - 2], [x - 31, y - 18]], BODY, { v: (px, py) => 0.5 + ((px - x) / 30) * 0.2 - ((py - y + 18) / 18) * 0.2 });
    // 스피커
    l.poly(oval(x - 14, y - 17, 12, 12), '#123038');
    for (let j = -10; j <= 10; j += 3) for (let i = -10; i <= 10; i += 3) if (i * i + j * j < 104) l.set(x - 14 + i, y - 17 + j, 0x5fb5a8);
    // 주파수 창
    l.poly(box(x + 3, y - 32, 23, 11), '#24343a');
    l.poly(box(x + 4, y - 31, 21, 9), ramp(['#d8b768', '#f2dc98', '#fff3c8']), { v: (_px, py) => 0.4 + (py - y + 31) / 14 });
    for (let i = 0; i < 6; i++) l.line([[x + 6 + i * 3, y - 30], [x + 6 + i * 3, y - (i % 2 ? 28 : 27)]], '#6b4a2a');
    l.line([[x + 16, y - 31], [x + 16, y - 23]], '#d9493a');
    for (const [dx, s] of [[8, 4.5], [21, 5.5]]) { l.poly(oval(x + dx, y - 11, s), ramp(['#8a6420', '#c8983a', '#f0cb62', '#fff0b0'])); l.line([[x + dx, y - 11], [x + dx + 2, y - 14]], '#42241b'); }
    l.line([[x - 24, y - 35], [x + 24, y - 35]], '#93d3c0');
  });
}

function knife(r: Raster, x: number, y: number) {
  shade(r, x + 2, y + 5, 36, 4);
  r.part((l) => {
    l.poly([[x - 2, y - 4], [x + 22, y - 13], [x + 38, y - 22], [x + 34, y - 12], [x + 22, y - 3], [x + 2, y + 5]], ramp(['#4d5963', '#7c8a95', '#aab6bd', '#d5dde0', '#ffffff'], 0.2), { v: (px, py) => 0.55 + ((px - x) / 60) - ((py - y) / 22) * 0.5 });
    l.line([[x, y + 2], [x + 20, y - 5], [x + 34, y - 14]], '#f8fcfc').line([[x + 2, y - 3], [x + 22, y - 10]], '#7c8a95');
  });
  r.part((l) => { l.limb([[x - 25, y + 9, 4.2], [x - 12, y + 5, 3.6], [x - 5, y + 1, 4]], TRUNK); for (const [dx, dy] of [[-21, 7], [-14, 5], [-8, 2]]) l.set(x + dx, y + dy, 0xf0cb62); });
  r.part((l) => l.limb([[x - 4, y - 5, 1.8], [x, y + 6, 1.8]], ramp(['#8a6420', '#c8983a', '#f0cb62'])));
}

function dog(r: Raster, x: number, y: number, blink: boolean) {
  const FUR = ramp(['#4c2716', '#743f20', '#a1612f', '#c58443', '#dfa865', '#f2cd94'], 0.35);
  const PALE = ramp(['#b08a62', '#d8b98c', '#f0dcb6', '#fff4dc'], 0.3);
  shade(r, x, y + 1, 34, 5);
  // 꼬리
  r.part((l) => l.limb([[x + 22, y - 12, 4], [x + 33, y - 22, 3.6], [x + 32, y - 36, 2]], FUR));
  // 앉은 몸
  r.part((l) => { l.blob([[x + 2, y - 46], [x + 16, y - 36], [x + 27, y - 16], [x + 26, y - 2], [x + 4, y], [x - 12, y - 2], [x - 14, y - 22], [x - 10, y - 42]], FUR, { k: 0.4 }); l.blob([[x - 9, y - 38], [x - 1, y - 32], [x - 2, y - 14], [x - 8, y - 6], [x - 13, y - 14], [x - 13, y - 28]], PALE, { k: 0.3 }); });
  r.part((l) => { l.blob([[x + 8, y - 24], [x + 21, y - 22], [x + 27, y - 8], [x + 18, y], [x + 4, y], [x + 4, y - 14]], FUR, { k: 0.46 }); });
  r.part((l) => { l.blob([[x + 2, y - 6], [x + 14, y - 6], [x + 16, y], [x, y + 1]], PALE); l.line([[x + 4, y - 3], [x + 4, y]], '#b08a62'); });
  for (const [dx, v] of [[-3, 0.36], [-10, 0.56]] as const) r.part((l) => { l.limb([[x + dx, y - 22, 4.6], [x + dx, y - 5, 3.8]], FUR, { v }); l.blob([[x + dx - 6, y - 6], [x + dx + 3, y - 7], [x + dx + 4, y], [x + dx - 7, y]], PALE, { k: 0.4 }); l.line([[x + dx - 3, y - 3], [x + dx - 3, y - 1]], '#b08a62'); });
  // 고개를 들어 사람들을 올려다본다
  r.part((l) => { l.blob([[x - 11, y - 70], [x - 13, y - 79], [x - 7, y - 83], [x + 1, y - 76], [x + 2, y - 70]], ramp(['#32190f', '#4f2916', '#6d3b1d'], 0.3)); });
  r.part((l) => { l.blob([[x - 14, y - 70], [x - 4, y - 76], [x + 8, y - 72], [x + 14, y - 60], [x + 10, y - 47], [x - 2, y - 42], [x - 14, y - 45], [x - 18, y - 57]], FUR, { k: 0.36 }); });
  r.part((l) => { l.blob([[x - 30, y - 60], [x - 18, y - 63], [x - 9, y - 58], [x - 9, y - 49], [x - 18, y - 45], [x - 28, y - 48], [x - 33, y - 54]], PALE, { k: 0.36 }); l.line([[x - 30, y - 50], [x - 20, y - 49], [x - 14, y - 52]], '#743f20'); });
  r.part((l) => { l.blob([[x - 35, y - 60], [x - 29, y - 63], [x - 27, y - 57], [x - 32, y - 54]], '#2a1a1c'); l.set(x - 31, y - 60, 0x8f9aa2); });
  // 귀
  r.part((l) => { l.blob([[x + 4, y - 73], [x + 14, y - 72], [x + 20, y - 58], [x + 17, y - 46], [x + 10, y - 48], [x + 6, y - 60]], ramp(['#32190f', '#4f2916', '#6d3b1d', '#8a5129'], 0.3), { k: 0.5 }); });
  if (blink) r.line([[x - 11, y - 60], [x - 8, y - 59], [x - 4, y - 60]], INK);
  else { r.poly(oval(x - 8, y - 61, 3.6, 4.4), INK); r.rect(x - 10, y - 64, 3, 2, '#ffffff'); r.set(x - 10, y - 62, 0xffffff); r.set(x - 6, y - 58, 0x8d5a30); r.set(x - 7, y - 58, 0x8d5a30); }
  // 목걸이
  r.part((l) => { l.limb([[x - 13, y - 44, 2.6], [x - 2, y - 40, 2.8], [x + 9, y - 45, 2.6]], ramp(['#6f1a20', '#a32c2a', '#d9493a', '#f58a68'])); });
  r.part((l) => { l.poly(oval(x - 5, y - 37, 3.4), ramp(['#8a6420', '#c8983a', '#f0cb62', '#fff0b0'])); });
}

function shells(r: Raster) {
  const STAR = ramp(['#8f3a22', '#c45a34', '#e88252', '#f8b080'], 0.3);
  shade(r, 372, 404, 13, 3);
  r.part((l) => { for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * Math.PI * 2) / 5 + 0.2; l.limb([[372, 398, 4], [372 + Math.cos(a) * 12, 398 + Math.sin(a) * 8, 1.4]], STAR); } for (const [x, y] of [[372, 398], [372, 393], [377, 397], [367, 397]]) l.set(x, y, 0xfff0d0); });
  r.part((l) => { l.blob([[300, 405], [308, 399], [317, 401], [320, 408], [311, 411], [302, 410]], ramp(['#b98a78', '#e0b8a0', '#f6dcc4', '#fff6e6'], 0.2)); for (const x of [305, 309, 313]) l.line([[311, 409], [x, 401]], '#c99a84'); });
  // 떠밀려 온 나뭇가지
  shade(r, 462, 404, 34, 4);
  r.part((l) => { l.limb([[430, 404, 3.6], [462, 400, 4.6], [492, 394, 3]], TRUNK); l.limb([[468, 399, 2.4], [478, 386, 1.2]], TRUNK); l.line([[436, 403], [460, 400]], '#cfa56d').line([[464, 402], [486, 396]], '#4a2f22'); });
}

// ─────────────── 합치기 ───────────────

let still: Raster | null = null;
/** 움직이지 않는 바탕: 사람 뒤의 모든 것 */
function backdrop(): Raster {
  if (still) return still;
  const r = new Raster(W, H);
  sky(r);
  sea(r);
  island(r);
  foreground(r);
  bigPalm(r);
  grass(r, 14, 366, 15, 1, 30);
  grass(r, 66, 364, 9, 2, 18);
  still = r;
  return r;
}

let props: Raster | null = null;
/** 사람 앞에 놓인 준비물 */
function frontProps(): Raster {
  if (props) return props;
  // 그림자는 바탕 색을 물들이므로 바탕 위에 그린 뒤 달라진 곳만 떼어 낸다
  const base = backdrop();
  const r = base.clone();
  bag(r);
  ramen(r, 78, 398);
  bottle(r, 140, 396);
  radio(r, 312, 391);
  knife(r, 258, 404);
  shells(r);
  grass(r, 502, 414, 13, 3, 34);
  grass(r, 6, 416, 12, 4, 24);
  props = r.minus(base);
  return props;
}

const cast = new Map<string, Raster>();
/** 사람 뒤 바탕에 세 사람과 강아지를 세운 것. 자세가 같으면 다시 쓴다 */
function people(tick: number): Raster {
  const blink = tick % 31 === 4;
  const now = CAST.map((c) => characterAt(c.job, tick));
  const key = `${blink}|${CAST.map((c) => poseOf(c.job, tick)).join('|')}`;
  let only = cast.get(key);
  if (!only) {
    const base = backdrop();
    const r = base.clone();
    for (const c of CAST) r.tint(oval(c.x + 64, c.y + 186, 40, 5.5), '#6d4a33', 0.42);
    CAST.forEach((c, i) => r.blit(now[i], c.x, c.y));
    dog(r, 464, 384, blink);
    only = r.blit(frontProps(), 0, 0).minus(base);
    cast.set(key, only);
  }
  return only;
}

/** 한 장을 픽셀로. tick 1 은 움직임을 줄인 정지 화면 */
export function renderCover(tick: number): Raster {
  const r = backdrop().clone();
  // 물 위의 반짝임
  for (let i = 0; i < 90; i++) {
    const phase = (Math.floor(tick / 3) + Math.floor(hash(i, 4, 141) * 8)) % 8;
    if (phase > 3) continue;
    const path = i % 3 !== 0;
    const y = SEA + 3 + Math.floor(Math.pow(hash(i, 1, 141), 1.3) * 118);
    const x = path ? Math.round(SUN.x + (hash(i, 2, 141) - 0.5) * (40 + (y - SEA) * 1.1)) : Math.floor(hash(i, 2, 141) * W);
    if (reef(x, y) > 0.3 || y > shoreY(x) - 8) continue;
    const len = 2 + Math.floor(hash(i, 3, 141) * 5) - (phase % 3 === 0 ? 1 : 0);
    for (let k = 0; k < len; k++) r.set(x + k, y, path ? 0xfff3cc : 0xd6f2e6);
  }
  // 물가에 밀려왔다 가는 거품
  const push = Math.round(Math.sin(tick / 9) * 2);
  for (let x = 0; x < W; x++) if (hash(x >> 2, 5, 142) > 0.3) r.set(x, Math.floor(shoreY(x)) - 3 + push, 0xf4fbf0);
  // 모닥불과 연기
  const f = tick % 3;
  r.poly([[261, 253], [265 + (f - 1), 240 - f], [271, 253]], '#f2762e').poly([[263, 253], [266 + (f - 1), 246], [269, 253]], '#ffd84d');
  for (let i = 0; i < 7; i++) {
    const t = ((tick * 0.6 + i * 5) % 35) / 35;
    const x = 266 + Math.sin(t * 5 + i) * 4 + t * 12, y = 238 - t * 46, s = 2 + t * 4;
    for (let py = Math.floor(y - s); py <= y + s; py++) for (let px = Math.floor(x - s); px <= x + s; px++)
      if ((px - x) ** 2 + (py - y) ** 2 < s * s && (1 - t) * 0.8 > bayer(px, py)) { const c = r.get(px, py); if (c >= 0) r.set(px, py, mix(c, 0xf3f0e6, 0.5)); }
  }
  return r.blit(people(tick), 0, 0);
}

export function drawCover(ctx: CanvasRenderingContext2D, tick: number): void {
  ctx.putImageData(new ImageData(renderCover(tick).rgba(), W, H), 0, 0);
}

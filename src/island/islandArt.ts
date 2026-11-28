/**
 * 섬 사건 무대의 도트 그림 (외부 이미지 없음).
 * 준비 단계에서 조종하던 그 주인공(prep/pixelArt.ts)을 옷만 갈아입혀 섬에 세운다.
 * 원본 해상도는 높이 64px, 너비는 화면에 맞춰 달라진다. EventStage가 정수배로 키워 쓴다.
 */
import type { Weather } from '../content/types';
import { PLAYER_PAL, PLAYER_ROWS } from '../prep/pixelArt';
import type { Look, StageModel } from './scene';

type Ctx = CanvasRenderingContext2D;

export const STAGE_H = 64;
/** 땅이 시작되는 줄 */
const GY = 48;
/** 발바닥이 닿는 줄 */
const FOOT = 55;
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
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

function hash(x: number, y: number, k = 0): number {
  let h = (x * 374761393 + y * 668265263 + k * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function disc(ctx: Ctx, color: string, cx: number, cy: number, rad: number) {
  for (let dy = -rad; dy <= rad; dy++) {
    const half = Math.floor(Math.sqrt(rad * rad - dy * dy) + 0.3);
    r(ctx, color, cx - half, cy + dy, half * 2 + 1, 1);
  }
}

function paintRows(ctx: Ctx, rows: readonly string[], pal: Record<string, string>, ox: number, oy: number) {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = pal[row[x]];
      if (col) r(ctx, col, ox + x, oy + y);
    }
  });
}

// ─────────────── 사람 ───────────────

const SPR_W = 16;
/** 모자 자리 4줄 + 몸 24줄 */
const HEADROOM = 4;
const SPR_H = 28;

const HAIR = [
  ['#6b3f22', '#8f5a35'],
  ['#2b2220', '#4a3b36'],
  ['#d9a441', '#f0c96a'],
  ['#a8482a', '#c9663f'],
  ['#8d8d8d', '#b9b9b9'],
  ['#4a2f1c', '#6b4a30'],
];
const SKIN = [
  ['#f5c9a0', '#d9a27a'],
  ['#e3ad7e', '#c08a5c'],
  ['#a8714a', '#875636'],
];
const TOPS = [
  ['#d9493a', '#a8321f'],
  ['#2a8c8c', '#1d6666'],
  ['#e9b949', '#c08a2e'],
  ['#8a5fb5', '#684391'],
  ['#e58fa8', '#c46a85'],
  ['#5fa35a', '#437a40'],
];
const PANTS = ['#34405e', '#5a4a3a', '#3a3f4a'];

type Hat = 'none' | 'toque' | 'cap' | 'crew' | 'safari';

interface Kit {
  pal: Record<string, string>;
  hat: Hat;
  beard?: boolean;
  glasses?: boolean;
  camo?: boolean;
}

function kit(look: Look): Kit {
  const v = look.variant;
  const hair = HAIR[v % HAIR.length];
  const skin = SKIN[(v >>> 3) % SKIN.length];
  const top = TOPS[(v >>> 5) % TOPS.length];
  const pal: Record<string, string> = {
    ...PLAYER_PAL,
    H: hair[0],
    h: hair[1],
    S: skin[0],
    s: skin[1],
    P: PANTS[(v >>> 8) % PANTS.length],
  };
  let out: Kit;
  switch (look.outfit) {
    case 'office': // 흰 셔츠에 빨간 넥타이
      out = { pal: { ...pal, O: '#f3f0e6', o: '#cfc9b8', W: '#d23a24', B: '#dcd6c4', P: '#3a3f4a' }, hat: 'none' };
      break;
    case 'chef':
      out = { pal: { ...pal, O: '#fafafa', o: '#d4d4d4', W: '#a9a9a9', B: '#e4e4e4', P: '#4b4f58' }, hat: 'toque' };
      break;
    case 'reservist':
      out = { pal: { ...pal, O: '#6b8a45', o: '#4f6a33', W: '#3d5226', B: '#5a763a', P: '#4c6233', F: '#1c1a17' }, hat: 'cap', camo: true };
      break;
    case 'crew':
      out = { pal: { ...pal, O: '#2c3e66', o: '#1f2d4d', W: '#e8c06a', B: '#394d7d', P: '#1f2d4d' }, hat: 'crew' };
      break;
    case 'cook': // 주인공 요리사와 구분되게 빨간 스카프
      out = { pal: { ...pal, O: '#fafafa', o: '#d4d4d4', W: '#d23a24', B: '#e4e4e4', P: '#6b7280' }, hat: 'toque' };
      break;
    case 'expert':
      out = { pal: { ...pal, O: '#c2a465', o: '#9c8048', W: '#7a6233', B: '#b3955a', P: '#6b5a3a' }, hat: 'safari', glasses: true };
      break;
    case 'hermit': // 누더기, 맨발, 무릎까지 오는 수염
      out = {
        pal: { ...pal, H: '#b9b9b9', h: '#dcdcdc', O: '#8a6a48', o: '#6b4f33', W: '#6b4f33', B: '#7a5c3e', P: '#5a4632', F: skin[1] },
        hat: 'none',
        beard: true,
      };
      break;
    default:
      out = { pal: { ...pal, O: top[0], o: top[1], W: top[1], B: top[1] }, hat: 'none' };
  }
  if (look.face === 'red') Object.assign(out.pal, { S: '#f2a08a', s: '#d9765f' });
  if (look.face === 'green') Object.assign(out.pal, { S: '#c6d49a', s: '#a3b579' });
  if (look.face === 'pale') Object.assign(out.pal, { S: '#ebdccf', s: '#c9b8aa' });
  return out;
}

/** 주저앉았을 때 앞으로 뻗은 다리 */
const SIT_LEGS = ['.....KPPPPPKKKK.', '.....KPPPPPPPPFK', '.....KKKKKKKKKKK'];

function drawHat(ctx: Ctx, kind: Hat, ox: number, oy: number) {
  const R = (c: string, x: number, y: number, w = 1, h = 1) => r(ctx, c, ox + x, oy + y, w, h);
  const cap = (top: string, band: string, brim: string) => {
    R(INK, 5, 1, 7, 1);
    R(INK, 4, 2, 1, 2);
    R(INK, 12, 2, 1, 1);
    R(top, 5, 2, 7, 1);
    R(band, 5, 3, 7, 1);
    R(INK, 13, 2);
    R(brim, 12, 3, 2, 1);
    R(INK, 14, 3);
    R(INK, 13, 4);
  };
  switch (kind) {
    case 'toque':
      R(INK, 5, -3, 7, 1);
      R(INK, 4, -2, 1, 2);
      R(INK, 12, -2, 1, 2);
      R('#ffffff', 5, -2, 7, 2);
      R(INK, 5, 0, 1, 2);
      R(INK, 11, 0, 1, 2);
      R('#ffffff', 6, 0, 5, 1);
      R('#d4d4d4', 6, 1, 5, 1);
      break;
    case 'cap':
      cap('#6b8a45', '#4f6a33', '#4f6a33');
      R('#3d5226', 7, 2);
      R('#3d5226', 10, 2);
      break;
    case 'crew':
      cap('#f3f0e6', '#1f2d4d', '#1f2d4d');
      R('#e8c06a', 10, 3);
      break;
    case 'safari':
      R(INK, 6, 0, 5, 1);
      R(INK, 5, 1, 1, 2);
      R(INK, 11, 1, 1, 2);
      R('#d9bd7c', 6, 1, 5, 1);
      R('#7a6233', 6, 2, 5, 1);
      R(INK, 2, 3, 13, 1);
      R('#c2a465', 3, 3, 11, 1);
      break;
    default:
  }
}

const spriteCache = new Map<string, HTMLCanvasElement>();

function sprite(look: Look, blink: boolean): HTMLCanvasElement {
  const key = `${look.outfit}|${look.variant}|${look.face}|${+look.bandage}${+look.hunched}${+look.sitting}${+blink}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const [c, ctx] = canvas(SPR_W, SPR_H);
  const k = kit(look);
  const pal = blink ? { ...k.pal, E: k.pal.S } : k.pal;
  const y0 = HEADROOM + (look.sitting ? 5 : 0);
  const hx = look.hunched ? 1 : 0;
  const hy = y0 + (look.hunched ? 1 : 0);
  // 굽은 등: 머리를 앞으로 한 칸, 아래로 한 칸 (목 줄은 뺀다)
  paintRows(ctx, look.hunched ? PLAYER_ROWS.head.slice(0, 8) : PLAYER_ROWS.head, pal, hx, hy);
  paintRows(ctx, PLAYER_ROWS.body, pal, 0, y0 + 9);
  paintRows(ctx, look.sitting ? SIT_LEGS : PLAYER_ROWS.legs, pal, 0, y0 + 16);
  drawHat(ctx, k.hat, hx, hy);
  if (k.glasses) {
    r(ctx, '#bfe4f7', hx + 10, hy + 5);
    r(ctx, INK, hx + 8, hy + 5, 2, 1);
  }
  if (k.camo) {
    for (const [x, y] of [[5, 1], [9, 1], [6, 2], [10, 3], [6, 4], [10, 5]]) r(ctx, '#3d5226', x, y0 + 9 + y);
    if (!look.sitting) for (const [x, y] of [[7, 0], [9, 1], [8, 3], [7, 5]]) r(ctx, '#33441f', x, y0 + 16 + y);
  }
  if (k.beard) {
    const G = '#e6e6e6';
    const g = '#b9b9b9';
    r(ctx, G, hx + 11, hy + 6);
    r(ctx, G, hx + 8, hy + 7, 4, 1);
    r(ctx, G, 9, y0 + 8, 3, 5);
    r(ctx, g, 9, y0 + 8, 1, 5);
    r(ctx, G, 10, y0 + 13, 2, 4);
    r(ctx, g, 10, y0 + 13, 1, 4);
    if (!look.sitting) r(ctx, G, 10, y0 + 17, 1, 3);
  }
  if (look.bandage) {
    r(ctx, '#ffffff', 8, y0 + 12, 2, 1);
    if (k.hat === 'none') {
      r(ctx, '#ffffff', hx + 5, hy + 3, 7, 1);
      r(ctx, '#e4472f', hx + 10, hy + 3);
    } else if (!look.sitting) {
      r(ctx, '#ffffff', 7, y0 + 19, 3, 1);
    }
  }
  spriteCache.set(key, c);
  return c;
}

/** 머리 위 먹구름과 빗방울 */
function gloom(ctx: Ctx, x: number, y: number, t: number) {
  r(ctx, INK, x + 2, y, 5, 1);
  r(ctx, INK, x, y + 1, 9, 3);
  r(ctx, '#b4bcc9', x + 2, y + 1, 5, 1);
  r(ctx, '#8a93a3', x + 1, y + 2, 7, 1);
  const drop = Math.floor(t / 2) % 3;
  r(ctx, '#6fc3ee', x + 2, y + 4 + drop);
  r(ctx, '#6fc3ee', x + 6, y + 4 + ((drop + 1) % 3));
}

function germ(ctx: Ctx, x: number, y: number, t: number) {
  const wob = Math.floor(t / 3) % 2;
  r(ctx, '#7a3fa0', x + 1, y + wob, 3, 3);
  r(ctx, '#b06fd6', x + 2, y + 1 + wob);
  r(ctx, '#7a3fa0', x, y + 1 + wob);
  r(ctx, '#7a3fa0', x + 4, y + 1 + wob);
  r(ctx, '#7a3fa0', x + 2, y - 1 + wob);
  r(ctx, '#7a3fa0', x + 2, y + 3 + wob);
}

function drawPerson(ctx: Ctx, look: Look, cx: number, flip: boolean, t: number, seed: number) {
  const blink = (t + seed * 7) % 23 === 0;
  const spr = sprite(look, blink);
  const x = cx - SPR_W / 2;
  const y = FOOT - SPR_H;
  ctx.globalAlpha = 0.2;
  r(ctx, '#000000', cx - (look.sitting ? 4 : 5), FOOT - 1, look.sitting ? 13 : 10, 2);
  ctx.globalAlpha = 1;
  if (flip) {
    ctx.save();
    ctx.translate(x + SPR_W, y);
    ctx.scale(-1, 1);
    ctx.drawImage(spr, 0, 0);
    ctx.restore();
  } else ctx.drawImage(spr, x, y);
  const headTop = y + HEADROOM + (look.sitting ? 5 : 0) + (look.hunched ? 1 : 0);
  const tall = look.outfit === 'chef' || look.outfit === 'cook';
  const above = headTop - (tall ? 3 : 0);
  const dir = flip ? -1 : 1;
  if (look.cloud) gloom(ctx, cx - 5, above - 7, t);
  if (look.germ) germ(ctx, cx - dir * 8 - 2, above - 2, t);
  if (look.sweat) {
    const slide = Math.floor(t / 2) % 3;
    r(ctx, '#6fc3ee', cx + dir * 6, headTop + 3 + slide, 1, 2);
    r(ctx, '#bfe4f7', cx + dir * 6, headTop + 3 + slide);
    r(ctx, '#6fc3ee', cx - dir * 5, headTop + 1 + ((slide + 1) % 3), 1, 2);
  }
}

// ─────────────── 반려동물 ───────────────

const DOG = [
  '.........KK.',
  '........KbBK',
  '.K.....KBBBK',
  'KBK....KBEBK',
  '.KBKKKKBBBWK',
  '..KBBBBBBKK.',
  '..KBWBBBBK..',
  '..KBKKKKBK..',
  '..KK....KK..',
];
const DOG_PAL = { K: INK, B: '#c98a4b', b: '#8a5528', W: '#f3e2bd', E: INK };
const CAT = [
  '.......K.K.',
  '......KGKGK',
  '.K....KGGGK',
  'KGK...KEGEK',
  'KGK...KGWGK',
  '.KGK.KGGGGK',
  '.KGKKGGWWGK',
  '..KGGGGWWGK',
  '..KKKKKKKKK',
];
const CAT_PAL = { K: INK, G: '#8d8d99', W: '#f3f0e6', E: '#2f6b3a' };

function drawPet(ctx: Ctx, kind: 'dog' | 'cat', x: number, t: number) {
  const rows = kind === 'dog' ? DOG : CAT;
  const y = FOOT + 2 - rows.length;
  ctx.globalAlpha = 0.2;
  r(ctx, '#000000', x + 1, FOOT + 1, rows[0].length - 2, 2);
  ctx.globalAlpha = 1;
  paintRows(ctx, rows, kind === 'dog' ? DOG_PAL : CAT_PAL, x, y);
  // 꼬리 흔들기
  if (Math.floor(t / 2) % 2 === 0) {
    if (kind === 'dog') {
      r(ctx, INK, x, y + 1, 2, 1);
      r(ctx, DOG_PAL.B, x, y + 2);
    } else {
      r(ctx, INK, x, y + 1, 2, 1);
      r(ctx, CAT_PAL.G, x, y + 2);
    }
  }
}

// ─────────────── 하늘·바다·땅 ───────────────

function skyPal(w: Weather, evening: boolean): [string, string, string] {
  if (w === 'storm') return ['#2f3545', '#414a5e', '#566078'];
  if (w === 'rain') return evening ? ['#4d5568', '#687186', '#8a8fa0'] : ['#7f8d99', '#98a5ae', '#b9c4ca'];
  if (w === 'fog') return evening ? ['#9a9aa8', '#b3b1ba', '#cfc8c8'] : ['#cfd6d8', '#dde3e4', '#eceff0'];
  if (w === 'cloudy') return evening ? ['#5f6388', '#a0879a', '#e0b08c'] : ['#9fb9c9', '#bdd0da', '#dde8ec'];
  if (w === 'hot') return evening ? ['#7a4a8c', '#e8704a', '#ffc65c'] : ['#5fbdf0', '#a8e0f5', '#fff1c2'];
  return evening ? ['#4f558f', '#e07a5f', '#f7c873'] : ['#7cc6f2', '#b5e3f7', '#e3f5f0'];
}

function cloud(ctx: Ctx, x: number, y: number, w: number, col: string, shade: string) {
  r(ctx, col, x + 3, y, w - 7, 1);
  r(ctx, col, x + 1, y + 1, w - 2, 1);
  r(ctx, col, x, y + 2, w, 2);
  r(ctx, shade, x + 1, y + 4, w - 2, 1);
}

function sky(ctx: Ctx, W: number, bottom: number, m: StageModel) {
  const evening = m.time === 'evening';
  const [a, b, c] = skyPal(m.weather, evening);
  const y1 = Math.round(bottom * 0.38);
  const y2 = Math.round(bottom * 0.72);
  r(ctx, a, 0, 0, W, y1);
  r(ctx, b, 0, y1, W, y2 - y1);
  r(ctx, c, 0, y2, W, bottom - y2);
  for (let x = 0; x < W; x += 2) {
    r(ctx, b, x, y1 - 1);
    r(ctx, c, x + 1, y2 - 1);
  }
  const clear = m.weather === 'sunny' || m.weather === 'hot';
  if (clear || m.weather === 'cloudy') {
    if (evening) {
      // 수평선에 걸린 해
      const sx = Math.round(W * 0.7);
      disc(ctx, '#ffe9a8', sx, bottom, 8);
      disc(ctx, '#ffb547', sx, bottom, 6);
    } else if (clear) {
      const sx = W - 22;
      const big = m.weather === 'hot';
      if (big) {
        for (const [dx, dy] of [[0, -11], [8, -8], [11, 0], [8, 8], [-8, -8], [-11, 0], [-8, 8], [0, 11]]) {
          r(ctx, '#fff2a8', sx + dx, 12 + dy, 1, 1);
          r(ctx, '#fff2a8', sx + Math.sign(dx) * (Math.abs(dx) - 1), 12 + Math.sign(dy) * (Math.abs(dy) - 1));
        }
      }
      disc(ctx, '#fff7cf', sx, 12, big ? 7 : 5);
      disc(ctx, '#ffe27a', sx, 12, big ? 5 : 4);
    }
  }
  const n = m.weather === 'storm' ? 6 : m.weather === 'rain' || m.weather === 'cloudy' ? 5 : m.weather === 'fog' ? 0 : 2;
  const [col, shade] =
    m.weather === 'storm'
      ? ['#5a6274', '#454c5c']
      : m.weather === 'rain'
        ? ['#aab4bc', '#8e99a3']
        : evening
          ? ['#ffe1c4', '#f0b89a']
          : ['#ffffff', '#dbe7ee'];
  for (let i = 0; i < n; i++) {
    const w = 16 + Math.floor(hash(i, 2, 9) * 14);
    const x = Math.floor(((i + 0.2 + hash(i, 1, 9) * 0.6) / n) * W) - 6;
    const y = 3 + Math.floor(hash(i, 3, 9) * (bottom * 0.3));
    cloud(ctx, x, y, w, col, shade);
  }
}

function sea(ctx: Ctx, W: number, y0: number, y1: number, m: StageModel) {
  const rough = m.weather === 'storm' || m.weather === 'rain';
  const cols = rough
    ? ['#2b5670', '#356a86', '#4a8aa6']
    : m.time === 'evening'
      ? ['#3a5f9a', '#4a78ad', '#8fb0d6']
      : ['#2f86b5', '#3f9cc8', '#9fd8ee'];
  r(ctx, cols[0], 0, y0, W, y1 - y0);
  r(ctx, cols[1], 0, y0 + Math.round((y1 - y0) * 0.45), W, y1 - y0);
  r(ctx, cols[2], 0, y0, W, 1);
  for (let i = 0; i < W / 5; i++) {
    const x = Math.floor(hash(i, 1, 4) * W);
    const y = y0 + 2 + Math.floor(hash(i, 2, 4) * (y1 - y0 - 3));
    r(ctx, cols[2], x, y, 2 + Math.floor(hash(i, 3, 4) * 3), 1);
  }
}

/** 반짝이는 물결 (매 프레임) */
function glints(ctx: Ctx, W: number, y0: number, y1: number, t: number) {
  for (let i = 0; i < W / 16; i++) {
    const x = (Math.floor(hash(i, 5, 4) * W) + Math.floor(t / 3) * (i % 2 ? 1 : -1) + W * 8) % W;
    const y = y0 + 2 + Math.floor(hash(i, 6, 4) * (y1 - y0 - 3));
    r(ctx, '#f2fbff', x, y, 2, 1);
  }
}

function sand(ctx: Ctx, W: number) {
  r(ctx, '#e9d59a', 0, GY, W, STAGE_H - GY);
  r(ctx, '#d6bf80', 0, GY, W, 2);
  for (let x = 0; x < W; x++) {
    // 밀려온 물거품
    if (hash(x >> 2, 0, 2) < 0.6) r(ctx, '#f7fcff', x, GY - 1 + (hash(x >> 2, 1, 2) < 0.5 ? 0 : 1));
    if (hash(x, 3, 2) < 0.1) r(ctx, '#cdb672', x, GY + 3 + Math.floor(hash(x, 5, 2) * 12));
    if (hash(x, 7, 2) < 0.04) r(ctx, '#f6e9bd', x, GY + 3 + Math.floor(hash(x, 8, 2) * 12), 2, 1);
  }
}

function palm(ctx: Ctx, x: number, base: number, h: number, lean: number, far = false) {
  const trunk = far ? '#6f5a3c' : '#8a6239';
  const ring = far ? '#55452d' : '#6b4a2a';
  const leaf = far ? '#3d7a52' : '#3f9a54';
  const leafHi = far ? '#4f9163' : '#69c06f';
  const leafDk = far ? '#2f6243' : '#2c6e3c';
  let tx = x;
  for (let i = 0; i < h; i++) {
    tx = x + Math.round((lean * i * i) / (h * h));
    r(ctx, trunk, tx, base - i, far ? 2 : 3, 1);
    if (i % 3 === 0) r(ctx, ring, tx, base - i, far ? 2 : 3, 1);
  }
  const ty = base - h;
  const len = far ? 7 : 11;
  for (const [dx, lift, droop] of [
    [-1, 4, 1.3],
    [1, 4, 1.3],
    [-1, 1, 0.9],
    [1, 1, 0.9],
    [-1, 6, 2.6],
    [1, 6, 2.6],
  ]) {
    for (let i = 0; i <= len; i++) {
      const px = tx + 1 + dx * i;
      const py = ty - Math.round(lift * Math.sin((i / len) * Math.PI * 0.6)) + Math.round((i * i * droop) / (len * 3));
      r(ctx, leafDk, px, py + 1, 1, 2);
      r(ctx, leaf, px, py, 1, 2);
      if (i % 2 === 0) r(ctx, leafHi, px, py);
    }
  }
  r(ctx, leafDk, tx, ty - 2, far ? 2 : 3, 3);
  if (!far) {
    r(ctx, '#5a3a22', tx - 1, ty + 1, 2, 2);
    r(ctx, '#5a3a22', tx + 3, ty + 2, 2, 2);
  }
}

function rock(ctx: Ctx, x: number, y: number, w: number, h: number, body = '#8d8a84', hi = '#b3b0a8', dk = '#6a6761') {
  r(ctx, INK, x + 1, y - h, w - 2, 1);
  r(ctx, INK, x, y - h + 1, w, h - 1);
  r(ctx, body, x + 1, y - h + 1, w - 2, h - 2);
  r(ctx, hi, x + 2, y - h + 1, Math.max(1, w - 5), 1);
  r(ctx, dk, x + 1, y - 2, w - 2, 1);
}

function crate(ctx: Ctx, x: number, y: number, s: number) {
  r(ctx, INK, x, y - s, s, s);
  r(ctx, '#b9875a', x + 1, y - s + 1, s - 2, s - 2);
  r(ctx, '#7c5333', x + 1, y - Math.ceil(s / 2), s - 2, 1);
  r(ctx, '#cf9d6c', x + 1, y - s + 1, s - 2, 1);
}

// ─────────────── 무대별 배경 ───────────────

function beachBase(ctx: Ctx, W: number, m: StageModel) {
  sky(ctx, W, 30, m);
  sea(ctx, W, 30, GY, m);
  sand(ctx, W);
}

function beach(ctx: Ctx, W: number, m: StageModel) {
  beachBase(ctx, W, m);
  // 수평선의 작은 섬, 갈매기
  disc(ctx, '#5f8f7a', Math.round(W * 0.22), 31, 5);
  r(ctx, m.weather === 'storm' || m.weather === 'rain' ? '#2b5670' : m.time === 'evening' ? '#3a5f9a' : '#2f86b5', Math.round(W * 0.22) - 6, 31, 13, 6);
  for (const fx of [0.4, 0.47]) {
    const x = Math.round(W * fx);
    const y = 10 + Math.round(fx * 10);
    r(ctx, INK, x, y, 2, 1);
    r(ctx, INK, x + 2, y + 1);
    r(ctx, INK, x + 3, y, 2, 1);
  }
  rock(ctx, Math.round(W * 0.04), GY + 3, 12, 7);
  rock(ctx, Math.round(W * 0.04) + 9, GY + 5, 8, 5);
  // 떠밀려 온 통나무, 불가사리
  const lx = Math.round(W * 0.8);
  r(ctx, INK, lx, GY + 2, 18, 5);
  r(ctx, '#9a6f45', lx + 1, GY + 3, 16, 3);
  r(ctx, '#c08f5e', lx + 1, GY + 3, 16, 1);
  r(ctx, '#e8c9a0', lx + 15, GY + 4, 2, 1);
  const sx = Math.round(W * 0.62);
  r(ctx, '#e4472f', sx, GY + 12, 3, 1);
  r(ctx, '#e4472f', sx + 1, GY + 11, 1, 3);
}

function camp(ctx: Ctx, W: number, m: StageModel) {
  beachBase(ctx, W, m);
  palm(ctx, W - 12, GY + 4, 34, -5);
  const cx = Math.floor(W / 2);
  const x = Math.max(3, cx - 94);
  const base = GY + 5;
  if (m.camp.shelter === 'hut') {
    for (let i = 0; i < 10; i++) {
      const hw = 5 + i;
      r(ctx, INK, x + 13 - hw - 1, base - 25 + i, hw * 2 + 2, 1);
      r(ctx, i % 2 ? '#d9a441' : '#c08a2e', x + 13 - hw, base - 25 + i, hw * 2, 1);
    }
    r(ctx, INK, x, base - 15, 26, 15);
    r(ctx, '#b9875a', x + 1, base - 15, 24, 14);
    for (let i = 4; i < 25; i += 4) r(ctx, '#8c5a3c', x + i, base - 15, 1, 14);
    r(ctx, INK, x + 9, base - 11, 8, 11);
    r(ctx, '#3a2a1c', x + 10, base - 10, 6, 10);
  } else if (m.camp.shelter === 'shelter') {
    // 나뭇가지와 야자잎으로 엮은 비가림막
    for (let i = 0; i <= 28; i++) {
      const h = Math.round(17 - (Math.abs(i - 14) * 17) / 14);
      if (h <= 0) continue;
      r(ctx, INK, x + i, base - h - 1, 1, h + 1);
      r(ctx, i % 3 === 0 ? '#2c6e3c' : i % 3 === 1 ? '#3f9a54' : '#69c06f', x + i, base - h, 1, h);
      const inner = h - 5;
      if (i > 8 && i < 24 && inner > 0) r(ctx, '#3a2a1c', x + i, base - inner, 1, inner);
    }
    r(ctx, '#8a6239', x + 14, base - 18, 1, 18);
  }
  // 가방과 담요는 거처가 생겨도 옆에 그대로
  const bx = m.camp.shelter === 'bag' ? x + 8 : x + 30;
  r(ctx, INK, bx, base - 10, 10, 10);
  r(ctx, '#f2762e', bx + 1, base - 9, 8, 8);
  r(ctx, '#c4561a', bx + 1, base - 5, 8, 1);
  r(ctx, '#ffd9a0', bx + 3, base - 8, 4, 2);
  r(ctx, INK, bx + 3, base - 12, 4, 2);
  if (m.camp.shelter === 'bag') {
    r(ctx, INK, bx + 11, base - 3, 14, 3);
    r(ctx, '#3b6fd1', bx + 12, base - 2, 12, 1);
    r(ctx, '#f3f0e6', bx + 12, base - 2, 3, 1);
  }
}

function palmGrove(ctx: Ctx, W: number, m: StageModel) {
  sky(ctx, W, 34, m);
  sea(ctx, W, 34, 40, m);
  r(ctx, '#8fbf6a', 0, 39, W, GY - 39);
  r(ctx, '#a9d37f', 0, 39, W, 1);
  for (const f of [0.14, 0.33, 0.52, 0.7, 0.9]) palm(ctx, Math.round(W * f), 44, 20, f > 0.5 ? -3 : 3, true);
  r(ctx, '#e9d59a', 0, GY, W, STAGE_H - GY);
  r(ctx, '#d6bf80', 0, GY, W, 1);
  for (let x = 0; x < W; x++) {
    if (hash(x, 1, 6) < 0.3) r(ctx, '#6aa84f', x, GY - 1 - Math.floor(hash(x, 2, 6) * 2), 1, 2);
    if (hash(x, 3, 6) < 0.08) r(ctx, '#cdb672', x, GY + 3 + Math.floor(hash(x, 4, 6) * 12));
    if (hash(x, 5, 6) < 0.05) r(ctx, '#6aa84f', x, GY + 2 + Math.floor(hash(x, 6, 6) * 12), 1, 2);
  }
  palm(ctx, Math.round(W * 0.07), GY + 5, 38, 6);
  palm(ctx, Math.round(W * 0.9), GY + 6, 34, -7);
  // 떨어진 코코넛
  for (const f of [0.2, 0.74, 0.8]) {
    const x = Math.round(W * f);
    r(ctx, INK, x, GY + 9, 4, 4);
    r(ctx, '#7a5230', x + 1, GY + 10, 2, 2);
  }
}

function jungle(ctx: Ctx, W: number, m: StageModel) {
  const [, , light] = skyPal(m.weather, m.time === 'evening');
  r(ctx, '#173d30', 0, 0, W, GY);
  // 겹겹이 쌓인 잎
  for (const [k, col, top, size] of [
    [1, '#1f4d3a', 4, 9],
    [2, '#2a6347', 10, 8],
    [3, '#35794f', 20, 7],
  ] as const) {
    for (let i = 0; i < W / 9 + 2; i++) {
      const x = i * 9 - 4 + Math.floor(hash(i, k, 11) * 6);
      const y = top + Math.floor(hash(i, k + 3, 11) * 12);
      disc(ctx, col, x, y, size - 3 + Math.floor(hash(i, k + 6, 11) * 4));
    }
  }
  for (let i = 0; i < W / 14; i++) {
    // 나뭇잎 사이로 비치는 하늘
    const x = Math.floor(hash(i, 1, 12) * W);
    const y = 1 + Math.floor(hash(i, 2, 12) * 7);
    r(ctx, light, x, y, 2, 1);
    r(ctx, light, x + 1, y + 1);
  }
  for (const f of [0.08, 0.3, 0.57, 0.78, 0.96]) {
    const x = Math.round(W * f);
    const w = 5 + Math.floor(hash(x, 1, 13) * 3);
    r(ctx, '#2b1f17', x - 1, 0, w + 2, GY + 2);
    r(ctx, '#4a3626', x, 0, w, GY + 2);
    r(ctx, '#644a33', x + 1, 0, 1, GY + 2);
    for (let y = 4; y < GY; y += 7) r(ctx, '#33251a', x + 2, y + Math.floor(hash(x, y, 13) * 3), w - 3, 1);
    // 덩굴
    const vx = x + w + 3;
    const vl = 12 + Math.floor(hash(x, 2, 13) * 16);
    for (let y = 0; y < vl; y++) r(ctx, y % 4 === 3 ? '#8fd67a' : '#4fa35a', vx + (Math.floor(y / 5) % 2), y);
  }
  r(ctx, '#3d5a2e', 0, GY, W, STAGE_H - GY);
  r(ctx, '#58803c', 0, GY, W, 1);
  for (let x = 0; x < W; x++) {
    if (hash(x, 1, 14) < 0.12) r(ctx, '#2f4724', x, GY + 2 + Math.floor(hash(x, 2, 14) * 13), 2, 1);
    if (hash(x, 3, 14) < 0.05) r(ctx, '#6b4a2a', x, GY + 3 + Math.floor(hash(x, 4, 14) * 12), 2, 1);
  }
  for (let i = 0; i < W / 22 + 1; i++) {
    // 고사리
    const x = Math.floor(((i + hash(i, 1, 15)) / (W / 22 + 1)) * W);
    const y = GY + 1 + Math.floor(hash(i, 2, 15) * 3);
    for (let j = 0; j < 4; j++) {
      r(ctx, '#69c06f', x - j, y - j, 1, 2);
      r(ctx, '#3f9a54', x + 1 + j, y - j, 1, 2);
    }
    r(ctx, '#2c6e3c', x, y - 4, 1, 5);
  }
  // 빨간 꽃 하나
  const fx = Math.round(W * 0.2);
  r(ctx, '#e4472f', fx, GY + 8, 3, 1);
  r(ctx, '#e4472f', fx + 1, GY + 7, 1, 3);
  r(ctx, '#ffd84d', fx + 1, GY + 8);
}

function cave(ctx: Ctx, W: number, m: StageModel) {
  r(ctx, '#241f2b', 0, 0, W, STAGE_H);
  for (let i = 0; i < W / 7 + 1; i++) {
    const x = i * 7 + Math.floor(hash(i, 1, 21) * 4);
    r(ctx, '#2f2938', x, 8 + Math.floor(hash(i, 2, 21) * 30), 5 + Math.floor(hash(i, 3, 21) * 6), 2);
    r(ctx, '#3a3345', x + 2, 14 + Math.floor(hash(i, 4, 21) * 28), 4, 1);
  }
  // 동굴 입구로 보이는 바깥
  const [a, b, c] = skyPal(m.weather, m.time === 'evening');
  const mx = Math.round(W * 0.1);
  for (let y = 14; y < GY + 1; y++) {
    const half = Math.round(11 * Math.sqrt(Math.max(0, 1 - ((GY - y) / 36) ** 2)));
    r(ctx, y < 24 ? a : y < 34 ? b : c, mx - half, y, half * 2, 1);
    r(ctx, '#15121a', mx - half - 1, y, 1, 1);
    r(ctx, '#15121a', mx + half, y, 1, 1);
  }
  r(ctx, '#3f9a54', mx - 8, GY - 5, 5, 5);
  r(ctx, '#2c6e3c', mx - 6, GY - 8, 2, 4);
  for (let i = 0; i < W / 11 + 1; i++) {
    // 종유석
    const x = i * 11 + Math.floor(hash(i, 5, 21) * 6);
    const len = 4 + Math.floor(hash(i, 6, 21) * 12);
    for (let y = 0; y < len; y++) {
      const w = Math.max(1, Math.round(5 * (1 - y / len)));
      r(ctx, '#15121a', x - Math.floor(w / 2) - 1, y, w + 2, 1);
      r(ctx, '#3a3345', x - Math.floor(w / 2), y, w, 1);
    }
  }
  r(ctx, '#15121a', 0, 0, W, 2);
  r(ctx, '#4a4252', 0, GY, W, STAGE_H - GY);
  r(ctx, '#6a6072', 0, GY, W, 1);
  // 입구에서 들어오는 빛
  ctx.globalAlpha = 0.14;
  for (let i = 0; i < 6; i++) r(ctx, '#fff1c2', mx - 10 + i * 2, GY + 1 + i * 2, 34 + i * 6, 2);
  ctx.globalAlpha = 1;
  for (let x = 0; x < W; x++) {
    if (hash(x, 1, 22) < 0.12) r(ctx, '#3a3345', x, GY + 3 + Math.floor(hash(x, 2, 22) * 12), 2, 1);
    if (hash(x, 3, 22) < 0.03) r(ctx, '#857a90', x, GY + 2 + Math.floor(hash(x, 4, 22) * 12), 2, 1);
  }
  // 석순은 사람이 서는 가운데를 피해 양옆에만
  for (const [f, h] of [[0.22, 8], [0.9, 12], [0.97, 7]]) rock(ctx, Math.round(W * f), GY + 3, 7, h, '#4a4252', '#6a6072', '#2f2938');
  for (const f of [0.34, 0.5, 0.63, 0.8]) {
    // 벽에 박힌 반짝이는 광석
    const x = Math.round(W * f);
    const y = 18 + Math.floor(hash(x, 2, 23) * 16);
    r(ctx, '#7ad6e0', x, y, 1, 2);
    r(ctx, '#d6f5f8', x, y);
    r(ctx, '#3f8f9a', x + 1, y + 1);
  }
}

function peak(ctx: Ctx, W: number, m: StageModel) {
  sky(ctx, W, GY, m);
  // 구름을 뚫고 솟은 먼 봉우리
  const px = Math.round(W * 0.64);
  for (let i = 0; i < 14; i++) {
    r(ctx, '#6f86a0', px - i, 26 + i, i * 2 + 1, 1);
    if (i < 4) r(ctx, '#f3f7fa', px - i, 26 + i, i + 1, 1);
  }
  // 발아래 깔린 구름바다
  const dull = m.weather === 'storm' || m.weather === 'rain';
  const mist = dull ? '#9aa4ae' : m.time === 'evening' ? '#ffe1c4' : '#ffffff';
  const mistDk = dull ? '#7f8a95' : m.time === 'evening' ? '#f0b89a' : '#d3e2ec';
  r(ctx, mist, 0, 39, W, GY - 39);
  for (let i = 0; i < W / 9 + 1; i++) {
    const x = i * 9 + Math.floor(hash(i, 1, 31) * 5);
    disc(ctx, mist, x, 39, 3 + Math.floor(hash(i, 2, 31) * 3));
    r(ctx, mistDk, x - 4, 42 + Math.floor(hash(i, 3, 31) * 4), 7 + Math.floor(hash(i, 4, 31) * 6), 1);
  }
  // 왼쪽으로 솟은 정상 바위
  const rw = Math.round(W * 0.3);
  for (let x = 0; x < rw; x++) {
    const top = 24 + Math.round((x / rw) ** 1.6 * (GY - 24)) + (hash(x >> 2, 1, 32) < 0.4 ? 1 : 0);
    r(ctx, '#6a6761', x, top, 1, GY - top + 1);
    r(ctx, '#8d8a84', x, top + 1, 1, Math.max(0, Math.round((GY - top) * 0.5)));
    r(ctx, INK, x, top, 1, 1);
  }
  r(ctx, '#8d8a84', 0, GY, W, STAGE_H - GY);
  r(ctx, '#b3b0a8', 0, GY, W, 1);
  for (let x = 0; x < W; x++) {
    if (hash(x, 1, 33) < 0.12) r(ctx, '#6a6761', x, GY + 2 + Math.floor(hash(x, 2, 33) * 13), 3, 1);
    if (hash(x, 3, 33) < 0.05) r(ctx, '#c9c6be', x, GY + 2 + Math.floor(hash(x, 4, 33) * 13), 2, 1);
    if (hash(x, 5, 33) < 0.06) r(ctx, '#6aa84f', x, GY - 1, 1, 2);
  }
  // 누군가 쌓아 둔 돌탑
  const cx = Math.round(W * 0.86);
  rock(ctx, cx, GY + 4, 11, 5);
  rock(ctx, cx + 2, GY, 8, 4);
  rock(ctx, cx + 3, GY - 3, 5, 3);
}

function wreck(ctx: Ctx, W: number, m: StageModel) {
  beachBase(ctx, W, m);
  // 모래에 처박혀 기운 선체
  const x0 = Math.round(W * 0.66);
  for (let x = x0; x < W; x++) {
    const d = x - x0;
    const broken = d < 7 ? Math.floor(hash(d, 1, 41) * 9) + (7 - d) : 0;
    const top = 20 - Math.round(d * 0.2) + broken;
    const bottom = GY + 4;
    if (top >= bottom) continue;
    r(ctx, '#34405e', x, top, 1, bottom - top);
    r(ctx, INK, x, top, 1, 1);
    const red = top + 23;
    if (red < bottom) {
      r(ctx, '#f3f0e6', x, red - 1, 1, 1);
      r(ctx, '#9c2f36', x, red, 1, bottom - red);
    }
    if (hash(x, 2, 41) < 0.1) r(ctx, '#7a4e2b', x, top + 3 + Math.floor(hash(x, 3, 41) * 8), 1, 4);
    if (d === 0 || (d < 7 && hash(d, 4, 41) < 0.5)) r(ctx, INK, x, top, 1, 2);
  }
  for (let d = 14; x0 + d < W - 3; d += 15) {
    const y = 20 - Math.round(d * 0.2) + 7;
    disc(ctx, INK, x0 + d, y, 3);
    disc(ctx, '#d8c27a', x0 + d, y, 2);
    disc(ctx, '#1d4e7a', x0 + d, y, 1);
  }
  // 부러진 돛대
  for (let i = 0; i < 16; i++) r(ctx, i % 5 === 4 ? '#5a3a22' : '#8a6239', x0 + 24 - Math.round(i * 0.4), 14 - i, 2, 1);
  crate(ctx, Math.round(W * 0.08), GY + 5, 10);
  crate(ctx, Math.round(W * 0.08) + 11, GY + 6, 7);
  rock(ctx, Math.round(W * 0.26), GY + 3, 9, 5);
  // 떠다니는 널빤지
  r(ctx, '#7c5333', Math.round(W * 0.34), 40, 9, 1);
  r(ctx, '#b9875a', Math.round(W * 0.34), 39, 9, 1);
}

const BACKDROP = { camp, beach, palm: palmGrove, jungle, cave, peak, wreck } as const;

// ─────────────── 날씨·불 ───────────────

function campfire(ctx: Ctx, x: number, t: number, evening: boolean) {
  const base = FOOT + 4;
  if (evening) {
    ctx.globalAlpha = 0.16;
    disc(ctx, '#ffb547', x + 5, base - 6, 15);
    disc(ctx, '#ffe27a', x + 5, base - 6, 9);
    ctx.globalAlpha = 1;
  }
  r(ctx, INK, x - 1, base - 3, 12, 3);
  r(ctx, '#8d8a84', x, base - 2, 3, 2);
  r(ctx, '#b3b0a8', x + 4, base - 2, 2, 2);
  r(ctx, '#8d8a84', x + 7, base - 2, 3, 2);
  r(ctx, '#6b4a2a', x + 1, base - 4, 8, 1);
  r(ctx, '#4a3626', x + 2, base - 5, 6, 1);
  const f = t % 3;
  const h = 7 + (f === 1 ? 2 : 0);
  for (let i = 0; i < h; i++) {
    const w = Math.max(1, Math.round(6 * (1 - i / h))) + (i === 1 ? 1 : 0);
    const sway = i > 2 ? (f === 2 ? 1 : f === 0 ? -1 : 0) : 0;
    r(ctx, '#f2762e', x + 5 - Math.floor(w / 2) + sway, base - 6 - i, w, 1);
    if (w > 2) r(ctx, '#ffd84d', x + 5 - Math.floor(w / 2) + 1 + sway, base - 6 - i, w - 2, 1);
  }
  r(ctx, '#ffd84d', x + 2 + ((t * 3) % 7), base - 14 - (t % 4), 1, 1);
}

function weatherFx(ctx: Ctx, W: number, m: StageModel, t: number) {
  if (m.scene === 'cave') return;
  const w = m.weather;
  if (w === 'rain' || w === 'storm') {
    const n = Math.round((W * (w === 'storm' ? 0.55 : 0.3)) / (m.scene === 'jungle' ? 2 : 1));
    ctx.globalAlpha = 0.75;
    for (let i = 0; i < n; i++) {
      const speed = 5 + Math.floor(hash(i, 3, 51) * 3);
      const y = (Math.floor(hash(i, 2, 51) * STAGE_H) + t * speed) % (STAGE_H + 6);
      const x = (Math.floor(hash(i, 1, 51) * (W + 20)) - Math.floor(y / 3) + W) % W;
      r(ctx, '#dbeaf5', x, y - 3, 1, 3);
    }
    ctx.globalAlpha = 1;
    if (w === 'storm' && t % 29 === 5) {
      ctx.globalAlpha = 0.4;
      r(ctx, '#ffffff', 0, 0, W, STAGE_H);
      ctx.globalAlpha = 1;
    }
  } else if (w === 'fog') {
    for (let i = 0; i < 5; i++) {
      ctx.globalAlpha = 0.3;
      const y = 8 + i * 11;
      const off = Math.round(Math.sin(t / 9 + i * 1.7) * 8);
      r(ctx, '#f4f6f6', -10 + off, y, W + 20, 6);
      ctx.globalAlpha = 0.18;
      r(ctx, '#f4f6f6', -10 - off, y - 2, W + 20, 10);
    }
    ctx.globalAlpha = 1;
  } else if (w === 'hot' && m.time !== 'evening') {
    ctx.globalAlpha = 0.07;
    r(ctx, '#ff9d2e', 0, 0, W, STAGE_H);
    ctx.globalAlpha = 1;
  }
}

// ─────────────── 한 프레임 ───────────────

/** 주인공은 가운데 왼쪽, 사건 주인공은 마주 보는 자리, 나머지는 바깥으로 */
const SLOTS = [-13, 9, 31, -37, 53];

let bgKey = '';
let bg: HTMLCanvasElement | null = null;

function backdrop(m: StageModel, W: number): HTMLCanvasElement {
  const key = `${m.scene}|${m.weather}|${m.time}|${m.camp.shelter}|${W}`;
  if (bg && key === bgKey) return bg;
  const [c, ctx] = canvas(W, STAGE_H);
  BACKDROP[m.scene](ctx, W, m);
  bgKey = key;
  bg = c;
  return c;
}

/** t: 프레임 번호 (초당 6장쯤). 멈춘 그림이 필요하면 0 */
export function drawStage(ctx: Ctx, m: StageModel, W: number, t: number): void {
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 1;
  ctx.drawImage(backdrop(m, W), 0, 0);
  if (m.scene === 'camp' || m.scene === 'beach' || m.scene === 'wreck') glints(ctx, W, 30, GY, t);
  const cx = Math.floor(W / 2);
  const solo = m.cast.length === 1;
  // 주인공이 맨 앞에 보이도록 뒤에서부터 그린다
  for (let i = Math.min(m.cast.length, SLOTS.length) - 1; i >= 0; i--) {
    const slot = solo ? -4 : SLOTS[i];
    drawPerson(ctx, m.cast[i].look, cx + slot, slot > 0, t, i);
  }
  if (m.pet) drawPet(ctx, m.pet, cx + (solo ? -27 : -32), t);
  if (m.time === 'evening') {
    ctx.globalAlpha = m.scene === 'cave' ? 0.1 : 0.2;
    r(ctx, '#2c2054', 0, 0, W, STAGE_H);
    ctx.globalAlpha = 1;
  }
  if (m.scene === 'camp' && m.camp.fire) campfire(ctx, Math.min(W - 14, cx + 72), t, m.time === 'evening');
  weatherFx(ctx, W, m, t);
}

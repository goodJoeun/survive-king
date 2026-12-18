/**
 * 섬 사건 무대의 도트 그림 (외부 이미지 없음).
 * 준비 단계에서 조종하던 그 주인공(prep/pixelArt.ts)을 옷만 갈아입혀 섬에 세운다.
 * 원본 해상도는 높이 64px, 너비는 화면에 맞춰 달라진다. EventStage가 정수배로 키워 쓴다.
 */
import { YARD_H, drawCampBack, drawCampYard, drawFresh } from './campArt';
import type { PropId, Weather } from '../content/types';
import { PLAYER_PAL, PLAYER_ROWS } from '../prep/pixelArt';
import type { Look, StageModel } from './scene';

type Ctx = CanvasRenderingContext2D;

export const STAGE_H = 64;
/** 이 무대의 높이. 캠프에 앞마당이 생기면 아래로 넓어진다 */
export function stageHeight(m: StageModel): number {
  return m.scene === 'camp' && m.camp.yard ? YARD_H : STAGE_H;
}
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

/** 두 색을 섞는다 (k=0 이면 a, 1 이면 b) */
function mix(a: string, b: string, k: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * k).toString(16).padStart(2, '0')).join('')}`;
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
  /** 꾀죄죄한 정도 0~3. 노인은 처음부터 누더기라 0 */
  wear: number;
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
  let out: Omit<Kit, 'wear'>;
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
  const wear = look.outfit === 'hermit' ? 0 : look.wear;
  if (wear > 0) {
    // 볕에 그을린다
    const tan = [0, 0.1, 0.2, 0.3][wear];
    out.pal.S = mix(out.pal.S, '#a5673c', tan);
    out.pal.s = mix(out.pal.s, '#7d4a28', tan);
  }
  // 회사원은 넥타이를 풀어 머리에 맨다
  if (wear >= 2 && look.outfit === 'office') out.pal.W = out.pal.O;
  if (look.face === 'red') Object.assign(out.pal, { S: '#f2a08a', s: '#d9765f' });
  if (look.face === 'green') Object.assign(out.pal, { S: '#c6d49a', s: '#a3b579' });
  if (look.face === 'pale') Object.assign(out.pal, { S: '#ebdccf', s: '#c9b8aa' });
  return { ...out, wear };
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

type Pose = 'stand' | 'sit' | 'cheer';

/** 만세 자세: 팔 없는 몸통 위에 치켜든 양팔을 따로 그린다 */
const BODY_NOARM = [
  '.....KKOOOKK....',
  '....KOOWOOOOK...',
  '....KOOWOOOOK...',
  '....KOOWOOOOK...',
  '....KoOOOOOoK...',
  '....KoOOOOOoK...',
  '.....KBBBBBBK...',
];

const spriteCache = new Map<string, HTMLCanvasElement>();

/** bent: 고개를 떨군 굽은 등. blink: 눈 감음 */
function sprite(look: Look, pose: Pose, bent: boolean, blink: boolean): HTMLCanvasElement {
  const key = `${look.outfit}|${look.variant}|${look.face}|${pose}|${look.wear}${+look.beardGrows}${+look.bandage}${+bent}${+blink}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const [c, ctx] = canvas(SPR_W, SPR_H);
  const k = kit(look);
  const pal = blink ? { ...k.pal, E: k.pal.S } : k.pal;
  const wear = k.wear;
  const sit = pose === 'sit';
  const cheer = pose === 'cheer';
  const y0 = HEADROOM + (sit ? 5 : 0);
  const hx = bent ? 1 : 0;
  const hy = y0 + (bent ? 1 : 0);
  // 굽은 등: 머리를 앞으로 한 칸, 아래로 한 칸 (목 줄은 뺀다)
  paintRows(ctx, bent ? PLAYER_ROWS.head.slice(0, 8) : PLAYER_ROWS.head, pal, hx, hy);
  paintRows(ctx, cheer ? BODY_NOARM : PLAYER_ROWS.body, pal, 0, y0 + 9);
  paintRows(ctx, sit ? SIT_LEGS : PLAYER_ROWS.legs, pal, 0, y0 + 16);

  // ── 섬에서 보낸 날: 옷부터 해진다
  if (wear >= 1) {
    r(ctx, pal.o, 6, y0 + 11);
    r(ctx, pal.o, 10, y0 + 13);
    if (!cheer) r(ctx, pal.S, 8, y0 + 13, 2, 1); // 걷어붙인 소매
  }
  if (wear >= 2) {
    r(ctx, INK, 7, y0 + 15);
    r(ctx, INK, 10, y0 + 15); // 뜯긴 밑단
    if (!sit) r(ctx, pal.S, 7, y0 + 20, 2, 1); // 무릎 구멍
  }
  if (wear >= 3) {
    if (!cheer) r(ctx, pal.S, 8, y0 + 11, 2, 2); // 소매가 없어졌다
    if (sit) {
      r(ctx, pal.S, 10, y0 + 17, 4, 1);
      r(ctx, pal.s, 14, y0 + 17);
    } else {
      // 반바지가 된 바지, 맨발
      r(ctx, pal.S, 7, y0 + 19, 3, 3);
      r(ctx, pal.s, 7, y0 + 22, 4, 1);
    }
  }
  if (wear >= 2) {
    // 뒷머리가 목덜미를 덮는다
    r(ctx, INK, hx + 4, hy + 7);
    r(ctx, pal.H, hx + 5, hy + 7);
    if (!bent) {
      r(ctx, INK, 5, y0 + 8);
      r(ctx, pal.H, 6, y0 + 8);
    }
    if (wear >= 3) {
      r(ctx, INK, 4, y0 + 9);
      r(ctx, pal.H, 5, y0 + 9);
      r(ctx, INK, 3, y0 + 10);
      r(ctx, pal.H, 4, y0 + 10);
    }
  }
  if (look.beardGrows && !k.beard && wear >= 1) {
    if (wear === 1) {
      // 까칠한 수염 자국
      const stub = mix(pal.S, pal.H, 0.4);
      r(ctx, stub, hx + 9, hy + 7, 3, 1);
      r(ctx, stub, hx + 11, hy + 6);
    } else {
      r(ctx, pal.H, hx + 10, hy + 6, 2, 1);
      r(ctx, pal.H, hx + 8, hy + 7, 4, 1);
      if (!bent) r(ctx, pal.H, 8, y0 + 8, 2, 1);
      if (wear >= 3) {
        r(ctx, pal.H, 9, y0 + 9, 3, 2);
        r(ctx, pal.h, 10, y0 + 11, 2, 1);
      }
    }
  }

  drawHat(ctx, k.hat, hx, hy);
  if (wear >= 2) {
    if (look.outfit === 'office') {
      // 머리에 맨 넥타이
      r(ctx, '#d23a24', hx + 5, hy + 3, 7, 1);
      r(ctx, '#d23a24', hx + 3, hy + 4, 1, 2);
      r(ctx, '#a8321f', hx + 3, hy + 6);
    } else if (k.hat === 'toque') {
      r(ctx, '#d9cfb8', hx + 6, hy - 1, 2, 1);
      r(ctx, '#d9cfb8', hx + 9, hy - 2);
    } else if (k.hat === 'none') {
      // 뻗친 머리
      r(ctx, INK, hx + 8, hy);
      r(ctx, INK, hx + 10, hy);
    }
  }
  if (k.glasses) {
    r(ctx, '#bfe4f7', hx + 10, hy + 5);
    r(ctx, INK, hx + 8, hy + 5, 2, 1);
  }
  if (k.camo) {
    for (const [x, y] of [[5, 1], [9, 1], [6, 2], [10, 3], [6, 4], [10, 5]]) r(ctx, '#3d5226', x, y0 + 9 + y);
    if (!sit && wear < 3) for (const [x, y] of [[7, 0], [9, 1], [8, 3], [7, 5]]) r(ctx, '#33441f', x, y0 + 16 + y);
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
    if (!sit) r(ctx, G, 10, y0 + 17, 1, 3);
  }
  if (cheer) {
    // 뒤쪽 팔, 앞쪽 팔 (소매가 없어지면 맨팔)
    for (const x of [1, 13]) {
      r(ctx, INK, x, y0 + 3, 3, 8);
      r(ctx, pal.S, x + 1, y0 + 4, 1, 2);
      r(ctx, wear >= 3 ? pal.S : pal.B, x + 1, y0 + 6, 1, 4);
    }
  }
  if (look.bandage) {
    if (cheer) r(ctx, '#ffffff', 14, y0 + 7);
    else r(ctx, '#ffffff', 8, y0 + 12, 2, 1);
    if (k.hat === 'none') {
      r(ctx, '#ffffff', hx + 5, hy + 3, 7, 1);
      r(ctx, '#e4472f', hx + 10, hy + 3);
    } else if (!sit) {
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

function sparkle(ctx: Ctx, x: number, y: number) {
  r(ctx, '#ffe27a', x - 1, y, 3, 1);
  r(ctx, '#ffe27a', x, y - 1, 1, 3);
  r(ctx, '#ffffff', x, y);
}

/** 지금 이 사람이 하는 동작 (판정 결과 반응, 모닥불 자리) */
interface Act {
  pose: Pose;
  bent: boolean;
  /** 폴짝 뛴 높이 (음수가 위) */
  dy: number;
  /** 꽈당 엎어짐 */
  lying: boolean;
  mark: 'spark' | 'lines' | 'bang' | null;
}

function drawPerson(ctx: Ctx, look: Look, cx: number, flip: boolean, t: number, seed: number, act: Act) {
  if (act.lying) {
    // 앞으로 엎어져 눈을 감았다. 머리 위로 별이 돈다
    ctx.globalAlpha = 0.2;
    r(ctx, '#000000', cx - 18, FOOT - 1, 27, 2);
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(cx + 9, FOOT - 13);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(sprite(look, 'stand', false, true), 0, 0);
    ctx.restore();
    if (t < 7) {
      ctx.globalAlpha = 0.85;
      const puff = Math.min(3, 1 + Math.floor(t / 2));
      disc(ctx, '#f6e9bd', cx - 19 - t, FOOT - 1, puff);
      disc(ctx, '#f6e9bd', cx + 12 + t, FOOT - 1, puff);
      ctx.globalAlpha = 1;
    }
    for (let k = 0; k < 3; k++) {
      const a = t * 0.8 + (k * Math.PI * 2) / 3;
      sparkle(ctx, cx + 1 + Math.round(Math.cos(a) * 8), FOOT - 17 + Math.round(Math.sin(a) * 2));
    }
    return;
  }
  const blink = (t + seed * 7) % 23 === 0;
  const sit = act.pose === 'sit';
  const spr = sprite(look, act.pose, act.bent, blink);
  const x = cx - SPR_W / 2;
  const y = FOOT - SPR_H + act.dy;
  ctx.globalAlpha = 0.2;
  r(ctx, '#000000', cx - (sit ? 4 : 5), FOOT - 1, sit ? 13 : 10, 2);
  ctx.globalAlpha = 1;
  if (flip) {
    ctx.save();
    ctx.translate(x + SPR_W, y);
    ctx.scale(-1, 1);
    ctx.drawImage(spr, 0, 0);
    ctx.restore();
  } else ctx.drawImage(spr, x, y);
  const headTop = y + HEADROOM + (sit ? 5 : 0) + (act.bent ? 1 : 0);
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
  if (act.mark === 'spark') {
    const on = Math.floor(t / 2) % 2;
    for (const [k, [dx, ddy]] of [[-11, 0], [10, -5], [12, 8], [-10, 10]].entries()) {
      if (k % 2 === on) sparkle(ctx, cx + dx, above + ddy);
    }
  } else if (act.mark === 'lines') {
    // 풀 죽은 세로줄과 한숨
    if (!look.cloud) for (let k = 0; k < 3; k++) r(ctx, '#34405e', cx - 4 + k * 3, above - 6 + (k % 2), 1, 4);
    const puff = t % 12;
    if (puff < 6) {
      ctx.globalAlpha = 0.9 - puff * 0.12;
      r(ctx, '#f3f0e6', cx + dir * (8 + puff), headTop + 7 - Math.floor(puff / 2), 2, 2);
      ctx.globalAlpha = 1;
    }
  } else if (act.mark === 'bang') {
    r(ctx, INK, cx - 2, above - 10, 5, 8);
    r(ctx, '#ffffff', cx - 1, above - 9, 3, 6);
    r(ctx, '#e4472f', cx, above - 8, 1, 3);
    r(ctx, '#e4472f', cx, above - 4);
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

/** dy: 앞줄에 앉힐 때 아래로 내리는 만큼, hop: 폴짝 뛴 높이 */
function drawPet(ctx: Ctx, kind: 'dog' | 'cat', x: number, t: number, dy = 0, hop = 0) {
  const rows = kind === 'dog' ? DOG : CAT;
  const y = FOOT + 2 - rows.length + dy + hop;
  ctx.globalAlpha = 0.2;
  r(ctx, '#000000', x + 1, FOOT + 1 + dy, rows[0].length - 2, 2);
  ctx.globalAlpha = 1;
  paintRows(ctx, rows, kind === 'dog' ? DOG_PAL : CAT_PAL, x, y);
  // 꼬리 흔들기
  if (Math.floor(t / 2) % 2 === 0) {
    r(ctx, INK, x, y + 1, 2, 1);
    r(ctx, kind === 'dog' ? DOG_PAL.B : CAT_PAL.G, x, y + 2);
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
  const lx = Math.round(W * 0.04) + 20;
  r(ctx, INK, lx, GY + 2, 18, 5);
  r(ctx, '#9a6f45', lx + 1, GY + 3, 16, 3);
  r(ctx, '#c08f5e', lx + 1, GY + 3, 16, 1);
  r(ctx, '#e8c9a0', lx + 15, GY + 4, 2, 1);
  const sx = Math.round(W * 0.3);
  r(ctx, '#e4472f', sx, GY + 12, 3, 1);
  r(ctx, '#e4472f', sx + 1, GY + 11, 1, 3);
}

function camp(ctx: Ctx, W: number, m: StageModel) {
  beachBase(ctx, W, m);
  if (m.camp.yard) {
    r(ctx, '#e9d59a', 0, STAGE_H, W, YARD_H - STAGE_H);
    for (let x = 0; x < W; x++) {
      if (hash(x, 21, 2) < 0.2) r(ctx, '#cdb672', x, STAGE_H + Math.floor(hash(x, 22, 2) * (YARD_H - STAGE_H)));
      if (hash(x, 23, 2) < 0.08) r(ctx, '#f6e9bd', x, STAGE_H + Math.floor(hash(x, 24, 2) * (YARD_H - STAGE_H - 1)), 2, 1);
    }
  }
  drawCampBack(ctx, m.camp, W);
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
  else if (m.camp.shelter === 'lean_to') {
    // 장대에 잎을 기대 세운 바람막이
    for (let i = 0; i < 24; i++) {
      const h = Math.round(15 * (1 - i / 24));
      if (h <= 0) continue;
      r(ctx, INK, x + i, base - h - 1, 1, h + 1);
      r(ctx, i % 3 === 0 ? '#2c6e3c' : i % 3 === 1 ? '#5f9a4a' : '#8fb862', x + i, base - h, 1, h);
    }
    r(ctx, INK, x - 1, base - 17, 2, 17);
    r(ctx, '#8a6239', x - 1, base - 16, 1, 16);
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
  if (m.camp.yard) drawCampYard(ctx, m.camp, W);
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

/** 배 위에 서는 사람 수에 맞춘 갑판의 왼쪽·오른쪽 끝 */
function deckSpan(m: StageModel, W: number): [number, number] {
  const cx = Math.floor(W / 2);
  const n = m.cast.length;
  return n <= 2 ? [cx - 34, cx + 26] : n <= 4 ? [cx - 50, cx + 46] : [cx - 50, cx + 66];
}

/** 항해 중: 사방이 바다, 발밑에 배 */
function openSea(ctx: Ctx, W: number, m: StageModel) {
  sky(ctx, W, 30, m);
  sea(ctx, W, 30, STAGE_H, m);
  const boat = m.boat ?? 'raft';
  const [l, rr] = deckSpan(m, W);
  const w = rr - l;
  const deck = FOOT - 1;
  // 돛대와 돛
  const mast = l + Math.round(w * 0.62);
  if (boat === 'raft' || boat === 'pirate') {
    const top = boat === 'pirate' ? 2 : 10;
    const cloth = boat === 'pirate' ? '#d9cdb4' : '#f3f0e6';
    r(ctx, INK, mast - 1, top, 4, deck - top);
    r(ctx, '#8a6239', mast, top, 2, deck - top);
    for (let i = 0; i < 24; i++) {
      const sw = Math.round(8 + Math.sin((i / 24) * Math.PI) * (boat === 'pirate' ? 12 : 8));
      r(ctx, INK, mast + 3, top + 2 + i, sw + 1, 1);
      r(ctx, i % 6 === 5 ? mix(cloth, '#8a7a5a', 0.25) : cloth, mast + 3, top + 2 + i, sw, 1);
    }
    // 기운 자국
    r(ctx, boat === 'pirate' ? '#9c2f36' : '#f2b632', mast + 7, top + 12, 5, 4);
  }
  // 물에 비친 그림자
  ctx.globalAlpha = 0.22;
  r(ctx, '#0b2233', l + 2, deck + 8, w - 4, 2);
  ctx.globalAlpha = 1;
  if (boat === 'raft') {
    for (let i = 0; i < 3; i++) {
      const y = deck + i * 3;
      r(ctx, INK, l + i, y, w - i * 2, 4);
      r(ctx, i === 0 ? '#c08f5e' : '#a8743f', l + 1 + i, y + 1, w - 2 - i * 2, 2);
      for (let x = l + 8; x < rr - 4; x += 14) r(ctx, '#e8d9b0', x + i, y + 1, 2, 2);
    }
  } else {
    const body = boat === 'pirate' ? '#3a2a1c' : boat === 'canoe' ? '#8a5a2b' : '#5f7f8f';
    const trim = boat === 'pirate' ? '#9c2f36' : boat === 'canoe' ? '#c58d52' : '#f3f0e6';
    for (let i = 0; i < 9; i++) {
      r(ctx, INK, l - 4 + i, deck + i, w + 8 - i * 2, 1);
      if (i < 8) r(ctx, i === 1 ? trim : body, l - 3 + i, deck + i, w + 6 - i * 2, 1);
    }
    r(ctx, INK, l - 5, deck - 3, 3, 4);
    r(ctx, INK, rr + 2, deck - 3, 3, 4);
    if (boat === 'pirate') for (let x = l + 2; x < rr; x += 9) r(ctx, INK, x, deck - 4, 1, 4);
  }
}

/** 맹그로브: 물에 선 나무들, 얽힌 뿌리와 갯벌 */
function mangrove(ctx: Ctx, W: number, m: StageModel) {
  sky(ctx, W, 26, m);
  r(ctx, '#5f9b86', 0, 24, W, 24);
  sea(ctx, W, 34, GY, m);
  // 먼 나무 벽
  for (let i = 0; i < W / 8 + 1; i++) disc(ctx, '#3f7a5c', i * 8 + Math.floor(hash(i, 1, 51) * 5), 26 + Math.floor(hash(i, 2, 51) * 4), 5);
  r(ctx, '#356a50', 0, 30, W, 4);
  for (const f of [0.06, 0.27, 0.68, 0.93]) {
    const x = Math.round(W * f);
    // 거미 다리처럼 벌어진 뿌리
    for (let k = -4; k <= 4; k++) for (let j = 0; j < 14; j++) r(ctx, k % 2 ? '#4a3524' : '#6b4d33', x + Math.round((k * j) / 4.5), 38 + j, 1, 1);
    r(ctx, '#3a281b', x - 2, 16, 5, 24);
    r(ctx, '#5c4330', x - 1, 16, 2, 24);
    disc(ctx, '#255c3c', x - 5, 14, 8);
    disc(ctx, '#2f7249', x + 4, 11, 9);
    disc(ctx, '#49955c', x, 8, 6);
    r(ctx, '#7fc07a', x - 2, 5, 3, 1);
  }
  // 진흙
  r(ctx, '#7a6552', 0, GY, W, STAGE_H - GY);
  r(ctx, '#957d66', 0, GY, W, 1);
  for (let x = 0; x < W; x++) {
    if (hash(x, 1, 52) < 0.14) r(ctx, '#5f4d3e', x, GY + 2 + Math.floor(hash(x, 2, 52) * 13), 2, 1);
    if (hash(x, 3, 52) < 0.05) r(ctx, '#a9c7bd', x, GY + 3 + Math.floor(hash(x, 4, 52) * 11), 4, 1);
    if (hash(x, 5, 52) < 0.03) {
      // 흙을 뚫고 올라온 숨뿌리
      const y = GY + 2 + Math.floor(hash(x, 6, 52) * 10);
      r(ctx, '#4a3524', x, y - 3, 1, 4);
    }
  }
  // 손 흔드는 게
  for (const f of [0.18, 0.83]) {
    const x = Math.round(W * f);
    r(ctx, '#d9493a', x, GY + 10, 4, 2);
    r(ctx, '#f0b56a', x + 4, GY + 8, 2, 2);
  }
}

/** 폭포: 바위벽과 쏟아지는 물, 물안개 */
function falls(ctx: Ctx, W: number, m: StageModel) {
  sky(ctx, W, 14, m);
  r(ctx, '#4f5a55', 0, 6, W, GY - 6);
  for (let i = 0; i < W / 6 + 1; i++) {
    const x = i * 6 + Math.floor(hash(i, 1, 61) * 4);
    const y = 8 + Math.floor(hash(i, 2, 61) * 34);
    r(ctx, '#39423f', x, y, 5, 2);
    r(ctx, '#6b7770', x + 1, y - 1, 3, 1);
  }
  for (let x = 0; x < W; x++) {
    const h = 3 + Math.floor(hash(x >> 1, 3, 61) * 5);
    r(ctx, '#2f7249', x, 4, 1, h);
    if (hash(x, 4, 61) < 0.2) r(ctx, '#5fae6a', x, 4 + h - 1);
  }
  // 물줄기
  const cx = Math.round(W * 0.74);
  for (let x = -13; x <= 13; x++) {
    const col = Math.abs(x) < 4 ? '#f3fbff' : Math.abs(x) < 9 ? '#bfe6f3' : '#7fc4dc';
    r(ctx, col, cx + x, 5, 1, GY - 7);
    for (let y = 8; y < GY - 4; y += 5) if (hash(x, y, 62) < 0.45) r(ctx, '#ffffff', cx + x, y, 1, 3);
  }
  // 소와 물안개
  r(ctx, '#2f7f94', Math.round(W * 0.42), GY - 3, W - Math.round(W * 0.42), 6);
  r(ctx, '#6fc3d4', Math.round(W * 0.45), GY - 2, W - Math.round(W * 0.45), 1);
  ctx.globalAlpha = 0.55;
  for (let i = 0; i < 16; i++) disc(ctx, '#eaf7fb', cx - 22 + i * 3, GY - 4 - Math.floor(hash(i, 5, 61) * 7), 2 + Math.floor(hash(i, 6, 61) * 3));
  ctx.globalAlpha = 1;
  // 바닥
  r(ctx, '#6a6761', 0, GY, W, STAGE_H - GY);
  r(ctx, '#8d8a84', 0, GY, W, 1);
  r(ctx, '#3f93a8', Math.round(W * 0.55), GY, W, 4);
  for (let x = 0; x < W; x++) {
    if (hash(x, 1, 63) < 0.12) r(ctx, '#4f4c47', x, GY + 4 + Math.floor(hash(x, 2, 63) * 11), 3, 1);
    if (hash(x, 3, 63) < 0.08) r(ctx, '#5fae6a', x, GY + 1 + Math.floor(hash(x, 4, 63) * 3), 1, 2);
  }
  rock(ctx, Math.round(W * 0.1), GY + 4, 14, 9);
  rock(ctx, Math.round(W * 0.55), GY + 4, 9, 5);
  if (m.weather === 'sunny' || m.weather === 'hot') {
    // 물안개에 걸린 무지개
    for (const [k, c] of [[0, '#e4674f'], [1, '#f2c94c'], [2, '#6fbf73'], [3, '#5aa7d6']] as const) for (let a = 0; a < 18; a++) r(ctx, c, cx - 30 + a, GY - 10 - Math.round(Math.sqrt(Math.max(0, 180 - (a - 9) ** 2)) * 0.7) + k, 1, 1);
  }
}

/** 대나무숲: 푸른 장대들이 겹겹이 */
function bambooGrove(ctx: Ctx, W: number, m: StageModel) {
  const [, , light] = skyPal(m.weather, m.time === 'evening');
  r(ctx, '#2c5a45', 0, 0, W, GY);
  for (let i = 0; i < W / 10; i++) r(ctx, light, Math.floor(hash(i, 1, 71) * W), 1 + Math.floor(hash(i, 2, 71) * 12), 3, 1);
  for (const [k, step, dark, mid, hi] of [
    [1, 7, '#356b4c', '#3f7b57', '#4b8a63'],
    [2, 11, '#3f7d45', '#5a9c52', '#79b866'],
    [3, 23, '#4f8a3c', '#78b04e', '#a7d36f'],
  ] as const) {
    for (let x0 = 2; x0 < W; x0 += step) {
      const x = x0 + Math.floor(hash(x0, k, 72) * 5);
      const w = k + 1;
      if (k === 3) r(ctx, INK, x - 1, 0, w + 2, GY + 1);
      r(ctx, dark, x, 0, w, GY);
      r(ctx, mid, x, 0, Math.max(1, w - 1), GY);
      if (w > 2) r(ctx, hi, x + 1, 0, 1, GY);
      for (let y = 3 + Math.floor(hash(x, k, 73) * 6); y < GY; y += 9 + k) r(ctx, k === 3 ? '#33582a' : dark, x, y, w, 1);
      // 댓잎
      if (hash(x, k + 5, 73) < 0.7) {
        const ly = 4 + Math.floor(hash(x, k + 6, 73) * 16);
        for (let j = 0; j < 6; j++) r(ctx, k === 1 ? '#4b8a63' : '#8cc763', x + w + j, ly + Math.floor(j / 2), 2, 1);
      }
    }
  }
  r(ctx, '#8a8a52', 0, GY, W, STAGE_H - GY);
  r(ctx, '#a6a667', 0, GY, W, 1);
  for (let x = 0; x < W; x++) {
    if (hash(x, 1, 74) < 0.2) r(ctx, '#6f6f3e', x, GY + 2 + Math.floor(hash(x, 2, 74) * 13), 3, 1);
    if (hash(x, 3, 74) < 0.1) r(ctx, '#c9c67e', x, GY + 2 + Math.floor(hash(x, 4, 74) * 13), 2, 1);
  }
  // 죽순
  for (const f of [0.12, 0.3, 0.86]) {
    const x = Math.round(W * f);
    for (let j = 0; j < 7; j++) r(ctx, j % 2 ? '#8a6a3e' : '#b08c55', x - Math.floor((7 - j) / 3) + 2, GY + 3 - j + 4, Math.max(1, Math.floor((7 - j) / 2) + 1), 1);
  }
}

/** 등대 곶: 바위 끝의 등대와 열린 바다 */
function lighthouse(ctx: Ctx, W: number, m: StageModel) {
  sky(ctx, W, 34, m);
  sea(ctx, W, 34, GY + 1, m);
  // 곶
  r(ctx, '#7f7a70', 0, GY, W, STAGE_H - GY);
  r(ctx, '#a39d90', 0, GY, W, 1);
  for (let x = 0; x < Math.round(W * 0.45); x++) {
    const top = GY - Math.max(0, Math.round((1 - x / (W * 0.45)) * 9)) + (hash(x >> 2, 1, 81) < 0.4 ? 1 : 0);
    r(ctx, '#6a665d', x, top, 1, GY - top + 1);
    r(ctx, '#8d887b', x, top, 1, 1);
  }
  for (let x = 0; x < W; x++) {
    if (hash(x, 2, 82) < 0.12) r(ctx, '#625e56', x, GY + 2 + Math.floor(hash(x, 3, 82) * 13), 3, 1);
    if (hash(x, 4, 82) < 0.06) r(ctx, '#7fa05c', x, GY - 1, 1, 2);
  }
  // 등대
  const bx = Math.round(W * 0.2);
  for (let y = 12; y < GY - 3; y++) {
    const half = 6 + Math.floor((y - 12) / 9);
    r(ctx, INK, bx - half - 1, y, half * 2 + 2, 1);
    r(ctx, Math.floor((y - 12) / 8) % 2 ? '#e6dfcf' : '#b34a3a', bx - half, y, half * 2, 1);
    r(ctx, '#cfc6b2', bx + half - 2, y, 2, 1);
  }
  r(ctx, INK, bx - 8, 9, 16, 3);
  r(ctx, '#6a665d', bx - 7, 10, 14, 1);
  r(ctx, INK, bx - 5, 3, 10, 7);
  const lit = !!m.lamp;
  r(ctx, lit ? '#ffe9a0' : '#5f7680', bx - 4, 4, 8, 5);
  r(ctx, lit ? '#ffffff' : '#7f96a0', bx - 1, 5, 2, 3);
  r(ctx, INK, bx - 6, 1, 12, 2);
  r(ctx, INK, bx - 2, GY - 12, 5, 9);
  r(ctx, '#5a3a22', bx - 1, GY - 11, 3, 8);
  if (lit) {
    ctx.globalAlpha = m.time === 'evening' ? 0.32 : 0.14;
    for (let i = 0; i < W - bx; i += 1) r(ctx, '#fff1c2', bx + 5 + i, 6 - Math.floor(i / 14), 1, 2 + Math.floor(i / 7));
    ctx.globalAlpha = 1;
  }
  rock(ctx, Math.round(W * 0.9), GY + 4, 14, 8);
}

const BACKDROP = {
  camp, beach, palm: palmGrove, jungle, cave, peak, wreck, mangrove, falls, bamboo: bambooGrove, lighthouse, sea: openSea,
} as const;

// ─────────────── 날씨·불 ───────────────

/** glow: 저녁 불가. 둘러앉은 사람들까지 닿는 불빛을 깐다 */
function campfire(ctx: Ctx, x: number, t: number, glow: boolean) {
  const base = FOOT + (glow ? 3 : 4);
  if (glow) {
    const flick = t % 3 === 1 ? 1 : 0;
    // 가장자리가 티 나지 않게 옅은 원을 여러 겹
    ctx.globalAlpha = 0.045;
    for (const rad of [34, 30, 26, 22, 18]) disc(ctx, '#ffb547', x + 5, base - 7, rad + flick);
    ctx.globalAlpha = 0.14;
    disc(ctx, '#ffb547', x + 5, base - 6, 13 + flick);
    disc(ctx, '#ffe27a', x + 5, base - 6, 8);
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
  const H = stageHeight(m);
  if (w === 'rain' || w === 'storm') {
    const n = Math.round((W * (w === 'storm' ? 0.55 : 0.3)) / (m.scene === 'jungle' || m.scene === 'bamboo' ? 2 : 1));
    ctx.globalAlpha = 0.75;
    for (let i = 0; i < n; i++) {
      const speed = 5 + Math.floor(hash(i, 3, 51) * 3);
      const y = (Math.floor(hash(i, 2, 51) * H) + t * speed) % (H + 6);
      const x = (Math.floor(hash(i, 1, 51) * (W + 20)) - Math.floor(y / 3) + W) % W;
      r(ctx, '#dbeaf5', x, y - 3, 1, 3);
    }
    ctx.globalAlpha = 1;
    if (w === 'storm' && t % 29 === 5) {
      ctx.globalAlpha = 0.4;
      r(ctx, '#ffffff', 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  } else if (w === 'fog') {
    for (let i = 0; i < Math.ceil((H - 9) / 11); i++) {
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
    r(ctx, '#ff9d2e', 0, 0, W, H);
    ctx.globalAlpha = 1;
  }
}

// ─────────────── 사건 소품 ───────────────

/** 문자열 도트를 발바닥 줄에 맞춰 그린다. 원본은 오른쪽을 보고, 기본은 뒤집어 주인공을 마주 본다 */
function art(ctx: Ctx, rows: readonly string[], pal: Record<string, string>, cx: number, lift = 0, flip = true) {
  const w = rows[0].length;
  const ox = cx - Math.floor(w / 2);
  const oy = FOOT + 1 - rows.length - lift;
  ctx.globalAlpha = 0.2;
  r(ctx, '#000000', ox + 1, FOOT, w - 2, 2);
  ctx.globalAlpha = 1;
  rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      const col = pal[row[flip ? w - 1 - x : x]];
      if (col) r(ctx, col, ox + x, oy + y);
    }
  });
}

const BOAR = [
  '......KKKKKKKK....',
  '....KKBBbBBbBBKK..',
  '...KBBBBBBBBBBBBK.',
  '..KBBBBBBBBBBBBEBK',
  '.KKBBBBBBBBBBBBBBK',
  'K.KBBBBBBBBBBBBBKW',
  '...KBBBBBBBBBBBKK.',
  '....KKBBKKKKKBBK..',
  '.....KBK.....KBK..',
  '......KK......KK..',
];
const MONKEY = [
  '....KKKK..',
  '...KMMMMK.',
  '...KMFFFMK',
  '...KFEFEFK',
  '.K.KMFFFMK',
  'KMKKMMMMK.',
  'K.KMMFFMK.',
  '.KKMMFFMK.',
  '..KMMMMMK.',
  '...KMKKMK.',
  '...KK..KK.',
];
const SNAKE = [
  '.........KK.',
  '........KGGK',
  '.KKKKK..KEGK',
  'KGGGGGKKGGKR',
  'KGgGgGGGGK..',
  '.KGGGGGGK...',
  '..KKKKKK....',
];
const TURTLE = [
  '....KKKKKK....',
  '..KKSSsSSSKK..',
  '.KSSsSSSsSSSKK',
  'KKSSSSsSSSSKGK',
  'KKKKKKKKKKKGEK',
  '..KGK...KGKKK.',
  '..KK....KK....',
];
const CRAB = ['R.....R', '.RRRRR.', '.RKRKR.', 'R.R.R.R'];
const MUSHROOM = ['..KKKKK..', '.KRRWRRK.', 'KRWRRRWRK', 'KKKKKKKKK', '...KCK...', '...KCK...', '...KKK...'];
const BALL = ['..KKKK..', '.KWWWWK.', 'KWWKWWWK', 'KWEWWEWK', 'KKWWWWKK', 'KWWeeWWK', '.KWWWWK.', '..KKKK..'];

/** 소품으로 서는 사람들: 쓰러진 조난자, 다친 승무원, 먼저 온 노인 */
const EXTRA: Look = {
  outfit: 'generic', variant: 4242, face: 'normal', bandage: false, cloud: false, sweat: false, germ: false,
  hunched: false, sitting: false, wear: 1, beardGrows: false,
};
const SEATED: Act = { pose: 'sit', bent: false, dy: 0, lying: false, mark: null };

function hasSea(m: StageModel): boolean {
  return m.scene === 'camp' || m.scene === 'beach' || m.scene === 'wreck' || m.scene === 'lighthouse' || m.scene === 'sea';
}

function shipAt(ctx: Ctx, x: number, t: number, pirate: boolean) {
  const y = 31; // 수평선
  const hull = pirate ? '#3a2a1c' : '#34405e';
  r(ctx, hull, x - 10, y - 3, 21, 1);
  r(ctx, hull, x - 9, y - 2, 19, 1);
  r(ctx, pirate ? '#2b1f17' : '#9c2f36', x - 8, y - 1, 17, 1);
  ctx.globalAlpha = 0.5;
  r(ctx, '#f2fbff', x - 7, y, 15, 1);
  ctx.globalAlpha = 1;
  if (pirate) {
    r(ctx, '#3a2a1c', x, y - 14, 1, 11);
    r(ctx, INK, x - 6, y - 12, 12, 7);
    r(ctx, '#f3f0e6', x - 2, y - 11, 4, 3);
    r(ctx, INK, x - 1, y - 10);
    r(ctx, INK, x + 1, y - 10);
    r(ctx, '#f3f0e6', x - 1, y - 8, 2, 1);
    r(ctx, '#e4472f', x + 1, y - 15, 3, 2);
  } else {
    r(ctx, '#f3f0e6', x - 5, y - 6, 10, 3);
    r(ctx, '#8fd0f0', x - 4, y - 5, 2, 1);
    r(ctx, '#8fd0f0', x - 1, y - 5, 2, 1);
    r(ctx, '#8fd0f0', x + 2, y - 5, 2, 1);
    r(ctx, '#d23a24', x + 1, y - 9, 2, 3);
    // 굴뚝 연기
    for (let k = 0; k < 4; k++) {
      const drift = (Math.floor(t / 2) + k * 2) % 8;
      ctx.globalAlpha = 0.85 - drift * 0.09;
      disc(ctx, '#e6e6e6', x + 1 - drift, y - 11 - drift, drift > 4 ? 2 : 1);
    }
    ctx.globalAlpha = 1;
  }
}

type PropDraw = (ctx: Ctx, x: number, t: number, m: StageModel, W: number) => void;

/** x: 땅에 놓는 소품의 가운데. 하늘·바다 소품은 화면 너비 W 로 자리를 잡는다 */
const PROPS: Record<PropId, PropDraw> = {
  castaway: (ctx, x) => {
    // 하늘을 보고 쓰러진 사람
    ctx.globalAlpha = 0.2;
    r(ctx, '#000000', x - 13, FOOT, 27, 2);
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(x - 14, FOOT + 5);
    ctx.rotate(-Math.PI / 2);
    ctx.drawImage(sprite(EXTRA, 'stand', false, true), 0, 0);
    ctx.restore();
  },
  crewman: (ctx, x, t) => {
    rock(ctx, x + 2, FOOT + 1, 12, 13);
    drawPerson(ctx, { ...EXTRA, outfit: 'crew', variant: 7, bandage: true }, x, true, t, 5, { ...SEATED, bent: true });
  },
  hermit: (ctx, x, t) => {
    drawPerson(ctx, { ...EXTRA, outfit: 'hermit', variant: 5 }, x + 4, true, t, 5, SEATED);
    // 꼬치에 꿴 생선을 굽는 작은 불
    campfire(ctx, x - 18, t, false);
    r(ctx, '#6b4a2a', x - 16, FOOT - 9, 9, 1);
    r(ctx, '#9fb9c9', x - 15, FOOT - 11, 5, 2);
    r(ctx, INK, x - 11, FOOT - 11);
  },
  boar: (ctx, x, t) => art(ctx, BOAR, { K: INK, B: '#6b4a3a', b: '#8a6450', E: '#e4472f', W: '#f3f0e6' }, x + (t % 4 < 2 ? 0 : -1)),
  monkey: (ctx, x, t) => art(ctx, MONKEY, { K: INK, M: '#8a5a2b', F: '#e3b98a', E: INK }, x, t % 8 < 2 ? 1 : 0),
  snake: (ctx, x) => art(ctx, SNAKE, { K: INK, G: '#6aa84f', g: '#ffd84d', E: INK, R: '#e4472f' }, x),
  turtle: (ctx, x) => art(ctx, TURTLE, { K: INK, S: '#5f8f4a', s: '#3f6b34', G: '#9fc27a', E: INK }, x),
  crabs: (ctx, x, t) => {
    const pal = { R: '#e4472f', K: INK };
    for (const [dx, lift, k] of [[-8, -3, 0], [3, -5, 1], [11, -2, 2]]) {
      art(ctx, CRAB, pal, x + dx + (Math.floor(t / 2 + k) % 2 ? 1 : -1), lift, false);
    }
  },
  bats: (ctx, x, t, m) => {
    const col = m.scene === 'cave' ? '#8a7aa8' : '#3a2a4a';
    for (let k = 0; k < 5; k++) {
      const bx = x - 22 + k * 10 + Math.round(Math.sin(t / 2 + k * 1.9) * 3);
      const by = 14 + (k % 2) * 8 + Math.round(Math.cos(t / 3 + k) * 2);
      const up = (t + k) % 2 === 0;
      r(ctx, col, bx - 1, by, 3, 2);
      r(ctx, col, bx - 3, by + (up ? -1 : 1), 2, 1);
      r(ctx, col, bx + 2, by + (up ? -1 : 1), 2, 1);
      r(ctx, '#e4472f', bx, by);
    }
  },
  shark: (ctx, _x, t, m, W) => {
    if (!hasSea(m)) return;
    const x = Math.round(W * 0.6 + Math.sin(t / 9) * W * 0.12);
    for (let i = 0; i < 6; i++) r(ctx, i < 2 ? '#7f8b98' : '#5f6b78', x - i, 35 + i, i + 2, 1);
    r(ctx, '#f2fbff', x - 8, 41, 13, 1);
    r(ctx, '#f2fbff', x - 11 - (t % 3), 42, 4, 1);
  },
  whale: (ctx, x) => {
    // 모래에 올라온 고래
    const base = FOOT + 1;
    for (let i = 0; i < 40; i++) {
      const h = Math.round(13 * Math.sin((Math.min(i, 34) / 34) * Math.PI) ** 0.6);
      if (h < 1) continue;
      r(ctx, INK, x - 16 + i, base - h - 1, 1, h + 1);
      r(ctx, '#55606e', x - 16 + i, base - h, 1, h);
      r(ctx, '#c9d3d9', x - 16 + i, base - Math.max(1, Math.round(h * 0.3)), 1, Math.max(1, Math.round(h * 0.3)));
    }
    r(ctx, INK, x + 21, base - 9, 5, 4);
    r(ctx, '#55606e', x + 22, base - 8, 3, 2);
    r(ctx, INK, x - 9, base - 8);
  },
  ship: (ctx, _x, t, m, W) => {
    if (hasSea(m)) shipAt(ctx, m.scene === 'sea' ? Math.round(W * 0.12) : Math.round(W * 0.5) + 22, t, false);
  },
  pirate: (ctx, _x, t, m, W) => {
    if (hasSea(m)) shipAt(ctx, m.scene === 'sea' ? Math.round(W * 0.12) : Math.round(W * 0.5) + 22, t, true);
  },
  plane: (ctx, _x, t, m, W) => {
    if (m.scene === 'cave' || m.scene === 'jungle' || m.scene === 'bamboo') return;
    const x = ((t * 2 + Math.round(W * 0.35)) % (W + 40)) - 20;
    r(ctx, INK, x - 1, 8, 14, 5);
    r(ctx, '#f3f0e6', x, 9, 12, 3);
    r(ctx, '#d23a24', x, 9, 12, 1);
    r(ctx, INK, x - 1, 5, 3, 4);
    r(ctx, '#d23a24', x, 6, 1, 3);
    r(ctx, '#8fd0f0', x + 9, 10, 2, 1);
    r(ctx, INK, x + 4, 12, 5, 2);
    r(ctx, '#9fb9c9', x + 5, 12, 3, 1);
    r(ctx, INK, x + 13, t % 2 ? 7 : 9, 1, t % 2 ? 7 : 3);
  },
  meteor: (ctx, _x, t, m, W) => {
    if (m.scene === 'cave' || m.scene === 'jungle' || m.scene === 'bamboo') return;
    for (let k = 0; k < 4; k++) {
      const phase = (t * 2 + k * 11) % 34;
      if (phase > 13) continue;
      const hx = Math.round(W * (0.3 + hash(k, 1, 61) * 0.65)) - phase * 2;
      const hy = 2 + Math.floor(hash(k, 2, 61) * 8) + phase;
      for (let i = 0; i < 6; i++) {
        ctx.globalAlpha = 1 - i * 0.16;
        r(ctx, i === 0 ? '#ffffff' : '#ffe27a', hx + i * 2, hy - i, 2, 1);
      }
      ctx.globalAlpha = 1;
    }
  },
  bottle: (ctx, x) => {
    const base = FOOT + 2;
    r(ctx, INK, x - 3, base - 9, 6, 9);
    r(ctx, '#7fd0b0', x - 2, base - 8, 4, 8);
    r(ctx, '#d6f5e8', x - 2, base - 8, 1, 6);
    r(ctx, '#f3f0e6', x - 1, base - 6, 2, 4);
    r(ctx, INK, x - 2, base - 12, 4, 3);
    r(ctx, '#7fd0b0', x - 1, base - 11, 2, 2);
    r(ctx, '#c98a4b', x - 1, base - 13, 2, 2);
  },
  crate: (ctx, x) => {
    crate(ctx, x - 9, FOOT + 2, 12);
    crate(ctx, x + 4, FOOT + 3, 8);
    r(ctx, '#3b6fd1', x - 6, FOOT - 11, 6, 2);
  },
  chest: (ctx, x, t) => {
    const base = FOOT + 2;
    r(ctx, INK, x - 8, base - 10, 16, 10);
    r(ctx, '#8a5a2b', x - 7, base - 6, 14, 5);
    r(ctx, '#a8743f', x - 7, base - 9, 14, 3);
    r(ctx, '#c58d52', x - 7, base - 9, 14, 1);
    r(ctx, INK, x - 8, base - 6, 16, 1);
    for (const dx of [-5, 3]) r(ctx, '#e8c06a', x + dx, base - 9, 2, 8);
    r(ctx, '#ffd84d', x - 1, base - 7, 2, 3);
    if (t % 10 < 3) sparkle(ctx, x + 6, base - 12);
  },
  mushroom: (ctx, x) => {
    const pal = { K: INK, R: '#e4472f', W: '#ffffff', C: '#f3e2bd' };
    art(ctx, MUSHROOM, pal, x - 5, 0, false);
    art(ctx, MUSHROOM.slice(0, 5).concat(['...KKK...']), pal, x + 6, -2, false);
  },
  statue: (ctx, x) => {
    // 이끼 낀 돌 얼굴
    const base = FOOT + 2;
    r(ctx, INK, x - 6, base - 23, 12, 23);
    r(ctx, '#8d8a84', x - 5, base - 22, 10, 22);
    r(ctx, '#b3b0a8', x - 5, base - 22, 2, 22);
    r(ctx, '#6a6761', x + 3, base - 22, 2, 22);
    r(ctx, INK, x - 4, base - 18, 8, 1);
    r(ctx, INK, x - 3, base - 16, 2, 2);
    r(ctx, INK, x + 1, base - 16, 2, 2);
    r(ctx, '#6a6761', x - 1, base - 14, 2, 4);
    r(ctx, INK, x - 3, base - 8, 6, 1);
    r(ctx, '#5fa35a', x - 5, base - 22, 4, 2);
    r(ctx, '#5fa35a', x + 2, base - 5, 3, 3);
    r(ctx, '#3f9a54', x - 5, base - 20, 2, 2);
  },
  footprints: (ctx, x) => {
    for (let i = 0; i < 6; i++) {
      const fx = x - 12 + i * 7;
      const fy = FOOT + 2 + (i % 2) * 3;
      r(ctx, '#9c8348', fx, fy, 3, 2);
      r(ctx, '#9c8348', fx + 4, fy, 1, 1);
    }
  },
  sos: (ctx, x) => {
    // 돌 하나가 2×1px, 글자 하나가 6×5px
    const stone = (gx: number, gy: number) => r(ctx, '#55524d', x - 11 + gx, FOOT + 3 + gy, 2, 1);
    const S = [[1, 0], [2, 0], [0, 1], [1, 2], [2, 3], [0, 4], [1, 4]];
    const O = [[1, 0], [0, 1], [2, 1], [0, 2], [2, 2], [0, 3], [2, 3], [1, 4]];
    [S, O, S].forEach((letter, i) => letter.forEach(([gx, gy]) => stone(i * 8 + gx * 2, gy)));
  },
  helicopter: (ctx, _x, t, m, W) => {
    if (m.scene === 'cave' || m.scene === 'jungle' || m.scene === 'bamboo') return;
    const x = Math.round(W * 0.74 + Math.sin(t / 5) * 3);
    const y = 9 + Math.round(Math.cos(t / 4) * 1);
    const blade = t % 2 ? 18 : 11;
    r(ctx, INK, x - blade, y - 3, blade * 2 + 2, 1);
    r(ctx, INK, x, y - 3, 2, 4);
    r(ctx, INK, x - 6, y, 17, 10);
    r(ctx, '#f3f0e6', x - 5, y + 1, 15, 8);
    r(ctx, '#6fc3ee', x + 4, y + 2, 5, 4);
    r(ctx, '#d9493a', x - 3, y + 3, 5, 2);
    r(ctx, '#d9493a', x - 2, y + 2, 2, 4);
    r(ctx, INK, x - 17, y + 2, 12, 4);
    r(ctx, '#f3f0e6', x - 16, y + 3, 11, 2);
    r(ctx, INK, x - 18, t % 2 ? y - 2 : y, 2, t % 2 ? 8 : 4);
    r(ctx, INK, x - 5, y + 12, 15, 1);
    r(ctx, INK, x - 3, y + 10, 1, 2);
    r(ctx, INK, x + 7, y + 10, 1, 2);
    // 내려온 줄과 흩날리는 모래
    r(ctx, '#6b4a2a', x + 1, y + 12, 1, 20);
    for (let k = 0; k < 8; k++) {
      ctx.globalAlpha = 0.6;
      r(ctx, '#f6e9bd', x - 24 + ((k * 13 + t * 5) % 50), GY + 2 + (k % 4) * 3, 3, 1);
    }
    ctx.globalAlpha = 1;
  },
  lantern: (ctx, x, t) => {
    const base = FOOT + 1;
    const glow = 11 + (t % 4 === 1 ? 1 : 0);
    const lit = t % 14 < 9;
    if (lit) {
      ctx.globalAlpha = 0.16;
      disc(ctx, '#ffd84d', x, base - 6, glow);
      disc(ctx, '#ffe9a8', x, base - 6, 6);
      ctx.globalAlpha = 1;
    }
    r(ctx, INK, x - 3, base - 10, 7, 10);
    r(ctx, lit ? '#ffd84d' : '#5a4a3a', x - 2, base - 8, 5, 6);
    if (lit) r(ctx, '#fff7cf', x, base - 7, 1, 4);
    r(ctx, '#6b4a2a', x - 2, base - 2, 5, 1);
    r(ctx, INK, x - 1, base - 12, 3, 2);
  },
  lights: (ctx, _x, t, m, W) => {
    if (!hasSea(m)) return;
    // 수평선에 흔들리지 않는 불빛 몇 개
    for (let k = 0; k < 6; k++) {
      // 바다에서는 돛에 가리지 않게 왼쪽 수평선에
      const lx = Math.round(W * (m.scene === 'sea' ? 0.04 + k * 0.035 : 0.56 + k * 0.066));
      const on = (t + k * 5) % 17 > 1;
      r(ctx, on ? '#fff3b0' : '#c98a00', lx, 28 - (k % 3 === 1 ? 1 : 0), 2, 2);
      if (on) {
        ctx.globalAlpha = 0.5;
        r(ctx, '#ffe27a', lx, 31 + (k % 2), 1, 2);
        ctx.globalAlpha = 1;
      }
    }
  },
  volcano: (ctx, _x, t, m, W) => {
    if (m.scene === 'cave') return;
    // 멀리 연기를 뿜는 산
    const px = Math.round(W * 0.82);
    for (let y = 0; y < 22; y++) {
      const half = 3 + Math.round(y * 0.95);
      r(ctx, y < 4 ? '#5a3a36' : '#4a4650', px - half, GY - 26 + y, half * 2, 1);
    }
    r(ctx, '#ff7a2a', px - 3, GY - 27, 6, 2);
    r(ctx, '#ffd84d', px - 1, GY - 27, 2, 1);
    for (let i = 0; i < 9; i++) r(ctx, i % 3 ? '#ff6a2a' : '#ffb04d', px + Math.round(Math.sin(i * 1.3) * 2), GY - 25 + i * 2, 1, 2);
    for (let k = 0; k < 7; k++) {
      const up = (t + k * 5) % 35;
      ctx.globalAlpha = Math.max(0, 0.8 - up / 45);
      disc(ctx, k % 2 ? '#4f4a52' : '#6b656e', px + Math.round(Math.sin((up + k) / 5) * 3) + Math.round(up / 4), GY - 29 - Math.round(up * 0.7), 2 + Math.floor(up / 8));
    }
    ctx.globalAlpha = 1;
    // 날리는 재
    for (let i = 0; i < 18; i++) {
      const y = (Math.floor(hash(i, 2, 91) * STAGE_H) + t * (1 + (i % 2))) % STAGE_H;
      r(ctx, '#b9b3ab', (Math.floor(hash(i, 1, 91) * W) + Math.round(Math.sin((t + i) / 6) * 3) + W) % W, y);
    }
  },
  pot: (ctx, x, t) => {
    const base = FOOT + 1;
    r(ctx, '#5a3a1e', x - 6, base - 2, 13, 2);
    r(ctx, t % 2 ? '#ff8a2a' : '#ffb04d', x - 4, base - 5, 9, 3);
    r(ctx, INK, x - 6, base - 13, 13, 9);
    r(ctx, '#79848e', x - 5, base - 12, 11, 7);
    r(ctx, '#c9d3d9', x - 4, base - 11, 2, 5);
    r(ctx, INK, x - 8, base - 11, 2, 2);
    r(ctx, INK, x + 7, base - 11, 2, 2);
    for (let k = 0; k < 3; k++) {
      const up = (t + k * 4) % 12;
      ctx.globalAlpha = Math.max(0, 0.7 - up / 16);
      r(ctx, '#f3f7fa', x - 3 + k * 3 + (up % 4 < 2 ? 0 : 1), base - 15 - up, 2, 2);
    }
    ctx.globalAlpha = 1;
  },
  lamp: (ctx, x, t) => {
    const base = FOOT + 1;
    r(ctx, INK, x - 3, base - 9, 7, 9);
    r(ctx, t % 6 < 4 ? '#ffd84d' : '#e8b64c', x - 2, base - 7, 5, 5);
    r(ctx, '#fff7cf', x, base - 6, 1, 3);
    r(ctx, INK, x - 1, base - 12, 3, 3);
    ctx.globalAlpha = 0.16;
    disc(ctx, '#ffd84d', x, base - 5, 10 + (t % 5 === 0 ? 1 : 0));
    ctx.globalAlpha = 1;
  },
  volleyball: (ctx, x) => art(ctx, BALL, { K: INK, W: '#f3f0e6', E: '#34405e', e: '#34405e' }, x, 0, false),
};

// ─────────────── 한 프레임 ───────────────

/** 주인공은 가운데 왼쪽, 사건 주인공은 마주 보는 자리, 나머지는 바깥으로 */
const SLOTS = [-13, 9, 31, -37, 53];
/** 저녁 모닥불: 불을 가운데 두고 양옆으로 둘러앉는다 */
const FIRE_SLOTS = [-21, 21, -38, 38, -55];
/** 폴짝 한 번 (프레임마다 높이) */
const HOP = [0, -2, -4, -5, -4, -2, 0, 0];

function acting(m: StageModel, i: number, t: number): Act {
  const look = m.cast[i].look;
  const down = look.sitting; // 체력이 바닥나 주저앉은 사람은 뛰지 못한다
  const act: Act = {
    pose: m.fireside || down ? 'sit' : 'stand',
    bent: look.hunched || (m.fireside && down),
    dy: 0,
    lying: false,
    mark: null,
  };
  const me = i === 0;
  switch (m.reaction) {
    case 'crit': // 다 같이 만세
      if (!down) {
        act.pose = 'cheer';
        act.dy = HOP[(t + i * 3) % HOP.length];
      }
      if (me) act.mark = 'spark';
      break;
    case 'ok': // 주인공만 한 번 폴짝
      if (me && t < 10) {
        if (!down) {
          act.pose = 'cheer';
          act.dy = HOP[Math.min(t, HOP.length - 1)];
        }
        act.mark = 'spark';
      }
      break;
    case 'fail':
      if (me) {
        act.bent = true;
        act.mark = 'lines';
      }
      break;
    case 'fumble': // 주인공은 꽈당, 나머지는 깜짝
      if (me) {
        if (t < 2 && !down) {
          act.pose = 'stand';
          act.dy = t - 3;
        } else act.lying = true;
      } else if (t >= 2 && t < 14) act.mark = 'bang';
      break;
    default:
  }
  return act;
}

let bgKey = '';
let bg: HTMLCanvasElement | null = null;

function backdrop(m: StageModel, W: number): HTMLCanvasElement {
  const key = `${m.scene}|${m.weather}|${m.time}|${m.camp.shelter}|${m.scene === 'camp' ? [m.camp.yard, m.camp.rank, m.camp.pennants, m.camp.built, m.camp.wip, m.camp.made].join(';') : ''}|${m.lamp ? 1 : 0}|${W}|${m.scene === 'sea' ? `${m.boat}:${deckSpan(m, W)[1]}` : ''}`;
  if (bg && key === bgKey) return bg;
  const [c, ctx] = canvas(W, stageHeight(m));
  BACKDROP[m.scene](ctx, W, m);
  bgKey = key;
  bg = c;
  return c;
}

/** 떨어지는 물과 물안개 */
function fallsFx(ctx: Ctx, W: number, t: number) {
  const cx = Math.round(W * 0.74);
  for (let i = 0; i < 26; i++) {
    const x = cx - 12 + i;
    const y = 5 + ((Math.floor(hash(i, 1, 95) * 40) + t * 5) % (GY - 14));
    r(ctx, '#ffffff', x, y, 1, 4);
  }
  ctx.globalAlpha = 0.35;
  for (let i = 0; i < 6; i++) disc(ctx, '#f3fbff', cx - 16 + i * 6 + Math.round(Math.sin((t + i * 3) / 4) * 2), GY - 4 - ((t + i * 2) % 7), 3);
  ctx.globalAlpha = 1;
}

/** t: 프레임 번호 (초당 6장쯤). 멈춘 그림이 필요하면 0 */
export function drawStage(ctx: Ctx, m: StageModel, W: number, t: number): void {
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 1;
  ctx.drawImage(backdrop(m, W), 0, 0);
  if (m.scene === 'camp' || m.scene === 'beach' || m.scene === 'wreck') glints(ctx, W, 30, GY, t);
  else if (m.scene === 'lighthouse') glints(ctx, W, 36, GY, t);
  else if (m.scene === 'falls') fallsFx(ctx, W, t);
  else if (m.scene === 'sea') glints(ctx, W, 30, FOOT - 2, t);
  const cx = Math.floor(W / 2);
  const solo = m.cast.length === 1;
  const slots = m.fireside ? FIRE_SLOTS : SLOTS;
  if (m.prop) {
    // 소품은 사람들이 서지 않는 오른쪽 빈자리에 (다섯 명이 다 서면 왼쪽 끝)
    const n = m.cast.length;
    const at = m.fireside ? (n <= 2 ? 44 : 60) : n <= 2 ? 34 : n <= 4 ? 55 : -62;
    // 배 위에서는 등불만 갑판에 놓이고, 나머지는 뱃전 너머에 있다
    const [dl, dr] = m.scene === 'sea' ? deckSpan(m, W) : [0, 0];
    const x = m.scene !== 'sea' ? cx + at : m.prop === 'lantern' ? dr - 6 : n <= 4 ? dr + 18 : dl - 14;
    PROPS[m.prop](ctx, x, t, m, W);
  }
  // 주인공이 맨 앞에 보이도록 뒤에서부터 그린다
  for (let i = Math.min(m.cast.length, slots.length) - 1; i >= 0; i--) {
    const slot = solo && !m.fireside ? -4 : slots[i];
    drawPerson(ctx, m.cast[i].look, cx + slot, slot > 0, t, i, acting(m, i, t));
  }
  if (m.pet) {
    const hop = m.reaction === 'crit' ? HOP[(t + 4) % HOP.length] : 0;
    // 불가에서는 사람들 앞줄에 엎드린다
    if (m.fireside) drawPet(ctx, m.pet, cx - 36, t, 5, hop);
    else drawPet(ctx, m.pet, cx + (solo ? -27 : -32), t, 0, hop);
  }
  if (m.time === 'evening') {
    ctx.globalAlpha = m.scene === 'cave' ? 0.1 : 0.2;
    r(ctx, '#2c2054', 0, 0, W, stageHeight(m));
    ctx.globalAlpha = 1;
  }
  if (m.scene === 'camp' && m.camp.fire) {
    if (m.fireside) campfire(ctx, cx - 5, t, true);
    else campfire(ctx, Math.min(W - 14, cx + 72), t, false);
  }
  if (m.scene === 'sea') {
    // 뱃전에 부서지는 물결
    const [l, rr] = deckSpan(m, W);
    const rough = m.weather === 'storm' || m.weather === 'rain';
    for (let x = l - 12; x < rr + 12; x += 3) {
      const y = FOOT + 6 + Math.round(Math.sin((x + t * 3) / 5) * (rough ? 2 : 1));
      r(ctx, rough ? '#9fb9c9' : '#dff3fb', x, y, 2, 1);
      if (rough && (x + t) % 7 === 0) r(ctx, '#f2fbff', x, y - 3, 1, 2);
    }
  }
  weatherFx(ctx, W, m, t);
  if (m.scene === 'camp') drawFresh(ctx, m.camp, W, t);
}

/** 직업 선택 화면용 정지 초상. 플레이 중의 스프라이트와 팔레트를 그대로 쓴다. */
export function drawJobPortrait(ctx: Ctx, look: Look): void {
  ctx.clearRect(0, 0, 32, 40);
  ctx.imageSmoothingEnabled = false;
  ctx.save();
  ctx.translate(0, -19);
  drawPerson(ctx, look, 16, false, 1, 0, { pose: 'stand', bent: false, dy: 0, lying: false, mark: null });
  ctx.restore();
}

/**
 * 표지의 주인공. 게임 속 회사원(갈색 머리·흰 셔츠·빨간 넥타이)을 표지와 같은 1px 격자로 크게 그린다.
 * 16×24 스프라이트를 늘리면 도트 크기가 어긋나므로 따로 그린다.
 * 턱을 괴고 무엇을 챙길지 고민하는 중이다. 왼쪽(가방)을 본다.
 */
import { P, type PixelContext } from './pixels';

export const HERO_W = 54;
export const HERO_H = 98;
/** 표지에서 서 있는 자리 */
export const HERO_AT = { x: 163, y: 100 } as const;

type Point = readonly [number, number];
type Shape = readonly [color: string, inside: (x: number, y: number) => boolean];

const C = {
  hair: '#6b3f22', hairLight: '#8f5a35', hairDark: '#4f2c17',
  skin: '#f5c9a0', skinDark: '#d9a27a', blush: '#eda384',
  shirt: P.white, shirtDark: '#cfc9b8', shirtLine: '#a39d8d',
  tie: P.red, tieDark: P.redDark,
  pants: '#3a3f4a', pantsLight: '#525a69', pantsDark: '#2a2e37', cuff: '#697283',
} as const;

const poly = (color: string, points: readonly Point[]): Shape => [color, (x, y) => {
  let inside = false;
  const px = x + 0.5, py = y + 0.5;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i], [bx, by] = points[j];
    if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}];
const rect = (color: string, x: number, y: number, w = 1, h = 1): Shape => [color, (px, py) => px >= x && px < x + w && py >= y && py < y + h];

/** 한 덩이씩 겹쳐 쌓는다. 덩이마다 바깥에 1px 먹선을 두른다 */
class Figure {
  readonly cells: (string | null)[] = Array(HERO_W * HERO_H).fill(null);

  part(shapes: readonly Shape[], line: string = P.ink) {
    const own: (string | null)[] = Array(HERO_W * HERO_H).fill(null);
    for (const [color, inside] of shapes)
      for (let y = 0; y < HERO_H; y++) for (let x = 0; x < HERO_W; x++) if (inside(x, y)) own[y * HERO_W + x] = color;
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= HERO_W || y >= HERO_H ? null : own[y * HERO_W + x]);
    for (let y = 0; y < HERO_H; y++) for (let x = 0; x < HERO_W; x++) {
      const i = y * HERO_W + x;
      if (own[i]) this.cells[i] = own[i];
      else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) this.cells[i] = line;
    }
  }

  /** 이미 칠한 곳 위에 먹선 없이 덧칠한다 */
  ink(shapes: readonly Shape[]) {
    for (const [color, inside] of shapes)
      for (let y = 0; y < HERO_H; y++) for (let x = 0; x < HERO_W; x++) {
        const i = y * HERO_W + x;
        if (this.cells[i] && inside(x, y)) this.cells[i] = color;
      }
  }
}

function pose(blink: boolean, sway: boolean): (string | null)[] {
  const f = new Figure();

  // ── 다리: 걷어 올린 정장 바지에 맨발
  f.part([
    poly(C.skin, [[33, 84], [39, 84], [40, 92], [43, 94], [43, 96], [31, 96], [31, 93]]),
    rect(C.skinDark, 37, 86, 2, 7), rect(C.skinDark, 33, 95, 10, 1),
  ]);
  f.part([
    poly(C.pants, [[27, 64], [40, 64], [41, 84], [31, 84]]),
    poly(C.pantsDark, [[36, 66], [40, 64], [41, 84], [38, 84]]),
    rect(C.cuff, 31, 82, 10, 3),
  ]);
  f.part([
    poly(C.skin, [[19, 84], [25, 84], [26, 92], [27, 94], [27, 96], [14, 96], [14, 94], [18, 92]]),
    rect(C.skinDark, 23, 86, 2, 7), rect(C.skinDark, 16, 95, 11, 1),
  ]);
  f.part([
    poly(C.pants, [[17, 64], [33, 64], [30, 72], [28, 84], [17, 84]]),
    poly(C.pantsLight, [[18, 66], [20, 66], [20, 82], [18, 82]]),
    poly(C.pantsDark, [[27, 67], [32, 66], [29, 73], [27, 84], [25, 84]]),
    rect(C.cuff, 17, 82, 11, 3),
  ]);

  // ── 몸통: 구겨진 흰 셔츠, 느슨한 넥타이
  f.part([
    poly(C.shirt, [[17, 38], [23, 35], [33, 35], [39, 38], [41, 45], [40, 65], [17, 65], [16, 46]]),
    poly(C.shirtDark, [[35, 41], [40, 41], [40, 65], [33, 65], [35, 56]]),
    rect(C.shirtLine, 19, 60, 5, 1), rect(C.shirtDark, 18, 61, 4, 1), rect(C.shirtLine, 30, 62, 4, 1),
    rect(P.woodDark, 17, 64, 23, 2), rect(P.gold, 22, 64, 4, 2),
  ]);
  f.ink([
    poly(C.skin, [[21, 35], [30, 35], [26, 41], [24, 41]]),
    rect(C.skinDark, 22, 35, 8, 2),
    poly(C.shirt, [[18, 37], [21, 34], [25, 41], [21, 43]]),
    poly(C.shirt, [[33, 37], [30, 34], [25, 41], [29, 43]]),
    rect(C.shirtLine, 21, 43, 2, 1), rect(C.shirtLine, 23, 42, 1, 1), rect(C.shirtLine, 28, 43, 2, 1), rect(C.shirtLine, 27, 42, 1, 1),
  ]);
  const tail = sway ? 1 : 0;
  f.part([
    poly(C.tie, [[23, 41], [28, 41], [27, 45], [24, 45]]),
    poly(C.tie, [[24, 45], [27, 45], [29 + tail, 58], [26 + tail, 63], [23 + tail, 58]]),
    poly(C.tieDark, [[26, 45], [27, 45], [29 + tail, 58], [26 + tail, 63], [26 + tail, 56]]),
    rect(C.tieDark, 24, 44, 3, 1),
  ], C.tieDark);

  // ── 팔짱 낀 쪽 팔: 소매를 걷고 다른 팔꿈치를 받친다
  f.part([
    poly(C.shirt, [[36, 38], [41, 40], [44, 46], [45, 56], [41, 59], [36, 57], [35, 46]]),
    poly(C.shirtDark, [[40, 42], [43, 45], [45, 56], [41, 59], [38, 57], [41, 52]]),
  ]);
  f.part([
    poly(C.skin, [[18, 52], [36, 52], [36, 58], [20, 58], [16, 57], [16, 54]]),
    rect(C.skinDark, 20, 57, 16, 1),
  ]);
  f.part([
    poly(C.shirt, [[33, 51], [41, 51], [43, 55], [40, 59], [33, 59]]),
    rect(C.shirtDark, 33, 57, 8, 2), rect(C.shirtLine, 33, 51, 1, 8),
  ]);

  // ── 머리: 바닷바람에 흐트러졌다
  f.part([poly(C.skin, [[36, 19], [40, 19], [41, 22], [40, 26], [36, 28]]), rect(C.skinDark, 38, 22, 1, 3)]);
  f.part([
    poly(C.skin, [[12, 10], [35, 10], [37, 18], [37, 27], [33, 33], [27, 36], [19, 36], [13, 33], [10, 27], [10, 16]]),
    poly(C.skinDark, [[37, 24], [37, 28], [33, 33], [27, 36], [20, 36], [28, 33], [33, 29]]),
  ]);
  f.ink([
    rect(C.blush, 12, 27, 3, 2), rect(C.blush, 27, 27, 4, 2),
    rect(C.skinDark, 18, 26, 2, 1), rect(C.skinDark, 18, 25, 1, 1),
    rect(C.hairDark, 13, 18, 4, 1), rect(C.hairDark, 24, 17, 5, 1), rect(C.hairDark, 28, 18, 2, 1),
    rect('#8a4a35', 17, 30, 4, 1), rect('#8a4a35', 21, 29, 1, 1),
  ]);
  if (blink) f.ink([rect(P.ink, 13, 23, 3, 1), rect(P.ink, 24, 23, 4, 1)]);
  else f.ink([
    rect(P.ink, 13, 20, 3, 5), rect(P.white, 13, 20, 1, 2),
    rect(P.ink, 24, 20, 4, 5), rect(P.white, 24, 20, 2, 2),
  ]);
  const tuft = sway ? 1 : 0;
  f.part([
    poly(C.hair, [
      [9, 20], [7, 13], [9, 8], [8, 5], [13, 5], [17, 2], [18 + tuft, 1], [24, 2], [31, 1], [36, 4], [40, 4 + tuft], [40, 8], [43, 14],
      [42, 22], [40, 29], [37, 31], [38, 24], [36, 18], [33, 19], [32, 14], [28, 17], [26, 13], [21, 18], [20, 13], [15, 17], [14, 13], [11, 16],
    ]),
    poly(C.hairDark, [[38, 8], [43, 14], [42, 22], [40, 29], [37, 31], [38, 24], [36, 18], [37, 13]]),
    poly(C.hairLight, [[13, 8], [19, 4], [29, 4], [34, 7], [28, 6], [20, 7], [15, 11]]),
    rect(C.hairLight, 12, 11, 2, 3), rect(C.hairLight, 24, 8, 4, 1),
  ]);

  // ── 턱을 괸 팔. 얼굴 앞에 온다
  f.part([
    poly(C.skin, [[13, 37], [15, 34], [24, 34], [24, 37], [22, 39], [21, 43], [19, 45], [22, 56], [17, 60], [13, 57], [13, 45], [12, 41]]),
    rect(C.skinDark, 18, 46, 1, 9), rect(C.skinDark, 17, 37, 6, 1), rect(C.skinDark, 16, 39, 5, 1), rect(C.skinDark, 16, 41, 4, 1),
    rect(C.skinDark, 14, 44, 4, 1),
  ]);
  f.part([
    poly(C.skin, [[13, 54], [18, 53], [22, 55], [22, 59], [14, 59]]),
    rect(C.skinDark, 15, 58, 7, 1), rect(C.skinDark, 16, 55, 1, 2), rect(C.skinDark, 19, 55, 1, 2),
  ]);
  return f.cells;
}

const frames = new Map<number, (string | null)[]>();

/** 눈을 가끔 깜빡이고, 넥타이와 머리칼이 바람에 살짝 흔들린다 (초당 6장 기준) */
export function drawHero(ctx: PixelContext, x: number, y: number, tick: number) {
  const blink = tick % 22 === 0;
  const sway = Math.floor(tick / 5) % 2 === 1;
  const key = +blink * 2 + +sway;
  let cells = frames.get(key);
  if (!cells) frames.set(key, (cells = pose(blink, sway)));
  for (let cy = 0; cy < HERO_H; cy++)
    for (let cx = 0; cx < HERO_W; ) {
      const color = cells[cy * HERO_W + cx];
      let w = 1;
      while (cx + w < HERO_W && cells[cy * HERO_W + cx + w] === color) w++;
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x + cx, y + cy, w, 1);
      }
      cx += w;
    }
}

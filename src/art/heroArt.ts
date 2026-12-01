/** 표지와 직업 선택에 서는 세 사람. 같은 원화를 쓴다 (표지는 전신, 직업 카드는 상반신). */
import type { JobId } from '../content/types';
import { fbm, type Mat, noise, oval, type Pt, ramp, Raster } from './raster';

export const JOB_ART_W = 112;
export const JOB_ART_H = 190;
/** 직업 카드에 보이는 상반신 */
export const BUST = { x: 18, y: 6, w: 76, h: 95 } as const;
/** 몸의 가운데 */
const CX = 56;

const SKIN = ramp(['#9c5c46', '#c98662', '#e8ad84', '#f8cfa6', '#ffe2c0'], 0.12);
const SKIN_WARM = ramp(['#8a4d39', '#b87354', '#d99a72', '#efbd92', '#fcd6ae'], 0.12);
const SHIRT = ramp(['#8e9bb0', '#b9c4d2', '#dde4ea', '#f4f5f2', '#ffffff'], 0.15);
const NAVY = ramp(['#1d2438', '#28324c', '#354361', '#465777', '#5b6d8e'], 0.15);
const HAIR = ramp(['#2f1a17', '#472a20', '#64402b', '#855a38', '#a97b4c'], 0.2);
const HAIR_DARK = ramp(['#1b1517', '#2a2022', '#3d2e2c', '#54403a', '#6d564b'], 0.2);
const LEATHER = ramp(['#2e1912', '#4a2a1b', '#6b4028', '#8c5a38', '#ad7a4e'], 0.15);
const BLACK = ramp(['#15141a', '#22222b', '#33343f', '#4a4c58', '#6c6f7a'], 0.15);
const RED = ramp(['#6f1a20', '#9c2a28', '#c83c32', '#e35a45', '#f58a68'], 0.15);
const CLOTH = ramp(['#a79a94', '#cbbfb2', '#e7ddcd', '#f8f2e4', '#fffdf6'], 0.15);
const TEAL = ramp(['#114046', '#19595d', '#237678', '#369592', '#5cb7ac'], 0.15);
const GREY = ramp(['#2c3138', '#3e464f', '#545e68', '#6f7a84', '#8f9aa2'], 0.15);
const STEEL = ramp(['#4d5963', '#7c8a95', '#aab6bd', '#d5dde0', '#ffffff'], 0.1);
const BRASS = ramp(['#7a5218', '#b5822a', '#e0b048', '#f7d878'], 0.1);
const OLIVE = ramp(['#23301f', '#33452a', '#4a6038', '#657c48', '#85985e'], 0.15);

/** 얼룩무늬: 무늬마다 다른 색 단계를 쓴다 */
const CAMO: Mat = (() => {
  const tones = [
    ramp(['#2c3a22', '#3e5130', '#546a3e', '#6e8550', '#8c9f68'], 0.15),
    ramp(['#1b2619', '#263422', '#35472d', '#465a39', '#5b6f48'], 0.15),
    ramp(['#4e4a2c', '#6b663e', '#8b8454', '#a8a06c', '#c3bb88'], 0.15),
    ramp(['#2a2019', '#3c2e23', '#523f30', '#6a543f', '#836b52'], 0.15),
  ];
  return (v, x, y) => {
    const n = fbm(x / 8.5 + 3, y / 6.5 + 7, 11);
    const m = noise(x / 6 + 40, y / 5, 23);
    return tones[n < 0.4 ? 1 : n < 0.54 ? 0 : m > 0.62 ? 3 : 2](v, x, y);
  };
})();

const EYE = {
  open: ['.KKKKKK.', 'KKKKKKKK', 'KWwiiiKW', '.WwwKKiW', '.WiKKKiW', '.WiKKKiW', '.WIiKiIW', '..WIIIW.', '..LLLL..'],
  shut: ['........', '........', '........', '........', 'K......K', 'KKKKKKKK', '.KKKKKK.', '........', '........'],
};
const eyePal = (iris: string, light: string) => ({ K: '#24161c', W: '#fffaf2', w: '#ffffff', i: iris, I: light, L: '#c98662' });

function face(r: Raster, y: number, o: { iris: string; light: string; brow: string; shut: boolean; stern?: boolean; mouth: 'smile' | 'hm' | 'firm' }) {
  const rows = o.shut ? EYE.shut : EYE.open;
  const pal = eyePal(o.iris, o.light);
  r.stamp(rows, pal, CX - 15, y - 1, false);
  r.stamp(rows, pal, CX + 7, y - 1, true);
  // 눈썹
  for (const s of [-1, 1]) {
    const inner = CX + s * 6, outer = CX + s * 15;
    const lift = o.stern ? 1 : -1;
    r.line([[inner, y - 4 + lift], [CX + s * 10, y - 5], [outer, y - 3]], o.brow);
    r.line([[inner, y - 3 + lift], [CX + s * 10, y - 4], [outer - s, y - 3]], o.brow);
  }
  // 코와 볼
  r.line([[CX + 1, y + 5], [CX + 1, y + 8], [CX - 1, y + 9]], '#c98662');
  r.set(CX + 1, y + 6, 0xffe9cf);
  for (const s of [-1, 1]) for (const [dx, dy] of [[12, 9], [14, 9], [13, 10], [11, 10], [15, 10]]) r.set(CX + s * dx, y + dy, 0xf0a080, true);
  if (o.mouth === 'smile') r.line([[CX - 4, y + 13], [CX - 2, y + 14], [CX + 2, y + 14], [CX + 4, y + 13]], '#8a3f34');
  else if (o.mouth === 'hm') {
    r.line([[CX - 3, y + 14], [CX, y + 13], [CX + 4, y + 14]], '#8a3f34');
  } else r.line([[CX - 4, y + 13], [CX + 4, y + 13]], '#7a3a30');
  if (o.mouth !== 'firm') r.line([[CX - 1, y + 16], [CX + 2, y + 16]], '#e0a07a');
}

const HEAD: Pt[] = [[35, 56], [36, 70], [41, 79], [49, 85], [56, 86.5], [63, 85], [71, 79], [76, 70], [77, 56], [73, 44], [56, 37], [39, 44]];
function head(r: Raster, skin: Mat) {
  r.part((l) => {
    l.poly(oval(35, 66, 4, 6), skin, { k: 0.3 });
    l.poly(oval(77, 66, 4, 6), skin, { k: 0.3 });
    l.line([[35, 64], [34, 67], [36, 69]], '#b87354').line([[77, 64], [78, 67], [76, 69]], '#c98662');
  });
  r.part((l) => l.blob(HEAD, skin, { k: 0.3, v: (x, y) => 0.66 + ((x - CX) / 22) * 0.16 - ((y - 62) / 26) * 0.1 - (x < 41 ? 0.16 : 0) - (y > 80 ? 0.12 : 0) }));
}
const neck = (r: Raster, skin: Mat) => r.part((l) => l.poly([[48, 80], [64, 80], [65, 96], [47, 96]], skin, { v: (_x, y) => (y < 90 ? 0.28 : 0.5) }));

function shoe(r: Raster, x: number, dir: number, mat: Mat) {
  r.part((l) => {
    l.blob([[x - 6, 174], [x + 5, 174], [x + 6 + (dir > 0 ? 3 : 0), 181], [x + 5 + (dir > 0 ? 4 : 0), 185], [x - 6 - (dir < 0 ? 4 : 0), 185], [x - 7 - (dir < 0 ? 3 : 0), 181]], mat, { k: 0.4 });
    l.rect(x - 11, 184, 24, 2, '#1a1216', true);
  });
}
function legs(r: Raster, mat: Mat, knee = 0) {
  for (const s of [-1, 1]) {
    r.part((l) => {
      l.limb([[CX + s * 8, 130, 10.5], [CX + s * 9.5, 152, 8.6], [CX + s * 10.5, 176, 7.4]], mat);
      l.line([[CX + s * 9 - 4, 151 + knee], [CX + s * 9 + 3, 153 + knee]], mat(0.12, 0, 0));
      l.line([[CX + s * 10 - 5, 170], [CX + s * 10 + 2, 173]], mat(0.14, 0, 0));
      l.line([[CX + s * 10 + 1, 138], [CX + s * 10 + 2, 166]], mat(0.82, 1, 1));
    });
  }
}
/** 손: 손바닥과 손가락 마디 */
function fist(r: Raster, x: number, y: number, skin: Mat) {
  r.part((l) => {
    l.blob([[x - 5, y - 3], [x, y - 6], [x + 5, y - 3], [x + 5, y + 3], [x, y + 6], [x - 5, y + 3]], skin);
    for (const i of [-2, 1]) l.line([[x - 4, y + i], [x, y + i + 1]], '#b87354');
  });
}

// ─────────────── 회사원 ───────────────

function office(shut: boolean, wind: boolean): Raster {
  const r = new Raster(JOB_ART_W, JOB_ART_H);
  // 뒤로 넘긴 양복 윗도리
  legs(r, NAVY);
  shoe(r, CX - 11, -1, LEATHER);
  shoe(r, CX + 11, 1, LEATHER);
  // 주머니에 넣은 왼팔의 뒤쪽 소매
  r.part((l) => l.limb([[37, 98, 8], [29, 114, 7.4], [32, 124, 6.6]], SHIRT));
  r.part((l) => l.limb([[31, 122, 5], [37, 134, 4.6]], SKIN));
  r.part((l) => {
    l.poly([[33, 119], [41, 122], [39, 127], [30, 124]], SHIRT, { v: 0.45 });
    l.line([[31, 124], [38, 126]], '#8e9bb0');
  });
  neck(r, SKIN);
  r.part((l) => {
    l.blob([[36, 95], [44, 91], [56, 92], [68, 91], [76, 95], [78, 110], [75, 136], [56, 139], [38, 136], [34, 110]], SHIRT, { k: 0.34 });
    // 주름
    l.line([[40, 106], [44, 114], [43, 124]], '#b9c4d2').line([[41, 107], [45, 115]], '#dde4ea');
    l.line([[73, 108], [70, 118], [72, 128]], '#b9c4d2').line([[47, 126], [50, 134]], '#b9c4d2').line([[66, 124], [62, 134]], '#c9d2dc');
    l.line([[56, 100], [56, 137]], '#c3ccd6');
    for (const y of [108, 117, 126]) { l.set(58, y, 0x8e9bb0); l.set(58, y + 1, 0xb9c4d2); }
    // 가슴 주머니와 펜
    l.line([[64, 108], [72, 108], [72, 116], [68, 118], [64, 116], [64, 108]], '#a9b6c6');
    l.rect(69, 104, 2, 6, '#2b5fa8', true);
  });
  // 허리띠
  r.part((l) => {
    l.poly([[38, 133], [75, 133], [75, 139], [38, 139]], LEATHER, { v: 0.42 });
    l.line([[39, 134], [74, 134]], '#8c5a38');
    l.poly([[52, 132], [60, 132], [60, 140], [52, 140]], BRASS, { v: 0.7 });
    l.rect(54, 135, 4, 3, '#4a2a1b');
  });
  // 깃과 느슨한 넥타이
  r.part((l) => {
    l.poly(wind ? [[52, 99], [60, 99], [60, 108], [53, 120], [44, 130], [40, 121], [47, 111]] : [[52, 99], [60, 99], [61, 112], [60, 126], [53, 134], [48, 125], [51, 111]], RED, { k: 0.4 });
    const stripe = wind ? [[[50, 109], [58, 113]], [[46, 115], [54, 119]], [[43, 121], [49, 126]]] : [[[51, 108], [60, 104]], [[50, 116], [61, 111]], [[49, 124], [60, 119]]];
    for (const [a, b] of stripe) l.line([a as unknown as Pt, b as unknown as Pt], '#f5b06a');
  });
  r.part((l) => {
    l.poly([[51, 93], [62, 93], [60, 101], [53, 101]], RED, { k: 0.3 });
  });
  r.part((l) => {
    l.poly([[45, 89], [56, 98], [48, 106], [40, 94]], SHIRT, { v: 0.72 });
    l.poly([[67, 89], [57, 98], [65, 106], [72, 94]], SHIRT, { v: 0.95 });
  });
  head(r, SKIN);
  face(r, 62, { iris: '#4a2f22', light: '#9a6a44', brow: '#3a221b', shut, mouth: 'hm' });
  // 머리: 옆가르마, 바람에 흐트러진 앞머리
  r.part((l) => {
    const lift = wind ? -2 : 0;
    l.blob([[33, 64], [31, 52], [34, 41], [42, 33], [54, 29 + lift / 2], [66, 31], [76, 38], [81, 50], [79, 65], [76, 62], [75, 54], [70, 50], [63, 52], [54, 47], [47, 53], [40, 52], [37, 58], [36, 66]], HAIR, {
      v: (x, y) => 0.36 + ((x - 40) / 46) * 0.3 - ((y - 34) / 30) * 0.28 + Math.sin((x * 0.9 - y * 0.5)) * 0.09,
    });
    l.poly([[46, 33], [58, 27 + lift], [70, 27 + lift], [64, 32]], HAIR, { v: 0.6 });
    l.poly([[64, 31], [76, 30 + lift], [80, 36], [72, 37]], HAIR, { v: 0.68 });
    for (const [a, b, c] of [[[44, 36], [40, 43], [38, 52]], [[50, 34], [46, 42], [45, 51]], [[58, 33], [58, 41], [60, 49]], [[66, 35], [70, 42], [72, 49]], [[72, 38], [77, 46], [78, 56]]] as Pt[][]) l.line([a, b, c], '#472a20');
    l.line([[52, 36], [55, 34], [58, 35]], '#b98a58').line([[67, 37], [70, 40]], '#b98a58').line([[43, 40], [45, 37]], '#a97b4c');
  });
  // 턱을 괴고 고민하는 오른팔
  r.part((l) => {
    l.limb([[75, 99, 8], [83, 116, 7.2], [80, 121, 6.6]], SHIRT);
    l.line([[78, 106], [82, 113]], '#b9c4d2').line([[74, 110], [79, 118]], '#b9c4d2');
  });
  r.part((l) => l.limb([[80, 119, 5.4], [73, 104, 4.8], [66, 92, 4.4]], SKIN));
  r.part((l) => {
    l.limb([[81, 117, 6.6], [77, 111, 6.2]], SHIRT, { k: 0.4 });
    l.line([[73, 112], [79, 107]], '#b9c4d2');
  });
  r.part((l) => {
    l.blob([[61, 84], [66, 82], [71, 86], [71, 93], [65, 97], [60, 92]], SKIN);
    l.line([[62, 88], [66, 89]], '#b87354').line([[62, 91], [66, 92]], '#b87354');
    l.limb([[63, 87, 2.4], [60, 82, 2.2]], SKIN);
  });
  // 손목시계
  r.line([[68, 99], [75, 95]], '#24161c').line([[68, 98], [74, 95]], '#3e464f').rect(70, 96, 3, 3, '#d5dde0');
  return r;
}

// ─────────────── 요리사 ───────────────

function chef(shut: boolean): Raster {
  const r = new Raster(JOB_ART_W, JOB_ART_H);
  legs(r, GREY);
  shoe(r, CX - 11, -1, BLACK);
  shoe(r, CX + 11, 1, BLACK);
  // 허리에 얹은 팔
  r.part((l) => {
    l.limb([[35, 99, 9], [21, 115, 7.6], [31, 128, 6.8]], CLOTH);
    l.line([[27, 104], [23, 112]], '#cbbfb2').line([[24, 117], [29, 122]], '#a79a94');
  });
  fist(r, 35, 130, SKIN_WARM);
  neck(r, SKIN_WARM);
  r.part((l) => {
    l.blob([[33, 96], [43, 91], [56, 92], [69, 91], [79, 96], [81, 112], [79, 138], [56, 141], [33, 138], [31, 112]], CLOTH, { k: 0.34 });
    l.line([[46, 98], [50, 112], [48, 132]], '#cbbfb2').line([[62, 99], [64, 114], [63, 132]], '#d8ccbd');
    l.line([[37, 108], [41, 118], [39, 128]], '#cbbfb2').line([[75, 108], [72, 120], [74, 128]], '#cbbfb2');
    for (const y of [104, 113, 122]) for (const x of [51, 61]) { l.rect(x, y, 3, 3, '#4a4c58'); l.set(x + 1, y, 0x8f9aa2); }
  });
  // 앞치마
  r.part((l) => {
    l.blob([[37, 129], [56, 127], [75, 129], [78, 142], [78, 160], [72, 166], [56, 168], [40, 166], [34, 160], [34, 142]], TEAL, { k: 0.36 });
    for (const [a, b] of [[[41, 134], [39, 162]], [[49, 133], [48, 165]], [[64, 133], [65, 165]], [[72, 134], [74, 161]]] as Pt[][]) l.line([a, b], '#19595d');
    l.line([[42, 134], [40, 160]], '#369592').line([[73, 134], [75, 158]], '#5cb7ac');
    // 주머니와 행주
    l.poly([[46, 141], [66, 141], [65, 155], [47, 155]], TEAL, { v: 0.5 });
    l.line([[46, 141], [66, 141], [65, 155], [47, 155], [46, 141]], '#19595d');
    l.poly([[58, 138], [65, 138], [66, 152], [61, 150]], CLOTH, { v: 0.75 });
    l.line([[59, 145], [65, 146]], '#c83c32').line([[60, 147], [65, 148]], '#c83c32');
  });
  r.part((l) => {
    l.blob([[33, 125], [44, 126], [56, 127], [68, 126], [79, 125], [79, 131], [68, 132], [56, 133], [44, 132], [33, 131]], TEAL, { v: 0.35 });
    l.line([[35, 127], [56, 129], [77, 127]], '#369592');
  });
  // 목에 두른 빨간 스카프
  r.part((l) => {
    l.poly([[56, 97], [64, 108], [58, 114], [54, 104]], RED, { k: 0.4 });
    l.poly([[55, 97], [47, 107], [52, 113], [57, 104]], RED, { v: 0.4 });
  });
  r.part((l) => {
    l.blob([[43, 89], [56, 94], [69, 89], [72, 95], [56, 103], [40, 95]], RED, { k: 0.4 });
    l.line([[45, 94], [55, 99]], '#9c2a28').line([[58, 99], [68, 94]], '#f58a68');
  });
  head(r, SKIN_WARM);
  // 귀밑머리
  r.part((l) => { l.blob([[34, 50], [39, 50], [40, 60], [37, 69], [34, 62]], HAIR_DARK); l.blob([[78, 50], [73, 50], [72, 60], [75, 69], [78, 62]], HAIR_DARK); });
  face(r, 62, { iris: '#2f3a2c', light: '#6b8a5a', brow: '#2a2022', shut, mouth: 'smile' });
  // 콧수염
  r.part((l) => {
    l.blob([[56, 73], [62, 72], [68, 75], [71, 74], [68, 79], [60, 78], [56, 76], [52, 78], [44, 79], [41, 74], [44, 75], [50, 72]], HAIR_DARK, { k: 0.4 });
  }, 0.45);
  // 모자
  r.part((l) => {
    const puffs: [number, number, number][] = [[40, 24, 12], [72, 24, 12], [50, 16, 13], [63, 15, 13], [56, 25, 14]];
    for (const [x, y, s] of puffs) l.poly(oval(x, y, s, s * 0.92), CLOTH, { v: (px, py) => 0.66 + ((px - 56) / 30) * 0.2 - ((py - 18) / 20) * 0.22 });
    l.poly([[38, 30], [74, 30], [75, 48], [37, 48]], CLOTH, { v: (x) => 0.5 + ((x - 56) / 20) * 0.28 });
    for (const x of [43, 49, 56, 63, 69]) l.line([[x, 32], [x, 46]], '#cbbfb2');
    l.line([[44, 14], [46, 22], [44, 28]], '#cbbfb2').line([[57, 8], [56, 18], [58, 27]], '#d8ccbd').line([[68, 14], [67, 22], [70, 28]], '#cbbfb2');
    l.line([[31, 27], [35, 33], [40, 35]], '#a79a94');
  });
  r.part((l) => {
    l.blob([[36, 42], [56, 45], [76, 42], [77, 50], [56, 54], [35, 50]], CLOTH, { v: (x) => 0.5 + ((x - 56) / 20) * 0.24 });
    l.line([[37, 49], [56, 52], [75, 49]], '#a79a94');
  });
  // 국자를 든 팔
  r.part((l) => {
    l.limb([[77, 99, 9], [89, 113, 7.8], [91, 104, 7]], CLOTH);
    l.line([[84, 104], [88, 110]], '#cbbfb2').line([[85, 115], [91, 112]], '#a79a94');
  });
  r.part((l) => l.limb([[91, 98, 1.7], [95, 60, 1.6]], STEEL));
  r.part((l) => {
    l.blob([[86, 46], [104, 46], [103, 55], [95, 60], [87, 55]], STEEL, { k: 0.5 });
    l.line([[88, 48], [102, 48]], '#4d5963').line([[89, 51], [91, 55]], '#ffffff');
  });
  r.part((l) => { l.limb([[86, 104, 6.8], [97, 102, 6]], CLOTH, { k: 0.4 }); });
  fist(r, 91, 95, SKIN_WARM);
  return r;
}

// ─────────────── 예비역 ───────────────

function reservist(shut: boolean): Raster {
  const r = new Raster(JOB_ART_W, JOB_ART_H);
  // 배낭
  r.part((l) => {
    l.blob([[32, 86], [56, 80], [80, 86], [87, 104], [84, 130], [56, 136], [28, 130], [25, 104]], OLIVE, { k: 0.4 });
    l.line([[27, 108], [30, 110], [30, 126]], '#23301f').line([[84, 106], [83, 124]], '#85985e');
  });
  // 말아 묶은 모포
  r.part((l) => {
    l.limb([[32, 82, 6], [80, 82, 6]], ramp(['#4a3a26', '#6b5536', '#8d744a', '#ad9464', '#cbb684']));
    for (const x of [38, 72]) l.rect(x, 75, 2, 14, '#33241a', true);
  });
  legs(r, CAMO);
  for (const s of [-1, 1]) {
    r.part((l) => {
      l.limb([[CX + s * 10.5, 164, 7.2], [CX + s * 10.5, 178, 7.2]], BLACK);
      for (const y of [164, 168, 172]) l.line([[CX + s * 10.5 - 4, y], [CX + s * 10.5 + 3, y + 1]], '#6c6f7a');
    });
    shoe(r, CX + s * 11, s, BLACK);
    r.part((l) => l.limb([[CX + s * 10 - 5, 161, 3.4], [CX + s * 10 + 5, 161, 3.4]], CAMO));
  }
  neck(r, SKIN_WARM);
  r.part((l) => {
    l.blob([[35, 95], [44, 91], [56, 92], [68, 91], [77, 95], [80, 112], [77, 140], [56, 143], [35, 140], [32, 112]], CAMO, { k: 0.36 });
    l.line([[56, 98], [56, 141]], '#1b2619');
    l.line([[38, 108], [42, 116]], '#1b2619').line([[74, 108], [71, 118]], '#1b2619');
  });
  // 군장 멜빵·탄띠·주머니
  r.part((l) => {
    l.poly([[40, 93], [46, 92], [48, 132], [42, 132]], OLIVE, { v: 0.4 });
    l.poly([[66, 92], [72, 93], [70, 132], [64, 132]], OLIVE, { v: 0.62 });
  });
  r.part((l) => {
    l.poly([[33, 129], [79, 129], [79, 137], [33, 137]], OLIVE, { v: 0.36 });
    l.line([[34, 130], [78, 130]], '#657c48');
    l.poly([[51, 128], [61, 128], [61, 138], [51, 138]], BRASS, { v: 0.65 });
    l.rect(54, 131, 4, 4, '#5a3c14');
  });
  for (const [x, v] of [[36, 0.45], [65, 0.6]] as const) r.part((l) => {
    l.poly([[x, 132], [x + 11, 132], [x + 11, 145], [x, 145]], OLIVE, { v });
    l.line([[x, 137], [x + 11, 137]], '#23301f');
    l.set(x + 5, 139, 0xe0b048); l.set(x + 6, 139, 0xb5822a);
  });
  // 깃과 이름표
  r.part((l) => {
    l.poly([[45, 89], [56, 99], [47, 106], [39, 95]], CAMO, { v: 0.55 });
    l.poly([[67, 89], [57, 99], [66, 106], [73, 95]], CAMO, { v: 0.8 });
  });
  r.rect(62, 109, 11, 4, '#23301f').line([[64, 111], [71, 111]], '#d8cfa0');
  // 인식표
  r.line([[52, 97], [56, 108], [60, 97]], '#aab6bd');
  r.part((l) => { l.poly(oval(56.5, 110, 2.6, 3.6), STEEL, { v: 0.75 }); });
  head(r, SKIN_WARM);
  r.part((l) => { l.blob([[34, 48], [39, 49], [39, 58], [36, 65], [34, 58]], HAIR_DARK, { v: 0.35 }); l.blob([[78, 48], [73, 49], [73, 58], [76, 65], [78, 58]], HAIR_DARK, { v: 0.5 }); });
  face(r, 62, { iris: '#3a2a1c', light: '#7c5a38', brow: '#1f181a', shut, stern: true, mouth: 'firm' });
  // 턱의 그늘
  for (let x = 46; x < 68; x++) for (let y = 78; y < 85; y++) if ((x + y) % 2 === 0 && noise(x / 3, y / 3, 5) > 0.45 && r.get(x, y) >= 0) { const c = r.get(x, y); if (((c >> 16) & 255) > 170) r.set(x, y, 0xc99274); }
  // 전투모
  r.part((l) => {
    l.blob([[33, 52], [33, 38], [40, 29], [56, 26], [72, 29], [79, 38], [79, 52], [56, 49]], CAMO, { v: (x, y) => 0.5 + ((x - 56) / 24) * 0.24 - ((y - 38) / 16) * 0.2 });
    l.line([[34, 43], [56, 40], [78, 43]], '#1b2619');
    l.line([[42, 30], [45, 40]], '#263422').line([[70, 30], [67, 40]], '#263422');
  });
  r.part((l) => {
    l.blob([[34, 48], [45, 46], [56, 45], [67, 46], [78, 48], [82, 55], [72, 57], [56, 55], [40, 57], [30, 55]], CAMO, { v: (_x, y) => 0.62 - ((y - 46) / 12) * 0.5 });
    l.line([[31, 55], [44, 56], [56, 54], [68, 56], [81, 55]], '#1b2619');
  });
  // 계급장
  for (const y of [33, 36]) r.line([[53, y + 2], [56, y], [59, y + 2]], '#f7d878');
  // 내린 팔
  r.part((l) => {
    l.limb([[77, 99, 8.4], [86, 115, 7.4], [82, 129, 6.4]], CAMO);
    l.line([[81, 112], [87, 118]], '#1b2619');
  });
  fist(r, 80, 133, SKIN_WARM);
  // 경례하는 팔
  r.part((l) => {
    l.limb([[35, 99, 8.4], [18, 97, 7.4], [24, 78, 6]], CAMO);
    l.line([[25, 94], [21, 101]], '#1b2619').line([[15, 92], [22, 94]], '#1b2619');
  });
  r.part((l) => { l.limb([[24, 80, 5.8], [26, 74, 5.4]], CAMO, { k: 0.4 }); });
  r.part((l) => {
    l.limb([[26, 72, 4.6], [31, 63, 4.2], [37, 55, 2.6]], SKIN_WARM);
    l.line([[29, 66], [36, 57]], '#b87354');
    l.limb([[30, 69, 2], [35, 66, 1.8]], SKIN_WARM);
  });
  return r;
}

// ─────────────── 내보내기 ───────────────

const cache = new Map<string, Raster>();
/** 눈을 감았는가·바람이 부는가에 따라 한 번만 그려 두고 다시 쓴다 */
export function characterSprite(job: JobId, shut = false, wind = false): Raster {
  const windy = wind && job === 'office';
  const key = `${job}|${shut}|${windy}`;
  let s = cache.get(key);
  if (!s) {
    s = job === 'office' ? office(shut, windy) : job === 'chef' ? chef(shut) : reservist(shut);
    cache.set(key, s);
  }
  return s;
}

const BLINK: Record<JobId, number> = { office: 0, chef: 9, reservist: 17 };
/** 그 순간의 모습. tick 1 은 움직임을 줄인 화면에 쓰는 정지 자세 */
export function characterAt(job: JobId, tick: number): Raster {
  return characterSprite(job, tick % 26 === BLINK[job], Math.floor(tick / 5) % 2 === 1);
}
/** 자세가 같은지 견줄 때 */
export function poseOf(job: JobId, tick: number): string {
  return `${tick % 26 === BLINK[job]}${job === 'office' && Math.floor(tick / 5) % 2 === 1}`;
}

/** 표지에 선 자리 (왼쪽 위) */
export const CAST: readonly { job: JobId; x: number; y: number }[] = [
  { job: 'office', x: 92, y: 188 },
  { job: 'chef', x: 212, y: 184 },
  { job: 'reservist', x: 322, y: 189 },
];

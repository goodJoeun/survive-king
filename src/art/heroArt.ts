/** 표지의 16비트 모험가. 31×55 원화를 정수 2배로 그려 두툼한 도트를 유지한다. */
import { P, Pixels, type PixelContext } from './pixels';

export const HERO_W = 62;
export const HERO_H = 110;
export const HERO_AT = { x: 154, y: 88 } as const;

function drawCoverPlayer(p: Pixels, x: number, y: number, blink: boolean) {
  const r = (color: string, dx: number, dy: number, w = 1, h = 1) => p.r(color, x + dx, y + dy, w, h);
  const skin = '#e6b17b', skinLight = '#f4ce9b', skinShade = '#bd7b56';
  const hair = '#65412e', hairLight = '#976442';
  const trousers = '#315565', trouserShade = '#213b49';
  // Ground contact, ochre pack and its rolled blanket.
  r('#bd9c70', 1, 53, 29, 2);
  r(P.ink, 1, 26, 10, 17); r(P.wood, 2, 27, 8, 14);
  r(P.gold, 3, 28, 3, 9); r(P.woodDark, 2, 39, 8, 3);
  r(P.ink, 0, 24, 11, 5); r(P.green, 1, 25, 9, 3);
  r(P.greenDark, 3, 25, 1, 3); r(P.greenDark, 7, 25, 1, 3);
  // Separate legs and flat, chunky boots keep the silhouette readable when small.
  r(P.ink, 9, 37, 17, 13); r(trousers, 10, 38, 14, 5);
  r(trouserShade, 10, 42, 6, 7); r(trousers, 19, 42, 5, 7);
  r(P.ink, 16, 43, 3, 7); r(P.cream, 11, 47, 4, 2); r(P.cream, 20, 47, 4, 2);
  r(P.ink, 8, 49, 9, 4); r(P.ink, 19, 49, 10, 4);
  r(P.woodDark, 9, 49, 6, 2); r(P.woodDark, 20, 49, 7, 2);
  r(P.wood, 9, 49, 3, 1); r(P.wood, 20, 49, 3, 1);
  // Rolled sleeves, a cream shirt and a diagonal backpack strap.
  r(P.ink, 6, 23, 20, 16); r(P.cream, 7, 24, 18, 13);
  r(P.white, 10, 24, 11, 11); r('#c8b88f', 21, 29, 3, 9);
  r(P.ink, 5, 25, 5, 13); r(P.white, 6, 25, 4, 6);
  r(skinShade, 6, 32, 3, 5); r(skinLight, 7, 32, 2, 4);
  r(P.ink, 24, 26, 5, 13); r(P.cream, 24, 27, 4, 5);
  r(skin, 25, 32, 3, 5); r(skinLight, 26, 32, 2, 3);
  r(P.ink, 27, 35, 4, 5); r(skin, 28, 36, 2, 3);
  for (let i = 0; i < 6; i++) r(P.woodDark, 9 + i, 24 + i * 2, 3, 3);
  r(P.gold, 13, 31, 3, 3); r(P.woodDark, 14, 32);
  r(P.woodDark, 9, 37, 16, 2); r(P.gold, 18, 37, 3, 2);
  // Large stepped head, tousled hair and a three-quarter gaze toward the island.
  r(P.ink, 8, 0, 12, 2); r(P.ink, 5, 2, 18, 3);
  r(P.ink, 3, 5, 21, 9); r(P.ink, 5, 14, 18, 5); r(P.ink, 8, 19, 12, 2);
  r(hair, 6, 3, 16, 10); r(hair, 4, 6, 3, 8);
  r(hairLight, 8, 3, 9, 2); r(hairLight, 6, 5, 5, 2);
  r(skin, 8, 7, 15, 10); r(skinLight, 10, 8, 12, 7);
  r(skinShade, 8, 16, 14, 2); r(skin, 10, 18, 9, 2);
  r(skin, 6, 11, 3, 5); r(skinLight, 6, 12, 2, 2);
  r(hair, 8, 6, 7, 3); r(hair, 8, 8, 3, 4); r(hair, 16, 6, 5, 2);
  r(P.ink, 13, blink ? 12 : 11, 2, blink ? 1 : 3); r(P.ink, 20, blink ? 12 : 11, 2, blink ? 1 : 3);
  if (!blink) { r(P.white, 13, 11); r(P.white, 20, 11); }
  r(skinShade, 18, 14, 2, 1); r(P.woodDark, 16, 17, 4, 1);
  r(P.ink, 12, 20, 8, 4); r(skin, 13, 20, 6, 3);
  r(P.redDark, 10, 23, 13, 3); r(P.red, 11, 23, 10, 1);
  r(P.red, 19, 25, 3, 5); r(P.redDark, 20, 29, 2, 2);
}


/** 가방 쪽을 바라보며 가끔 눈을 깜빡인다. 보간이나 소수점 좌표를 쓰지 않는다. */
export function drawHero(ctx: PixelContext, x: number, y: number, tick: number) {
  const pixels = new Pixels({
    get fillStyle() { return ctx.fillStyle; },
    set fillStyle(value) { ctx.fillStyle = value; },
    fillRect(dx, dy, w, h) { ctx.fillRect(x + HERO_W - (dx + w) * 2, y + dy * 2, w * 2, h * 2); },
    clearRect(dx, dy, w, h) { ctx.clearRect(x + HERO_W - (dx + w) * 2, y + dy * 2, w * 2, h * 2); },
  });
  drawCoverPlayer(pixels, 0, 0, tick % 36 >= 34);
}

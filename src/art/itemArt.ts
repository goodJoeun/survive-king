/** 공용 24×24 아이템 도트. React, Phaser, 공유 카드가 같은 원본을 사용한다. */
import { P, Pixels, type PixelContext as Ctx } from './pixels';
import { UI_ART } from './uiArt';
export const ITEM_ICON_SIZE = 24;
type Draw = (p: Pixels) => void;
const ITEMS: Record<string, Draw> = {
  ramen: p => {
    p.box(4, 8, 16, 5, P.white); p.box(6, 12, 12, 9, P.red);
    p.r(P.gold, 7, 13, 10, 2); p.r(P.cream, 9, 17, 6, 2);
    p.line(P.woodDark, 10, 2, 14, 6); p.line(P.woodDark, 14, 2, 18, 6);
  },
  canned: p => {
    p.box(5, 5, 14, 16, P.metal); p.r(P.red, 6, 10, 12, 7);
    p.r(P.white, 7, 11, 2, 5); p.r(P.gold, 11, 12, 5, 3);
    p.r(P.grey, 7, 7, 10, 1); p.box(10, 4, 5, 3, P.metal);
  },
  rice: p => {
    p.box(7, 3, 10, 4, P.wood); p.box(5, 7, 14, 15, P.cream);
    p.r(P.white, 7, 8, 2, 11); p.r(P.red, 10, 12, 6, 5);
    p.r(P.white, 12, 13, 2, 3); p.r(P.wood, 7, 20, 10, 1);
  },
  seeds: p => {
    p.box(5, 4, 14, 17, P.cream); p.r(P.green, 6, 16, 12, 4);
    p.line(P.greenDark, 12, 16, 12, 9); p.r(P.green, 8, 8, 4, 3);
    p.r(P.green, 13, 6, 4, 3); p.r(P.white, 7, 5, 10, 1);
  },
  chocolate: p => {
    p.box(5, 3, 14, 18, P.red); p.r(P.metal, 6, 11, 12, 3);
    p.r(P.woodDark, 6, 4, 12, 8); p.r(P.wood, 7, 5, 4, 2);
    p.r(P.wood, 13, 5, 4, 2); p.r(P.wood, 7, 9, 4, 2);
    p.r(P.wood, 13, 9, 4, 2); p.r(P.gold, 9, 16, 6, 2);
  },
  salt: p => {
    p.box(8, 3, 8, 4, P.metal); p.r(P.ink, 10, 4); p.r(P.ink, 13, 4);
    p.box(6, 7, 12, 14, P.white); p.r(P.cream, 7, 16, 10, 4);
    p.r(P.blueDark, 9, 11, 6, 3); p.r(P.white, 8, 9, 1, 6);
  },
  bottled_water: p => {
    p.bottle(P.blue, P.blueDark); p.r(P.white, 8, 13, 8, 4); p.r(P.blueDark, 11, 14, 3, 2);
  },
  purifier: p => {
    p.box(6, 4, 12, 17, P.white); p.r(P.teal, 7, 5, 10, 3);
    for (let y = 11; y <= 17; y += 4) for (let x = 9; x <= 14; x += 5) p.box(x, y, 3, 3, P.blue);
  },
  water_jug: p => {
    p.box(5, 4, 8, 5, P.teal); p.r(P.white, 7, 5, 4, 2);
    p.box(14, 3, 5, 4, P.red); p.box(4, 8, 16, 13, P.blue);
    p.r(P.white, 6, 10, 2, 8); p.r(P.blueDark, 13, 11, 5, 1); p.r(P.blueDark, 13, 15, 5, 1);
  },
  lighter: p => {
    p.box(8, 10, 9, 12, P.red); p.box(8, 7, 9, 5, P.metal);
    p.r(P.grey, 9, 8, 3, 2); p.r(P.gold, 13, 3, 2, 4);
    p.r(P.red, 12, 4, 4, 3); p.r(P.white, 13, 5, 2, 2); p.r('#ed8b65', 10, 13, 1, 6);
  },
  matches: p => {
    p.box(4, 8, 16, 13, P.cream); p.r(P.red, 5, 10, 14, 5);
    p.r(P.woodDark, 5, 18, 14, 2); p.r(P.gold, 8, 11, 7, 3);
    p.line(P.ink, 15, 3, 18, 7, 2); p.line(P.wood, 15, 4, 18, 7); p.box(13, 1, 4, 4, P.red);
  },
  magnifier: p => {
    p.line(P.ink, 13, 13, 19, 19, 4); p.line(P.wood, 14, 14, 20, 20, 2);
    p.oval(3, 2, 14, 14, P.blue); p.r(P.white, 6, 5, 5, 1); p.r(P.white, 5, 6, 1, 4);
  },
  knife: p => {
    p.line(P.ink, 5, 19, 17, 7, 3); p.line(P.wood, 5, 20, 10, 15);
    for (let i = 0; i < 9; i++) p.r(P.metal, 11 + i, 13 - i, 2, 3);
    p.line(P.white, 12, 13, 20, 5); p.r(P.gold, 7, 18);
  },
  axe: p => {
    p.line(P.ink, 6, 20, 16, 5, 3); p.line(P.wood, 7, 20, 17, 5);
    p.box(4, 3, 13, 7, P.metal); p.r(P.grey, 5, 8, 8, 2);
    p.r(P.white, 5, 4, 9, 1); p.r(P.ink, 4, 10, 5, 1);
  },
  shovel: p => {
    p.box(9, 2, 7, 5, P.wood); p.r(P.white, 11, 3, 3, 2);
    p.box(11, 6, 3, 10, P.wood); p.box(7, 14, 11, 6, P.metal);
    p.r(P.ink, 8, 20, 9, 1); p.r(P.ink, 10, 21, 5, 1); p.r(P.white, 9, 15, 2, 3);
  },
  pot: p => {
    p.box(1, 10, 22, 4, P.metal); p.box(5, 9, 14, 12, P.grey);
    p.r(P.metal, 6, 10, 12, 2); p.r(P.white, 7, 13, 2, 5);
    p.box(4, 7, 16, 3, P.metal); p.box(9, 4, 6, 4, P.woodDark);
  },
  rope: p => {
    p.oval(4, 3, 16, 17, P.wood); p.oval(7, 6, 10, 11, P.gold);
    p.oval(10, 9, 4, 5, P.cream); p.line(P.ink, 16, 15, 21, 21, 2);
    p.line(P.wood, 16, 16, 20, 21); p.r(P.cream, 7, 5, 5, 1);
  },
  duct_tape: p => {
    p.box(13, 14, 8, 6, P.teal); p.oval(3, 4, 17, 16, P.teal);
    p.oval(8, 8, 7, 8, P.cream); p.r(P.white, 6, 6, 7, 1); p.r('#50b6aa', 5, 8, 1, 7);
  },
  fishing_rod: p => {
    p.line(P.ink, 3, 20, 15, 2, 3); p.line(P.wood, 4, 20, 16, 2);
    p.line(P.grey, 17, 3, 20, 7); p.line(P.grey, 20, 7, 20, 17);
    p.r(P.metal, 18, 18, 3, 1); p.r(P.ink, 17, 16, 1, 2); p.box(5, 15, 5, 4, P.metal);
  },
  flashlight: p => {
    p.box(8, 10, 8, 12, P.gold); p.box(6, 5, 12, 7, P.grey);
    p.box(7, 3, 10, 4, P.cream); p.r(P.white, 9, 4, 6, 1);
    p.r(P.red, 11, 13, 2, 3); p.r(P.cream, 10, 18, 4, 1);
  },
  tent: p => {
    for (let y = 5; y <= 20; y++) {
      const half = Math.floor((y - 4) / 2); p.r(P.ink, 12 - half, y, half * 2 + 1);
      if (half > 0) p.r(P.green, 13 - half, y, half * 2 - 1);
    }
    p.r(P.ink, 2, 21, 20, 1); p.line(P.cream, 12, 5, 5, 20);
    p.r(P.ink, 11, 13, 4, 8); p.r(P.woodDark, 12, 15, 2, 6);
  },
  tarp: p => {
    p.box(3, 5, 18, 15, P.blueDark); p.r(P.blue, 4, 6, 16, 3);
    p.line(P.teal, 4, 18, 19, 8); p.r(P.metal, 4, 6, 2, 2);
    p.r(P.metal, 18, 6, 2, 2); p.r(P.metal, 4, 17, 2, 2); p.r(P.metal, 18, 17, 2, 2);
  },
  sleeping_bag: p => {
    p.oval(6, 2, 12, 10, P.redDark); p.box(6, 7, 12, 15, P.red);
    p.r(P.cream, 8, 4, 8, 4); p.r(P.redDark, 7, 12, 10, 1);
    p.r(P.redDark, 7, 17, 10, 1); p.r(P.gold, 15, 9, 1, 11);
  },
  flare: p => {
    p.box(8, 9, 7, 12, P.red); p.r(P.cream, 9, 16, 5, 3);
    p.line(P.gold, 11, 7, 11, 1); p.line(P.red, 7, 5, 4, 2); p.line(P.red, 15, 5, 19, 2);
    p.r(P.white, 10, 5, 3, 3); p.r(P.gold, 4, 8, 2, 2); p.r(P.gold, 18, 8, 2, 2);
  },
  radio: p => {
    p.line(P.ink, 6, 8, 6, 1, 2); p.box(4, 7, 16, 15, P.teal);
    p.box(7, 9, 10, 5, P.cream); p.r(P.greenDark, 9, 11, 5, 1);
    for (let y = 16; y <= 19; y += 2) p.r(P.ink, 7, y, 7, 1);
    p.box(16, 17, 3, 3, P.gold); p.r('#50b6aa', 5, 9, 1, 9);
  },
  mirror: p => {
    p.box(10, 14, 4, 8, P.wood); p.oval(4, 1, 16, 16, P.gold);
    p.oval(6, 3, 12, 12, P.blue); p.line(P.white, 8, 10, 14, 4); p.r(P.white, 9, 11, 4, 1);
  },
  whistle: p => {
    p.line(P.ink, 6, 4, 12, 3); p.line(P.wood, 6, 5, 12, 4);
    p.oval(3, 9, 12, 12, P.gold); p.box(11, 8, 10, 7, P.gold);
    p.r(P.ink, 16, 9, 4, 2); p.r(P.white, 6, 12, 4, 1); p.r(P.wood, 6, 17, 4, 2);
  },
  first_aid: p => {
    p.box(8, 3, 8, 5, P.metal); p.r(P.cream, 10, 4, 4, 2);
    p.box(3, 7, 18, 15, P.white); p.r(P.metal, 4, 19, 16, 2);
    p.r(P.red, 10, 10, 4, 8); p.r(P.red, 8, 12, 8, 4);
  },
  antibiotics: p => {
    p.box(5, 3, 14, 18, P.metal);
    for (let y = 6; y <= 15; y += 8) {
      p.box(8, y, 9, 5, P.white); p.r(P.red, 9, y + 1, 3, 3); p.r(P.grey, 7, y + 5, 11, 1);
    }
  },
  sunscreen: p => {
    p.bottle(P.white, P.gold); p.r(P.gold, 8, 18, 8, 2);
    p.oval(10, 11, 5, 5, P.gold); p.r(P.gold, 12, 9); p.r(P.gold, 12, 17);
    p.r(P.gold, 8, 13); p.r(P.gold, 16, 13);
  },
  volleyball: p => {
    p.oval(3, 3, 18, 18, P.white); p.line(P.blueDark, 5, 7, 16, 18);
    p.line(P.blueDark, 10, 4, 18, 12); p.line(P.blueDark, 4, 13, 13, 4);
    p.line(P.wood, 8, 19, 19, 9);
  },
  guitar: p => {
    p.oval(3, 12, 12, 10, P.wood); p.oval(6, 8, 11, 10, P.gold);
    p.line(P.ink, 13, 11, 20, 3, 3); p.line(P.wood, 14, 11, 21, 3);
    p.box(18, 1, 5, 5, P.woodDark); p.oval(8, 12, 5, 5, P.ink);
    p.line(P.cream, 9, 19, 20, 4); p.r(P.ink, 6, 18, 5, 1);
  },
  cards: p => {
    p.box(3, 3, 14, 17, P.red); p.r(P.cream, 5, 5, 10, 1);
    p.box(8, 6, 13, 17, P.white); p.r(P.red, 11, 11, 7, 3);
    p.r(P.red, 12, 14, 5, 2); p.r(P.red, 13, 16, 3, 1); p.r(P.red, 10, 8, 2, 2);
  },
  diary: p => {
    p.book(4, 4, P.redDark); p.r(P.gold, 9, 7, 5, 3);
    p.line(P.ink, 19, 5, 19, 20, 2); p.r(P.gold, 19, 6, 1, 12); p.r(P.metal, 19, 18, 1, 2);
  },
  charm: p => {
    p.line(P.wood, 7, 5, 12, 1); p.line(P.wood, 12, 1, 17, 5);
    p.box(6, 6, 12, 16, P.redDark); p.r(P.red, 7, 7, 10, 13);
    p.r(P.gold, 10, 9, 4, 2); p.r(P.gold, 9, 13, 6, 1); p.r(P.gold, 11, 12, 2, 6);
  },
  encyclopedia: p => {
    p.book(8, 5, P.blueDark); p.book(3, 2, P.greenDark);
    p.r(P.gold, 8, 5, 5, 5); p.r(P.green, 10, 6, 2, 3);
  },
  sea_map: p => {
    p.box(2, 5, 20, 15, P.cream); p.r(P.white, 3, 6, 18, 2);
    p.r(P.wood, 8, 6, 1, 13); p.r(P.wood, 15, 6, 1, 13);
    p.r(P.blue, 4, 11, 3, 5); p.r(P.green, 10, 9, 4, 6);
    p.line(P.red, 17, 10, 20, 14); p.line(P.red, 20, 10, 17, 14);
  },
  smartphone: p => {
    p.box(6, 2, 12, 21, P.grey); p.box(7, 5, 10, 14, P.blueDark);
    p.r(P.blue, 8, 6, 8, 9); p.line(P.white, 8, 10, 12, 6);
    p.r(P.white, 10, 3, 4, 1); p.r(P.metal, 11, 20, 2, 1);
  },
  solar_charger: p => {
    p.box(3, 4, 18, 15, P.metal); p.r(P.blueDark, 4, 5, 16, 13);
    for (let x = 8; x <= 16; x += 4) p.r(P.blue, x, 5, 1, 13);
    for (let y = 9; y <= 13; y += 4) p.r(P.blue, 4, y, 16, 1);
    p.line(P.ink, 11, 19, 11, 22); p.r(P.red, 12, 21, 4, 2);
  },
  handbag: p => {
    p.box(7, 3, 10, 8, P.woodDark); p.r(P.cream, 9, 5, 6, 4);
    p.box(3, 9, 18, 13, P.wood); p.r(P.woodDark, 4, 14, 16, 1);
    p.box(10, 13, 5, 4, P.gold); p.r(P.cream, 5, 10, 1, 10);
  },
  dog: p => {
    p.line(P.ink, 3, 13, 2, 8, 2); p.box(4, 11, 13, 7, P.wood);
    p.box(14, 5, 7, 9, P.wood); p.r(P.ink, 18, 4, 3, 5);
    p.r(P.cream, 18, 10, 4, 3); p.r(P.ink, 21, 10); p.r(P.ink, 17, 8);
    p.r(P.ink, 5, 17, 3, 4); p.r(P.ink, 13, 17, 3, 4);
    p.r(P.wood, 6, 17, 1, 3); p.r(P.wood, 14, 17, 1, 3); p.r(P.red, 15, 13, 4, 1);
  },
  cat: p => {
    p.line(P.ink, 4, 15, 2, 10, 2); p.box(5, 12, 12, 7, P.grey);
    p.box(13, 7, 8, 8, P.grey); p.r(P.ink, 13, 4, 3, 4); p.r(P.ink, 18, 4, 3, 4);
    p.r(P.wood, 14, 6); p.r(P.wood, 19, 6); p.r(P.gold, 15, 10); p.r(P.gold, 19, 10);
    p.r(P.white, 16, 12, 3, 1); p.r(P.ink, 7, 13, 1, 4); p.r(P.ink, 10, 13, 1, 4);
    p.r(P.ink, 6, 18, 3, 3); p.r(P.ink, 14, 18, 3, 3);
  },
};
// 추가 물건과 섬에서 만드는 물건
Object.assign(ITEMS, {
  burner: p => {
    p.box(2, 12, 20, 9, P.grey); p.box(14, 14, 7, 5, P.red); p.r(P.ink, 4, 18, 8, 1);
    p.box(4, 9, 12, 3, P.ink); for (const x of [6, 10, 14]) p.r(P.blue, x, 6, 1, 4);
    p.r(P.blue, 8, 4, 1, 5); p.r(P.blue, 12, 4, 1, 5); p.r(P.metal, 3, 13, 10, 1);
  },
  hot_pack: p => {
    p.box(3, 7, 13, 14, P.red); p.box(8, 3, 13, 14, P.cream); p.r(P.red, 10, 12, 9, 3);
    p.line(P.gold, 12, 5, 12, 10); p.line(P.gold, 15, 5, 15, 10); p.line(P.gold, 18, 5, 18, 10);
  },
  blanket: p => {
    p.box(3, 5, 18, 16, P.red); p.r(P.cream, 4, 8, 16, 2); p.r(P.cream, 4, 15, 16, 2);
    p.r(P.redDark, 8, 6, 2, 14); p.r(P.redDark, 15, 6, 2, 14); for (let x = 4; x < 20; x += 2) p.r(P.cream, x, 21);
  },
  raincoat: p => {
    p.oval(8, 1, 8, 8, P.gold); p.r(P.ink, 10, 4, 4, 3); p.box(5, 8, 14, 13, P.gold);
    p.box(2, 9, 4, 9, P.gold); p.box(18, 9, 4, 9, P.gold); p.r(P.wood, 11, 9, 1, 11);
    p.r(P.ink, 13, 11); p.r(P.ink, 13, 14); p.r(P.ink, 13, 17);
  },
  mosquito_net: p => {
    for (let y = 3; y <= 20; y++) { const h = Math.floor((y - 2) / 2); p.r(P.ink, 11 - h, y, 1); p.r(P.ink, 12 + h, y, 1); if (y % 3 === 0 && h) p.r(P.metal, 12 - h, y, h * 2); }
    p.line(P.metal, 11, 4, 8, 20); p.line(P.metal, 12, 4, 16, 20); p.r(P.ink, 1, 21, 22, 1); p.oval(9, 1, 6, 4, P.wood);
  },
  net: p => {
    for (let i = 0; i < 5; i++) { p.line(P.wood, 3 + i * 4, 4, 6 + i * 3, 19); p.line(P.wood, 4 + i, 5 + i * 3, 20 - i, 5 + i * 3); }
    p.r(P.woodDark, 2, 3, 20, 2); for (const x of [4, 11, 18]) p.oval(x, 18, 4, 4, P.grey);
  },
  snorkel: p => {
    p.box(3, 6, 15, 9, P.teal); p.r(P.blue, 5, 8, 5, 5); p.r(P.blue, 12, 8, 4, 5); p.r(P.white, 6, 8, 2, 1);
    p.line(P.ink, 20, 2, 20, 15, 2); p.line(P.red, 20, 3, 20, 14); p.line(P.ink, 13, 16, 20, 16, 2); p.box(5, 17, 8, 5, P.gold);
  },
  sewing_kit: p => {
    p.box(3, 9, 13, 12, P.red); p.r(P.cream, 4, 12, 11, 2); p.box(5, 3, 7, 7, P.teal); p.r(P.white, 6, 5, 5, 1); p.r(P.white, 6, 7, 5, 1);
    p.line(P.metal, 14, 4, 21, 18, 1); p.line(P.ink, 15, 4, 22, 18, 1); p.r(P.gold, 8, 16, 3, 3);
  },
  boots: p => {
    p.box(3, 4, 8, 12, P.wood); p.box(3, 14, 14, 7, P.wood); p.r(P.ink, 3, 20, 15, 2);
    for (const y of [6, 9, 12]) p.r(P.cream, 6, y, 4, 1); p.r(P.red, 4, 5, 6, 1); p.box(13, 8, 7, 9, P.woodDark); p.box(13, 15, 9, 6, P.woodDark); p.r(P.ink, 13, 20, 10, 2);
  },
  thermos: p => {
    p.box(8, 1, 9, 6, P.metal); p.box(7, 6, 11, 16, P.teal); p.r(P.metal, 8, 10, 9, 2); p.r(P.white, 9, 12, 2, 8); p.box(17, 9, 4, 8, P.grey);
  },
  binoculars: p => {
    p.box(2, 5, 8, 15, P.ink); p.box(14, 5, 8, 15, P.ink); p.r(P.grey, 4, 7, 4, 8); p.r(P.grey, 16, 7, 4, 8);
    p.r(P.blue, 3, 17, 6, 3); p.r(P.blue, 15, 17, 6, 3); p.box(9, 8, 6, 5, P.woodDark); p.r(P.white, 4, 17, 2, 1); p.r(P.white, 16, 17, 2, 1);
  },
  firework: p => {
    p.box(9, 9, 6, 11, P.red); p.r(P.gold, 10, 12, 4, 2); for (let y = 4; y <= 9; y++) p.r(P.redDark, 12 - Math.floor((y - 3) / 2), y, Math.max(1, y - 3), 1);
    p.line(P.wood, 12, 20, 12, 23); for (const [x, y] of [[3, 3], [20, 4], [2, 10], [21, 11]]) { p.r(P.gold, x, y, 2, 2); p.r(P.teal, x + 1, y + 3); }
  },
  compass: p => {
    p.oval(3, 4, 18, 18, P.gold); p.oval(6, 7, 12, 12, P.white); p.line(P.red, 12, 8, 12, 12, 1); p.line(P.blueDark, 12, 13, 12, 17, 1);
    p.r(P.ink, 11, 12, 3, 1); p.box(10, 1, 4, 4, P.metal); p.r(P.ink, 8, 12); p.r(P.ink, 16, 12);
  },
  cold_medicine: p => {
    p.box(3, 5, 18, 16, P.white); p.r(P.blueDark, 4, 6, 16, 4); p.r(P.red, 10, 12, 4, 7); p.r(P.red, 8, 14, 8, 3); p.r(P.cream, 4, 19, 16, 1); p.r(P.white, 6, 7, 6, 1);
  },
  coffee: p => {
    p.box(4, 9, 13, 12, P.white); p.box(16, 11, 5, 7, P.white); p.r(P.woodDark, 5, 10, 11, 3); p.r(P.red, 7, 15, 7, 3);
    p.line(P.metal, 7, 2, 8, 7); p.line(P.metal, 11, 2, 12, 7); p.r(P.ink, 3, 21, 16, 1);
  },
  gochujang: p => {
    p.box(6, 6, 12, 16, P.red); p.box(9, 2, 6, 5, P.white); p.r(P.gold, 7, 10, 10, 6); p.r(P.redDark, 9, 12, 6, 2); p.r(P.white, 7, 7, 1, 13);
  },
  whiskey: p => {
    p.box(9, 1, 6, 8, P.wood); p.box(5, 8, 14, 14, P.wood); p.r(P.cream, 7, 12, 10, 6); p.r(P.ink, 9, 14, 6, 1); p.r(P.ink, 9, 16, 4, 1); p.r(P.gold, 6, 9, 2, 12); p.r(P.ink, 10, 2, 4, 2);
  },
  harmonica: p => {
    p.box(1, 8, 22, 9, P.metal); p.r(P.grey, 2, 14, 20, 2); for (let x = 4; x < 20; x += 3) p.r(P.ink, x, 11, 2, 2); p.r(P.gold, 2, 9, 2, 7); p.r(P.gold, 20, 9, 2, 7); p.r(P.white, 5, 9, 13, 1);
  },
  life_vest: p => {
    p.box(3, 3, 8, 19, '#f08a2c'); p.box(13, 3, 8, 19, '#f08a2c'); p.r(P.ink, 11, 12, 2, 2); p.r(P.white, 4, 7, 6, 2); p.r(P.white, 14, 7, 6, 2); p.r(P.ink, 4, 14, 16, 2); p.r(P.metal, 10, 13, 4, 4);
  },
  grass_blanket: p => {
    p.box(2, 8, 20, 13, P.green); for (let x = 4; x < 21; x += 3) p.line(P.greenDark, x, 9, x - 1, 19); p.r(P.wood, 3, 12, 18, 1); p.r(P.wood, 3, 17, 18, 1);
    for (let x = 3; x < 21; x += 2) p.r(P.green, x, 21);
  },
  straw_cape: p => {
    p.oval(8, 1, 8, 7, P.wood); for (let y = 6; y <= 20; y++) { const h = Math.min(10, 3 + Math.floor((y - 5) / 2)); p.r(P.ink, 12 - h - 1, y, h * 2 + 2); p.r(y % 4 === 0 ? P.wood : P.gold, 12 - h, y, h * 2); }
    for (let x = 4; x < 21; x += 3) p.line(P.wood, x, 12, x, 20);
  },
  hide_vest: p => {
    p.box(4, 4, 16, 18, P.wood); p.r(P.ink, 10, 4, 4, 18); p.r(P.cream, 11, 5, 2, 16); p.r(P.woodDark, 5, 12, 5, 4); p.r(P.woodDark, 14, 8, 5, 3);
    p.oval(1, 4, 6, 8, P.ink); p.oval(17, 4, 6, 8, P.ink); for (const y of [8, 12, 16]) p.r(P.cream, 9, y, 6, 1);
  },
  fire_drill: p => {
    p.line(P.ink, 3, 5, 20, 5, 2); p.line(P.wood, 3, 4, 20, 4); p.line(P.cream, 3, 8, 20, 8); p.line(P.ink, 11, 3, 11, 18, 3); p.line(P.woodDark, 12, 4, 12, 17);
    p.box(3, 18, 18, 4, P.wood); p.r(P.ink, 11, 18, 3, 2); p.r(P.red, 15, 16, 2, 2);
  },
  torch: p => {
    p.line(P.ink, 11, 11, 8, 20, 4); p.line(P.wood, 12, 11, 9, 20, 2); p.oval(8, 7, 9, 7, P.woodDark); p.oval(8, 1, 9, 10, P.red); p.oval(10, 4, 5, 7, P.gold); p.r(P.white, 12, 7, 1, 2);
  },
  spear: p => {
    p.line(P.ink, 3, 20, 17, 6, 3); p.line(P.green, 4, 20, 18, 6, 1); p.box(16, 2, 6, 6, P.metal); p.r(P.metal, 19, 1, 4, 3); p.r(P.wood, 13, 9, 3, 3); p.r(P.greenDark, 8, 15, 2, 1);
  },
  fish_trap: p => {
    p.oval(2, 6, 20, 14, P.wood); for (let x = 5; x < 20; x += 3) p.line(P.woodDark, x, 8, x + 1, 18); p.oval(2, 9, 7, 8, P.ink); p.r(P.blue, 13, 12, 5, 3); p.r(P.blue, 18, 11, 1, 5); p.r(P.ink, 14, 13);
  },
  snare: p => {
    p.line(P.ink, 4, 21, 8, 3, 2); p.line(P.wood, 5, 21, 9, 3); p.line(P.ink, 9, 3, 17, 5, 1); p.oval(10, 8, 12, 12, P.green); p.oval(12, 10, 8, 8, P.cream); p.line(P.green, 17, 5, 16, 8, 1);
  },
  clay_pot: p => {
    p.oval(3, 7, 18, 15, '#b5673f'); p.box(6, 4, 12, 5, '#b5673f'); p.r('#d98d5f', 6, 11, 3, 6); p.r(P.ink, 8, 5, 8, 1); p.r('#8a4a2c', 5, 15, 14, 1);
  },
  bamboo_flask: p => {
    p.box(7, 4, 10, 18, P.green); p.r(P.greenDark, 8, 10, 8, 1); p.r(P.greenDark, 8, 16, 8, 1); p.box(9, 1, 6, 4, P.wood); p.r('#93b765', 9, 6, 2, 14); p.line(P.cream, 17, 6, 21, 12);
  },
  salve: p => {
    p.oval(2, 9, 20, 12, P.cream); p.oval(5, 10, 14, 7, '#d98a3a'); p.r('#f0b56a', 8, 11, 5, 1); p.r(P.green, 15, 4, 5, 4); p.line(P.greenDark, 13, 12, 18, 6); p.r(P.wood, 4, 18, 16, 1);
  },
  necklace: p => {
    for (const [x, y] of [[3, 4], [2, 8], [3, 12], [6, 16], [18, 4], [19, 8], [18, 12], [15, 16]]) p.oval(x, y, 4, 4, P.cream); p.line(P.wood, 5, 4, 12, 2); p.line(P.wood, 12, 2, 19, 4); p.oval(9, 16, 7, 7, P.white); p.r(P.red, 12, 18, 1, 3);
  },
} satisfies Record<string, Draw>);
const EXTRAS: Record<string, Draw> = {
  mat_bamboo: p => {
    for (const x of [4, 10, 16]) { p.box(x, 2, 5, 20, P.green); p.r(P.greenDark, x + 1, 8, 3, 1); p.r(P.greenDark, x + 1, 15, 3, 1); p.r('#93b765', x + 1, 3, 1, 18); }
  },
  mat_clay: p => {
    p.oval(2, 8, 20, 13, '#9a7a66'); p.oval(6, 4, 12, 11, '#b08d77'); p.r('#c7a891', 8, 6, 4, 2); p.r('#7d6050', 5, 16, 6, 1); p.r('#7d6050', 13, 13, 4, 1);
  },
  mat_resin: p => {
    p.oval(5, 3, 14, 18, '#d98a3a'); p.oval(8, 6, 7, 10, '#f0b56a'); p.r(P.white, 9, 7, 2, 3); p.r(P.woodDark, 4, 19, 16, 2); p.r('#b96d22', 14, 14, 3, 4);
  },
  mat_hide: p => {
    p.box(5, 4, 14, 16, P.wood); p.box(2, 3, 5, 5, P.wood); p.box(17, 3, 5, 5, P.wood); p.box(2, 16, 5, 5, P.wood); p.box(17, 16, 5, 5, P.wood); p.r(P.wood, 6, 5, 12, 14); p.r(P.woodDark, 9, 8, 4, 3); p.r(P.cream, 13, 13, 3, 2);
  },
  // 손수 만들기 재료
  mat_fiber: p => {
    p.oval(3, 6, 18, 14, P.wood);
    for (let x = 5; x <= 17; x += 3) p.line(P.cream, x, 8, x + 2, 17);
    p.line(P.woodDark, 4, 13, 19, 12); p.r(P.cream, 8, 5, 6, 1);
  },
  mat_vine: p => {
    p.line(P.ink, 3, 20, 20, 3, 3); p.line(P.green, 4, 20, 20, 4, 1);
    p.oval(4, 6, 7, 5, P.green); p.oval(13, 14, 7, 5, P.green);
    p.r(P.greenDark, 6, 8, 3, 1); p.r(P.greenDark, 15, 16, 3, 1);
  },
  mat_stone: p => {
    p.box(5, 9, 15, 11, P.grey); p.box(8, 5, 9, 6, P.grey);
    p.r(P.metal, 9, 6, 4, 2); p.r(P.metal, 7, 11, 3, 2);
    p.line(P.ink, 13, 12, 17, 17); p.r(P.metal, 14, 11, 1, 1);
  },
  mat_shell: p => {
    p.oval(3, 5, 18, 15, P.cream); p.box(9, 18, 6, 4, P.cream);
    for (const x of [7, 10, 13, 16]) p.line(P.wood, 12, 19, x, 8);
    p.r(P.white, 6, 9, 2, 3);
  },
  mat_scrap: p => {
    p.box(3, 6, 13, 10, P.grey); p.r(P.redDark, 5, 8, 4, 2); p.r(P.wood, 10, 11, 3, 2);
    p.box(14, 12, 7, 9, P.metal); p.r(P.ink, 16, 14, 3, 3);
    p.line(P.ink, 6, 18, 11, 21, 2); p.r(P.metal, 6, 17, 2, 1);
  },
  mat_herb: p => {
    p.line(P.greenDark, 12, 21, 12, 10, 2);
    p.oval(4, 4, 9, 9, P.green); p.oval(12, 4, 9, 9, P.green); p.oval(8, 11, 9, 8, P.green);
    p.r(P.greenDark, 7, 7, 3, 1); p.r(P.greenDark, 15, 7, 3, 1); p.r(P.cream, 11, 14, 2, 1);
  },
  unknown: p => {
    p.box(5, 4, 14, 17, P.grey); p.r(P.metal, 8, 7, 7, 2);
    p.r(P.metal, 13, 9, 2, 3); p.r(P.metal, 10, 11, 5, 2);
    p.r(P.metal, 10, 13, 2, 2); p.r(P.white, 10, 17, 2, 2);
  },
  resource_water: p => {
    for (let y = 3; y < 13; y++) {
      const half = Math.floor((y - 2) / 2); p.r(P.ink, 12 - half, y, half * 2 + 1);
      if (half) p.r(P.blue, 13 - half, y, half * 2 - 1);
    }
    p.oval(6, 10, 13, 12, P.blue); p.r(P.white, 9, 13, 2, 5);
  },
  resource_food: p => {
    p.line(P.ink, 5, 6, 18, 18, 4); p.line(P.cream, 6, 7, 19, 19, 2);
    p.oval(8, 3, 13, 14, P.wood); p.r(P.redDark, 12, 5, 5, 9);
    p.r(P.cream, 14, 7, 2, 5); p.oval(2, 15, 5, 6, P.white);
  },
  resource_wood: p => {
    p.box(3, 6, 16, 6, P.wood); p.oval(15, 6, 7, 6, P.cream);
    p.box(2, 13, 16, 7, P.woodDark); p.oval(14, 13, 8, 7, P.wood);
    p.r(P.cream, 4, 7, 9, 1); p.r(P.wood, 3, 14, 8, 1); p.r(P.ink, 18, 15, 1, 3);
  },
  resource_materials: p => {
    p.box(3, 5, 16, 6, P.redDark); p.r(P.red, 4, 6, 14, 3);
    p.box(6, 11, 16, 7, P.redDark); p.r(P.red, 7, 12, 14, 3);
    p.r(P.cream, 9, 12, 1, 3); p.r(P.cream, 16, 6, 1, 3);
  },
  resource_gold: p => {
    p.box(4, 13, 16, 6, P.gold); p.r(P.wood, 5, 16, 14, 2);
    p.box(7, 7, 14, 6, P.gold); p.r(P.cream, 8, 8, 12, 1);
    p.oval(3, 2, 10, 13, P.gold); p.r(P.cream, 6, 5, 2, 6);
  },
};
export const ITEM_ART_IDS: readonly string[] = Object.keys(ITEMS);
/** 손수 만들기 재료 도트 */
export const MAT_ART_IDS: readonly string[] = Object.keys(EXTRAS).filter((id) => id.startsWith('mat_'));
export const RESOURCE_ART: Record<string, string> = {
  water: 'resource_water', food: 'resource_food', ramen: 'ramen', rice: 'rice',
  wood: 'resource_wood', materials: 'resource_materials', gold: 'resource_gold',
};
/** DOM 없는 팔레트 도형. 에셋 누락·경계 검증에서도 같은 그림을 검사한다. */
export function paintItem(ctx: Ctx, id: string): void {
  ctx.clearRect(0, 0, ITEM_ICON_SIZE, ITEM_ICON_SIZE);
  (Object.hasOwn(ITEMS, id) ? ITEMS[id] : Object.hasOwn(EXTRAS, id) ? EXTRAS[id] : Object.hasOwn(UI_ART, id) ? UI_ART[id] : EXTRAS.unknown)(new Pixels(ctx));
}
const cache = new Map<string, HTMLCanvasElement>();
export function itemSprite(id: string): HTMLCanvasElement {
  const key = Object.hasOwn(ITEMS, id) || Object.hasOwn(EXTRAS, id) || Object.hasOwn(UI_ART, id) ? id : 'unknown';
  let c = cache.get(key);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = ITEM_ICON_SIZE;
    paintItem(c.getContext('2d')!, key); cache.set(key, c);
  }
  return c;
}
export function drawItemIcon(ctx: CanvasRenderingContext2D, id: string, x: number, y: number, size = ITEM_ICON_SIZE): void {
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(itemSprite(id), x, y, size, size);
}

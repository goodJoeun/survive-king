import type { JobId } from '../content/types';
import { P, type PixelContext } from './pixels';

// One letter is one solid pixel. Dots and the margins around each pose are transparent.
const palette: Record<string, string> = {
  k: P.ink, w: P.white, c: P.cream, r: P.red, R: P.redDark,
  s: '#edbd91', S: '#c58a64', h: '#63412d', H: '#966443',
  n: '#354757', N: '#506777', t: P.teal, T: '#205c59',
  g: P.green, G: P.greenDark, a: '#b9b175', y: P.gold, b: P.woodDark,
};

const sprites: Record<JobId, readonly string[]> = {
  office: [
    '.......kkkkk', '.....kkHHHHHkk', '....khHHhhhhhhk',
    '....khhhhkkhssk', '....khhsssssksk', '....kSsksssskssk',
    '.....kSsssssssk', '......kssSShsk', '.......kSSssk',
    '.....kkwcSckkk', '....kwwwcrwcck', '...kwwkwrRwwcck',
    '...kcckwrrwwcck', '...ksskwrRwwksk', '...ksskwRRwwksk',
    '....kkkwwcwwksk', '......kbbbybkkk', '.....kkkkkkkkkkk',
    '.....kNNNknnnkbk', '.....kNNnknnnkbbkk', '.....kNnnkknnkbbbk',
    '.....kNnnk.knkbbbk', '.....knnnk.knkkkkk', '....kkbbbk.kbbkk',
    '....kkkkkk.kkkkkk',
  ],
  chef: [
    '.......kkk', '....kkkwwwkkk', '...kwwwwwwwwwkk',
    '..kwwcwwwwcwwwwk', '..kwwcwwwwcwwwwk', '...kccwwwwwwcck',
    '....kwwwwwwwck', '....kcccccccck', '....khSSsssssk',
    '....khsksssskk', '....kSskssssksk', '.....kssssssssk',
    '.....kshhsshsk', '......kSSsssk', '....kkwrRRrwwkk',
    '...kwwwcrrwwwwwk', '..kwwwcwrcwkwwwwk', '..kcckwwkwwkwwcck',
    '..ksskwcwwwwckssk', '..kssktTTTTTtkssk', '...kkktTttttTkkk',
    '.....ktTttttTk', '.....kttTTTTtk', '.....ktttttttk',
    '.....kTTTTTTTk', '.....knnnknnnk', '....kkbbbkbbbk',
    '....kkkkkkkkkkk',
  ],
  reservist: [
    '......kkkkkk', '....kkggggagkk', '...kggGgggaaGgk',
    '...kaGGGggggGGk', '..kkkkkkkkkkkkk', '..kGGGkksssshhk',
    '.....ksksssskSk', '....ksskssssksk', '.....ksssssssSk',
    '......kshssSSk', '.......kSSSSk', '...kkkkgaGGagkk',
    '..kGGGkgGaGGgggk', '..kgagkgyaGggagk', '..kggGkgbbggGGGk',
    '..kGGGkggbbaggck', '...kbkkgGgbbGksk', '...kkkgGGggbbksk',
    '.....kbbbbybbkkk', '.....kgagGkGGgk', '.....kggGkkGagk',
    '.....kGGgk.kggk', '.....kggGk.kaGk', '.....kbbbk.kbbk',
    '....kbbbbk.kbbbk', '....kkkkkk.kkkkkk',
  ],
};

export const JOB_ART_W = 20;
export const JOB_ART_H = 28;

export function drawCharacter(ctx: PixelContext, job: JobId, x: number, y: number, scale = 1, tick = 1) {
  const rows = sprites[job];
  const top = y + (JOB_ART_H - rows.length) * scale;
  for (const [row, cells] of rows.entries()) {
    for (let col = 0; col < cells.length;) {
      const symbol = cells[col];
      let end = col + 1;
      while (cells[end] === symbol) end++;
      if (symbol !== '.') {
        ctx.fillStyle = palette[symbol];
        for (let dy = 0; dy < scale; dy++)
          ctx.fillRect(x + col * scale, top + row * scale + dy, (end - col) * scale, 1);
      }
      col = end;
    }
  }
  // The office worker blinks and the loose end of the tie catches the sea breeze.
  if (job === 'office') {
    const pixel = (color: string, col: number, row: number, width: number) => {
      ctx.fillStyle = color;
      for (let dy = 0; dy < scale; dy++) ctx.fillRect(x + col * scale, top + row * scale + dy, width * scale, 1);
    };
    if (tick % 22 === 0) {
      pixel(palette.s, 7, 5, 2);
      pixel(palette.s, 12, 5, 2);
      pixel(P.woodDark, 7, 6, 2);
      pixel(P.woodDark, 12, 6, 2);
    }
    if (Math.floor(tick / 5) % 2) {
      pixel(P.white, 8, 14, 2);
      pixel(P.redDark, 6, 14, 2);
    }
  }
}

export const HERO_W = 146, HERO_H = 64;
export const HERO_AT = { x: 56, y: 116 } as const;

export function drawHero(ctx: PixelContext, x: number, y: number, tick: number) {
  drawCharacter(ctx, 'office', x + 2, y + 2, 2, tick);
  drawCharacter(ctx, 'chef', x + 58, y + 6, 2, tick);
  drawCharacter(ctx, 'reservist', x + 108, y, 2, tick);
}

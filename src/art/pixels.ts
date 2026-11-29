/** 아이템과 HUD가 공유하는 1px 팔레트·그리기 도구. */
export const P = {
  ink: '#2b2220', white: '#f3f0e6', cream: '#e8d9b0', gold: '#e8b64c',
  red: '#d9493a', redDark: '#a8321f', blue: '#6fc3ee', blueDark: '#2f5f86',
  teal: '#2a8c8c', green: '#6b8a45', greenDark: '#3d5226',
  metal: '#c9d3d9', grey: '#79848e', wood: '#a8743f', woodDark: '#6b4a30',
} as const;
export type PixelContext = Pick<CanvasRenderingContext2D, 'fillStyle' | 'fillRect' | 'clearRect'>;
export class Pixels {
  constructor(private ctx: PixelContext) {}
  r(color: string, x: number, y: number, w = 1, h = 1) {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x, y, w, h);
  }
  box(x: number, y: number, w: number, h: number, color: string) {
    this.r(P.ink, x, y, w, h);
    this.r(color, x + 1, y + 1, w - 2, h - 2);
  }
  line(color: string, x: number, y: number, ex: number, ey: number, width = 1) {
    const dx = Math.abs(ex - x), sx = x < ex ? 1 : -1;
    const dy = -Math.abs(ey - y), sy = y < ey ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.r(color, x, y, width, width);
      if (x === ex && y === ey) break;
      const e = 2 * err;
      if (e >= dy) { err += dy; x += sx; }
      if (e <= dx) { err += dx; y += sy; }
    }
  }
  oval(x: number, y: number, w: number, h: number, color: string) {
    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
      const outer = ((px + .5 - w / 2) / (w / 2)) ** 2 + ((py + .5 - h / 2) / (h / 2)) ** 2;
      if (outer > 1) continue;
      const inner = ((px + .5 - w / 2) / (w / 2 - 1)) ** 2 + ((py + .5 - h / 2) / (h / 2 - 1)) ** 2;
      this.r(inner <= 1 ? color : P.ink, x + px, y + py);
    }
  }
  bottle(color: string, cap: string) {
    this.box(9, 3, 6, 4, cap); this.box(9, 6, 6, 4, color);
    this.box(7, 9, 10, 12, color); this.r(P.white, 9, 10, 1, 8);
  }
  book(x: number, y: number, color: string) {
    this.box(x, y, 13, 16, color); this.r(P.ink, x + 3, y + 1, 1, 14);
    this.r(P.white, x + 4, y + 12, 8, 2); this.r(P.cream, x + 4, y + 14, 8, 1);
  }
}

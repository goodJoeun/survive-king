import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import type { Person } from '../../survival/state';
import { lookFor } from '../../island/scene';
import type { JobId } from '../../content/types';
import { drawJobPortrait } from '../../island/islandArt';
import { drawCover, COVER_W, COVER_H } from '../../art/coverArt';
import { BUST, characterSprite } from '../../art/heroArt';

/**
 * 도트 원화를 화면의 실제 화소 수에 맞춰 옮긴다.
 * 먼저 정수배로 또렷하게 키운 뒤 줄이므로, 딱 떨어지지 않는 크기에서도 도트 굵기가 들쭉날쭉하지 않다.
 */
function usePixels(ref: RefObject<HTMLCanvasElement | null>, w: number, h: number) {
  const src = useRef<HTMLCanvasElement | null>(null);
  const big = useRef<HTMLCanvasElement | null>(null);
  const paint = () => {
    const el = ref.current;
    const s = src.current;
    if (!el || !s || !el.clientWidth) return;
    const ratio = window.devicePixelRatio || 1;
    const cw = Math.round(el.clientWidth * ratio), ch = Math.round(el.clientHeight * ratio);
    if (el.width !== cw || el.height !== ch) {
      el.width = cw;
      el.height = ch;
    }
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const k = Math.max(1, Math.ceil(cw / w - 0.01));
    let from = s;
    if (k > 1 && cw % w) {
      const b = (big.current ??= document.createElement('canvas'));
      if (b.width !== w * k) {
        b.width = w * k;
        b.height = h * k;
      }
      const bctx = b.getContext('2d')!;
      bctx.imageSmoothingEnabled = false;
      bctx.drawImage(s, 0, 0, b.width, b.height);
      from = b;
    }
    ctx.imageSmoothingEnabled = cw % w !== 0;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(from, 0, 0, cw, ch);
  };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => paint());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  /** 원본 캔버스에 그린 뒤 화면으로 옮긴다 */
  return (draw: (ctx: CanvasRenderingContext2D) => void) => {
    if (!src.current) {
      src.current = document.createElement('canvas');
      src.current.width = w;
      src.current.height = h;
    }
    const ctx = src.current.getContext('2d');
    if (!ctx) return;
    draw(ctx);
    paint();
  };
}

/** 표지의 섬과 세 사람, 준비물. 물결·연기·눈·넥타이만 천천히 움직인다. */
export function TitleArt() {
  const ref = useRef<HTMLCanvasElement>(null);
  const put = usePixels(ref, COVER_W, COVER_H);
  useEffect(() => {
    const draw = (tick: number) => put((ctx) => drawCover(ctx, tick));
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer: number | undefined;
    const update = () => {
      window.clearInterval(timer);
      draw(1);
      if (motion.matches) return;
      let tick = 1;
      timer = window.setInterval(() => {
        if (!document.hidden) draw(++tick);
      }, 1000 / 6);
    };
    // 제목과 단추를 먼저 보여 준 다음 원화를 그린다
    const first = window.setTimeout(update, 30);
    motion.addEventListener('change', update);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      motion.removeEventListener('change', update);
    };
  }, []);
  return <canvas ref={ref} className="title-art" />;
}

/** 직업 선택 카드: 표지에 선 그 사람의 상반신. */
export function JobPortrait({ job }: { job: JobId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const put = usePixels(ref, BUST.w, BUST.h);
  useEffect(() => {
    put((ctx) => {
      const r = characterSprite(job);
      ctx.clearRect(0, 0, BUST.w, BUST.h);
      ctx.putImageData(new ImageData(r.rgba(), r.w, r.h), -BUST.x, -BUST.y);
    });
  }, [job]);
  return <canvas ref={ref} className="job-portrait" aria-hidden="true" />;
}

/** 상태·동료 목록에도 게임 속의 실제 외모와 직업 복장을 표시한다. */
export function PersonIcon({ person, job, day }: { person: Person; job: JobId; day: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (ctx) drawJobPortrait(ctx, lookFor(person, job, day));
  }, [person, job, day]);
  return <canvas ref={ref} width={32} height={40} className="person-icon" aria-hidden="true" />;
}

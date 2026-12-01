import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Person } from '../../survival/state';
import { lookFor } from '../../island/scene';
import type { JobId } from '../../content/types';
import { drawJobPortrait } from '../../island/islandArt';
import { drawCover, COVER_W, COVER_H } from '../../art/coverArt';
import { drawCharacter, JOB_ART_H, JOB_ART_W } from '../../art/heroArt';

/** 표지의 섬과 주인공, 준비물. 물결과 주인공의 눈만 천천히 움직인다. */
export function TitleArt() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    drawCover(ctx, 1);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer: number | undefined;
    const update = () => {
      window.clearInterval(timer);
      if (motion.matches) {
        drawCover(ctx, 1);
        return;
      }
      let tick = 1;
      timer = window.setInterval(() => {
        if (!document.hidden) drawCover(ctx, ++tick);
      }, 1000 / 6);
    };
    update();
    motion.addEventListener('change', update);
    return () => {
      window.clearInterval(timer);
      motion.removeEventListener('change', update);
    };
  }, []);
  return <canvas ref={ref} width={COVER_W} height={COVER_H} className="title-art" />;
}

/** 직업 선택 카드와 표지에 같은 인물을 표시한다. */
export function JobPortrait({ job }: { job: JobId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, JOB_ART_W, JOB_ART_H);
      drawCharacter(ctx, job, 0, 0);
    }
  }, [job]);
  return <canvas ref={ref} width={JOB_ART_W} height={JOB_ART_H} className="job-portrait" aria-hidden="true" />;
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

import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Person } from '../../survival/state';
import { lookFor } from '../../island/scene';
import type { JobId } from '../../content/types';
import { drawJobPortrait } from '../../island/islandArt';
import { drawCover, COVER_W, COVER_H } from '../../art/coverArt';
import type { Look } from '../../island/scene';

const TITLE_LOOK: Look = {
  outfit: 'office', variant: 0, face: 'normal', bandage: false,
  cloud: false, sweat: false, germ: false, hunched: false,
  sitting: false, wear: 0, beardGrows: false,
};

/** 표지의 섬과 주인공, 준비물. 물결과 주인공의 머리칼·넥타이·눈만 천천히 움직인다. */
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

/** 직업을 고를 때 섬에서 입을 실제 옷을 미리 보여 준다. */
export function JobPortrait({ job }: { job: JobId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (ctx) drawJobPortrait(ctx, { ...TITLE_LOOK, outfit: job });
  }, [job]);
  return <canvas ref={ref} width={32} height={40} className="job-portrait" aria-hidden="true" />;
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

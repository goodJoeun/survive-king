import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Person } from '../../survival/state';
import { lookFor } from '../../island/scene';
import type { JobId } from '../../content/types';
import { drawJobPortrait, drawStage, STAGE_H } from '../../island/islandArt';
import type { Look, StageModel } from '../../island/scene';

const TITLE_LOOK: Look = {
  outfit: 'office', variant: 0, face: 'normal', bandage: false,
  cloud: false, sweat: false, germ: false, hunched: false,
  sitting: false, wear: 0, beardGrows: false,
};

const TITLE_SCENE: StageModel = {
  scene: 'beach', weather: 'sunny', time: 'morning',
  cast: [{ id: 'title', name: '나', isPlayer: true, look: TITLE_LOOK }],
  pet: 'dog', camp: { shelter: 'bag', fire: false },
  fireside: false, reaction: null, prop: 'ship',
};

/** 실제 플레이와 같은 배경·인물·배를 사용한 타이틀 일러스트. */
export function TitleArt() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    drawStage(ctx, TITLE_SCENE, 128, 1);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer: number | undefined;
    const update = () => {
      window.clearInterval(timer);
      if (motion.matches) {
        drawStage(ctx, TITLE_SCENE, 128, 1);
        return;
      }
      let tick = 1;
      timer = window.setInterval(() => {
        if (!document.hidden) drawStage(ctx, TITLE_SCENE, 128, ++tick);
      }, 1000 / 6);
    };
    update();
    motion.addEventListener('change', update);
    return () => {
      window.clearInterval(timer);
      motion.removeEventListener('change', update);
    };
  }, []);
  return <canvas ref={ref} width={128} height={STAGE_H} className="title-art" />;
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

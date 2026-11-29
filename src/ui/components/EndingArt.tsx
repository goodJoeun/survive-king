import { useLayoutEffect, useRef, useState } from 'react';
import { drawEndingScene } from '../../art/endingArt';
import { ENDING_SCENES } from '../../island/endingScene';
import { STAGE_H } from '../../island/islandArt';
import type { RunState } from '../../survival/state';

export default function EndingArt({ run }: { run: RunState }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 240, scale: 2 });
  useLayoutEffect(() => {
    if (!wrap.current) return;
    const measure = () => {
      const width = wrap.current!.clientWidth;
      if (!width) return;
      const scale = Math.max(2, Math.round(width / 240));
      const pixels = Math.ceil(width / scale);
      setSize(s => s.width === pixels && s.scale === scale ? s : { width: pixels, scale });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(wrap.current); measure();
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (ctx) drawEndingScene(ctx, run, size.width);
  }, [run, size]);
  const label = run.ending && ENDING_SCENES[run.ending.id]?.label;
  return <div ref={wrap} className="ending-art" role="img" aria-label={label || '섬에서의 마지막 풍경'}><canvas ref={canvas} width={size.width} height={STAGE_H} style={{ width: size.width * size.scale, height: STAGE_H * size.scale }} aria-hidden="true" /></div>;
}

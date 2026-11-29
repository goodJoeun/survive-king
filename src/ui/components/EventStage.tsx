import { useEffect, useMemo, useRef, useState } from 'react';
import { STAGE_H, drawStage } from '../../island/islandArt';
import { SCENE_LABEL, placeStage, stageModel } from '../../island/scene';
import type { RunState } from '../../survival/state';
import ItemIcon, { ItemSymbol } from './ItemIcon';
import { isDark } from '../../survival/world';

/** 원본 너비가 이쯤 되도록 정수배를 고른다 (도트가 뭉개지지 않게) */
const TARGET_W = 145;
const FPS = 6;
/** 낮 행동 화면의 장소 무대는 조금 작게 (선택지가 아래로 밀리지 않게) */
const TARGET_W_PLACE = 230;

/** 사건 카드 위의 작은 도트 무대: 지금 어디서, 누가, 어떤 꼴로 이 사건을 겪는지 보여 준다 */
export default function EventStage({ run, place }: { run: RunState; place?: boolean }) {
  const model = useMemo(() => (place ? placeStage(run) : stageModel(run)), [run, place]);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<{ w: number; scale: number } | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => {
      const cw = el.clientWidth;
      if (cw <= 0) return;
      const scale = Math.max(2, Math.round(cw / (place ? TARGET_W_PLACE : TARGET_W)));
      const w = Math.ceil(cw / scale);
      setSize((s) => (s && s.w === w && s.scale === scale ? s : { w, scale }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [place]);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || !model || !size) return;
    let t = 0;
    drawStage(ctx, model, size.w, t);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => drawStage(ctx, model, size.w, ++t), 1000 / FPS);
    return () => window.clearInterval(id);
  }, [model, size]);

  if (!model) return null;
  const label = SCENE_LABEL[model.scene];
  const who = model.cast.map((c) => (c.isPlayer ? '나' : c.name)).join(', ');
  return (
    <div className="event-stage" ref={wrap} role="img" aria-label={`${label.name}에 있는 ${who}`}>
      {size && (
        <canvas
          ref={canvas}
          width={size.w}
          height={STAGE_H}
          style={{ width: size.w * size.scale, height: STAGE_H * size.scale }}
        />
      )}
      {place && isDark(run.clock) && <span className="stage-night-mark" aria-hidden="true"><ItemIcon id="ui-moon" size={20} /></span>}
      <span className="stage-place">
        <ItemSymbol symbol={label.emoji} size={16} /> {label.name}
      </span>
    </div>
  );
}

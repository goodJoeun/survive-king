import { campNames } from '../../survival/islandStories';
import { animateVisible } from '../../core/mobile';
import { useEffect, useMemo, useRef, useState } from 'react';
import { STAGE_H, drawStage, stageHeight } from '../../island/islandArt';
import { SCENE_LABEL, madeItems, placeStage, stageModel } from '../../island/scene';
import type { RunState } from '../../survival/state';
import { content } from '../../content';
import ItemIcon, { ItemSymbol } from './ItemIcon';
import { isDark } from '../../survival/world';

/** 원본 너비가 이쯤 되도록 정수배를 고른다 (도트가 뭉개지지 않게) */
const TARGET_W = 145;
const FPS = 6;
/** 낮 행동 화면의 장소 무대는 조금 작게 (선택지가 아래로 밀리지 않게) */
const TARGET_W_PLACE = 230;
const TARGET_W_LOW = 330;

/** 사건 카드 위의 작은 도트 무대: 지금 어디서, 누가, 어떤 꼴로 이 사건을 겪는지 보여 준다 */
export default function EventStage({ run, place, fresh }: { run: RunState; place?: boolean; /** 반짝일 것을 바로 정한다 */ fresh?: string[] }) {
  // 방금 지은 것·만든 것은 잠깐 반짝인다
  const before = useRef<{ key: string; have: string[] } | null>(null);
  const model = useMemo(() => {
    const m = place ? placeStage(run) : stageModel(run);
    if (!m) return m;
    const old = before.current?.key === `${run.seed}:${run.day}` ? before.current.have : null;
    return { ...m, camp: { ...m.camp, fresh: fresh ?? (old ? [...run.facilities, ...m.camp.made].filter((id) => !old.includes(id)) : []) } };
  }, [run, place]);
  useEffect(() => {
    before.current = { key: `${run.seed}:${run.day}`, have: [...run.facilities, ...madeItems(run)] };
  }, [run]);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<{ w: number; scale: number } | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => {
      const cw = el.clientWidth;
      if (cw <= 0) return;
      // 가로로 눕힌 폰에서는 장소 그림을 더 작게
      const scale = Math.max(2, Math.round(cw / (place ? (window.innerHeight < 480 ? TARGET_W_LOW : TARGET_W_PLACE) : TARGET_W)));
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
    return animateVisible(ctx.canvas, FPS, () => drawStage(ctx, model, size.w, ++t));
  }, [model, size]);

  if (!model) return null;
  const label = SCENE_LABEL[model.scene];
  const height = stageHeight(model);
  const placeName = model.scene === 'camp' ? campNames[model.camp.rank ?? 0] : label.name;
  const flags = model.camp.pennants?.length ?? 0;
  const names = model.scene === 'camp' ? [...run.facilities.map((f) => content.facilityMap[f].name), ...model.camp.made.map((id) => content.itemMap[id].name)] : [];
  const who = model.cast.map((c) => (c.isPlayer ? '나' : c.name)).join(', ');
  return (
    <div className={`event-stage ${model.scene === 'camp' && (flags || model.camp.rank) ? 'grown' : ''} ${height > STAGE_H ? 'yard' : ''}`} ref={wrap} style={size ? { ['--dot' as string]: `${size.scale}px` } : undefined} role="img" aria-label={`${placeName}에 있는 ${who}${model.scene === 'camp' && flags ? '. 탐험 깃발 ' + flags + '개' : ''}${names.length ? `. 캠프에 있는 것: ${names.join(', ')}` : ''}`}>
      {size && (
        <canvas
          ref={canvas}
          width={size.w}
          height={height}
          style={{ width: size.w * size.scale, height: height * size.scale }}
        />
      )}
      {place && isDark(run.clock) && <span className="stage-night-mark" aria-hidden="true"><ItemIcon id="ui-moon" size={20} /></span>}
      <span className="stage-place">
        <ItemSymbol symbol={label.emoji} size={16} /> {placeName}
      </span>
    </div>
  );
}

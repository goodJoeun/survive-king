import { useLayoutEffect, useRef } from 'react';
import { ITEM_ICON_SIZE, drawItemIcon } from '../../art/itemArt';
import { content } from '../../content';
import { UI_SYMBOLS } from '../../art/uiArt';

export default function ItemIcon({ id, size = 24, label }: { id: string; size?: number; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    // 같은 캔버스에 다른 그림이 오면 (지도에서 다른 곳을 누를 때 등) 앞 그림이 비쳐 보이지 않게 지운다
    ctx.clearRect(0, 0, ITEM_ICON_SIZE, ITEM_ICON_SIZE);
    drawItemIcon(ctx, id, 0, 0);
  }, [id]);
  return <canvas ref={ref} width={ITEM_ICON_SIZE} height={ITEM_ICON_SIZE} className="item-icon" style={{ width: size, maxWidth: '100%', height: 'auto' }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}
const SYMBOL_ASSETS: Record<string, string> = {
  ...Object.fromEntries(content.items.map(item => [item.emoji, item.id])),
  ...UI_SYMBOLS,
  '💧': 'resource_water', '🍖': 'resource_food', '🪵': 'resource_wood',
  '🧱': 'resource_materials', '🪙': 'resource_gold',
  ...Object.fromEntries(content.mats.map(m => [m.emoji, `mat_${m.id}`])),
};
/** 이전 저장·콘텐츠의 그림 기호도 같은 도트로 표시한다. */
export function ItemSymbol({ symbol, size = 24 }: { symbol: string; size?: number }) {
  return Object.hasOwn(SYMBOL_ASSETS, symbol) ? <ItemIcon id={SYMBOL_ASSETS[symbol]} size={size} /> : <>{symbol}</>;
}
export function ItemLabel({ id, size = 24 }: { id: string; size?: number }) {
  return <span className="item-label"><ItemIcon id={id} size={size} /><span>{content.itemMap[id]?.name ?? id}</span></span>;
}
export { ItemIcon as PixelIcon };
const SYMBOL_PATTERN = new RegExp('(' + Object.keys(SYMBOL_ASSETS).sort((a,b)=>b.length-a.length).map(value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|') + ')','gu');
/** 문구는 유지하면서 이미 알려진 그림 기호만 공용 도트로 바꾼다. */
export function PixelText({ text, size = 16 }: { text: string; size?: number }) {
  return <>{text.split(SYMBOL_PATTERN).map((part,i)=>Object.hasOwn(SYMBOL_ASSETS,part)?<ItemIcon key={i} id={SYMBOL_ASSETS[part]} size={size}/>:part)}</>;
}

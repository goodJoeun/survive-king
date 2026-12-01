import { useEffect, useState } from 'react';

interface Tip {
  text: string;
  x: number;
  /** 화면에서의 위치. below면 y 아래로, 아니면 y 위로 펼친다 */
  y: number;
  below: boolean;
}

/** 손가락으로는 마우스를 올려 볼 수 없으니, 이만큼 꾹 누르면 설명을 보여 준다 */
const HOLD_MS = 420;
const SHOW_MS = 4000;
const OWN_ACTION = 'button, a, summary, label, input, [role="button"]';

/**
 * 터치 화면의 도움말. title이 있는 것을 누르면(버튼이면 꾹 누르면) 말풍선으로 보여 준다.
 * 마우스에는 브라우저의 title 풍선이 있으니 끼어들지 않는다.
 */
export default function TouchTip() {
  const [tip, setTip] = useState<Tip | null>(null);

  useEffect(() => {
    let hold = 0;
    let at: { x: number; y: number; id: number } | null = null;
    let eatClick = false;
    const find = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>('[title]') : null);
    const show = (el: HTMLElement) => {
      if (!el.title) return;
      const r = el.getBoundingClientRect();
      const below = r.top < window.innerHeight * 0.45;
      setTip({ text: el.title, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below });
    };
    const stop = () => {
      window.clearTimeout(hold);
      at = null;
    };
    const down = (e: PointerEvent) => {
      setTip(null);
      eatClick = false;
      stop();
      if (e.pointerType === 'mouse') return;
      const el = find(e);
      at = { x: e.clientX, y: e.clientY, id: e.pointerId };
      if (!el) return;
      hold = window.setTimeout(() => {
        eatClick = true;
        show(el);
      }, HOLD_MS);
    };
    const move = (e: PointerEvent) => {
      if (at && at.id === e.pointerId && Math.hypot(e.clientX - at.x, e.clientY - at.y) > 12) stop();
    };
    const up = (e: PointerEvent) => {
      const tapped = at?.id === e.pointerId && !eatClick;
      stop();
      // 꾹 누른 뒤의 click만 막는다. 오지 않는 브라우저도 있으니 잠깐만 기다린다
      if (eatClick) window.setTimeout(() => (eatClick = false), 400);
      if (!tapped) return;
      const el = find(e);
      const act = e.target instanceof Element ? e.target.closest(OWN_ACTION) : null;
      // 누르면 할 일이 있는 것은 그 일을 하게 둔다
      if (el && !act) show(el);
    };
    const click = (e: Event) => {
      if (!eatClick) return;
      eatClick = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const hide = () => {
      stop();
      setTip(null);
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointermove', move, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', hide, true);
    document.addEventListener('click', click, true);
    window.addEventListener('scroll', hide, true);
    return () => {
      stop();
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('pointercancel', hide, true);
      document.removeEventListener('click', click, true);
      window.removeEventListener('scroll', hide, true);
    };
  }, []);

  useEffect(() => {
    if (!tip) return;
    const id = window.setTimeout(() => setTip(null), SHOW_MS);
    return () => window.clearTimeout(id);
  }, [tip]);

  if (!tip) return null;
  // 말풍선은 최대 280px. 화면 밖으로 나가지 않게 가운데를 민다
  const half = Math.min(140, window.innerWidth / 2 - 10);
  const x = Math.max(half + 10, Math.min(window.innerWidth - half - 10, tip.x));
  return (
    <div className={`touch-tip ${tip.below ? 'below' : 'above'}`} role="status" style={{ left: x, top: tip.y }}>
      {tip.text}
    </div>
  );
}

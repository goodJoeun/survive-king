import { type MouseEvent, type PointerEvent, useSyncExternalStore } from 'react';

/** 섬 화면이 탭 하나씩 보이는 좁은 화면 (styles.css의 959px 경계와 같다) */
export const COMPACT = '(max-width: 959px)';

export const matches = (q: string): boolean => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches;

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia?.(query);
      m?.addEventListener('change', cb);
      return () => m?.removeEventListener('change', cb);
    },
    () => matches(query),
    () => false,
  );
}

/** 손가락을 떼면 뒤따라오는 click이, 그새 바뀐 화면의 엉뚱한 버튼을 누르지 않게 한다 */
function eatGhostClick(el: HTMLElement): void {
  const eat = (c: Event) => {
    if (el.contains(c.target as Node)) return;
    c.preventDefault();
    c.stopPropagation();
  };
  const off = () => {
    window.removeEventListener('pointerup', off);
    window.removeEventListener('pointercancel', off);
    window.setTimeout(() => document.removeEventListener('click', eat, true), 350);
  };
  document.addEventListener('click', eat, true);
  window.addEventListener('pointerup', off);
  window.addEventListener('pointercancel', off);
}

/**
 * 누르는 순간 먹는 버튼. 브라우저는 다른 손가락이 화면에 닿아 있으면 click을 보내지 않으므로
 * (조이스틱을 밀면서 Ⓐ) pointerdown을 쓴다. 키보드·스크린리더의 click(detail 0)도 받는다.
 */
export function press(fn: () => void) {
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button > 0) return;
      e.preventDefault();
      eatGhostClick(e.currentTarget);
      fn();
    },
    onClick: (e: MouseEvent<HTMLElement>) => {
      if (e.detail === 0) fn();
    },
  };
}

/** 보통 버튼인데, 다른 손가락이 닿아 있을 때(click이 오지 않는 둘째 손가락)도 눌린다 */
export function tap(fn: () => void) {
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      e.currentTarget.dataset.tap = e.isPrimary ? '' : `${e.pointerId}:${e.clientX}:${e.clientY}`;
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      const [id, x, y] = (e.currentTarget.dataset.tap || '').split(':').map(Number);
      if (e.isPrimary || id !== e.pointerId || Math.hypot(e.clientX - x, e.clientY - y) > 12) return;
      e.currentTarget.dataset.tap = 'done';
      fn();
    },
    onClick: (e: MouseEvent<HTMLElement>) => {
      const done = e.currentTarget.dataset.tap === 'done';
      e.currentTarget.dataset.tap = '';
      if (!done || e.detail === 0) fn();
    },
  };
}

/** 글을 고르거나 꾹 눌러 저장할 수 있어야 하는 곳 */
const FREE = 'input, textarea, [contenteditable], .selectable, .share-img';

/** 꾹 누르거나 끌 때 브라우저가 끼어드는 것(선택·복사 메뉴·이미지 끌기·두 손가락 확대)을 막는다 */
export function attachTouchGuards(): () => void {
  const free = (e: Event) => e.target instanceof Element && !!e.target.closest(FREE);
  // 마우스 오른쪽 클릭 메뉴는 그대로 둔다. 터치 뒤 잠깐 사이의 contextmenu 만 막는다
  let touchedAt = -1e9;
  const touched = () => (touchedAt = performance.now());
  const noMenu = (e: Event) => {
    const byTouch = (e as unknown as { pointerType?: string }).pointerType === 'touch' || performance.now() - touchedAt < 2500;
    if (byTouch && !free(e)) e.preventDefault();
  };
  const noDrag = (e: Event) => !free(e) && e.preventDefault();
  const noPinch = (e: Event) => document.querySelector('.prep-screen') && e.preventDefault();
  const opt = { capture: true };
  const passive = { capture: true, passive: true };
  document.addEventListener('touchstart', touched, passive);
  document.addEventListener('touchmove', touched, passive);
  document.addEventListener('contextmenu', noMenu, opt);
  document.addEventListener('dragstart', noDrag, opt);
  document.addEventListener('selectstart', noDrag, opt);
  document.addEventListener('gesturestart', noPinch, opt);
  return () => {
    document.removeEventListener('touchstart', touched, opt);
    document.removeEventListener('touchmove', touched, opt);
    document.removeEventListener('contextmenu', noMenu, opt);
    document.removeEventListener('dragstart', noDrag, opt);
    document.removeEventListener('selectstart', noDrag, opt);
    document.removeEventListener('gesturestart', noPinch, opt);
  };
}

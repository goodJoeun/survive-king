import { useSyncExternalStore } from 'react';

export const hands = { both: '양손', left: '왼손', right: '오른손' };
type Hand = keyof typeof hands;
interface Settings { hand: Hand; vibration: boolean }
const key = 'isl-mobile-controls';

function readSettings(): Settings {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '{}');
    return {
      hand: value.hand === 'left' || value.hand === 'right' ? value.hand : 'both',
      vibration: value.vibration === true,
    };
  } catch { return { hand: 'both', vibration: false }; }
}

let settings = readSettings();
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
export function useControls() {
  return useSyncExternalStore(subscribe, () => settings);
}

let nativePulse: ((ms: number) => void) | undefined;
export function setNativePulse(pulse: (ms: number) => void) { nativePulse = pulse; }
export const canVibrate = () => !!nativePulse || typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
const pulses = { pickup: 16, board: 40, warn: 24, flood: 32, timeout: 50, denied: 20, good: 16, bad: 25, crit: 36, fumble: 40 };
let last = -Infinity;

export function feedback(event: string) {
  if (!settings.vibration || !canVibrate() || document.hidden || !Object.hasOwn(pulses, event)) return;
  const now = performance.now();
  if (now - last < 150) return;
  try {
    const duration = pulses[event as keyof typeof pulses];
    if (nativePulse) {
      nativePulse(duration);
      last = now;
    } else if (navigator.vibrate(duration)) last = now;
  } catch { /* 진동을 차단한 웹뷰에서도 게임은 계속된다. */ }
}

export function setControls(change: Partial<Settings>) {
  settings = { ...settings, ...change };
  try { localStorage.setItem(key, JSON.stringify(settings)); } catch { /* 이번 실행에만 적용 */ }
  if (change.vibration) feedback('pickup');
  listeners.forEach((fn) => fn());
}

/** 시간 진행과 관계없는 그림만 화면에 보일 때 갱신한다. */
export function animateVisible(el: Element, fps: number, draw: () => void) {
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let timer: number | undefined;
  let disposed = false;
  let visible = typeof IntersectionObserver === 'undefined';
  const sync = () => {
    window.clearInterval(timer);
    if (!disposed && visible && !document.hidden && !motion?.matches) timer = window.setInterval(draw, 1000 / fps);
  };
  const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  observer?.observe(el);
  document.addEventListener('visibilitychange', sync);
  motion?.addEventListener('change', sync);
  sync();
  return () => {
    disposed = true;
    observer?.disconnect();
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', sync);
    motion?.removeEventListener('change', sync);
  };
}

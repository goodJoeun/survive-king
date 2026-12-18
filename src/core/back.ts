import { useEffect, useRef } from 'react';

/**
 * 안드로이드 뒤로 가기(와 브라우저 뒤로 가기)를 게임 안에서 받는다.
 * 기록에 자리표 하나를 쌓아 두고, 뒤로 가면 맨 위 화면이 처리한 뒤 다시 쌓는다.
 */
const stack: { current: () => void }[] = [];
let armed = false;

function arm(): void {
  if (armed) return;
  try {
    history.pushState({ island: true }, '');
    armed = true;
  } catch {
    /* 기록을 못 쓰는 환경 — 뒤로 가기는 브라우저에 맡긴다 */
  }
}

export function handleBack(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top.current();
  return true;
}

function onPop(): void {
  armed = false;
  handleBack();
  // 처리하면서 화면이 바뀌고 난 뒤에도 받을 곳이 남아 있으면 다시 쌓는다
  window.setTimeout(() => stack.length && arm(), 0);
}

if (typeof window !== 'undefined') window.addEventListener('popstate', onPop);

/** active인 동안 뒤로 가기를 fn이 받는다. 나중에 켜진 것이 먼저 받는다 */
export function useBack(active: boolean, fn: () => void): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return;
    stack.push(ref);
    if (import.meta.env.MODE !== 'native') arm();
    return () => {
      stack.splice(stack.indexOf(ref), 1);
    };
  }, [active]);
}

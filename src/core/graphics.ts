/**
 * 배 탐색 화면의 그래픽: 2D(도트 단면, Phaser) / 3D(앞벽을 뗀 배 디오라마, Three.js).
 * 규칙은 둘 다 같은 PrepSim 이라 어느 쪽으로 해도 판의 결과는 같다. 기기에 맞는 쪽을 추천하고, 고른 것은 기억한다.
 */
import { useSyncExternalStore } from 'react';
import { matches } from './touch';

export type GraphicsMode = '2d' | '3d';

const KEY = 'isl-graphics';

let webgl: boolean | null = null;
/** 3D 화면을 그릴 수 있는가 (WebGL2) */
export function canUse3D(): boolean {
  if (webgl !== null) return webgl;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    webgl = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webgl = false;
  }
  return webgl;
}

/**
 * 마우스와 넓은 화면이면 3D, 손가락·좁은 화면이면 2D.
 * 조건은 배 화면에 조이스틱이 나오는 조건(PrepScreen)과 같다: 조이스틱을 쓰는 기기는 2D가 더 잘 보인다.
 */
export function recommendedMode(): GraphicsMode {
  if (!canUse3D()) return '2d';
  return matches('(hover: none), (pointer: coarse), (max-width: 760px)') ? '2d' : '3d';
}

const listeners = new Set<() => void>();

function stored(): GraphicsMode | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === '2d' || v === '3d' ? v : null;
  } catch {
    return null;
  }
}

/** 지금 쓸 그래픽: 고른 적이 있으면 그것, 없으면 추천. 3D를 못 그리는 기기면 언제나 2D */
export function graphicsMode(): GraphicsMode {
  const v = stored() ?? recommendedMode();
  return v === '3d' && !canUse3D() ? '2d' : v;
}

export function setGraphicsMode(m: GraphicsMode): void {
  try {
    localStorage.setItem(KEY, m);
  } catch {
    /* 저장 불가 — 이번에만 */
  }
  for (const fn of listeners) fn();
}

export function useGraphicsMode(): GraphicsMode {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    graphicsMode,
    () => '2d',
  );
}

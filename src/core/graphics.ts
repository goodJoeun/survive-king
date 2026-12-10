/**
 * 배 탐색 화면의 그래픽: 2D(도트 단면, Phaser) / 3D 입체(방 안을 앞뒤좌우로 걷는 배, Three.js).
 * 규칙은 둘 다 같은 PrepSim 이라 어느 쪽으로 해도 판의 결과는 같다. 기기에 맞는 쪽을 추천하고, 고른 것은 기억한다.
 */
import { useSyncExternalStore } from 'react';
import { matches } from './touch';

/** '2d' 도트 · '3d' 3D 입체 */
export type GraphicsMode = '2d' | '3d';

const KEY = 'isl-graphics';

let webgl: { any: boolean; fast: boolean } | null = null;

/** 그래픽 카드 없이 CPU로 그리는 WebGL (SwiftShader·llvmpipe 등): 3D 배가 초당 10장도 안 나온다 */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i;

function probe(): { any: boolean; fast: boolean } {
  if (webgl) return webgl;
  webgl = { any: false, fast: false };
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return webgl;
    webgl.any = true;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    // 브라우저가 '성능이 크게 떨어지는' 컨텍스트라고 하면(소프트웨어 렌더링) 만들어 주지 않는다
    const hw = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    hw?.getExtension('WEBGL_lose_context')?.loseContext();
    webgl.fast = !!hw && !SOFTWARE.test(name);
  } catch {
    /* 못 그린다 */
  }
  return webgl;
}

/** 3D 화면을 그릴 수 있는가 (WebGL2) */
export function canUse3D(): boolean {
  return probe().any;
}

/** 3D를 그래픽 가속으로 그리는가. 아니면 그릴 수는 있어도 느려서 추천하지 않는다 */
export function fast3D(): boolean {
  return probe().fast;
}

/**
 * 마우스와 넓은 화면이면 3D, 손가락·좁은 화면이면 2D. 그래픽 가속이 없으면 언제나 2D.
 * 조건은 배 화면에 조이스틱이 나오는 조건(PrepScreen)과 같다: 조이스틱을 쓰는 기기는 2D가 더 잘 보인다.
 */
export function recommendedMode(): GraphicsMode {
  if (!fast3D()) return '2d';
  return matches('(hover: none), (pointer: coarse), (max-width: 760px)') ? '2d' : '3d';
}

const listeners = new Set<() => void>();

function stored(): GraphicsMode | null {
  try {
    const v = localStorage.getItem(KEY);
    // 'cut'(없앤 3D 단면)을 골라 두었던 사람은 3D 입체로
    return v === '2d' ? '2d' : v === '3d' || v === 'cut' ? '3d' : null;
  } catch {
    return null;
  }
}

/** 지금 쓸 그래픽: 고른 적이 있으면 그것, 없으면 추천. 3D를 못 그리는 기기면 언제나 2D */
export function graphicsMode(): GraphicsMode {
  const v = stored() ?? recommendedMode();
  return v !== '2d' && !canUse3D() ? '2d' : v;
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

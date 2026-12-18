import { afterEach, describe, expect, it, vi } from 'vitest';
import { animateVisible, feedback, setControls } from '../src/core/mobile';

afterEach(() => {
  setControls({ vibration: false, hand: 'both' });
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('모바일 조작과 렌더링', () => {
  it('진동은 선택한 경우에만 보내고 반복 경고·배경 진동을 막는다', () => {
    vi.useFakeTimers();
    const vibrate = vi.fn(() => true);
    const doc = { hidden: false };
    vi.stubGlobal('navigator', { vibrate });
    vi.stubGlobal('document', doc);
    feedback('board');
    expect(vibrate).not.toHaveBeenCalled();
    setControls({ vibration: true });
    feedback('warn');
    expect(vibrate).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(200);
    feedback('deck');
    feedback('flood');
    expect(vibrate).toHaveBeenCalledTimes(2);
    doc.hidden = true;
    vi.advanceTimersByTime(300);
    feedback('warn');
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it('진동 기능이 없거나 차단되어도 조작을 계속한다', () => {
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('document', { hidden: false });
    setControls({ vibration: true });
    vi.stubGlobal('navigator', { vibrate: () => { throw Error('blocked'); } });
    expect(() => feedback('pickup')).not.toThrow();
  });

  it('화면 밖·백그라운드·동작 줄이기에서는 그림 갱신을 멈추고 타이머를 정리한다', () => {
    vi.useFakeTimers();
    const doc = Object.assign(new EventTarget(), { hidden: false });
    const motion = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', { setInterval, clearInterval, matchMedia: () => motion });
    let visible: (v: boolean) => void;
    vi.stubGlobal('IntersectionObserver', class {
      constructor(fn: (entries: { isIntersecting: boolean }[]) => void) {
        visible = (isIntersecting) => fn([{ isIntersecting }]);
      }
      observe() {}
      disconnect() {}
    });
    const draw = vi.fn();
    const stop = animateVisible({} as Element, 10, draw);
    vi.advanceTimersByTime(200);
    expect(draw).not.toHaveBeenCalled();
    visible!(true);
    vi.advanceTimersByTime(200);
    expect(draw).toHaveBeenCalledTimes(2);
    visible!(false);
    vi.advanceTimersByTime(200);
    doc.hidden = true;
    visible!(true);
    vi.advanceTimersByTime(200);
    doc.hidden = false;
    motion.matches = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(200);
    expect(draw).toHaveBeenCalledTimes(2);
    motion.matches = false;
    motion.dispatchEvent(new Event('change'));
    vi.advanceTimersByTime(100);
    expect(draw).toHaveBeenCalledTimes(3);
    stop();
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(vi.getTimerCount()).toBe(0);
  });
});

import { type PointerEvent, useEffect, useRef, useState } from 'react';
import type { Dir } from './prepSim';
import { type StickDir, leash, sameStick, stickDir } from './stickDir';

const ARMS: Dir[] = ['up', 'left', 'right', 'down'];

/**
 * 십자 모양 조이스틱. 누른 채로 밀면 방향이 바뀌고, 패드 밖으로 나가도 떼기 전까지는 계속 따라간다.
 * 십자 바깥의 빈자리(zone)를 눌러도 먹는다.
 */
export default function Stick({ onDir }: { onDir: (d: StickDir | null) => void }) {
  const pad = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLSpanElement>(null);
  const grip = useRef<{ id: number; cx: number; cy: number; r: number } | null>(null);
  const cur = useRef<StickDir | null>(null);
  const [shown, setShown] = useState<StickDir | null>(null);
  const emit = useRef(onDir);
  emit.current = onDir;

  const set = (d: StickDir | null) => {
    if (sameStick(d, cur.current)) return;
    cur.current = d;
    setShown(d);
    emit.current(d);
  };
  const tilt = (dx: number, dy: number, r: number) => {
    const d = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, d / r) * r * 0.16;
    if (knob.current) knob.current.style.transform = `translate(${(dx / d) * k}px, ${(dy / d) * k}px)`;
  };
  const track = (x: number, y: number) => {
    const g = grip.current;
    if (!g) return;
    [g.cx, g.cy] = leash(g.cx, g.cy, x, y, g.r * 1.2);
    tilt(x - g.cx, y - g.cy, g.r);
    set(stickDir(x - g.cx, y - g.cy, g.r, cur.current));
  };
  const release = () => {
    if (!grip.current) return;
    grip.current = null;
    tilt(0, 0, 1);
    set(null);
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (grip.current || e.button > 0) return;
    e.preventDefault();
    const b = pad.current!.getBoundingClientRect();
    grip.current = { id: e.pointerId, cx: b.left + b.width / 2, cy: b.top + b.height / 2, r: b.width / 2 };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 이미 떨어진 손가락 */
    }
    track(e.clientX, e.clientY);
  };

  // 다른 앱으로 넘어가거나 화면이 꺼지면 손가락을 뗐다는 소식이 오지 않을 수 있다
  useEffect(() => {
    const off = () => release();
    window.addEventListener('blur', off);
    window.addEventListener('island-pause', off);
    window.addEventListener('pagehide', off);
    document.addEventListener('visibilitychange', off);
    return () => {
      window.removeEventListener('blur', off);
      window.removeEventListener('island-pause', off);
      window.removeEventListener('pagehide', off);
      document.removeEventListener('visibilitychange', off);
    };
  }, []);

  return (
    <div
      className="stick-zone"
      role="group"
      aria-label="방향 조이스틱. 누른 채로 밀면 방향이 바뀐다"
      onPointerDown={onDown}
      onPointerMove={(e) => grip.current?.id === e.pointerId && track(e.clientX, e.clientY)}
      onPointerUp={(e) => grip.current?.id === e.pointerId && release()}
      onPointerCancel={(e) => grip.current?.id === e.pointerId && release()}
      onLostPointerCapture={(e) => grip.current?.id === e.pointerId && release()}
    >
      <div className="dpad" ref={pad} aria-hidden>
        {ARMS.map((d) => (
          <span key={d} className={`dpad-btn ${d} ${shown?.dir === d || shown?.alt === d ? 'on' : ''}`} />
        ))}
        <span className="dpad-center">
          <span className="dpad-knob" ref={knob} />
        </span>
      </div>
    </div>
  );
}

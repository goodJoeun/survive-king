/** 아주 작은 WebAudio 효과음. 에셋 없이 오실레이터로만 만든다. */
let ctx: AudioContext | null = null;
let muted = readMuted();

function readMuted(): boolean {
  try {
    return localStorage.getItem('island-sfx-muted') === '1';
  } catch {
    return false;
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(v: boolean): void {
  muted = v;
  try {
    localStorage.setItem('island-sfx-muted', v ? '1' : '0');
  } catch {
    /* 저장 불가 환경 */
  }
}

function ac(): AudioContext | null {
  if (muted) return null;
  try {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.12, delay = 0, slideTo?: number) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + delay;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export type Sfx = 'pickup' | 'search' | 'flood' | 'warn' | 'board' | 'timeout' | 'denied' | 'drop' | 'step' | 'click' | 'good' | 'bad';

export function play(name: Sfx): void {
  switch (name) {
    case 'pickup':
      tone(660, 0.08, 'triangle');
      tone(990, 0.1, 'triangle', 0.1, 0.07);
      break;
    case 'search':
      tone(300, 0.05, 'square', 0.04);
      break;
    case 'flood':
      tone(180, 0.8, 'sawtooth', 0.08, 0, 60);
      break;
    case 'warn':
      tone(700, 0.25, 'square', 0.06);
      tone(520, 0.25, 'square', 0.06, 0.28);
      tone(700, 0.25, 'square', 0.06, 0.56);
      break;
    case 'board':
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.15, 'triangle', 0.1, i * 0.09));
      break;
    case 'timeout':
      [440, 349, 262, 196].forEach((f, i) => tone(f, 0.22, 'sawtooth', 0.07, i * 0.15));
      break;
    case 'denied':
      tone(150, 0.15, 'square', 0.07);
      break;
    case 'drop':
      tone(330, 0.08, 'triangle', 0.08, 0, 200);
      break;
    case 'click':
      tone(880, 0.03, 'square', 0.03);
      break;
    case 'good':
      tone(523, 0.1, 'triangle', 0.09);
      tone(784, 0.16, 'triangle', 0.09, 0.08);
      break;
    case 'bad':
      tone(220, 0.25, 'sawtooth', 0.06, 0, 140);
      break;
    case 'step':
      break;
  }
}

import { feedback } from './mobile';
import { startShipHeartbeat } from './shipHeartbeat';
import { startScore, type Theme } from './score';
import { createRoom, keys, resonance, texture } from './instruments';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let mix: GainNode | null = null;
let muted = false;
try { muted = localStorage.getItem('island-sfx-muted') === '1'; } catch { /* private storage */ }

let theme: Theme | null = null;
let shipClock: (() => number) | undefined;
let stopScore: (() => void) | null = null;
export const isMuted = () => muted;

function sync() {
  const audible = master && !muted && !document.hidden && ctx?.state === 'running';
  if (master) master.gain.value = audible ? 0.85 : 0;
  if ((!audible || !theme) && stopScore) {
    stopScore();
    stopScore = null;
  }
  if (audible && master && mix && theme && !stopScore) {
    const stopMusic = startScore(mix, theme);
    // Keep the heartbeat close and dry, ahead of the ship's room reverb.
    const stopHeartbeat = theme === 'alarm' && shipClock ? startShipHeartbeat(master, shipClock) : undefined;
    stopScore = () => {
      stopHeartbeat?.();
      stopMusic();
    };
  }
}

export function setTheme(next: Theme | null, readShipClock?: () => number) {
  if (next === theme) return;
  stopScore?.();
  stopScore = null;
  theme = next;
  shipClock = readShipClock;
  sync();
}

function unlock() {
  if (muted || document.hidden) return;
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.connect(ctx.destination);
      mix = createRoom(master);
      ctx.onstatechange = sync;
    }
    if (ctx.state !== 'running') void ctx.resume().then(sync).catch(() => {});
    else sync();
  } catch { /* Web Audio unavailable */ }
}

export function attachAudio() {
  const pause = () => { void ctx?.suspend().catch(() => {}); };
  const visibility = () => {
    sync();
    if (document.hidden) pause();
    else if (ctx) unlock();
  };
  window.addEventListener('click', unlock, true);
  window.addEventListener('keydown', unlock, true);
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('island-pause', pause);
  window.addEventListener('island-resume', visibility);
  return () => {
    window.removeEventListener('click', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('island-pause', pause);
    window.removeEventListener('island-resume', visibility);
    setTheme(null);
  };
}

export function setMuted(value: boolean) {
  muted = value;
  try { localStorage.setItem('island-sfx-muted', value ? '1' : '0'); } catch { /* private storage */ }
  if (value) sync();
  else unlock();
}

export type Sfx = 'pickup' | 'search' | 'warn' | 'board' | 'timeout' | 'denied' | 'drop' | 'step' | 'click'
  | 'good' | 'bad' | 'crit' | 'fumble' | 'build' | 'water' | 'signal' | 'weather' | 'page' | 'dawn' | 'gather' | 'rest' | 'embers' | 'deck' | 'rung';

export function play(name: Sfx, delay = 0) {
  feedback(name);
  if (!ctx || !mix || muted || document.hidden || ctx.state !== 'running') return;
  soundEffect(mix, name, ctx.currentTime + delay);
}

export function soundEffect(bus: GainNode, name: Sfx, at: number) {
  const grain = (offset: number, from: number, to: number, duration: number, level: number, pan = 0, swell = 0.08) =>
    texture(bus, at + offset, from, to, duration, level, pan, swell);
  const hit = (offset: number, pitch: number, decay: number, level: number, pan = 0, endHz = pitch) =>
    resonance(bus, at + offset, pitch, decay, level, pan, endHz);
  const voicing = (notes: number[], length: number, level: number) => {
    notes.forEach((midi, i) => keys(bus, at + i * 0.036, midi, length, level / (1 + i * 0.24), -0.18 + i * 0.14));
  };
  const knock = (offset: number, level: number, pan: number) => {
    hit(offset, 153, 0.13, level, pan, 99);
    hit(offset, 352, 0.055, level * 0.38, pan);
    grain(offset, 1600, 560, 0.075, level * 1.55, pan);
  };
  const horn = (offset: number, base: number, duration: number) => {
    for (const [ratio, gain] of [[1, 0.20], [2, 0.10], [3.01, 0.052]]) {
      resonance(bus, at + offset, base * ratio * 0.98, duration, gain, -0.12, base * ratio, 0.085);
    }
    grain(offset, 950, 500, duration, 0.18, 0.15, 0.23);
  };

  switch (name) {
    case 'pickup':
      grain(0, 1800, 720, 0.19, 0.38, -0.15);
      hit(0.085, 795, 0.17, 0.095, 0.16);
      hit(0.09, 1830, 0.08, 0.044, 0.16);
      break;
    case 'search':
      grain(0, 620, 1950, 0.29, 0.55, -0.24, 0.22);
      grain(0.18, 2100, 840, 0.19, 0.42, 0.18);
      knock(0.30, 0.065, 0.12);
      break;
    case 'gather':
      grain(0, 1700, 790, 0.31, 0.54, -0.23);
      grain(0.16, 2800, 1400, 0.25, 0.40, 0.22);
      break;
    case 'warn': horn(0, 233, 0.50); horn(0.54, 233, 0.42); break;
    case 'signal': horn(0, 311, 0.82); break;
    case 'board': knock(0, 0.17, -0.22); voicing([50, 57, 66, 69], 0.92, 0.13); break;
    case 'timeout': grain(0, 1400, 250, 1.05, 0.7, -0.25, 0.29); hit(0.08, 92, 0.91, 0.28, 0, 43); break;
    case 'denied': knock(0, 0.16, 0); knock(0.095, 0.085, 0); break;
    case 'drop': knock(0, 0.20, -0.17); grain(0.06, 1150, 390, 0.19, 0.35, 0.15); break;
    case 'deck': knock(0, 0.13, -0.06); break;
    case 'rung':
      hit(0, 318, 0.18, 0.14); hit(0.002, 811, 0.12, 0.065); hit(0.003, 1483, 0.08, 0.033);
      grain(0, 1600, 690, 0.059, 0.27);
      break;
    case 'step':
      for (const [offset, pan] of [[0, -0.25], [0.22, 0.22]]) {
        hit(offset, 99, 0.12, 0.15, pan, 51);
        grain(offset + 0.025, 1300, 490, 0.20, 0.50, pan, 0.17);
      }
      break;
    case 'click': grain(0, 2450, 1150, 0.044, 0.37); hit(0, 320, 0.046, 0.062); break;
    case 'good': voicing([57, 64, 71], 0.54, 0.145); break;
    case 'crit': voicing([50, 61, 66, 76], 0.89, 0.15); break;
    case 'bad': voicing([54, 55], 0.42, 0.13); break;
    case 'fumble': knock(0, 0.17, 0); voicing([42, 52, 55], 0.68, 0.14); break;
    case 'build': knock(0, 0.25, -0.15); knock(0.21, 0.16, 0.12); knock(0.43, 0.21, -0.08); break;
    case 'water':
      grain(0, 2900, 630, 0.44, 0.55, -0.18, 0.19);
      hit(0.14, 520, 0.075, 0.12, 0.22, 790); hit(0.27, 410, 0.09, 0.105, 0.10, 650);
      break;
    case 'weather': grain(0, 410, 1420, 0.94, 0.51, -0.35, 0.44); grain(0.24, 1250, 360, 1.05, 0.38, 0.42, 0.33); break;
    case 'rest': grain(0, 730, 350, 0.71, 0.26, 0.07, 0.24); break;
    case 'embers':
      grain(0, 1100, 470, 0.53, 0.36, -0.20);
      grain(0.13, 3100, 1500, 0.042, 0.42, 0.28); grain(0.32, 2500, 870, 0.071, 0.37, -0.14);
      break;
    case 'page': grain(0, 900, 3400, 0.13, 0.40, -0.31, 0.32); grain(0.077, 3100, 820, 0.21, 0.45, 0.26); break;
    case 'dawn': voicing([55, 62, 69, 71], 1.05, 0.13); break;
  }
}

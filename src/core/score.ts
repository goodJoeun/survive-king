import { shipBar, type ShipTheme } from './shipScore';
import { hz, keys, pad, resonance, texture } from './instruments';

// Inner voices are written separately from the bass so common tones can linger across a change.
const chords = {
  D:  [38, 57, 61, 66], G:  [31, 54, 59, 62], Bm: [35, 54, 57, 62],
  A:  [33, 55, 59, 64], Em: [40, 55, 59, 66], Fs: [30, 52, 57, 61],
  C:  [36, 55, 59, 62], Bb: [34, 53, 57, 62],
};
type Chord = keyof typeof chords;
type Arrangement = 'open' | 'rain' | 'intimate';
interface Score {
  bpm: number;
  chords: Chord[];
  // Two melodic voices per bar. A rest gives the chord and environmental sounds the foreground.
  melody: [number, number][];
  style: Arrangement;
}
const scores = {
  harbor:   { bpm: 82, chords: ['D', 'G', 'Bm', 'A'], melody: [[69, 73], [71, 0], [66, 69], [64, 0]], style: 'open' },
  shore:    { bpm: 76, chords: ['D', 'G', 'Em', 'A'], melody: [[66, 69], [71, 0], [67, 66], [64, 0]], style: 'open' },
  storm:    { bpm: 86, chords: ['Bm', 'Bb', 'G', 'Fs'], melody: [[62, 0], [65, 62], [59, 0], [61, 0]], style: 'rain' },
  fire:     { bpm: 63, chords: ['G', 'D', 'Em', 'A'], melody: [[67, 69], [66, 0], [64, 67], [64, 0]], style: 'intimate' },
  survived: { bpm: 86, chords: ['D', 'G', 'Bm', 'D'], melody: [[69, 74], [71, 78], [74, 76], [74, 0]], style: 'open' },
  maybe:    { bpm: 68, chords: ['Bm', 'D', 'C', 'A'], melody: [[66, 69], [74, 0], [67, 71], [64, 0]], style: 'intimate' },
  dead:     { bpm: 55, chords: ['Bm', 'G', 'Em', 'Bm'], melody: [[62, 0], [59, 0], [55, 54], [59, 0]], style: 'intimate' },
} satisfies Record<string, Score>;

export type Theme = keyof typeof scores | ShipTheme;

function bass(bus: GainNode, at: number, midi: number, duration: number, level: number) {
  const f = hz(midi);
  resonance(bus, at, f, duration, level, 0, f, 0.035);
  resonance(bus, at, f * 2, duration * 0.55, level * 0.32, 0, f * 2, 0.018);
}

function kick(bus: GainNode, at: number, level: number) {
  resonance(bus, at, 112, 0.38, level, 0, 46);
  texture(bus, at, 780, 220, 0.055, level * 0.42);
}

export function scoreBar(bus: GainNode, theme: Theme, bar: number, at: number) {
  if (theme === 'ship' || theme === 'shipRush' || theme === 'alarm') return shipBar(bus, theme, bar, at);
  const score = scores[theme];
  const i = bar % score.chords.length;
  const beat = 60 / score.bpm;
  const length = beat * 4;
  const [root, ...upper] = chords[score.chords[i]];
  const [lead, answer] = score.melody[i];
  const intimate = score.style === 'intimate';

  upper.forEach((midi, voice) => {
    const pan = [-0.56, 0.12, 0.59][voice];
    pad(bus, at + voice * 0.021, midi, length, intimate ? 0.028 : 0.041, pan);
    keys(bus, at + 0.04 + voice * 0.027, midi, beat * 1.4, 0.056 - voice * 0.006, pan);
  });
  bass(bus, at, root, beat * 3.7, 0.23);
  // Let the phrase enter behind the downbeat, then leave the end of alternate bars open.
  if (lead) keys(bus, at + beat * (i % 2 ? 0.78 : 0.52), lead, beat * 1.9, 0.13, -0.14);
  if (answer) keys(bus, at + beat * (bar % 8 >= 4 ? 3.24 : 2.72), answer, beat * 1.35, 0.10, 0.24);

  if (score.style === 'rain') {
    kick(bus, at, 0.25);
    bass(bus, at + beat * 2.52, root + 7, beat * 0.8, 0.14);
    // A brushed backbeat and off-centre shaker replace the high metronomic tick.
    texture(bus, at + beat * 2 + 0.016, 1700, 680, 0.21, 0.30, -0.19);
    for (const offbeat of [0.55, 1.54, 3.57]) {
      texture(bus, at + beat * offbeat, 5500, 2900, 0.12, offbeat < 1 ? 0.14 : 0.085, 0.39);
    }
  }
  if (theme === 'shore' || theme === 'harbor' || theme === 'storm') {
    const storm = theme === 'storm';
    texture(bus, at, storm ? 1250 : 850, 310, length, storm ? 0.34 : 0.16, i % 2 ? 0.35 : -0.38, 0.42);
  }
  if (theme === 'fire') {
    texture(bus, at + beat * 1.32, 2300, 1100, 0.065, 0.21, -0.48);
    texture(bus, at + beat * 3.68, 2900, 950, 0.088, 0.17, 0.32);
  }
  return length;
}

export function startScore(master: GainNode, theme: Theme) {
  const ac = master.context;
  const bus = ac.createGain();
  bus.connect(master);
  let next = ac.currentTime + 0.025;
  let bar = 0;
  bus.gain.setValueAtTime(0, ac.currentTime);
  const musicLevel = theme === 'alarm' ? 0.64 : 0.85; // About 2.5 dB of room for the heartbeat.
  bus.gain.linearRampToValueAtTime(musicLevel, next + (theme === 'ship' || theme === 'shipRush' || theme === 'alarm' ? 0.018 : 0.30));
  const schedule = () => {
    if (next > ac.currentTime + 0.22) return;
    next = Math.max(next, ac.currentTime);
    next += scoreBar(bus, theme, bar++, next);
  };
  schedule();
  const timer = window.setInterval(schedule, 95);
  return () => {
    window.clearInterval(timer);
    const level = bus.gain.value;
    bus.gain.cancelScheduledValues(ac.currentTime);
    bus.gain.setValueAtTime(level, ac.currentTime);
    bus.gain.linearRampToValueAtTime(0, ac.currentTime + 0.23);
    window.setTimeout(() => bus.disconnect(), 250);
  };
}

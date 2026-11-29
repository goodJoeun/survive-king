import { hz, resonance, texture } from './instruments';

const tempos = { ship: 144, shipRush: 156, alarm: 168 };
export type ShipTheme = keyof typeof tempos;

export function shipThemeFor(secondsLeft: number): ShipTheme {
  if (secondsLeft <= 10) return 'alarm';
  if (secondsLeft <= 30) return 'shipRush';
  return 'ship';
}

// Short bow strokes and muted brass share a resonant body. The opening and closing
// filter on each attack keeps the articulation audible even on small speakers.
function stroke(bus: GainNode, at: number, midi: number, length: number, level: number, pan: number, brass = false) {
  const ac = bus.context;
  const voice = ac.createOscillator();
  const partner = ac.createOscillator();
  const blend = ac.createGain();
  const filter = ac.createBiquadFilter();
  const gain = ac.createGain();
  const stereo = ac.createStereoPanner();
  const frequency = hz(midi);
  const end = at + length;
  const attack = brass ? 0.036 : 0.015;
  voice.type = 'sawtooth';
  voice.frequency.value = frequency;
  voice.detune.setValueAtTime(brass ? -17 : 8, at);
  voice.detune.linearRampToValueAtTime(0, at + attack); // bow settles onto the pitch
  partner.type = 'triangle';
  partner.frequency.value = frequency;
  partner.detune.value = -6;
  blend.gain.value = brass ? 0.30 : 0.38;
  partner.connect(blend).connect(filter);
  filter.type = 'lowpass';
  filter.Q.value = brass ? 1.1 : 0.65;
  const cutoff = brass ? 1900 : Math.min(2800, frequency * 9 + 420);
  filter.frequency.setValueAtTime(460, at);
  filter.frequency.exponentialRampToValueAtTime(cutoff, at + attack);
  filter.frequency.exponentialRampToValueAtTime(brass ? 680 : 390, end);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(level * 0.85, at + attack);
  gain.gain.exponentialRampToValueAtTime(level * 0.55, at + length * 0.58);
  gain.gain.exponentialRampToValueAtTime(0.00005, end);
  stereo.pan.value = pan;
  voice.connect(filter).connect(gain).connect(stereo).connect(bus);
  partner.onended = () => {
    voice.disconnect(); partner.disconnect(); blend.disconnect();
    filter.disconnect(); gain.disconnect(); stereo.disconnect();
  };
  voice.start(at);
  partner.start(at + 0.006);
  voice.stop(end);
  partner.stop(end);
}

// Re-accent a running D pedal in groups of 3+3+2. Each phrase has a different
// upper answer so the pulse persists while the player reads an item description.
const roots = [38, 38, 34, 37, 38, 41, 39, 33];
const ostinato = [0, 7, 12, 0, 7, 13, 12, 7];
const calls = [[69, 72], [70, 69], [65, 68], [68, 67], [69, 74], [72, 75], [70, 67], [64, 63]];

export function shipBar(bus: GainNode, theme: ShipTheme, bar: number, at: number) {
  const beat = 60 / tempos[theme];
  const phrase = bar % roots.length;
  const root = roots[phrase];
  const rush = theme !== 'ship';
  const final = theme === 'alarm';

  for (let eighth = 0; eighth < 8; eighth++) {
    const time = at + eighth * beat / 2;
    const accent = eighth === 0 || eighth === 3 || eighth === 6;
    const pitch = root + ostinato[eighth];
    stroke(bus, time, pitch, beat * (accent ? 0.48 : 0.33), accent ? 0.29 : 0.19, -0.24);
    if (accent) {
      resonance(bus, time, hz(root - 12), beat * 0.55, 0.15, 0);
      texture(bus, time + 0.005, 1850, 650, 0.048, 0.21, -0.23);
    }
    if (rush && eighth % 2 === 1) {
      stroke(bus, time + beat * 0.25, pitch + 12, beat * 0.23, final ? 0.18 : 0.13, 0.38);
    }
  }

  const downbeats = final ? [0, 1.5, 2, 3.5] : [0, 2, 3.5];
  for (const offset of downbeats) {
    const time = at + offset * beat;
    resonance(bus, time, 130, 0.23, offset === 0 ? 0.32 : 0.22, 0, 48);
    resonance(bus, time + 0.005, 177, 0.13, 0.085, 0.18, 99);
  }
  for (const offset of [1, 3]) {
    const time = at + offset * beat;
    texture(bus, time, 2750, 820, 0.13, 0.47, 0.18);
    resonance(bus, time, 198, 0.09, 0.13, 0.18, 140);
  }
  if (rush && (final || phrase % 2 === 1)) {
    for (const offset of [3.25, 3.50, 3.75]) {
      texture(bus, at + offset * beat, 2600, 1260, 0.068, (offset - 3) * 0.42, 0.25);
    }
  }

  const [call, answer] = calls[phrase];
  stroke(bus, at + beat * 0.75, call - 12, beat * 0.70, 0.19, 0.16, true);
  stroke(bus, at + beat * 2.5, answer - 12, beat * 0.64, 0.18, 0.27, true);
  if (final) {
    stroke(bus, at + beat * 2.5 + 0.013, answer, beat * 0.48, 0.11, -0.36, true);
  }
  return beat * 4;
}

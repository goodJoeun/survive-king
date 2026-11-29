/** A small stereo room, shared by the score and the foley. Keep its return upstream of mute. */
export function createRoom(output: GainNode) {
  const ac = output.context;
  const input = ac.createGain();
  input.connect(output);
  const reverb = ac.createConvolver();
  const impulse = ac.createBuffer(2, Math.ceil(ac.sampleRate * 1.45), ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let dark = 0;
    for (let i = Math.floor(ac.sampleRate * (0.018 + ch * 0.006)); i < data.length; i++) {
      const t = i / ac.sampleRate;
      dark += 0.19 * (Math.random() * 2 - 1 - dark);
      data[i] = dark * Math.exp(-4.6 * t) * Math.min(1, t * 22);
    }
  }
  reverb.buffer = impulse;
  const wet = ac.createGain();
  wet.gain.value = 0.24;
  input.connect(reverb).connect(wet).connect(output);
  return input;
}

export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function envelope(bus: GainNode, at: number, attack: number, hold: number, release: number, level: number, pan: number) {
  const ac = bus.context;
  const env = ac.createGain();
  const stereo = ac.createStereoPanner();
  stereo.pan.value = pan;
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(level, at + attack);
  env.gain.exponentialRampToValueAtTime(level * 0.65, at + attack + hold);
  env.gain.exponentialRampToValueAtTime(0.00005, at + attack + hold + release);
  env.connect(stereo).connect(bus);
  return { env, end: at + attack + hold + release, clear: () => { env.disconnect(); stereo.disconnect(); } };
}

/** Modal resonance for struck wood, metal, bass and drum skins. */
export function resonance(bus: GainNode, at: number, frequency: number, decay: number,
  level: number, pan = 0, endHz = frequency, attack = 0.006) {
  const voice = bus.context.createOscillator();
  const v = envelope(bus, at, attack, 0.018, decay, level, pan);
  voice.frequency.setValueAtTime(frequency, at);
  voice.frequency.exponentialRampToValueAtTime(endHz, at + Math.min(0.12, decay));
  voice.connect(v.env);
  voice.onended = () => { voice.disconnect(); v.clear(); };
  voice.start(at);
  voice.stop(v.end);
}

/** Electric piano. The tine transient loses its upper partials before the body decays. */
export function keys(bus: GainNode, at: number, midi: number, sustain: number, level: number, pan: number) {
  const ac = bus.context;
  const f = hz(midi);
  const tine = ac.createOscillator();
  const depth = ac.createGain();
  const body = ac.createOscillator();
  const v = envelope(bus, at, 0.015, sustain * 0.32, sustain * 0.68 + 0.48, level, pan);
  tine.frequency.value = f * 2.007;
  depth.gain.setValueAtTime(f * 0.94, at);
  depth.gain.exponentialRampToValueAtTime(f * 0.035, at + 0.31);
  tine.connect(depth).connect(body.frequency);
  body.frequency.value = f;
  body.connect(v.env);
  body.onended = () => { tine.disconnect(); depth.disconnect(); body.disconnect(); v.clear(); };
  tine.start(at); body.start(at);
  tine.stop(v.end); body.stop(v.end);
}

const strings = new WeakMap<BaseAudioContext, PeriodicWave>();

export function pad(bus: GainNode, at: number, midi: number, length: number, level: number, pan: number) {
  const ac = bus.context;
  let wave = strings.get(ac);
  if (!wave) {
    const partials = Float32Array.from([0, 1, 0.46, 0.27, 0.16, 0.12, 0.07, 0.05, 0.025]);
    wave = ac.createPeriodicWave(new Float32Array(partials.length), partials);
    strings.set(ac, wave);
  }
  const f = hz(midi);
  const tone = ac.createBiquadFilter();
  tone.type = 'lowpass';
  tone.Q.value = 0.45;
  tone.frequency.setValueAtTime(400, at);
  tone.frequency.exponentialRampToValueAtTime(1150, at + length * 0.46);
  tone.frequency.exponentialRampToValueAtTime(610, at + length);
  const v = envelope(bus, at, length * 0.23, length * 0.56, length * 0.21 + 0.35, level, pan);
  tone.connect(v.env);
  const pair = [-4, 4].map(cents => {
    const osc = ac.createOscillator();
    osc.setPeriodicWave(wave);
    osc.frequency.value = f;
    osc.detune.value = cents;
    osc.connect(tone);
    osc.start(at);
    osc.stop(v.end);
    return osc;
  });
  pair[1].onended = () => { pair.forEach(osc => osc.disconnect()); tone.disconnect(); v.clear(); };
}

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();

export function texture(bus: GainNode, at: number, center: number, endHz: number, duration: number,
  level: number, pan = 0, swell = 0.08) {
  const ac = bus.context;
  let buffer = noises.get(ac);
  if (!buffer) {
    buffer = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noises.set(ac, buffer);
  }
  const src = ac.createBufferSource();
  const filter = ac.createBiquadFilter();
  const v = envelope(bus, at, duration * swell, duration * 0.12, duration * (0.88 - swell), level, pan);
  src.buffer = buffer;
  src.loop = true;
  filter.type = 'bandpass';
  filter.Q.value = 0.75;
  filter.frequency.setValueAtTime(center, at);
  filter.frequency.exponentialRampToValueAtTime(endHz, v.end);
  src.connect(filter).connect(v.env);
  src.onended = () => { src.disconnect(); filter.disconnect(); v.clear(); };
  src.start(at, Math.random() * buffer.duration);
  src.stop(v.end);
}

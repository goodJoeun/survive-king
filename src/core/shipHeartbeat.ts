import { resonance, texture } from './instruments';

// Onsets in seconds remaining on the ship clock. Leave room for the last double hit to decay.
export const heartbeatCues = [
  10, 9.18, 8.40, 7.65, 6.93, 6.24, 5.58, 4.95, 4.35,
  3.78, 3.24, 2.73, 2.24, 1.77, 1.32, 0.89, 0.48,
] as const;

export function heartbeat(bus: GainNode, at: number, secondsLeft: number) {
  const urgency = 1 - secondsLeft / 10;
  const second = at + 0.175 - urgency * 0.04;
  // A deeper first thud and a shorter, higher answer. The upper resonances
  // carry the double hit on speakers that cannot reproduce the fundamental.
  resonance(bus, at, 97, 0.17, 0.44 + 0.045 * urgency, 0, 53, 0.015);
  resonance(bus, at + 0.004, 182, 0.10, 0.155, 0, 119, 0.010);
  texture(bus, at, 465, 170, 0.08, 0.23);
  resonance(bus, second, 116, 0.115, 0.31 + 0.035 * urgency, 0, 65, 0.011);
  resonance(bus, second + 0.003, 224, 0.075, 0.13, 0, 149, 0.008);
}

// Follow simulation time so opening an item menu, a slow frame, or resuming
// near zero never restarts a ten-second audio loop.
export function startShipHeartbeat(master: GainNode, readSecondsLeft: () => number) {
  const ac = master.context;
  const bus = ac.createGain();
  bus.connect(master);
  let index = 0;
  const schedule = () => {
    const left = readSecondsLeft();
    if (left <= 0 || left > 10) return;
    while (index < heartbeatCues.length && heartbeatCues[index] >= left - 0.075) {
      const cue = heartbeatCues[index++];
      // Skip elapsed beats when sound returns rather than playing them in a burst.
      if (cue - left <= 0.18 && left > 0.30) {
        heartbeat(bus, ac.currentTime + Math.max(0, left - cue), cue);
      }
    }
  };
  schedule();
  const timer = window.setInterval(schedule, 45);
  return () => {
    window.clearInterval(timer);
    bus.gain.setValueAtTime(1, ac.currentTime);
    bus.gain.linearRampToValueAtTime(0, ac.currentTime + 0.012);
    window.setTimeout(() => bus.disconnect(), 20);
  };
}

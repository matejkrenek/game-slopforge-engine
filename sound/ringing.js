// Ears that ring after loud sounds. Only numbers, without audio, played in sampler.js: ears().
// There is no fixed tone. A few voices wait, every loud sound feeds some of them by chance: a silent one starts at a new pitch, one that still rings goes on from where it is,
// is pushed a little up and sinks back as it fades. A single shot leaves one or two thin tones, a burst adds lower and higher ones that stay longer. They waver as they like, never in a rhythm.
// It should be noticed and not heard as a sound of its own: ears are the most sensitive around 4 kHz, so keep that part weak and short
//   const ringing = createRinging(); ringing.step(level, dt)   level = how much the ears suffer, 0 to 1. Every rise is a new loud sound. Returns the voices { gain, pitch in Hz, pan }
const { exp, max, min, sqrt } = Math;
// range of the pitch in Hz, loudness, seconds until it fades to a third, level from which it can be heard
const VOICES = [
  { from: 3000, to: 3900, vol: 0.7, stay: 0.8, need: 0 },
  { from: 4300, to: 5400, vol: 0.35, stay: 0.5, need: 0 },
  { from: 2000, to: 2700, vol: 0.8, stay: 1.1, need: 0.24 },
  { from: 5600, to: 6600, vol: 0.2, stay: 0.4, need: 0.2 },
  { from: 1050, to: 1500, vol: 0.7, stay: 0.9, need: 0.42 }
];

export function createRinging({ random = Math.random } = {}) {
  const chance = () => random() * 2 - 1, normal = () => (chance() + chance() + chance());   // about the normal distribution, width 1
  const voices = VOICES.map(() => ({ fed: 0, heard: 0, base: 0, push: 0, stay: 1, pan: 0, swell: 0, drift: 0, gain: 0, pitch: 4000 }));
  // A number that wanders around zero with width 1 and forgets where it was in `time` s
  const wander = (x, time, dt) => { const k = exp(-dt / time); return x * k + normal() * sqrt(1 - k * k); };
  let before = 0;
  return {
    voices,
    step(level, dt) {
      const rise = level - before;
      before = level;
      voices.forEach((v, i) => {
        const V = VOICES[i];
        if (rise > 0.004 && level >= V.need && random() < (i === 0 && v.fed < 0.05 ? 1 : 0.55)) {
          if (v.fed < 0.03) {
            // The heavier the sound, the lower it begins
            v.base = V.from + (V.to - V.from) * random() * (1 - 0.6 * min(1, rise * 2.5));
            v.pan = chance() * 0.75;
            v.stay = V.stay * (0.7 + 0.7 * random());
            v.push = v.drift = v.heard = 0;
          }
          v.fed = min(1, v.fed + rise * (1.2 + 1.3 * random()) * (1 - v.fed * 0.6));
          v.push = min(1, v.push + rise * (1 + random()));
        }
        // Tired ears ring longer. Once nothing hurts any more, it is over soon
        v.fed *= exp(-dt / (level ? v.stay * (0.6 + 1.5 * level) : 0.15));
        v.push *= exp(-dt / 0.9);
        v.heard += (v.fed - v.heard) * (1 - exp(-dt / (v.fed > v.heard ? 0.16 : 0.05)));   // it comes out of the echo of the shot, not at once
        v.swell = wander(v.swell, 0.45, dt);
        v.drift = wander(v.drift, 1.3, dt);
        v.gain = v.heard < 0.002 ? 0 : V.vol * v.heard * 10 ** (max(-2, min(2, v.swell)) * 3.5 / 20);
        v.pitch = v.base * (1 + 0.03 * v.push + 0.004 * v.drift - 0.035 * (1 - min(1, v.heard * 4)));
      });
      return voices;
    },
    get silent() { return voices.every(v => !v.gain); },
    reset() { before = 0; for (const v of voices) v.fed = v.heard = v.gain = v.push = 0; }
  };
}

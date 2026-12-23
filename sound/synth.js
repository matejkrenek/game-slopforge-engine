// Sound engine: computes a wave from a list of layers. No DOM and no Web Audio, it can run in Node or in a game.
export const RATE = 44100;
const TAU = Math.PI * 2;

export const WAVES = { sine: 'Sine', triangle: 'Triangle', saw: 'Saw', square: 'Square', noise: 'Noise', metal: 'Metal', voice: 'Voice', crackle: 'Crackle' };

// Default layer values, sound data only needs what differs
export const LAYER = {
  wave: 'sine', at: 0, len: 0.3, vol: 0.7, mute: false,
  from: 220, to: 220, speed: 1,             // pitch in Hz (for crackle the number of cracks per second), speed > 1 = the change happens right at the start
  vib: 0, vibRate: 6, rough: 0,             // vibrato in semitones, roughness
  mouth: 0.5, mouthTo: 0.5, size: 1,        // voice only: mouth opening at the start and end (u-o-a-e-i), size of the character
  attack: 0.003, fade: 3,                   // attack in s, steepness of the decay (0 = holds)
  lp: 18000, lpTo: 18000, res: 0, hp: 20, follow: false,   // filter; follow = lp applies at the loudest point, lpTo in silence
  drive: 0, times: 1, every: 0.1
};
export const MASTER = { vol: 0.9, pitch: 0, vary: 1, crush: 0.2, echo: 0, echoTime: 0.18, room: 0, roomSize: 0.4 };
export const layerOf = l => ({ ...LAYER, ...l });
export const masterOf = s => ({ ...MASTER, ...s.master });

function random(seed) {
  let a = seed >>> 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// Rounds the jumps of saw and square so they do not squeal
const blep = (p, d) => p < d ? (p /= d, p + p - p * p - 1) : p > 1 - d ? (p = (p - 1) / d, p * p + p + p + 1) : 0;
const PARTIALS = [[1, 1], [2.76, 0.7], [4.07, 0.35], [5.4, 0.5], [8.93, 0.3], [11.34, 0.2]];
const VOWELS = [[320, 800, 2250], [460, 860, 2600], [760, 1180, 2550], [540, 1800, 2520], [290, 2250, 3000]];
const formant = (m, i) => { const x = Math.min(3.999, Math.max(0, m * 4)), a = x | 0; return VOWELS[a][i] + (VOWELS[a + 1][i] - VOWELS[a][i]) * (x - a); };
const slide = (a, b, p) => a === b ? a : a * Math.pow(b / a, p);

// Filter (state variable). Returns [low, band, high pass]
function filter() {
  let a = 0, b = 0, last = -1, g = 0;
  const out = [0, 0, 0];
  return (x, hz, q) => {
    if (hz !== last) { last = hz; g = Math.tan(Math.PI * Math.min(hz, RATE * 0.45) / RATE); }
    const k = 1 / q;
    const v1 = (a + g * (x - b)) / (1 + g * (g + k)), v2 = b + g * v1;
    a = 2 * v1 - a;
    b = 2 * v2 - b;
    out[0] = v2; out[1] = v1 * k; out[2] = x - k * v1 - v2;
    return out;
  };
}

export function renderLayer(layer, seed = 1) {
  const l = layerOf(layer), n = Math.max(1, Math.round(l.len * RATE)), one = new Float32Array(n), rnd = random(seed);
  const { wave } = l, low = filter(), high = filter(), mouths = [filter(), filter(), filter()], q = 0.7 + l.res * l.res * 14;
  const wide = l.lp < 17500 || l.lpTo < 17500, phases = PARTIALS.map(() => 0), gain = 1 + l.drive * l.drive * 24;
  const attack = Math.min(l.attack, l.len * 0.95), tail = Math.min(0.006, l.len / 4);
  let ph = rnd() * (wave === 'voice' ? 0 : 1) * (wave === 'noise' ? 1 : 0), wob = 0, wobTo = 0, crack = 0, cut = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, u = i / n, p = l.speed === 1 ? u : 1 - Math.pow(1 - u, l.speed);
    const env = (t < attack ? t / attack : l.fade ? Math.pow(1 - (t - attack) / (l.len - attack), l.fade) : 1) * Math.min(1, (l.len - t) / tail);
    if (i % 128 === 0) wobTo = rnd() * 2 - 1;
    wob += (wobTo - wob) * 0.01;
    let hz = slide(l.from, l.to, p);
    if (l.vib) hz *= Math.pow(2, l.vib * Math.sin(TAU * l.vibRate * t) / 12);
    if (l.rough) hz *= 1 + wob * l.rough * 0.35;
    const d = Math.min(0.5, hz / RATE), whole = ph + d;
    let x = 0;
    ph = whole % 1;
    if (wave === 'sine') x = Math.sin(TAU * ph);
    else if (wave === 'triangle') x = 1 - 4 * Math.abs(ph - 0.5);
    else if (wave === 'saw') x = 2 * ph - 1 - blep(ph, d);
    else if (wave === 'square') x = (ph < 0.5 ? 1 : -1) + blep(ph, d) - blep((ph + 0.5) % 1, d);
    else if (wave === 'noise') x = rnd() * 2 - 1;
    else if (wave === 'metal') {
      for (let j = 0; j < PARTIALS.length; j++) {
        const f = hz * PARTIALS[j][0];
        if (f > RATE * 0.45) break;
        phases[j] = (phases[j] + f / RATE) % 1;
        x += Math.sin(TAU * phases[j]) * PARTIALS[j][1] * Math.pow(1 - u, j * 1.5);
      }
      x *= 0.5;
    } else if (wave === 'crackle') {
      if (rnd() < hz / RATE) crack = 0.3 + rnd() * 0.7;
      x = crack * (rnd() * 2 - 1) * 1.6;
      crack *= 0.985;
    } else {
      const m = l.mouth + (l.mouthTo - l.mouth) * u, src = 2 * ph - 1 - blep(ph, d) + (rnd() * 2 - 1) * (0.12 + l.rough * 0.5);
      for (let j = 0; j < 3; j++) x += mouths[j](src, formant(m, j) / l.size, 7)[1] * [1.6, 1.2, 0.7][j];
      x = x * 1.5 + src * 0.05;
    }
    if (l.rough && wave !== 'noise' && wave !== 'crackle') x *= 1 - l.rough * 0.55 * (1 + Math.sin(TAU * t * Math.min(70, hz * 0.5) + wob * 4));
    if (wide) { if (l.follow || i % 16 === 0) cut = l.follow ? slide(l.lpTo, l.lp, Math.min(1, env)) : slide(l.lp, l.lpTo, p); x = low(x, cut, q)[0]; }   // 16 samples are too short to hear
    if (l.hp > 25) x = high(x, l.hp, 0.7)[2];
    if (l.drive) x = Math.tanh(x * gain) / Math.tanh(Math.sqrt(gain));
    one[i] = x * env * l.vol;
  }
  if (l.times <= 1) return one;
  // Repeats, each a touch different in loudness
  const step = Math.round(l.every * RATE), out = new Float32Array(n + step * (l.times - 1));
  for (let k = 0; k < l.times; k++) { const v = k ? 0.8 + rnd() * 0.2 : 1; for (let i = 0; i < n; i++) out[k * step + i] += one[i] * v; }
  return out;
}

export const layerEnd = layer => { const l = layerOf(layer); return l.at + l.len + (l.times - 1) * l.every; };
export const dryLength = s => Math.max(0.05, ...s.layers.map(layerEnd));

function room(x, { room: wet, roomSize }) {
  const back = 0.72 + roomSize * 0.2, y = new Float32Array(x.length);
  for (const ms of [29.7, 37.1, 41.1, 43.7]) {
    const n = Math.round(ms * (0.5 + roomSize) / 1000 * RATE), buf = new Float32Array(n);
    let i = 0, soft = 0;
    for (let j = 0; j < x.length; j++) { const o = buf[i]; soft += (o - soft) * 0.45; buf[i] = x[j] + soft * back; y[j] += o * 0.3; if (++i === n) i = 0; }
  }
  for (const ms of [5, 1.7]) {
    const n = Math.round(ms / 1000 * RATE), buf = new Float32Array(n);
    let i = 0;
    for (let j = 0; j < y.length; j++) { const o = buf[i], v = y[j] + o * 0.6; buf[i] = v; y[j] = o - v * 0.6; if (++i === n) i = 0; }
  }
  for (let j = 0; j < x.length; j++) x[j] += y[j] * wet;
}

const shift = (l, k) => { const d = layerOf(l); return { ...d, from: d.from * k, to: d.to * k, lp: Math.min(18000, d.lp * k), lpTo: Math.min(18000, d.lpTo * k) }; };
// A whole sound. layerWave can be replaced by a caching version (the editor recomputes only the changed layer).
export function render(sound, { seed = 1, layerWave = renderLayer } = {}) {
  const m = masterOf(sound), ring = Math.max(m.echo ? m.echoTime * (2 + m.echo * 6) : 0, m.room ? 0.3 + m.roomSize * 1.6 : 0);
  let out = new Float32Array(Math.ceil((dryLength(sound) + ring + 0.01) * RATE));
  sound.layers.forEach((l, i) => {
    if (l.mute) return;
    const w = layerWave(m.pitch ? shift(l, Math.pow(2, m.pitch / 12)) : l, seed + i * 977), at = Math.round((l.at ?? 0) * RATE);
    for (let j = 0; j < w.length && at + j < out.length; j++) out[at + j] += w[j];
  });
  if (m.crush) {
    const hold = 1 + m.crush * m.crush * 22, steps = Math.pow(2, 14 - m.crush * 10.5);
    let v = 0, next = 0;
    for (let i = 0; i < out.length; i++) { if (i >= next) { v = Math.round(out[i] * steps) / steps; next += hold; } out[i] = v; }
  }
  if (m.echo) { const d = Math.max(1, Math.round(m.echoTime * RATE)); for (let i = d; i < out.length; i++) out[i] += out[i - d] * m.echo * 0.8; }
  if (m.room) room(out, m);
  let peak = 0, end = 0;
  for (let i = 0; i < out.length; i++) { const a = Math.abs(out[i]); if (a > peak) peak = a; if (a > 0.0015) end = i; }
  const k = m.vol / Math.max(1, peak);
  out = out.slice(0, Math.max(end + 200, 400));
  for (let i = 0; i < out.length; i++) out[i] *= k * Math.min(1, (out.length - i) / 200);
  return out;
}

// WAV, 16 bit, mono
export function toWav(data) {
  const v = new DataView(new ArrayBuffer(44 + data.length * 2)), text = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + data.length * 2, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, data.length * 2, true);
  data.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
  return new Blob([v], { type: 'audio/wav' });
}

// The end of a wave melts into its beginning, so that a loop has no gap
export function seamless(data) {
  let end = data.length, peak = 0;
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  while (end > 2000 && Math.abs(data[end - 1]) < peak * 0.05) end--;
  const mix = Math.floor(end * 0.25), from = Math.floor(end * 0.05), n = end - from - mix, to = new Float32Array(n);
  for (let i = 0; i < n; i++) { const k = Math.min(1, i / mix); to[i] = data[from + i] * Math.sqrt(k) + (i < mix ? data[from + n + i] * Math.sqrt(1 - k) : 0); }
  return to;
}

// The same file is a worker too (workshop.js): it gets { sound } or { melt: a wave for seamless() } and sends a wave back, null = it cannot be computed
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) onmessage = e => {
  let data = null;
  try { data = e.data.melt ? seamless(e.data.melt) : render(e.data.sound); } catch (x) { console.error(x); }
  postMessage(data, data ? [data.buffer] : []);
};

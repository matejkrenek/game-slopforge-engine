// Wave, spectrum and layer tracks on a shared timeline
import { RATE, layerOf } from './synth.js';

export const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const BINS = 512;
const cosines = Float32Array.from({ length: BINS / 2 }, (_, i) => Math.cos(2 * Math.PI * i / BINS)), sines = Float32Array.from({ length: BINS / 2 }, (_, i) => Math.sin(2 * Math.PI * i / BINS));
const hann = Float32Array.from({ length: BINS }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / BINS));
function fft(re, im) {
  for (let i = 1, j = 0; i < BINS; i++) { let b = BINS >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const a = re[i]; re[i] = re[j]; re[j] = a; } }
  for (let len = 2; len <= BINS; len <<= 1) for (let i = 0, h = len / 2, s = BINS / len; i < BINS; i += len) for (let k = 0; k < h; k++) {
    const c = cosines[k * s], d = -sines[k * s], a = i + k, b = a + h, x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c;
    re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
  }
}
function context(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio, 2), g = canvas.getContext('2d');
  if (!w || !h) return {};
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, w, h };
}
export function drawWave(canvas, data, span, color, axis) {
  const { g, w, h } = context(canvas);
  if (!g) return;
  const px = 2, mid = h / 2, per = span * RATE / w;
  if (axis) { g.fillStyle = '#333'; for (const v of [0.25, 0.5, 0.75]) g.fillRect(0, Math.round(h * v), w, 1); }
  g.fillStyle = color;
  for (let x = 0; x < w; x += px) {
    const a = Math.floor(x * per), b = Math.min(data.length, Math.ceil((x + px) * per));
    if (a >= data.length) break;
    let lo = 0, hi = 0;
    for (let i = a; i < b; i++) { if (data[i] < lo) lo = data[i]; if (data[i] > hi) hi = data[i]; }
    g.fillRect(x, mid - hi * (mid - 3), px - 0.5, Math.max(1, (hi - lo) * (mid - 3)));
  }
}
export function drawSpectrum(canvas, data, span) {
  const cols = Math.max(1, canvas.clientWidth >> 1), rows = 96, img = new ImageData(cols, rows), re = new Float32Array(BINS), im = new Float32Array(BINS);
  for (let x = 0; x < cols; x++) {
    const at = Math.round((x + 0.5) / cols * span * RATE) - BINS / 2;
    let v = null;
    if (at < data.length) { for (let i = 0; i < BINS; i++) { re[i] = (data[at + i] ?? 0) * hann[i]; im[i] = 0; } fft(re, im); v = 1; }
    for (let y = 0; y < rows; y++) {
      const hz = 60 * Math.pow(16000 / 60, 1 - y / (rows - 1)), bin = hz / RATE * BINS, a = bin | 0, f = bin - a;
      const m = v ? Math.hypot(re[a], im[a]) * (1 - f) + Math.hypot(re[a + 1], im[a + 1]) * f : 0, o = (y * cols + x) * 4;
      const p = Math.min(1, Math.max(0, (20 * Math.log10(m + 1e-6) + 32) / 62));
      img.data[o] = 24 + 220 * p * p * p; img.data[o + 1] = 24 + 210 * p * p; img.data[o + 2] = 24 + 231 * Math.sqrt(p) * Math.min(1, p * 3); img.data[o + 3] = 255;
    }
  }
  canvas.width = cols;
  canvas.height = rows;
  canvas.getContext('2d').putImageData(img, 0, 0);
}
export function drawRuler(canvas, span) {
  const { g, w, h } = context(canvas);
  if (!g) return;
  const step = [0.05, 0.1, 0.25, 0.5, 1, 2, 5].find(s => s / span * w >= 60) ?? 10;
  g.font = '12px Inter, system-ui, sans-serif';
  for (let i = 0; i * step / 5 <= span; i++) {
    const x = Math.round(i * step / 5 / span * w) + 0.5, big = i % 5 === 0;
    g.fillStyle = big ? '#6a6a6a' : '#444';
    g.fillRect(x, big ? h - 8 : h - 4, 1, 8);
    g.fillStyle = '#a3a3a3';
    if (big && x < w - 34) g.fillText(+(i * step / 5).toFixed(2) + ' s', x + 4, h - 9);
  }
}

// One track. The block can be dragged (start) and stretched by its right edge (length).
export function track(layer, { span, wave, on, pick, mute, change, done }) {
  const l = layerOf(layer), name = el('button', { type: 'button', className: 'name', title: l.name }, el('span', { textContent: l.name }));
  const quiet = el('button', { type: 'button', className: 'mute', textContent: 'M', title: l.mute ? 'Turn the layer on' : 'Mute the layer' });
  quiet.setAttribute('aria-pressed', !!l.mute);
  quiet.setAttribute('aria-label', quiet.title + ' ' + l.name);
  name.setAttribute('aria-pressed', on);
  name.addEventListener('click', pick);
  quiet.addEventListener('click', mute);
  const canvas = el('canvas'), edge = el('i', { title: 'Length' }), block = el('div', { className: 'block' }, canvas, edge), lane = el('div', { className: 'lane' }, block);
  const row = el('div', { className: 'track' + (on ? ' on' : '') + (l.mute ? ' off' : '') }, el('div', { className: 'gutter' }, name, quiet), lane);
  const length = wave.length / RATE;
  block.style.left = l.at / span * 100 + '%';
  block.style.width = length / span * 100 + '%';
  block.addEventListener('pointerdown', e => {
    if (e.button) return;
    e.preventDefault();
    const x0 = e.clientX, k = span / lane.clientWidth, sizing = e.target === edge, round = v => Math.round(v * 100) / 100;
    let moved = false;
    const move = m => {
      const d = (m.clientX - x0) * k;
      if (!moved && Math.abs(m.clientX - x0) < 3) return;
      const first = !moved;
      moved = true;
      if (sizing) { const len = Math.min(4, Math.max(0.02, round(l.len + d / l.times))); change({ len }, first); block.style.width = (length + (len - l.len)) / span * 100 + '%'; }
      else { const at = Math.min(8, Math.max(0, round(l.at + d))); change({ at }, first); block.style.left = at / span * 100 + '%'; }
    };
    const end = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); if (moved) done(); else pick(); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  });
  return { row, paint: () => drawWave(canvas, wave, length, on ? '#fff' : '#b9c9dc') };
}

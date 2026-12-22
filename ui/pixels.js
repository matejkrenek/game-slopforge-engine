// Drawing the game UI in true pixel art: fonts, frames, dithering, icons. Measures are in game pixels (the screen is 270 high)
// (projects with the smooth look draw at full resolution instead, see `ui` in project.js)
// The whole UI is drawn in one 1:1 grid (see runtime.js) and enlarged only when finished. So nothing here is smoothed, rotated or scaled
import { PROJECT } from '../project.js';
export const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, w), height: Math.max(1, h) });
const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const shade = (c, k) => c.map(v => Math.max(0, Math.min(255, v * k)));
export const tint = (c, k) => '#' + shade(rgb(c), k).map(v => Math.round(v).toString(16).padStart(2, '0')).join('') + c.slice(7);
export const mix = (a, b, k) => { const p = rgb(a), q = rgb(b); return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
export const INK = '#120b10';   // outline of everything
// Recently used pictures in memory, so nothing is drawn twice
const kept = new Map();
export function keep(key, make) {
  let c = kept.get(key);
  if (c) kept.delete(key); else c = make();
  kept.set(key, c);
  if (kept.size > 900) kept.delete(kept.keys().next().value);
  return c;
}
// Draws anything and drops the smoothing: a pixel is either there or not. pad = room around
export function raster(w, h, draw) {
  const c = canvasOf(w, h), g = c.getContext('2d', { willReadFrequently: true });
  draw(g);
  const d = g.getImageData(0, 0, c.width, c.height);
  for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 118 ? 255 : 0;
  g.putImageData(d, 0, 0);
  return c;
}
// A picture pixel by pixel: at(x, y) returns a colour '#rrggbb' / '#rrggbbaa', or nothing
export function plot(w, h, at) {
  const c = canvasOf(w, h), g = c.getContext('2d'), d = g.createImageData(c.width, c.height), known = {};
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const v = at(x, y);
    if (v) d.data.set(known[v] ??= [...rgb(v), v.length > 7 ? parseInt(v.slice(7), 16) : 255], (y * c.width + x) * 4);
  }
  g.putImageData(d, 0, 0);
  return c;
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
// Dithered gradient: strength 0 to 1 -> level 0 to n, a checkerboard between levels
export const step = (v, x, y, n) => Math.min(n, Math.floor(v * n + (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16));
// An ellipse made of whole rows
export function disc(g, cx, cy, rx, ry, color) {
  g.fillStyle = color;
  for (let y = Math.ceil(-ry); y <= ry; y++) { const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y / ry) ** 2))); if (w) g.fillRect(Math.round(cx) - w, Math.round(cy) + y, w * 2, 1); }
}

// --- Fonts. size = the size at which one square of the font falls exactly on one pixel; do not change. cap = height of capitals ---
// Headings use our own carved font (RUNES), it can be drawn at any height.
// A project replaces fonts with extend({ fonts: { text: { name, family, weight, size, cap, line, spacing } } }), spacing = extra px between letters. The page has to load the family
export const FONTS = {
  small: { name: 'Label', family: 'Jersey 10', size: 56 / 3, cap: 10, line: 14 },
  text: { name: 'Normal', family: 'Jersey 10', size: 56 / 3, cap: 10, line: 14 },
  big: { name: 'Large', family: 'Jersey 15', size: 27, cap: 15, line: 19 },
  title: { name: 'Heading', cap: 19, line: 28 },
  huge: { name: 'Huge', cap: 40, line: 56 },
  digits: { name: 'Digits', family: 'Jersey 10', size: 56 / 3, cap: 10, line: 13 },
  num: { name: 'Large digits', family: 'Jersey 15', size: 27, cap: 15, line: 19 }
};
// Letter = width and strokes on a 4 x 6 grid (pairs of digits x y)
const RUNES = {
  A: [4, '0620', '2046', '1434'], B: [4, '003041423303', '3344453606', '0006'], C: [4, '4130100105163645'], D: [4, '002041452606', '0006'], E: [3, '30000636', '0323'], F: [3, '300006', '0323'],
  G: [4, '40100105163645433 3'], H: [4, '0006', '4046', '0343'], I: [0, '0006'], J: [3, '3035261605'], K: [4, '0006', '4003', '0346'], L: [3, '000636'], M: [5, '0600235056'], N: [4, '06004640'],
  O: [4, '103041453616050110'], P: [4, '060030414233 03'], Q: [4, '103041453616050110', '2446'], R: [4, '06003041423303', '2346'], S: [4, '413010010213334445361605'], T: [4, '0040', '2026'], U: [4, '000516364540'],
  V: [4, '002640'], W: [6, '0016325660'], X: [4, '0046', '4006'], Y: [4, '002340', '2326'], Z: [4, '00400646'],
  0: [4, '103041453616050110'], 1: [1, '011016'], 2: [4, '01103041420646'], 3: [4, '0040233344453616 05'], 4: [4, '36300444'], 5: [4, '40000232434536 06'], 6: [4, '3010010516364544330 3'], 7: [4, '004016'], 8: [4, '103041423313020110', '334445361605 0413'], 9: [4, '4313020110304145 3616'],
  '!': [0, '0004', '06'], '?': [4, '01103041422324', '26'], '.': [0, '06'], ',': [1, '1507'], ':': [0, '02', '05'], '-': [2, '0323'], '–': [3, '0333'], '+': [4, '2125', '0343'], '/': [3, '3006'], '%': [4, '4006', '01', '45'], "'": [0, '0001']
};
const MARKS = { '\u030c': [[-1.1, -2.5, 0, -1.5, 1.1, -2.5]], '\u0301': [[-0.5, -1.5, 0.8, -2.6]], '\u030a': [[0, -2]], '\u0308': [[-1, -2], [1, -2]] };
const runeOf = ch => { const [base, ...marks] = ch.normalize('NFD'); return { shape: RUNES[base], marks: marks.flatMap(m => MARKS[m] ?? []) }; };
const upper = t => String(t).toLocaleUpperCase('en');
// thick = stroke thickness, unit = grid step
const runeSize = cap => { const thick = Math.max(2, Math.round(cap * 0.2)); return { thick, unit: (cap - thick) / 6, gap: Math.max(2, Math.round(cap * 0.1)) }; };
const runeWide = (ch, s) => ch === ' ' ? s.unit * 2.6 : ch.trim() ? Math.round((runeOf(ch).shape ?? RUNES['?'])[0] * s.unit * 0.92 + s.thick) : 0;
const runesWide = (text, cap) => { const s = runeSize(cap); return [...upper(text)].reduce((sum, ch) => sum + runeWide(ch, s) + s.gap, 0) - s.gap; };
// Mask of a text. Stroke ends widen and are cut at an angle as if by an axe
function runeMask(text, cap) {
  const s = runeSize(cap), up = Math.ceil(cap * 0.5), pad = 3, { thick, unit } = s, wild = cap > 26 ? cap * 0.05 : 0;
  return raster(Math.ceil(runesWide(text, cap)) + pad * 2, cap + up + pad * 2, g => {
    let x0 = pad;
    g.lineWidth = thick; g.lineJoin = 'miter'; g.miterLimit = 3;
    [...upper(text)].forEach((ch, n) => {
      const wide = runeWide(ch, s), r = runeOf(ch), y0 = pad + up + thick / 2 + (wild ? Math.round((hash(n, 7) - 0.5) * wild * 2) : 0);
      if (ch !== ' ') {
        const line = (pts, w = thick) => {
          if (pts.length === 1) { g.fillRect(Math.round(pts[0][0] - w * 0.55), Math.round(pts[0][1] - w * 0.55), Math.round(w * 1.1), Math.round(w * 1.1)); return; }
          g.lineWidth = w; g.beginPath(); pts.forEach(p => g.lineTo(...p)); g.stroke();
          const closed = pts[0].join() === pts.at(-1).join();
          if (closed) { g.beginPath(); g.moveTo(...pts.at(-2)); g.lineTo(...pts[0]); g.lineTo(...pts[1]); g.stroke(); return; }
          for (const [[x, y], [u, v]] of [[pts[0], pts[1]], [pts.at(-1), pts.at(-2)]]) {
            const l = Math.hypot(x - u, y - v), dx = (x - u) / l, dy = (y - v) / l, h = w / 2;
            g.beginPath(); g.moveTo(x - dx * h * 1.6 - dy * h, y - dy * h * 1.6 + dx * h); g.lineTo(x + dx * h * 1.25 - dy * h * 1.35, y + dy * h * 1.25 + dx * h * 1.35); g.lineTo(x + dx * h * 0.7 + dy * h * 1.35, y + dy * h * 0.7 - dx * h * 1.35); g.lineTo(x - dx * h * 1.6 + dy * h, y - dy * h * 1.6 - dx * h); g.closePath(); g.fill();
          }
        };
        const at = (x, y) => [x0 + thick / 2 + x * unit * 0.92, y0 + y * unit];
        for (const path of (r.shape ?? RUNES['?']).slice(1)) line([...path.replace(/ /g, '').matchAll(/(\d)(\d)/g)].map(([, x, y]) => at(+x, +y)));
        for (const m of r.marks) { const pts = []; for (let i = 0; i < m.length; i += 2) pts.push([x0 + wide / 2 + m[i] * unit, y0 + m[i + 1] * unit]); line(pts, thick * 0.8); }
      }
      x0 += wide + s.gap;
    });
  });
}
const maskOf = (text, font, cap) => {
  const f = FONTS[font];
  if (!f.family) return runeMask(text, cap);
  const w = Math.ceil(measure(text, font));
  return raster(w + 6, f.cap + 14, g => { g.font = fontOf(font); g.textBaseline = 'alphabetic'; g.fillText(String(text), 3, f.cap + 8); });
};
const bitsOf = c => { const { data } = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height); return (x, y) => x >= 0 && y >= 0 && x < c.width && y < c.height && data[(y * c.width + x) * 4 + 3] > 0; };
// Coloured text. Headings have a bright top edge, darker bottom, thickness and outline; others only a shadow or an outline
function inked(text, font, color, edge, cap) {
  const m = maskOf(text, font, cap), on = bitsOf(m), low = m.height - 3;
  if (FONTS[font].family) {
    const near = edge === 'outline' ? (x, y) => { for (let j = -1; j <= 2; j++) for (let i = -1; i <= 1; i++) if (on(x + i, y - j)) return true; } : edge === 'shadow' ? (x, y) => on(x, y - 1) || on(x - 1, y - 1) : () => false;
    return plot(m.width, m.height, (x, y) => on(x, y) ? color : near(x, y) ? INK : '');
  }
  const deep = Math.max(2, Math.round(cap * 0.1)), light = mix(color, '#fff8dc', 0.6), dark = mix(color, '#7a2f22', 0.36), side = mix(color, '#1c0c1c', 0.74), body = (x, y) => on(x, y) || Array.from({ length: deep }, (_, d) => on(x, y - d - 1)).some(Boolean);
  if (edge === 'none') return plot(m.width, m.height, (x, y) => on(x, y) ? color : '');
  return plot(m.width + 2, m.height + deep + 2, (x, y) => {
    if (on(x, y)) {
      const v = (y - (low - cap)) / cap;
      if (!on(x, y - 1) || cap > 26 && !on(x, y - 2)) return light;
      return step(Math.max(0, Math.min(1, (v - 0.42) * 3)), x, y, 1) ? dark : hash(x, y + 90) < 0.03 ? dark : color;
    }
    if (body(x, y)) return side;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (body(x + i, y + j)) return INK;
  });
}
const fontOf = k => `${FONTS[k].weight ?? 400} ${FONTS[k].size}px "${FONTS[k].family}", monospace`;
const known = k => FONTS[k] ? k : 'text';
const widths = new Map();
export const loadFonts = () => Promise.all(Object.keys(FONTS).filter(k => FONTS[k].family).map(k => document.fonts.load(fontOf(k), 'a\u011b\u0161\u017d1'))).catch(e => console.error(e)).then(() => { widths.clear(); kept.clear(); });
const ruler = canvasOf(1, 1).getContext('2d');
export function measure(text, font) {
  font = known(font);
  if (!FONTS[font].family) return runesWide(text, FONTS[font].cap);
  const key = font + text;
  if (!widths.has(key)) { if (widths.size > 2000) widths.clear(); ruler.font = fontOf(font); widths.set(key, ruler.measureText(String(text)).width + (FONTS[font].spacing ?? 0) * String(text).length); }
  return widths.get(key);
}
export function wrap(text, font, width) {
  const lines = [];
  for (const part of String(text).split('\n')) {
    let line = '';
    for (const word of part.split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (line && measure(next, font) > width) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}
// align and valign: 0 start, 0.5 middle, 1 end. edge: 'shadow' a shadow one pixel away, 'outline' an outline, 'none'
export function drawText(g, text, x, y, w, h, { font = 'text', color = '#ffffff', align = 0, valign = 0.5, edge = 'shadow' } = {}) {
  font = known(font);
  const f = FONTS[font], lines = wrap(text, font, w);
  let top = y + (h - lines.length * f.line) * valign;
  for (const line of lines) {
    if (line.trim()) {
      const wide = measure(line, font), tx = x + (w - wide) * align, base = top + (f.line + f.cap) / 2;
      if (f.family && PROJECT.ui === 'smooth') {
        // Straight from the font at the resolution of the screen
        g.font = fontOf(font); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        const put = (dx, dy, how = 'fillText') => { if (!f.spacing) return g[how](line, tx + dx, base + dy); let at = tx + dx; for (const ch of line) { g[how](ch, at, base + dy); at += measure(ch, font); } };
        if (edge === 'outline') { g.strokeStyle = INK; g.lineWidth = 3; g.lineJoin = 'round'; put(0, 0, 'strokeText'); }
        if (edge === 'shadow') { g.fillStyle = INK; put(0.7, 0.7); }
        g.fillStyle = color; put(0, 0);
      } else if (f.family) {
        const img = keep(['t', font, color, edge, line].join('|'), () => inked(line, font, color, edge));
        g.drawImage(img, Math.round(tx) - 3, Math.round(base) - f.cap - 8);
      } else {
        // Enlarged drawing (g.scale) carves the font right at the target height, pixels stay equally large
        const t = g.getTransform(), cap = Math.max(8, Math.round(f.cap * Math.abs(t.a))), img = keep(['t', cap, color, edge, line].join('|'), () => inked(line, font, color, edge, cap)), p = t.transformPoint({ x: tx + wide / 2, y: base });
        g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(img, Math.round(p.x - runesWide(line, cap) / 2) - 3, Math.round(p.y) - cap - Math.ceil(cap * 0.5) - 3); g.restore();
      }
    }
    top += f.line;
  }
}

// --- Skins. panel and dark: fill, trim: metalwork [dark, middle, bright], accent: selection, on: text on the accent ---
export const SKINS = {
  blood: { name: 'Blood', accent: '#f0503c', on: '#fff0dc', ink: '#fbe6cf', dim: '#bf9a8f', panel: '#3b1c25', dark: '#210f17', trim: ['#6b2233', '#b8443e', '#f5a878'] },
  ember: { name: 'Ember', accent: '#ff9c38', on: '#2a1208', ink: '#ffeccb', dim: '#c0a08a', panel: '#38241e', dark: '#201310', trim: ['#6d3519', '#c66b2b', '#ffc866'] },
  ice: { name: 'Ice', accent: '#78dcf4', on: '#0c2230', ink: '#eaf6ee', dim: '#94aebb', panel: '#223144', dark: '#131c2b', trim: ['#31527a', '#5f97bd', '#c9f0f2'] },
  bone: { name: 'Bone', accent: '#f4dc92', on: '#2c2016', ink: '#f7edd2', dim: '#b8a994', panel: '#443a37', dark: '#282020', trim: ['#6e5d52', '#b5a184', '#f6ebcc'] }
};
export let SKIN = 'bone';   // default skin, a project changes it with extend({ skins, skin })
export const setSkin = k => { SKIN = k; };
export const skinOf = k => SKINS[k] ?? SKINS[SKIN];

// Distance from the edge of a rectangle with stepped cut corners (negative = outside)
const inset = (x, y, w, h, cut) => { const a = Math.min(x, w - 1 - x), b = Math.min(y, h - 1 - y); return Math.min(a, b, a + b - cut); };
// A nail in the corner of a large panel
const NAIL = ['.kkk.', 'kLLMk', 'kLMMk', 'kMMDk', '.kkk.'];
// Frame. mode: 'panel' | 'button' | 'hover' | 'down' | 'well' (slot) | 'picked' (selected slot)
export function drawPanel(g, skin, x, y, w, h, mode = 'panel', fill = '') {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  const s = skinOf(skin);
  g.drawImage(keep(['p', s.name, w, h, mode, fill].join('|'), () => {
    const [D, M, L] = s.trim;
    if (mode === 'panel') {
      const body = fill || s.panel, dark = fill ? mix(fill, INK, 0.45) : s.dark, seed = w * 7 + h;
      const c = plot(w, h, (x, y) => {
        const i = inset(x, y, w, h, 3), lit = y < h / 2 ? x + y < w : x < h - y;
        if (i < 0) return '';
        if (i === 0 || i === 4) return INK;
        // Chipped metalwork
        if (i < 4) { const chip = hash(x >> 1, (y >> 1) + seed) < 0.07; return i === 1 ? chip ? D : lit ? L : M : i === 2 ? chip ? D : M : D; }
        if (i === 5) return y < h / 2 ? dark : mix(body, M, 0.25);
        const v = step(Math.max(0, (y / h - 0.45) * 1.5), x, y, 1);
        return v ? dark : hash(x >> 1, y + seed) < 0.012 ? dark : body;
      }), q = c.getContext('2d');
      if (w > 40 && h > 40) for (const [a, b] of [[1, 1], [w - 6, 1], [1, h - 6], [w - 6, h - 6]]) NAIL.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== '.') { q.fillStyle = { k: INK, L: '#fff6d8', M: L, D: M }[ch]; q.fillRect(a + i, b + j, 1, 1); } }));
      return c;
    }
    if (mode === 'well' || mode === 'picked') {
      const on = mode === 'picked';
      return plot(w, h, (x, y) => {
        const i = inset(x, y, w, h, 2);
        if (i < 0) return '';
        if (i === 0) return INK;
        if (i === 1) return on ? s.accent : y > h / 2 ? M : D;
        if (i === 2) return on ? mix(s.accent, INK, 0.5) : y < h / 2 ? INK : mix(s.dark, D, 0.5);
        return on ? step(y / h * 0.8, x, y, 1) ? mix(s.accent, s.dark, 0.6) : mix(s.accent, s.dark, 0.78) : s.dark;
      });
    }
    // Button: a plank with a metal edge, when pressed it sinks by two pixels
    const lit = mode !== 'button', face = fill || (lit ? s.accent : D), top = mix(face, '#fff4d0', lit ? 0.55 : 0.35), low = mix(face, INK, 0.45), down = mode === 'down' ? 2 : 0, deep = 3 - down;
    return plot(w, h, (x, y) => {
      const i = inset(x, y - down, w, h - down, 2), j = h - 1 - y;
      if (i < 0 || y < down) return '';
      if (i === 0) return INK;
      if (j <= deep) return low;
      if (i === 1 && y - down === 1) return top;
      return hash(x >> 3, y) < 0.09 ? mix(face, INK, 0.16) : face;
    });
  }), x, y);
}
// Corner brackets around the selected thing, grow = how far outside they are
export function brackets(g, x, y, w, h, grow, color, size = 5) {
  x -= grow; y -= grow; w += grow * 2; h += grow * 2;
  for (const [c, o] of [[INK, 1], [color, 0]]) {
    g.fillStyle = c;
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const a = u ? x + w - size : x, b = v ? y + h - size : y;
      g.fillRect(a - o, (v ? y + h - 2 : y) - o, size + o * 2, 2 + o * 2);
      g.fillRect((u ? x + w - 2 : x) - o, b - o, 2 + o * 2, size + o * 2);
    }
  }
}
// A blade cut: a strip with chipped ends. The same seed = the same shape
export function slash(g, x, y, w, h, seed = 1) {
  const n = Math.max(3, Math.min(7, Math.round(h / 5))), bite = Math.min(h * 0.5, w * 0.14), r = (i, j) => hash(i + seed * 31, j + 5);
  const pts = [[x + bite * 0.9, y + h * 0.05], [x + w * 0.42, y], [x + w - bite * 0.15, y + h * 0.04]];
  for (let i = 1; i < n; i++) pts.push([x + w - bite * (i % 2 ? 0.75 + r(i, 1) * 0.35 : 0.1 + r(i, 1) * 0.35) - bite * 0.3 * i / n, y + h * i / n]);
  pts.push([x + w - bite * 0.8, y + h * 0.95], [x + w * 0.55, y + h], [x + bite * 0.1, y + h * 0.96]);
  for (let i = n - 1; i > 0; i--) pts.push([x + bite * (i % 2 ? 0.7 + r(i, 2) * 0.4 : 0.05 + r(i, 2) * 0.4) + bite * 0.3 * (1 - i / n), y + h * i / n]);
  g.beginPath(); pts.forEach(p => g.lineTo(p[0], p[1])); g.closePath();
}

// --- Icons 12 × 12: character = a palette colour ---
const PAL = { k: '#161014', r: '#d8343a', R: '#ff7a6b', d: '#8f1d2c', w: '#f6efe0', g: '#b9b3a8', y: '#f2b632', Y: '#ffe48a', o: '#e8742a', b: '#3f7fe0', B: '#9ad0ff', n: '#23479a', e: '#5fae3c', E: '#a9e06a', f: '#2f6b2b', t: '#8a5a32', T: '#c48a4f', p: '#8b4fc4', P: '#d3a2ff' };
const ICONS = {
  heart: ['Heart', '..kkk..kkk..', '.krrrkkrrrk.', 'krRRrrrrrrrk', 'krRrrrrrrrrk', 'krrrrrrrrrdk', 'krrrrrrrrrdk', '.krrrrrrrdk.', '..krrrrrdk..', '...krrrdk...', '....krdk....', '.....kk.....', '............'],
  drop: ['Mana drop', '.....kk.....', '.....kBk....', '....kBbk....', '...kBbbbk...', '...kBbbbk...', '..kBbbbbbk..', '..kBbbbbnk..', '.kBbbbbbnnk.', '.kbbbbbbnnk.', '..kbbbbnnk..', '...knnnnk...', '....kkkk....'],
  skull: ['Skull', '...kkkkkk...', '..kwwwwwwk..', '.kwwwwwwwgk.', '.kwwwwwwwgk.', '.kwkkwwkkgk.', '.kwkkwwkkgk.', '.kwwwkkwwgk.', '..kwwwwwgk..', '...kwwwgk...', '...kwkwkk...', '...kwkwkk...', '....kkkk....'],
  coins: ['Coin', '....kkkk....', '..kkYYYYkk..', '.kYYyyyyyyk.', '.kYyYYyyoyk.', 'kYyyYkkyyoyk', 'kYyyYkyyyoyk', 'kyyyYkyyyoyk', 'kyyyYkkyyoyk', '.kyyyyyyoyk.', '.kyyoooooyk.', '..kkyyyykk..', '....kkkk....'],
  potion: ['Potion', '....kkkk....', '....kTtk....', '...kkkkkk...', '....kwgk....', '....kwgk....', '...kwrrgk...', '..kwrRrrgk..', '.kwrRrrrrgk.', '.kwrrrrrdgk.', '.kgrrrrddgk.', '..kgggggkk..', '...kkkkk....'],
  lightning: ['Lightning', '......kkkkk.', '.....kYYyk..', '....kYYyk...', '...kYYyk....', '..kYYyykkk..', '.kYYyyyyyk..', '.kkkkYyyk...', '....kYyk....', '...kYyk.....', '...kyk......', '..kyk.......', '..kk........'],
  fire: ['Fire', '.....k......', '....kok.....', '....kook..k.', '..k.krook.k.', '.kokrroookok', '.koorroyook.', 'kooroyyyoook', 'kroyyYYyyork', 'kroyYwwYyork', '.kroYwwYork.', '..krryyrrk..', '...kkkkkk...'],
  star: ['Star', '.....kk.....', '....kYYk....', '....kYyk....', 'kkkkYYyykkkk', 'kYYYYyyyyyok', '.kYYyyyyyok.', '..kYyyyyok..', '..kYyyyyok..', '.kYyyooyyok.', '.kyyokkoyok.', '.kokk..kkok.', '..k......k..'],
  roll: ['Roll', '...kkkkkk...', '..kBBBBBBk..', '.kBBkkkkBBk.', '.kBk....kBk.', '.kk..kkkkBkk', '.....kBBBBBk', '......kBBBk.', '.kk....kBk..', '.kBk....k...', '.kBBkkkkkk..', '..kBBBBBBk..', '...kkkkkk...'],
  flee: ['Boot', '..kkkkk.....', '..kTttk.....', '..kTttk.....', '..kTttk.....', '..kTttk.....', '..kTttk.....', '..kTtttkkk..', '..kTttttttk.', '..kTTttttttk', '..kttttttttk', '..kggkkkgggk', '..kkk..kkkk.'],
  vampire: ['Drain', '............', '.kkkkkkkkkk.', 'kddrrrrrrddk', 'kdwwrrrrwwdk', '.kwwkkkkwwk.', '.kwwk..kwwk.', '..kwk..kwk..', '..kwk..kwk..', '...k....k...', '....krrk....', '....krdk....', '.....kk.....'],
  key: ['Key', '..kkkk......', '.kYYYyk.....', 'kYkkkyyk....', 'kYk.kyok....', 'kyykkyok....', '.kyyyyyyk...', '..kkkkyyyk..', '......kyyyk.', '.....kyokyyk', '......kk.kyk', '.........kyk', '..........k.'],
  lock: ['Lock', '....kkkk....', '...kgggwk...', '..kgkkkkgk..', '..kgk..kgk..', '..kgk..kgk..', '.kkkkkkkkkk.', '.kYyyyyyyok.', '.kyyykkyyok.', '.kyyykkyyok.', '.kyyyykyyok.', '.kooooooook.', '.kkkkkkkkkk.'],
  arrow: ['Arrow', '....kk......', '....kwk.....', '....kwwk....', 'kkkkkwwwk...', 'kwwwwwwwwk..', 'kwwwwwwwwwk.', 'kggggggggwk.', 'kggggggggk..', 'kkkkkgggk...', '....kggk....', '....kgk.....', '....kk......'],
  cross: ['Cross', '.kk......kk.', 'kRrk....kRrk', 'krrrk..kRrrk', '.krrrkkRrrk.', '..krrRrrrk..', '...krrrrk...', '...kRrrrk...', '..kRrrrrrk..', '.kRrrkkrrrk.', 'kRrrk..krrdk', 'krdk....kddk', '.kk......kk.'],
  plus: ['Healing', '...kkkkkk...', '...kEEeek...', '...kEeeek...', 'kkkkEeeekkkk', 'kEEEEeeeeeek', 'kEeeeeeeeefk', 'kEeeeeeeeefk', 'keeeeeeefffk', 'kkkkeeefkkkk', '...keeefk...', '...keeffk...', '...kkkkkk...'],
  mind: ['Spell', '.....kk.....', '....kPPk....', '....kPpk....', '..kk.kk.kk..', '.kPpk..kPpk.', '.kpk.kk.kpk.', '.k..kPPk..k.', '...kPwppk...', '..kPwPpppk..', '..kPPpppnk..', '...kppppk...', '....kkkk....']
};
export const iconNames = Object.fromEntries(Object.entries(ICONS).map(([id, [name]]) => [id, name]));
export const sprite = (rows, pal) => plot(rows[0].length, rows.length, (x, y) => pal[rows[y][x]]);
export const glyph = id => keep('i|' + id, () => (ICONS[id] ? sprite(ICONS[id].slice(1), PAL) : canvasOf(12, 12)));
// An icon twice as large with the diagonals filled in (Scale2x), so the pixels stay fine
export const glyph2 = id => keep('I|' + id, () => {
  const rows = ICONS[id]?.slice(1) ?? [], at = (x, y) => rows[y]?.[x] ?? '.';
  return plot(24, 24, (x, y) => {
    const u = x >> 1, v = y >> 1, e = at(u, v), a = at(u, v - 1), b = at(u + 1, v), c = at(u - 1, v), d = at(u, v + 1), right = x & 1, low = y & 1;
    const p = !low && !right ? c === a && c !== d && a !== b && a : !low ? a === b && a !== c && b !== d && b : !right ? d === c && d !== b && c !== a && c : b === d && b !== a && d !== c && d;
    return PAL[p || e];
  });
});
// The dagger shows the selected menu option, the hand is the cursor
const TOOLS = { k: INK, w: '#fffbe6', W: '#d5dbe0', g: '#8b93a6', t: '#6b3d2a', T: '#b0703f', y: '#f2b632', e: '#8fc53a', E: '#c6ee6c', f: '#4d7f2c' };
export const DAGGER = sprite(['......kkk............', '......kyk............', '.kkk..kyykkkkkkkkk...', 'kTTTkkkyykwwwwwwwwkk.', 'kTtTtTtyykwWWWWWWWWwk', 'ktttttttykgggggggggk.', '.kkk..kyykkkkkkkkkk..', '......kyk............', '......kkk............'], TOOLS);
export const HAND = sprite(['.kk..........', 'kEEk.........', 'kEeek........', '.kEeek.......', '..kEeekkk....', '...kEeeEekk..', '.kkkeeeeEeek.', 'kEEeeeeeeeEek', '.kkeeeeeeeeek', '..keeeeeeeefk', '...kkeeeeffk.', '....kkfffkk..', '.....kkkk....'], TOOLS);
export { rgb, shade, hash };

// Sprites: from a definition to pictures. Definitions are added by extend({ sprites }), the format is in README.md. Angle 0 points right, angles grow clockwise (y goes down)
import { canvasOf, INK } from '../ui/pixels.js';
import { TABLES, onTable, rowOf, rowsOf as tableRows } from '../lib/tables.js';

export const SPRITES = [];
const made = new Map(), edits = new Map(), base = new Map(), listeners = new Set();
let loads = new Map(), all = null, from = '';   // all, from: see allSprites()
// Sprites generated from tables with a `folder` (lib/tables.js), kept until a table or a drawing changes
const grown = new Map(), tableFor = id => TABLES.find(t => t.folder && id?.startsWith?.(t.id + '-'));
function grow(id) {
  const t = tableFor(id), row = t && rowOf(t.id, id.slice(t.id.length + 1));
  if (row) grown.set(id, { ...t.look(row, 1), id, name: row.name, folder: t.folder, hidden: false, table: t.id, row: row.id });
  return grown.get(id);
}
function regrow() { all = null; const ids = [...grown.keys()]; grown.clear(); for (const id of ids) changed(id); }
onTable(regrow);
export const spriteOf = id => edits.get(id) ?? made.get(id) ?? grown.get(id) ?? grow(id) ?? base.get(id) ?? base.set(id, SPRITES.find(s => s.id === id)).get(id);
export const defaultSprite = id => SPRITES.find(s => s.id === id);
// A sprite made while the game runs, or its new version
export function makeSprite(s) { if (base.get(s.id) || defaultSprite(s.id) || tableFor(s.id)) all = null; made.set(s.id, s); changed(s.id); }
// Edits from the sprite editor win over the defaults
export function setEdits(list) {
  const before = new Map(edits);
  edits.clear(); all = null;
  for (const s of list) edits.set(s.id, s);
  for (const id of new Set([...before.keys(), ...edits.keys()])) if (JSON.stringify(before.get(id)) !== JSON.stringify(edits.get(id))) changed(id);
  regrow();
}
export function changed(id) { icons.clear(); for (const fn of listeners) fn(id); }
export const onSprite = fn => { listeners.add(fn); return () => listeners.delete(fn); };
// All that are drawn by hand or given by tables, the list is kept until one of them changes
export function allSprites() {
  const now = SPRITES.length + '/' + TABLES.length;
  if (!all || from !== now) { from = now; all = [...SPRITES.map(s => spriteOf(s.id)), ...TABLES.filter(t => t.folder).flatMap(t => tableRows(t.id).map(r => spriteOf(t.id + '-' + r.id))), ...[...edits.values()].filter(s => !defaultSprite(s.id))]; }
  return [...all];
}

export const CODE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';   // colours of an edited sprite: the letter is the index in `colors`
const alpha = c => c.length > 7 ? parseInt(c.slice(7), 16) : 255;
const solid = (d, i) => d[i * 4 + 3] > 0;
export const MEMORY = { willReadFrequently: true };   // pictures are read and sent to the graphics card, so they stay in the main memory
function fromRows(rows, colors) {
  const w = Math.max(...rows.map(r => r.length)), c = canvasOf(w, rows.length), g = c.getContext('2d', MEMORY), img = g.createImageData(c.width, c.height), known = new Map();
  const of = ch => { let v = known.get(ch); if (v === undefined) { v = colors[ch]; known.set(ch, v = v ? [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16)).concat(alpha(v)) : null); } return v; };
  rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) { const v = of(row[x]); if (v) img.data.set(v, (y * w + x) * 4); } });
  g.putImageData(img, 0, 0);
  return c;
}
function harden(c) {
  const g = c.getContext('2d', MEMORY), d = g.getImageData(0, 0, c.width, c.height);
  for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 118 ? 255 : 0;
  g.putImageData(d, 0, 0);
  return c;
}
export function outlined(c, color) {
  const out = canvasOf(c.width + 2, c.height + 2), g = out.getContext('2d', MEMORY);
  g.drawImage(c, 1, 1);
  const img = g.getImageData(0, 0, out.width, out.height), from = new Uint8ClampedArray(img.data), w = out.width, rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)).concat(255);
  for (let y = 0; y < out.height; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!solid(from, i) && (x && solid(from, i - 1) || x < w - 1 && solid(from, i + 1) || y && solid(from, i - w) || y < out.height - 1 && solid(from, i + w))) img.data.set(rgb, i * 4);
  }
  g.putImageData(img, 0, 0);
  return out;
}
export const frameCount = s => s.frames === undefined ? 1 : Array.isArray(s.frames) ? s.frames.length : s.frames;
const paletteOf = s => Array.isArray(s.colors) ? Object.fromEntries(s.colors.map((c, i) => [CODE[i], c])) : s.colors;
const rowsOf = (s, f) => { const frame = Array.isArray(s.frames) ? s.frames[f] : s.rows; return typeof frame === 'string' ? frame.match(new RegExp(`.{${s.w}}`, 'gs')) : frame; };
// One frame without an outline, turned by `rot`. k = how many picture points are in one game pixel (1 = pixel art)
export function drawFrame(s, f = 0, rot = 0, k = 1) {
  const still = s.draw ? null : s.src ? sheet(s, f) : fromRows(rowsOf(s, f), paletteOf(s));
  const w = still?.width ?? s.w, h = still?.height ?? s.h;
  if (still && !rot && k === 1) return still;
  const side = Math.ceil(Math.hypot(w, h)) | 1, cw = rot ? side : w, ch = rot ? side : h, c = canvasOf(Math.ceil(cw * k), Math.ceil(ch * k)), g = c.getContext('2d', MEMORY);
  g.imageSmoothingEnabled = k > 1 && !!s.src;
  g.setTransform(k, 0, 0, k, c.width / 2, c.height / 2);
  g.rotate(rot);
  g.translate(-w / 2, -h / 2);
  if (still) g.drawImage(still, 0, 0); else { g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.beginPath(); s.draw(g, w, h, f); }
  return k === 1 && !s.soft ? harden(c) : c;
}
function sheet(s, f) {
  const img = loads.get(s.src);
  const c = canvasOf(s.w, s.h);
  if (!img?.done) { if (!img) loadImage(s.src).then(() => { for (const x of allSprites()) if (x.src === s.src) changed(x.id); }, console.error); return c; }
  const cols = Math.max(1, Math.floor(img.width / s.w)), at = (s.first ?? 0) + f;
  c.getContext('2d', MEMORY).drawImage(img, at % cols * s.w, Math.floor(at / cols) * s.h, s.w, s.h, 0, 0, s.w, s.h);
  return c;
}
function loadImage(src) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  loads.set(src, img);
  return img.decode().then(() => { img.done = true; });
}
export const loadSprites = () => Promise.all([...new Set(allSprites().map(s => s.src).filter(Boolean))].map(src => loads.has(src) ? null : loadImage(src).catch(e => console.error(src, e))));
export const edgeOf = s => s.outline === true ? INK : s.outline || '';
// A finished frame with the outline. turn = index of the direction out of s.turns
export function picture(s, f = 0, turn = 0, k = 1) {
  const c = drawFrame(s, f, s.turns ? turn / s.turns * Math.PI * 2 : 0, k);
  return edgeOf(s) && k === 1 ? outlined(c, edgeOf(s)) : c;
}
// Place on a turned sprite in the world: s.points = { muzzle: [x, y] } measured from the middle
export function pointOf(id, name, x, y, rot = 0, scale = 1) {
  const [u, v] = spriteOf(id)?.points?.[name] ?? [0, 0], c = Math.cos(rot) * scale, s = Math.sin(rot) * scale;
  return { x: x + u * c - v * s, y: y + u * s + v * c };
}
// Icon for the UI: the first frame in whole multiples, a large one is reduced
const icons = new Map();
export function spriteIcon(id, size) {
  const s = spriteOf(id);
  if (!s) return null;
  const key = id + '|' + size;
  if (!icons.has(key)) {
    const img = picture({ ...s, turns: 0 }, s.icon ?? 0), fit = Math.min(size / img.width, size / img.height), k = fit >= 1 ? Math.floor(fit) : fit, c = canvasOf(size, size), g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
    g.drawImage(img, Math.floor((size - w) / 2), Math.floor((size - h) / 2), w, h);
    icons.set(key, c);
  }
  return icons.get(key);
}

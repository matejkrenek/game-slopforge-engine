// A larger version of a pixel art drawing whose pixels stay as small as they were: edges are smoothed, the outline stays one pixel thin and the free surface can get details.
// Parts of modular.js keep their joint, sockets and marks at the same places. enlarge(sprite, 1.5) returns a new sprite with the same id, the same one until the drawing changes
import { canvasOf } from '../ui/pixels.js';
import { MEMORY, picture } from './sprites.js';

const kept = new WeakMap();
// Twice as large, corners rounded (Scale2x)
function twice(px, w, h) {
  const out = new Uint32Array(w * h * 4), at = (x, y) => px[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = at(x, y), a = at(x, y - 1), b = at(x + 1, y), c = at(x - 1, y), d = at(x, y + 1), i = y * 2 * w * 2 + x * 2, soft = a !== d && b !== c;
    out[i] = soft && c === a ? a : p; out[i + 1] = soft && a === b ? b : p;
    out[i + w * 2] = soft && d === c ? c : p; out[i + w * 2 + 1] = soft && b === d ? d : p;
  }
  return out;
}
const most = list => { const count = new Map(); for (const v of list) count.set(v, (count.get(v) ?? 0) + 1); return [...count].sort((a, b) => b[1] - a[1])[0]?.[0]; };

// detail(x, y, depth, w, h, [r, g, b]) may return another colour [r, g, b] for a pixel inside, depth = its distance from the edge
export function enlarge(sprite, k, { detail = null, key = '' } = {}) {
  if (!(k > 1)) return sprite;
  if (!kept.has(sprite)) kept.set(sprite, new Map());
  const mine = kept.get(sprite), name = k + key;
  if (mine.has(name)) return mine.get(name);
  const flat = picture({ ...sprite, turns: 0, outline: false }), { width: w, height: h } = flat, src = new Uint32Array(flat.getContext('2d', MEMORY).getImageData(0, 0, w, h).data.buffer.slice(0)), big = twice(twice(src, w, h), w * 2, h * 2);
  // The same parity, so that a middle column stays in the middle
  const size = n => { const m = Math.round(n * k); return (m - n) % 2 ? m + 1 : m; }, W = size(w), H = size(h), clear = v => v >>> 24 === 0;
  const from = (n, N, m) => n < N / 2 ? Math.floor((n + 0.5) * m * 4 / N) : m * 4 - 1 - Math.floor((N - n - 0.5) * m * 4 / N);   // the same from both ends
  const px = new Uint32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = big[from(y, H, h) * w * 4 + from(x, W, w)]; px[y * W + x] = clear(v) ? 0 : v; }
  // Colours of the outline: what lies on the edge more often than inside
  const empty = (d, u, v, x, y) => x < 0 || y < 0 || x >= u || y >= v || clear(d[y * u + x]), onEdge = (d, u, v, x, y) => empty(d, u, v, x - 1, y) || empty(d, u, v, x + 1, y) || empty(d, u, v, x, y - 1) || empty(d, u, v, x, y + 1);
  const edge = new Map(), all = new Map(), lit = [], shade = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = src[y * w + x];
    if (clear(v)) continue;
    all.set(v, (all.get(v) ?? 0) + 1);
    if (!onEdge(src, w, h, x, y)) continue;
    edge.set(v, (edge.get(v) ?? 0) + 1);
    (empty(src, w, h, x, y + 1) && !empty(src, w, h, x, y - 1) ? shade : lit).push(v);
  }
  const ink = new Set([...edge].filter(([v, n]) => n > all.get(v) * 0.55).map(([v]) => v)), inks = l => most(l.filter(v => ink.has(v))), light = inks(lit) ?? inks(shade), dark = inks(shade) ?? light;
  // How deep every pixel is
  const deep = new Uint16Array(W * H), depth = (x, y) => x < 0 || y < 0 || x >= W || y >= H ? 0 : deep[y * W + x];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[y * W + x]) deep[y * W + x] = Math.min(depth(x - 1, y), depth(x, y - 1)) + 1;
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) if (px[y * W + x]) deep[y * W + x] = Math.min(deep[y * W + x], depth(x + 1, y) + 1, depth(x, y + 1) + 1);
  const out = new Uint32Array(px), body = v => v && !ink.has(v);
  if (light) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, v = px[i];
    if (!v || !ink.has(v)) continue;
    if (deep[i] === 1) { out[i] = empty(px, W, H, x, y + 1) && !empty(px, W, H, x, y - 1) ? dark : light; continue; }
    if (deep[i] > Math.ceil(k)) continue;   // a line inside the drawing
    // The rest of a thick outline becomes what is next to it
    search: for (let r = 1; r < 9; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
      const X = x + (x < W / 2 ? a : -a), Y = y + b;
      if (Math.max(Math.abs(a), Math.abs(b)) === r && X >= 0 && Y >= 0 && X < W && Y < H && body(px[Y * W + X])) { out[i] = px[Y * W + X]; break search; }
    }
  }
  if (detail) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, v = out[i], c = deep[i] > 1 && detail(x, y, deep[i], W, H, [v & 255, v >>> 8 & 255, v >>> 16 & 255]);
    if (c) out[i] = (0xff000000 | c[2] << 16 | c[1] << 8 | c[0]) >>> 0;
  }
  const canvas = canvasOf(W, H), g = canvas.getContext('2d', MEMORY), img = g.createImageData(W, H);
  new Uint32Array(img.data.buffer).set(out);
  g.putImageData(img, 0, 0);
  const place = ([x, y]) => [Math.round((x + 0.5) * W / w - 0.5), Math.round((y + 0.5) * H / h - 0.5)], { rows, frames, src: file, colors, ...rest } = sprite;
  const next = {
    ...rest, w: W, h: H, draw: q => q.drawImage(canvas, 0, 0), depth,   // depth(x, y) = pixels to the edge, 0 is outside
    ...(sprite.joint && { joint: place(sprite.joint) }), ...(sprite.sockets && { sockets: sprite.sockets.map(s => ({ ...s, at: place(s.at) })) }), ...(sprite.marks && { marks: sprite.marks.map(m => ({ ...m, at: place(m.at) })) })
  };
  mine.set(name, next);
  return next;
}

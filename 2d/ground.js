// Ground under a flight over a map: pictures of squares are painted pixel by pixel as the camera comes to them, a little in every step, so that nothing waits for them. The map goes round: over its edge it begins again, so there is no end to fly to.
// const ground = createGround(); ground.enter({ size: 2048, paint, color }); every step ground.update(camera), then ground.draw(g)
//   size    of the map in game pixels, a multiple of 256
//   paint   function* (px, x0, y0, w): fills px (Uint32Array w * w, colours as inked() gives them) with the square whose corner is x0, y0. It yields often, once in a row or so. Coordinates can be a little outside of 0 to size
//   color   '#rrggbb' what is seen where nothing is painted yet
import { hash } from '../world/helpers.js';
import { canvasOf } from '../ui/pixels.js';
import { makeSprite } from './sprites.js';

const SIDE = 256, SEAM = 2, W = SIDE + SEAM * 2;   // squares lie over each other a little, so that there are no gaps when the camera zooms
const wrap = (v, n) => ((v % n) + n) % n;
// A colour for paint
export const inked = c => (255 << 24 | parseInt(c.slice(5, 7), 16) << 16 | parseInt(c.slice(3, 5), 16) << 8 | parseInt(c.slice(1, 3), 16)) >>> 0;
// Smooth noise from 0 to 1 that continues over the edges of a map. cells = how many waves there are from edge to edge, a whole number
export function ringNoise(size, cells, ...seed) {
  const n = Math.max(1, Math.round(cells)), v = new Float32Array(n * n), key = seed.join('/'), k = n / size;
  let a = hash(key);
  for (let i = 0; i < v.length; i++) { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; v[i] = ((t ^ t >>> 14) >>> 0) / 4294967296; }
  return (x, y) => {
    x *= k; y *= k;
    const i = Math.floor(x), j = Math.floor(y), u = x - i, w = y - j, s = u * u * (3 - 2 * u), t = w * w * (3 - 2 * w), i0 = (i % n + n) % n, j0 = ((j % n + n) % n) * n, i1 = i0 + 1 === n ? 0 : i0 + 1, j1 = j0 + n === n * n ? 0 : j0 + n, a = v[j0 + i0], c = v[j1 + i0], top = a + (v[j0 + i1] - a) * s;
    return top + (c + (v[j1 + i1] - c) * s - top) * t;
  };
}

// A camera as a map sees it that is drawn `scale` times larger, for update() and ready()
export const viewOf = (camera, scale) => ({ x: camera.x / scale, y: camera.y / scale, w: camera.w, h: camera.h, zoom: camera.zoom * scale, wide: camera.wide ?? 1 });
let made = 0;
// keep = how many squares are remembered, more than are ever seen at once
export function createGround({ keep = 96 } = {}) {
  const own = `ground-${++made}-`, slots = [], ready = new Map();   // ready: 'cx,cy' of the map = its slot
  let map = null, n = 1, job = null, clock = 0;
  const seen = (camera, more, fn) => {
    const { wide = 1 } = camera, hw = camera.w * wide / camera.zoom / 2 + more, hh = camera.h * wide / camera.zoom / 2 + more;
    for (let cy = Math.floor((camera.y - hh) / SIDE); cy * SIDE < camera.y + hh; cy++) for (let cx = Math.floor((camera.x - hw) / SIDE); cx * SIDE < camera.x + hw; cx++) fn(cx, cy, wrap(cx, n) + ',' + wrap(cy, n));
  };
  // The next square to paint, the nearest one to the middle of the picture
  function next(camera) {
    let best = null, least = Infinity;
    clock++;
    seen(camera, SIDE * 0.75, (cx, cy, key) => {
      const slot = ready.get(key);
      if (slot) { slot.used = clock; return; }
      const d = Math.hypot((cx + 0.5) * SIDE - camera.x, (cy + 0.5) * SIDE - camera.y);
      if (d < least) { least = d; best = { key, x: wrap(cx, n) * SIDE, y: wrap(cy, n) * SIDE }; }
    });
    if (!best) return null;
    const px = new Uint32Array(W * W);
    return { ...best, px, work: map.paint(px, best.x - SEAM, best.y - SEAM, W) };
  }
  function finish({ key, px }) {
    let slot = slots.length < keep ? null : slots.reduce((a, b) => b.used < a.used ? b : a);
    if (!slot) { slots.push(slot = { id: own + slots.length, canvas: canvasOf(W, W) }); slot.g = slot.canvas.getContext('2d'); }
    if (ready.get(slot.key) === slot) ready.delete(slot.key);
    Object.assign(slot, { key, used: clock });
    ready.set(key, slot);
    slot.g.putImageData(new ImageData(new Uint8ClampedArray(px.buffer), W, W), 0, 0);
    const { canvas } = slot;
    makeSprite({ id: slot.id, name: slot.id, hidden: true, soft: true, w: W, h: W, draw: g => g.drawImage(canvas, 0, 0) });
  }
  const ground = {
    get size() { return map?.size ?? 0; },
    enter(next) { map = next; n = Math.max(1, Math.round(map.size / SIDE)); ready.clear(); for (const s of slots) { s.key = ''; s.used = 0; } job = null; },
    leave() { map = job = null; ready.clear(); },
    // Paints for at most `ms` milliseconds
    update(camera, ms = 4) {
      if (!map) return;
      const end = performance.now() + ms;
      while (performance.now() < end) {
        if (!(job ??= next(camera))) return;
        if (job.work.next().done) { finish(job); job = null; }
      }
    },
    // Is everything in the picture painted?
    ready(camera) { let all = !!map; if (map) seen(camera, 0, (cx, cy, key) => { all &&= ready.has(key); }); return all; },
    // scale = how many times larger it is than the world, alpha = less than 1 lets through what is under it, over = without the colour of what is not painted yet
    draw(g, { layer = 'ground', z = -800, tint, scale = 1, alpha = 1, over = false } = {}) {
      if (!map) return;
      const { camera } = g, view = scale === 1 ? camera : viewOf(camera, scale), o = tint || scale !== 1 || alpha < 1 ? { tint, scale, alpha } : undefined;
      g.layer(layer, { z });
      if (!over) g.rect(camera.x - camera.w / camera.zoom, camera.y - camera.h / camera.zoom, camera.w / camera.zoom * 2, camera.h / camera.zoom * 2, map.color);
      seen(view, 12, (cx, cy, key) => { const slot = ready.get(key); if (slot) { slot.used = clock; g.sprite(slot.id, (cx + 0.5) * SIDE * scale, (cy + 0.5) * SIDE * scale, o); } });
    }
  };
  return ground;
}

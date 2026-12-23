// A flat sprite turning in space around one of its axes: barrel rolls, somersaults, flips. The drawing gets a thickness (thicker towards its middle), a darker underside and a little perspective.
// makeSprite(tumbled('ship-roll', ship, { axis: 'roll' })), then g.sprite('ship-roll', x, y, { rot, frame: tumbleFrame(angle) }). Frame 0 is the sprite as it is, frames are computed on their first use, or before it by a chore: for (let f = 0; f < TUMBLE; f++) { yield* sprite.ahead(f); yield; }
import { canvasOf } from '../ui/pixels.js';
import { MEMORY, picture } from './sprites.js';

export const TUMBLE = 32;   // frames in a full turn
export const tumbleFrame = angle => ((Math.round(angle / (Math.PI * 2) * TUMBLE) % TUMBLE) + TUMBLE) % TUMBLE;
// axis: 'roll' around its length (it points right), a positive angle puts its right side down; 'pitch' across it, a positive angle raises the nose
// thick = pixels from the middle plane to the surface, under = brightness of the underside
export function tumbled(id, sprite, { axis = 'roll', thick = 3, under = 0.7 } = {}) {
  let src = null, frames = [];
  const { w, h } = sprite, pad = Math.ceil(Math.max(w, h) * 0.12) + thick, W = w + pad * 2, H = h + pad * 2, far = Math.max(w, h) * 3;
  function read() {
    const flat = picture({ ...sprite, turns: 0, outline: false }), rgba = flat.getContext('2d', MEMORY).getImageData(0, 0, w, h).data, high = new Float32Array(w * h);
    // Distance to the nearest edge, in two passes
    const at = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? 0 : high[y * w + x];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) high[y * w + x] = rgba[(y * w + x) * 4 + 3] ? Math.min(at(x - 1, y), at(x, y - 1)) + 1 : 0;
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) if (high[y * w + x]) high[y * w + x] = Math.min(high[y * w + x], at(x + 1, y) + 1, at(x, y + 1) + 1);
    return { flat, rgba, high };
  }
  function render(f) {
    src ??= read();
    const c = canvasOf(W, H), g = c.getContext('2d', MEMORY);
    if (!f) { g.drawImage(src.flat, pad, pad); return c; }
    const img = g.createImageData(W, H), out = new Uint32Array(img.data.buffer), depth = new Float32Array(W * H).fill(-1e9), a = f / TUMBLE * Math.PI * 2, cos = Math.cos(a), sin = Math.sin(a), roll = axis === 'roll', lit = 0.75 + 0.25 * Math.abs(cos), tone = new Uint8ClampedArray(8), colors = new Uint32Array(tone.buffer);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, t = Math.min(thick, src.high[k] * 0.7);
      if (!t) continue;
      // The colour of the lit side and of the underside
      for (const [n, dim] of [[0, lit], [4, under * lit]]) { for (let e = 0; e < 3; e++) tone[n + e] = src.rgba[k * 4 + e] * dim; tone[n + 3] = 255; }
      for (let z = -t; ; z = Math.min(t, z + 0.7)) {
        const color = colors[z > -t * 0.4 ? 0 : 1];
        for (let q = 0; q < 4; q++) {   // four points of every pixel, so that nothing shines through where it is enlarged
          const u = i - (w - 1) / 2 + (q & 1 ? 0.25 : -0.25), v = j - (h - 1) / 2 + (q & 2 ? 0.25 : -0.25);
          const deep = roll ? z * cos - v * sin : z * cos + u * sin, p = far / (far - deep);
          const x = Math.round((roll ? u : u * cos - z * sin) * p + (W - 1) / 2), y = Math.round((roll ? v * cos + z * sin : v) * p + (H - 1) / 2), n = y * W + x;
          if (x < 0 || y < 0 || x >= W || y >= H || depth[n] >= deep) continue;
          depth[n] = deep;
          out[n] = color;
        }
        if (z >= t) break;
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  return { id, name: id, hidden: true, w: W, h: H, frames: TUMBLE, turns: sprite.turns, draw: (g, _w, _h, f) => g.drawImage(frames[f] ??= render(f), 0, 0), *ahead(f) { frames[f] ??= render(f); } };
}

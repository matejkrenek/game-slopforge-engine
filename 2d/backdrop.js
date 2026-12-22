// Background far behind the game: scattered things and clouds in layers moving slower than the world. Always the same for the same seed.
// Layer: { parallax 0 to 1, count (things per 256 x 256), size: [from, to], colors: [], alpha, twinkle, sprites: [ids], add }  scattered dots or sprites
//    or  { parallax, clouds: true, colors: [from thin to thick], scale, cover 0 to 1, alpha }  clouds
import { random } from '../world/helpers.js';
import { SPRITES, changed, spriteOf } from './sprites.js';
import { plot } from '../ui/pixels.js';

const CELL = 256, BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
// Noise that continues over the edges of the tile
function tile(seed, { colors, scale = 3, cover = 0.5 }) {
  const waves = [1, 2, 4, 8].map(o => { const n = scale * o, rnd = random(seed, 'clouds', o), v = Float32Array.from({ length: n * n }, rnd); return [n, v]; }), smooth = t => t * t * (3 - 2 * t);
  return plot(CELL, CELL, (x, y) => {
    let s = 0, w = 1, all = 0;
    for (const [n, v] of waves) {
      const u = x / CELL * n, q = y / CELL * n, i = Math.floor(u), j = Math.floor(q), a = smooth(u - i), b = smooth(q - j), at = (p, r) => v[r % n * n + p % n];
      s += w * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
      all += w; w *= 0.5;
    }
    const k = Math.max(0, (s / all - (1 - cover) * 0.75) / 0.4) * colors.length + BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.5;
    return k < 0.5 ? '' : colors[Math.min(colors.length - 1, Math.floor(k - 0.5))];
  });
}
let made = 0;
export function createBackdrop2d(layers, seed = '1') {
  const own = `backdrop-${++made}-`, cells = new Map();
  layers.forEach((l, i) => {
    if (!l.clouds) return;
    let img = null;
    const id = own + i, def = { id, name: id, hidden: true, w: CELL, h: CELL, soft: true, draw: g => g.drawImage(img ??= tile(seed + i, l), 0, 0) };
    SPRITES.push(def); spriteOf(id); changed(id);
  });
  function cell(l, i, cx, cy) {
    const key = i + '/' + cx + '/' + cy;
    let c = cells.get(key);
    if (!c) {
      const rnd = random(seed, 'backdrop', i, cx, cy), n = Math.floor(l.count) + (rnd() < l.count % 1), [a, b] = l.size ?? [1, 1];
      c = Array.from({ length: n }, () => ({ x: (cx + rnd()) * CELL, y: (cy + rnd()) * CELL, size: l.sprites ? a + rnd() * (b - a) : Math.round(a + rnd() ** 2 * (b - a)), color: rnd.pick(l.colors ?? ['#ffffff']), sprite: l.sprites && rnd.pick(l.sprites), rot: rnd() * 6.2832, at: rnd() * 9 }));
      if (cells.size > 600) cells.clear();
      cells.set(key, c);
    }
    return c;
  }
  return {
    draw(g, t = 0) {
      const cam = g.camera;
      layers.forEach((l, i) => {
        const p = l.parallax ?? 0.2, x = cam.x * p, y = cam.y * p, hw = cam.w / cam.zoom / 2 + 24, hh = cam.h / cam.zoom / 2 + 24;
        g.layer('backdrop-' + i, { parallax: p, z: i - 1000 });
        for (let cy = Math.floor((y - hh) / CELL); cy * CELL < y + hh; cy++) for (let cx = Math.floor((x - hw) / CELL); cx * CELL < x + hw; cx++) {
          if (l.clouds) { g.sprite(own + i, (cx + 0.5) * CELL, (cy + 0.5) * CELL, { alpha: l.alpha ?? 1, add: l.add ?? 0 }); continue; }
          for (const s of cell(l, i, cx, cy)) {
            const alpha = (l.alpha ?? 1) * (l.twinkle ? 1 - l.twinkle * (0.5 + 0.5 * Math.sin(t * 2 + s.at * 7)) : 1);
            if (s.sprite) g.sprite(s.sprite, s.x, s.y, { scale: s.size, rot: s.rot, alpha }); else g.rect(s.x, s.y, s.size, s.size, s.color, { alpha, add: l.add ?? 0 });
          }
        }
      });
    }
  };
}

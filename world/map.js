// World map: tile = pixel
import { BIOMES, LIQUIDS } from './rules.js';

export const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
export function drawMap(canvas, w, chests = true) {
  const n = canvas.width = canvas.height = w.size, g = canvas.getContext('2d'), img = g.createImageData(n, n), sea = hex((LIQUIDS[w.rules.water.kind] ?? LIQUIDS.water)[1]);
  const looks = w.biomes.map(b => [hex(BIOMES[b].ground[0]), hex(BIOMES[b].path), hex(BIOMES[b].side)]);
  for (let i = 0; i < n * n; i++) {
    const c = w.water[i] && !w.road[i] ? sea : looks[w.biome[i]][w.road[i] ? 1 : w.border[i] ? 2 : 0], edge = i >= n && w.level[i] < w.level[i - n], k = w.water[i] ? 1 : (0.82 + w.level[i] * 0.1) * (edge ? 0.7 : 1);
    img.data.set([c[0] * k, c[1] * k, c[2] * k, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  const dots = (list, color, s) => { g.fillStyle = color; for (const [x, y] of list) g.fillRect(x - (s >> 1), y - (s >> 1), s, s); };
  dots(w.places.buildings, '#e8e2d4', 3);
  dots(w.places.camps, '#ff4d4d', 3);
  if (chests) dots(w.places.chests, '#ffb347', 2);
  dots([[n >> 1, n >> 1]], '#ffffff', 3);
}

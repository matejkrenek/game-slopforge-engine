// A world of any size, made in squares around the player.
// make(cx, cy, random) returns the content of a square, always the same for the same seed. drop(content, cx, cy) when it is far away
// changes: what the player did to a square is up to the game, for example a Set of destroyed ids
import { random } from '../world/helpers.js';

export function createChunks({ size = 1024, reach = 1, seed = '1', make, drop = () => {} }) {
  const live = new Map();
  const chunks = {
    size, live,
    at: v => Math.floor(v / size),
    get: (cx, cy) => live.get(cx + ',' + cy)?.content,
    // Call every step. Makes what is missing within `reach` squares, one square further is still kept
    update(x, y) {
      const px = chunks.at(x), py = chunks.at(y);
      for (let cy = py - reach; cy <= py + reach; cy++) for (let cx = px - reach; cx <= px + reach; cx++) {
        const key = cx + ',' + cy;
        if (!live.has(key)) live.set(key, { cx, cy, content: make(cx, cy, random(seed, 'chunk', cx, cy)) });
      }
      for (const [key, c] of live) if (Math.max(Math.abs(c.cx - px), Math.abs(c.cy - py)) > reach + 1) { live.delete(key); drop(c.content, c.cx, c.cy); }
    },
    clear(next = seed) { for (const c of live.values()) drop(c.content, c.cx, c.cy); live.clear(); seed = next; }
  };
  return chunks;
}

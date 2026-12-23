// Biomes of an endless 2D world: patches of another kind of space, each a blob with an uneven edge. What a biome does (what lies in it, its colours, its enemies) is up to the game.
// The world is cut into large squares and every square holds one patch at most, all of it given by the seed, so nothing has to be stored.
// A biome is a row of a table (lib/tables.js), so that it can be edited: { id, common, size, from, first, ... }
//   common = in how many squares it is, 0 to 1. More biomes share a square by their numbers
//   size   = radius of a patch (px), a little different every time
//   from   = never nearer to the start than this (px). Biomes that come later in the game have more
//   first  = one patch always lies this far from the start (px), 0 = none
import { random } from '../world/helpers.js';

const UNEVEN = 0.24, SIZES = [0.8, 1.2], TURNS = 16;   // how far the edge wanders in and out against the radius, sizes of patches against that of the row, how many directions from the start are tried for a first patch
const REST = 0.01;   // so that squares are never all full because of rounding

// rows() = biomes there are. only = a row: the whole world is one patch of it at 0, 0, for an editor. Call clear() after the rows have changed
// choose(random, x, y) => { row, r } or null: the game itself decides what is in the square around x, y, and may put the row together from more parts. Without it rows are taken by `common` and `from`
// places(x, y, r) = the game says itself where patches lie, such as on orbits around suns: [{ key: its own for ever, row, x, y, r }] of all that may reach into a circle, instead of the squares. They must not lie over each other, and one that would meet a `first` patch is left out
// A patch: { key, row, x, y, r, far: the farthest its edge reaches from the middle }
export function createBiomes({ seed = 1, rows, square = 3600, only = null, choose = null, places = null }) {
  const squares = new Map();
  let firsts = null;
  function patch(row, x, y, r, key) {
    const rnd = random('biome-edge', seed, key), waves = [2, 3, 5, 8].map((n, i) => ({ n, at: rnd() * Math.PI * 2, k: (0.6 + rnd() * 0.4) / (i + 1.5) })), sum = waves.reduce((s, w) => s + w.k, 0);
    return { key, row, x, y, r, far: r * (1 + UNEVEN), edge: a => r * (1 + UNEVEN * waves.reduce((s, w) => s + Math.sin(a * w.n + w.at) * w.k, 0) / sum) };
  }
  const meet = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < a.far + b.far;
  function early() {
    if (firsts) return firsts;
    if (only) return firsts = [patch(only, 0, 0, only.size, only.id)];
    firsts = [];
    for (const row of rows()) if (row.first > 0) {
      const a = random('biome-first', seed, row.id)() * Math.PI * 2, d = Math.max(row.first, row.from + row.size * (1 + UNEVEN));
      for (let i = 0; i < TURNS; i++) {   // another one may lie there already
        const b = a + i / TURNS * Math.PI * 2, p = patch(row, Math.cos(b) * d, Math.sin(b) * d, row.size, 'first/' + row.id);
        if (firsts.some(o => meet(o, p))) continue;
        firsts.push(p);
        break;
      }
    }
    return firsts;
  }
  function inSquare(cx, cy) {
    const key = cx + ',' + cy;
    if (squares.has(key)) return squares.get(key);
    if (squares.size > 500) squares.clear();
    const rnd = random('biome', seed, cx, cy), x = rnd(), y = rnd(), size = SIZES[0] + rnd() * (SIZES[1] - SIZES[0]);
    // Where a patch of this row would lie, all of it inside of the square
    const place = (row, wide = row.size * size) => { const r = Math.min(wide, square / 2 / (1 + UNEVEN)), free = square - 2 * r * (1 + UNEVEN); return patch(row, cx * square + (x - 0.5) * free, cy * square + (y - 0.5) * free, r, key); };
    const clear = p => Math.hypot(p.x, p.y) - p.far >= (p.row.from ?? 0);
    let p = null;
    if (choose) { const one = choose(rnd, cx * square, cy * square); if (one) p = place(one.row, one.r); if (p && !clear(p)) p = null; }
    else {
      const all = rows().filter(row => row.common > 0).map(row => place(row)).filter(clear), sum = all.reduce((s, p) => s + p.row.common, 0);
      p = rnd.weighted([...all.map(p => [p, p.row.common]), [null, Math.max(REST, 1 - sum)]]);
    }
    if (p && early().some(o => meet(o, p))) p = null;
    squares.set(key, p);
    return p;
  }
  function placed(p) {
    if (!squares.has(p.key)) { if (squares.size > 2000) squares.clear(); const made = patch(p.row, p.x, p.y, p.r, p.key); squares.set(p.key, early().some(o => meet(o, made)) ? null : made); }
    return squares.get(p.key);
  }
  const deep = (p, x, y) => 1 - Math.hypot(x - p.x, y - p.y) / p.edge(Math.atan2(y - p.y, x - p.x));
  const api = {
    // Patches that may reach into a circle
    near(x, y, r = 0) {
      const list = [...early()];
      if (places && !only) list.push(...places(x, y, r).map(placed).filter(Boolean));
      else if (!only) for (let cy = Math.round((y - r) / square); cy <= Math.round((y + r) / square); cy++) for (let cx = Math.round((x - r) / square); cx <= Math.round((x + r) / square); cx++) { const p = inSquare(cx, cy); if (p) list.push(p); }
      return list.filter(p => Math.hypot(p.x - x, p.y - y) < p.far + r);
    },
    // What is at a place: { row, patch, deep: 0 at the edge to 1 in the middle }, null = ordinary space
    at(x, y) {
      for (const p of api.near(x, y)) { const d = deep(p, x, y); if (d > 0) return { row: p.row, patch: p, deep: d }; }
      return null;
    },
    // The nearest patch of a biome, null = there is none within `rings` squares. id can be a function too: (patch) => is it the one?
    find(id, x, y, rings = 6) {
      const fits = typeof id === 'function' ? id : p => p.row.id === id;
      let best = null, least = Infinity;
      for (const p of api.near(x, y, rings * square)) { const d = Math.hypot(p.x - x, p.y - y); if (d < least && fits(p)) { least = d; best = p; } }
      return best;
    },
    clear() { squares.clear(); firsts = null; }
  };
  return api;
}

// Fills space with circles that never touch, not even over the edges of the squares it is made in, always the same for the same seed. For crowded places, where things scattered in each square alone would lie over each other.
// things(cx, cy, random) => [{ r, ... }] what to put into a square, in this order: large ones first fit best. ok(x, y, thing) = may it be there? gap(thing) = free space around it
// Returns (cx, cy) => [{ x, y, ...thing }]. Things that do not fit are left out. r with its gap has to be under half of a cell
export function createScatter({ seed = 1, cell, things, ok = () => true, gap = () => 0, tries = 30 }) {
  const made = new Map(), turn = (cx, cy) => (cx & 1) + (cy & 1) * 2;   // squares of the same turn do not touch, each waits only for neighbours with a lower one
  return function scatter(cx, cy) {
    const key = cx + ',' + cy;
    if (made.has(key)) return made.get(key);
    const all = [], list = [], rnd = random('scatter', seed, cx, cy), mine = turn(cx, cy);
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (turn(cx + x, cy + y) < mine) all.push(...scatter(cx + x, cy + y));
    for (const thing of things(cx, cy, rnd)) for (let i = 0; i < tries; i++) {
      const x = (cx - 0.5 + rnd()) * cell, y = (cy - 0.5 + rnd()) * cell, room = thing.r + gap(thing);
      if (!ok(x, y, thing)) { if (i) continue; break; }   // the first try decides, else the edge of a place would be more crowded than its middle
      let free = true;
      for (const o of all) { const dx = o.x - x, dy = o.y - y, d = o.r + Math.max(room, thing.r + gap(o)); if (dx * dx + dy * dy < d * d) { free = false; break; } }
      if (!free) continue;
      const put = { ...thing, x, y };
      list.push(put); all.push(put);
      break;
    }
    if (made.size > 3000) made.clear();
    made.set(key, list);
    return list;
  };
}

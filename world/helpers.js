// Randomness from a seed, noise and a queue. No dependencies, runs in Node too
export function hash(text) {
  let h = 2166136261;
  for (const c of String(text)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return h >>> 0;
}
// Frozen: these words are mixed into the seed, changing any of them reshuffles every existing world
export const SALT = {
  terrain: 'teren', edge: 'okraj', warpX: 'bx', warpY: 'by', biome: 'biom',
  buildings: 'stavby', camps: 'tabory', crates: 'bedny', paths: 'cesty', connect: 'spojit',
  ramps: 'najezdy', building: 'stavba', crate: 'bedna', camp: 'tabor', objects: 'objekty',
  groves: 'haje', colors: 'barvy', surroundings: 'okoli', shade: 'odstin'
};
// Every layer has its own random sequence, so changing crates does not reshuffle trees
export function random(...key) {
  let a = hash(key.join('/'));
  const next = () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  next.pick = list => list[Math.floor(next() * list.length)];
  // [[thing, weight]]
  next.weighted = list => { let r = next() * list.reduce((s, x) => s + x[1], 0); return (list.find(x => (r -= x[1]) < 0) ?? list.at(-1))[0]; };
  return next;
}
export function noise(...key) {
  const seed = hash(key.join('/')), at = (x, y) => { let h = seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const smooth = t => t * t * (3 - 2 * t);
  const one = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j), a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
  return (x, y, rough = 0) => { let s = 0, w = 1, all = 0, k = 1; for (let o = 0; o < 4; o++) { s += one(x * k + o * 17.3, y * k) * w; all += w; w *= rough; k *= 2; if (w < 0.02) break; } return s / all; };
}
// Heap: the lowest cost first
export function heap() {
  const a = [];
  return {
    get size() { return a.length; },
    push(cost, v) { let i = a.push([cost, v]) - 1; while (i) { const p = i - 1 >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } },
    pop() {
      const top = a[0], last = a.pop();
      if (a.length) { a[0] = last; for (let i = 0; ;) { let k = 2 * i + 1; if (k >= a.length) break; if (k + 1 < a.length && a[k + 1][0] < a[k][0]) k++; if (a[i][0] <= a[k][0]) break; [a[k], a[i]] = [a[i], a[k]]; i = k; } }
      return top;
    }
  };
}
const plain = v => v && typeof v === 'object' && !Array.isArray(v);
// Fills in missing values; `mix` and `odds` are taken whole, not one by one
export const fill = (base, own = {}) => Object.fromEntries(Object.entries(base).map(([k, v]) => [k, plain(v) && k !== 'mix' && k !== 'odds' ? fill(v, own?.[k] ?? {}) : structuredClone(own?.[k] ?? v)]));

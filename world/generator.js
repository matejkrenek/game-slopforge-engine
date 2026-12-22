// World generator: rules + seed -> a world as plain data (no three.js, runs in Node too). The same seed always gives the same world
import { SALT, random, noise, heap } from './helpers.js';
import { BIOMES, CHESTS, ENEMIES, complete } from './rules.js';
import { KINDS, BUILDINGS } from './things.js';

export const TILE = 2;   // size of a tile in model units
export const HORIZON = 36;   // how far one can see beyond the edge, in tiles
const SCENERY = 24;   // how far trees grow there
const { floor, min, max, abs, round, hypot, PI } = Math;
const NEAR = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function generate(rules, seed, { map = false } = {}) {
  const R = complete(rules), n = R.terrain.size, count = n * n, mid = floor(n / 2), id = (x, y) => y * n + x, inside = (x, y) => x >= 0 && y >= 0 && x < n && y < n;
  const each = fn => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) fn(x, y, id(x, y)); };
  const fromMid = i => hypot(i % n - mid, floor(i / n) - mid);

  // --- Heights and water: tiles are sorted by noise, water floods the lowest, the rest is split into levels
  const hill = noise(seed, SALT.terrain), rag = noise(seed, SALT.edge), field = new Float32Array(count), border = new Uint8Array(count);
  const { edge, scale, rough, relief } = R.terrain;
  each((x, y, i) => {
    const calm = max(0, 1 - fromMid(i) / 7);
    field[i] = hill(x / scale, y / scale, rough / 100 * 0.7) * (1 - calm) + 0.5 * calm;
    border[i] = edge !== 'none' && min(x, y, n - 1 - x, n - 1 - y) < 1.5 + rag(x / 5, y / 5, 0.5) * 4 ? 1 : 0;
  });
  const order = [...Array(count).keys()].filter(i => !border[i]).sort((a, b) => field[a] - field[b]), wet = floor(order.length * R.water.amount / 100);
  const level = new Int8Array(count), water = new Uint8Array(count);
  order.forEach((i, k) => { if (k < wet && fromMid(i) > 4) water[i] = 1; else level[i] = min(relief, floor((max(0, k - wet) / max(1, order.length - wet)) ** 1.35 * (relief + 1))); });
  for (let i = 0; i < count; i++) if (border[i]) if (edge === 'water') water[i] = 1; else level[i] = relief + 1 + (rag(i % n / 2, floor(i / n) / 2) > 0.5 ? 1 : 0);
  const base = level[id(mid, mid)];
  for (let i = 0; i < count; i++) if (fromMid(i) < 4.5) { level[i] = base; water[i] = 0; }

  // --- Biomes: cells around scattered centres, noise decides the border
  const cell = R.biomes.scale, warpX = noise(seed, SALT.warpX), warpY = noise(seed, SALT.warpY), names = Object.keys(BIOMES), mix = Object.entries(R.biomes.mix).filter(([b, w]) => BIOMES[b] && w > 0);
  if (!mix.length) mix.push(['meadow', 1]);
  const centers = new Map(), centerOf = (cx, cy) => {
    const key = cx + ',' + cy;
    if (!centers.has(key)) { const r = random(seed, SALT.biome, key); centers.set(key, [(cx + r()) * cell, (cy + r()) * cell, names.indexOf(r.weighted(mix))]); }
    return centers.get(key);
  };
  const biome = new Uint8Array(count), bend = R.biomes.blend / 100 * cell * 0.9;
  function biomeAt(x, y) {
    const u = x + (warpX(x / 7, y / 7, 0.5) - 0.5) * bend, v = y + (warpY(x / 7, y / 7, 0.5) - 0.5) * bend, cx = floor(u / cell), cy = floor(v / cell);
    let best = Infinity, found = 0;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const [px, py, kind] = centerOf(cx + a, cy + b), d = (px - u) ** 2 + (py - v) ** 2; if (d < best) { best = d; found = kind; } }
    return found;
  }
  each((x, y, i) => { biome[i] = biomeAt(x, y); });

  // --- Points of interest: each as far as possible from the others
  const taken = [[mid, mid]], far = n / 2;
  function spots(name, want, clear) {
    const r = random(seed, name), out = [];
    for (let k = 0; k < want; k++) {
      let best = null, score = 0;
      for (let t = 0; t < 14; t++) {
        const x = 3 + floor(r() * (n - 6)), y = 3 + floor(r() * (n - 6)), i = id(x, y);
        if (water[i] || border[i] || fromMid(i) < clear) continue;
        const d = min(...taken.map(p => hypot(p[0] - x, p[1] - y)));
        if (d > score) { score = d; best = [x, y]; }
      }
      if (best && score > 2) { out.push(best); taken.push(best); }
    }
    return out;
  }
  const buildings = spots(SALT.buildings, R.buildings.count, 7), camps = spots(SALT.camps, R.enemies.camps, R.enemies.safe), chests = spots(SALT.crates, R.crates.count, 5);

  // --- Paths. soft = a tile where the levels are smoothed into a slope
  const road = new Uint8Array(count), soft = new Uint8Array(count), curl = noise(seed, SALT.paths);
  // The cheapest route from a point to a goal; walking uphill and through water is expensive
  function route(from, goal, wind) {
    const cost = new Float64Array(count).fill(Infinity), back = new Int32Array(count).fill(-1), q = heap(), s = id(...from);
    cost[s] = 0;
    q.push(0, s);
    while (q.size) {
      const [c, i] = q.pop();
      if (c > cost[i]) continue;
      if (goal(i)) { const path = []; for (let p = i; p >= 0; p = back[p]) path.push(p); return path; }
      const x = i % n, y = floor(i / n);
      for (const [a, b] of NEAR) {
        if (!inside(x + a, y + b)) continue;
        const j = id(x + a, y + b);
        if (border[j]) continue;
        const next = c + (road[j] ? 0.35 : 1) + abs(level[i] - level[j]) * 5 + (water[j] && !road[j] ? 7 : 0) + curl((x + a) / 4, (y + b) / 4, 0.5) ** 2 * wind;
        if (next < cost[j]) { cost[j] = next; back[j] = i; q.push(next, j); }
      }
    }
    return [];
  }
  const stamp = (i, w, fn) => { const x = i % n, y = floor(i / n), a = -floor((w - 1) / 2); for (let dy = a; dy < a + w; dy++) for (let dx = a; dx < a + w; dx++) if (inside(x + dx, y + dy) && !border[id(x + dx, y + dy)]) fn(id(x + dx, y + dy)); };
  for (let i = 0; i < count; i++) if (fromMid(i) < 2.3) { road[i] = soft[i] = 1; }
  const linked = [...buildings, ...camps, ...chests], pickRoad = random(seed, SALT.connect);
  for (const p of linked) if (pickRoad() < R.paths.amount / 100)
    for (const i of route(p, i => road[i], R.paths.bend / 100 * 14)) stamp(i, R.paths.width, j => { road[j] = 1; soft[j] = 1; });
  const ramp = random(seed, SALT.ramps);
  each((x, y, i) => { if (!water[i] && !border[i] && ramp() < R.terrain.ramps / 100 * 0.12 && NEAR.some(([a, b]) => inside(x + a, y + b) && abs(level[id(x + a, y + b)] - level[i]) === 1 && !water[id(x + a, y + b)])) stamp(i, 3, j => { if (!water[j]) soft[j] = 1; }); });

  // --- Tile corners. Slope = average of the levels around the corner
  const corners = new Float32Array(count * 4), H = R.terrain.step;
  const around = (cx, cy) => { let s = 0, k = 0; for (let y = cy - 2; y < cy + 2; y++) for (let x = cx - 2; x < cx + 2; x++) if (inside(x, y) && !border[id(x, y)]) { s += level[id(x, y)]; k++; } return k ? s / k * H : 0; };
  const land = i => water[i] && !road[i] && !soft[i] ? 0 : 1;
  function shape(i) {
    const x = i % n, y = floor(i / n);
    for (let c = 0; c < 4; c++) corners[i * 4 + c] = !land(i) ? -1.1 : soft[i] ? around(x + (c & 1), y + (c >> 1)) : level[i] * H;
  }
  for (let i = 0; i < count; i++) shape(i);

  // --- Where one can walk. Where not, a slope is dug
  const EDGE = { '1,0': [[1, 3], [0, 2]], '-1,0': [[0, 2], [1, 3]], '0,1': [[2, 3], [0, 1]], '0,-1': [[0, 1], [2, 3]] };
  const pass = (i, j, dir) => land(j) && !border[j] && EDGE[dir][0].every((c, k) => abs(corners[i * 4 + c] - corners[j * 4 + EDGE[dir][1][k]]) < 0.45);
  function flood(start, seen) {
    const stack = [start];
    seen[start] = 1;
    for (let k = 0; k < stack.length; k++) { const i = stack[k], x = i % n, y = floor(i / n); for (const d of NEAR) { const j = id(x + d[0], y + d[1]); if (inside(x + d[0], y + d[1]) && !seen[j] && pass(i, j, d)) { seen[j] = 1; stack.push(j); } } }
    return stack;
  }
  let reach;
  for (let turn = 0; turn < (map ? 1 : 6); turn++) {
    reach = new Uint8Array(count);
    flood(id(mid, mid), reach);
    const seen = reach.slice(), must = new Set(linked.map(p => id(...p))), cut = [];
    for (let i = 0; i < count; i++) if (!seen[i] && land(i) && !border[i]) { const part = flood(i, seen); if (part.length > 24 || part.some(j => must.has(j))) cut.push(part[0]); }
    if (!cut.length || map) break;
    const dug = new Set();
    for (const i of cut.slice(0, 30)) for (const j of route([i % n, floor(i / n)], k => reach[k], 0)) stamp(j, 2 + (turn > 1), k => dug.add(k));
    dug.forEach(j => { soft[j] = 1; shape(j); });
  }

  // --- Surroundings beyond the edge: the same noise continues, so the world carries on. Only to look at, one cannot get there
  const sorted = order.map(i => field[i]), rank = v => { let a = 0, b = sorted.length; while (a < b) { const m = a + b >> 1; if (sorted[m] < v) a = m + 1; else b = m; } return a / max(1, sorted.length); };
  const beyond = (x, y) => hypot(max(-x, x - n + 1, 0), max(-y, y - n + 1, 0)), known = new Map();
  const outside = edge === 'none' ? null : (x, y) => {   // computed in pairs of tiles
    x = floor(x / 2) * 2; y = floor(y / 2) * 2;
    const key = x * 4096 + y;
    if (!known.has(key)) {
      const d = beyond(x, y), wild = rag(x / 9, y / 9, 0.5);
      let up = 0;
      if (edge === 'water') { const k = (rank(hill(x / scale, y / scale, rough / 100 * 0.7)) - 0.4) / 0.6; up = d < 4 + wild * 9 || k < 0 ? -1 : floor(min(1, k) * (relief + 2)); }
      else up = relief + 1 + floor(min(7, d / 4) * (0.3 + wild));
      known.set(key, { h: up < 0 ? -1.1 : up * H, water: up < 0, biome: biomeAt(x, y), d });
    }
    return known.get(key);
  };

  // --- Things
  const objects = [], used = new Uint8Array(count), half = n / 2, put = (layer, kind, x, z, more) => objects.push({ layer, kind, x: x * TILE, z: z * TILE, rot: 0, scale: 1, ...more });
  const world = { seed: String(seed), rules: R, size: n, tile: TILE, level, water, border, road, soft, biome, biomes: names, corners, reach, objects, places: { buildings, camps, chests }, start: { x: (mid + 0.5 - half) * TILE, z: (mid + 0.5 - half) * TILE }, land };
  const tileAt = (x, z) => { const a = floor(x / TILE + half), b = floor(z / TILE + half); return inside(a, b) ? id(a, b) : -1; };
  world.heightAt = (x, z) => {
    const i = tileAt(x, z);
    if (i < 0) { const o = outside?.(floor(x / TILE + half), floor(z / TILE + half)); return o ? max(o.h, 0) : 0; }
    const u = x / TILE + half - i % n, v = z / TILE + half - floor(i / n), c = corners.subarray(i * 4, i * 4 + 4);
    return u + v < 1 ? c[0] + (c[1] - c[0]) * u + (c[2] - c[0]) * v : c[3] + (c[2] - c[3]) * (1 - u) + (c[1] - c[3]) * (1 - v);
  };
  world.walkable = (x, z) => { const i = tileAt(x, z); return i >= 0 && !!reach[i] && used[i] !== 1; };   // 1 = something solid stands there
  if (map) return world;
  world.outside = outside;

  // Buildings: parts from BUILDINGS, some are missing depending on how ruined it is
  buildings.forEach(([x, y], k) => {
    const r = random(seed, SALT.building, k), plan = BUILDINGS[r.pick(Object.keys(BUILDINGS))], turn = floor(r() * 4) * PI / 2, cx = x + 0.5 - half, cy = y + 0.5 - half;
    for (const [kind, px, pz, rot = 0] of plan) {
      const gone = r() < R.buildings.ruin / 100 * 0.7, dx = (px * Math.cos(turn) + pz * Math.sin(turn)) / TILE, dz = (pz * Math.cos(turn) - px * Math.sin(turn)) / TILE, i = tileAt((cx + dx) * TILE, (cy + dz) * TILE);
      if (i < 0 || !land(i) || border[i]) continue;
      if (gone && kind !== 'altar') { if (r() < 0.5) put('buildings', 'rubble', cx + dx, cy + dz, { rot: r() * 6 }); continue; }
      put('buildings', kind, cx + dx, cy + dz, { rot: rot + turn });
      if (KINDS[kind].solid) used[i] = 1;
    }
    stamp(id(x, y), 5, i => { used[i] ||= 2; });
  });
  const away = i => min(1, fromMid(i) / far);
  // Weights shifted by distance: the weak end of the list near the start, the strong end far away
  const shifted = (all, odds, force, d) => { const list = all.map((k, i) => [k, odds[k] ?? 0, i / max(1, all.length - 1)]).filter(x => x[1] > 0); return list.map(([k, w, s]) => [k, w * Math.exp((d - 0.5) * (s - 0.3) * 6 * force)]); };
  chests.forEach(([x, y], k) => {
    const r = random(seed, SALT.crate, k), i = id(x, y), list = shifted(Object.keys(CHESTS), R.crates.odds, R.crates.far / 100, away(i));
    if (!list.length || !reach[i] || used[i] === 1) return;
    put('crates', r.weighted(list), x + 0.5 - half, y + 0.5 - half, { rot: floor(r() * 8) * PI / 4 });
    used[i] = 1;
  });
  camps.forEach(([x, y], k) => {
    const r = random(seed, SALT.camp, k), list = shifted(Object.keys(ENEMIES), R.enemies.mix, R.enemies.far / 100, away(id(x, y)));
    if (!list.length || !reach[id(x, y)]) return;
    const main = r.weighted(list);
    if (used[id(x, y)] !== 1) { put('enemies', 'fire', x + 0.5 - half, y + 0.5 - half); used[id(x, y)] = 1; }
    for (let e = 0, t = 0; e < R.enemies.pack && t < 60; t++) {
      const a = r() * PI * 2, d = 1 + (r() + t / 60) * (1 + R.enemies.pack * 0.25), px = floor(x + 0.5 + Math.cos(a) * d), py = floor(y + 0.5 + Math.sin(a) * d);
      if (!inside(px, py) || !reach[id(px, py)] || used[id(px, py)] === 1 || used[id(px, py)] === 3) continue;
      put('enemies', r() < 0.7 ? main : r.weighted(list), px + 0.5 - half, py + 0.5 - half, { rot: Math.atan2(x - px, y - py) + (r() - 0.5) * 1.6, camp: k });
      used[id(px, py)] = 3;
      e++;
    }
  });
  // Nature: the biome says what and how much, groups multiply it, clustering makes groves and clearings
  const r = random(seed, SALT.objects), grove = noise(seed, SALT.groves), clump = R.objects.clump / 100;
  each((x, y, i) => {
    const thick = 1 + (max(0, grove(x / 6, y / 6, 0.5) - 0.42) * 7 - 1) * clump;
    for (const [kind, much] of BIOMES[names[biome[i]]].grow) {
      const def = KINDS[kind], want = much * R.objects[def.group] / 100 * (def.group === 'relics' ? 1 : thick), roll = r(), dx = r(), dy = r(), size = r(), rot = r() * PI * 2;
      if (roll >= want || !land(i) || road[i] || used[i] || border[i] && def.group !== 'trees' && def.group !== 'rocks') continue;
      if (def.solid) { if (fromMid(i) < 4) continue; used[i] = 1; }
      const w = def.solid ? 0.5 : 0.9;
      put('objects', kind, x + 0.5 - half + (dx - 0.5) * w, y + 0.5 - half + (dy - 0.5) * w, { rot, scale: 0.75 + size * 0.55 });
    }
  });
  // Trees and rocks in the surroundings, sparser with distance. The game does not have them in `objects`, nothing happens to them
  world.outer = [];
  if (outside) for (let y = -SCENERY; y < n + SCENERY; y++) for (let x = -SCENERY; x < n + SCENERY; x++) {
    if (inside(x, y) || r() > 0.75 - beyond(x, y) / SCENERY * 0.6) continue;
    const o = outside(x, y);
    if (o.water) continue;
    for (const [kind, much] of BIOMES[names[o.biome]].grow) {
      const def = KINDS[kind];
      if (!def.solid || def.group !== 'trees' && def.group !== 'rocks' || r() >= much * R.objects[def.group] / 100) continue;
      world.outer.push({ layer: 'objects', kind, x: (x + 0.5 - half) * TILE, y: o.h, z: (y + 0.5 - half) * TILE, rot: r() * PI * 2, scale: 0.85 + r() * 0.6 });
      break;
    }
  }
  for (const o of objects) o.y = world.heightAt(o.x, o.z);
  let dry = 0, ok = 0;
  for (let i = 0; i < count; i++) if (land(i) && !border[i]) { dry++; ok += reach[i]; }
  world.stats = { reach: ok / max(1, dry), chests: objects.filter(o => o.layer === 'crates').length, enemies: objects.filter(o => o.camp !== undefined).length };
  return world;
}

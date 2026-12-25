// The way to one place around everything that stands in between, for many who go there at once: one map for all of them.
// Maps to the last KEPT places stay, so several can go each to somewhere else, and a map grows only as far as somebody asks.
//   const flow = createFlow({ min: [-11, -11], max: [11, 11], solids: person.walls, radius: 0.3 });
//   flow.aim(player.x, player.z);  const [dx, dz] = flow.way(enemy.x, enemy.z);
// Seen from above, x and z in metres. solids = boxes { min, max } with x, y, z, those lower than `step` or higher than `head` are not in the way. Runs in Node
const { min, max, floor, ceil, hypot, SQRT2 } = Math, KEPT = 8;

export function createFlow({ min: lo, max: hi, cell = 0.35, radius = 0.3, solids = [], step = 0.25, head = 1.8 }) {
  const W = ceil((hi[0] - lo[0]) / cell), H = ceil((hi[1] - lo[1]) / cell), shut = new Uint8Array(W * H);
  const middle = i => [lo[0] + (i % W + 0.5) * cell, lo[1] + (floor(i / W) + 0.5) * cell];
  const cx = x => max(0, min(W - 1, floor((x - lo[0]) / cell))), cz = z => max(0, min(H - 1, floor((z - lo[1]) / cell)));
  // Only cells near a box are asked about it: a large map has ten thousands of cells and hundreds of boxes
  for (const b of solids) {
    if (b.max.y <= step || b.min.y >= head || b.max.x + radius < lo[0] || b.min.x - radius > hi[0] || b.max.z + radius < lo[1] || b.min.z - radius > hi[1]) continue;
    for (let j = cz(b.min.z - radius), last = cz(b.max.z + radius); j <= last; j++) for (let i = cx(b.min.x - radius), end = cx(b.max.x + radius); i <= end; i++) {
      const [x, z] = middle(j * W + i);
      if (hypot(max(b.min.x - x, 0, x - b.max.x), max(b.min.z - z, 0, z - b.max.z)) < radius) shut[j * W + i] = 1;
    }
  }
  const maps = [];   // the last asked one first. far = in cells, from its place, queue = cells to go on from by the whole part of how far they are, reached = everything nearer than that is final
  let goal = null, far = null, map = null;
  function mapTo(at) {
    const n = maps.findIndex(m => m.at === at);
    if (n >= 0) return maps.splice(n, 1)[0];
    const m = maps.length < KEPT ? { at, far: new Float32Array(W * H), queue: [[], [], []], reached: 0 } : maps.pop();
    m.at = at; m.reached = 0;
    m.far.fill(Infinity);
    for (const list of m.queue) list.length = 0;
    if (at >= 0) { m.far[at] = 0; m.queue[0].push(at); }
    return m;
  }
  // The map grows until it is sure how far this cell is.
  // Dijkstra with buckets: steps are 1 or 1.41, so whole numbers of cells are fine enough to sort by and nothing goes further than two buckets ahead
  function reach(cell) {
    const { queue } = map;
    while (far[cell] >= map.reached && (queue[0].length || queue[1].length || queue[2].length)) {
      const d = map.reached++, now = queue[d % 3];
      for (let n = 0; n < now.length; n++) {
        const i = now[n], here = far[i];
        if (here < d) continue;   // it was reached by a shorter way
        const x = i % W, z = (i - x) / W;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          const u = x + dx, v = z + dz, k = v * W + u;
          if (!(dx || dz) || u < 0 || v < 0 || u >= W || v >= H || shut[k] || dx && dz && (shut[z * W + u] || shut[v * W + x])) continue;   // not over a corner
          const e = here + (dx && dz ? SQRT2 : 1);
          if (e < far[k] - 1e-4) { far[k] = e; queue[floor(e) % 3].push(k); }
        }
      }
      now.length = 0;
    }
  }
  // The nearest open cell, for someone pressed to a wall
  function open(x, z) {
    const a = cx(x), b = cz(z);
    for (let r = 0; r < 5; r++) {
      let best = -1, d = Infinity;
      for (let j = max(0, b - r); j <= min(H - 1, b + r); j++) for (let i = max(0, a - r); i <= min(W - 1, a + r); i++) {
        const k = j * W + i, [mx, mz] = middle(k), e = hypot(mx - x, mz - z);
        if (!shut[k] && e < d) { best = k; d = e; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  const flow = {
    // Whether a body fits there
    free: (x, z) => x > lo[0] && x < hi[0] && z > lo[1] && z < hi[1] && !shut[cz(z) * W + cx(x)],
    // Whether one can go straight
    straight(x0, z0, x1, z1) {
      const n = ceil(hypot(x1 - x0, z1 - z0) / (cell * 0.5));
      for (let i = 1; i < n; i++) if (shut[cz(z0 + (z1 - z0) * i / n) * W + cx(x0 + (x1 - x0) * i / n)]) return false;
      return true;
    },
    // Where all of them go. Cheap when it is still the same cell
    aim(x, z) {
      goal = [x, z];
      const start = open(x, z);
      if (map?.at === start) return;
      maps.unshift(map = mapTo(start));
      far = map.far;
    },
    // How far it is along the way, metres
    distance(x, z) { const i = open(x, z); if (i < 0) return Infinity; if (!map) return 0; reach(i); return far[i] * cell; },
    // Direction of the next step, [0, 0] = there, or no way
    way(x, z) {
      if (!goal) return [0, 0];
      let tx = goal[0], tz = goal[1];
      if (!flow.straight(x, z, tx, tz)) {
        // A few cells ahead, as far as it goes straight, so that the way is not made of eighths of a circle
        let i = open(x, z), seen = i;
        if (i < 0) return [0, 0];
        reach(i);
        if (far[i] === Infinity) return [0, 0];
        for (let n = 0; n < 12; n++) {
          let next = i;
          const a = i % W, b = floor(i / W);
          for (let v = max(0, b - 1); v <= min(H - 1, b + 1); v++) for (let u = max(0, a - 1); u <= min(W - 1, a + 1); u++) { const k = v * W + u; if (far[k] < far[next] && !(u !== a && v !== b && (shut[b * W + u] || shut[v * W + a]))) next = k; }
          if (next === i) break;
          i = next;
          if (n && !flow.straight(x, z, ...middle(i))) break;
          seen = i;
        }
        [tx, tz] = middle(seen);
      }
      const d = hypot(tx - x, tz - z);
      return d < 1e-3 ? [0, 0] : [(tx - x) / d, (tz - z) / d];
    }
  };
  return flow;
}

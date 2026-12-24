// A limp figure: points joined by sticks that fall, hit the floor and boxes and drag each other. It knows nothing about pictures, see puppet.js. Runs in Node
//   const doll = createRagdoll({ points: [{ at: [x, y, z], r: 0.05, w: 1 }], sticks: [[0, 1]], limits: [[0, 2, shortest, longest]] }, { solids });
//   doll.push(1, [x, y, z]); doll.update(dt);
// sticks: [a, b, length (as it is at the start), radius of what is around its middle, so that a limb does not go through an edge]. tone: [[a, b, strength 0 to 1, seconds in which it is gone]]: muscles that still keep two points as far apart as they were
// Metres and seconds. r = radius of what is around the point, w = how easily it moves (1 / weight), v = its speed at the start
const STEP = 1 / 120, ROUNDS = 8, { min, max, hypot, sqrt } = Math;

// bend(points) = more rules of the figure, such as knees that bend only forward, runs in every round
export function createRagdoll({ points, sticks, limits = [], tone = [] }, { solids = [], floor = 0, gravity = 9.81, bend = () => {}, onHit = () => {} } = {}) {
  const P = points.map(({ at, r = 0.05, w = 1, v = [0, 0, 0] }) => ({ x: at[0], y: at[1], z: at[2], ox: at[0] - v[0] * STEP, oy: at[1] - v[1] * STEP, oz: at[2] - v[2] * STEP, r, w, quiet: 0 }));
  const between = (a, b) => hypot(P[a].x - P[b].x, P[a].y - P[b].y, P[a].z - P[b].z), S = sticks.map(([a, b, l, r = 0]) => ({ a, b, l: l ?? between(a, b), r, on: true })), M = tone.map(([a, b, k, fade]) => ({ a, b, k, fade, l: between(a, b) }));
  let left = 0, calm = 0, age = 0, time = 0, near = [];   // near = solids that it can touch now
  function pull(a, b, l) {
    let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const d = sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, k = (d - l) / d / (a.w + b.w);
    dx *= k; dy *= k; dz *= k;
    a.x += dx * a.w; a.y += dy * a.w; a.z += dz * a.w; b.x -= dx * b.w; b.y -= dy * b.w; b.z -= dz * b.w;
  }
  // A point against a surface with the normal n: out of it, and the surface brakes it
  function touch(p, i, nx, ny, nz, deep) {
    const vx = p.x - p.ox, vy = p.y - p.oy, vz = p.z - p.oz, into = -(vx * nx + vy * ny + vz * nz);
    p.x += nx * deep; p.y += ny * deep; p.z += nz * deep;
    if (into > 0 && into / STEP > 0.9 && p.quiet <= 0) { p.quiet = 0.18; onHit(i, into / STEP, [p.x, p.y, p.z]); }
    const k = 0.22;
    p.ox += (vx + nx * into) * k; p.oy += (vy + ny * into) * k; p.oz += (vz + nz * into) * k;
  }
  // The nearest way out of a box for a ball, null = it does not touch it
  function out(b, x, y, z, r) {
    const dx = x - max(b.min.x, min(x, b.max.x)), dy = y - max(b.min.y, min(y, b.max.y)), dz = z - max(b.min.z, min(z, b.max.z)), d = hypot(dx, dy, dz);
    if (d >= r) return null;
    if (d > 1e-6) return [dx / d, dy / d, dz / d, r - d];
    const [deep, ...n] = [[x - b.min.x, -1, 0, 0], [b.max.x - x, 1, 0, 0], [b.max.y - y, 0, 1, 0], [z - b.min.z, 0, 0, -1], [b.max.z - z, 0, 0, 1]].sort((a, b) => a[0] - b[0])[0];
    return [...n, deep + r];
  }
  function look() {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (const p of P) { x0 = min(x0, p.x); y0 = min(y0, p.y); z0 = min(z0, p.z); x1 = max(x1, p.x); y1 = max(y1, p.y); z1 = max(z1, p.z); }
    near = solids.filter(({ min: a, max: b }) => a.x < x1 + 0.9 && b.x > x0 - 0.9 && a.y < y1 + 0.9 && b.y > y0 - 0.9 && a.z < z1 + 0.9 && b.z > z0 - 0.9);
  }
  function step() {
    age += STEP; time += STEP;
    let most = 0;
    const keep = 0.998 - 0.05 * max(0, min(1, age - 1));   // after the fall it comes to rest instead of creeping
    for (const p of P) {
      const x = p.x, y = p.y, z = p.z, vx = (x - p.ox) * keep, vy = (y - p.oy) * keep, vz = (z - p.oz) * keep;
      most = max(most, vx * vx + vy * vy + vz * vz);
      p.x += vx; p.y += vy - gravity * STEP * STEP; p.z += vz;
      p.ox = x; p.oy = y; p.oz = z; p.quiet -= STEP;
    }
    for (const { a, b, k, fade, l } of M) { const s = k * max(0, 1 - time / fade); if (s > 0) { const d = between(a, b); pull(P[a], P[b], d + (l - d) * s); } }
    for (let n = 0; n < ROUNDS; n++) {
      for (const s of S) if (s.on) pull(P[s.a], P[s.b], s.l);
      for (const [a, b, lo, hi = Infinity] of limits) { const d = between(a, b); if (d < lo) pull(P[a], P[b], lo); else if (d > hi) pull(P[a], P[b], hi); }
      bend(P);
      if (near.length) for (const { a, b, r, on } of S) if (r && on) for (const box of near) {
        const p = P[a], q = P[b], o = out(box, (p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2, r);
        if (o) for (const e of [p, q]) { e.x += o[0] * o[3]; e.y += o[1] * o[3]; e.z += o[2] * o[3]; }
      }
      const last = n === ROUNDS - 1;
      P.forEach((p, i) => {
        for (const b of near) {
          const o = out(b, p.x, p.y, p.z, p.r);
          if (!o) continue;
          if (last) touch(p, i, ...o); else { p.x += o[0] * o[3]; p.y += o[1] * o[3]; p.z += o[2] * o[3]; }
        }
        if (p.y < floor + p.r) { if (last) touch(p, i, 0, 1, 0, floor + p.r - p.y); else p.y = floor + p.r; }
      });
    }
    calm = most < (0.14 * STEP) ** 2 ? calm + STEP : 0;
    if (calm > 0.4 || age > 9) doll.asleep = true;
  }
  const doll = {
    points: P, sticks: S, asleep: false,
    // Adds speed to one point, m/s. It wakes the figure up
    push(i, v) { const p = P[i]; p.ox -= v[0] * STEP; p.oy -= v[1] * STEP; p.oz -= v[2] * STEP; calm = 0; age = min(age, 0.4); doll.asleep = false; },
    update(dt) { if (doll.asleep) return; look(); for (left = min(left + dt, 0.1); left >= STEP && !doll.asleep; left -= STEP) step(); }
  };
  return doll;
}

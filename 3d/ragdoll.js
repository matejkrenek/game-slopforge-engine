// A limp figure: points joined by sticks that fall, hit the floor and boxes and drag each other. It knows nothing about pictures, see puppet.js. Runs in Node
//   const doll = createRagdoll({ points: [{ at: [x, y, z], r: 0.05, w: 1 }], sticks: [[0, 1]], limits: [[0, 2, shortest, longest]] }, { solids });
//   doll.push(1, [x, y, z]); doll.update(dt);
// Metres and seconds. r = radius of what is around the point, w = how easily it moves (1 / weight), v = its speed at the start
const STEP = 1 / 120, ROUNDS = 8, { min, max, hypot, sqrt } = Math;

// bend(points) = more rules of the figure, such as knees that bend only forward, runs in every round
export function createRagdoll({ points, sticks, limits = [] }, { solids = [], floor = 0, gravity = 9.81, bend = () => {}, onHit = () => {} } = {}) {
  const P = points.map(({ at, r = 0.05, w = 1, v = [0, 0, 0] }) => ({ x: at[0], y: at[1], z: at[2], ox: at[0] - v[0] * STEP, oy: at[1] - v[1] * STEP, oz: at[2] - v[2] * STEP, r, w, quiet: 0 }));
  const between = (a, b) => hypot(P[a].x - P[b].x, P[a].y - P[b].y, P[a].z - P[b].z), S = sticks.map(([a, b, l]) => ({ a, b, l: l ?? between(a, b), on: true }));
  let left = 0, calm = 0, age = 0;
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
  function step() {
    age += STEP;
    let most = 0;
    const keep = 0.998 - 0.05 * max(0, min(1, age - 1));   // after the fall it comes to rest instead of creeping
    for (const p of P) {
      const x = p.x, y = p.y, z = p.z, vx = (x - p.ox) * keep, vy = (y - p.oy) * keep, vz = (z - p.oz) * keep;
      most = max(most, vx * vx + vy * vy + vz * vz);
      p.x += vx; p.y += vy - gravity * STEP * STEP; p.z += vz;
      p.ox = x; p.oy = y; p.oz = z; p.quiet -= STEP;
    }
    for (let n = 0; n < ROUNDS; n++) {
      for (const s of S) if (s.on) pull(P[s.a], P[s.b], s.l);
      for (const [a, b, lo, hi = Infinity] of limits) { const d = between(a, b); if (d < lo) pull(P[a], P[b], lo); else if (d > hi) pull(P[a], P[b], hi); }
      bend(P);
      const last = n === ROUNDS - 1;
      P.forEach((p, i) => {
        for (const b of solids) {
          const nx = max(b.min.x, min(p.x, b.max.x)), ny = max(b.min.y, min(p.y, b.max.y)), nz = max(b.min.z, min(p.z, b.max.z)), dx = p.x - nx, dy = p.y - ny, dz = p.z - nz, d = hypot(dx, dy, dz);
          if (d >= p.r) continue;
          if (d > 1e-6) { if (last) touch(p, i, dx / d, dy / d, dz / d, p.r - d); else { p.x = nx + dx / d * p.r; p.y = ny + dy / d * p.r; p.z = nz + dz / d * p.r; } continue; }
          const out = [[p.x - b.min.x, -1, 0, 0], [b.max.x - p.x, 1, 0, 0], [b.max.y - p.y, 0, 1, 0], [p.z - b.min.z, 0, 0, -1], [b.max.z - p.z, 0, 0, 1]].sort((a, b) => a[0] - b[0])[0];
          touch(p, i, out[1], out[2], out[3], out[0] + p.r);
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
    update(dt) { if (doll.asleep) return; for (left = min(left + dt, 0.1); left >= STEP && !doll.asleep; left -= STEP) step(); }
  };
  return doll;
}

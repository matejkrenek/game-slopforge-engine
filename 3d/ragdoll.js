// A limp figure: points joined by sticks that fall, hit the floor and boxes and drag each other. It knows nothing about pictures, see puppet.js. Runs in Node
//   const doll = createRagdoll({ points: [{ at: [x, y, z], r: 0.05, w: 1 }], sticks: [[0, 1]], limits: [[0, 2, shortest, longest]] }, { solids });
//   doll.push(1, [x, y, z]); doll.update(dt);
// sticks: [a, b, length (as it is at the start), radius of what is around its middle, so that a limb does not go through an edge]. tone: [[a, b, strength 0 to 1, seconds in which it is gone]]: muscles that still keep two points as far apart as they were
// stiff: [[points around one joint, rate, rate at the start, seconds in which the start is gone, hold]]: rate, 1/s = how fast these points stop moving against each other, as a joint with flesh around it does; hold, m/s2 = what the joint withstands without moving at all, so that a limb stays as it fell. Falling and tumbling as a whole is not braked
// Metres and seconds. r = radius of what is around the point, w = how easily it moves (1 / weight), v = its speed at the start
const STEP = 1 / 360, ROUNDS = 3, GRIP = 0.05, STOP = 0.95, FAST = 9 * STEP, { min, max, hypot, sqrt, exp } = Math;   // STOP = how softly joints reach their limits: 1 = they are only put back, 0 = they bounce

// bend(points) = more rules of the figure, such as knees that bend only forward, runs in every round
export function createRagdoll({ points, sticks, limits = [], tone = [], stiff = [] }, { solids = [], floor = 0, gravity = 9.81, bend = () => {}, onHit = () => {} } = {}) {
  const P = points.map(({ at, r = 0.05, w = 1, v = [0, 0, 0] }) => ({ x: at[0], y: at[1], z: at[2], ox: at[0] - v[0] * STEP, oy: at[1] - v[1] * STEP, oz: at[2] - v[2] * STEP, r, w, quiet: 0 }));
  const between = (a, b) => hypot(P[a].x - P[b].x, P[a].y - P[b].y, P[a].z - P[b].z), S = sticks.map(([a, b, l, r = 0]) => ({ a, b, l: l ?? between(a, b), r, on: true })), M = tone.map(([a, b, k, fade]) => ({ a, b, k, fade, l: between(a, b) })), G = stiff.map(([of, rate, first = rate, fade = 1, hold = 0]) => ({ of: of.map(i => P[i]), rate, first, fade, hold }));
  const L = limits.map(([a, b, lo, hi = Infinity]) => ({ a, b, lo, hi, now: min(lo, between(a, b)) }));   // one that starts more folded opens only by itself, it never lifts the body
  let left = 0, calm = 0, age = 0, time = 0, near = [], ease = 1, had = Infinity;   // ease = how strongly joints are put back to their limits, had = energy after the last step, near = solids that it can touch now
  function pull(a, b, l) {
    let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const d = sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, k = (d - l) / d / (a.w + b.w);
    dx *= k; dy *= k; dz *= k;
    a.x += dx * a.w; a.y += dy * a.w; a.z += dz * a.w; b.x -= dx * b.w; b.y -= dy * b.w; b.z -= dz * b.w;
  }
  // Takes away a share of every movement that is not the one of a solid body: joints do not swing freely
  function settle({ of, rate, first, fade, hold }) {
    let k = 1 - exp(-STEP * (rate + (first - rate) * max(0, 1 - time / fade)));
    let all = 0, x = 0, y = 0, z = 0, vx = 0, vy = 0, vz = 0;
    for (const p of of) { const m = 1 / p.w; all += m; x += p.x * m; y += p.y * m; z += p.z * m; vx += (p.x - p.ox) * m; vy += (p.y - p.oy) * m; vz += (p.z - p.oz) * m; }
    x /= all; y /= all; z /= all; vx /= all; vy /= all; vz /= all;
    let lx = 0, ly = 0, lz = 0, xx = 1e-6, yy = 1e-6, zz = 1e-6, xy = 0, xz = 0, yz = 0;   // how much it turns and how heavy it is to turn
    for (const p of of) {
      const m = 1 / p.w, a = p.x - x, b = p.y - y, c = p.z - z, u = p.x - p.ox - vx, v = p.y - p.oy - vy, w = p.z - p.oz - vz;
      lx += m * (b * w - c * v); ly += m * (c * u - a * w); lz += m * (a * v - b * u);
      xx += m * (b * b + c * c); yy += m * (a * a + c * c); zz += m * (a * a + b * b); xy -= m * a * b; xz -= m * a * c; yz -= m * b * c;
    }
    const A = yy * zz - yz * yz, B = xz * yz - xy * zz, C = xy * yz - xz * yy, D = xx * zz - xz * xz, E = xy * xz - xx * yz, F = xx * yy - xy * xy, det = xx * A + xy * B + xz * C;
    if (!(det > 1e-12)) return;
    const wx = (A * lx + B * ly + C * lz) / det, wy = (B * lx + D * ly + E * lz) / det, wz = (C * lx + E * ly + F * lz) / det;
    if (hold) {
      let sum = 0;
      for (const p of of) { const a = p.x - x, b = p.y - y, c = p.z - z; sum += ((p.x - p.ox - vx - (wy * c - wz * b)) ** 2 + (p.y - p.oy - vy - (wz * a - wx * c)) ** 2 + (p.z - p.oz - vz - (wx * b - wy * a)) ** 2) / p.w; }
      k = min(1, k + hold * STEP * STEP / (sqrt(sum / all) || 1));
    }
    for (const p of of) {
      const a = p.x - x, b = p.y - y, c = p.z - z;
      p.ox += (p.x - p.ox - vx - (wy * c - wz * b)) * k; p.oy += (p.y - p.oy - vy - (wz * a - wx * c)) * k; p.oz += (p.z - p.oz - vz - (wx * b - wy * a)) * k;
    }
  }
  // A point against a surface with the normal n: out of it, and the surface brakes it
  function touch(p, i, nx, ny, nz, deep, quiet = false) {
    const vx = p.x - p.ox, vy = p.y - p.oy, vz = p.z - p.oz, into = -(vx * nx + vy * ny + vz * nz);
    p.x += nx * deep; p.y += ny * deep; p.z += nz * deep;
    if (!quiet && into > 0 && into / STEP > 0.9 && p.quiet <= 0) { p.quiet = 0.18; onHit(i, into / STEP, [p.x, p.y, p.z]); }
    const extra = max(0, deep - max(0, into)), k = GRIP;   // one that was deep inside is put out, not shot out
    p.ox += nx * extra; p.oy += ny * extra; p.oz += nz * extra;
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
    for (const g of G) settle(g);
    for (const l of L) if (l.now < l.lo) l.now = min(l.lo, max(l.now, between(l.a, l.b)));
    const keep = 0.9993 - 0.017 * max(0, min(1, age - 1)) - 0.06 * max(0, min(1, age - 2.2));   // after the fall it comes to rest instead of creeping
    for (const p of P) {
      const x = p.x, y = p.y, z = p.z, k = keep * min(1, FAST / (hypot(x - p.ox, y - p.oy, z - p.oz) || 1)), vx = (x - p.ox) * k, vy = (y - p.oy) * k, vz = (z - p.oz) * k;
      most = max(most, vx * vx + vy * vy + vz * vz);
      p.x += vx; p.y += vy - gravity * STEP * STEP; p.z += vz;
      p.ox = x; p.oy = y; p.oz = z; p.quiet -= STEP;
    }
    for (const { a, b, k, fade, l } of M) { const s = 1 - (1 - k * max(0, 1 - time / fade)) ** (STEP * 120); if (s > 0) { const d = between(a, b); pull(P[a], P[b], d + (l - d) * s); } }
    for (let n = 0; n < ROUNDS; n++) {
      for (const s of S) if (s.on) pull(P[s.a], P[s.b], s.l);
      for (const p of P) { p.bx = p.x; p.by = p.y; p.bz = p.z; }
      for (const { a, b, now, hi } of L) { const d = between(a, b); if (d < now) pull(P[a], P[b], now); else if (d > hi) pull(P[a], P[b], hi); }
      if (ease < 1) for (const p of P) { p.cx = p.x; p.cy = p.y; p.cz = p.z; }
      bend(P);
      if (ease < 1) for (const p of P) { p.x = p.cx + (p.x - p.cx) * ease; p.y = p.cy + (p.y - p.cy) * ease; p.z = p.cz + (p.z - p.cz) * ease; }
      for (const p of P) { p.ox += (p.x - p.bx) * STOP; p.oy += (p.y - p.by) * STOP; p.oz += (p.z - p.bz) * STOP; }
      if (near.length) for (const { a, b, r, on } of S) if (r && on) for (const box of near) {
        const p = P[a], q = P[b], o = out(box, (p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2, r);
        if (o) for (const e of [p, q]) touch(e, 0, ...o, true);
      }
      P.forEach((p, i) => {
        for (const b of near) {
          const o = out(b, p.x, p.y, p.z, p.r);
          if (!o) continue;
          touch(p, i, ...o);
        }
        if (p.y < floor + p.r) touch(p, i, 0, 1, 0, floor + p.r - p.y);
      });
    }
    // The dead have no strength: limits that would lift the body or make it faster give way
    let have = 0;
    for (const p of P) have += (((p.x - p.ox) ** 2 + (p.y - p.oy) ** 2 + (p.z - p.oz) ** 2) / 2 + gravity * STEP * STEP * p.y) / p.w;
    ease = have > had ? max(0.12, ease - 0.25) : min(1, ease + 0.04); had = have;
    calm = most < (0.14 * STEP) ** 2 ? calm + STEP : 0;
    if (calm > 0.4 || age > 9) doll.asleep = true;
  }
  const doll = {
    points: P, sticks: S, asleep: false,
    // Adds speed to one point, m/s. It wakes the figure up
    push(i, v) { const p = P[i]; p.ox -= v[0] * STEP; p.oy -= v[1] * STEP; p.oz -= v[2] * STEP; calm = 0; had = Infinity; age = min(age, 0.4); doll.asleep = false; },
    update(dt) { if (doll.asleep) return; look(); for (left = min(left + dt, 0.1); left >= STEP && !doll.asleep; left -= STEP) step(); }
  };
  return doll;
}

// A figure on its feet that gives way where it is struck: the same points and sticks as in ragdoll.js, but muscles pull every point back to where the animation wants it. It knows nothing about pictures, see puppet.js. Runs in Node
//   const flinch = createFlinch({ points: [{ w: 1, hold: 90 }], sticks: [[0, 1]], feet: [[heel, toe], [heel, toe]], hips: [0, 1] });
//   flinch.push(1, [x, y, z]); if (flinch.update(dt, targets)) ... flinch.offsets[1] = how far the point is from targets[1]
// w = how easily a point moves (1 / weight), 0 = it stands on the ground. hold = strength of the muscle, 1/s2. Metres and seconds
// Whoever is thrown out of balance takes a step after it and later comes back, only with `steps` in update()
const STEP = 1 / 240, ROUNDS = 5, EASE = 0.85, FAR = 0.45, QUICK = 9, STRIDE = 0.2, LIFT = 0.055, WAIT = 0.5, { min, max, hypot, sqrt, sin, PI } = Math;

export function createFlinch({ points, sticks, feet = [], hips = [] }) {
  const P = points.map(({ w = 1, hold = 90 }) => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w, hold })), was = P.map(() => ({ x: 0, y: 0, z: 0 }));
  const F = feet.map(list => ({ list, x: 0, y: 0, z: 0, step: null })), long = sticks.map(() => 0);
  let left = 0, weak = 0, awake = false, calm = 0, still = 0;

  function go(foot, x, z) { const far = min(1, 0.34 / (hypot(x, z) || 1)); foot.step = { t: 0, x0: foot.x, z0: foot.z, x: x * far, z: z * far }; still = 0; }
  // Feet: at most one is in the air
  function walk(steps) {
    still += STEP;
    for (const f of F) if (f.step) {
      const s = f.step, k = min(1, (s.t += STEP) / STRIDE), soft = k * k * (3 - 2 * k);
      f.x = s.x0 + (s.x - s.x0) * soft; f.z = s.z0 + (s.z - s.z0) * soft; f.y = sin(PI * k) * LIFT;
      if (k === 1) { f.step = null; f.y = 0; }
    }
    if (F.length < 2 || F.some(f => f.step)) return;
    const [a, b] = F, mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    if (!steps) { for (const f of F) { f.x *= 0.965; f.z *= 0.965; } return; }
    // Where the hips will be in a moment
    let x = 0, z = 0;
    for (const i of hips) { x += (P[i].x + P[i].vx * 0.13) / hips.length; z += (P[i].z + P[i].vz * 0.13) / hips.length; }
    const dx = x - mid.x, dz = z - mid.z, off = hypot(dx, dz);
    if (off > 0.075) { const f = a.x * dx + a.z * dz <= b.x * dx + b.z * dz ? a : b; go(f, mid.x + dx * 2.1, mid.z + dz * 2.1); return; }
    if (still > WAIT) for (const f of F) if (hypot(f.x, f.z) > 0.01) { go(f, 0, 0); still = WAIT * 0.7; return; }
  }
  function step(T, steps) {
    walk(steps);
    weak = max(0, weak - STEP / 0.3);
    let ax = 0, az = 0;
    for (const f of F) { ax += f.x / F.length; az += f.z / F.length; }
    P.forEach((p, i) => {
      Object.assign(was[i], { x: p.x, y: p.y, z: p.z });
      if (!p.w) return;
      const hold = p.hold * (1 - 0.65 * weak), c = 2 * EASE * sqrt(hold), v = hypot(p.vx, p.vy, p.vz), k = v > QUICK ? QUICK / v : 1;
      p.vx = p.vx * k - (hold * (p.x - ax) + c * p.vx) * STEP; p.vy = p.vy * k - (hold * p.y + c * p.vy) * STEP; p.vz = p.vz * k - (hold * (p.z - az) + c * p.vz) * STEP;
      p.x += p.vx * STEP; p.y += p.vy * STEP; p.z += p.vz * STEP;
    });
    for (const f of F) for (const i of f.list) { P[i].x = f.x; P[i].y = f.y; P[i].z = f.z; }
    for (let n = 0; n < ROUNDS; n++) sticks.forEach(([i, j], s) => {
      const a = P[i], b = P[j], w = a.w + b.w;
      if (!w) return;
      const dx = T[j].x + b.x - T[i].x - a.x, dy = T[j].y + b.y - T[i].y - a.y, dz = T[j].z + b.z - T[i].z - a.z, d = sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, k = (d - long[s]) / d / w;
      a.x += dx * k * a.w; a.y += dy * k * a.w; a.z += dz * k * a.w; b.x -= dx * k * b.w; b.y -= dy * k * b.w; b.z -= dz * k * b.w;
    });
    let most = 0;
    P.forEach((p, i) => {
      const d = hypot(p.x, p.y, p.z), k = d > FAR ? FAR / d : 1, o = was[i];
      p.x *= k; p.y *= k; p.z *= k;
      p.vx = (p.x - o.x) / STEP; p.vy = (p.y - o.y) / STEP; p.vz = (p.z - o.z) / STEP;
      most = max(most, d, hypot(p.vx, p.vy, p.vz) * 0.1);
    });
    calm = most < 0.0015 && F.every(f => !f.step) ? calm + STEP : 0;
    if (calm > 0.05) flinch.clear();
  }
  const flinch = {
    offsets: P,
    get awake() { return awake; },
    // Adds speed to one point, m/s
    push(i, [x, y, z]) { const p = P[i]; if (!p.w) return; p.vx += x; p.vy += y; p.vz += z; calm = 0; awake = true; },
    // Muscles lose their hold for a moment, 0 to 1
    weaken(k) { weak = min(1, max(weak, k)); },
    // A foot is thrown aside, metres
    sweep(foot, x, z) { if (F[foot] && F.every(f => !f.step)) { go(F[foot], F[foot].x + x, F[foot].z + z); calm = 0; awake = true; } },
    // targets = where the points should be now, [{ x, y, z }]. false = nothing is going on
    update(dt, targets, steps = false) {
      if (!awake) return false;
      sticks.forEach(([i, j], s) => { const a = targets[i], b = targets[j]; long[s] = hypot(a.x - b.x, a.y - b.y, a.z - b.z); });
      for (left = min(left + dt, 0.1); left >= STEP && awake; left -= STEP) step(targets, steps);
      return awake;
    },
    clear() {
      awake = false; weak = left = calm = still = 0;
      for (const p of P) p.x = p.y = p.z = p.vx = p.vy = p.vz = 0;
      for (const f of F) { f.x = f.y = f.z = 0; f.step = null; }
    }
  };
  return flinch;
}

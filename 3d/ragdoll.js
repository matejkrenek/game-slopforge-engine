// A limp figure: stiff bodies on joints that fall, hit the floor and boxes, lie on each other and drag each other. It knows nothing about pictures, see puppet.js. Only numbers, no three.js, runs in Node
//   const doll = createRagdoll({ bodies: [{ at: { x, y, z }, turn: { x, y, z, w }, mass: 8, middle: [x, y, z], heavy: [across, along], balls: [[x, y, z, r]], rods: [[x, y, z, x, y, z, r]] }], joints: [{ name: 'knee', side: 1, of: 0, to: 1, at: [x, y, z] }], apart: [[0, 2]] }, { solids });
//   doll.push(1, [x, y, z], place); doll.update(dt);
// A body never bends or stretches. `at` = where its own zero is, which is also the joint it hangs on, `middle` = its centre of mass from there, `heavy` = kg m2 it is hard to turn across and along its Y, `v` and `spin` = m/s of the middle and rad/s at the start
// balls = what of it hits the floor and boxes, rods = what other bodies cannot go through, both from its zero. apart = pairs of bodies that are solid for each other
// joints, those nearer to the first body first: `to` hangs with its zero on the place `at` of the body `of` and turns there only as far as the joint `name` of a human goes, see joints.js. `rate`, 1/s = how fast it stops moving as flesh does, `first` = the same while muscles still hold, gone in `fade` s,
// `hold`, rad/s2 = what the joint withstands without moving at all, so that a limb stays as it fell. Falling and tumbling as a whole is not braked
// How it works: in each short step all joints are solved at once and exactly (they form a tree, so that is cheap), as if the figure was one mechanism. What must not go further (ends of joints, ground, other limbs) is a push that the whole mechanism feels,
// so a body that lands on its own leg stops, instead of the leg giving way. Pushes only stop, they never throw: nothing springs back, and what is put right in place (a second, separate round) gives no speed
import { limit } from './joints.js';

const STEP = 1 / 360, MEND = 0.25, FAST = 11, SPIN = 45, WHIP = 16, OUT = 0.7, BACK = 5, GRIP = 0.75, NEAR = 0.006, RIGHT = 0.35, ROUNDS = 14, SLOW = 1.5, { min, max, hypot, sqrt, exp, abs } = Math;   // s of the longest step, s in which a joint that began somewhere else is in its place, m/s and rad/s at most, rad/s a joint bends at most, m/s and rad/s with which what was wrong at the start is put right, friction, m from which a touch counts, share of what is wrong that a step puts right, rounds in which pushes agree with each other, m/s of the fastest part under which steps may be twice as long

export function createRagdoll({ bodies, joints = [], apart = [] }, { solids = [], floor = 0, gravity = 9.81, onHit = () => {} } = {}) {
  const B = bodies.map(({ at, turn, mass = 1, middle = [0, 0, 0], heavy = [mass * 0.01, mass * 0.01], balls = [], rods = [], v = [0, 0, 0], spin = [0, 0, 0] }, n) => {
    const from = ([x, y, z]) => [x - middle[0], y - middle[1], z - middle[2]];
    return { n, x: 0, y: 0, z: 0, q: { x: turn.x, y: turn.y, z: turn.z, w: turn.w }, vx: v[0], vy: v[1], vz: v[2], wx: spin[0], wy: spin[1], wz: spin[2], m: 1 / mass, i: 1 / heavy[0], j: 1 / heavy[1], zero: from([0, 0, 0]), at, ax: 0, ay: 1, az: 0, mass, hangs: [],
      balls: balls.map(([x, y, z, r]) => ({ of: from([x, y, z]), r, quiet: 0, slack: Infinity, push: 0, step: -9, h: 1 })), rods: rods.map(([a, b, c, d, e, f, r]) => ({ a: from([a, b, c]), b: from([d, e, f]), r, p: [0, 0, 0], d: [0, 0, 0] })), far: 0 };
  });
  const t = [0, 0, 0];
  const rot = (to, q, x, y, z) => { const a = 2 * (q.y * z - q.z * y), b = 2 * (q.z * x - q.x * z), c = 2 * (q.x * y - q.y * x); to[0] = x + q.w * a + q.y * c - q.z * b; to[1] = y + q.w * b + q.z * a - q.x * c; to[2] = z + q.w * c + q.x * b - q.y * a; return to; };
  for (const b of B) {
    rot(t, b.q, ...b.zero); b.x = b.at.x - t[0]; b.y = b.at.y - t[1]; b.z = b.at.z - t[2]; delete b.at;
    b.far = max(0, ...b.rods.map(({ a, b, r }) => max(hypot(...a), hypot(...b)) + r)); axis(b);
  }
  const J = joints.map(({ name, side = 1, of, to, at, rate = 3, first = rate, fade = 1, hold = 0 }) => ({ name, side, a: B[of], b: B[to], at: at.map((x, i) => x + B[of].zero[i]), rate, first, fade, hold, on: true, slack: Infinity, gap: [0, 0, 0], ra: [0, 0, 0], rb: [0, 0, 0], off: [0, 0, 0] }));
  for (const { a, b, at, gap } of J) { rot(t, b.q, ...b.zero); const { x, y, z, w } = a.q; rot(gap, { x: -x, y: -y, z: -z, w }, b.x + t[0] - a.x, b.y + t[1] - a.y, b.z + t[2] - a.z); for (let i = 0; i < 3; i++) gap[i] -= at[i]; }
  const pairs = apart.flatMap(([a, b]) => B[a].rods.flatMap(p => B[b].rods.map(q => ({ a: B[a], b: B[b], p, q, slack: Infinity, near: true, push: 0, step: -9, h: 1 })))), child = { x: 0, y: 0, z: 0, w: 1 };
  let calm = 0, age = 0, time = 0, near = [], h = STEP, steps = 0, touching = 0, fast = FAST;

  function axis(b) { const { x, y, z, w } = b.q; b.ax = 2 * (x * y - w * z); b.ay = 1 - 2 * (x * x + z * z); b.az = 2 * (y * z + w * x); }   // its Y in the world
  function spun(q, x, y, z) {   // turned by a small angle
    const a = q.x, b = q.y, c = q.z, d = q.w;
    q.x += 0.5 * (x * d + y * c - z * b); q.y += 0.5 * (y * d + z * a - x * c); q.z += 0.5 * (z * d + x * b - y * a); q.w -= 0.5 * (x * a + y * b + z * c);
    const k = 1 / sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w); q.x *= k; q.y *= k; q.z *= k; q.w *= k;
  }
  // How easily it turns about (x, y, z)
  const eased = (b, x, y, z) => { const d = x * b.ax + y * b.ay + z * b.az; return b.i * (x * x + y * y + z * z) + (b.j - b.i) * d * d; };

  // --- The joints as one system: L is its triangle in blocks of 3 x 3, the ends of the limbs first, so hardly any block is not zero. `below[e]` = blocks under the one on the diagonal
  const N = J.length, L = new Float64Array(N * N * 9), below = [], order = J.map((_, e) => J[N - 1 - e]), shared = [];
  order.forEach((j, e) => { j.e = e; j.a.hangs.push(j); j.b.hangs.push(j); });
  {
    const links = order.map(j => new Set([...j.a.hangs, ...j.b.hangs].map(k => k.e).filter(k => k > j.e)));
    links.forEach((set, e) => { below[e] = Int32Array.from([...set].sort((a, b) => a - b)); for (const k of below[e]) for (const l of below[e]) if (l > k) links[k].add(l); });
    for (const b of B) for (const j of b.hangs) for (const k of b.hangs) if (k.e >= j.e) shared.push({ b, j, k, to: (N * k.e + j.e) * 9, r: j.a === b ? j.ra : j.rb, s: k.a === b ? k.ra : k.rb, sign: (j.a === b) === (k.a === b) ? 1 : -1 });
  }
  function build() {
    const g = max(0, 1 - time / MEND);
    for (const { a, b, at, gap, ra, rb, off } of J) {
      rot(ra, a.q, at[0] + gap[0] * g, at[1] + gap[1] * g, at[2] + gap[2] * g); rot(rb, b.q, b.zero[0], b.zero[1], b.zero[2]);
      off[0] = b.x + rb[0] - a.x - ra[0]; off[1] = b.y + rb[1] - a.y - ra[1]; off[2] = b.z + rb[2] - a.z - ra[2];
    }
    L.fill(0);
    for (const { b, j, k, to, r, s, sign } of shared) {   // what a push at the place r of the body does to its place s
      if (!j.on || !k.on) continue;
      const m = b.m, i = b.i, d = b.j - i, rx = r[0], ry = r[1], rz = r[2], sx = s[0], sy = s[1], sz = s[2], u = ry * b.az - rz * b.ay, v = rz * b.ax - rx * b.az, w = rx * b.ay - ry * b.ax, p = sy * b.az - sz * b.ay, q = sz * b.ax - sx * b.az, o = sx * b.ay - sy * b.ax, dot = m + i * (rx * sx + ry * sy + rz * sz);
      L[to] += sign * (dot - i * rx * sx + d * p * u); L[to + 1] += sign * (d * p * v - i * rx * sy); L[to + 2] += sign * (d * p * w - i * rx * sz);
      L[to + 3] += sign * (d * q * u - i * ry * sx); L[to + 4] += sign * (dot - i * ry * sy + d * q * v); L[to + 5] += sign * (d * q * w - i * ry * sz);
      L[to + 6] += sign * (d * o * u - i * rz * sx); L[to + 7] += sign * (d * o * v - i * rz * sy); L[to + 8] += sign * (dot - i * rz * sz + d * o * w);
    }
    for (let e = 0; e < N; e++) {
      const D = (N * e + e) * 9;
      if (!order[e].on) { L[D] = L[D + 4] = L[D + 8] = 1; continue; }
      // The block on the diagonal becomes its triangle turned inside out
      const a = 1 / sqrt(L[D]), l1 = L[D + 3] * a, l2 = L[D + 6] * a, c = 1 / sqrt(L[D + 4] - l1 * l1), l3 = (L[D + 7] - l2 * l1) * c, f = 1 / sqrt(L[D + 8] - l2 * l2 - l3 * l3);
      L[D] = a; L[D + 1] = L[D + 2] = L[D + 5] = 0; L[D + 3] = -l1 * a * c; L[D + 4] = c; L[D + 6] = (l1 * l3 * c - l2) * a * f; L[D + 7] = -l3 * c * f; L[D + 8] = f;
      const b0 = L[D], b3 = L[D + 3], b4 = L[D + 4], b6 = L[D + 6], b7 = L[D + 7], b8 = L[D + 8], under = below[e];
      for (const k of under) for (let r = 0, o = (N * k + e) * 9; r < 3; r++, o += 3) { const x = L[o], y = L[o + 1], z = L[o + 2]; L[o] = x * b0; L[o + 1] = x * b3 + y * b4; L[o + 2] = x * b6 + y * b7 + z * b8; }
      for (let i = 0; i < under.length; i++) for (let n = 0; n <= i; n++) {
        const o = (N * under[i] + e) * 9, p = (N * under[n] + e) * 9, to = (N * under[i] + under[n]) * 9;
        for (let r = 0; r < 9; r += 3) { const x = L[o + r], y = L[o + r + 1], z = L[o + r + 2]; L[to + r] -= x * L[p] + y * L[p + 1] + z * L[p + 2]; L[to + r + 1] -= x * L[p + 3] + y * L[p + 4] + z * L[p + 5]; L[to + r + 2] -= x * L[p + 6] + y * L[p + 7] + z * L[p + 8]; }
      }
    }
  }
  // First half of a solution, in place in v from `o`, and the other one
  function down(v, o, from = 0) {
    for (let e = from; e < N; e++) {
      const i = o + e * 3, x = v[i], y = v[i + 1], z = v[i + 2];
      if (!x && !y && !z) continue;
      const D = (N * e + e) * 9, a = v[i] = L[D] * x, b = v[i + 1] = L[D + 3] * x + L[D + 4] * y, c = v[i + 2] = L[D + 6] * x + L[D + 7] * y + L[D + 8] * z;
      for (const k of below[e]) { const p = (N * k + e) * 9, q = o + k * 3; v[q] -= L[p] * a + L[p + 1] * b + L[p + 2] * c; v[q + 1] -= L[p + 3] * a + L[p + 4] * b + L[p + 5] * c; v[q + 2] -= L[p + 6] * a + L[p + 7] * b + L[p + 8] * c; }
    }
  }
  function up(v) {
    for (let e = N; e--;) {
      const i = e * 3; let x = v[i], y = v[i + 1], z = v[i + 2];
      for (const k of below[e]) { const p = (N * k + e) * 9, q = k * 3, a = v[q], b = v[q + 1], c = v[q + 2]; x -= L[p] * a + L[p + 3] * b + L[p + 6] * c; y -= L[p + 1] * a + L[p + 4] * b + L[p + 7] * c; z -= L[p + 2] * a + L[p + 5] * b + L[p + 8] * c; }
      const D = (N * e + e) * 9; v[i] = L[D] * x + L[D + 3] * y + L[D + 6] * z; v[i + 1] = L[D + 4] * y + L[D + 7] * z; v[i + 2] = L[D + 8] * z;
    }
  }

  // --- Rules that only push: each is a row with one or two bodies, for each the way it pushes (3 numbers) and turns (3), then what that does to them
  const W = 3 * N, rows = [];
  let count = 0, Y = new Float64Array(64 * W), A = new Float64Array(64 * 64), speed = new Float64Array(64), push = new Float64Array(64);   // speed = how fast every row goes where it must not, push = how much it pushes against that
  function row(a, b, off, holds = -1, last = null) {   // last = what remembers how much it pushed a step ago, a good guess for now. off = m or rad it is wrong, less than zero = how far it still may go. holds = friction of that row
    if (count === rows.length) rows.push({ a: null, b: null, off: 0, holds: -1, last: 0, to: null, own: 0, first: 0, j: new Float64Array(12), m: new Float64Array(12) });
    if (count * W + W > Y.length) { const y = new Float64Array(Y.length * 2); y.set(Y); Y = y; speed = new Float64Array(speed.length * 2); push = new Float64Array(push.length * 2); }
    const it = rows[count++]; it.a = a; it.b = b; it.off = off; it.holds = holds; it.last = last && last.step === steps - 1 ? last.push * h / last.h : 0; it.to = last; return it;
  }
  function way(it, o, sign, r, x, y, z) { const { j } = it; j[o] = sign * x; j[o + 1] = sign * y; j[o + 2] = sign * z; j[o + 3] = sign * (r[1] * z - r[2] * y); j[o + 4] = sign * (r[2] * x - r[0] * z); j[o + 5] = sign * (r[0] * y - r[1] * x); }
  function turns(it, o, sign, x, y, z) { const { j } = it; j[o] = j[o + 1] = j[o + 2] = 0; j[o + 3] = sign * x; j[o + 4] = sign * y; j[o + 5] = sign * z; }
  function weigh(b, j, m, o) {
    const x = j[o + 3], y = j[o + 4], z = j[o + 5], d = (b.j - b.i) * (x * b.ax + y * b.ay + z * b.az);
    m[o] = j[o] * b.m; m[o + 1] = j[o + 1] * b.m; m[o + 2] = j[o + 2] * b.m; m[o + 3] = b.i * x + d * b.ax; m[o + 4] = b.i * y + d * b.ay; m[o + 5] = b.i * z + d * b.az;
  }
  const six = (a, i, b, j) => a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2] + a[i + 3] * b[j + 3] + a[i + 4] * b[j + 4] + a[i + 5] * b[j + 5];
  const goes = (b, j, o) => j[o] * b.vx + j[o + 1] * b.vy + j[o + 2] * b.vz + j[o + 3] * b.wx + j[o + 4] * b.wy + j[o + 5] * b.wz;

  function hinder(j) {
    const over = bent(j, null);
    j.slack = max(0, min(j.slack, over) - BACK * h);   // a blow or a move may have left it further than it goes: it comes back, but does not snap
    if (over > 1e-6) for (const what of ['swing', 'turn']) if (bent(j, what) > 1e-6) end(j, 1 - j.slack / over);
  }
  function bent({ name, side, a, b: { q } }, what) { child.x = q.x; child.y = q.y; child.z = q.z; child.w = q.w; return limit(name, side, a.q, child, false, what); }
  function end({ a, b }, share) {
    const { q } = b;
    // The turn from where it is to where it may be
    let x = -child.w * q.x + child.x * q.w - child.y * q.z + child.z * q.y, y = -child.w * q.y + child.y * q.w - child.z * q.x + child.x * q.z, z = -child.w * q.z + child.z * q.w - child.x * q.y + child.y * q.x;
    const w = child.w * q.w + child.x * q.x + child.y * q.y + child.z * q.z, s = sqrt(x * x + y * y + z * z);
    if (s < 1e-9) return;
    const f = (w < 0 ? -1 : 1) / s, it = row(a, b, 2 * Math.atan2(s, abs(w)) * share);
    turns(it, 0, -1, x * f, y * f, z * f); turns(it, 6, 1, x * f, y * f, z * f);
  }
  function reach(b) {   // where its rods are
    for (const { a, b: e, p, d } of b.rods) { rot(p, b.q, a[0], a[1], a[2]); rot(d, b.q, e[0] - a[0], e[1] - a[1], e[2] - a[2]); }
  }
  const ra = [0, 0, 0], rb = [0, 0, 0];
  function part(it) {
    const { a, b, p, q } = it, ox = a.x - b.x, oy = a.y - b.y, oz = a.z - b.z, R = p.r + q.r;
    if (ox * ox + oy * oy + oz * oz > (a.far + b.far + NEAR) ** 2) { it.slack = 0; return; }
    const ux = p.d[0], uy = p.d[1], uz = p.d[2], vx = q.d[0], vy = q.d[1], vz = q.d[2], wx = ox + p.p[0] - q.p[0], wy = oy + p.p[1] - q.p[1], wz = oz + p.p[2] - q.p[2];
    const A = ux * ux + uy * uy + uz * uz, M = ux * vx + uy * vy + uz * vz, C = vx * vx + vy * vy + vz * vz, D = ux * wx + uy * wy + uz * wz, E = vx * wx + vy * wy + vz * wz, n = A * C - M * M;
    let s = n > 1e-9 ? max(0, min(1, (M * E - C * D) / n)) : 0.5, f = C > 1e-9 ? (M * s + E) / C : 0;
    if (f < 0) { f = 0; s = A > 1e-9 ? max(0, min(1, -D / A)) : 0; } else if (f > 1) { f = 1; s = A > 1e-9 ? max(0, min(1, (M - D) / A)) : 0; }
    let x = wx + ux * s - vx * f, y = wy + uy * s - vy * f, z = wz + uz * s - vz * f;
    const far = sqrt(x * x + y * y + z * z), deep = R - far;
    it.slack = max(0, min(it.slack, deep) - OUT * h);
    if (deep < -NEAR) return;
    if (far > 1e-6) { x /= far; y /= far; z /= far; } else { x = 0; y = 1; z = 0; }
    for (let i = 0; i < 3; i++) { const e = i ? i > 1 ? z : y : x; ra[i] = p.p[i] + p.d[i] * s - e * p.r; rb[i] = q.p[i] + q.d[i] * f + e * q.r; }
    const r = row(a, b, deep - it.slack, -1, it); way(r, 0, 1, ra, x, y, z); way(r, 6, -1, rb, x, y, z);
  }
  // A ball of a body against a surface with the normal n: not through it, and the surface holds it back
  function touch(b, ball, x, y, z, deep) {
    const rx = t[0] - x * ball.r, ry = t[1] - y * ball.r, rz = t[2] - z * ball.r, r = ra; r[0] = rx; r[1] = ry; r[2] = rz;
    let p = b.vx + b.wy * rz - b.wz * ry, q = b.vy + b.wz * rx - b.wx * rz, s = b.vz + b.wx * ry - b.wy * rx;
    const into = -(p * x + q * y + s * z);
    if (deep <= -NEAR && into * h < -deep) return;
    touching++;
    if (into > 0.9 && ball.quiet <= 0) { ball.quiet = 0.18; onHit(b.n, into, [b.x + rx, b.y + ry, b.z + rz]); }
    ball.slack = max(0, min(ball.slack, deep) - OUT * h); ball.free = false;   // one that was deep inside is put out, not shot out
    const n = count; way(row(b, null, deep - ball.slack, -1, y > 0.99 ? ball : null), 0, 1, r, x, y, z);
    p += x * into; q += y * into; s += z * into;
    const slides = sqrt(p * p + q * q + s * s);
    if (slides < 1e-6) return;
    way(row(b, null, 0, n), 0, 1, r, p / slides, q / slides, s / slides);
  }
  // The nearest way out of a box for a ball, null = it is further than NEAR
  function out(b, x, y, z, r) {
    const dx = x - max(b.min.x, min(x, b.max.x)), dy = y - max(b.min.y, min(y, b.max.y)), dz = z - max(b.min.z, min(z, b.max.z)), d = dx * dx + dy * dy + dz * dz;
    if (d >= (r + 0.03) ** 2) return null;
    if (d > 1e-12) { const l = sqrt(d); return [dx / l, dy / l, dz / l, r - l]; }
    const [deep, ...n] = [[x - b.min.x, -1, 0, 0], [b.max.x - x, 1, 0, 0], [b.max.y - y, 0, 1, 0], [z - b.min.z, 0, 0, -1], [b.max.z - z, 0, 0, 1]].sort((a, b) => a[0] - b[0])[0];
    return [...n, deep + r];
  }
  function look() {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (const p of B) { x0 = min(x0, p.x); y0 = min(y0, p.y); z0 = min(z0, p.z); x1 = max(x1, p.x); y1 = max(y1, p.y); z1 = max(z1, p.z); }
    near = solids.filter(({ min: a, max: b }) => a.x < x1 + 1 && b.x > x0 - 1 && a.y < y1 + 1 && b.y > y0 - 1 && a.z < z1 + 1 && b.z > z0 - 1);
    for (const it of pairs) { const { a, b } = it; it.near = (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2 < (a.far + b.far + 0.12) ** 2; if (!it.near) it.slack = 0; }
  }
  function meet(b, ball) {
    const { of, r } = ball;
    ball.quiet -= h; ball.free = true;
    rot(t, b.q, of[0], of[1], of[2]);
    if (b.y + t[1] < floor + r + 0.03) touch(b, ball, 0, 1, 0, floor + r - b.y - t[1]);
    for (const box of near) { const o = out(box, b.x + t[0], b.y + t[1], b.z + t[2], r); if (o) touch(b, ball, o[0], o[1], o[2], o[3]); }
    if (ball.free) ball.slack = 0;
  }
  // Pushes of all rows and joints that belong together. `placing` = the round that puts places right
  const S = new Float64Array(W);
  function solve(placing) {
    S.fill(0);
    for (const { on, e, a, b, ra, rb, off } of J) if (on) {
      const i = e * 3;
      if (placing) { S[i] = -RIGHT * off[0]; S[i + 1] = -RIGHT * off[1]; S[i + 2] = -RIGHT * off[2]; }
      else { S[i] = a.vx - b.vx + a.wy * ra[2] - a.wz * ra[1] - b.wy * rb[2] + b.wz * rb[1]; S[i + 1] = a.vy - b.vy + a.wz * ra[0] - a.wx * ra[2] - b.wz * rb[0] + b.wx * rb[2]; S[i + 2] = a.vz - b.vz + a.wx * ra[1] - a.wy * ra[0] - b.wx * rb[1] + b.wy * rb[0]; }
    }
    down(S, 0);
    for (let i = 0; i < count; i++) {
      const it = rows[i], { a, b, j, off, holds } = it;
      let s = placing ? holds < 0 ? -RIGHT * max(0, off - 0.001) : 0 : goes(a, j, 0) + (b ? goes(b, j, 6) : 0) + (holds < 0 ? max(0, -off) / h : 0);
      for (let k = it.first * 3, o = i * W; k < W; k++) s += Y[o + k] * S[k];
      speed[i] = s; push[i] = 0;
    }
    if (!placing) for (let i = 0; i < count; i++) { const k = push[i] = rows[i].last; if (k) for (let l = 0, o = i * count; l < count; l++) speed[l] += k * A[o + l]; }
    const n = count, enough = placing ? 1e-4 : 0.02;
    for (let round = 0; round < ROUNDS; round++) {
      let most = 0;
      for (let i = 0; i < n; i++) {
        const { holds, own } = rows[i], had = push[i];
        if (placing && holds >= 0) continue;
        let k = had - speed[i] / own;
        if (holds < 0) k = max(0, k); else { const l = GRIP * push[holds]; k = max(-l, min(l, k)); }
        k -= had;
        if (abs(k * own) < 1e-7) continue;
        push[i] += k; most = max(most, abs(k * own));
        for (let l = 0, o = i * n; l < n; l++) speed[l] += k * A[o + l];
      }
      if (most < enough) break;
    }
    for (let i = 0; i < n; i++) { const k = push[i]; if (k) for (let l = rows[i].first * 3, o = i * W; l < W; l++) S[l] -= k * Y[o + l]; }
    if (!placing) for (let i = 0; i < n; i++) { const { to } = rows[i]; if (to) { to.push = push[i]; to.step = steps; to.h = h; } }
    up(S);
  }
  function apply(b, x, y, z, u, v, w, placing) {
    if (placing) { b.x += x; b.y += y; b.z += z; spun(b.q, u, v, w); } else { b.vx += x; b.vy += y; b.vz += z; b.wx += u; b.wy += v; b.wz += w; }
  }
  const D = new Float64Array(B.length * 6);   // what the pushes do to every body
  function pushAll(placing) {
    D.fill(0);
    for (let i = 0; i < count; i++) { const p = push[i]; if (!p) continue; const { a, b, m } = rows[i], o = a.n * 6; for (let k = 0; k < 6; k++) D[o + k] += p * m[k]; if (b) for (let k = 0, o = b.n * 6; k < 6; k++) D[o + k] += p * m[6 + k]; }
    for (const { on, e, a, b, ra, rb } of J) if (on) for (let s = -1; s < 2; s += 2) {
      const c = s < 0 ? a : b, r = s < 0 ? ra : rb, o = c.n * 6, x = s * S[e * 3], y = s * S[e * 3 + 1], z = s * S[e * 3 + 2], u = r[1] * z - r[2] * y, v = r[2] * x - r[0] * z, w = r[0] * y - r[1] * x, d = (c.j - c.i) * (u * c.ax + v * c.ay + w * c.az);
      D[o] += x * c.m; D[o + 1] += y * c.m; D[o + 2] += z * c.m; D[o + 3] += c.i * u + d * c.ax; D[o + 4] += c.i * v + d * c.ay; D[o + 5] += c.i * w + d * c.az;
    }
    for (const b of B) { const o = b.n * 6; apply(b, D[o], D[o + 1], D[o + 2], D[o + 3], D[o + 4], D[o + 5], placing); }
  }
  function prepare() {   // how each row feels the joints and the other rows
    if (A.length < count * count) A = new Float64Array(count * count * 2);
    for (let i = 0; i < count; i++) {
      const it = rows[i], { a, b, j, m } = it, o = i * W;
      weigh(a, j, m, 0); if (b) weigh(b, j, m, 6);
      Y.fill(0, o, o + W); it.first = N;
      for (let s = b ? 2 : 1; s--;) {
        const c = s ? b : a, k = s * 6;
        for (const l of c.hangs) if (l.on) {
          const own = l.b === c, r = own ? l.rb : l.ra, sign = own ? 1 : -1, y = o + l.e * 3; it.first = min(it.first, l.e);
          Y[y] += sign * (m[k] + m[k + 4] * r[2] - m[k + 5] * r[1]); Y[y + 1] += sign * (m[k + 1] + m[k + 5] * r[0] - m[k + 3] * r[2]); Y[y + 2] += sign * (m[k + 2] + m[k + 3] * r[1] - m[k + 4] * r[0]);
        }
      }
      down(Y, o, it.first);
      for (let n = 0; n <= i; n++) {
        const on = rows[n];
        let s = 0;
        if (on.a === a) s += six(j, 0, on.m, 0); else if (on.b === a) s += six(j, 0, on.m, 6);
        if (b) if (on.a === b) s += six(j, 6, on.m, 0); else if (on.b === b) s += six(j, 6, on.m, 6);
        const all = s;
        for (let k = o + max(it.first, on.first) * 3, p = k + (n - i) * W, end = o + W; k < end; k += 3, p += 3) s -= Y[k] * Y[p] + Y[k + 1] * Y[p + 1] + Y[k + 2] * Y[p + 2];
        A[i * count + n] = A[n * count + i] = s;
        if (n === i) it.own = max(s, 0) + 0.002 * all + 1e-9;
      }
    }
  }
  function step() {
    age += h; time += h; steps++;
    // After the fall it comes to rest instead of creeping
    const rest = touching ? 1.5 * max(0, min(1, age - 0.8)) + 9 * max(0, min(1, age - 2)) : 0, keep = exp(-h * (0.15 + rest));
    for (const b of B) {
      const k = keep * min(1, FAST / (sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz) || 1)), s = keep * min(1, SPIN / (sqrt(b.wx * b.wx + b.wy * b.wy + b.wz * b.wz) || 1));
      b.vx *= k; b.vy = b.vy * k - gravity * h; b.vz *= k; b.wx *= s; b.wy *= s; b.wz *= s; axis(b);
    }
    // Flesh around the joints
    for (const { a, b, rate, first, fade, hold, on } of J) {
      if (!on) continue;
      let x = b.wx - a.wx, y = b.wy - a.wy, z = b.wz - a.wz;
      const spin = sqrt(x * x + y * y + z * z);
      if (spin < 1e-6) continue;
      const some = max(0, 1 - time / fade), k = max(min(1, 1 - exp(-h * (rate + (first - rate) * some)) + hold * h / spin), 1 - WHIP / spin);
      x /= spin; y /= spin; z /= spin;
      const p = spin * k / (eased(a, x, y, z) + eased(b, x, y, z)), d = p * (x * a.ax + y * a.ay + z * a.az) * (a.j - a.i), e = p * (x * b.ax + y * b.ay + z * b.az) * (b.j - b.i);
      a.wx += p * a.i * x + d * a.ax; a.wy += p * a.i * y + d * a.ay; a.wz += p * a.i * z + d * a.az;
      b.wx -= p * b.i * x + e * b.ax; b.wy -= p * b.i * y + e * b.ay; b.wz -= p * b.i * z + e * b.az;
    }
    build();
    count = touching = 0;
    for (const j of J) if (j.on) hinder(j);
    for (const b of B) reach(b);
    for (const it of pairs) if (it.near) part(it);
    for (const b of B) for (const ball of b.balls) meet(b, ball);
    prepare();
    solve(false); pushAll(false);
    let most = 0;
    for (const b of B) { most = max(most, b.vx * b.vx + b.vy * b.vy + b.vz * b.vz, (b.wx * b.wx + b.wy * b.wy + b.wz * b.wz) * 0.02); }
    solve(true); pushAll(true);
    fast = sqrt(most);
    for (const b of B) { b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h; spun(b.q, b.wx * h, b.wy * h, b.wz * h); }
    calm = most < 0.12 ** 2 ? calm + h : 0;
    if (calm > 0.4 || age > 9) doll.asleep = true;
  }
  const doll = {
    bodies: B, joints: J, asleep: false,
    // How far a joint still is from its place, m in the body it hangs on
    gap(i, to) { const k = max(0, 1 - time / MEND), { gap } = J[i]; to.x = gap[0] * k; to.y = gap[1] * k; to.z = gap[2] * k; return to; },
    // Where the zero of a body is now
    zero(i, to) { const b = B[i]; rot(t, b.q, b.zero[0], b.zero[1], b.zero[2]); to.x = b.x + t[0]; to.y = b.y + t[1]; to.z = b.z + t[2]; return to; },
    // A push, kg m/s, at a place in the world, none = its middle. It wakes the figure up
    push(i, [x, y, z], at = null) {
      const b = B[i];
      axis(b); b.vx += x * b.m; b.vy += y * b.m; b.vz += z * b.m;
      if (at) { const c = at.x - b.x, d = at.y - b.y, e = at.z - b.z, p = d * z - e * y, q = e * x - c * z, r = c * y - d * x, s = (b.j - b.i) * (p * b.ax + q * b.ay + r * b.az); b.wx += b.i * p + s * b.ax; b.wy += b.i * q + s * b.ay; b.wz += b.i * r + s * b.az; }
      calm = 0; age = min(age, 0.4); doll.asleep = false;
    },
    update(dt) { if (doll.asleep || dt <= 0) return; look(); dt = min(dt, 0.1); const n = Math.ceil(dt / (fast < SLOW ? 2 * STEP : STEP) - 1e-6); h = dt / n; for (let i = 0; i < n && !doll.asleep; i++) step(); }
  };
  return doll;
}

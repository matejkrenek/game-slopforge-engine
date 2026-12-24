// Over a thing that is in the way, with a hand on it: a low wall, a crate, the hood of a car. What stands in the way, whether there is room behind it, and how the body goes there. person.js moves by it, moves/vault.js moves the legs.
// Only numbers, no three.js, runs in Node.
//   const plan = findVault(walls, { x, y, z, dx, dz, speed, eye, low, radius });   null = nothing to go over there, or no room behind it
//   placeAt(plan, t, out) = where the feet of the person are t seconds later: { x, y, z, vx, vy, vz, u }, whoever hangs under the eyes goes with them
// walls = boxes { min, max }, (dx, dz) = the way it goes, a unit vector, y = of the feet, low = height of the eyes in a crouch
// plan = { kind, x, y, z, dx, dz, near, far, top, thing, land, floor, time, speed, out, peak, hand, at: { near, far } }
//   kind    'swing' both legs fly past at the side, for something narrow in a run, 'step' one foot steps on it, 'climb' up onto it and there it ends
//   near, far, land   metres from the beginning: both edges of the thing and where the feet are on the ground again. top, floor = heights in the world of the thing and of the ground behind it
//   thing   the box of `walls` it goes over, where the hand is
//   time    s it takes, speed and out = m/s at the beginning and at the end, peak = how high the person is over it, hand = false: too low to lean on, only the legs go over, at = s when the body is over the edges
export const VAULT = {
  least: 0.42, most: 1.4,    // m, what is lower is only jumped on, what is higher stops everybody
  highest: 1.25,            // m over the ground at 0 where one can climb up and stay: from there nobody gets onto roofs, over higher things one only goes
  deep: 1.6,                 // m, over something wider one does not get at once
  room: 0.95,                // m of free space over it
  drop: 0.35                 // m the ground behind it has to be lower
};
const { min, max, hypot, ceil, abs } = Math, GRAIN = 0.05, WIDE = 0.2, FLAT = 0.12, LEAN = 0.66;
const clamp = (x, a, b) => max(a, min(b, x)), mix = (a, b, k) => a + (b - a) * k;
// From a to b in a time h with these speeds at both ends, [where, how quickly]
function hermite(t, h, a, va, b, vb) {
  const k = clamp(t / h, 0, 1), q = k * k, c = q * k;
  return [(2 * c - 3 * q + 1) * a + (c - 2 * q + k) * h * va + (3 * q - 2 * c) * b + (c - q) * h * vb, ((6 * q - 6 * k) * (a - b)) / h + (3 * q - 4 * k + 1) * va + (3 * q - 2 * k) * vb];
}

export function findVault(walls, { x, y, z, dx, dz, speed = 0, eye = 1.65, low = 1.1, radius = 0.28, onward = speed > 0.5 }) {
  const reach = clamp(0.8 + speed * 0.2, 0.8, 1.9), end = reach + VAULT.deep + 1, close = walls.filter(b => {
    const cx = clamp(x + dx * end / 2, b.min.x, b.max.x) - x - dx * end / 2, cz = clamp(z + dz * end / 2, b.min.z, b.max.z) - z - dz * end / 2;
    return hypot(cx, cz) < end / 2 + 0.5;
  });
  // The highest thing in the way at u metres ahead, somebody low has to fit between it and what is above it. As wide as a body
  function height(u) {
    let h = 0;
    for (let round = 0, was = -1; round < 4 && h !== was; round++) {
      was = h;
      for (const b of close) {
        if (b.max.y <= h || b.min.y >= max(h, y) + VAULT.room) continue;
        for (const side of [-WIDE, 0, WIDE]) { const px = x + dx * u - dz * side, pz = z + dz * u + dx * side; if (px > b.min.x && px < b.max.x && pz > b.min.z && pz < b.max.z) { h = b.max.y; break; } }
      }
    }
    return h;
  }
  // Whether a body can be there, at least in a crouch, with its feet at h
  const fits = (u, h) => { const px = x + dx * u, pz = z + dz * u; return !close.some(b => b.max.y > h + FLAT && b.min.y < h + low + 0.1 && hypot(px - clamp(px, b.min.x, b.max.x), pz - clamp(pz, b.min.z, b.max.z)) < radius - 0.01); };
  const base = height(0), least = max(base + VAULT.least, y + 0.12), most = min(base, y) + VAULT.most;
  let near = 0, top = 0, far = null;
  while (near <= reach && (top = height(near)) < least) near += GRAIN;
  if (near > reach || top > most) return null;
  for (let u = near; u <= near + VAULT.deep + 1e-6; u += GRAIN) {
    const h = height(u);
    if (h > most) break;
    if (h < top - VAULT.drop) { far = u; break; }
    top = max(top, h);
  }
  const v = min(speed, 7), rise = max(0, top - y), quick = clamp(v / 5.5, 0, 1);
  const plan = { kind: '', x, y, z, dx, dz, near, far, top, thing: null, land: 0, floor: 0, time: 0, speed: v, out: 0, peak: 0, hand: true, at: { near: 0, far: 0 } };
  const px = x + dx * (near + FLAT), pz = z + dz * (near + FLAT), away = b => hypot(px - clamp(px, b.min.x, b.max.x), pz - clamp(pz, b.min.z, b.max.z));
  for (const b of close) if (abs(b.max.y - top) < FLAT && away(b) < WIDE * 2 && !(plan.thing && away(plan.thing) <= away(b))) plan.thing = b;
  if (far !== null) {
    const land = [0.62, 0.5, 0.4, 0.34].map(more => far + more).find(u => { const h = height(u); return h < top - VAULT.drop && fits(u, h); });
    if (land !== undefined) {
      const swing = far - near < 0.75 && v > 3.2;
      Object.assign(plan, { kind: swing ? 'swing' : 'step', land, floor: height(land), out: onward ? max(1.6, v * 0.94) : 0.7 });
      plan.hand = rise > LEAN;
      plan.peak = max(plan.hand ? y - 0.1 : y + 0.1, top + (swing ? 0.84 : 0.98) - eye);
      plan.time = max(mix(0.74, 0.5, quick) + 0.12 * rise, land / max(1.9, v * 0.95));
      return timed(plan);
    }
  }
  // Up onto it, when there is a place to stand
  if (top > VAULT.highest) return null;
  const at = near + max(radius + 0.06, 0.4);
  for (let u = near + GRAIN; u <= at + 0.12; u += GRAIN) if (abs(height(u) - top) > FLAT) return null;
  if (!fits(at, top)) return null;
  Object.assign(plan, { kind: 'climb', far: null, land: at, floor: top, out: onward ? clamp(v * 0.7, 1.2, 3.2) : 0.3, peak: top });
  plan.time = max(mix(0.62, 0.5, quick) + 0.24 * rise, at / max(1.6, v * 0.8));
  return timed(plan);
}
// When the body is over the edges
function timed(plan) {
  const { near, far, land, time } = plan, n = ceil(time * 240), out = {};
  plan.speed = min(plan.speed, 2.8 * land / time); plan.out = min(plan.out, 2.8 * land / time);
  const when = u => { for (let i = 0; i <= n; i++) if (along(plan, i / n * time)[0] >= u) return i / n * time; return time; };
  plan.at.near = clamp(when(near - 0.1), max(0.2, time * 0.34), time * 0.7);
  plan.at.far = far === null ? time : clamp(when(far), plan.at.near + 0.02, time - 0.12);
  return plan;
}
const along = ({ time, speed, land, out }, t) => hermite(t, time, 0, speed, land, out);
export function placeAt(plan, t, to = {}) {
  const { x, y, z, dx, dz, kind, time, peak, floor, at } = plan, [u, v] = along(plan, t), down = at.far;
  // Up before the edge, level over it, down behind it. A climb is one long push
  const [h, vy] = kind === 'climb' ? hermite(t, time, y, 0.6, floor, 0) : t < at.near ? hermite(t, at.near, y, 0.5, peak, 0.25) : t < down ? hermite(t - at.near, down - at.near, peak, 0.25, peak, -0.25) : hermite(t - down, time - down, peak, -0.25, floor, floor < peak - 0.5 ? -3 : -1.5);
  to.x = x + dx * u; to.z = z + dz * u; to.y = h; to.vx = dx * v; to.vz = dz * v; to.vy = vy; to.u = u;
  return to;
}
// Where the left hand is on the thing, in the world, null = not now. ahead = m it is further, for eyes that should see it from the inside
const HAND = { in: 0.15, aside: 0.24, reach: 0.62, leave: 0.26 };   // m from the near edge, to the left, how far before the hand and behind it the body is while it is there
export function handOn({ plan, u, left }, ahead = 0, to = {}) {
  if (!plan.hand) return null;
  const { x, z, dx, dz, near, far, top } = plan, deep = far === null ? 0.6 : far - near, on = near + min(HAND.in + ahead, deep * 0.6);
  if (u < on - HAND.reach || u > on + HAND.leave || left < 0.1) return null;
  to.x = x + dx * on + dz * HAND.aside; to.y = top; to.z = z + dz * on - dx * HAND.aside;
  return to;
}
// How long it takes somebody led from elsewhere to be where they are
export function timeAt(plan, x, z) {
  const u = (x - plan.x) * plan.dx + (z - plan.z) * plan.dz;
  let a = 0, b = plan.time;
  for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (along(plan, m)[0] < u) a = m; else b = m; }
  return (a + b) / 2;
}

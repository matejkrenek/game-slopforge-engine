// Up onto a thing that is too high to vault onto: a jump, both hands on its edge, a pull and up. The left hand holds the edge, the right one leans on it with the weapon lying on its side.
// What can be climbed, which of the ways to do it comes, and where the eyes go. person.js moves by it, moves/climb.js moves the body. Only numbers, no three.js, runs in Node.
//   const plan = findClimb(walls, { x, y, z, dx, dz, vx, vy, vz, air, eye, radius, highest, within });   null = nothing to climb there, or no room for the body on the way or up there
// It is a plan like those of vault.js and person.vault goes through it, so placeAt(), handOn() and timeAt() of vault.js take it too. What is different:
//   climb   the id of its kind, `kind` is always 'climb'
//   dx, dz  straight into the wall, whatever way the person came, aside = m it moves along the wall to the right until the hands are there, so that both of them have the edge under them
//   things  all boxes the edge is made of, the body lies against them
//   at      s of its moments: { catch: the hands are on the edge, pull: the eyes are over it, over: the arms are straight and the hips are at the edge, step: a foot or a knee is up, near = catch, far = time }. Until `over` one can let go, see person.js
//   air     it began in the air
//   bare    m of the wall under the edge, less than a leg needs = the feet hang free, Infinity = all the way down
//   seed    a string that says all another game needs to do it the same way: findClimb(walls, { ..., seed })
//   side    1 = the right leg goes first, -1 = the left one, vary = [-1 to 1, three times] how this time differs from the others
//
// A kind = { name, odds: how often it comes, never twice in a row, fits(q): q = { speed: m/s towards the wall, high: m the edge is over the feet, air, bare }, pull, stand: s from the catch until the arms are straight and from there until the body stands,
//   eyes: { pull, over, step: [m over the edge, m behind it (minus = in front)] }, view: how the head is rolled at its moments in first person, rad }
import { clamp, mix, soft } from './moves/gait.js';

export const CLIMB = {
  most: 2.65, reach: 2.2,    // m from the feet to the edge, from the ground (the jump and a foot on the wall are in it) and in the air
  least: 1.35, low: 0.9,     // m, what is lower is for vault.js. In the air there is no other way up onto it, so there it goes lower
  highest: 2.7,              // m over the ground at 0, nobody climbs onto more than that: from there one would get onto walls and roofs
  angle: 0.76,               // cosine of how far from straight ahead the wall may be
  deep: 0.5, wide: 0.22,     // m of the thing that have to be flat behind the edge, and to both sides
  arm: 0.3, off: 0.34        // m the eyes of somebody who hangs there are under the edge and in front of it
};
const PULL = [0.12, -0.31], OVER = [0.56, -0.08], STEP = [0.96, 0.12];
export const CLIMBS = {
  'climb-pull': { name: 'Climb, feet on the wall', odds: 1, fits: q => q.high > 1.6 && !q.bare, pull: 0.5, stand: 0.56, eyes: { pull: PULL, over: OVER, step: STEP }, view: [0.03, -0.03, 0.03, 0] },
  'climb-step': { name: 'Climb, a step up the wall', odds: 3, fits: q => !q.air && q.speed > 3 && !q.bare, pull: 0.32, stand: 0.48, eyes: { pull: [0.16, -0.3], over: [0.6, -0.03], step: [1, 0.18] }, view: [0.02, 0.03, -0.02, 0] },
  'climb-hook': { name: 'Climb, a heel over the edge', odds: 1, fits: q => q.high > 1.6, pull: 0.5, stand: 0.58, eyes: { pull: [0.1, -0.32], over: [0.54, -0.1], step: [0.9, 0.12] }, view: [0.05, 0.12, 0.09, 0] },
  'climb-knee': { name: 'Climb, a knee on the edge', odds: 1, fits: () => true, pull: 0.44, stand: 0.68, eyes: { pull: PULL, over: [0.54, -0.04], step: [0.98, 0.14] }, view: [0.02, 0.04, 0.04, 0] },
  'climb-tuck': { name: 'Climb, both feet at once', odds: 1, fits: q => q.speed > 2 || q.air || q.bare, pull: 0.38, stand: 0.56, eyes: { pull: [0.2, -0.33], over: [0.66, -0.12], step: [0.92, 0.16] }, view: [0, -0.02, 0, 0] },
  'climb-swing': { name: 'Climb, legs swing under the edge', odds: 1.5, fits: q => (q.air || q.bare) && q.high > 1.5, pull: 0.6, stand: 0.56, eyes: { pull: [0.14, -0.34], over: OVER, step: STEP }, view: [-0.05, 0.05, -0.03, 0] }
};
const IDS = Object.keys(CLIMBS), FLAT = 0.12, HEAD = 0.13, GRAIN = 0.05, BARE = 1.1, WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const { min, max, hypot, abs, sin, floor, round, sign } = Math;

// Which kind and what is chance in it, in one number: 1000 for each kind and behind it 0 to 999
const varied = n => { const off = k => { const v = sin((n + 1.7) * k) * 43758.5453; return (v - floor(v)) * 2 - 1; }; return [off(12.9898), off(78.233), off(37.719)]; };
export const readClimb = seed => { const n = Number(seed), kind = IDS[floor(n / 1000)]; return seed !== '' && Number.isInteger(n) && n >= 0 && kind ? { id: kind, vary: varied(n % 1000) } : null; };
export function pickClimb(q, last = '', random = Math.random) {
  const all = IDS.filter(id => CLIMBS[id].fits(q)), other = all.filter(id => id !== last), list = other.length ? other : all;
  let left = random() * list.reduce((sum, id) => sum + CLIMBS[id].odds, 0);
  const id = list.find(id => (left -= CLIMBS[id].odds) < 0) ?? list[0];
  return String(IDS.indexOf(id) * 1000 + floor(random() * 1000));
}

export function findClimb(walls, { x, y, z, dx, dz, vx = 0, vy = 0, vz = 0, air = false, eye = 1.62, radius = 0.28, highest = CLIMB.highest, within = null, onward = false, seed = null, last = '', id = null, random = Math.random }) {
  const ahead = max(0, vx * dx + vz * dz), reach = air ? 0.7 + min(ahead, 6) * 0.08 : clamp(0.8 + ahead * 0.2, 0.8, 1.9), least = air ? CLIMB.low : CLIMB.least, most = air ? CLIMB.reach : CLIMB.most;
  const led = seed !== null, spare = led ? 0.3 : 0;   // somebody led is not exactly where it began
  const close = walls.filter(b => b.max.x > x - 3.2 && b.min.x < x + 3.2 && b.max.z > z - 3.2 && b.min.z < z + 3.2 && b.max.y > y + 0.2);
  // The wall right ahead: the nearest side of a box that somebody would run or fly into
  let near = Infinity, face = null, nx = 0, nz = 0;
  for (const b of close) {
    if (b.max.y < y + least - FLAT - spare || b.min.y > y + most + spare) continue;
    for (const [i, k] of WAYS) {
      const facing = i * dx + k * dz;
      if (facing < CLIMB.angle) continue;
      const far = i ? (i > 0 ? b.min.x - x : x - b.max.x) : k > 0 ? b.min.z - z : z - b.max.z;
      if (far < 0.05 || far > reach + spare || far >= near) continue;
      const u = far / facing, px = x + dx * u, pz = z + dz * u, side = i ? max(b.min.z - pz, pz - b.max.z) : max(b.min.x - px, px - b.max.x);
      if (side < 0.15) { near = far; face = b; nx = i; nz = k; }
    }
  }
  if (!face) return null;
  const right = u => [-nz * u, nx * u], at = (u, o) => { const [a, c] = right(o); return [x + nx * u + a, z + nz * u + c]; };
  // How high the thing is there: from the wall up, over all that stands on it without a gap for a body
  const topAt = (u, o, from) => { const [px, pz] = at(u, o); let h = 0; for (let was = -1; h !== was;) { was = h; for (const b of close) if (b.max.y > h && b.max.y > from - 0.6 && b.min.y < max(h, from) + 1 && px > b.min.x && px < b.max.x && pz > b.min.z && pz < b.max.z) h = b.max.y; } return h; };
  const slip = clamp((vx * -nz + vz * nx) * 0.07, -0.2, 0.2);   // along the wall it goes on a little
  const flat = (o, top) => { for (let u = 0.04; u < CLIMB.deep + 0.03; u += 0.08) for (const s of [-CLIMB.wide, 0, CLIMB.wide]) if (abs(topAt(near + u, o + s, face.max.y) - top) > (u < 0.1 ? 0.04 : FLAT)) return false; return true; };
  let aside = null, top = 0;
  for (const more of [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3]) { top = topAt(near + 0.12, slip + more, face.max.y); if (flat(slip + more, top)) { aside = slip + more; break; } }
  if (aside === null) return null;
  const high = top - y, land = near + CLIMB.deep - 0.08;
  if (!led && (high < least || high > most || top > highest)) return null;
  const [lx, lz] = at(land, aside), hits = (px, pz, r, low, up, b) => b.max.y > low && b.min.y < up && hypot(px - clamp(px, b.min.x, b.max.x), pz - clamp(pz, b.min.z, b.max.z)) < r;
  if (!led && within && (lx < within.min[0] || lx > within.max[0] || lz < within.min[1] || lz > within.max[1])) return null;
  if (!led && close.some(b => hits(lx, lz, radius - 0.01, top + FLAT, top + eye + HEAD, b))) return null;
  // Whether there is a wall for the feet under the edge
  let bare = 0;
  const [wx, wz] = at(near + 0.03, aside);
  while (bare < BARE + 0.3 && close.some(b => wx > b.min.x && wx < b.max.x && wz > b.min.z && wz < b.max.z && b.min.y < top - bare - 0.05 && b.max.y > top - bare - 0.06)) bare += GRAIN;
  if (bare >= BARE + 0.3 - 1e-6) bare = Infinity;   // it goes down further than a leg does
  const q = { speed: ahead, high, air, bare: bare < BARE }, said = led ? readClimb(seed) : null;
  if (!said) seed = id ? String(IDS.indexOf(id) * 1000 + floor(random() * 1000)) : pickClimb(q, last, random);
  const plan = timed({ seed, x, y, z, dx: nx, dz: nz, near, aside, top, land, bare, eye, vx, vy, vz, air, onward, thing: face });
  plan.things = close.filter(b => b.max.y < top + 0.02 && [0.02, 0.2, 0.45].some(u => [-CLIMB.wide, 0, CLIMB.wide].some(o => { const [px, pz] = at(near + u, aside + o); return px > b.min.x - 0.01 && px < b.max.x + 0.01 && pz > b.min.z - 0.01 && pz < b.max.z + 0.01; })));
  // The way of the head and the chest is free, from where the person is up onto it, and nothing but the thing itself is between
  const to = {};
  for (let i = 1; !led && i <= 16; i++) {
    climbAt(plan, i / 16 * plan.time, to);
    const eyes = to.y + eye;
    if (close.some(b => !plan.things.includes(b) && hits(to.x, to.z, 0.17, max(eyes - 0.5, y + 0.5), eyes + HEAD, b))) return null;
  }
  return plan;
}
// Its moments and the way of the eyes
function timed({ seed, x, y, z, dx, dz, near, aside, top, land, bare, eye, vx, vy, vz, air, onward, thing }) {
  const { id, vary } = readClimb(seed), kind = CLIMBS[id], ahead = max(0, vx * dx + vz * dz), from = y + eye - top;   // of the eyes over the edge
  // Whoever is high enough does not hang down first
  const caught = clamp(from + (air ? 0.02 : 0.12), -CLIMB.arm, 0.36), lift = caught - from, pulled = max(caught + 0.03, mix(caught, kind.eyes.over[0], 0.46) + kind.eyes.pull[0] - PULL[0]), way = near - CLIMB.off;
  const quick = 1 + 0.07 * vary[1], reach = max(air ? 0.12 + 0.16 * abs(lift) : 0.27 + 0.24 * max(0, lift), abs(way) / max(2.4, ahead * 0.8)), pull = kind.pull * quick * mix(0.62, 1, clamp((kind.eyes.over[0] - caught) / 0.86, 0, 1)), stand = kind.stand * quick;
  const at = { catch: reach, pull: reach + pull * 0.52, over: reach + pull, step: reach + pull + stand * 0.4, near: reach, far: 0 }, time = at.far = reach + pull + stand;
  const plan = { kind: 'climb', climb: id, seed, side: vary[0] < 0 ? -1 : 1, vary, back: false, sits: false, x, y, z, dx, dz, aside, near, far: null, top, thing, things: [thing], bare, land, floor: top, falls: false, time, speed: ahead, air, out: onward ? 2.4 : 0.4, peak: top, hand: true, at, eye };
  const { eyes: e } = kind, m = near;
  plan.way = {
    up: curve([[0, from], [at.catch, caught], [at.pull, pulled], [at.over, e.over[0]], [at.step, e.step[0]], [time, eye]], clamp(air ? vy : 0.8, -3, 3), 0),
    ahead: curve([[0, 0], [at.catch, way], [at.pull, m + e.pull[1]], [at.over, m + e.over[1]], [at.step, m + e.step[1]], [time, land]], min(ahead, 2.8 * max(0.02, way) / at.catch), plan.out),
    aside: curve([[0, 0], [at.catch, aside]], clamp(vx * -dz + vz * dx, -2.8 * abs(aside) / at.catch, 2.8 * abs(aside) / at.catch), 0)
  };
  return plan;
}
// Smooth through [[t, value], ...], never past them in between, first and last = how quickly it goes at both ends. Gives [value, how quickly it changes]
function curve(p, first, last) {
  const n = p.length, slope = p.map(([t, v], i) => {
    if (!i) return first; if (i === n - 1) return last;
    const l = (v - p[i - 1][1]) / (t - p[i - 1][0]), r = (p[i + 1][1] - v) / (p[i + 1][0] - t);
    return l * r <= 0 ? 0 : 2 * l * r / (l + r);
  });
  return t => {
    if (t >= p[n - 1][0]) return [p[n - 1][1], last];
    let i = 0;
    while (i < n - 2 && t > p[i + 1][0]) i++;
    const [a, u] = p[i], [b, v] = p[i + 1], h = b - a, k = max(0, t - a) / h, q = k * k, c = q * k;
    return [u * (2 * c - 3 * q + 1) + v * (3 * q - 2 * c) + h * (slope[i] * (c - 2 * q + k) + slope[i + 1] * (c - q)), (6 * q - 6 * k) * (u - v) / h + slope[i] * (3 * q - 4 * k + 1) + slope[i + 1] * (3 * q - 2 * k)];
  };
}
// Where the feet of the person would be under the eyes, t s after its beginning
export function climbAt({ x, z, dx, dz, top, eye, way }, t, to = {}) {
  const [u, v] = way.ahead(t), [h, vh] = way.up(t), [o, vo] = way.aside(t);
  to.x = x + dx * u - dz * o; to.z = z + dz * u + dx * o; to.y = top + h - eye; to.vx = dx * v - dz * vo; to.vz = dz * v + dx * vo; to.vy = vh; to.u = u;
  return to;
}
// The left hand on the edge, null = it is not there now. hooked = 1 the fingers hang on the edge, 0 the palm presses it down
const LEFT = 0.27;
export function climbHand(plan, t, to = {}) {
  const { x, z, dx, dz, near, aside, top, at, vary } = plan;
  if (t < at.catch * 0.45 || t > at.step) return null;
  const o = aside - LEFT - 0.02 * vary[2], u = near + 0.01;
  to.x = x + dx * u - dz * o; to.z = z + dz * u + dx * o; to.y = top; to.hooked = 1 - soft((plan.way.up(t)[0] - 0.05) / 0.3);
  return to;
}
// How much the weapon lies on the edge under the right hand, 0 to 1
export const climbLeans = ({ at, time }, t) => soft((t - at.catch * 0.4) / (at.catch * 0.55)) * (1 - soft((t - mix(at.over, at.step, 0.35)) / ((time - at.over) * 0.5)));
// The s at which it is nearest to a place, for somebody who is led: from the time it has been, never back
export function climbTime(plan, x, y, z, t, dt) {
  const to = {}, off = s => { climbAt(plan, s, to); return (to.x - x) ** 2 + (to.y - y) ** 2 + (to.z - z) ** 2; };
  let best = t, least = Infinity;
  for (let s = t; s <= min(plan.time, t + max(0.12, 4 * dt)); s += 1 / 240) { const far = off(s); if (far < least) { least = far; best = s; } }
  return min(plan.time, max(best, t + dt * 0.35));
}

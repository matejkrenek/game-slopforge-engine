// Over a thing that is in the way, with a hand on it: a low wall, a crate, the hood of a car. What stands in the way, whether there is room behind it, and how the body goes there. person.js moves by it, moves/vault.js moves the legs.
// Only numbers, no three.js, runs in Node. What is higher than that is climbed, see climb.js: such a plan goes through placeAt() and handOn() here too
//   const plan = findVault(walls, { x, y, z, dx, dz, speed, eye, low, radius, back });   null = nothing to go over there, or no room behind it. back = it goes backwards, the eyes stay on what is in front
//   placeAt(plan, t, out) = where the feet of the person are t seconds later: { x, y, z, vx, vy, vz, u }, whoever hangs under the eyes goes with them
// walls = boxes { min, max }, (dx, dz) = the way it goes, a unit vector, y = of the feet, low = height of the eyes in a crouch
// plan = { kind, back, sits, x, y, z, dx, dz, near, far, top, thing, land, floor, time, speed, out, peak, hand, falls, at: { near, far } }
//   kind    'swing' both legs fly past at the side, for something narrow in a run, 'step' one foot steps on it, 'climb' up onto it and there it ends.
//           Backwards there is no swing but a 'sit': the hips go onto it first and the legs are drawn over after them. sits = the same at the beginning of a climb, what is low is only stepped onto
//   near, far, land   metres from the beginning: both edges of the thing and where the feet are on the ground again. top, floor = heights in the world of the thing and of the ground behind it
//   thing   the box of `walls` it goes over, where the hand is
//   time    s it takes, speed and out = m/s at the beginning and at the end, peak = how high the person is over it, hand = false: too low to lean on, only the legs go over, at = s when the body is over the edges
import { climbAt, climbHand } from './climb.js';

export const VAULT = {
  least: 0.42, most: 1.4,    // m, what is lower is only jumped on, what is higher stops everybody
  highest: 1.25,            // m over the ground at 0 where one can climb up and stay unless `highest` says more: from there nobody gets onto roofs, over higher things one only goes
  deep: 1.6,                 // m, over something wider one does not get at once
  room: 0.95,                // m of free space over it
  falls: 1.6,                // m the ground behind it is lower than the one before it, from which on the way ends in the air: { falls: true }
  drop: 0.35,                // m the ground behind it has to be lower
  back: { most: 1.15, deep: 0.95, reach: 1.1 }   // backwards: m, only as high as the hips get, not far over it, and it has to be near
};
// Rolling over it instead, see findRoll(): m, what is lower than `least` is only stepped over, most = how high ahead and backwards, on = m of the top a roll needs to end up there
export const ROLL = { least: 0.13, most: 1.2, back: 1.05, on: 1.4, land: 0.5 };
const { min, max, hypot, ceil, abs } = Math, GRAIN = 0.05, WIDE = 0.2, FLAT = 0.12, LEAN = 0.66, SEAT = 0.83, STAIR = 0.25;   // LEAN = m, over something lower no hand is needed, SEAT = m from it to the eyes of somebody who sits there, STAIR = m, one step of stairs is lower
const clamp = (x, a, b) => max(a, min(b, x)), mix = (a, b, k) => a + (b - a) * k;
// From a to b in a time h with these speeds at both ends, [where, how quickly]
function hermite(t, h, a, va, b, vb) {
  const k = clamp(t / h, 0, 1), q = k * k, c = q * k;
  return [(2 * c - 3 * q + 1) * a + (c - 2 * q + k) * h * va + (3 * q - 2 * c) * b + (c - q) * h * vb, ((6 * q - 6 * k) * (a - b)) / h + (3 * q - 4 * k + 1) * va + (3 * q - 2 * k) * vb];
}

export function findVault(walls, { x, y, z, dx, dz, speed = 0, eye = 1.65, low = 1.1, radius = 0.28, onward = speed > 0.5, back = false, rolls = 0, highest = VAULT.highest }) {
  const deepest = back && !rolls ? VAULT.back.deep : VAULT.deep, reach = rolls || clamp(0.8 + speed * 0.2, 0.8, back ? VAULT.back.reach : 1.9), end = reach + VAULT.deep + 1, close = walls.filter(b => {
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
  // Whether nothing taller than the thing stands on the way down behind it, such as a wall right behind a table: there is a place for the feet behind that wall too
  const open = (from, to, top) => {
    const tall = close.filter(b => b.max.y > top + FLAT && b.min.y < top + VAULT.room);
    for (let u = from; tall.length && u < to + GRAIN; u += GRAIN) { const px = x + dx * u, pz = z + dz * u; if (tall.some(b => hypot(px - clamp(px, b.min.x, b.max.x), pz - clamp(pz, b.min.z, b.max.z)) < WIDE)) return false; }
    return true;
  };
  let base = height(0), least = max(base + (rolls ? ROLL.least : VAULT.least), y + 0.12);
  const most = min(base, y) + (rolls ? back ? ROLL.back : ROLL.most : back ? VAULT.back.most : VAULT.most);
  let near = 0, top = 0, far = null;
  // Stairs and slopes ahead are run up, only what stands on them is in the way. From their side they are a wall like any other
  const stairs = close.some(b => b.stair);
  for (let last = base; near <= reach; near += GRAIN, last = top) {
    top = height(near);
    if (stairs && top > last && top - last < STAIR) { const more = top - base; base = top; least += more; }
    if (top >= least) break;
  }
  if (near > reach || top > most) return null;
  for (let u = near; u <= near + deepest + 1e-6; u += GRAIN) {
    const h = height(u);
    if (h > most) break;
    if (h < top - (rolls ? min(VAULT.drop, (top - base) * 0.6) : VAULT.drop)) { far = u; break; }
    top = max(top, h);
  }
  if (rolls) {
    const plan = { x, y, z, dx, dz, back, near, far, top, floor: top };
    if (far !== null && fits(far + ROLL.land, height(far + ROLL.land)) && height(far + ROLL.land) < top && open(far, far + ROLL.land, top)) return { ...plan, floor: height(far + ROLL.land) };
    if (top > highest) return null;
    for (let u = near + GRAIN; u <= near + ROLL.on; u += GRAIN) if (abs(height(u) - top) > FLAT) return null;
    return fits(near + ROLL.on - radius, top) ? { ...plan, far: null } : null;
  }
  const v = min(speed, 7), rise = max(0, top - y), quick = clamp(v / 5.5, 0, 1);
  const sits = back && rise > LEAN, plan = { kind: '', back, sits, x, y, z, dx, dz, near, far, top, thing: null, land: 0, floor: 0, time: 0, speed: v, out: 0, peak: 0, hand: true, at: { near: 0, far: 0 } };
  const px = x + dx * (near + FLAT), pz = z + dz * (near + FLAT), away = b => hypot(px - clamp(px, b.min.x, b.max.x), pz - clamp(pz, b.min.z, b.max.z));
  for (const b of close) if (abs(b.max.y - top) < FLAT && away(b) < WIDE * 2 && !(plan.thing && away(plan.thing) <= away(b))) plan.thing = b;
  if (far !== null) {
    const land = (sits ? [0.68, 0.6, 0.52, 0.46] : [0.62, 0.5, 0.4, 0.34]).map(more => far + more).find(u => { const h = height(u); return h < top - VAULT.drop && fits(u, h) && open(far, u, top); });
    if (land !== undefined) {
      const swing = !back && far - near < 0.75 && v > 3.2;
      // From a gallery it only gets over the railing, then it falls like anybody
      const down = height(land), falls = y - down > VAULT.falls;
      Object.assign(plan, { kind: swing ? 'swing' : sits ? 'sit' : 'step', land, floor: falls ? y - 0.3 : down, falls, out: !onward ? 0.7 : back ? clamp(v * 0.9, 1.3, 3.4) : max(1.6, v * 0.94) });
      plan.hand = rise > LEAN;
      plan.peak = max(plan.hand ? y - 0.1 : y + 0.1, top + (sits ? SEAT : swing ? 0.84 : 0.98) - eye);
      plan.time = sits ? max(mix(0.92, 0.72, quick) + 0.16 * rise, land / max(1.7, v * 0.9)) : max(mix(0.74, 0.5, quick) + 0.12 * rise, land / max(1.9, v * 0.95));
      return timed(plan);
    }
  }
  // Up onto it, when there is a place to stand
  if (top > highest) return null;
  const at = near + max(radius + 0.06, sits ? 0.5 : 0.4);
  for (let u = near + GRAIN; u <= at + 0.12; u += GRAIN) if (abs(height(u) - top) > FLAT) return null;
  if (!fits(at, top)) return null;
  Object.assign(plan, { kind: 'climb', far: null, land: at, floor: top, out: onward ? clamp(v * 0.7, 1.2, back ? 1.6 : 3.2) : 0.3, peak: sits ? top + SEAT - eye : top });
  plan.time = sits ? mix(1, 0.85, quick) + 0.3 * rise : max(mix(0.62, 0.5, quick) + 0.24 * rise, at / max(1.6, v * 0.8));
  return timed(plan);
}
// A roll of stunts.js over a thing or up onto it: { x, y, z, dx, dz, back, near, far, top, floor }, far = null: it ends up there. reach = how far ahead the thing may be. null = nothing there, or it is too high, or no room behind it
export const findRoll = (walls, from, reach) => findVault(walls, { ...from, rolls: reach });
// How long its three parts take, s: until the body comes down on the thing, the way over it, and down to the feet. over = that of the kind, speed = m/s it comes with
export function rollClock({ near, far, top, floor, y }, { at, near: before, past }, speed) {
  const from = max(0.05, near + before), to = far === null ? near + 0.75 : max(from + 0.2, far + past), drop = top - floor;
  return [max(at[0] * 0.9, 0.2 + 0.16 * max(0, top - y), from / max(2.4, speed * 0.95)), max(at[1] - at[0], (to - from) / 3.2), max(at[2] - at[1], drop > 0.05 ? Math.sqrt(2 * drop / 9.81) + 0.03 : 0)];
}
// Where the feet of the person are t seconds after its beginning, clock = the three parts. true until the feet are down
export function rollAt(plan, { near: before, past }, [a, b, c], speed, t, to) {
  const { x, y, z, dx, dz, back, near, far, top, floor } = plan, from = max(0.05, near + before), over = far === null ? near + 0.75 : max(from + 0.2, far + past), land = far === null ? near + ROLL.on - 0.3 : max(over + 0.2, far + ROLL.land);
  const v1 = min((over - from) / b, 2.5 * from / a), v2 = min((over - from) / b, (land - over) / c * 1.3), out = min(1.6 * (land - over) / c, max(1.4, speed * 0.7));
  const [u, v] = t < a ? hermite(t, a, 0, min(speed, 2.6 * from / a), from, v1) : t < a + b ? hermite(t - a, b, from, v1, over, v2) : hermite(t - a - b, c, over, v2, land, out);
  // Backwards the hips have to be up sooner, they come to the edge first
  const q = back ? clamp(t / a / 0.8, 0, 1) : clamp((t / a - 0.16) / 0.84, 0, 1), k = clamp((t - a - b) / c, 0, 1);
  to.x = x + dx * u; to.z = z + dz * u; to.vx = dx * v; to.vz = dz * v; to.y = t < a ? mix(y, top, q * q * (3 - 2 * q)) : mix(top, floor, k * k);
  return t < a + b + c;
}
// When the body is over the edges
function timed(plan) {
  const { near, far, land, time, sits } = plan, n = ceil(time * 240), out = {};
  plan.speed = min(plan.speed, 2.8 * land / time); plan.out = min(plan.out, 2.8 * land / time);
  const when = u => { for (let i = 0; i <= n; i++) if (along(plan, i / n * time)[0] >= u) return i / n * time; return time; };
  plan.at.near = clamp(when(near - 0.1), max(0.2, time * 0.34), time * 0.7);
  // The legs of somebody who sits come after the hips, so the body stays up a little longer. Up on it he stands up once he is where the feet go
  plan.at.far = far !== null ? clamp(when(far + (sits ? 0.2 : 0)), plan.at.near + 0.02, time - (sits ? 0.2 : 0.12)) : sits ? clamp(when(land - 0.14), time * 0.52, time * 0.7) : time;
  return plan;
}
const along = ({ time, speed, land, out }, t) => hermite(t, time, 0, speed, land, out);
export function placeAt(plan, t, to = {}) {
  if (plan.climb) return climbAt(plan, t, to);
  const { x, y, z, dx, dz, kind, sits, time, peak, floor, at } = plan, [u, v] = along(plan, t), down = at.far;
  // Up before the edge, level over it, down behind it. A climb is one long push, or a seat and then up from it
  const up = kind === 'climb', [h, vy] = up && !sits ? hermite(t, time, y, 0.6, floor, 0) : t < at.near ? hermite(t, at.near, y, 0.5, peak, 0.25) : t < down ? hermite(t - at.near, down - at.near, peak, 0.25, peak, -0.25) : hermite(t - down, time - down, peak, -0.25, floor, up ? 0 : floor < peak - 0.5 ? -3 : -1.5);
  to.x = x + dx * u; to.z = z + dz * u; to.y = h; to.vx = dx * v; to.vz = dz * v; to.vy = vy; to.u = u;
  return to;
}
// Where the left hand is on the thing, in the world, null = not now. ahead = m it is further, for eyes that should see it from the inside
const HAND = { in: 0.15, aside: 0.24, reach: 0.62, leave: 0.26 }, BEHIND = { in: 0.1, aside: -0.3, reach: 0.34, leave: 0.32 };   // m from the near edge, to the left of the way, how far before the hand and behind it the body is while it is there. BEHIND = backwards, the left hand is on the other side of the way
// reaches = true: for a body seen from the outside, all the way: the arm itself says when it is long enough, see range/shooter.js of a game. Its hand is further aside, the legs go through beside it
export function handOn({ plan, t, u, left }, ahead = 0, to = {}, reaches = false) {
  if (plan.climb) return climbHand(plan, t, to);
  if (!plan.hand) return null;
  const { x, z, dx, dz, near, far, top, back } = plan, { reach, leave, in: edge } = back ? BEHIND : HAND, aside = (back ? BEHIND : HAND).aside * (reaches ? 1.3 : 1), deep = far === null ? 0.6 : far - near, on = near + min(edge + (back ? 0 : ahead), deep * 0.6);
  if (reaches ? t < 0.03 || left < 0.12 || t > plan.at.far - 0.02 && plan.kind !== 'climb' || u > on + 0.42 : u < on - reach || u > on + leave || left < 0.1) return null;
  to.x = x + dx * on + dz * aside; to.y = top; to.z = z + dz * on - dx * aside;
  return to;
}
// How long it takes somebody led from elsewhere to be where they are
export function timeAt(plan, x, z) {
  const u = (x - plan.x) * plan.dx + (z - plan.z) * plan.dz;
  let a = 0, b = plan.time;
  for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (along(plan, m)[0] < u) a = m; else b = m; }
  return (a + b) / 2;
}

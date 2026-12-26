// Strikes from near: kicks, pushes, and whatever else a game adds. Only numbers, no three.js, runs in Node.
//   person.strike(KICKS.front);  person.onStrikeLand = kind => { for (const { one, part, at, way } of whomStrikes(person, reach, others)) ... };  other.shove(way.x * 5, way.z * 5, 0.4);
// A kind = { id, time: s it takes, lands: s when it hits, free: s from when the next one may begin, go: m/s the body goes into it, guard: 0 to 1 how close to the chest the weapon is held meanwhile,
//   view: [up, left, roll to the left] in radians, what the head of the player does in it, hands: true = the hands strike, so the weapon can do nothing,
//   around: true = the whole body goes around, the eyes of the player do not,
//   vary: [turn, lean, step] from -1 to 1 = how this one differs from the others of its kind, so that no two look the same: person.strike({ ...KICKS.low, vary }),
//   until: s, it hits whoever comes to it from `lands` till then, for a leap at somebody, falls: the one who does it goes to the ground too, see falls.js,
//   way: [x, z] = unit vector in the world, where the body goes instead of straight ahead, with `go` that may be less than 0 }
// The foot of a stomp comes down where person.striking.at = { x, y, z } in the world says, y = how high the sole meets it. The game may move it in every frame until the kick lands, without it the foot goes to the ground
// The body does a kick by its id, see moves/kick.js and moves/shove.js. Another kind needs a move of its own there or in the hands
const { hypot, abs, max, min } = Math, soft = k => { k = max(0, min(1, k)); return k * k * (3 - 2 * k); };

export const KICKS = {
  front: { id: 'kick-front', time: 0.66, lands: 0.25, free: 0.48, go: 1.6, guard: 0.8, view: [-0.07, 0.02, 0.03] },   // the sole into the belly, pushes
  low: { id: 'kick-low', time: 0.56, lands: 0.2, free: 0.38, go: 1.1, guard: 0.7, view: [-0.3, 0.08, 0.05] },          // the shin into the thigh
  high: { id: 'kick-high', time: 0.74, lands: 0.28, free: 0.52, go: 1.2, guard: 1, view: [-0.05, 0.12, 0.14] },        // around and into the head
  spin: { id: 'kick-spin', time: 0.92, lands: 0.4, free: 0.72, go: 1.5, guard: 1, view: [-0.12, -0.3, -0.1], around: true },         // a turn on the left foot and the heel straight back into the body
  side: { id: 'kick-side', time: 0.74, lands: 0.3, free: 0.54, go: 1.4, guard: 0.9, view: [-0.04, 0.05, 0.12] },       // turned aside, the edge of the sole into the belly, the longest one
  knee: { id: 'kick-knee', time: 0.52, lands: 0.19, free: 0.36, go: 1.7, guard: 1, view: [-0.1, 0.04, 0.03] },         // the knee, for somebody right at the chest
  axe: { id: 'kick-axe', time: 0.9, lands: 0.44, free: 0.66, go: 1.2, guard: 0.8, view: [0.06, 0.02, 0.05] },          // up over the head and the heel down on it
  sweep: { id: 'kick-sweep', time: 0.84, lands: 0.36, free: 0.62, go: 1.2, guard: 0.7, view: [-0.16, 0.16, 0.08] },    // low over the ground, takes the feet away
  drop: { id: 'kick-drop', time: 0.62, lands: 0.27, until: 0.46, free: 0.6, go: 6.2, guard: 0.6, view: [0, 0, 0], falls: 'drop' },   // out of a jump in a sprint: both soles into the chest, then down on the back. The body is in moves/floor.js
  stomp: { id: 'kick-stomp', time: 0.8, lands: 0.34, free: 0.58, go: 0.4, guard: 0.15, view: [-0.12, 0.02, 0.03] }     // the knee up and the sole straight down, on the head of somebody who lies or crawls
};

// Pushing somebody away with the arms. The body behind them is in moves/shove.js, the hands belong to the game, because they hold its weapon
export const SHOVES = {
  palm: { id: 'shove-palm', time: 0.48, lands: 0.17, free: 0.38, go: 1.7, guard: 0, view: [-0.025, -0.05, -0.02], hands: true },   // the open left palm into the chest
  elbow: { id: 'shove-elbow', time: 0.48, lands: 0.16, free: 0.36, go: 1.5, guard: 0, view: [-0.02, -0.12, -0.05], hands: true },  // the left elbow, for somebody right at the chest
  bar: { id: 'shove-bar', time: 0.5, lands: 0.18, free: 0.4, go: 1.9, guard: 0, view: [-0.04, 0, 0], hands: true },                // a long weapon across the body in both hands
  // Blows of the right hand with the pistol in it
  whip: { id: 'shove-whip', time: 0.54, lands: 0.19, free: 0.42, go: 1.5, guard: 0, view: [-0.02, 0.1, 0.05], hands: true },       // around from the right, the side of the slide into the head
  jab: { id: 'shove-jab', time: 0.48, lands: 0.17, free: 0.38, go: 1.7, guard: 0, view: [-0.025, 0.05, 0.02], hands: true }        // straight, the muzzle into the chest
};

// How much of a strike there is after t s: 1 when it hits, 0 at both ends
export const swell = ({ time, lands }, t) => t < lands ? soft(t / lands) : 1 - soft((t - lands - 0.05) / (time - lands - 0.05));

// Who is hit now. from = { position, yaw }, reach = { far: m from the middle of one body to the other, wide: rad to each side, high: m over the ground it goes to, many: true = everybody there, not only the nearest,
//   low: true = only those who lie or crawl: whose head is no higher than `high`, then `far` and `wide` go to the head and that is what it hits },
// others = [{ position, parts: { chest: { x, y, z }, ... }, ... }], a puppet or a figure's `one`; those who lie there are left out. sees(a, b) = false when a wall is between two points [x, y, z]
// Gives [{ one, part: the one nearest to where it goes, at: [x, y, z] on its side, way: { x, y, z } from the one who strikes, far }], the nearest first
const HITS = /^(head|chest|pelvis|thigh|shin)/, MISS = 0.42;   // m over or under everything = it goes past, such as a high kick over somebody who crouches
const middle = n => n === 'head' ? 0.1 : n === 'chest' ? 0.15 : n === 'pelvis' ? 0 : n.startsWith('thigh') ? -0.25 : -0.15;   // from the joint of a part to its middle
export function whomStrikes({ position: p, yaw }, { far, wide = 0.7, high, many = false, low = false }, others, sees = () => true) {
  const found = [], fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  for (const one of others) {
    if (one.limp) continue;
    if (low) {
      const o = one.parts.head, x = o.x - p.x, z = o.z - p.z, d = hypot(x, z) || 1e-6;
      if ((one.climb ?? 1) < 1 || one.gone?.has('head') || d > far || o.y - p.y > high || o.y - p.y < -0.4 || d > 0.4 && x * fx + z * fz < Math.cos(wide) * d) continue;   // who still digs out of the ground is not there yet
      if (sees([p.x, p.y + 1.1, p.z], [o.x, o.y + 0.25, o.z])) found.push({ one, part: 'head', at: [o.x, o.y + 0.1, o.z], way: { x: x / d * 0.25, y: -1, z: z / d * 0.25 }, far: d });
      continue;
    }
    const q = one.position, dx = q.x - p.x, dz = q.z - p.z, d = hypot(dx, dz) || 1e-6, x = dx / d, z = dz / d;
    if (d > far || abs(q.y - p.y) > 1.1 || d > 0.4 && x * fx + z * fz < Math.cos(wide)) continue;
    const y = p.y + high;
    let part = null, least = Infinity;
    for (const n in one.parts) if (HITS.test(n)) {
      const o = one.parts[n], away = abs(o.y + middle(n) - y), off = away + 0.3 * hypot(o.x - p.x, o.z - p.z);
      if (away < MISS && off < least) { least = off; part = n; }
    }
    if (!part) continue;
    const o = one.parts[part], at = [o.x - x * 0.12, o.y + middle(part), o.z - z * 0.12];
    if (!sees([p.x, p.y + 1.1, p.z], [q.x, max(p.y, q.y) + 1.1, q.z])) continue;
    found.push({ one, part, at, way: { x, y: 0.08, z }, far: d });
  }
  found.sort((a, b) => a.far - b.far);
  return many ? found : found.slice(0, 1);
}

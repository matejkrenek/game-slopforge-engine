// Running along a wall. Only numbers, no three.js, runs in Node. person.js moves the person by them, moves/wallrun.js the body of somebody seen from the outside.
// It begins by itself: whoever is in the air, was in a hurry and flies along a wall with the controls going on along it takes it with the feet. It ends by itself too, or by the jump, the key of crouching, a turn of the controls away from the wall and where the wall ends
//   person.wallrun = null or the state below;  person.wallRun(id, { seed }) exactly this one, false = no wall there;  person.leaveWall() lets go
// A kind = one way to do it, `kinds` is the list of all. A new one = another entry, everything else finds it: { id, name, odds, fits(q): whether it may come now, q = { side, speed, low: out of a crouch or a slide, fell: m/s it falls },
//   stride: m from one foot to the other, duty: share of a step for which the foot is on the wall, rise: m/s up at the beginning, time: s, off: m from the wall to the middle of the body, hand: what the left hand does: '' it stays on the weapon, 'wall' it slides over the wall, 'out' it keeps the balance,
//   body: see moves/wallrun.js }
// The state = { kind, id, n, seed, vary: [-1 to 1, three times], side: 1 the wall is on the right of the way, -1 on the left, nx, nz: the way out of the wall, x, z: the way along it, d: m from the middle of the body to the wall, box, top, ahead: m of wall left,
//   t: s since the beginning, time: s it takes, speed: m/s, from: the same at the beginning, gone: m along the wall, steps: how many steps, a foot touches the wall whenever it is whole, stride: m, off }
import { clamp } from './moves/gait.js';
import { seeded } from './stunts.js';
import { wallAt } from './walls.js';

export const kinds = [
  { id: 'wall-run', name: 'Run along a wall', odds: 3, stride: 1.42, duty: 0.52, rise: 1.7, time: 1.15, off: 0.6, hand: '', body: { lean: 0.36, back: 0.55, bow: 0.2, foot: 0.24, knee: 0.3, heel: 0.24, clear: 0.15, twist: 0.2, sink: 0.04, bob: 0.03 } },
  { id: 'wall-quick', name: 'Quick steps on a wall', odds: 2, stride: 1.02, duty: 0.5, rise: 1.55, time: 1.05, off: 0.55, hand: '', body: { lean: 0.27, back: 0.6, bow: 0.26, foot: 0.2, knee: 0.2, heel: 0.16, clear: 0.12, twist: 0.13, sink: 0.07, bob: 0.018 } },
  { id: 'wall-bound', name: 'Long bounds on a wall', odds: 2, fits: ({ speed }) => speed > 4.8, stride: 1.95, duty: 0.4, rise: 1.85, time: 1.2, off: 0.64, hand: '', body: { lean: 0.42, back: 0.45, bow: 0.12, foot: 0.28, knee: 0.34, heel: 0.24, clear: 0.2, twist: 0.3, sink: 0.02, bob: 0.05 } },
  { id: 'wall-hand', name: 'Along a wall with a hand on it', odds: 3, fits: ({ side }) => side < 0, stride: 1.34, duty: 0.52, rise: 1.65, time: 1.2, off: 0.56, hand: 'wall', body: { lean: 0.3, back: 0.4, bow: 0.24, foot: 0.24, knee: 0.27, heel: 0.22, clear: 0.15, twist: 0.12, sink: 0.05, bob: 0.028 } },
  { id: 'wall-wing', name: 'Along a wall with an arm out', odds: 3, fits: ({ side }) => side > 0, stride: 1.5, duty: 0.48, rise: 1.75, time: 1.2, off: 0.62, hand: 'out', body: { lean: 0.42, back: 0.7, bow: 0.14, foot: 0.26, knee: 0.34, heel: 0.26, clear: 0.17, twist: 0.24, sink: 0.03, bob: 0.036 } },
  { id: 'wall-low', name: 'Low along a wall', odds: 1.5, fits: ({ low, fell }) => low || fell > 0.8, stride: 1.2, duty: 0.56, rise: 1.4, time: 1, off: 0.6, hand: '', body: { lean: 0.44, back: 0.65, bow: 0.46, foot: 0.3, knee: 0.24, heel: 0.2, clear: 0.14, twist: 0.16, sink: 0.2, bob: 0.024 } }
];
export const WALLRUNS = Object.fromEntries(kinds.map(k => [k.id, k]));
// reach = m from the middle of the body to a wall it takes, low, tall = m over the feet where there has to be wall, least = m/s along it to begin, ends = m/s at which it is over, long = m of wall it needs ahead, into = how much of the way may go into the wall (1 = straight at it), away = how much of the controls may go away from it,
// falls = m/s down from which nobody catches a wall any more, after = s in the air before it, pull, late = m/s2 down for the first part of it and at its end, lets = m/s off the wall at the end, tires = share of the speed that is lost
export const WALL = { reach: 0.62, low: 0.05, tall: 1.25, least: 3, ends: 2, long: 1, into: 0.77, away: 0.6, falls: 3.2, after: 0.1, pull: 2.9, late: 6.5, lets: 0.7, tires: 0.14, jump: [2.9, 2.6] };   // jump = m/s up and off the wall
const { abs, hypot } = Math, FIRST = 0.4;   // FIRST = steps before the first foot is there

// The wall to run along for somebody who goes (vx, vz) and wants to go (wx, wz). null = there is none. walled = ways out of walls that were used since the ground, sure = it is known that there is a run, only the wall is looked for
export function findWallrun(walls, { x, y, z, vx, vz, wx, wz, radius = 0.28, walled = [], sure = false, reach = WALL.reach, long = WALL.long }) {
  const v = hypot(vx, vz), w = hypot(wx, wz);
  if (v < WALL.least || w < 0.3) return null;
  let best = null;
  for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const into = -(vx * nx + vz * nz) / v, wants = -(wx * nx + wz * nz) / w;
    if (into > WALL.into || into < (sure ? -0.7 : -0.2) || wants < (sure ? -0.7 : -0.15) || walled.some(o => o.nx === nx && o.nz === nz)) continue;
    const wall = wallAt(walls, { x, y, z, dx: -nx, dz: -nz, reach, low: WALL.low, tall: WALL.tall });
    if (!wall || wall.nx !== nx || wall.nz !== nz || !sure && wall.d > radius + 0.22 && into < 0.06 || best && best.d <= wall.d) continue;
    const { tx, tz } = wall, along = Math.sign(vx * tx + vz * tz) || 1, ahead = along > 0 ? wall.to : -wall.from;
    if (abs(vx * tx + vz * tz) < WALL.least || (wx * tx + wz * tz) * along / w < 0.35 || ahead < long) continue;
    best = { ...wall, x: tx * along, z: tz * along, side: Math.sign((tz * nx - tx * nz) * along), ahead };
  }
  return best;
}
export function pickWallrun(q, last = '', random = Math.random) {
  const all = kinds.filter(k => k.fits?.(q) ?? true), other = all.filter(k => k.id !== last), list = other.length ? other : all;
  let left = random() * list.reduce((sum, k) => sum + k.odds, 0);
  return list.find(k => (left -= k.odds) < 0) ?? list[0];
}
export function startWallrun(kind, { box, nx, nz, d, top, x, z, side, ahead }, { speed = 5, n = 1, seed = Math.random() } = {}) {
  const { vary } = seeded(seed);
  return { kind, id: kind.id, n, seed, vary, side, nx, nz, x, z, d, box, top, ahead, t: 0, time: kind.time * (1 + 0.08 * vary[2]), speed, from: speed, gone: 0, steps: -FIRST, stride: kind.stride * (1 + 0.09 * vary[0]), off: kind.off + 0.02 * vary[1] };
}
// m/s up at the beginning, vy = what is left of the jump
export const riseOf = ({ kind, vary }, vy) => clamp(vy, kind.rise * 0.65, kind.rise) * (1 + 0.05 * vary[1]);
// light = share of it that is left, for a game where somebody can run longer: state.time and state.light can be changed in person.onWallRun
export const pullOf = ({ t, time, light = 1 }) => light * (WALL.pull + (WALL.late - WALL.pull) * clamp((t / time - 0.55) / 0.45, 0, 1) ** 2);
// One step of its clock for somebody at x, y, z whose controls go (wx, wz). false = it is over. led = the place comes from elsewhere, so it ends elsewhere too
export function stepWallrun(s, dt, walls, { x, y, z, wx = 0, wz = 0, v, led = false }) {
  s.t += dt;
  const wall = wallAt(walls, { x, y, z, dx: -s.nx, dz: -s.nz, reach: 1, low: WALL.low, tall: WALL.tall * 0.8 });
  if (wall && wall.nx === s.nx && wall.nz === s.nz) { s.d = wall.d; s.box = wall.box; s.top = wall.top; s.ahead = s.x * wall.tx + s.z * wall.tz > 0 ? wall.to : -wall.from; } else if (!led) return false;
  s.speed = v; s.gone += v * dt; s.steps += v * dt / s.stride;
  if (led) return true;
  const w = hypot(wx, wz);
  return s.t < s.time && v > WALL.ends && s.ahead > 0.12 && w > 0.3 && (wx * s.x + wz * s.z) / w > 0.2 && (wx * s.nx + wz * s.nz) / w < WALL.away;
}
// m/s it goes along the wall
export const paceOf = ({ from, t, time }) => from * (1 - WALL.tires * clamp(t / time, 0, 1));
// Where the left hand slides over the wall, in the world, and the way out of the wall there. null = not now
export function handOnWall({ kind, d, nx, nz, x, z, t, time, steps, vary }, at, eye = 1.62, to = {}) {
  if (kind.hand !== 'wall' || t < 0.06 || t > time - 0.12) return null;
  const far = 0.38 + 0.05 * vary[2] + 0.05 * Math.sin(steps * Math.PI);
  to.x = at.x - nx * d + x * far; to.z = at.z - nz * d + z * far; to.y = at.y + eye - 0.22 + 0.05 * vary[0] + 0.03 * Math.cos(steps * Math.PI);
  to.nx = nx; to.nz = nz; to.dx = x; to.dz = z;
  return to;
}

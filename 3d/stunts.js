// Rolls, flips and jumps off a wall. Only numbers, no three.js, runs in Node. person.js moves the person and the eyes by them, moves/stunt.js the body of somebody seen from the outside.
//   person.roll(move)  the second press of the dodge: a roll that way;  person.flip(move)  the second press of the jump: a flip that way;  person.wallJump(move)  the same key in the air beside a wall;  person.stunt('roll-front', { move })  exactly this one, false = not now
//   person.stunting = null or the state below;  person.tucked = 1 the weapon is at the chest and cannot shoot;  person.around = false the view of the player stays level
//
// Every move has one file in moves/ with `kinds`, a list of its variants. A kind =
//   id, name, of: 'roll' | 'flip' | 'wall', way: 'ahead' | 'back' | 'aside', odds: how often it comes among those of the same `of` and `way`, never twice in a row, fits(q): whether it may come now, q = { speed: m/s that way, high: m it falls or 0, low: it begins in a crouch or a slide }
//   roll: time: s, free: s from when another move may break it off, down: s when the back is on the ground (onStuntDown), hold: [from, to] s in which the body goes by its middle instead of under the eyes
//   flip: off: s on the ground before the feet leave it (left out when it comes out of a jump), leap: m/s up, ends: s after the landing until it is over, free: s after the landing from when another move may break it off. How long it flies follows from the ground under it
//   wall: what it needs is at the top of moves/wall-jump.js, fits(q) gets { along: m/s along the wall, into: m/s at it, room: m of wall ahead }. `free` is s after the feet left the wall, flips: true = it goes around like a flip after that
//   go: m/s it goes at least, most: m/s at most, pace(s): times that speed now, aims: true = aiming goes on
//   whole(s, to): how the whole body is turned around its middle, to.pitch (minus = forwards), to.roll (minus = to the right), to.yaw, rad, all of it: a forward roll ends at -2 PI. The view of the player goes with it, view(s, to) = otherwise
//   middle(s): m of the middle of the body over the feet, 1 stands. reach(s): m from there to the eyes, 0.62 stands, 0.4 curled up. The eyes come from these two and `whole`, eyes(s, to) may change them, to = { x, y, z } from the feet, seen from its front
//   rest(s): 1 = the lowest part of the body lies on the ground, whatever `middle` says, for a roll
//   tuck(s): 0 to 1 the weapon at the chest
//   placed: true = pose() gives the trunk, the head and the feet as they really are, all the way around, and the body hangs under the eyes, so `eyes` has to be exact. `whole` is then only for the view, `hold` for how low it is
//   over: it can go over things and up onto them. { at: [when the body comes down on the thing, when it leaves it, when the feet are down behind it], s on the clock of the kind, near and past: m from the near and the far edge to the person at the first two }.
//     The person goes the way of rollAt() in vault.js then, and the clock of the kind runs slower or quicker, so that it fits. Feet up, body on the ground and feet down are then on the thing, over it and behind it
//   pose(p, b, s): the posture as if the body stood upright, `whole` turns all of it with the head, the legs and the weapon. acrobat.js has hang() for legs and trunk() for the rest. p comes as the moves under this one left it, so feet with lift 0 go on running or standing
//   seen(p, b, s): the same for somebody seen from the outside, instead of `pose` and always `placed`, see moves/tumble.js. The own body of the player keeps `pose`
// The state s = { kind, id, n, seed, vary: [-1 to 1, three times] = how this one differs from the others, side: 1 or -1 which side it goes to or over, t: s since the beginning, clock: null or the s that the three parts of `over` take, real: s since the beginning with a clock, plan: its way over a thing, speed: m/s, high,
//   x, z: where it goes in the world, yaw: where its front looks in the world (in b.stunt both seen from the figure),
//   off: the feet have left the ground, air: s since then, left: s until they are down again, u: 0 to 1 share of the flight, landed: s since the landing or -1, over: m over the ground, middle, loose: how much it goes by its middle,
//   nx, nz: the way out of the wall, tx, tz: along it where the body goes, both as x, z above, gap: m from the wall to the middle of the body, along, rise: m it went along it and up since the beginning, slide: m/s along it in that moment, wall: its box, only for a jump off a wall. There `off` = the feet have left the wall
//   fails: '' or how a flip goes wrong: 'under' = it does not come around, 'over' = it goes around too far, lands: on what it comes down then, 'back' | 'belly' | 'side', axis: rad from its front to where the head points when it lies there, falls: m/s down, downs: s from when the feet would stand until the body hits the ground }
// Every flip can go wrong, a kind needs nothing for it. moves/crash.js is the body in it, lie.js what comes after
import { clamp, soft } from './moves/gait.js';
import { kinds as rollFront } from './moves/roll-front.js';
import { kinds as rollBack } from './moves/roll-back.js';
import { kinds as frontflip } from './moves/frontflip.js';
import { kinds as sideflip } from './moves/sideflip.js';
import { kinds as backflip } from './moves/backflip.js';
import { kinds as wallJump } from './moves/wall-jump.js';

export const STUNTS = Object.fromEntries([...rollFront, ...rollBack, ...frontflip, ...sideflip, ...backflip, ...wallJump].map(k => [k.id, k]));
const G = 9.81, STANDS = 1, REACH = 0.62, FACE = 0.09;   // m of the middle, from there to the eyes and how far they are in front of it

// Which way of the controls it is. Rolls to a side are rolls ahead by somebody who turns that way
export function wayOf(of, { x = 0, y = 0 } = {}) {
  if (Math.hypot(x, y) < 0.3) return of === 'roll' ? 'ahead' : 'back';
  return of === 'flip' && Math.abs(x) > Math.abs(y) ? 'aside' : y > 0.3 ? 'back' : 'ahead';
}
export function pickStunt(of, way, q, last = '', random = Math.random) {
  const all = Object.values(STUNTS).filter(k => k.of === of && k.way === way && (k.fits?.(q) ?? true)), other = all.filter(k => k.id !== last), list = other.length ? other : all;
  let left = random() * list.reduce((sum, k) => sum + (k.odds ?? 1), 0);
  return list.find(k => (left -= k.odds ?? 1) < 0) ?? list[0] ?? null;
}
// One number says all that another game needs to see the same: seed = degrees from where the person looks to where it goes, to the right, and behind the point what is chance in it
// Whole turns in it are the clock of a roll over something, in steps of TICK
// The same for a flip that goes wrong, a flip has no clock
const FAILS = ['', 'under', 'over'];
export const failOf = seed => FAILS[Math.floor(seed / 360)] ?? '', failing = (seed, fails) => seed % 360 + 360 * FAILS.indexOf(fails);
export const landsOn = ({ way }, fails) => !fails ? '' : way === 'aside' ? 'side' : (way === 'ahead') === (fails === 'under') ? 'back' : 'belly';
const TICK = 0.04, LEAST = [0.2, 0.16, 0.12], parts = clock => clock.map((s, i) => clamp(Math.ceil((s - LEAST[i]) / TICK - 0.01), 0, 19));
export const seedOf = ({ x, y }, chance, clock = null) => (Math.round(Math.atan2(x, -y) * 180 / Math.PI) + 360) % 360 + Math.min(0.999, chance) + (clock ? 360 * (1 + parts(clock).reduce((sum, n, i) => sum + n * 20 ** i, 0)) : 0);
export function clockOf(seed) { const n = Math.floor(seed / 360) - 1; return n >= 0 && n < 8000 ? LEAST.map((s, i) => s + Math.floor(n / 20 ** i) % 20 * TICK) : null; }
export function seeded(seed) {
  const a = Math.floor(seed) * Math.PI / 180, k = seed - Math.floor(seed), off = n => { const v = Math.sin((k + 0.1) * n) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
  return { move: { x: Math.sin(a), y: -Math.cos(a) }, vary: [off(12.9898), off(78.233), off(37.719)] };
}
export const flightOf = (vy, over) => (vy + Math.sqrt(Math.max(0, vy * vy + 2 * G * Math.max(0, over)))) / G;   // s until it is down
export const startStunt = (kind, { n = 1, vary = [0, 0, 0], side = 1, x = 0, z = -1, yaw = 0, speed = 0, high = 0, seed = 0, clock = null, fails = '' } = {}) => {
  const lands = landsOn(kind, fails);
  const s = { kind, id: kind.id, n, seed, vary, side: side || 1, t: 0, clock, real: 0, plan: null, speed, high, x, z, yaw, off: false, air: 0, left: 0, u: 0, landed: -1, over: 0, middle: STANDS, loose: 0, fails, lands, axis: lands === 'back' ? Math.PI : lands === 'side' ? (fails === 'under' ? 1 : -1) * (side || 1) * Math.PI / 2 : 0, falls: 0, downs: TOPPLES };
  s.middle = kind.middle?.(s) ?? STANDS;
  return s;
};
// The time of the kind when it goes over something: smooth through the moments of `over`, never back
function timeOf({ kind: { over: { at }, time }, clock, real }) {
  const x = [0, clock[0], clock[0] + clock[1], clock[0] + clock[1] + clock[2]], y = [0, ...at], rest = time - at[2];
  if (real >= x[3]) { const m = pace(2), u = real - x[3], h = Math.max(0.05, rest); return at[2] + u + (m - 1) * h * 0.25 * (1 - Math.exp(-u / h / 0.25)); }
  function pace(i) { return (y[i + 1] - y[i]) / (x[i + 1] - x[i]); }
  const slope = i => { const a = i ? pace(i - 1) : pace(0), b = i < 3 ? pace(i) : a; return 2 * a * b / (a + b); };
  const i = real < x[1] ? 0 : real < x[2] ? 1 : 2, h = x[i + 1] - x[i], k = (real - x[i]) / h, q = k * k, c = q * k;
  return y[i] * (2 * c - 3 * q + 1) + y[i + 1] * (3 * q - 2 * c) + h * (slope(i) * (c - 2 * q + k) + slope(i + 1) * (c - q));
}
// How a flip that goes wrong turns: share of a whole turn when the feet would stand, and when it lies. TOPPLES = s over the feet, FLAT = m the middle of a lying body is over the ground
const TURNS = { under: [0.64, 0.75], over: [1.05, 1.25] }, TOPPLES = 0.36, FLAT = 0.16, fallen = s => clamp(s.landed / s.downs, 0, 1);
function turnOf(s) { const [air, down] = TURNS[s.fails]; return s.landed < 0 ? air : air + (down - air) * fallen(s); }
// How the whole body is turned now, all of it with what goes wrong
export function wholeOf(s, to) {
  to.pitch = to.yaw = to.roll = 0; s.kind.whole(s, to);
  if (s.fails) to[s.kind.way === 'aside' ? 'roll' : 'pitch'] *= turnOf(s);
  return to;
}
// One step of its clock. flying = the feet are off the ground, vy m/s up, over = m over it. false = it is over
export function stepStunt(s, dt, flying, vy, over) {
  const { kind } = s;
  if (s.clock) { s.real += dt; s.t = timeOf(s); } else s.t += dt;
  s.over = over;
  if (kind.of !== 'roll') {
    if (s.off && s.landed < 0) { if (flying) s.falls = Math.max(0, -vy); s.air += dt; s.left = flightOf(vy, over); s.u = Math.max(s.u, s.air / (s.air + s.left)); if (!flying) { s.landed = s.left = 0; s.u = 1; } } else if (s.landed >= 0) s.landed += dt;
    s.loose = (kind.of === 'flip' || kind.flips) && s.off && (s.landed < 0 || s.fails) ? soft(s.air / 0.1) * (s.fails ? 1 : soft(s.left / 0.12)) : 0;
  } else { const [from, to] = kind.hold; s.loose = soft((s.t - from) / 0.1) * soft((to - s.t) / 0.1); s.u = clamp(s.t / kind.time, 0, 1); }
  s.middle = kind.middle?.(s) ?? STANDS;
  if (s.fails && s.landed >= 0) {   // nothing stops it: it falls on, or goes over its feet
    if (s.fails === 'under') s.downs = (Math.sqrt(s.falls ** 2 + 2 * G * (STANDS - FLAT)) - s.falls) / G;
    s.middle = s.fails === 'under' ? Math.max(FLAT, STANDS - s.falls * s.landed - G * s.landed ** 2 / 2) : FLAT + (STANDS - FLAT) * Math.max(0, Math.cos((turnOf(s) - 1) * 2 * Math.PI));
    return s.landed < s.downs;
  }
  return kind.of !== 'roll' ? s.landed < kind.ends : s.t < kind.time;
}
export const stuntFree = ({ kind, t, landed, clock, fails, off, air }) => kind.of === 'wall' && !kind.flips ? off && air >= kind.free : fails && off ? false : clock && t < kind.over.at[2] ? false : kind.of !== 'roll' ? landed >= (kind.free ?? 0.08) : t >= kind.free;
// Where the eyes are from the feet, seen from the front of the body (x right, z back), and how the head is turned: { x, y, z, pitch, yaw, roll }. tall = height of the eyes of somebody who stands
export function eyesOf(s, to, tall = 1.62) {
  const { kind } = s, k = tall / 1.62, r = kind.reach?.(s) ?? REACH;
  wholeOf(s, to);
  const { sin, cos } = Math, a = to.pitch, c = to.roll, up = r * cos(c);
  to.x = -r * sin(c) * k; to.y = (s.middle + up * cos(a) + FACE * sin(a)) * k; to.z = (up * sin(a) + FACE * (1 - cos(a))) * k;
  if (s.fails && s.off) { if (s.landed >= 0) to.y = Math.max(to.y, 0.3 * fallen(s) * k); return to; }
  kind.eyes?.(s, to);
  if (kind.view) { to.pitch = to.yaw = to.roll = 0; kind.view(s, to); }
  return to;
}

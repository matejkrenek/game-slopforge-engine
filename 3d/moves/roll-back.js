// Rolls backwards, over a shoulder or straight over the back, and up on the feet again.
// Nobody drew the way of the body here. A roll says how the trunk turns and folds, how the legs go and when the feet stand, and bake() finds the rest as the ground does it: the lowest part of the back lies on it and does not slip there,
// so the hips rise over the shoulders and the body travels as far as its own back is long. The eyes, the way of the person and the legs all come from that one motion, so `placed`: the trunk goes around by itself, see stunts.js.
//   ROLLS.back = { name, odds, fits, rate: times quicker than the times below, time: s, free, aims: [from, to] s in which the weapon is up,
//     goes: `over` of stunts.js, s as below,
//     pelvis, chest: rad back from upright, 2 PI = all the way around, nod = the chin to the chest, turn: rad the hips and the shoulders turn to its side, side: rad they fall to it, tip: rad the head is held away from it,
//     high: m the legs hold the hips over the ground, 0 = they do not, go: m/s back while they do, R, L: [s, rad of the thigh ahead from the hip, rad of the knee, rad to the side], lift: s the foot leaves the ground, plant: s it is there again, feet: where it stands at the end from under the hips, [x, z] }
// They are written for a roll over the right shoulder, over the left one it is all in the mirror
import { clamp, mix, soft, track } from './gait.js';
import { SEEN } from './rolls-seen.js';
import { tumble } from './tumble.js';

const { sin, cos, max, abs, exp, log, hypot, PI } = Math, TAU = PI * 2, RATE = 240;
// The body in metres as the parts of the puppet have it, x to the right, y up, z back. Points that may lie on the ground: [part, x, y, z, how thick it is there]
const SIZE = { chest: [0, 0.232, -0.003], neck: [0, 0.349, -0.079], thigh: 0.111, upper: 0.434, lower: 0.442, ankle: 0.073, eyes: [0, 0.125, -0.095], arms: [0, 0.232, -0.068] }, TOES = 0.18;
const BACK = [['pelvis', -0.09, -0.02, 0.0, 0.115], ['pelvis', 0.09, -0.02, 0.0, 0.115], ['pelvis', 0, 0.12, 0.0, 0.11], ['chest', 0, 0.02, 0.01, 0.115], ['chest', -0.1, 0.14, 0.01, 0.115], ['chest', 0.1, 0.14, 0.01, 0.115], ['chest', -0.15, 0.23, -0.03, 0.09], ['chest', 0.15, 0.23, -0.03, 0.09], ['chest', 0, 0.28, -0.03, 0.075], ['head', 0, 0.12, -0.03, 0.105]];

export const ROLLS = {
  // Over one shoulder, the head goes out of the way. One leg stays folded under, the other one swings over and pulls the body after it, up through one knee
  'roll-back': {
    name: 'Roll back over the shoulder', odds: 3, goes: { at: [0.34, 0.7, 0.88], near: -0.05, past: -0.1 }, rate: 1.18, free: 1.12,
    time: 1.3,
    pelvis: [[0, 0], [0.12, 0.02], [0.28, 0.25], [0.42, 1.0], [0.56, 2.15], [0.7, 3.5], [0.82, 4.6], [0.94, 5.35], [1.08, 5.85], [1.3, TAU]],
    chest: [[0, -0.08], [0.12, -0.38], [0.28, -0.42], [0.42, 0.2], [0.56, 1.25], [0.7, 2.5], [0.82, 3.75], [0.94, 4.85], [1.08, 5.65], [1.3, TAU - 0.08]],
    nod: [[0, 0], [0.2, -0.25], [0.4, -0.8], [0.8, -0.85], [0.95, 0.1], [1.1, 0.3], [1.3, 0]],
    turn: [[0, 0], [0.3, 0.2], [0.6, 0.45], [0.85, 0.4], [1.3, 0]], side: [[0, 0], [0.35, 0.08], [0.6, 0.5], [0.8, 0.45], [1, 0.1], [1.3, 0]], tip: [[0, 0], [0.35, 0.1], [0.6, 0.7], [0.8, 0.7], [1, 0], [1.3, 0]],
    high: [[0, 0.925], [0.12, 0.72], [0.22, 0.42], [0.32, 0.14], [0.36, 0], [0.76, 0], [0.84, 0.5], [0.92, 0.49], [1.0, 0.55], [1.12, 0.7], [1.3, 0.925]], go: [[0, 0], [0.14, 1.9], [0.32, 2.5], [0.9, 2.2], [1.02, 1.4], [1.3, 0]],
    R: [[0, 0, 0, 0], [0.3, 1.5, 2.1, 0.12], [0.5, 1.85, 2.15, 0.15], [0.7, 1.95, 2.1, 0.15], [0.85, 1.7, 1.9, 0.1], [1, 1.2, 1.9, 0.1]],
    L: [[0, 0, 0, 0], [0.25, 1.1, 0.8, 0.05], [0.42, 1.5, 0.45, 0.05], [0.56, 1.75, 0.35, 0.05], [0.7, 1.9, 0.4, 0.05], [0.85, 1.6, 0.5, 0.05], [1, 1, 0.6, 0.05]],
    lift: { R: 0.3, L: 0.2 }, plant: { R: 0.96, L: 0.86 }, feet: { R: [0.17, -0.16], L: [-0.17, 0.14] }
  },
  // Straight over the back, small as a ball: knees to the chest, both hands push beside the ears, down on both feet at once
  'roll-back-tuck': {
    name: 'Roll back in a ball', odds: 2, goes: { at: [0.32, 0.64, 0.83], near: -0.05, past: -0.1 }, rate: 1.16, free: 1.06,
    time: 1.25,
    pelvis: [[0, 0], [0.12, 0.1], [0.28, 0.35], [0.4, 1.05], [0.52, 2.15], [0.64, 3.35], [0.76, 4.5], [0.88, 5.3], [1.02, 5.85], [1.25, TAU]],
    chest: [[0, -0.08], [0.12, -0.45], [0.28, -0.55], [0.4, 0.1], [0.52, 1.15], [0.64, 2.3], [0.76, 3.55], [0.88, 4.7], [1.02, 5.55], [1.25, TAU - 0.08]],
    nod: [[0, 0], [0.2, -0.4], [0.38, -0.95], [0.75, -1], [0.92, 0], [1.05, 0.35], [1.25, 0]],
    turn: [[0, 0], [0.5, 0.06], [1.25, 0]], side: [[0, 0], [0.55, 0.1], [1.25, 0]], tip: [[0, 0], [0.55, 0.2], [0.8, 0.1], [1.25, 0]],
    high: [[0, 0.925], [0.12, 0.66], [0.22, 0.34], [0.3, 0.12], [0.34, 0], [0.7, 0], [0.78, 0.5], [0.87, 0.48], [0.96, 0.53], [1.07, 0.69], [1.25, 0.925]], go: [[0, 0], [0.13, 2], [0.3, 2.5], [0.82, 2.2], [0.95, 1.3], [1.25, 0]],
    R: [[0, 0, 0, 0], [0.3, 1.9, 2.2, 0.1], [0.45, 2.15, 2.3, 0.1], [0.6, 2.25, 2.2, 0.1], [0.74, 2, 1.75, 0.1], [0.9, 1.6, 1.6, 0.1]],
    L: [[0, 0, 0, 0], [0.28, 1.85, 2.1, 0.12], [0.45, 2.1, 2.2, 0.12], [0.6, 2.2, 2.1, 0.12], [0.74, 1.95, 1.65, 0.12], [0.9, 1.6, 1.5, 0.12]],
    lift: { R: 0.28, L: 0.25 }, plant: { R: 0.85, L: 0.82 }, feet: { R: [0.18, -0.02], L: [-0.18, 0.04] }
  },
  // Down on the back with the weapon on the target between the knees, a moment there, and only then over the shoulder
  'roll-back-guard': {
    name: 'Roll back, weapon up on the ground', odds: 1.2, fits: q => q.speed < 4 && !q.over, rate: 1.1, free: 1.54, aims: [0.42, 0.88],
    time: 1.75,
    pelvis: [[0, 0], [0.12, 0.02], [0.28, 0.3], [0.42, 0.95], [0.54, 1.3], [0.72, 1.38], [0.84, 1.3], [0.98, 2.3], [1.12, 3.6], [1.24, 4.65], [1.36, 5.35], [1.5, 5.85], [1.75, TAU]],
    chest: [[0, -0.08], [0.12, -0.35], [0.28, -0.35], [0.42, 0.25], [0.54, 0.72], [0.72, 0.78], [0.84, 0.72], [0.98, 1.35], [1.12, 2.55], [1.24, 3.8], [1.36, 4.85], [1.5, 5.65], [1.75, TAU - 0.08]],
    nod: [[0, 0], [0.28, 0.1], [0.45, -0.3], [0.54, -0.68], [0.84, -0.72], [1.2, -0.85], [1.37, 0.1], [1.52, 0.3], [1.75, 0]],
    turn: [[0, 0], [0.5, 0.05], [0.84, 0.08], [1.05, 0.42], [1.28, 0.4], [1.75, 0]], side: [[0, 0], [0.84, 0.05], [1.05, 0.5], [1.22, 0.45], [1.42, 0.1], [1.75, 0]], tip: [[0, 0], [0.84, 0], [1.05, 0.7], [1.22, 0.7], [1.42, 0], [1.75, 0]],
    high: [[0, 0.925], [0.12, 0.72], [0.22, 0.42], [0.32, 0.14], [0.36, 0], [1.18, 0], [1.26, 0.5], [1.34, 0.49], [1.42, 0.55], [1.54, 0.7], [1.75, 0.925]], go: [[0, 0], [0.14, 1.9], [0.32, 2.5], [1.32, 2.2], [1.44, 1.4], [1.75, 0]],
    R: [[0, 0, 0, 0], [0.32, 1.45, 1.6, 0.3], [0.54, 1.0, 1.65, 0.5], [0.8, 0.95, 1.65, 0.5], [0.98, 1.9, 2.15, 0.15], [1.12, 1.95, 2.1, 0.15], [1.27, 1.7, 1.9, 0.1], [1.42, 1.2, 1.9, 0.1]],
    L: [[0, 0, 0, 0], [0.3, 1.3, 1.1, 0.3], [0.54, 0.95, 1.35, 0.48], [0.8, 0.9, 1.3, 0.48], [0.98, 1.75, 0.5, 0.08], [1.12, 1.9, 0.4, 0.05], [1.27, 1.6, 0.5, 0.05], [1.42, 1, 0.6, 0.05]],
    lift: { R: 0.34, L: 0.24 }, plant: { R: 1.38, L: 1.28 }, feet: { R: [0.17, -0.16], L: [-0.17, 0.14] }
  },
  // With speed: both legs whip over, the hands push off and he comes over them onto his feet without a crouch, ready to run on
  'roll-back-spring': {
    name: 'Roll back off the hands', odds: 2, fits: q => (q.speed > 1.8 || q.high > 1) && !q.over, rate: 1.12, free: 0.92,
    time: 1.1,
    pelvis: [[0, 0], [0.1, 0.1], [0.24, 0.5], [0.36, 1.35], [0.47, 2.5], [0.57, 3.5], [0.67, 4.15], [0.78, 4.8], [0.9, 5.5], [1.1, TAU]],
    chest: [[0, -0.08], [0.1, -0.35], [0.24, -0.3], [0.36, 0.5], [0.47, 1.65], [0.57, 2.75], [0.67, 3.55], [0.78, 4.45], [0.9, 5.35], [1.1, TAU - 0.08]],
    nod: [[0, 0], [0.2, -0.4], [0.34, -0.95], [0.6, -0.95], [0.78, 0.2], [0.92, 0.4], [1.1, 0]],
    turn: [[0, 0], [0.45, 0.12], [1.1, 0]], side: [[0, 0], [0.45, 0.16], [0.7, 0.1], [1.1, 0]], tip: [[0, 0], [0.45, 0.25], [0.7, 0.1], [1.1, 0]],
    high: [[0, 0.925], [0.1, 0.7], [0.18, 0.42], [0.26, 0.13], [0.3, 0], [0.55, 0], [0.66, 0.72], [0.76, 0.8], [0.9, 0.82], [1.1, 0.925]], go: [[0, 0], [0.11, 2.4], [0.27, 3], [0.62, 2.2], [0.8, 1.9], [1.1, 0]],
    R: [[0, 0, 0, 0], [0.26, 1.7, 1.9, 0.08], [0.38, 2.15, 1.7, 0.06], [0.5, 2.2, 0.8, 0.05], [0.6, 1.8, 0.3, 0.05], [0.75, 1.5, 0.35, 0.06]],
    L: [[0, 0, 0, 0], [0.24, 1.7, 1.7, 0.08], [0.38, 2.1, 1.5, 0.06], [0.5, 2.1, 0.6, 0.05], [0.6, 1.65, 0.25, 0.05], [0.75, 1.4, 0.35, 0.06]],
    lift: { R: 0.24, L: 0.2 }, plant: { R: 0.8, L: 0.75 }, feet: { R: [0.15, -0.12], L: [-0.15, 0.12] }
  }
};

const turned = ([x, y, z], { pitch, yaw, roll }) => {   // as Euler YXZ
  let a = x * cos(roll) - y * sin(roll), b = x * sin(roll) + y * cos(roll);
  const h = b * cos(pitch) - z * sin(pitch), d = b * sin(pitch) + z * cos(pitch);
  return [a * cos(yaw) + d * sin(yaw), h, d * cos(yaw) - a * sin(yaw)];
};
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

function read(roll) {
  const curves = {};
  for (const k of ['pelvis', 'chest', 'nod', 'turn', 'side', 'tip', 'high', 'go']) curves[k] = track(roll[k]);
  for (const s of ['R', 'L']) curves[s] = [1, 2, 3].map(i => track(roll[s].map(k => [k[0], k[i]])));
  return curves;
}
// How the arms hang from the eyes, somebody who stands is `still`
const armsOf = (chest, head) => { const a = turned(SIZE.arms, chest), n = turned(SIZE.neck, chest), e = turned(SIZE.eyes, head); return [0, 1, 2].map(i => a[i] - n[i] - e[i]); };
const still = armsOf({ pitch: -0.27, yaw: 0, roll: 0 }, { pitch: 0, yaw: 0, roll: 0 });

// Every number of one roll 240 times a second, as rows of KEYS. Places are from the feet of the person, who goes with the middle of the body
const KEYS = ['way', 'speed', 'whole', 'view', 'ex', 'ey', 'ez', 'pp', 'py', 'pr', 'cp', 'cy', 'cr', 'hp', 'hy', 'hr', 'Rx', 'Ry', 'Rz', 'Rb', 'Lx', 'Ly', 'Lz', 'Lb'], WIDE = KEYS.length, K = Object.fromEntries(KEYS.map((k, i) => [k, i]));
function bake(roll) {
  const c = read(roll), n = Math.ceil(roll.time * RATE), out = [];
  let z = 0, was = null;
  for (let i = 0; i <= n; i++) {
    const t = i / RATE, turn = c.turn(t), side = c.side(t), pelvis = { pitch: c.pelvis(t), yaw: -turn, roll: -side * 0.5 }, chest = { pitch: c.chest(t), yaw: -turn * 0.6, roll: -side }, head = { pitch: chest.pitch + c.nod(t), yaw: -turn * 0.3, roll: c.tip(t) - side };
    const joint = { pelvis: [0, 0, 0] }, turns = { pelvis, chest, head };
    joint.chest = turned(SIZE.chest, pelvis); joint.head = add(joint.chest, turned(SIZE.neck, chest));
    const at = BACK.map(([part, px, py, pz, thick]) => { const p = add(joint[part], turned([px, py, pz], turns[part])); p[1] -= thick; return p; });
    // The lowest points carry it, several near each other share it
    const sharp = 60, deep = at.map(p => exp(-p[1] * sharp)), all = deep.reduce((a, b) => a + b, 0), lies = log(all) / sharp - 0.012, high = c.high(t), on = soft((lies - high + 0.05) / 0.05), y = mix(max(high, lies), lies, on);
    if (was) z += mix(c.go(t) / RATE, -at.reduce((sum, p, k) => sum + (p[2] - was[k][2]) * deep[k], 0) / all, on);
    was = at;
    const o = { t, turns, hips: [0, y, z], eyes: add([0, y, z], add(joint.head, turned(SIZE.eyes, head))) };
    o.middle = z + (joint.chest[2] + turned([0, 0.22, 0], chest)[2]) * 0.6 + joint.head[2] * 0.1;
    out.push(o);
  }
  // The person goes with the middle of the trunk, evenly, and is under the eyes at both ends
  const first = out[0], last = out[n], M = Math.round(0.07 * RATE), at = i => out[clamp(i, 0, n)].middle, way = out.map((o, i) => { let sum = 0; for (let k = -M; k <= M; k++) sum += at(i + k); const u = soft(i / n); return sum / (2 * M + 1) + mix(first.eyes[2] - first.middle, last.eyes[2] - last.middle, u); });
  const from = way[0], data = new Float32Array((n + 1) * WIDE), aims = roll.aims;
  out.forEach((o, i) => {
    const { t, turns: { pelvis, chest, head }, eyes, hips } = o, row = i * WIDE, set = (k, v) => { data[row + K[k]] = v; }, whole = mix(pelvis.pitch, chest.pitch + 0.08, 0.6);
    set('way', way[i] - from); set('speed', (way[Math.min(n, i + 1)] - way[max(0, i - 1)]) * RATE / 2);
    set('whole', whole); set('view', aims ? whole * soft((t - aims[1] + 0.02) / 0.2) : whole);
    set('ex', eyes[0]); set('ey', eyes[1]); set('ez', eyes[2] - way[i]);
    for (const [k, part] of [['p', pelvis], ['c', chest], ['h', head]]) { set(k + 'p', part.pitch); set(k + 'y', part.yaw); set(k + 'r', part.roll); }
    for (const [s, q] of [['R', 1], ['L', -1]]) {
      const [thigh, knee, wide] = c[s].map(f => f(t)), a = add(hips, add(turned([q * SIZE.thigh, 0, 0], pelvis), turned([q * sin(wide) * SIZE.upper, -cos(thigh) * SIZE.upper - cos(thigh - knee) * SIZE.lower, -sin(thigh) * SIZE.upper - sin(thigh - knee) * SIZE.lower], pelvis)));
      const on = soft((t - roll.plant[s] + 0.12) / 0.12), [fx, fz] = roll.feet[s], end = [fx, SIZE.ankle, last.hips[2] + fz];
      a[1] = max(a[1], mix(SIZE.ankle, TOES, soft((t - roll.plant[s] + 0.4) / 0.1)));   // the toes hang down there
      set(s + 'x', mix(a[0], end[0], on)); set(s + 'y', mix(a[1], end[1], on)); set(s + 'z', mix(a[2], end[2], on) - way[i]); set(s + 'b', wide);
    }
  });
  return { data, n };
}
const ready = Object.fromEntries(Object.entries(ROLLS).map(([id, r]) => [id, bake(r)]));
const now = {};
function sample({ kind: { id }, t }) {
  const { data, n } = ready[id], f = clamp(t * ROLLS[id].rate * RATE, 0, n), i = Math.min(n - 1, f | 0), k = f - i, a = i * WIDE;
  for (let j = 0; j < WIDE; j++) now[KEYS[j]] = data[a + j] + (data[a + j + WIDE] - data[a + j]) * k;
  return now;
}

const HOLDS = [0, 0.02, -0.5], MUZZLE = [0, 0.1, -0.68], SOFT = 0.06;   // m from the middle of the shoulders to the hands and to the end of a pistol
const OFF = 0.12, chest = { pitch: 0, yaw: 0, roll: 0 }, head = { ...chest }, HEEL = 1;   // s a foot takes from standing into the air, rad the heel is up when it lands on the ball
export const kinds = Object.entries(ROLLS).map(([id, roll]) => {
  const { rate, name, odds, fits, aims, goes } = roll, first = Math.min(roll.lift.R, roll.lift.L), down = roll.high.find(([, y]) => !y)[0], up = Math.min(roll.plant.R, roll.plant.L), go = 1.5;
  // Down behind a thing the feet reach for the ground first, the hips are that much higher
  const reaches = s => s.clock ? 0.3 * soft((s.t * rate - goes.at[1] + 0.06) / 0.2) * soft((time - s.t * rate) / 0.3) : 0, { time } = roll;
  return {
    id, name, odds, fits, of: 'roll', way: 'back', placed: true, seen: tumble({ ...roll, ...SEEN[id], over: goes?.at }).pose, over: goes && { ...goes, at: goes.at.map(t => t / rate) }, aims: !!aims, time: roll.time / rate, free: roll.free / rate, down: down / rate, hold: [first / rate, up / rate], go, most: 4.5,
    pace(s) { const v = sample(s).speed * rate / s.speed; return mix(1, v, soft(s.t / 0.16)); },   // it begins as quickly as the person came
    whole(s, to) { to.pitch = sample(s).whole; }, view(s, to) { to.pitch = sample(s).view; },
    eyes(s, to) { const o = sample(s); to.x = o.ex * s.side; to.y = o.ey + reaches(s); to.z = o.ez; },
    tuck(s) { const t = s.t * rate, k = soft(t / 0.16) * soft((up + 0.12 - t) / 0.12); return aims ? k * (1 - soft((t - aims[0] + 0.1) / 0.1) * soft((aims[1] - t) / 0.08)) : k; },
    pose(p, b, s) {
      const o = sample(s), t = s.t * rate, q = s.side, k = soft(t / 0.1) * soft((time - t) / 0.18), { ankle } = b.size, more = 1 + 0.15 * s.vary[1];
      const front = s.yaw, over = o.cp > PI ? TAU : 0, c = cos(front), n = sin(front);
      // p is as the moves under this one left it, near its beginning and its end that is mixed in, so all the angles are the shorter way from upright there
      const put = (part, pitch, yaw, roll) => { part.pitch = mix(part.pitch, pitch - over, k); part.yaw = mix(part.yaw, front + yaw * q * more, k); part.roll = mix(part.roll, roll * q * more, k); };
      put(p.pelvis, o.pp, o.py, o.pr); put(p.chest, o.cp, o.cy, o.cr);
      p.head.pitch = mix(p.head.pitch, o.hp - over - b.pitch, k); p.head.yaw = mix(p.head.yaw, front + o.hy * q * more, k); p.head.roll = mix(p.head.roll, o.hr * q * more, k);
      p.eyes.x *= 1 - k; p.eyes.y *= 1 - k; p.eyes.z *= 1 - k;
      // The hands stay before the chest wherever it is, and with the weapon up they are level
      const level = aims ? soft((t - aims[0] + 0.12) / 0.14) * soft((aims[1] + 0.06 - t) / 0.12) : 0, h = p.hands;
      const held = k * (1 - level), rises = soft((o.cp - 3.6) / 1.2) * 0.6;
      h.pitch = ((o.cp - over) * (1 - rises) + 0.27) * held; h.yaw = p.chest.yaw * held; h.roll = p.chest.roll * held * (1 - rises);
      chest.pitch = p.chest.pitch; chest.yaw = p.chest.yaw; chest.roll = p.chest.roll; head.pitch = o.hp - over; head.yaw = p.head.yaw; head.roll = p.head.roll;
      const hang = armsOf(chest, head), close = 0.13 * soft(t / 0.2) * soft((time - 0.15 - t) / 0.2), off = turned([hang[0] - still[0], hang[1] - still[1], hang[2] - still[2] + close], h);
      const deep = 0.08 - (o.ey + reaches(s) + hang[1] + Math.min(turned(HOLDS, h)[1], turned(MUZZLE, h)[1]) + turned([0, 0, close], h)[1]), lift = deep > SOFT ? deep : deep > -SOFT ? (deep + SOFT) ** 2 / 4 / SOFT : 0;   // neither the hands nor the weapon go into the ground
      h.x = off[0] * held; h.y = (off[1] + lift) * held; h.z = off[2] * held;   // with the weapon up it is before the eyes as the person has it
      if (s.legs?.n !== s.n) s.legs = { n: s.n, ...roll.lift };   // stays with this figure
      for (const [side, a] of b.sides) {
        const own = q > 0 ? side : side === 'R' ? 'L' : 'R', f = p[side], near = b.hips.z * c + b.hips.x * n - b.feet[side].z * c - b.feet[side].x * n;
        if (t < s.legs[own] && t > 0.04 && near < 0.34 * soft((0.8 - b.hips.y) / 0.5)) s.legs[own] = t;   // the hips come down where it stands, so it goes sooner
        const lift = soft((t - s.legs[own]) / OFF), plant = roll.plant[own], ends = soft((time - t) / 0.18);
        f.slack = 0.7;   // the feet stay where they stand while the body leaves them and comes over them again
        if (lift <= 0) { f.down = 1; continue; }
        const w = lift * ends, x = o[own + 'x'] * q, y = o[own + 'y'] + (b.own ? reaches(s) * (1 - soft((t - roll.plant[own] + 0.12) / 0.12)) : 0), z = o[own + 'z'], wx = x * c + z * n, wz = z * c - x * n, stands = t >= plant, on = soft((t - plant + 0.12) / 0.12);
        f.x = mix(f.x, wx, w); f.z = mix(f.z, wz, w); f.y = mix(f.y, y - ankle, w);
        // The knee is bent to the front of the leg, wherever that looks when the body is upside down
        const hx = b.hips.x + a * SIZE.thigh * cos(p.pelvis.yaw), dz = (wz - b.hips.z) * c + (wx - hx) * n, dy = y - b.hips.y, far = hypot(dy, dz) || 1, room = b.own ? w * (1 - on) * max(0, Math.min(0.2, 0.8 - far)) : 0, rise = -dz / far * w, ahead = mix(1, -dy / far, w);
        if (b.own) { const apart = 0.13 * a * w * (1 - on); f.y = max(0, f.y + dy / far * room); f.x += dz / far * room * n + apart * c; f.z += dz / far * room * c - apart * n; }   // own knees are not held right before the eyes
        f.yaw = mix(f.yaw, front - a * 0.12, w); f.up = rise / max(0.02, abs(ahead)); f.out = mix(f.out, o[own + 'b'], w) + (ahead < 0 ? PI : 0);
        f.pivot = mix(1, on, w); f.limb = w * (1 - on); f.flex = mix(-0.45, 0.35, soft((t - plant + 0.35) / 0.2)); f.pitch = mix(f.pitch, -HEEL * on * (1 - soft((t - plant) / 0.24)), w); f.roll *= 1 - w; f.kneel *= 1 - w; f.turns = 0;
        f.down = stands ? 1 : 0;
      }
    }
  };
});

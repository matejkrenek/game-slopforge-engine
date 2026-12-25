// A roll backwards, down over the hips and one shoulder or straight over the back, and up on the feet again. Only numbers, no three.js: person.js moves the eyes by it and the layer at the end of this file the body.
// The hands of a clock are not drawn here by hand: a roll says how the trunk turns and folds, how the legs go and when the feet stand, and bake() finds the rest as the ground does it. The lowest part of the back lies on the ground,
// it does not slip there, and so the hips rise over the shoulders and the body travels as far as its own back is long.
//   ROLLS.shoulder = { time, pelvis, chest, head: rad back from upright, 2 PI = all the way around, nod = the chin against the chest, turn: rad the hips and the shoulders turn to its side, side: rad they fall to it, tip: rad the head is held away from it,
//     high: m the legs hold the hips over the ground, 0 = they do not, go: m/s back while they do, R, L: [s, rad of the thigh ahead from the hip, rad of the knee, rad to the side], lift: s the foot leaves the ground, plant: s it is there again, feet: where it stands at the end, [x, z] }
//   rollBack('shoulder', t, side, to) -> { x, y, z: the hips, from where the feet were, pelvis, chest, head: { pitch, yaw, roll }, R, L: { x, y, z: the ankle, up, on: 0 to 1 it stands } }, side = 1 over the right shoulder, -1 over the left one
import { clamp, mix, soft, track } from './gait.js';

const { sin, cos, max, min, exp, log, sqrt, PI } = Math, RATE = 240;
// The body in metres as the parts of the puppet have it, x to the right, y up, z back. Points that may lie on the ground: [part, x, y, z, how thick it is there]
const SIZE = { hip: 0.943, chest: [0, 0.232, -0.003], neck: [0, 0.349, -0.079], thigh: 0.111, upper: 0.434, lower: 0.442, ankle: 0.073 };
const BACK = [['pelvis', -0.09, -0.02, 0.0, 0.115], ['pelvis', 0.09, -0.02, 0.0, 0.115], ['pelvis', 0, 0.12, 0.0, 0.11], ['chest', 0, 0.02, 0.01, 0.115], ['chest', -0.1, 0.14, 0.01, 0.115], ['chest', 0.1, 0.14, 0.01, 0.115], ['chest', -0.15, 0.23, -0.03, 0.09], ['chest', 0.15, 0.23, -0.03, 0.09], ['chest', 0, 0.28, -0.03, 0.075], ['head', 0, 0.12, -0.03, 0.105]];
const TAU = PI * 2;

export const ROLLS = {
  // Over one shoulder, the head goes out of the way. One leg stays folded under, the other one swings over and pulls the body after it, up through one knee
  shoulder: {
    time: 1.3,
    pelvis: [[0, 0], [0.12, 0.02], [0.28, 0.25], [0.42, 1.0], [0.56, 2.15], [0.7, 3.5], [0.82, 4.6], [0.94, 5.35], [1.08, 5.85], [1.3, TAU]],
    chest: [[0, -0.08], [0.12, -0.38], [0.28, -0.42], [0.42, 0.2], [0.56, 1.25], [0.7, 2.5], [0.82, 3.75], [0.94, 4.85], [1.08, 5.65], [1.3, TAU - 0.08]],
    nod: [[0, 0], [0.2, -0.25], [0.4, -0.8], [0.8, -0.85], [0.95, 0.1], [1.1, 0.3], [1.3, 0]],
    turn: [[0, 0], [0.3, 0.2], [0.6, 0.45], [0.85, 0.4], [1.3, 0]], side: [[0, 0], [0.35, 0.08], [0.6, 0.5], [0.8, 0.45], [1, 0.1], [1.3, 0]], tip: [[0, 0], [0.35, 0.1], [0.6, 0.7], [0.8, 0.7], [1, 0], [1.3, 0]],
    high: [[0, 0.925], [0.12, 0.72], [0.22, 0.42], [0.32, 0.14], [0.36, 0], [0.8, 0], [0.9, 0.35], [1.0, 0.5], [1.12, 0.68], [1.3, 0.925]], go: [[0, 0], [0.15, 1.3], [0.32, 2], [0.9, 2.2], [1.02, 1.4], [1.3, 0]],
    R: [[0, 0, 0, 0], [0.3, 1.5, 2.1, 0.12], [0.5, 1.85, 2.15, 0.15], [0.7, 1.95, 2.1, 0.15], [0.85, 1.7, 1.9, 0.1], [1, 1.2, 1.9, 0.1]],
    L: [[0, 0, 0, 0], [0.25, 1.1, 0.8, 0.05], [0.42, 1.5, 0.45, 0.05], [0.56, 1.75, 0.35, 0.05], [0.7, 1.9, 0.4, 0.05], [0.85, 1.6, 0.5, 0.05], [1, 1, 0.6, 0.05]],
    lift: { R: 0.3, L: 0.2 }, plant: { R: 0.96, L: 0.86 }, feet: { R: [0.17, -0.22], L: [-0.17, 0.2] }
  },
  // Straight over the back, small as a ball: knees to the chest, both hands push beside the ears, down on both feet at once
  tuck: {
    time: 1.25,
    pelvis: [[0, 0], [0.12, 0.1], [0.28, 0.35], [0.4, 1.05], [0.52, 2.15], [0.64, 3.35], [0.76, 4.5], [0.88, 5.3], [1.02, 5.85], [1.25, TAU]],
    chest: [[0, -0.08], [0.12, -0.45], [0.28, -0.55], [0.4, 0.1], [0.52, 1.15], [0.64, 2.3], [0.76, 3.55], [0.88, 4.7], [1.02, 5.55], [1.25, TAU - 0.08]],
    nod: [[0, 0], [0.2, -0.4], [0.38, -0.95], [0.75, -1], [0.92, 0], [1.05, 0.35], [1.25, 0]],
    turn: [[0, 0], [0.5, 0.06], [1.25, 0]], side: [[0, 0], [0.55, 0.1], [1.25, 0]], tip: [[0, 0], [0.55, 0.2], [0.8, 0.1], [1.25, 0]],
    high: [[0, 0.925], [0.12, 0.66], [0.22, 0.34], [0.3, 0.12], [0.34, 0], [0.74, 0], [0.84, 0.38], [0.94, 0.47], [1.06, 0.66], [1.25, 0.925]], go: [[0, 0], [0.15, 1.5], [0.3, 2.2], [0.82, 2.2], [0.95, 1.3], [1.25, 0]],
    R: [[0, 0, 0, 0], [0.3, 1.9, 2.2, 0.1], [0.45, 2.15, 2.3, 0.1], [0.6, 2.25, 2.2, 0.1], [0.74, 2, 1.75, 0.1], [0.9, 1.6, 1.6, 0.1]],
    L: [[0, 0, 0, 0], [0.28, 1.85, 2.1, 0.12], [0.45, 2.1, 2.2, 0.12], [0.6, 2.2, 2.1, 0.12], [0.74, 1.95, 1.65, 0.12], [0.9, 1.6, 1.5, 0.12]],
    lift: { R: 0.28, L: 0.25 }, plant: { R: 0.85, L: 0.82 }, feet: { R: [0.18, -0.02], L: [-0.18, 0.04] }
  },
  // Down on the back with the weapon on the target between the knees, a moment there, and only then over the shoulder
  guard: {
    time: 1.75,
    pelvis: [[0, 0], [0.12, 0.02], [0.28, 0.3], [0.42, 0.95], [0.54, 1.3], [0.72, 1.38], [0.84, 1.3], [0.98, 2.3], [1.12, 3.6], [1.24, 4.65], [1.36, 5.35], [1.5, 5.85], [1.75, TAU]],
    chest: [[0, -0.08], [0.12, -0.35], [0.28, -0.35], [0.42, 0.25], [0.54, 0.72], [0.72, 0.78], [0.84, 0.72], [0.98, 1.35], [1.12, 2.55], [1.24, 3.8], [1.36, 4.85], [1.5, 5.65], [1.75, TAU - 0.08]],
    nod: [[0, 0], [0.28, 0.1], [0.45, -0.3], [0.54, -0.68], [0.84, -0.72], [1.2, -0.85], [1.37, 0.1], [1.52, 0.3], [1.75, 0]],
    turn: [[0, 0], [0.5, 0.05], [0.84, 0.08], [1.05, 0.42], [1.28, 0.4], [1.75, 0]], side: [[0, 0], [0.84, 0.05], [1.05, 0.5], [1.22, 0.45], [1.42, 0.1], [1.75, 0]], tip: [[0, 0], [0.84, 0], [1.05, 0.7], [1.22, 0.7], [1.42, 0], [1.75, 0]],
    high: [[0, 0.925], [0.12, 0.72], [0.22, 0.42], [0.32, 0.14], [0.36, 0], [1.22, 0], [1.32, 0.35], [1.42, 0.5], [1.54, 0.68], [1.75, 0.925]], go: [[0, 0], [0.15, 1.3], [0.32, 2], [1.32, 2.2], [1.44, 1.4], [1.75, 0]],
    R: [[0, 0, 0, 0], [0.32, 1.45, 1.6, 0.3], [0.54, 1.35, 1.75, 0.42], [0.8, 1.3, 1.8, 0.42], [0.98, 1.9, 2.15, 0.15], [1.12, 1.95, 2.1, 0.15], [1.27, 1.7, 1.9, 0.1], [1.42, 1.2, 1.9, 0.1]],
    L: [[0, 0, 0, 0], [0.3, 1.3, 1.1, 0.3], [0.54, 1.25, 1.45, 0.4], [0.8, 1.15, 1.35, 0.4], [0.98, 1.75, 0.5, 0.08], [1.12, 1.9, 0.4, 0.05], [1.27, 1.6, 0.5, 0.05], [1.42, 1, 0.6, 0.05]],
    lift: { R: 0.34, L: 0.24 }, plant: { R: 1.38, L: 1.28 }, feet: { R: [0.17, -0.22], L: [-0.17, 0.2] }
  },
  // With speed: both legs whip over, the hands push off and he comes over them onto his feet without a crouch, ready to run on
  spring: {
    time: 1.1,
    pelvis: [[0, 0], [0.1, 0.1], [0.24, 0.5], [0.36, 1.35], [0.47, 2.5], [0.57, 3.5], [0.67, 4.15], [0.78, 4.8], [0.9, 5.5], [1.1, TAU]],
    chest: [[0, -0.08], [0.1, -0.35], [0.24, -0.3], [0.36, 0.5], [0.47, 1.65], [0.57, 2.75], [0.67, 3.55], [0.78, 4.45], [0.9, 5.35], [1.1, TAU - 0.08]],
    nod: [[0, 0], [0.2, -0.4], [0.34, -0.95], [0.6, -0.95], [0.78, 0.2], [0.92, 0.4], [1.1, 0]],
    turn: [[0, 0], [0.45, 0.12], [1.1, 0]], side: [[0, 0], [0.45, 0.16], [0.7, 0.1], [1.1, 0]], tip: [[0, 0], [0.45, 0.25], [0.7, 0.1], [1.1, 0]],
    high: [[0, 0.925], [0.1, 0.7], [0.18, 0.42], [0.26, 0.13], [0.3, 0], [0.55, 0], [0.66, 0.72], [0.76, 0.8], [0.9, 0.82], [1.1, 0.925]], go: [[0, 0], [0.12, 1.9], [0.27, 2.6], [0.62, 2.2], [0.8, 1.9], [1.1, 0]],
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
export function bake(roll) {
  const c = read(roll), n = Math.ceil(roll.time * RATE), out = [], stood = { R: [0.12, 0], L: [-0.12, 0] };
  let z = 0, was = null;
  for (let i = 0; i <= n; i++) {
    const t = i / RATE, turn = c.turn(t), side = c.side(t), pelvis = { pitch: c.pelvis(t), yaw: -turn, roll: -side * 0.5 }, chest = { pitch: c.chest(t), yaw: -turn * 0.6, roll: -side }, head = { pitch: chest.pitch + c.nod(t), yaw: -turn * 0.3, roll: c.tip(t) - side };
    const joint = { pelvis: [0, 0, 0] }, turns = { pelvis, chest, head };
    joint.chest = turned(SIZE.chest, pelvis); joint.head = add(joint.chest, turned(SIZE.neck, chest));
    const at = BACK.map(([part, px, py, pz, thick]) => { const p = add(joint[part], turned([px, py, pz], turns[part])); p[1] -= thick; return p; });
    // The lowest points carry it, several near each other share it
    const sharp = 60, deep = at.map(p => exp(-p[1] * sharp)), all = deep.reduce((a, b) => a + b, 0), lies = log(all / 1) / sharp - 0.012, high = c.high(t), on = soft((lies - high + 0.05) / 0.05);
    const y = mix(max(high, lies), lies, on);
    if (was) z += mix(c.go(t) / RATE, -at.reduce((sum, p, k) => sum + (p[2] - was[k][2]) * deep[k], 0) / all, on);
    was = at;
    out.push({ t, z, y, on, turns, joint });
  }
  const end = out[n].z;
  for (const o of out) for (const [s, q] of [['R', 1], ['L', -1]]) {
    const { t } = o, [thigh, knee, wide] = c[s].map(f => f(t)), hip = add([0, o.y, o.z], turned([q * SIZE.thigh, 0, 0], o.turns.pelvis));
    // From the hip in its own sagittal plane
    const leg = [q * sin(wide) * SIZE.upper, -cos(thigh) * SIZE.upper - cos(thigh - knee) * SIZE.lower, -sin(thigh) * SIZE.upper - sin(thigh - knee) * SIZE.lower];
    const a = add(hip, turned(leg, o.turns.pelvis)), off = soft((t - roll.lift[s]) / 0.12), down = soft((t - roll.plant[s] + 0.12) / 0.12), [fx, fz] = roll.feet[s];
    a[1] = max(a[1], SIZE.ankle);
    const from = [stood[s][0], SIZE.ankle, stood[s][1]], to = [fx, SIZE.ankle, end + fz];
    o[s] = { at: [0, 1, 2].map(k => mix(mix(from[k], a[k], off), to[k], down)), free: a, on: off >= 1 ? +(down >= 1) : +(off <= 0), hip };
  }
  return { frames: out, end, time: roll.time };
}

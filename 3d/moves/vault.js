// Over a thing with the left hand on it and the weapon in the right one, the way is that of ../vault.js. Three ways:
//   swing   out of a run over something narrow: the left leg pushes off, both legs fly past at the right side, nearly lying, the right one goes first and lands first
//   step    over something wider or slowly: the right foot steps on it, the left leg goes through between it and the hand and lands first
//   climb   up onto it: the right foot goes up, the hand and both legs push, the left foot comes after
// Backwards the eyes and the weapon stay on what is in front, the left hand reaches behind:
//   sit      over it: the hips go onto it, both legs are drawn up in front of the chest and over it, the left one lands first
//   perch    up onto it: the same, but the feet come onto its edge and the body stands up
//   back     over something low: the right foot steps back onto it, the left one goes past it and lands first. backUp = and there it stays
// Every joint has a curve through a few moments: the start, the push, both edges of the thing and the landing. What was before is taken over from the moment it begins and what comes after it goes on from the last one, so it fits a run, a walk, a crouch, a slide and a jump
import { glide } from '../spring.js';
import { placeAt } from '../vault.js';
import { clamp, mix, soft } from './gait.js';
import { copyPose, createPose } from './pose.js';

const { sin, cos, max, min, exp, PI, round, hypot, atan2, acos } = Math, wrap = a => a - round(a / (2 * PI)) * 2 * PI;
const IN = 16, OUT = 11, SOLE = 0.035;   // how quickly the difference to the move before and after is gone, 1/s, m a foot is over the thing at least
const HELD = ['eyes', 'pelvis', 'chest', 'head', 'hands', 'R', 'L'], LEG = ['x', 'y', 'z', 'pitch', 'yaw', 'roll', 'out', 'up', 'kneel', 'pivot'], PART = ['x', 'y', 'z', 'pitch', 'yaw', 'roll'];

// A smooth curve through [[t, value], ...] that never goes past them
function curve(points) {
  const p = points.filter(([t], i) => !i || t > points[i - 1][0] + 1e-4), n = p.length, slope = p.map(([t, y], i) => {
    if (!i || i === n - 1) return 0;
    const l = (y - p[i - 1][1]) / (t - p[i - 1][0]), r = (p[i + 1][1] - y) / (p[i + 1][0] - t);
    return l * r <= 0 ? 0 : 2 * l * r / (l + r);
  });
  return t => {
    let i = 0;
    while (i < n - 2 && t > p[i + 1][0]) i++;
    const [a, x] = p[i], [b, y] = p[i + 1], h = b - a, k = clamp((t - a) / h, 0, 1), q = k * k, c = q * k;
    return x * (2 * c - 3 * q + 1) + y * (3 * q - 2 * c) + h * (slope[i] * (c - 2 * q + k) + slope[i + 1] * (c - q));
  };
}

// Where the ankle is from the hips: [ahead, to the right, up] in metres, the pitch of the foot and how far the knee goes outwards, at the push, over both edges, between them, and before the landing. The last one is the ground itself
const LEGS = {
  swing: {
    R: { push: [0.26, 0.24, -0.36, -0.3, 0.25], near: [0.36, 0.46, -0.06, -0.5, 0.35], middle: [0.4, 0.5, -0.03, -0.6, 0.35], far: [0.46, 0.34, -0.3, -0.3, 0.2] },
    L: { push: [-0.42, -0.04, -0.72, -1, 0], near: [-0.16, 0.26, -0.36, -1, -0.3], middle: [0.14, 0.42, -0.14, -0.7, -0.3], far: [0.17, 0.33, -0.22, -0.6, 0] }
  },
  step: {
    R: { push: [0.32, 0.17, -0.42, -0.1, 0.25], near: [0.26, 0.17, -0.5, 0, 0.3], middle: [0, 0.16, -0.6, -0.2, 0.25], far: [-0.08, 0.2, -0.38, -0.8, 0.3] },
    L: { push: [-0.3, -0.08, -0.8, -0.8, 0], near: [-0.2, -0.05, -0.55, -0.9, 0], middle: [0.14, -0.02, -0.4, -0.5, 0], far: [0.4, -0.05, -0.62, -0.1, 0] }
  },
  climb: {
    R: { push: [0.34, 0.17, -0.45, 0, 0.3], near: [0.3, 0.17, -0.45, 0, 0.3], middle: [0.2, 0.16, -0.5, 0, 0.25], far: [0.1, 0.15, -0.6, 0, 0.1] },
    L: { push: [-0.2, -0.1, -0.86, -0.5, 0], near: [-0.24, -0.1, -0.7, -1, 0.1], middle: [-0.12, -0.1, -0.5, -0.8, 0.2], far: [0.12, -0.12, -0.55, -0.1, 0.1] }
  },
  sit: {
    R: { push: [0.26, 0.16, -0.7, -0.3, 0.05], near: [0.42, 0.2, -0.38, -0.3, 0.12], middle: [0.46, 0.22, -0.06, -0.1, 0.15], far: [0.34, 0.2, -0.08, -0.1, 0.2] },
    L: { push: [0.24, -0.1, -0.8, -0.5, 0], near: [0.38, -0.05, -0.34, -0.4, 0.05], middle: [0.4, -0.02, -0.06, -0.1, 0.1], far: [0.22, -0.06, -0.16, -0.1, 0.15] }
  },
  perch: {
    R: { push: [0.26, 0.16, -0.7, -0.3, 0.05], near: [0.42, 0.18, -0.4, -0.3, 0.12], middle: [0.42, 0.18, -0.1, 0, 0.25], far: [0.26, 0.17, -0.2, 0, 0.3] },
    L: { push: [0.24, -0.1, -0.8, -0.5, 0], near: [0.38, -0.1, -0.42, -0.4, 0.05], middle: [0.4, -0.12, -0.2, -0.1, 0.2], far: [0.24, -0.15, -0.2, 0, 0.3] }
  },
  back: {
    R: { push: [-0.24, 0.15, -0.5, -0.5, 0.1], near: [-0.1, 0.16, -0.5, -0.1, 0.15], middle: [0.05, 0.16, -0.6, -0.1, 0.1], far: [0.24, 0.17, -0.5, -0.4, 0.1] },
    L: { push: [0.28, -0.1, -0.8, 0.1, 0], near: [0.24, -0.1, -0.6, 0, 0.05], middle: [0, -0.12, -0.42, -0.5, 0.1], far: [-0.28, -0.12, -0.62, -0.5, 0] }
  },
  backUp: {
    R: { push: [-0.24, 0.15, -0.5, -0.5, 0.1], near: [-0.1, 0.16, -0.5, -0.1, 0.15], middle: [0, 0.16, -0.6, 0, 0.1], far: [0.04, 0.15, -0.7, 0, 0.05] },
    L: { push: [0.28, -0.1, -0.8, 0.1, 0], near: [0.26, -0.1, -0.6, 0, 0.05], middle: [0.14, -0.11, -0.45, -0.3, 0.1], far: [-0.04, -0.12, -0.55, -0.3, 0.05] }
  }
};
// The trunk at the same moments and at the landing: [pitch, yaw to the way it goes, roll], a bow is negative, a roll to the left lifts the right side
const TRUNK = {
  swing: { pelvis: { push: [-0.4, 0.05, 0.2], near: [-0.42, 0.2, 0.72], middle: [-0.35, 0.22, 0.85], far: [-0.2, 0.1, 0.45], land: [-0.24, 0, 0.05] }, chest: { push: [-0.5, 0, 0.12], near: [-0.62, 0, 0.36], middle: [-0.55, 0, 0.42], far: [-0.38, 0, 0.22], land: [-0.32, 0, 0.02] } },
  step: { pelvis: { push: [-0.35, 0, 0.08], near: [-0.55, -0.1, 0.2], middle: [-0.5, 0.05, 0.22], far: [-0.25, 0.15, 0.1], land: [-0.16, 0.1, 0] }, chest: { push: [-0.5, 0, 0.12], near: [-0.78, 0, 0.26], middle: [-0.7, 0, 0.24], far: [-0.4, 0, 0.1], land: [-0.25, 0, 0] } },
  climb: { pelvis: { push: [-0.45, 0, 0.08], near: [-0.62, -0.1, 0.14], middle: [-0.6, 0, 0.1], far: [-0.3, 0.05, 0.03], land: [-0.08, 0, 0] }, chest: { push: [-0.6, 0, 0.12], near: [-0.85, 0, 0.2], middle: [-0.75, 0, 0.12], far: [-0.4, 0, 0.04], land: [-0.12, 0, 0] } },
  sit: { pelvis: { push: [-0.3, -0.05, 0.02], near: [0.05, -0.22, 0.08], middle: [0.38, -0.32, 0.12], far: [0.3, -0.2, 0.06], land: [-0.3, 0, 0] }, chest: { push: [-0.38, 0, 0.02], near: [-0.22, 0.05, 0.06], middle: [-0.05, 0.06, 0.08], far: [-0.12, 0.04, 0.04], land: [-0.36, 0, 0] } },
  perch: { pelvis: { push: [-0.3, -0.05, 0.02], near: [0, -0.15, 0.06], middle: [0.2, -0.15, 0.06], far: [-0.1, 0, 0.02], land: [-0.08, 0, 0] }, chest: { push: [-0.38, 0, 0.02], near: [-0.25, 0.04, 0.05], middle: [-0.2, 0.04, 0.05], far: [-0.5, 0, 0], land: [-0.12, 0, 0] } },
  back: { pelvis: { push: [-0.25, 0.08, 0.03], near: [-0.25, 0.1, 0.03], middle: [-0.2, 0, 0], far: [-0.2, -0.12, -0.03], land: [-0.16, -0.08, 0] }, chest: { push: [-0.3, 0, 0], near: [-0.32, 0, 0], middle: [-0.28, 0, 0], far: [-0.25, 0, 0], land: [-0.22, 0, 0] } },
  backUp: { pelvis: { push: [-0.25, 0.08, 0.03], near: [-0.3, 0.1, 0.03], middle: [-0.25, 0, 0], far: [-0.12, 0, 0], land: [-0.08, 0, 0] }, chest: { push: [-0.3, 0, 0], near: [-0.4, 0, 0], middle: [-0.35, 0, 0], far: [-0.2, 0, 0], land: [-0.12, 0, 0] } }
};
// What the rest of the body does with it, only from the outside: the head sinks as the legs load, comes down over the hand that carries and is pushed up again, the shoulders turn around that hand, the weapon is drawn in and its muzzle goes up, the head looks for the place where the feet will be.
// On top of what is above, the last one is what is left at the landing: eyes [to the right, up, ahead] m, pelvis, chest, head [pitch, yaw, roll], hands the same as eyes and then turns
const MOMENTS = ['push', 'near', 'middle', 'far', 'land'];
const WHOLE = {
  swing: { eyes: [[0, -0.07, 0.03], [-0.06, -0.03, 0.05], [-0.09, -0.04, 0.02], [-0.05, 0, -0.02], [0, -0.07, 0.02]], pelvis: [[0, 0, 0], [0, 0, 0.05], [0, 0, 0.05], [0, 0, 0], [-0.05, 0, 0]], chest: [[-0.06, -0.3, 0.04], [0, -0.1, 0.1], [0.04, 0.2, 0.1], [0, 0.34, 0], [-0.12, 0.08, 0]], head: [[-0.12, 0, 0], [-0.2, 0, 0.16], [-0.24, 0, 0.18], [-0.2, 0, 0.06], [-0.1, 0, 0]], hands: [[0, -0.02, 0.02, -0.06, 0, 0], [0.02, 0, 0.06, 0.16, 0.08, 0.1], [0.03, 0.01, 0.07, 0.2, 0.1, 0.12], [0.01, 0, 0.04, 0.1, 0.04, 0.05], [0, -0.04, 0.02, -0.08, 0, 0]] },
  step: { eyes: [[0, -0.08, 0.04], [-0.1, -0.24, 0.1], [-0.08, -0.22, 0.08], [0.02, -0.06, 0], [0, -0.09, 0.02]], pelvis: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [-0.06, 0, 0]], chest: [[-0.1, -0.28, 0], [-0.05, -0.16, 0.08], [0, 0.1, 0.18], [0.02, 0.3, -0.04], [-0.14, 0.08, 0]], head: [[-0.15, 0, 0], [-0.25, 0, 0.1], [-0.28, 0, 0.08], [-0.24, 0, 0], [-0.1, 0, 0]], hands: [[0, -0.02, 0.02, -0.07, 0, 0], [0.02, 0, 0.05, 0.12, 0.06, 0.08], [0.02, 0.07, 0.04, 0.16, 0.06, 0.08], [0, 0.02, 0.03, 0.05, 0, 0], [0, -0.05, 0.02, -0.1, 0, 0]] },
  climb: { eyes: [[0, -0.08, 0.06], [-0.1, -0.18, 0.16], [-0.08, -0.24, 0.14], [0.01, -0.12, 0.05], [0, -0.03, 0]], pelvis: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], chest: [[-0.1, -0.28, 0], [-0.05, -0.2, 0.08], [0, 0.05, 0.16], [-0.05, 0.2, 0], [-0.04, 0.03, 0]], head: [[-0.1, 0, 0], [-0.2, 0, 0.1], [-0.2, 0, 0.06], [-0.08, 0, 0], [0, 0, 0]], hands: [[0, -0.02, 0.02, -0.07, 0, 0], [0.02, 0, 0.05, 0.14, 0.06, 0.08], [0.02, 0, 0.05, 0.14, 0.06, 0.06], [0, -0.02, 0.02, 0, 0, 0], [0, -0.02, 0, -0.03, 0, 0]] },
  sit: { eyes: [[0, -0.05, 0.04], [-0.02, 0.05, 0.02], [-0.03, -0.01, -0.02], [0, 0.01, 0.03], [0, -0.1, 0.04]], pelvis: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], chest: [[-0.08, 0.16, 0], [0, 0.42, 0.06], [0.05, 0.38, 0.06], [-0.06, 0.06, 0], [-0.1, -0.05, 0]], head: [[-0.04, 0.1, 0], [-0.06, 0.12, 0.05], [0.04, 0.04, 0.05], [-0.1, 0, 0], [-0.08, 0, 0]], hands: [[0, -0.02, 0.01, -0.05, 0, 0], [0.01, 0.02, 0.03, 0.06, 0, 0.05], [0.02, 0.03, 0.03, 0.1, 0, 0.06], [0, 0, 0.02, 0.02, 0, 0], [0, -0.05, 0.02, -0.08, 0, 0]] },
  perch: { eyes: [[0, -0.05, 0.04], [-0.02, 0.05, 0.02], [-0.03, -0.01, 0.02], [0, -0.04, 0.08], [0, -0.03, 0]], pelvis: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], chest: [[-0.08, 0.16, 0], [0, 0.42, 0.06], [0.04, 0.36, 0.05], [-0.08, 0.04, 0], [-0.03, 0, 0]], head: [[-0.04, 0.1, 0], [-0.06, 0.12, 0.05], [0, 0.04, 0.03], [-0.06, 0, 0], [0, 0, 0]], hands: [[0, -0.02, 0.01, -0.05, 0, 0], [0.01, 0.02, 0.03, 0.06, 0, 0.05], [0.02, 0.03, 0.03, 0.08, 0, 0.05], [0, -0.03, 0.02, -0.05, 0, 0], [0, -0.02, 0, -0.03, 0, 0]] },
  back: { eyes: [[0.02, -0.06, 0.03], [0.03, -0.05, 0], [0, -0.02, 0], [-0.03, -0.05, 0.02], [0, -0.08, 0.03]], pelvis: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], chest: [[-0.06, -0.1, -0.03], [-0.04, -0.14, -0.05], [0, 0, 0], [-0.04, 0.14, 0.05], [-0.1, 0.05, 0]], head: [[-0.05, 0.08, 0], [-0.06, 0.08, 0], [0, 0, 0], [-0.05, 0, 0], [-0.05, 0, 0]], hands: [[0, -0.02, 0.01, -0.04, 0, 0], [0, 0.01, 0.02, 0.04, 0, 0], [0, 0.02, 0.02, 0.05, 0, 0], [0, 0, 0.01, 0, 0, 0], [0, -0.04, 0.01, -0.06, 0, 0]] }
};
WHOLE.backUp = { ...WHOLE.back, eyes: [[0.02, -0.06, 0.03], [0.03, -0.06, 0.02], [0.02, -0.04, 0.02], [0, -0.02, 0], [0, -0.03, 0]] };
const TOE = 0.215, HEEL = 0.1, CLEAR = 0.03;   // m from the ankle to the ends of a boot, and how far it stays from the thing
const FOLDED = 0.08;                           // m under the hips, no foot is higher
const SEAT = 0.13;                             // m the middle of the hips is over what they pass at least
const DORSAL = 0.7;                            // rad the shin leans over a foot that is flat, at most
const SOON = 0.22, LOOKS = 10, RISES = 6, SINKS = 4.5;   // s before a foot would be in the thing it begins to go higher, how many times it is looked for, and how quickly it may go up and down for it, m/s
// Legs seen from the outside where they differ from LEGS: knees further out of the way of the chest and the elbows, the leg behind comes through sooner
const SEEN = {
  ...LEGS,
  swing: { R: { ...LEGS.swing.R, middle: [0.46, 0.5, -0.03, -0.6, 0.35], far: [0.54, 0.34, -0.3, -0.3, 0.2] }, L: { ...LEGS.swing.L, middle: [0.22, 0.36, -0.2, -0.7, -0.1], far: [0.34, 0.28, -0.26, -0.5, 0] } },
  step: { R: { ...LEGS.step.R, near: [0.26, 0.19, -0.5, 0, 0.5], middle: [0, 0.18, -0.6, -0.2, 0.5], far: [0, 0.24, -0.38, -0.8, 0.5] }, L: LEGS.step.L },
  climb: { R: { ...LEGS.climb.R, near: [0.3, 0.19, -0.45, 0, 0.5], middle: [0.2, 0.17, -0.5, 0, 0.45] }, L: LEGS.climb.L }
};
const lead = kind => kind === 'swing' ? 'R' : 'L';   // the foot that lands first
const wayOf = ({ kind, back, sits }) => !back || kind === 'sit' ? kind : kind === 'step' ? 'back' : sits ? 'perch' : 'backUp';
// Everything below is seen from the front of the body, ahead = to its front. Backwards the way goes to the other side: SENSE of u
const facing = ({ plan, yaw }) => plan.back ? wrap(yaw + PI) : yaw, sense = ({ back }) => back ? -1 : 1;

export const vault = () => {
  const mine = createPose(), shown = createPose(), left = createPose();   // left = how far from the pose of the others it was when it ended, or this one from theirs when it began
  let on = null, tracks = null, since = 9, rest = 0, lifted = 0;   // lifted = m the body is higher than the person, for the hips
  const lifts = { R: glide(0.11), L: glide(0.11) };   // how much higher a leg goes than its curve, so that it is not in the thing
  const high = { R: 0, L: 0 }, held = { R: 0, L: 0 }, free = glide(0.16), rise = glide(0.1), way = {};   // the same from the outside, how much a foot waits in front of the thing, how much the weapon may turn: not while it is aimed or fired, way = where the person will be
  const ground = {};   // where the foot that pushes stands, metres along the way and to its right

  function begin(b, p) {
    const { plan } = b.vault, yaw = facing(b.vault), d = sense(plan), way = wayOf(plan), { kind, sits, time, at, near, far } = plan, c = cos(yaw), s = sin(yaw);
    on = plan; since = 0; high.R = high.L = held.R = held.L = lifted = 0; rise.set(0);
    for (const n in lifts) lifts[n].set(0);
    const push = at.near * 0.55, late = far === null && !sits ? time * 0.82 : at.far, middle = far === null || sits ? mix(at.near, late, 0.55) : (at.near + at.far) / 2;
    const times = { push, near: at.near, middle, far: max(late, middle + 0.02) };
    tracks = { legs: {}, trunk: {}, off: push * 1.15 };
    for (const [side] of b.sides) {
      const keys = (b.own ? LEGS : SEEN)[way][side], f = b.feet[side], dx = f.x - b.hips.x, dz = f.z - b.hips.z, from = [-dx * s - dz * c, dx * c - dz * s, f.y - b.hips.y, p[side].pitch, p[side].out], first = side === lead(kind);
      const end = way === 'perch' || way === 'backUp' ? [side === 'R' ? 0.1 : -0.04, side === 'R' ? 0.13 : -0.13, null, 0, 0.05] : way === 'sit' ? first ? [0.02, -0.12, null, 0, 0.05] : [0.2, 0.14, -0.62, -0.3, 0.12] : way === 'back' ? first ? [-0.24, -0.12, null, -0.1, 0.05] : [0.24, 0.14, -0.6, -0.4, 0.1] : kind === 'climb' ? first ? [0.12, -0.13, null, 0, 0] : [0, 0.13, null, 0, 0.05] : first ? [0.3, side === 'R' ? 0.07 : -0.07, null, 0.05, 0.05] : [0.03, side === 'R' ? 0.15 : -0.1, -0.44, -0.7, 0.12];
      tracks.legs[side] = [0, 1, 2, 3, 4].map(i => curve([[0, from[i]], ...Object.entries(times).map(([n, t]) => [t, keys[n][i]]), [time, end[i] ?? -0.86]]));
      ground[side] = { u: d * (from[0] + b.hips.z * -c - b.hips.x * s), x: from[1] + b.hips.x * c - b.hips.z * s, y: f.y - b.size.ankle, stands: p[side].down > 0.5 || f.y < b.size.ankle + 0.05 };
    }
    for (const part of ['pelvis', 'chest']) { const keys = TRUNK[way][part]; tracks.trunk[part] = [0, 1, 2].map(i => curve([[0, [p[part].pitch, wrap(p[part].yaw - yaw), p[part].roll][i]], ...Object.entries(times).map(([n, t]) => [t, keys[n][i]]), [time, keys.land[i]]])); }
    tracks.whole = null;
    if (!b.own) { const all = WHOLE[way]; tracks.whole = {}; for (const part in all) tracks.whole[part] = all[part][0].map((_, i) => curve([[0, 0], ...MOMENTS.map((n, k) => [times[n] ?? time, all[part][k][i]])])); }
    // The foot that steps on it: from when, and where, metres from the beginning
    tracks.stand = kind === 'swing' || kind === 'sit' ? null : sits ? { u: near + 0.24, x: 0.16, from: mix(middle, at.far, 0.5) } : { u: near + (kind === 'climb' ? plan.back ? 0.3 : 0.2 : min(0.32, max(0.12, (far - near) * 0.45))), x: 0.16, from: at.near * 0.85 };
  }
  // The whole posture at this moment, seen from the figure
  function make(to, p, b) {
    const { plan, t, u, y } = b.vault, yaw = facing(b.vault), d = sense(plan), { kind, sits, back, near, far, top, floor, time } = plan, { ankle } = b.size, s = sin(yaw), c = cos(yaw);
    copyPose(to, p);
    for (const part of ['eyes', 'hands', 'head']) for (const n in to[part]) to[part][n] = 0;
    for (const part of ['pelvis', 'chest']) { const [pitch, turn, roll] = tracks.trunk[part].map(f => f(t)), share = part === 'chest' ? 0.35 : 0.85; to[part].pitch = pitch; to[part].yaw = turn + yaw * share; to[part].roll = plan.hand ? roll : roll * 0.3; }
    to.chest.pitch += b.pitch * 0.15;
    const hu = -b.hips.x * s - b.hips.z * c, hx = b.hips.x * c - b.hips.z * s, low = floor - y;   // of the hips, metres ahead and to the right of the eyes
    if (tracks.whole) wholeBody(to, b, yaw, u + d * hu, top - y);
    for (const [side, o] of b.sides) {
      const f = to[side], at = foot(side, o, t, u, y, b, hu, hx), { x, out } = at;
      let { up, ahead, pitch } = at;
      if (b.own) {
        // Never through the thing or the ground: over it from a little before it to a little behind it
        const from = u + d * ahead + b.speed * 0.03, [toe, heel] = back ? [0.32, 0.34] : [0.34, 0.18], over = far === null ? soft((from - near + toe - 0.02) / 0.18) : soft((from - near + toe) / 0.18) * soft((far + heel - from) / 0.16), toes = max(0, sin(-pitch)) * 0.12;
        const comes = sits ? soft((t / plan.at.near - 0.55) / 0.35) : 1;   // a foot that was behind him first comes forward under the hips
        const under = from < near ? plan.y - y : low;
        up += lifts[side].step(max(0, mix(under + ankle, top - y + ankle + SOLE, over * comes) + toes - up), b.dt);
      } else {
        // The same looked for ahead of time, with the real ends of the boot: it is high enough before it gets there. Going up onto it, where the hip does not let it that high, it waits in front until the body is high enough
        const most = b.hips.y - FOLDED;
        let want = 0, short = 0;
        heel(at, b, hu);
        for (let i = 0; i <= LOOKS; i++) {
          const later = i / LOOKS * SOON, when = min(time, t + later);
          if (i) placeAt(plan, when, way); else { way.u = u; way.y = y; }
          const next = i ? foot(side, o, when, way.u, way.y, b, hu, hx) : at, k = cos(later / SOON * PI / 2) ** 2, from = next.up;
          let more = missing(next, way.u, way.y, plan, d, ankle);
          if (more > 0) { next.up = min(from + more, max(most, from)); heel(next, b, hu); more = next.up - from + missing(next, way.u, way.y, plan, d, ankle); }
          want = max(want, more * k); short = max(short, (from + more - max(most, from)) * k);
          if (!i) at.up = from;
        }
        high[side] = clamp(want, high[side] - b.dt * SINKS, high[side] + b.dt * RISES);
        held[side] = clamp(soft(short / 0.1), held[side] - b.dt * 9, held[side] + b.dt * 9);
        up = max(up, min(up + high[side], most));
        const first = side === 'R' && !sits, wait = d * (near - CLEAR - u) - (d > 0 ? TOE : -HEEL);   // the end of the boot is at the thing
        if ((far === null || first && t < plan.at.near) && held[side] > 0 && d * (ahead - wait) > 0) ahead = mix(ahead, d > 0 ? max(wait, hu - 0.3) : min(wait, hu + 0.4), held[side]);
        at.up = up; at.ahead = ahead; heel(at, b, hu); pitch = at.pitch;
      }
      f.x = x * c - ahead * s; f.z = -x * s - ahead * c; f.y = up - ankle;
      f.pitch = pitch; f.yaw = yaw - o * 0.08; f.roll = kind === 'swing' ? tracks.trunk.pelvis[2](t) * 0.6 : 0; f.out = out; f.up = back ? 0.9 * soft((ahead - hu) / 0.3) : 0.9; f.down = 0; f.kneel = 0; f.pivot = 0; f.slack = 0.3;
    }
  }
  // Where an ankle is at this time, seen from the person at `u` metres of the way and the height y: ahead, to the right, up. hu, hx = the hips
  function foot(side, o, t, u, y, b, hu, hx) {
    const { plan } = b.vault, d = sense(plan), { kind, sits, top, floor, time } = plan, { ankle } = b.size, g = ground[side], high = top - y, low = floor - y;
    let [ahead, x, up, pitch, out] = tracks.legs[side].map(f => f(t));
    if (!plan.hand) x = mix(x, o * 0.12, 0.6);
    ahead += hu; x += hx; up += b.hips.y;
    // The leg that pushes stays where it stands, until it is straight
    if (side === 'L' && g.stands) { const k = 1 - soft((t - tracks.off * 0.6) / tracks.off), lift = soft(t / tracks.off); ahead = mix(ahead, d * (g.u - u), k); x = mix(x, g.x, k); up = mix(up, plan.y - y + g.y + ankle + 0.1 * lift, k); }
    if (side === 'R' && tracks.stand) {   // the foot on the thing
      const { u: at, x: beside, from } = tracks.stand, wait = sits ? 0.75 : 0.35, k = soft((t - from * wait) / (from * (1 - wait))) * (kind === 'climb' ? 1 : 1 - soft(b.own ? (u - at - 0.12) / 0.46 : (u - at - 0.06) / 0.4)), heel = soft((u - at) / 0.4) * (kind === 'climb' ? 0 : 0.7);
      ahead = mix(ahead, sits ? max(0.2 + hu, u - at) : d * (at - u), k); x = mix(x, beside, k); up = mix(up, high + ankle + heel * 0.12, k); pitch = mix(pitch, -heel, k);
    }
    // The one that lands first is there a moment sooner and carries
    if (side === lead(kind)) { const k = soft((t - time + 0.13) / 0.12); up = mix(up, low + ankle, k); pitch = mix(pitch, 0.03, k); }
    else if (kind === 'climb') { const k = soft((t - time + 0.2) / 0.2); up = mix(up, low + ankle, k); }
    return { ahead, x, up, pitch, out };
  }
  // The heel goes up when the ankle does not bend as far as the shin leans, or the toes would be pressed into what is under them
  function heel(f, b, hu) {
    const { upper, lower } = b.size, ahead = hu - f.ahead, up = b.hips.y - f.up, long = clamp(hypot(ahead, up), 0.2, upper + lower), lean = atan2(ahead, max(up, 0.02)) + acos(clamp((lower * lower + long * long - upper * upper) / (2 * lower * long), -1, 1)) * cos(f.out);
    f.pitch = min(f.pitch, max(-1, DORSAL - lean));
  }
  // How much higher a foot has to be there, m
  function missing({ ahead, up, pitch }, u, y, { near, far, top, floor, y: from }, d, ankle) {
    const c = cos(pitch), s = sin(pitch), toe = up + TOE * s - ankle * c, heel = up - HEEL * s - ankle * c, a = u + d * (ahead + TOE * c + ankle * s), b = u + d * (ahead - HEEL * c + ankle * s);
    const over = max(a, b) > near - CLEAR && (far === null || min(a, b) < far + CLEAR), least = min(toe, heel);
    return max(0, over ? top - y + 0.012 - least : (max(a, b) <= near ? from : floor) - y - least);
  }
  function wholeBody(to, b, yaw, at, high) {   // at = metres of the way where the hips are, high = how high the thing is over the ground under the person
    const { t, plan } = b.vault, w = tracks.whole, get = part => w[part].map(f => f(t)), s = sin(yaw), c = cos(yaw), k = free.step(b.aim > 0.05 || b.ready ? 0 : 1, b.dt), hand = plan.hand ? 1 : 0.6;
    const [x, up, ahead] = get('eyes');
    // What it is over never goes through the hips
    const { near, far, back } = plan, above = far === null ? 0 : max(0, high + SEAT - (b.hips.y - lifted)) * soft((at - near + 0.35) / 0.3) * soft((far + 0.3 - at) / 0.25);
    to.eyes.x = (x * c - ahead * s) * hand; lifted = rise.step(above, b.dt); to.eyes.y = up * hand + lifted; to.eyes.z = (-x * s - ahead * c) * hand;
    for (const part of ['pelvis', 'chest', 'head']) { const [pitch, turn, roll] = get(part), much = part === 'head' ? mix(0.35, 1, k) : hand; to[part].pitch += pitch * much; to[part].yaw += turn * much; to[part].roll += roll * much; }
    const [hx, hy, hz, pitch, turn, roll] = get('hands');
    Object.assign(to.hands, { x: hx * k, y: hy * k, z: hz * k, pitch: pitch * k, yaw: turn * k, roll: roll * k });
  }
  const keep = (a, b) => { for (const part of HELD) for (const n of 'pivot' in a[part] ? LEG : PART) if (n in left[part]) left[part][n] = n === 'yaw' ? wrap(a[part][n] - b[part][n]) : a[part][n] - b[part][n]; };
  const add = (p, k) => { for (const part of HELD) for (const n of 'pivot' in p[part] ? LEG : PART) if (n in left[part]) p[part][n] += left[part][n] * k; };
  return {
    weight(b) { if (!b.vault && on) { on = null; since = 0; rest = 1; } since += b.dt; return b.vault || rest > 0 ? 1 : 0; },
    pose(p, b) {
      if (b.vault) {
        const fresh = on !== b.vault.plan;
        if (fresh) begin(b, p);
        make(mine, p, b);
        // The legs begin where they are, the rest has to come over from the pose before
        if (fresh) { keep(p, mine); for (const side of ['R', 'L']) for (const n in left[side]) if (['x', 'y', 'z', 'pivot'].includes(n)) left[side][n] = 0; }
        copyPose(p, mine); add(p, exp(-since * IN));
        copyPose(shown, p); rest = 0;
        return;
      }
      // It ended: the difference to what comes after it goes away
      if (rest === 1) { keep(shown, p); rest = 0.999; since = 0; }
      const k = exp(-since * OUT);
      add(p, k);
      for (const side of ['R', 'L']) p[side].y = max(p[side].y, 0);
      if (k < 0.01) rest = 0;
    },
    clear() { on = tracks = null; since = 9; rest = 0; }
  };
};

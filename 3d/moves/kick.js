// Kicks of strikes.js by the whole body: the other foot stands and turns on its ball, the hips turn into the kick, the knee comes up folded and only then the leg opens, the trunk leans away and the weapon stays at the chest.
// The leg is given from its hip: where the ankle is seen from there, so it is never longer than it can be. A kick may begin before the last one has ended, what is left of that one fades away
import { KICKS } from '../strikes.js';
import { clamp, cycle, mix, soft, track } from './gait.js';
import { shoulders } from './shoulders.js';

const { sin, cos, exp, round, PI, max, hypot, sqrt, min } = Math, D = PI / 180, wrap = a => a - round(a / (2 * PI)) * 2 * PI;
const IN = 0.09, OUT = 0.17, DOWN = 0.11, ANKLE = 0.07, LOW = 0.1;   // s the leg takes to come to its way and back to the ground, and the other one from the middle of a step, m its ankle is never lower than, m under which the sole stays level with the ground instead of going on in the line of the shin

// A kick is put together from parts: the way of the leg goes through positions of LEG, the rest of the body through those of TRUNK, FOOT is the one that stands. parts() makes tracks of them, so a new kick is a line of names and times.
// A kick may have tracks of its own instead, or beside the parts. Every one is then changed a little by `vary` of its kind (see varied() in strikes.js), but it always hits in its time
// leg = [s, where it goes: degrees from ahead to the right, up from hanging down (90 = level), how much of its length]. up = where the knee looks: 1 up, -1 down, 0 where the hips look. flex = toes up, rad
// The rest are [s, value] of the pose, added to what the body does anyway (metres, radians, see pose.js). turn = the whole body goes around, `foot` = how the standing foot turns, heel = how far its heel is off the ground
// The leg from its hip, as in `leg` below, then where the knee looks and the toes
const LEG = {
  stands: [20, 6, 0.95, 0, 0], behind: [140, 12, 0.95, 0, 0], lands: [22, 9, 0.95, 0, 0],
  tuck: [3, 68, 0.48, 1, 0.3], aside: [40, 74, 0.46, 0.4, 0.2], swings: [38, 34, 0.8, 0.1, 0.1],
  edge: [2, 99, 0.96, -0.35, 0.25], edgeOut: [2, 100, 1, -0.35, 0.25],
  knee: [2, 66, 0.4, 1, -0.7], kneeIn: [-3, 80, 0.4, 1, -0.7], kneeUp: [4, 40, 0.55, 1, -0.4],
  over: [16, 128, 0.94, 0.7, 0.1], above: [2, 142, 0.99, 0.7, 0.2], falls: [-3, 116, 0.99, 0.7, 0.3], through: [-3, 72, 0.95, 0.6, 0.2],
  wide: [82, 38, 0.9, 0, -0.1], low: [4, 44, 0.99, 0.1, 0.1], across: [-52, 38, 0.97, 0.1, 0.1], home: [-20, 26, 0.72, 0.4, 0],
  raised: [6, 48, 0.62, 1, 0.3], hangs: [6, 44, 0.64, 1, 0.4], stamps: [6, 24, 0.99, 0.8, 0.05], presses: [6, 25, 0.99, 0.8, 0], lifts: [10, 40, 0.8, 0.8, -0.2]
};
// What is added to the body
const TRUNK = {
  still: {},
  coiled: { 'pelvis.yaw': 0.75, 'pelvis.roll': 0.2, 'chest.yaw': 0.35, 'chest.roll': 0.15, 'eyes.y': -0.04 },
  sideways: { 'pelvis.yaw': 1.35, 'pelvis.roll': 0.62, 'pelvis.pitch': 0.05, 'chest.yaw': 0.95, 'chest.roll': 0.62, 'chest.pitch': 0.1, 'head.roll': 0.15, 'eyes.x': -0.06, 'eyes.y': -0.09, 'eyes.z': 0.24, 'hands.roll': 0.25, 'hands.yaw': 0.15 },
  grabs: { 'pelvis.pitch': -0.2, 'chest.pitch': -0.3, 'eyes.y': -0.05, 'hands.y': 0.05 },
  drives: { 'pelvis.pitch': 0.42, 'pelvis.yaw': 0.3, 'chest.pitch': 0.12, 'chest.yaw': 0.15, 'eyes.y': 0.02, 'eyes.z': 0.12, 'hands.y': -0.08, 'hands.pitch': -0.15 },
  opens: { 'pelvis.pitch': 0.22, 'pelvis.yaw': 0.25, 'chest.pitch': 0.3, 'chest.yaw': 0.12, 'eyes.z': 0.1, 'hands.pitch': 0.1 },
  cuts: { 'pelvis.pitch': 0.1, 'pelvis.yaw': 0.3, 'chest.pitch': -0.12, 'chest.yaw': 0.1, 'eyes.y': -0.05, 'eyes.z': 0.04, 'hands.pitch': -0.1 },
  sinks: { 'pelvis.yaw': -0.35, 'pelvis.pitch': -0.35, 'chest.pitch': -0.42, 'chest.yaw': -0.25, 'eyes.y': -0.42 },
  scythes: { 'pelvis.yaw': 0.8, 'pelvis.pitch': -0.15, 'pelvis.roll': 0.15, 'chest.pitch': -0.32, 'chest.yaw': 0.35, 'chest.roll': 0.2, 'eyes.y': -0.5, 'eyes.z': 0.1, 'hands.roll': 0.15 },
  gathers: { 'pelvis.pitch': 0.16, 'chest.pitch': 0.06, 'chest.yaw': 0.1, 'eyes.y': 0.02, 'eyes.z': 0.04 },
  crushes: { 'pelvis.pitch': -0.14, 'pelvis.yaw': 0.16, 'chest.pitch': -0.3, 'chest.yaw': 0.12, 'eyes.y': -0.12, 'eyes.z': -0.05, 'hands.y': 0.03 },
  unwinds: { 'pelvis.yaw': 1, 'chest.yaw': 0.6, 'chest.pitch': -0.2, 'eyes.y': -0.28 }
};
// [the turn of the foot that stands, how far its heel is up]
const FOOT = { flat: [0, 0], ball: [0.3, 0.25], turns: [1.45, 0.3], tiptoe: [0.35, 0.5], pivots: [0.9, 0.2] };
// steps = [[s, LEG], ...] and the same for the two others, all begin and end as somebody who stands
function parts({ leg, trunk, foot, time }) {
  const move = { leg: leg.map(([t, n]) => [t, ...LEG[n].slice(0, 3)]), up: leg.map(([t, n]) => [t, LEG[n][3]]), flex: leg.map(([t, n]) => [t, LEG[n][4]]) };
  const around = (list, value) => [[0, 0], ...list.map(([t, n]) => [t, value(n)]), [time - 0.03, 0]];
  for (const key of new Set(trunk.flatMap(([, n]) => Object.keys(TRUNK[n])))) move[key] = around(trunk, n => TRUNK[n][key] ?? 0);
  move.foot = around(foot, n => FOOT[n][0]); move.heel = around(foot, n => FOOT[n][1]);
  return move;
}

const MOVES = {
  'kick-side': parts({ time: 0.74, leg: [[0, 'stands'], [0.15, 'aside'], [0.3, 'edge'], [0.36, 'edgeOut'], [0.5, 'aside'], [0.7, 'lands']], trunk: [[0.15, 'coiled'], [0.32, 'sideways'], [0.5, 'coiled']], foot: [[0.14, 'pivots'], [0.3, 'turns'], [0.5, 'pivots']] }),
  'kick-knee': parts({ time: 0.52, leg: [[0, 'behind'], [0.09, 'kneeUp'], [0.19, 'knee'], [0.25, 'kneeIn'], [0.36, 'kneeUp'], [0.49, 'lands']], trunk: [[0.08, 'grabs'], [0.21, 'drives'], [0.36, 'still']], foot: [[0.1, 'ball'], [0.2, 'tiptoe'], [0.36, 'ball']] }),
  'kick-axe': parts({ time: 0.9, leg: [[0, 'behind'], [0.14, 'swings'], [0.28, 'over'], [0.36, 'above'], [0.44, 'falls'], [0.54, 'through'], [0.68, 'tuck'], [0.86, 'lands']], trunk: [[0.14, 'still'], [0.34, 'opens'], [0.5, 'cuts'], [0.7, 'still']], foot: [[0.16, 'ball'], [0.36, 'tiptoe'], [0.5, 'flat']] }),
  'kick-sweep': parts({ time: 0.84, leg: [[0, 'behind'], [0.2, 'wide'], [0.36, 'low'], [0.46, 'across'], [0.62, 'home'], [0.8, 'lands']], trunk: [[0.18, 'sinks'], [0.36, 'scythes'], [0.48, 'unwinds'], [0.66, 'still']], foot: [[0.2, 'ball'], [0.36, 'pivots'], [0.5, 'turns']] }),
  'kick-stomp': parts({ time: 0.8, leg: [[0, 'stands'], [0.16, 'raised'], [0.25, 'hangs'], [0.34, 'stamps'], [0.48, 'presses'], [0.6, 'lifts'], [0.76, 'lands']], trunk: [[0.2, 'gathers'], [0.36, 'crushes'], [0.5, 'crushes'], [0.66, 'still']], foot: [[0.16, 'ball'], [0.24, 'ball'], [0.36, 'flat'], [0.6, 'flat']] }),
  'kick-front': {
    leg: [[0, 20, 5, 0.95], [0.12, 4, 62, 0.5], [0.25, -5, 95, 0.95], [0.31, -6, 97, 1], [0.44, 0, 62, 0.55], [0.62, 8, 8, 0.95]],
    up: [[0, 0.2], [0.12, 1], [0.44, 1], [0.6, 0]], flex: [[0, 0], [0.12, 0.3], [0.25, 0.28], [0.44, 0.1], [0.6, 0]],
    foot: [[0, 0], [0.25, 0.45], [0.36, 0.45], [0.62, 0]], heel: [[0, 0], [0.25, 0.22], [0.44, 0]],
    'pelvis.pitch': [[0, 0], [0.12, 0.12], [0.28, 0.4], [0.62, 0]], 'pelvis.yaw': [[0, 0], [0.12, 0.15], [0.28, 0.55], [0.62, 0]],
    'chest.pitch': [[0, 0], [0.12, 0], [0.28, 0.42], [0.45, 0.1], [0.64, 0]], 'chest.yaw': [[0, 0], [0.28, 0.12], [0.62, 0]],
    'eyes.y': [[0, 0], [0.12, -0.02], [0.28, -0.05], [0.62, 0]], 'eyes.z': [[0, 0], [0.12, 0.02], [0.28, 0.1], [0.62, 0]], 'hands.z': [[0, 0], [0.28, 0.05], [0.62, 0]], 'hands.pitch': [[0, 0], [0.28, 0.12], [0.62, 0]]
  },
  'kick-low': {
    leg: [[0, 140, 12, 0.95], [0.11, 78, 42, 0.78], [0.2, 10, 54, 0.98], [0.26, -26, 52, 0.99], [0.38, 6, 34, 0.78], [0.54, 25, 9, 0.95]],
    up: [[0, 0], [0.12, 0.25], [0.38, 0.3], [0.5, 0]], flex: [[0, 0], [0.1, -0.7], [0.3, -0.8], [0.5, 0]],
    foot: [[0, 0], [0.2, 0.9], [0.28, 1], [0.54, 0]], heel: [[0, 0], [0.2, 0.3], [0.4, 0]],
    'pelvis.yaw': [[0, 0], [0.09, 0.1], [0.2, 1], [0.27, 1.25], [0.54, 0]], 'pelvis.roll': [[0, 0], [0.2, 0.2], [0.54, 0]], 'pelvis.pitch': [[0, 0], [0.2, 0.08], [0.54, 0]],
    'chest.yaw': [[0, 0], [0.09, -0.12], [0.22, 0.45], [0.54, 0]], 'chest.roll': [[0, 0], [0.22, 0.2], [0.54, 0]], 'chest.pitch': [[0, 0], [0.22, 0.06], [0.54, 0]],
    'eyes.x': [[0, 0], [0.22, -0.06], [0.54, 0]], 'eyes.y': [[0, 0], [0.2, -0.05], [0.54, 0]], 'hands.yaw': [[0, 0], [0.22, 0.22], [0.54, 0]], 'hands.roll': [[0, 0], [0.22, 0.1], [0.54, 0]]
  },
  'kick-high': {
    leg: [[0, 140, 12, 0.95], [0.15, 62, 78, 0.52], [0.28, 6, 128, 0.97], [0.34, -20, 126, 1], [0.48, 14, 78, 0.55], [0.7, 25, 10, 0.94]],
    up: [[0, 0], [0.15, 0.5], [0.48, 0.5], [0.66, 0]], flex: [[0, 0], [0.15, -0.6], [0.34, -0.85], [0.6, 0]],
    foot: [[0, 0], [0.15, 0.6], [0.28, 1.5], [0.36, 1.6], [0.7, 0]], heel: [[0, 0], [0.26, 0.38], [0.5, 0]],
    'pelvis.yaw': [[0, 0], [0.14, 0.6], [0.28, 1.45], [0.35, 1.65], [0.7, 0]], 'pelvis.roll': [[0, 0], [0.14, 0.25], [0.3, 0.68], [0.5, 0.25], [0.7, 0]], 'pelvis.pitch': [[0, 0], [0.28, 0.1], [0.7, 0]],
    'chest.yaw': [[0, 0], [0.1, -0.05], [0.3, 0.8], [0.7, 0]], 'chest.roll': [[0, 0], [0.14, 0.2], [0.3, 0.62], [0.7, 0]], 'chest.pitch': [[0, 0], [0.3, 0.22], [0.7, 0]], 'head.roll': [[0, 0], [0.3, 0.2], [0.7, 0]],
    'eyes.x': [[0, 0], [0.3, -0.12], [0.7, 0]], 'eyes.y': [[0, 0], [0.14, -0.02], [0.3, -0.09], [0.7, 0]], 'eyes.z': [[0, 0], [0.3, 0.17], [0.7, 0]],
    'hands.yaw': [[0, 0], [0.3, 0.35], [0.7, 0]], 'hands.roll': [[0, 0], [0.3, 0.35], [0.7, 0]]
  },
  'kick-spin': {
    turn: [[0, 0], [0.1, -0.55], [0.22, -1.9], [0.34, -2.85], [0.42, -3.15], [0.5, -3.4], [0.64, -4.8], [0.8, -6], [0.92, -2 * PI]],
    leg: [[0, 140, 12, 0.95], [0.12, 80, 22, 0.75], [0.24, 14, 42, 0.52], [0.33, 2, 78, 0.62], [0.41, -2, 97, 0.97], [0.46, -2, 98, 1], [0.58, 12, 68, 0.6], [0.72, 70, 26, 0.84], [0.88, 135, 11, 0.95]],
    up: [[0, 0], [0.24, -0.5], [0.34, -1.2], [0.5, -1.2], [0.68, 0]], flex: [[0, 0], [0.3, 0.25], [0.5, 0.25], [0.7, 0]],
    foot: [[0, 0]], heel: [[0, 0], [0.12, 0.3], [0.4, 0.2], [0.6, 0.3], [0.85, 0]],
    'pelvis.pitch': [[0, 0], [0.22, -0.15], [0.42, -0.62], [0.6, -0.25], [0.88, 0]], 'chest.pitch': [[0, 0], [0.22, -0.12], [0.42, -0.72], [0.62, -0.2], [0.88, 0]], 'chest.yaw': [[0, 0], [0.1, -0.2], [0.26, 0.1], [0.42, 0.3], [0.62, -0.1], [0.9, 0]],
    // The head stays on the other one as long as it can and then comes around first
    'head.yaw': [[0, 0], [0.12, 0.5], [0.2, 0.95], [0.3, -0.75], [0.42, -1.05], [0.6, -1], [0.74, -0.75], [0.92, 0]],
    'eyes.y': [[0, 0], [0.22, -0.06], [0.42, -0.24], [0.62, -0.1], [0.88, 0]], 'eyes.z': [[0, 0], [0.22, 0.05], [0.42, 0.38], [0.62, 0.16], [0.88, 0]],
    'hands.pitch': [[0, 0], [0.42, -0.35], [0.88, 0]], 'hands.z': [[0, 0], [0.22, 0.06], [0.42, 0.06], [0.88, 0]]
  }
};
// Seen from the outside the whole body does the kick: it winds up the other way first, the trunk leans against the leg, the head goes with it, the weapon comes to the chest and to the side of the leg that stands, so arms and leg have room, and then all of it swings back a little too far.
// Tracks here take the place of those above. The player who looks down at the own body never gets them, first person stays as it is
const SEEN = {
  'kick-front': {
    'pelvis.pitch': [[0, 0], [0.1, 0.08], [0.27, 0.56], [0.44, 0.16], [0.62, 0]], 'chest.pitch': [[0, 0], [0.1, -0.08], [0.27, 0.66], [0.46, -0.06], [0.64, 0]], 'chest.yaw': [[0, 0], [0.1, 0.12], [0.27, -0.16], [0.46, 0.08], [0.64, 0]], 'chest.roll': [[0, 0], [0.27, 0.12], [0.62, 0]],
    'head.pitch': [[0, 0], [0.11, 0.06], [0.27, -0.12], [0.46, 0.05], [0.64, 0]], 'head.roll': [[0, 0], [0.27, 0.07], [0.62, 0]],
    'eyes.x': [[0, 0], [0.14, -0.05], [0.44, -0.04], [0.64, 0]], 'eyes.y': [[0, 0], [0.11, -0.05], [0.27, -0.08], [0.46, -0.06], [0.64, 0]], 'eyes.z': [[0, 0], [0.11, -0.03], [0.27, 0.2], [0.46, 0.02], [0.64, 0]],
    'hands.y': [[0, 0], [0.11, -0.03], [0.27, -0.06], [0.64, 0]], 'hands.z': [[0, 0], [0.11, 0.05], [0.27, 0.12], [0.46, 0.04], [0.64, 0]], 'hands.pitch': [[0, 0], [0.11, -0.06], [0.27, 0.3], [0.46, -0.04], [0.64, 0]], 'hands.roll': [[0, 0], [0.27, 0.14], [0.62, 0]]
  },
  'kick-low': {
    'chest.yaw': [[0, 0], [0.08, -0.28], [0.22, 0.6], [0.4, 0.15], [0.54, 0]], 'chest.roll': [[0, 0], [0.08, -0.06], [0.22, 0.3], [0.54, 0]], 'chest.pitch': [[0, 0], [0.08, -0.08], [0.22, 0.1], [0.4, -0.08], [0.54, 0]], 'head.roll': [[0, 0], [0.22, 0.1], [0.54, 0]],
    'eyes.x': [[0, 0], [0.22, -0.11], [0.54, 0]], 'eyes.y': [[0, 0], [0.09, -0.05], [0.22, -0.08], [0.54, 0]],
    'hands.yaw': [[0, 0], [0.08, -0.12], [0.22, 0.42], [0.54, 0]], 'hands.roll': [[0, 0], [0.22, 0.2], [0.54, 0]], 'hands.y': [[0, 0], [0.22, -0.05], [0.54, 0]], 'hands.z': [[0, 0], [0.1, 0.05], [0.24, 0.08], [0.54, 0]]
  },
  'kick-high': {
    'chest.yaw': [[0, 0], [0.09, -0.26], [0.3, 0.85], [0.5, 0.3], [0.7, 0]], 'chest.roll': [[0, 0], [0.1, 0.05], [0.3, 0.76], [0.5, 0.2], [0.7, 0]], 'chest.pitch': [[0, 0], [0.1, -0.1], [0.3, 0.28], [0.52, -0.08], [0.7, 0]], 'head.roll': [[0, 0], [0.3, 0.34], [0.7, 0]],
    'eyes.x': [[0, 0], [0.3, -0.17], [0.7, 0]], 'eyes.y': [[0, 0], [0.1, -0.06], [0.3, -0.1], [0.52, -0.05], [0.7, 0]], 'eyes.z': [[0, 0], [0.1, -0.03], [0.3, 0.2], [0.7, 0]],
    'hands.yaw': [[0, 0], [0.09, -0.12], [0.3, 0.55], [0.5, 0.2], [0.7, 0]], 'hands.roll': [[0, 0], [0.3, 0.5], [0.7, 0]], 'hands.x': [[0, 0], [0.3, -0.03], [0.7, 0]], 'hands.y': [[0, 0], [0.3, -0.04], [0.7, 0]], 'hands.z': [[0, 0], [0.12, 0.05], [0.3, 0.1], [0.7, 0]]
  },
  'kick-side': {
    'chest.yaw': [[0, 0], [0.12, 0.2], [0.32, 0.95], [0.5, 0.35], [0.71, 0]], 'chest.roll': [[0, 0], [0.13, 0], [0.32, 0.76], [0.5, 0.2], [0.71, 0]], 'chest.pitch': [[0, 0], [0.13, -0.18], [0.32, 0.14], [0.52, -0.1], [0.71, 0]], 'head.roll': [[0, 0], [0.32, 0.28], [0.71, 0]],
    'eyes.y': [[0, 0], [0.13, -0.07], [0.32, -0.11], [0.5, -0.06], [0.71, 0]], 'eyes.z': [[0, 0], [0.13, -0.02], [0.32, 0.26], [0.71, 0]],
    'hands.yaw': [[0, 0], [0.13, 0.1], [0.32, 0.55], [0.5, 0.2], [0.71, 0]], 'hands.roll': [[0, 0], [0.32, 0.45], [0.71, 0]], 'hands.y': [[0, 0], [0.13, -0.03], [0.32, -0.04], [0.71, 0]], 'hands.z': [[0, 0], [0.13, 0.07], [0.32, 0.1], [0.71, 0]]
  },
  'kick-knee': {
    'pelvis.pitch': [[0, 0], [0.08, -0.2], [0.21, 0.62], [0.36, 0.1], [0.49, 0]], 'chest.pitch': [[0, 0], [0.08, -0.3], [0.21, 0.42], [0.36, -0.06], [0.49, 0]], 'chest.yaw': [[0, 0], [0.08, 0.1], [0.21, -0.12], [0.49, 0]], 'head.pitch': [[0, 0], [0.08, 0.08], [0.21, -0.1], [0.49, 0]],
    'eyes.x': [[0, 0], [0.21, -0.06], [0.49, 0]], 'eyes.y': [[0, 0], [0.08, -0.07], [0.21, 0.02], [0.36, -0.03], [0.49, 0]], 'eyes.z': [[0, 0], [0.08, -0.04], [0.21, 0.14], [0.49, 0]],
    'hands.x': [[0, 0], [0.21, -0.07], [0.49, 0]], 'hands.y': [[0, 0], [0.08, 0.07], [0.21, 0.03], [0.36, 0.02], [0.49, 0]], 'hands.z': [[0, 0], [0.08, -0.03], [0.21, 0.08], [0.49, 0]], 'hands.pitch': [[0, 0], [0.08, 0.1], [0.21, 0.22], [0.49, 0]], 'hands.roll': [[0, 0], [0.21, 0.15], [0.49, 0]]
  },
  'kick-axe': {
    leg: [[0, 140, 12, 0.95], [0.14, 38, 34, 0.8], [0.28, 16, 128, 0.94], [0.36, 2, 142, 0.99], [0.44, -3, 116, 0.99], [0.54, -3, 72, 0.95], [0.68, 6, 38, 0.82], [0.86, 22, 9, 0.95]],
    'pelvis.pitch': [[0, 0], [0.12, -0.05], [0.34, 0.5], [0.46, 0.4], [0.58, -0.05], [0.87, 0]], 'chest.pitch': [[0, 0], [0.12, -0.18], [0.34, 0.66], [0.46, 0.5], [0.6, -0.3], [0.74, -0.08], [0.87, 0]], 'chest.yaw': [[0, 0], [0.12, 0.15], [0.34, -0.1], [0.56, 0.15], [0.87, 0]], 'chest.roll': [[0, 0], [0.34, 0.16], [0.6, 0], [0.87, 0]],
    'head.pitch': [[0, 0], [0.34, -0.1], [0.58, 0.08], [0.87, 0]], 'eyes.x': [[0, 0], [0.34, -0.09], [0.6, -0.04], [0.87, 0]], 'eyes.y': [[0, 0], [0.12, -0.05], [0.34, -0.03], [0.6, -0.12], [0.87, 0]], 'eyes.z': [[0, 0], [0.12, -0.03], [0.34, 0.24], [0.46, 0.18], [0.6, -0.04], [0.87, 0]],
    'hands.x': [[0, 0], [0.12, -0.03], [0.32, -0.13], [0.48, -0.12], [0.64, -0.03], [0.87, 0]], 'hands.y': [[0, 0], [0.32, -0.1], [0.5, -0.06], [0.87, 0]], 'hands.z': [[0, 0], [0.12, 0.05], [0.3, 0.2], [0.48, 0.18], [0.64, 0.04], [0.87, 0]], 'hands.pitch': [[0, 0], [0.32, 0.4], [0.48, 0.3], [0.62, -0.1], [0.87, 0]], 'hands.yaw': [[0, 0], [0.32, 0.2], [0.5, 0.15], [0.87, 0]], 'hands.roll': [[0, 0], [0.32, 0.2], [0.87, 0]]
  },
  'kick-sweep': {
    'chest.yaw': [[0, 0], [0.16, -0.4], [0.36, 0.45], [0.48, 0.7], [0.66, 0.1], [0.81, 0]], 'chest.roll': [[0, 0], [0.16, -0.08], [0.36, 0.28], [0.5, 0.1], [0.81, 0]], 'head.roll': [[0, 0], [0.36, 0.14], [0.81, 0]],
    'hands.yaw': [[0, 0], [0.16, -0.2], [0.36, 0.32], [0.48, 0.42], [0.66, 0.08], [0.81, 0]], 'hands.roll': [[0, 0], [0.36, 0.24], [0.81, 0]], 'hands.pitch': [[0, 0], [0.2, -0.12], [0.5, -0.05], [0.81, 0]], 'hands.z': [[0, 0], [0.18, 0.09], [0.48, 0.12], [0.81, 0]], 'hands.y': [[0, 0], [0.2, -0.03], [0.5, -0.03], [0.81, 0]]
  },
  'kick-stomp': {
    // Up on the toes with the arms high, then all the weight falls behind the heel, the back goes round and the weapon comes down with it. The knee goes higher than that of the player, whose hands would be in its way
    leg: [[0, 20, 6, 0.95], [0.16, 6, 74, 0.5], [0.25, 6, 70, 0.52], [0.34, 6, 24, 0.99], [0.48, 6, 25, 0.99], [0.6, 10, 40, 0.8], [0.76, 22, 9, 0.95]],
    'pelvis.pitch': [[0, 0], [0.2, 0.2], [0.35, -0.2], [0.5, -0.18], [0.76, 0]], 'chest.pitch': [[0, 0], [0.1, -0.06], [0.22, 0.2], [0.36, -0.52], [0.5, -0.46], [0.64, -0.12], [0.77, 0]], 'chest.yaw': [[0, 0], [0.22, -0.18], [0.36, 0.24], [0.52, 0.18], [0.77, 0]], 'chest.roll': [[0, 0], [0.22, 0.12], [0.36, -0.1], [0.77, 0]],
    'head.pitch': [[0, 0], [0.22, -0.18], [0.36, -0.1], [0.77, 0]], 'head.roll': [[0, 0], [0.36, -0.08], [0.77, 0]],
    'eyes.x': [[0, 0], [0.2, -0.06], [0.36, 0.03], [0.77, 0]], 'eyes.y': [[0, 0], [0.08, -0.04], [0.23, 0.03], [0.36, -0.2], [0.5, -0.18], [0.77, 0]], 'eyes.z': [[0, 0], [0.22, 0.07], [0.36, -0.12], [0.5, -0.1], [0.77, 0]],
    'hands.y': [[0, 0], [0.22, 0.09], [0.36, -0.05], [0.5, -0.04], [0.77, 0]], 'hands.z': [[0, 0], [0.22, 0.03], [0.36, 0.04], [0.77, 0]], 'hands.pitch': [[0, 0], [0.22, 0.25], [0.36, -0.3], [0.52, -0.2], [0.77, 0]], 'hands.roll': [[0, 0], [0.22, 0.14], [0.36, -0.06], [0.77, 0]]
  },
  'kick-spin': {
    // The foot stays behind until the back is turned to the other one, then it goes straight under the hip and past the leg that stands. Less than 0 up = the same to the other side, so it does not swing around the hip
    leg: [[0, -40, -12, 0.95], [0.12, -25, -22, 0.8], [0.22, -14, -14, 0.66], [0.28, -34, 14, 0.58], [0.34, -12, 48, 0.66], [0.41, -2, 97, 0.97], [0.46, -2, 98, 1], [0.58, 12, 68, 0.6], [0.72, 70, 26, 0.84], [0.88, 135, 11, 0.95]],
    'chest.roll': [[0, 0], [0.42, -0.14], [0.62, 0.08], [0.9, 0]], 'eyes.y': [[0, 0], [0.1, -0.05], [0.22, -0.09], [0.42, -0.26], [0.62, -0.13], [0.9, 0]],
    'hands.yaw': [[0, 0], [0.1, -0.2], [0.26, 0.1], [0.42, 0.2], [0.62, -0.05], [0.9, 0]], 'hands.pitch': [[0, 0], [0.22, -0.16], [0.42, -0.6], [0.62, -0.2], [0.88, 0]], 'hands.y': [[0, 0], [0.24, -0.02], [0.32, -0.08], [0.44, -0.07], [0.6, -0.02], [0.88, 0]], 'hands.z': [[0, 0], [0.1, 0.02], [0.22, 0], [0.3, -0.04], [0.42, -0.08], [0.62, -0.01], [0.88, 0]]
  }
};
// The eyes of the player do not go around in a spin, so the own trunk stays upright under them. Leaning as it does for the others, it would lie right in the picture
const OWN = 0.1;
const ADDED = [...new Set([...Object.values(MOVES), ...Object.values(SEEN)].flatMap(m => Object.keys(m).filter(k => k.includes('.'))))], NONE = () => 0;
const LANDS = Object.fromEntries(Object.values(KICKS).map(k => [k.id, k.lands]));
const ready = (id, m) => ({
  leg: [1, 2, 3].map(i => track(m.leg.map(k => [k[0], i < 3 ? k[i] * D : k[i]]))), lands: LANDS[id], up: track(m.up), flex: track(m.flex), foot: track(m.foot), heel: track(m.heel), turn: m.turn ? track(m.turn) : NONE,
  added: ADDED.map(k => m[k] ? track(m[k]) : NONE)
});
const READY = Object.fromEntries(Object.entries(MOVES).map(([id, m]) => [id, { own: ready(id, m), seen: ready(id, { ...m, ...SEEN[id] }) }]));
const SAME = [0, 0, 0], BOTH = ['kick-front', 'kick-low', 'kick-knee', 'kick-side'];
// A stomp has a target, b.aimed: s when the foot is over it, when it starts to fall, how long it stays down, how long it takes to come off, and how long until what is under it has given way. BALLS = m from the ankle to the middle of the sole
const STOMP = 'kick-stomp', DROPS = { over: 0.24, falls: 0.25, stays: 0.17, off: 0.14, sinks: 0.07 }, BALLS = 0.05;
// How `vary` changes what is added: more of a turn, of a lean and of a step
const LOOSE = { yaw: [0, 0.14], pitch: [1, 0.22], roll: [1, 0.25], x: [2, 0.4], y: [2, 0.25], z: [2, 0.2] };
const PLACE = ADDED.map(k => k.split('.'));

export const kick = () => {
  const now = ADDED.map(() => 0), left = ADDED.map(() => 0), from = { x: 0, y: 0, z: 0 }, arms = shoulders();   // what is added now, what is left of the last kick
  let n = 0, move = null, t = 0, time = 1, vary = SAME, side = 'R', other = 'L', o = 1, turn = 0, rest = 0, share = 0, foot = 0, spare = 0, stood = 0, over = 0, steps = 0, stomps = false; const goal = { x: 0, y: 0, z: 0, on: false };   // turn = the whole body, rest and spare = what is left of it and of the foot, stood = s the other foot has been on the ground, over = s since the end, steps = s the other foot still needs to come down when the kick begins in the middle of its step, null = not known yet
  return {
    clear() { n = 0; move = null; share = turn = rest = foot = spare = 0; now.fill(0); left.fill(0); },
    weight(b) {
      const s = b.strike, next = s && READY[s.kind.id]?.[b.own ? 'own' : 'seen'];
      if (next && s.n !== n) {
        n = s.n; move = next; vary = s.kind.vary ?? SAME; time = s.kind.time; over = 0;
        for (let i = 0; i < now.length; i++) left[i] = now[i];
        rest = wrap(turn); spare = foot;
        // Out of a run the push goes with the leg that is behind. Otherwise a kick right after another one takes the leg that stood, and some just take the left one. The large ones are done only by the right one
        const runs = s.kind.id === 'kick-front' && b.moving > 0.6 && b.haste > 0.3, chain = share > 0.2;
        side = runs ? cycle(b.phase, -1) > cycle(b.phase, 1) ? 'L' : 'R' : BOTH.includes(s.kind.id) && (chain ? side === 'R' : vary[0] < -0.3) ? 'L' : 'R'; other = side === 'R' ? 'L' : 'R'; o = side === 'R' ? 1 : -1;
        stomps = s.kind.id === STOMP; goal.on = false;
        if (stomps) { side = b.aimed ? b.aimed.x < 0 ? 'L' : 'R' : vary[0] < 0 ? 'L' : 'R'; other = side === 'R' ? 'L' : 'R'; o = side === 'R' ? 1 : -1; }   // the leg that is nearer
        const f = b.feet[side]; from.x = f.x; from.y = f.y; from.z = f.z;
        stood = 0; steps = null;
      }
      if (!move) return 0;
      if (next) t = s.t; else { t += b.dt; over += b.dt; if (t < time - OUT) t = time - OUT; }   // broken off: straight to the end
      if (t >= time && over > 0.12) { move = null; share = turn = rest = foot = spare = 0; now.fill(0); return 0; }
      return 1;
    },
    pose(p, b) {
      // The load and the way back are quicker or slower than usual, the hit is not
      const before = move.lands, after = time - before, late = clamp((t - before) / after, 0, 1);
      act(p, b, t < before ? t - 0.06 * vary[2] * before * sin(PI * t / before) : t - 0.04 * vary[0] * after * sin(PI * late), t);
    }
  };
  // t = where the kick is, all = s since it began
  function act(p, b, t, all) {
    const fade = exp(-all * 13), q = o;   // a kick with the left leg is the same in a mirror
    turn = wrap(move.turn(t) + rest * fade); foot = move.foot(t) + spare * fade;
    const { x: ax, z: az } = p.hands;
    arms.from(p);
    for (let i = 0; i < now.length; i++) {
      const [part, key] = PLACE[i], [of, much] = LOOSE[key];
      now[i] = move.added[i](t) * (1 + vary[of] * much) + left[i] * fade;
      p[part][key] += now[i] * (key === 'yaw' || key === 'roll' || key === 'x' ? q : 1) * (b.own && b.strike?.kind.around && (key === 'pitch' || key === 'z') ? OWN : 1);
    }
    if (!b.own) {
      arms.follow(p, b.size);
      if (turn) { const x = p.hands.x - ax, z = p.hands.z - az; p.hands.x = ax + x * cos(turn) + z * sin(turn); p.hands.z = az + z * cos(turn) - x * sin(turn); }   // to the chest, wherever that looks now
    }
    if (turn) { p.pelvis.yaw += turn; p.chest.yaw += turn; p.head.yaw += turn; p.hands.yaw += turn; }
    stood = b.flying ? 0 : stood + b.dt;
    const end = clamp((time - t) / OUT, 0, 1);
    share = soft(end);
    const begins = soft(t / IN), f = p[side], g = p[other], { upper, lower, ankle, thigh, drop } = b.size;
    // The leg that stands, under the body. In the air it stays as the jump has it
    if (!b.flying) {
      steps ??= !b.own && g.down < 0.5 ? DOWN : 0;
      const on = soft(stood / (steps || IN)), k = share * on;
      g.x = mix(g.x, -o * 0.07, k); g.z = mix(g.z, 0.04, k); g.y = mix(g.y, 0, on);
      g.pitch = mix(g.pitch, -move.heel(t), k); g.roll *= 1 - k; g.yaw = mix(g.yaw, 0.1 * -o, k) + foot * o + turn; g.down = stood < steps ? 0 : 1; g.turns = 1; g.slack = mix(g.slack, 0.42, k); g.out = mix(g.out, 0.16, k);
    }
    const yaw = p.pelvis.yaw, high = move.leg[1](t), a = (move.leg[0](t) + 0.09 * vary[0] * sin(high)) * o, e = high * (1 + 0.05 * vary[1]), long = (upper + lower) * 0.995 * move.leg[2](t);
    const hx = b.hips.x + o * thigh * cos(yaw), hz = b.hips.z - o * thigh * sin(yaw), hy = b.hips.y + drop + o * thigh * sin(p.pelvis.roll);
    const x = mix(from.x, hx + sin(a) * sin(e) * long, begins), z = mix(from.z, hz - cos(a) * sin(e) * long, begins), y = max(b.flying ? -9 : ANKLE, mix(from.y, hy - cos(e) * long, begins));
    let px = x, py = y, pz = z, flat = 0;
    if (stomps) {
      if (b.aimed) Object.assign(goal, b.aimed, { on: true });
      const { lands } = move, { over, falls, stays, off, sinks } = DROPS, back = 1 - soft((t - lands - stays) / off), fall = clamp((t - falls) / (lands - falls), 0, 1), down = fall * fall * back;
      // Over it and then straight down on it, as far from the hip as the leg can be
      if (goal.on) {
        const tx = goal.x + sin(yaw) * BALLS - hx, tz = goal.z + cos(yaw) * BALLS - hz, ty = mix(goal.y, 0, soft((t - lands) / sinks)) + ankle, reach = (upper + lower) * 0.995, far = sqrt(max(0.01, reach * reach - (hy - ty) ** 2)), k = min(1, far / (hypot(tx, tz) || 1)), to = soft(t / over) * back;
        px = mix(x, hx + tx * k, to); pz = mix(z, hz + tz * k, to); py = max(ANKLE, mix(y, ty, down));
      }
      flat = down;
    }
    f.x = mix(f.x, px, share); f.z = mix(f.z, pz, share); f.y = mix(f.y, py - ankle, share);
    f.yaw = yaw + wrap(f.yaw - yaw) * (1 - share); f.pitch *= 1 - share; f.roll *= 1 - share; f.pivot = mix(f.pivot, 0, share);
    f.up = mix(f.up, move.up(t), share); f.out = mix(f.out, 0, share); f.limb = share * begins * (b.own || b.flying ? 1 : soft((y - LOW) / 0.16)) * (1 - flat); f.flex = move.flex(t);
    if (end > 0.25 || b.flying) f.down = 0; else { f.down = 1; f.slack = 0.3; }
  }
};

// Falls of falls.js by the whole body: how it goes down, lies there and gets up. The eyes come down with the person, this turns the trunk under them and moves the legs.
// A leg in the air is given from its hip as in kick.js: [s, degrees from ahead to the right, degrees up from hanging down (90 = level), share of its length]. Who gets up plants both feet, `plant` = [s the first one is there, s the other one], `swing` = s it takes, `feet` = where, [x, z] m from under the person
// No two falls look the same: `vary` of the fall says on which side, how far apart the legs are and how the trunk is turned
import { clamp, mix, soft, track } from './gait.js';
import { shoulders } from './shoulders.js';

const { sin, cos, max } = Math, D = Math.PI / 180, LOW = 0.075, HOLDS = 0.8, STEPS = 0.12, APART = 0.45, TOES = 0.12;   // m the ankle is over the ground at least, how much of the way of the shoulders the hands go with them, m a foot is lifted on its way under the body, rad the knees go apart to make room for the arms between them, m the toes of a leg that trails behind reach below its ankle
const MOVES = {
  drop: {
    pelvis: [[0, 0], [0.1, -0.1], [0.2, 0.6], [0.32, 1.32], [0.45, 1.4], [0.6, 1.2], [0.76, 1.3], [0.95, 1.25], [1.18, 0.25], [1.38, -0.4], [1.7, 0]],
    chest: [[0, -0.1], [0.1, -0.3], [0.2, 0.25], [0.32, 0.95], [0.45, 1.02], [0.6, 0.8], [0.76, 1.1], [0.95, 0.95], [1.18, 0.05], [1.38, -0.5], [1.7, 0]],
    turn: [[0, 0], [0.2, 0.2], [0.34, 0.45], [0.76, 0.3], [1.1, 0], [1.7, 0]], side: [[0, 0], [0.32, 0.3], [0.5, 0.35], [0.76, 0.3], [0.98, 0.18], [1.2, 0], [1.7, 0]],
    R: [[0, 10, 14, 0.94], [0.1, 4, 45, 0.7], [0.21, 2, 92, 0.46], [0.32, -2, 95, 0.99], [0.42, -2, 93, 0.99], [0.58, 6, 78, 0.72], [0.76, 12, 88, 0.7], [0.92, 12, 62, 0.66]],
    L: [[0, 0, 8, 0.97], [0.1, -4, 30, 0.78], [0.21, 0, 88, 0.48], [0.33, 3, 88, 0.98], [0.42, 3, 86, 0.98], [0.6, -8, 66, 0.8], [0.76, -10, 74, 0.8], [0.92, -12, 60, 0.62]],
    plant: [0.9, 1.0], knee: 1
  },
  back: {
    pelvis: [[0, 0], [0.12, -0.12], [0.3, 0.75], [0.46, 1.25], [0.6, 1.42], [1.5, 1.32], [1.68, 1.05], [1.92, 0.25], [2.14, -0.4], [2.5, 0]],
    chest: [[0, 0], [0.1, -0.5], [0.3, 0.15], [0.46, 0.95], [0.58, 1.32], [0.8, 1.18], [1.5, 1.1], [1.68, 0.75], [1.92, 0.05], [2.14, -0.5], [2.5, 0]],
    turn: [[0, 0], [0.46, 0.25], [0.9, 0.35], [1.5, 0.2], [2, 0], [2.5, 0]], side: [[0, 0], [0.3, 0.15], [0.5, 0.3], [1.1, 0.22], [1.6, 0.3], [1.92, 0.05], [2.5, 0]],
    R: [[0, 8, 6, 0.97], [0.12, 5, 30, 0.96], [0.3, 4, 64, 0.88], [0.46, 5, 98, 0.8], [0.6, 9, 104, 0.76], [0.85, 12, 72, 0.78], [1.2, 13, 60, 0.68], [1.5, 13, 58, 0.62]],
    L: [[0, -6, 4, 0.98], [0.12, -5, 18, 0.97], [0.3, -6, 50, 0.93], [0.48, -7, 84, 0.9], [0.64, -10, 88, 0.88], [0.9, -14, 72, 0.95], [1.3, -13, 70, 0.93], [1.5, -12, 62, 0.72]],
    plant: [1.46, 1.62], knee: 1
  },
  front: {
    pelvis: [[0, 0], [0.14, 0.12], [0.34, -0.8], [0.5, -1.3], [0.62, -1.42], [1.4, -1.42], [1.68, -1.5], [1.95, -1.15], [2.15, -0.65], [2.5, 0]],
    chest: [[0, 0], [0.12, 0.3], [0.34, -0.75], [0.5, -1.2], [0.62, -1.38], [0.95, -1.15], [1.4, -1.15], [1.68, -1.1], [1.95, -0.85], [2.15, -0.5], [2.5, 0]],
    turn: [[0, 0], [0.5, 0.2], [1.4, 0.15], [1.95, 0], [2.5, 0]], side: [[0, 0], [0.34, 0.12], [0.55, 0.2], [1.2, 0.08], [1.7, -0.12], [2, 0], [2.5, 0]],
    R: [[0, 8, 4, 0.97], [0.14, 175, 16, 0.99], [0.22, 173, 46, 0.99], [0.3, 172, 64, 0.99], [0.38, 172, 78, 0.98], [0.5, 172, 86, 0.95], [0.62, 170, 92, 0.86], [0.9, 170, 84, 0.97], [1.4, 168, 84, 0.96], [1.68, 168, 58, 0.97], [1.85, 168, 45, 0.9]],
    L: [[0, -8, 6, 0.97], [0.14, 184, 20, 0.99], [0.22, 187, 48, 0.99], [0.3, 188, 66, 0.99], [0.38, 188, 79, 0.99], [0.5, 188, 86, 0.97], [0.62, 190, 86, 0.95], [0.9, 190, 83, 0.98], [1.4, 192, 84, 0.96], [1.68, 192, 56, 0.96], [1.85, 192, 45, 0.9]],
    plant: [1.66, 1.8], swing: 0.3, knee: -1
  }
};
// What only others see, on top of that: [s, value] of the pose as in kick.js. Whoever loses the ground throws the arms up, tucks the chin in and folds on the ground, and gets up with the weight of the arms and the head in front of the feet. First person has its own hands and stays as it is
const SEEN = {
  drop: {
    'hands.y': [[0, 0], [0.12, -0.05], [0.32, 0.06], [0.58, 0.08], [0.78, -0.03], [0.95, 0.05], [1.18, 0.09], [1.42, -0.03], [1.7, 0]], 'hands.z': [[0, 0], [0.12, 0.08], [0.32, 0.04], [0.76, 0.05], [1.2, -0.05], [1.42, 0.05], [1.7, 0]], 'hands.pitch': [[0, 0], [0.12, -0.12], [0.32, 0.4], [0.58, 0.5], [0.78, 0.15], [0.95, 0.25], [1.2, -0.08], [1.42, -0.2], [1.7, 0]], 'hands.roll': [[0, 0], [0.32, 0.2], [0.76, 0.12], [1.1, 0], [1.7, 0]],
    'head.pitch': [[0, 0], [0.32, -0.05], [0.66, -0.25], [0.8, 0.1], [0.98, -0.05], [1.4, 0.08], [1.7, 0]], 'head.roll': [[0, 0], [0.32, 0.12], [0.76, 0.16], [1.1, 0], [1.42, -0.06], [1.7, 0]]
  },
  back: {
    'hands.y': [[0, 0], [0.14, 0.03], [0.3, 0.06], [0.5, -0.03], [0.7, 0.03], [1.5, 0.04], [1.72, 0.14], [1.95, 0.12], [2.18, -0.05], [2.5, 0]], 'hands.z': [[0, 0], [0.14, 0.05], [0.5, 0.06], [1.5, 0.03], [1.72, 0], [1.95, -0.06], [2.18, 0.05], [2.5, 0]], 'hands.pitch': [[0, 0], [0.12, 0.12], [0.3, 0.38], [0.52, 0.1], [0.72, 0.3], [1.5, 0.22], [1.72, 0.12], [1.95, 0.05], [2.18, -0.2], [2.5, 0]], 'hands.roll': [[0, 0], [0.3, 0.3], [0.55, 0.1], [1.5, 0.12], [1.95, 0], [2.5, 0]],
    'head.pitch': [[0, 0], [0.1, -0.2], [0.34, -0.3], [0.52, 0.12], [0.8, -0.05], [1.55, -0.08], [2.14, 0.08], [2.5, 0]], 'head.roll': [[0, 0], [0.3, 0.16], [0.52, 0.24], [0.9, 0.1], [1.6, 0.12], [2.1, -0.06], [2.5, 0]]
  },
  front: {
    'hands.y': [[0, 0], [0.16, 0.06], [0.38, -0.08], [0.55, 0], [1.4, 0], [1.58, -0.07], [1.9, -0.05], [2.2, -0.03], [2.5, 0]], 'hands.z': [[0, 0], [0.16, -0.03], [0.5, 0.08], [0.9, 0.02], [1.42, 0.04], [1.62, 0.1], [2.1, 0.08], [2.5, 0]], 'hands.pitch': [[0, 0], [0.14, 0.35], [0.38, -0.1], [0.55, 0.08], [0.9, 0], [1.42, 0], [1.65, -0.12], [2.15, -0.15], [2.5, 0]], 'hands.roll': [[0, 0], [0.34, 0.15], [0.55, 0.08], [1.4, 0], [1.7, -0.1], [2.1, 0], [2.5, 0]],
    'head.pitch': [[0, 0], [0.12, 0.15], [0.36, 0.2], [0.56, -0.18], [0.85, 0], [1.4, 0], [1.6, -0.14], [2, -0.08], [2.5, 0]], 'head.roll': [[0, 0], [0.34, 0.12], [0.56, 0.24], [1, 0.06], [1.65, -0.12], [2.1, 0.04], [2.5, 0]]
  }
};
const FEET = { drop: { L: [-0.17, -0.42], R: [0.19, -0.2] }, back: { L: [-0.17, -0.42], R: [0.19, -0.2] }, front: { L: [-0.15, -0.12], R: [0.17, 0.32] } };
const READY = Object.fromEntries(Object.entries(MOVES).map(([id, m]) => {
  // Over the back of the leg: the angle to the side stays near where it was, so 5 to 172 degrees would swing it around. Legs that go behind are given as up below zero
  const leg = list => { const all = list.map(([t, a, e, l]) => Math.abs(a) > 90 ? [t, a - 180, -e, l] : [t, a, e, l]); return [1, 2, 3].map(i => track(all.map(k => [k[0], i < 3 ? k[i] * D : k[i]]))); };
  const seen = Object.entries(SEEN[id]).map(([k, list]) => [...k.split('.'), track(list)]);
  return [id, { seen, pelvis: track(m.pelvis), chest: track(m.chest), turn: track(m.turn), side: track(m.side), R: leg(m.R), L: leg(m.L), plant: m.plant, swing: m.swing ?? 0.16, knee: m.knee }];
}));

export const floor = () => {
  const from = { R: { x: 0, y: 0, z: 0 }, L: { x: 0, y: 0, z: 0 } };
  const arms = shoulders();
  let n = 0, k = 0;
  return {
    clear() { n = k = 0; },
    weight(b) {
      const f = b.tumble;
      if (!f) { k = 0; return 0; }
      if (f.n !== n) { n = f.n; for (const s of ['R', 'L']) Object.assign(from[s], b.feet[s]); }
      return k = soft((f.fall.time - f.t) / 0.24);
    },
    pose(p, b) {
      const { name, t, vary = [0, 0, 0], yaw } = b.tumble, m = READY[name], { upper, lower, ankle, thigh, drop } = b.size, begins = soft(t / 0.1), swings = name === 'drop' ? soft(t / 0.2) : begins, o = vary[0] < 0 ? -1 : 1;   // o = the side it falls on
      const turn = yaw + m.turn(t) * o * (1 + 0.4 * vary[2]), side = m.side(t) * o * (1 + 0.5 * vary[1]);
      const set = (part, pitch, yaw, roll) => { part.pitch = mix(part.pitch, pitch, begins); part.yaw = mix(part.yaw, yaw, begins); part.roll = mix(part.roll, roll, begins); };
      arms.from(p);
      set(p.pelvis, m.pelvis(t), turn, side); set(p.chest, m.chest(t) + 0.05 * vary[2], turn * 0.55, side * 0.7);
      const still = 1 - soft(t / 0.16); p.eyes.x *= still; p.eyes.y *= still; p.eyes.z *= still;
      if (!b.own) {
        arms.follow(p, b.size, HOLDS);
        for (const [part, key, at] of m.seen) p[part][key] += at(t) * (key === 'roll' ? o * (1 + 0.5 * vary[1]) : 1 + 0.25 * vary[key === 'pitch' ? 2 : 0]);
      }
      const long = (upper + lower) * 0.995, py = p.pelvis.yaw;
      for (const [s, q] of b.sides) {
        const f = p[s], own = m[o > 0 ? s : s === 'R' ? 'L' : 'R'], a = own[0](t) * o * (1 + 0.5 * vary[1]) - turn, e = own[1](t) + 0.12 * vary[2] * q * soft(t / 0.4), l = own[2](t) * long;
        const hx = b.hips.x + q * thigh * cos(py), hz = b.hips.z - q * thigh * sin(py), hy = b.hips.y + drop * cos(p.pelvis.pitch);
        const x = mix(from[s].x, hx + sin(a) * sin(e) * l, swings), z = mix(from[s].z, hz - cos(a) * sin(e) * l, swings), y = max(LOW + (m.knee < 0 && !b.own ? TOES * (0.4 + max(0, cos(e))) * swings : 0), mix(from[s].y, hy - cos(e) * l, swings));
        const on = soft((t - m.plant[(q > 0) === (o > 0) ? 1 : 0]) / m.swing), [px, pz] = FEET[name][s], c = cos(yaw), si = sin(yaw), ends = clamp((b.tumble.fall.time - t) / 0.3, 0, 1);
        const gx = px * c + pz * si, gz = pz * c - px * si;
        Object.assign(f, { x: mix(x, gx, on), z: mix(z, gz, on), y: mix(y - ankle, 0, on) + (m.knee < 0 && !b.own ? STEPS * sin(Math.PI * on) : 0), pitch: 0, roll: 0, yaw: yaw * (on > 0.5 ? 1 : 0.8) - q * 0.15, down: on > 0.95 ? 1 : 0, slack: 0.5, pivot: on, limb: begins * (1 - on), flex: 0.1, turns: 0, kneel: 0, out: 0.14 + (m.knee < 0 ? 1.1 * sin(Math.PI * on) : b.own ? 0 : APART * on * soft((b.tumble.fall.time - t - 0.15) / 0.4)), up: m.knee < 0 ? mix(-begins, 0.35 * ends, soft(on * 2.5)) : (1 - on) * begins + 0.35 * on * ends });
      }
    }
  };
};

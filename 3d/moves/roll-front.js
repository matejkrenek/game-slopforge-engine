// Rolls ahead. The weapon goes to the chest, the trunk folds down between the arms, it rolls from a shoulder over the back to the other hip and gets up over one foot into the next step
import { hang, limb, mix, soft, track, trunk } from './acrobat.js';
import { SEEN } from './rolls-seen.js';
import { tumble } from './tumble.js';

const leg = { hip: 0, knee: 0, out: 0 };
// Tracks of one roll as a kind: [s, value]. whole = rad around, over = rad to the side of the shoulder, middle and reach = m, see 3d/stunts.js, pelvis, chest and chin = rad, R and L = the leg of the side it goes over and the other one, see limb(),
// goes = `over` of 3d/stunts.js,
// lift and plant = s when these two leave the ground and are back on it, tuck = the weapon at the chest, lies = s when it comes down to the ground, ear = rad the head is held away from the shoulder it goes over
function roll({ goes, id, name, odds, fits, time, free, down, hold, go, most, whole, over, middle, reach, pelvis, chest, chin, R, L, lift, plant, tuck, ear = 0.5, pace, lies = hold[0] + 0.06 }) {
  const w = track(whole), m = track(middle), r = track(reach), pe = track(pelvis), ch = track(chest), ci = track(chin), first = limb(R), second = limb(L), tu = track(tuck), aside = track(over);
  return {
    id, name, odds, fits, of: 'roll', way: 'ahead', over: goes, time, free, down, hold, go, most, pace,
    whole(s, to) { to.pitch = w(s.t); to.roll = aside(s.t) * s.side; to.yaw = aside(s.t) * -0.8 * s.side; },
    middle: s => m(s.t), reach: s => r(s.t), tuck: s => tu(s.t), seen: SEEN[id] && tumble({ ...SEEN[id], ahead: true, time }).pose,
    rest: s => soft((s.t - lies) / 0.08) * soft((hold[1] - s.t) / 0.08),
    pose(p, b, s) {
      const { t } = s, k = soft(t / 0.1) * soft((time - t) / 0.14);
      trunk(p, { pelvis: pe(t), chest: ch(t), chin: ci(t), yaw: s.yaw }, k);
      p.head.roll = mix(p.head.roll, ear * s.side * soft((t - 0.06) / 0.12) * soft((hold[1] - 0.1 - t) / 0.12), k);
      for (const [side, o] of b.sides) {
        const mine = o === s.side, up = lift[mine ? 0 : 1], on = plant[mine ? 0 : 1];
        hang(p, b, side, (mine ? first : second)(t, leg), soft((t - up) / 0.1) * soft((on - t) / 0.1), mix(-0.7, 0.2, soft((t - 0.4) / 0.15)));
      }
    }
  };
}
const level = q => q.high < 0.7 && !q.low || !!q.over, SPRINT = 4.4;   // m/s from which it is a dive
export const kinds = [
  roll({
    id: 'roll-front', name: 'Roll over the shoulder', odds: 3, fits: level, goes: { at: [0.27, 0.58, 0.74], near: -0.3, past: 0 }, time: 0.86, free: 0.66, down: 0.3, hold: [0.1, 0.66], go: 3.6, most: 5.6,
    whole: [[0.04, 0], [0.18, -0.9], [0.3, -2.2], [0.42, -3.7], [0.54, -5.1], [0.68, -6.283]],
    over: [[0.05, 0], [0.24, 0.45], [0.42, 0.3], [0.64, 0]],
    middle: [[0, 1], [0.12, 0.8], [0.24, 0.48], [0.36, 0.3], [0.52, 0.3], [0.64, 0.46], [0.86, 1]], reach: [[0, 0.62], [0.12, 0.58], [0.3, 0.42], [0.54, 0.42], [0.66, 0.52], [0.86, 0.62]],
    pelvis: [[0, 0], [0.14, -0.25], [0.3, 0.35], [0.5, 0.45], [0.66, 0.1], [0.86, 0]], chest: [[0, -0.1], [0.14, -0.7], [0.3, -0.85], [0.52, -0.8], [0.68, -0.6], [0.86, -0.1]], chin: [[0, 0], [0.16, 0.5], [0.3, 0.75], [0.5, 0.6], [0.7, 0]],
    R: [[0.08, -15, 15, 0], [0.2, 20, 60, 4], [0.34, 95, 110, 8], [0.5, 110, 128, 10], [0.66, 100, 110, 6]], L: [[0.08, 5, 20, 0], [0.2, -5, 25, 2], [0.34, 60, 60, 6], [0.5, 100, 105, 10], [0.7, 85, 105, 6]],
    lift: [0.13, 0.08], plant: [0.74, 0.8], tuck: [[0, 0], [0.12, 1], [0.58, 1], [0.7, 0]]
  }),
  // Small as a ball straight over the back, both feet down at once
  roll({
    id: 'roll-tuck', name: 'Straight roll', odds: 1, fits: q => level(q) && q.speed < SPRINT, goes: { at: [0.26, 0.55, 0.69], near: -0.3, past: 0 }, time: 0.84, free: 0.66, down: 0.28, hold: [0.1, 0.64], go: 3.2, most: 4.6, ear: 0.08,
    whole: [[0.05, 0], [0.18, -1], [0.29, -2.4], [0.41, -4], [0.52, -5.3], [0.66, -6.283]],
    over: [[0.05, 0], [0.24, 0.08], [0.6, 0]],
    middle: [[0, 1], [0.12, 0.74], [0.23, 0.45], [0.34, 0.28], [0.5, 0.28], [0.62, 0.46], [0.84, 1]], reach: [[0, 0.62], [0.12, 0.55], [0.28, 0.42], [0.52, 0.42], [0.64, 0.5], [0.84, 0.62]],
    pelvis: [[0, 0], [0.12, -0.35], [0.28, 0.45], [0.48, 0.5], [0.64, 0.1], [0.84, 0]], chest: [[0, -0.1], [0.12, -0.8], [0.28, -0.86], [0.5, -0.8], [0.66, -0.65], [0.84, -0.1]], chin: [[0, 0], [0.14, 0.65], [0.3, 0.9], [0.48, 0.7], [0.68, 0]],
    R: [[0.08, 10, 40, 0], [0.18, 30, 50, 4], [0.32, 105, 125, 8], [0.5, 115, 135, 9], [0.64, 105, 118, 8]], L: [[0.08, 5, 30, 0], [0.18, 25, 45, 4], [0.33, 102, 120, 8], [0.5, 113, 132, 9], [0.65, 102, 116, 8]],
    lift: [0.15, 0.13], plant: [0.68, 0.71], tuck: [[0, 0], [0.12, 1], [0.56, 1], [0.68, 0]]
  }),
  // Up on one knee with the weapon already on the target, only then on the feet
  roll({
    id: 'roll-knee', name: 'Roll onto a knee', odds: 1.5, fits: q => level(q) && !q.over && q.speed < SPRINT, time: 1.16, free: 0.68, down: 0.31, hold: [0.1, 0.68], go: 3.4, most: 4.6, pace: s => 1 - 0.8 * soft((s.t - 0.62) / 0.16),
    whole: [[0.04, 0], [0.18, -0.85], [0.31, -2.2], [0.43, -3.7], [0.56, -5.2], [0.7, -6.283]],
    over: [[0.05, 0], [0.25, 0.5], [0.44, 0.35], [0.66, 0]],
    middle: [[0, 1], [0.12, 0.78], [0.25, 0.47], [0.37, 0.3], [0.54, 0.3], [0.68, 0.52], [0.84, 0.58], [1.16, 1]], reach: [[0, 0.62], [0.12, 0.58], [0.3, 0.42], [0.55, 0.42], [0.7, 0.58], [1.16, 0.62]],
    pelvis: [[0, 0], [0.14, -0.25], [0.3, 0.35], [0.52, 0.4], [0.7, 0], [1.16, 0]], chest: [[0, -0.1], [0.14, -0.7], [0.3, -0.85], [0.54, -0.75], [0.7, -0.2], [0.9, -0.16], [1.16, -0.1]], chin: [[0, 0], [0.16, 0.5], [0.3, 0.75], [0.52, 0.6], [0.7, 0]],
    R: [[0.08, -15, 15, 0], [0.2, 20, 60, 4], [0.34, 100, 125, 8], [0.5, 95, 138, 8], [0.66, 25, 112, 6], [0.84, 8, 100, 5], [1.02, 30, 55, 2]], L: [[0.08, 5, 20, 0], [0.2, -5, 25, 2], [0.34, 60, 60, 6], [0.5, 105, 100, 10], [0.7, 88, 92, 6]],
    lift: [0.13, 0.08], plant: [1.08, 0.74], tuck: [[0, 0], [0.12, 1], [0.54, 1], [0.66, 0]]
  }),
  // Out of a sprint: off one foot flat through the air, the hands take the ground, over the shoulder and straight on running
  roll({
    id: 'roll-dive', name: 'Dive into a roll', odds: 4, fits: q => level(q) && q.speed >= SPRINT, goes: { at: [0.44, 0.74, 0.88], near: -0.3, past: 0 }, time: 1, free: 0.82, down: 0.48, hold: [0.1, 0.82], go: 4.8, most: 6, lies: 0.4,
    whole: [[0.04, 0], [0.17, -0.75], [0.3, -1.55], [0.42, -2.35], [0.54, -3.7], [0.66, -5.1], [0.82, -6.283]],
    over: [[0.16, 0], [0.4, 0.4], [0.58, 0.3], [0.78, 0]],
    middle: [[0, 1], [0.1, 0.96], [0.2, 0.92], [0.3, 0.8], [0.4, 0.55], [0.5, 0.33], [0.64, 0.3], [0.78, 0.48], [1, 1]], reach: [[0, 0.62], [0.2, 0.66], [0.34, 0.58], [0.46, 0.42], [0.68, 0.42], [0.8, 0.52], [1, 0.62]],
    pelvis: [[0, 0], [0.1, -0.15], [0.24, 0], [0.44, 0.3], [0.64, 0.45], [0.8, 0.1], [1, 0]], chest: [[0, -0.12], [0.1, -0.35], [0.22, 0.05], [0.34, -0.25], [0.46, -0.85], [0.66, -0.85], [0.82, -0.6], [1, -0.12]], chin: [[0, 0], [0.12, 0], [0.24, -0.25], [0.36, 0.45], [0.48, 0.8], [0.64, 0.6], [0.84, 0]],
    R: [[0.06, 40, 70, 0], [0.18, 5, 35, 3], [0.3, -8, 22, 5], [0.42, 30, 50, 7], [0.54, 100, 115, 9], [0.66, 110, 128, 9], [0.8, 95, 108, 6]], L: [[0.06, -20, 10, 0], [0.18, -18, 12, 3], [0.32, -10, 18, 6], [0.44, 5, 30, 7], [0.56, 65, 65, 9], [0.68, 105, 108, 9], [0.84, 82, 100, 6]],
    lift: [0.04, 0.12], plant: [0.88, 0.94], tuck: [[0.06, 0], [0.22, 0.6], [0.4, 1], [0.72, 1], [0.86, 0]]
  }),
  // Down from a height: the knees give in at once and the fall goes on along the ground
  roll({
    id: 'roll-land', name: 'Landing roll', odds: 1, fits: q => q.high >= 0.7 && !q.over, time: 0.9, free: 0.7, down: 0.34, hold: [0.14, 0.7], go: 4, most: 5.8,
    whole: [[0.08, 0], [0.22, -0.9], [0.34, -2.2], [0.46, -3.7], [0.58, -5.1], [0.72, -6.283]],
    over: [[0.08, 0], [0.28, 0.55], [0.46, 0.35], [0.68, 0]],
    middle: [[0, 0.96], [0.08, 0.68], [0.16, 0.52], [0.28, 0.42], [0.4, 0.3], [0.56, 0.3], [0.68, 0.46], [0.9, 1]], reach: [[0, 0.62], [0.12, 0.52], [0.3, 0.42], [0.58, 0.42], [0.7, 0.52], [0.9, 0.62]],
    pelvis: [[0, -0.1], [0.1, -0.5], [0.2, -0.45], [0.34, 0.3], [0.54, 0.45], [0.7, 0.1], [0.9, 0]], chest: [[0, -0.2], [0.1, -0.85], [0.34, -0.95], [0.56, -0.8], [0.72, -0.6], [0.9, -0.1]], chin: [[0, 0], [0.18, 0.4], [0.32, 0.75], [0.54, 0.6], [0.74, 0]],
    R: [[0.12, 40, 80, 2], [0.24, 45, 85, 5], [0.38, 100, 118, 8], [0.54, 110, 130, 10], [0.7, 100, 110, 6]], L: [[0.12, 20, 70, 0], [0.24, 10, 45, 3], [0.38, 65, 65, 6], [0.54, 102, 105, 10], [0.74, 85, 105, 6]],
    lift: [0.18, 0.15], plant: [0.78, 0.84], tuck: [[0, 0.3], [0.1, 1], [0.62, 1], [0.74, 0]]
  }),
  // Out of a crouch or a slide: hardly over the ground, quick
  roll({
    id: 'roll-low', name: 'Low roll', odds: 1, fits: q => q.low && !q.over, time: 0.78, free: 0.58, down: 0.22, hold: [0.04, 0.58], go: 3.2, most: 5.6,
    whole: [[0.02, 0], [0.12, -0.9], [0.23, -2.2], [0.34, -3.7], [0.46, -5.1], [0.6, -6.283]],
    over: [[0.02, 0], [0.18, 0.6], [0.34, 0.4], [0.56, 0]],
    middle: [[0, 0.56], [0.1, 0.46], [0.2, 0.36], [0.3, 0.29], [0.44, 0.29], [0.57, 0.46], [0.78, 1]], reach: [[0, 0.56], [0.1, 0.5], [0.24, 0.4], [0.46, 0.4], [0.59, 0.52], [0.78, 0.62]],
    pelvis: [[0, -0.2], [0.1, -0.2], [0.23, 0.35], [0.42, 0.45], [0.58, 0.1], [0.78, 0]], chest: [[0, -0.4], [0.1, -0.8], [0.23, -0.95], [0.44, -0.85], [0.6, -0.6], [0.78, -0.1]], chin: [[0, 0], [0.1, 0.5], [0.22, 0.8], [0.42, 0.6], [0.62, 0]],
    R: [[0.04, 60, 110, 3], [0.14, 55, 100, 6], [0.27, 105, 125, 9], [0.42, 110, 130, 10], [0.58, 100, 110, 6]], L: [[0.04, 20, 90, 0], [0.14, 10, 50, 4], [0.27, 70, 75, 8], [0.42, 102, 108, 10], [0.62, 85, 105, 6]],
    lift: [0.06, 0.03], plant: [0.66, 0.72], tuck: [[0, 0.3], [0.08, 1], [0.5, 1], [0.62, 0]]
  })
];

// Rolls ahead. The weapon goes to the chest, the trunk folds down between the arms, it rolls from a shoulder over the back to the other hip and gets up over one foot into the next step
import { hang, limb, mix, soft, track, trunk } from './acrobat.js';

const leg = { hip: 0, knee: 0, out: 0 };
// Tracks of one roll as a kind
function roll({ id, name, odds, fits, time, free, down, hold, go, most, whole, over, middle, reach, pelvis, chest, chin, R, L, lift, plant, tuck }) {
  const w = track(whole), m = track(middle), r = track(reach), pe = track(pelvis), ch = track(chest), ci = track(chin), first = limb(R), second = limb(L), tu = track(tuck), aside = track(over);
  return {
    id, name, odds, fits, of: 'roll', way: 'ahead', time, free, down, hold, go, most,
    whole(s, to) { to.pitch = w(s.t); to.roll = aside(s.t) * s.side; to.yaw = aside(s.t) * -0.8 * s.side; },
    middle: s => m(s.t), reach: s => r(s.t), tuck: s => tu(s.t),
    rest: s => soft((s.t - hold[0] - 0.06) / 0.08) * soft((hold[1] - s.t) / 0.08),
    pose(p, b, s) {
      const { t } = s, k = soft(t / 0.1) * soft((time - t) / 0.14);
      trunk(p, { pelvis: pe(t), chest: ch(t), chin: ci(t), yaw: s.yaw }, k);
      for (const [side, o] of b.sides) {
        const mine = o === s.side, up = lift[mine ? 0 : 1], on = plant[mine ? 0 : 1];
        hang(p, b, side, (mine ? first : second)(t, leg), soft((t - up) / 0.1) * soft((on - t) / 0.1), mix(-0.7, 0.2, soft((t - 0.4) / 0.15)));
      }
    }
  };
}
export const kinds = [
  roll({
    id: 'roll-front', name: 'Roll over the shoulder', time: 0.86, free: 0.66, down: 0.3, hold: [0.1, 0.66], go: 3.6, most: 5.6,
    whole: [[0.04, 0], [0.18, -0.9], [0.3, -2.2], [0.42, -3.7], [0.54, -5.1], [0.68, -6.283]],
    over: [[0.05, 0], [0.24, 0.45], [0.42, 0.3], [0.64, 0]],
    middle: [[0, 1], [0.12, 0.8], [0.24, 0.48], [0.36, 0.3], [0.52, 0.3], [0.64, 0.46], [0.86, 1]], reach: [[0, 0.62], [0.12, 0.58], [0.3, 0.42], [0.54, 0.42], [0.66, 0.52], [0.86, 0.62]],
    pelvis: [[0, 0], [0.14, -0.25], [0.3, 0.35], [0.5, 0.45], [0.66, 0.1], [0.86, 0]], chest: [[0, -0.1], [0.14, -0.7], [0.3, -0.85], [0.52, -0.8], [0.68, -0.6], [0.86, -0.1]], chin: [[0, 0], [0.16, 0.5], [0.3, 0.75], [0.5, 0.6], [0.7, 0]],
    R: [[0.08, -15, 15, 0], [0.2, 20, 60, 4], [0.34, 95, 110, 8], [0.5, 110, 128, 10], [0.66, 100, 110, 6]], L: [[0.08, 5, 20, 0], [0.2, -5, 25, 2], [0.34, 60, 60, 6], [0.5, 100, 105, 10], [0.7, 85, 105, 6]],
    lift: [0.13, 0.08], plant: [0.74, 0.8], tuck: [[0, 0], [0.12, 1], [0.58, 1], [0.7, 0]]
  })
];

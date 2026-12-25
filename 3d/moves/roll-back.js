// Rolls back: down over a hip onto the back, the knees over the head and up on the feet. A first rough one
import { hang, limb, mix, soft, track, trunk } from './acrobat.js';

const TIME = 0.95, leg = { hip: 0, knee: 0, out: 0 };
const turn = track([[0.08, 0], [0.24, 0.7], [0.38, 1.9], [0.52, 3.5], [0.66, 5.1], [0.78, 6.283]]), middle = track([[0, 1], [0.14, 0.75], [0.26, 0.42], [0.4, 0.3], [0.56, 0.34], [0.7, 0.5], [0.95, 1]]), reach = track([[0, 0.62], [0.26, 0.46], [0.6, 0.42], [0.74, 0.52], [0.95, 0.62]]);
const pelvis = track([[0, 0], [0.16, 0.2], [0.34, 0.45], [0.6, 0.4], [0.76, 0], [0.95, 0]]), chest = track([[0, -0.1], [0.16, -0.5], [0.34, -0.8], [0.6, -0.8], [0.78, -0.55], [0.95, -0.1]]), tuck = track([[0, 0], [0.14, 1], [0.68, 1], [0.8, 0]]);
const angles = limb([[0.1, 45, 70, 0], [0.24, 90, 100, 8], [0.4, 118, 110, 10], [0.6, 112, 95, 8], [0.76, 85, 105, 4]]);
export const kinds = [{
  id: 'roll-back', name: 'Roll back', of: 'roll', way: 'back', time: TIME, free: 0.76, down: 0.3, hold: [0.12, 0.76], go: 2.8, most: 4,
  whole(s, to) { to.pitch = turn(s.t); }, middle: s => middle(s.t), reach: s => reach(s.t), tuck: s => tuck(s.t), rest: s => soft((s.t - 0.2) / 0.08) * soft((0.76 - s.t) / 0.08),
  pose(p, b, s) {
    const { t } = s, k = soft(t / 0.1) * soft((TIME - t) / 0.14);
    trunk(p, { pelvis: pelvis(t), chest: chest(t), chin: 0.6 * k, yaw: s.yaw }, k);
    for (const [side, o] of b.sides) hang(p, b, side, angles(t, leg), soft((t - (o === s.side ? 0.1 : 0.14)) / 0.1) * soft(((o === s.side ? 0.82 : 0.88) - t) / 0.1), mix(0.2, -0.6, soft((t - 0.5) / 0.15)));
  }
}];

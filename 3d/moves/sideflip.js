// Flips to a side. A first rough one
import { hang, limb, soft, track, trunk } from './acrobat.js';

const leg = { hip: 0, knee: 0, out: 0 }, OFF = 0.14, ENDS = 0.26;
const round = track([[0, 0], [0.18, 0.08], [0.5, 0.52], [0.82, 0.95], [1, 1]]), curl = track([[0.05, 0], [0.32, 1], [0.66, 1], [0.92, 0]]);   // share of the turn by the share of the flight, how much it is curled up
const angles = limb([[0, 0, 12, 0], [0.32, 105, 115, 6], [0.66, 105, 110, 6], [1, 18, 30, 2]]);
export const kinds = [{
  id: 'flip-side', name: 'Side flip', of: 'flip', way: 'aside', off: OFF, leap: 3.8, ends: ENDS, free: 0.08, go: 2.2, most: 5.6,
  whole(s, to) { to.roll = -2 * Math.PI * round(s.u) * s.side; },
  middle: s => s.landed >= 0 ? 1 - 0.24 * Math.sin(Math.PI * Math.min(1, s.landed / ENDS)) : s.off ? 1 : 1 - 0.22 * Math.sin(Math.PI * Math.min(1, s.t / OFF)), reach: s => 0.62 - 0.17 * curl(s.u), tuck: s => 0.9 * curl(s.u),
  pose(p, b, s) {
    const c = s.off ? curl(s.u) : 0, k = soft(s.t / 0.1) * (s.landed >= 0 ? soft(1 - s.landed / ENDS) : 1);
    trunk(p, { pelvis: 0.3 * c, chest: -0.12 - 0.7 * c, chin: 0.4 * c, yaw: s.yaw }, k);
    for (const [side] of b.sides) hang(p, b, side, angles(s.u, leg), s.off && s.landed < 0 ? soft(s.air / 0.06) * soft(s.left / 0.05) : 0);
  }
}];

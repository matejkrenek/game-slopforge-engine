// A flip that goes wrong and ends flat on the ground: the body opens too soon and comes down on the back, the belly or a side, or it goes around too far, meets the ground with the feet and topples over them.
// The first half of the flight is the one of its kind, then the legs and the trunk let go and end nearly as somebody lies (lie.js goes on from there). How far it turns and when it hits the ground is in 3d/stunts.js
import { D, hang, mix, soft, trunk } from './acrobat.js';
import { copyPose, createPose, mixPose } from './pose.js';

const { sin, PI, min, max } = Math, leg = { hip: 0, knee: 0, out: 0 };
// The trunk against a straight body, rad, how far the arms go up over the head by the time it hits the ground, so that the forearms and not the weapon come down first, or down to the belly, m the weapon is nearer to the chest then, and both legs: hip, knee, out in degrees, in the air and when it hits the ground
const SPRAWL = {
  back: { pelvis: 0.05, chest: -0.3, chin: 0.35, arms: -0.35, near: 0.1, R: [[62, 48, 14], [44, 72, 16]], L: [[34, 30, 12], [36, 58, 14]] },
  belly: { pelvis: -0.02, chest: 0.24, chin: -0.35, arms: 0.7, near: 0, R: [[26, 52, 18], [8, 26, 18]], L: [[-6, 40, 10], [-4, 10, 10]] },
  side: { pelvis: -0.05, chest: -0.12, chin: 0.05, arms: 0, near: 0, R: [[44, 60, 10], [40, 62, 4]], L: [[20, 44, 10], [28, 50, 4]] }
};

export const createCrash = () => {
  const own = createPose(), s = {};
  return function crash(p, b, state) {
    const { u, landed, fails, lands, vary, side, downs } = state, down = landed < 0 ? 0 : min(1, landed / downs), k = soft((u - (fails === 'over' ? 0.66 : 0.5)) / 0.32), to = SPRAWL[lands];
    copyPose(own, p);
    if (k < 1) state.kind.pose(p, b, Object.assign(s, state, { landed: -1, left: max(0.2, state.left), u: min(u, 0.9) }));
    if (k <= 0) { state.middle = s.middle; return; }
    trunk(own, { pelvis: to.pelvis, chest: to.chest + 0.06 * vary[0], chin: to.chin, yaw: state.yaw });
    const flail = sin(PI * down) * 0.14 + 0.07 * sin(u * 16);
    own.hands.y += 0.1 * (1 - down) + flail * 0.4; own.hands.pitch += 0.35 * (1 - down) + to.arms * soft(down * 1.3); own.hands.z += to.near * soft(down);
    for (const [name, o] of b.sides) {
      const [air, ground] = to[(o > 0) === (side > 0) ? 'R' : 'L'], at = i => mix(air[i], ground[i], soft(down)) * D;
      leg.hip = at(0) + o * flail; leg.knee = max(0.05, at(1) - o * flail * 0.6 + 0.12 * vary[1]); leg.out = at(2) + 0.05 * vary[2];
      hang(own, b, name, leg);
    }
    mixPose(p, own, k);
  };
};

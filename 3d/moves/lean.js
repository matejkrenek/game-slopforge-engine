// Leaning out to a side, on top of anything else, as a trained shooter does it: the outside foot steps out, the hips go over it, its knee takes the weight and points where the toes do, the other leg stretches and pushes from the inner edge of its foot.
// The trunk bends in the hips and in the loins, each a little, and stands up straighter, so the hips come down and the head stays nearly upright. The eyes are where the person has them, the body hangs under them
import { spring } from '../spring.js';
import { clamp, mix } from './gait.js';

const { max, abs, exp } = Math, AFTER = 0.6;   // s after a lean while the feet still go back exactly to their places
export const lean = () => {
  let was = null, speed = 0, rest = 0, hold = 0;
  const held = spring(130, 15);   // m the weapon is behind the body
  return {
    weight(b) {
      if (was === null) was = b.lean;
      speed += ((b.lean - was) / b.dt - speed) * (1 - exp(-b.dt * 30)); was = b.lean;
      rest = abs(b.lean) > 0.02 ? AFTER : max(0, rest - b.dt);
      return rest > 0 ? 1 : 0;
    },
    pose(p, b) {
      const up = 1 - b.slide, k = b.lean * up, size = abs(k), still = 1 - b.moving, high = 1 - b.crouch, down = b.kneel * up;
      const lead = clamp(b.lean + speed * 0.05, -1.05, 1.05) * up, goal = clamp(b.lean + speed * 0.12, -1, 1) * up;   // the hips go first and the chest comes after them, the foot knows where he is going
      p.pelvis.roll -= lead * mix(0.1, 0.13, high) * (1 - 0.3 * down); p.pelvis.yaw -= k * 0.1 * still; p.pelvis.pitch += size * 0.08 * high;
      p.chest.roll -= k * mix(mix(0.36, 0.29, high), 0.42, down); p.chest.pitch += size * 0.13 * high;
      p.head.roll -= k * 0.17;
      if (!b.own) {   // seen from the outside the weight sinks into the outside knee, the shoulder over it goes ahead and closes the body behind a corner, the head comes last and the weapon stays a moment behind
        const free = 1 - 0.7 * b.aim, quick = clamp(speed * 0.1, -0.5, 0.5) * up;
        held.v += (quick - hold) * 1.1; hold = quick; held.step(b.dt);
        p.eyes.y -= (size * 0.012 + quick * quick * 0.06) * high; p.chest.yaw += k * 0.09 * free; p.pelvis.yaw += k * 0.05 * free * still;
        p.chest.roll -= quick * 0.06; p.chest.pitch -= quick * quick * 0.16; p.head.roll += quick * 0.12; p.head.yaw += quick * 0.06 * free;
        p.hands.x -= held.x * free; p.hands.roll += held.x * 1.6 * free; p.hands.yaw += held.x * 0.5 * free;
      }
      for (const [side, o] of b.sides) {
        const f = p[side], outer = max(0, k * o), inner = max(0, -k * o), free = o > 0 ? 1 - down : 1;   // the right knee may lie on the ground: it stays there and only the trunk and the left leg lean
        // Standing, the outside foot steps out. Walking, both go under the hips
        f.x += o * max(0, goal * o) * mix(0.08, 0.11, high) * still * free + k * 0.16 * b.moving;
        f.slack = mix(f.slack, speed * o < -0.8 ? 0.3 : 0.045, still);   // the outside foot comes back only at the end, so from side to side the new one goes first
        f.yaw -= outer * o * 0.28 * still * free; f.roll += inner * o * 0.16 * still * free; f.pitch -= inner * mix(0.12, 0.3, high) * still * free;
        f.out += (outer * 0.14 * still - inner * 0.1) * free + (outer * 0.26 + inner * 0.8) * (1 - free); if (b.own) f.kneel = max(f.kneel, size * (1 - free));   // the thigh turns in the hip, so the knee does not slide over the ground
      }
    },
    clear() { was = null; speed = rest = hold = held.x = held.v = 0; }
  };
};

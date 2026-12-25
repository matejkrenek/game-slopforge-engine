// Aiming comes out of the trunk, only on somebody seen from the outside: the back bends after the weapon, up from the hips with the belly ahead and down over it, the chest starts before the arms when the sights come up,
// it stays behind in a quick turn and swings after it, and it takes the kick of a shot. The shoulders go on from there, see 3d/girdle.js. The weapon stays where it points, so shots go as before
import { glide, spring } from '../spring.js';
import { clamp } from './gait.js';

const { max, min } = Math;
const UP = [0.1, 0.2], DOWN = [0.06, 0.14], HIPS = [0.1, 0.12];   // rad for one rad he looks up or down: the chest at the hip and over the sights, on top of what a move does itself, and the pelvis
const TURN = 0.045, MOST = 0.16, ROLL = 0.35;                       // rad the chest stays behind for one rad/s more, at most, how much of it is a tilt
const SHOT = { pitch: 0.9, yaw: 2.2 };                              // rad for one metre a shot pushes the hands: back, and with a stock the right shoulder back
export const aim = () => {
  const on = glide(0.25), bow = spring(120, 14), late = spring(110, 13), push = glide(0.05);
  let spin = 0;
  return {
    weight: b => b.own ? 0 : 1,
    clear() { on.x = push.x = null; spin = bow.x = bow.v = late.x = late.v = 0; },
    pose(p, b) {
      // Whoever rolls, falls, lies, strikes or goes over something needs the trunk for that
      const k = on.step(b.stunt || b.tumble || b.lie || b.vault || b.strike ? 0 : (1 - 0.8 * b.slide) * (1 - 0.5 * b.air) * (1 - 0.6 * b.thrown), b.dt), much = ([a, c]) => a + (c - a) * b.aim, up = max(0, b.pitch), down = min(0, b.pitch), still = 1 - b.moving * b.haste;
      bow.v -= b.raising * b.dt * 2 * (1 - 0.6 * b.moving); bow.step(b.dt);
      late.v = clamp(late.v - (b.spin - spin) * TURN * 11, -4, 4); spin = b.spin; late.step(b.dt);
      const turn = clamp(late.x, -MOST, MOST), jolt = push.step(b.jolt, b.dt), stands = 1 - b.kneel, steps = 1 - 0.7 * b.moving;   // a leg that steps would not reach the ground from hips that are far ahead
      p.chest.pitch += k * (up * much(UP) * (1 - 0.85 * b.kneel) * steps + down * much(DOWN) * stands + bow.x + jolt * SHOT.pitch);
      p.pelvis.pitch += k * (up * HIPS[0] * stands * steps + down * HIPS[1] * stands) * (0.4 + 0.6 * still) + k * bow.x * 0.2;
      p.eyes.y += k * min(0, bow.x) * 0.1;   // the knees give a little with it, so no leg is stretched
      p.chest.yaw += k * (turn - (b.rifle ? jolt * SHOT.yaw : 0)); p.chest.roll += k * turn * ROLL;
      p.pelvis.yaw += k * turn * 0.25 * still * stands;
    }
  };
};

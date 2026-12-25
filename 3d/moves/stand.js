// Standing with a weapon, as a shooter does: feet as wide as the shoulders, the left one in front, the right one behind and turned out, knees soft, the chest over the toes. When the body turns or stops elsewhere, the feet step after it by themselves (body.js).
// The lowest layer: the trunk leans into every start, stop and change of the way here, so walking only adds its steps
import { clamp } from './gait.js';

const { sin, exp } = Math;
export const FEET = 0.075;   // m the middle between the feet is behind the eyes: he leans over them
const CHEEK = 0.23, EYE = 0.034;   // rad and m: over a long weapon the head leans to the stock and the right eye looks, so the stock comes to the shoulder and not into the neck
export const stand = () => {
  let cheek = 0;
  return {
    weight: () => 1,
    clear() { cheek = 0; },
    pose(p, b) {
      const { gust, time, own, spin } = b, still = 1 - b.moving, breath = sin(time * 1.5) * 0.006, weight = (sin(time * 0.43) + 0.6 * sin(time * 0.71 + 1)) * still;   // it goes slowly from one leg to the other
      p.eyes.y = -0.02 * (1 - 0.6 * b.aim);
      p.pelvis.pitch = -0.05 + gust.z * 0.02; p.pelvis.yaw = -0.14; p.pelvis.roll = weight * 0.014 - gust.x * 0.012;
      p.chest.pitch = -0.27 - 0.03 * b.aim + gust.z * 0.045 + breath + b.pitch * 0.3; p.chest.yaw = -0.03; p.chest.roll = weight * 0.004 - gust.x * 0.03;
      if (!own) {
        // In a turn the eyes go first, then the shoulders, then the hips, the feet last. The weight sways over the feet and the breath lifts the shoulders with the arms
        const turn = clamp(spin * 0.045, -0.16, 0.16), free = 1 - 0.8 * b.aim;
        p.chest.yaw -= turn; p.pelvis.yaw -= turn * 1.3; p.chest.roll += turn * 0.25; p.head.roll += turn * 0.3;
        p.eyes.x = -weight * 0.008 * free; p.chest.roll -= weight * 0.012; p.head.roll += weight * 0.01; p.head.pitch -= breath * free;
        p.hands.y = breath * 0.6 * free; p.hands.pitch = breath * 1.2 * free; p.hands.roll = -weight * 0.008 * free;
        cheek += ((b.blade > 0.05 && !b.lie && !b.stunt && !b.tumble ? b.aim : 0) - cheek) * (1 - exp(-b.dt * 12));
        p.head.x = EYE * cheek; p.head.roll -= CHEEK * cheek;
      }
      for (const [side, o] of b.sides) {
        const f = p[side], rear = o > 0;
        f.x = o * 0.155; f.z = (rear ? 0.15 : -0.14) + FEET;
        f.yaw = -o * (rear ? 0.45 : 0.12); f.out = 0.1;
      }
    }
  };
};

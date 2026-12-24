// Standing with a weapon, as a shooter does: feet as wide as the shoulders, the left one in front, the right one behind and turned out, knees soft, the chest over the toes. When the body turns or stops elsewhere, the feet step after it by themselves (body.js).
// The lowest layer: the trunk leans into every start, stop and change of the way here, so walking only adds its steps
const { sin } = Math;
export const FEET = 0.075;   // m the middle between the feet is behind the eyes: he leans over them
export const stand = () => ({
  weight: () => 1,
  pose(p, b) {
    const { gust, time } = b, still = 1 - b.moving, breath = sin(time * 1.5) * 0.006, weight = (sin(time * 0.43) + 0.6 * sin(time * 0.71 + 1)) * still;   // it goes slowly from one leg to the other
    p.eyes.y = -0.02 * (1 - 0.6 * b.aim);
    p.pelvis.pitch = -0.05 + gust.z * 0.02; p.pelvis.yaw = -0.14; p.pelvis.roll = weight * 0.014 - gust.x * 0.012;
    p.chest.pitch = -0.27 - 0.03 * b.aim + gust.z * 0.045 + breath + b.pitch * 0.3; p.chest.yaw = -0.03; p.chest.roll = weight * 0.004 - gust.x * 0.03;
    for (const [side, o] of b.sides) {
      const f = p[side], rear = o > 0;
      f.x = o * 0.155; f.z = (rear ? 0.15 : -0.14) + FEET;
      f.yaw = -o * (rear ? 0.45 : 0.12); f.out = 0.1;
    }
  }
});

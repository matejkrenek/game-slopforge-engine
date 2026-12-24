// Standing with a weapon: the left foot in front, the right one behind and turned out. When the body turns or stops elsewhere, the feet step after it by themselves (body.js)
export const stand = () => ({
  weight: () => 1,
  pose(p, b) {
    p.pelvis.pitch = -0.04;
    p.chest.pitch = -0.14 + b.pitch * 0.3;
    for (const [side, o] of b.sides) {
      const f = p[side], rear = o > 0;
      f.x = o * 0.13; f.z = (rear ? 0.13 : -0.12) + 0.1;
      f.yaw = -o * (rear ? 0.32 : 0.12); f.out = 0.16;
    }
  }
});

// A slide on the knees out of a run
export const slide = () => ({
  weight: b => b.slide,
  pose(p, b) {
    p.pelvis.pitch = 0.5; p.pelvis.yaw = p.pelvis.roll = 0;
    p.chest.pitch = 0.66; p.chest.yaw = 0;
    for (const [side, o] of b.sides) {   // on the knees, the feet behind
      const f = p[side];
      f.x = o * 0.13; f.y = b.size.ankle + 0.02; f.z = b.hips.z + (o > 0 ? 0.09 : 0.05);
      f.pitch = -1.35; f.yaw = f.roll = f.down = f.pivot = 0; f.out = 0.16;
    }
  }
});

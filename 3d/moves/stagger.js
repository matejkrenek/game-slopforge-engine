// Thrown back by a kick or a push: the hips go first, the trunk folds over the blow, the arms fly up a little and the steps try to catch it. Steps themselves are those of walking and running backwards
export const stagger = () => ({
  weight: b => b.thrown > 0.01 ? 1 : 0,
  pose(p, b) {
    const k = b.thrown, back = Math.max(-1, Math.min(1, b.vz / 2.5)), side = Math.max(-1, Math.min(1, b.vx / 2.5)), wild = Math.sin(b.time * 19) * k;
    p.pelvis.pitch += 0.12 * back * k; p.chest.pitch -= (0.4 * Math.max(0, back) - 0.25 * Math.max(0, -back)) * k; p.chest.roll += (0.22 * side + 0.04 * wild) * 1 * k;
    p.eyes.y -= 0.07 * k; p.eyes.z -= 0.07 * back * k; p.head.pitch += 0.12 * back * k;
    p.hands.pitch += 0.3 * back * k; p.hands.roll += 0.22 * side * k + 0.07 * wild; p.hands.y += 0.03 * k; p.hands.z -= 0.03 * k;
    for (const [side, o] of b.sides) { p[side].x += o * 0.05 * k; p[side].out += 0.1 * k; }
  }
});

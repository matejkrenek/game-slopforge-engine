// Crouching, standing or walking in it
export const crouch = () => ({
  weight: b => b.crouch,
  pose(p, b) {
    const still = 1 - b.moving;
    p.pelvis.pitch -= 0.12; p.chest.pitch -= 0.46;
    for (const [side, o] of b.sides) {
      const f = p[side], rear = o > 0;
      f.x += o * 0.05; f.z += 0.1 + (rear ? 0.12 : -0.11) * still; f.out += 0.16;
      if (rear) f.pitch -= 0.65 * still;   // up on the toes
    }
  }
});

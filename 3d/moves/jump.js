// Off the ground: a jump, a fall and the landing
export const jump = () => ({
  weight: b => b.air,
  pose(p, b) {
    for (const [side, o] of b.sides) { const f = p[side]; f.y += o > 0 ? 0.2 : 0.1; f.pitch -= 0.5; f.down = 0; }
  }
});

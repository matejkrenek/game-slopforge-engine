// Leaning to a side, on top of anything else. The eyes are where the person has them, the body hangs under them
export const lean = () => ({
  weight: b => b.lean ? 1 : 0,
  pose(p, b) {
    p.pelvis.roll -= b.lean * 0.1; p.chest.roll -= b.lean * 0.4; p.head.roll -= b.lean * 0.22;
  }
});

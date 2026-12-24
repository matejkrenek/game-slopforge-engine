// Leaning out to a side (Q and E) as a trained shooter does it: the outside foot steps out, the hips go over it, the outside knee takes the weight and points where the toes do, the other leg stretches and pushes from the inner edge of its foot.
// The trunk bends in the hips, the loins and the chest, each a little, and the head stays nearly upright. It lies on top of any other move: standing, walking, crouching. It knows nothing about pictures, see puppet.js. Runs in Node
//   const lean = createLean();  lean.update(dt, { lean, crouch, moving, slide });  lean.pelvis.roll ... lean.feet.R.x ...; lean.clear()
// Metres of a figure of the size 1 and radians, x and roll to the right are positive. Where the hips are follows from the turns of the trunk, because the eyes stay where the player looks from
const { min, max, abs, sin, exp, sign, PI } = Math, clamp = (x, a, b) => max(a, min(b, x)), mix = (a, b, k) => a + (b - a) * k, soft = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const STEP = 0.24, LIFT = 0.045, NEAR = 0.035;   // s a foot takes to its new place, m it goes up, m it may be wrong before it steps

export function createLean() {
  const foot = () => ({ x: 0, aside: 0, up: 0, roll: 0, heel: 0, turn: 0, knee: 0, from: 0, to: 0, t: 1 });
  let was = 0, speed = 0;
  const it = {
    amount: 0,                                        // how far he leans, -1 to 1
    pelvis: { roll: 0, turn: 0, pitch: 0 }, chest: { roll: 0, turn: 0, pitch: 0 }, head: { roll: 0 },
    // For each foot: x = how far aside it steps when he stands, aside = when he walks, up = above the ground, heel = how far the heel is lifted, roll = onto which edge, turn = where the toes point, knee = how far the knee goes aside
    feet: { R: foot(), L: foot() },
    update(dt, { lean = 0, crouch = 0, moving = 0, slide = 0 }) {
      speed += ((dt > 0 ? (lean - was) / dt : 0) - speed) * (1 - exp(-dt * 30)); was = lean;
      const up = 1 - slide, k = lean * up, size = abs(k), still = 1 - moving, side = sign(k), high = 1 - crouch;
      const lead = clamp(k + speed * 0.05, -1.05, 1.05) * up;   // the hips go first, the chest comes after them
      it.amount = k;
      it.pelvis.roll = lead * mix(0.13, 0.1, crouch); it.pelvis.turn = -k * 0.1 * still; it.pelvis.pitch = size * 0.08 * high;
      it.chest.roll = k * mix(0.29, 0.36, crouch) - it.pelvis.roll; it.chest.turn = k * 0.1 * still; it.chest.pitch = size * 0.05 * high;
      it.head.roll = -k * 0.12;                            // against the chest
      for (const o of [1, -1]) {
        const f = it.feet[o > 0 ? 'R' : 'L'], outer = max(0, k * o), inner = max(0, -k * o), goal = clamp(k + speed * 0.12, -1, 1) * o;
        // Standing, the outside foot steps out and stays there. Walking, both feet go under the hips
        const want = o * (goal > 0.25 ? 0.11 : 0) * mix(1, 0.7, crouch) * up;
        if (f.t >= 1 && it.feet[o > 0 ? 'L' : 'R'].t > 0.6 && abs(want - f.to) > NEAR) { f.from = f.x; f.to = want; f.t = 0; }
        if (f.t < 1) f.t = min(1, f.t + dt / STEP);
        f.x = mix(f.from, f.to, soft(f.t));
        f.up = f.t < 1 ? sin(PI * f.t) * LIFT * still : 0;
        f.aside = k * 0.16;
        f.heel = inner * mix(0.3, 0.12, crouch) * still;   // radians
        f.roll = inner * o * -0.16 * still;
        f.turn = outer * o * 0.28 * still;
        f.knee = outer * 0.3 * still - inner * 0.1;
      }
    },
    clear() { was = speed = 0; for (const s of ['R', 'L']) Object.assign(it.feet[s], foot()); it.update(0, {}); }
  };
  it.clear();
  return it;
}

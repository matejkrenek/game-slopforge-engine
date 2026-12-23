// What a loud and heavy moment does to the eyes and ears of the player: the whole picture shakes and jumps closer, its edges blur and darken, ears ring.
// It happens to the finished picture, never to the camera, so a shake does not spoil the aim: sights and the target move together.
//   stage.senses.feel(spec, force, late)      a stage has its own, a weapon feeds it from `shooting.felt`, see firearm.js. An explosion or a hit can call it as well
//   sfx.ears(stage.senses.ears, stage.senses.ringing)   every frame, rings and dulls the sounds, see sampler.js
// spec, everything is optional: {
//   shake: [right, up, roll]   speeds given to the springs, shares of the picture's height per s and radians per s. `right` and `roll` go to either side by chance
//   punch: speed by which the picture jumps closer, 1 = by about 1.5 %
//   daze: blur and coloured fringes of the edges, 0 to 1, gone in a quarter of a second
//   strain: 0 to 1, stays for seconds and adds up shot after shot: darker edges, ringing and dull hearing
//   ring: how much of the strain rings, 1 by default. 0 = a low heavy blast, it only dulls the hearing
// }
import { spring } from './spring.js';

const { abs, max, min, exp } = Math, KEY = 'senses3d';
export const SENSES = { off: 0, mild: 0.5, full: 1 };

export function createSenses({ random = Math.random } = {}) {
  // It swings about 10 times per second and is quiet after a sixth of a second
  const make = () => [spring(4200, 30), spring(3600, 28), spring(3000, 26), spring(620, 42)];
  const springs = make();
  let daze = 0, strain = 0, ringing = 0, cover = 0, level = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'mild' : 'full';
  try { const kept = localStorage.getItem(KEY); if (kept in SENSES) level = kept; } catch {}
  const senses = {
    get level() { return level; },
    // 'off', 'mild' or 'full', remembered in this browser
    setLevel(id) { if (!(id in SENSES)) return; level = id; if (id === 'off') senses.reset(); try { localStorage.setItem(KEY, id); } catch {} },
    // late = how long ago it happened, s
    feel(spec, force = 1, late = 0) {
      const power = force * SENSES[level];
      if (!spec || !power) return;
      const either = () => (random() < 0.5 ? -1 : 1) * (0.6 + 0.4 * random()), [x = 0, y = 0, roll = 0] = spec.shake ?? [];
      const own = make();   // springs add up, so what this one did since then is computed alone
      [x * either(), y * (0.85 + 0.3 * random()), roll * either(), (spec.punch ?? 0) * 1].forEach((v, i) => { const s = own[i]; s.v = v * power; s.step(late); springs[i].x += s.x; springs[i].v += s.v; });
      daze = min(1, daze + (spec.daze ?? 0) * power);
      strain += (1 - strain) * min(1, (spec.strain ?? 0) * power);
      ringing += (1 - ringing) * min(1, (spec.strain ?? 0) * (spec.ring ?? 1) * power);
    },
    update(dt) {
      for (const s of springs) s.step(dt);
      daze *= exp(-dt * 9);
      strain *= exp(-dt * 0.75);
      ringing *= exp(-dt * 0.75);
      if (daze < 0.002) daze = 0;
      if (strain < 0.004) strain = 0;
      if (ringing < 0.004) ringing = 0;
      const [x, y, roll] = springs.map(s => s.x), need = 2 * max(abs(x), abs(y)) + 2 * abs(roll);
      cover = need > cover ? need : max(need, cover * exp(-dt * 7));
      if (cover < 1e-5) cover = 0;
    },
    // For picture.shock. zoom also hides what would be seen behind the edges of a moved picture
    get shock() { const [x, y, roll, punch] = springs.map(s => s.x); return { x, y, roll, zoom: 1 + cover + max(0, punch), daze, dark: min(1, strain * 0.55 + daze * 0.3) }; },
    // How much the ears suffer, 0 to 1
    get ears() { return strain; },
    // How much of it is heard as a ringing, never more than that
    get ringing() { return ringing; },
    reset() { for (const s of springs) s.x = s.v = 0; daze = strain = ringing = cover = 0; }
  };
  return senses;
}

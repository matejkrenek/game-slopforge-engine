// What a shot does to the shooter: springs of the wrist, the arms and the head, kicked by events of the weapon and never twice the same.
//   const recoil = createRecoil(spec); person.kick = recoil;   recoil.kick('fire'); recoil.update(dt); person.place();
// spec: {
//   wrist: { hard, damp }   turns the weapon around the wrist, radians [up, left, roll]
//   arms:  { hard, damp }   moves it, metres [right, up, back]
//   head:  { hard, damp }   turns the eyes, radians [up, left, roll]
//   A joint with damp above 2 * sqrt(hard) goes out quickly and comes back slowly without swinging, as a wrist does
//   kicks: { event: { wrist, arms, head: speeds given to the springs, loose: { wrist, arms, head } how much is added by chance to either side } }
//   vary: 0.15              share by which a kick is stronger or weaker
// }
// Hands made later follow the weapon, their arms can read `turn` and `push`
import { spring } from './spring.js';

const JOINTS = ['wrist', 'arms', 'head'];
export function createRecoil(spec, { random = Math.random } = {}) {
  const { kicks = {} } = spec, made = {}, joints = {};
  // `spec` may change while it is used, such as by tuning: springs made for other numbers are replaced
  const fit = () => { for (const j of JOINTS) { const { hard, damp } = spec[j]; if (made[j]?.[0] === hard && made[j][1] === damp) continue; made[j] = [hard, damp]; joints[j] = [0, 1, 2].map(i => Object.assign(spring(hard, damp), joints[j] && { x: joints[j][i].x, v: joints[j][i].v })); } };
  fit();
  const read = j => joints[j].map(s => s.x), chance = () => random() * 2 - 1;
  return {
    kicks,
    pace: 1,   // how fast the springs go: less = something heavy that rises as high but slowly, and comes back slowly
    get turn() { return read('wrist'); }, get push() { return read('arms'); }, get head() { return read('head'); },
    // late = how long ago it happened, s
    // less = { rise, side, shove } shares of the kick that are left for turning the weapon up, aside (as rise when it is not said) and for moving it and the head, see muzzle-device.js and helpOf() in afterkick.js
    kick(name, force = 1, late = 0, less = null) {
      const k = kicks[name], { vary = 0.15 } = spec;
      if (!k) return;
      fit();
      const power = force * (1 + vary * chance());
      for (const j of JOINTS) joints[j].forEach((s, i) => {
        const v = ((k[j]?.[i] ?? 0) * power + (k.loose?.[j]?.[i] ?? 0) * force * chance()) * (less ? j === 'wrist' ? i ? less.side ?? less.rise : less.rise : less.shove : 1);
        const own = spring(spec[j].hard, spec[j].damp);   // springs add up, so what this kick did since then is computed alone
        own.v = v; own.step(late * this.pace);
        s.x += own.x; s.v += own.v;
      });
    },
    update(dt) { for (const j of JOINTS) for (const s of joints[j]) s.step(dt * this.pace); },
    get still() { return JOINTS.every(j => joints[j].every(s => Math.abs(s.x) < 1e-4 && Math.abs(s.v) < 1e-3)); },
    reset() { for (const j of JOINTS) for (const s of joints[j]) s.x = s.v = 0; }
  };
}

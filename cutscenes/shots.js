// Ready-made camera shots around an actor. p = where they stand, h = eye height, m = middle of the body
import { placeOf } from './timing.js';

const at = (p, angle, dist, y) => [p.x + Math.sin(p.yaw + angle) * dist, y, p.z + Math.cos(p.yaw + angle) * dist];
const see = (p, y) => [p.x, y, p.z];
export const SHOTS = {
  fullShot: { name: 'Full shot', make: (p, h, m) => ({ a: { cam: at(p, 0.45, 7.5 , h + 0.9), target: see(p, m), fov: 42 } }) },
  mediumShot: { name: 'Medium shot', make: (p, h, m) => ({ a: { cam: at(p, 0.4, 4.3, h + 0.2), target: see(p, m + 0.2), fov: 40 } }) },
  detail: { name: 'Face close-up', make: (p, h) => ({ a: { cam: at(p, 0.3, 2.9, h + 0.1), target: see(p, h), fov: 34 } }) },
  dollyIn: { name: 'Dolly in', make: (p, h, m) => ({ a: { cam: at(p, 0.4, 7, h + 0.5), target: see(p, m), fov: 42 }, b: { cam: at(p, 0.25, 2.9, h + 0.1), target: see(p, h), fov: 36 } }) },
  dollyOut: { name: 'Dolly out', make: (p, h, m) => ({ a: { cam: at(p, 0.25, 2.9, h + 0.1), target: see(p, h), fov: 36 }, b: { cam: at(p, 0.4, 8, h + 1.4), target: see(p, m), fov: 42 } }) },
  orbit: { name: 'Orbit', make: (p, h, m) => ({ a: { cam: at(p, -1.2, 5, h + 0.4), target: see(p, m), fov: 42 }, b: { cam: at(p, 1.3, 4.6, h + 0.2), target: see(p, m), fov: 40 } }) },
  fromBelow: { name: 'From below', make: (p, h) => ({ a: { cam: at(p, 0.35, 3.4, 0.35), target: see(p, h), fov: 46 }, b: { cam: at(p, 0.3, 2.9, 0.35), target: see(p, h), fov: 42 } }) },
  fromAbove: { name: 'From above', make: (p, h, m) => ({ a: { cam: at(p, 0.4, 4.5, 8), target: see(p, 0.4), fov: 42 } }) },
  overShoulder: { name: 'Over the shoulder', free: true, make: (p, h) => ({ a: { cam: at(p, Math.PI - 0.42, 2.9, h + 0.75), target: at(p, 0, 4, h * 0.7), fov: 46 } }) },
  ride: { name: 'Riding with the actor', ride: true, make: (p, h, m) => ({ a: { cam: at(p, 1.1, 5, h), target: see(p, m), fov: 42 } }) }
};
export function makeShot(id, actor, model, t) {
  const s = SHOTS[id], p = placeOf(actor, t), k = actor.scale ?? 1, h = (model.closeup?.target[1] ?? model.view.target[1] * 1.25) * k, { a, b } = s.make(p, h, model.view.target[1] * 0.85 * k);
  for (const v of b ? [a, b] : [a]) { v.cam[1] += p.y; if (s.free) v.target[1] += p.y; }   // the target height of a followed actor is measured from the ground
  return { a, b: structuredClone(b ?? a), look: s.free ? '' : actor.id, ride: !!s.ride };
}

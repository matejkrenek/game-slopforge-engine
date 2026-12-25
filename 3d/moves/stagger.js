// Thrown back by a kick or a push: the hips go first, the trunk folds over the blow, the arms fly up and the steps try to catch it. Steps themselves are those of walking and running backwards.
// The head is late: the chin falls on the chest when the body goes from under it, then it comes up over the balance. The weight stays low and behind the feet until the steps have it again, and then the trunk bows after it.
// Arms that are in the way of who strikes are swept aside before the blow gets to the chest: b.brushed = { yaw, pitch } in radians, only while somebody does it, see `brushed` in puppet.js
import { spring } from '../spring.js';
import { clamp, soft } from './gait.js';

const { max, min, sin, exp } = Math;
export const stagger = () => {
  const yaw = spring(190, 24), pitch = spring(190, 24), whip = spring(150, 13), sink = spring(120, 19);
  let on = false, t = 9, count = 0, dir = 1, swept = 0, ago = 9, bx = 0, bz = 0;   // t = s since it was thrown, dir = the side the weapon goes to, that where it was swept (`ago` s before) or another one every time, bx, bz = where it was thrown, 1 = back
  const go = (s, to, dt) => { s.x -= to; s.step(dt); s.x += to; };
  return {
    weight(b) {
      const thrown = b.thrown > 0.01;
      if (b.brushed) { swept = Math.sign(b.brushed.yaw); ago = 0; } else ago += b.dt;
      if (b.own) return thrown ? 1 : 0;
      const rises = b.thrown > 0.15 && !on;
      if (rises) { on = true; t = 0; dir = ago < 0.2 && swept ? swept : ++count % 2 ? 1 : -1; }
      if (on && b.thrown < 0.1) on = false;
      t += b.dt;
      const ease = 1 - exp(-b.dt * 14), k = b.thrown;
      bx += (clamp(b.vx / 2.5, -1, 1) - bx) * ease; bz += (clamp(b.vz / 2.5, -1, 1) - bz) * ease;
      const flung = thrown ? k * (1 - 0.65 * soft((t - 0.12) / 0.4)) : 0;
      go(yaw, (b.brushed?.yaw ?? 0) + dir * 0.32 * flung, b.dt); go(pitch, (b.brushed?.pitch ?? 0) + 0.42 * flung * max(0.3, bz), b.dt);
      go(whip, thrown ? t < 0.13 ? -0.34 * bz : 0.16 * bz * k : 0, b.dt); go(sink, k, b.dt);
      return thrown || b.brushed || Math.abs(yaw.x) + Math.abs(pitch.x) + Math.abs(whip.x) + Math.abs(sink.x) > 4e-3 ? 1 : 0;
    },
    clear() { on = false; t = 9; bx = bz = 0; for (const s of [yaw, pitch, whip, sink]) s.x = s.v = 0; },
    pose(p, b) {
      const k = b.thrown;
      if (b.own) { under(p, b, k); return; }
      const side = bx, back = max(0, bz), low = sink.x * (1 - 0.6 * b.crouch), folds = 1 - soft((t - 0.1) / 0.25), wild = sin(b.time * 17) * k * 0.6, twist = dir * (0.22 * folds + 0.08) * k;
      p.pelvis.pitch += (0.16 * bz + 0.06 * back) * k; p.pelvis.roll += 0.09 * side * k; p.pelvis.yaw += twist * 0.7;
      p.chest.pitch -= (0.2 + 0.26 * folds) * back * k - 0.25 * max(0, -bz) * k; p.chest.roll += (0.22 * side + 0.05 * wild) * k; p.chest.yaw += twist;
      p.eyes.y -= 0.095 * low; p.eyes.z -= 0.07 * bz * k; p.eyes.x -= 0.04 * side * k;
      p.head.pitch += whip.x; p.head.roll += 0.12 * side * k + wild * 0.05; p.head.yaw += twist * 0.35;
      p.hands.yaw += yaw.x; p.hands.pitch += pitch.x; p.hands.roll += 0.22 * side * k + yaw.x * 0.35 + 0.08 * wild; p.hands.y += pitch.x * 0.05; p.hands.z -= 0.03 * k;
      for (const [s, o] of b.sides) { p[s].x += o * 0.06 * k; p[s].out += 0.14 * k; }
    }
  };
  // The body of the player, seen only by looking down
  function under(p, b, k) {
    const back = max(-1, min(1, b.vz / 2.5)), side = max(-1, min(1, b.vx / 2.5)), wild = sin(b.time * 19) * k;
    p.pelvis.pitch += 0.12 * back * k; p.chest.pitch -= (0.4 * max(0, back) - 0.25 * max(0, -back)) * k; p.chest.roll += (0.22 * side + 0.04 * wild) * k;
    p.head.pitch += 0.12 * back * k;
    for (const [s, o] of b.sides) { p[s].x += o * 0.05 * k; p[s].out += 0.1 * k; }
  }
};

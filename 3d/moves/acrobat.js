// What rolls and flips have in common for whoever writes one: curves and legs that hang on a body which goes around. See 3d/stunts.js
import { clamp, mix, soft, track } from './gait.js';

export { clamp, mix, soft, track };
const { sin, cos } = Math;
export const D = Math.PI / 180;

// Tracks of a leg: [[s, hip, knee, out], ...] in degrees. hip = the thigh from the line of the trunk forwards, 0 stands, 120 = at the chest, below 0 behind, knee 0 straight, 140 folded, out = to its side
export const limb = list => { const at = [1, 2, 3].map(i => track(list.map(k => [k[0], (k[i] ?? 0) * D]))); return (t, to) => { to.hip = at[0](t); to.knee = at[1](t); to.out = at[2](t); return to; }; };

// Puts one leg to such angles. p = the pose, side 'R' or 'L', lift = 0 the foot does what the moves under this one do (it stands, it steps), 1 the leg only hangs on the pelvis, toes = up, rad.
// To be called after the pelvis is set. The pose is always written for a body that stands upright, `whole` turns it around
export function hang(p, b, side, { hip, knee, out }, lift = 1, toes = -0.5) {
  if (lift <= 0) return;
  const { upper, lower, ankle, thigh, drop } = b.size, o = side === 'R' ? 1 : -1, f = p[side], { yaw, pitch, roll } = p.pelvis, c = cos(yaw), s = sin(yaw), a = hip + pitch, e = a - knee;
  const lx = o * thigh + o * sin(out) * (upper + lower * cos(knee)), ly = drop - (upper * cos(a) + lower * cos(e)) * cos(out) + lx * sin(roll), lz = -(upper * sin(a) + lower * sin(e)) * cos(out);
  const chord = Math.atan2(upper * sin(a) + lower * sin(e), upper * cos(a) + lower * cos(e)), k = clamp(lift, 0, 1);
  f.x = mix(f.x, b.hips.x + lx * c + lz * s, k); f.z = mix(f.z, b.hips.z + lz * c - lx * s, k); f.y = mix(f.y, b.hips.y + ly - ankle, k);
  f.yaw = mix(f.yaw, yaw - o * out, k); f.pitch *= 1 - k; f.roll *= 1 - k; f.pivot = mix(f.pivot, 0, k); f.limb = mix(f.limb, 1, k); f.flex = mix(f.flex, toes, k);
  f.up = mix(f.up, 3 * sin(chord), k); f.out = mix(f.out, out, k); f.kneel *= 1 - k; f.turns = 0;
  if (lift > 0.05) f.down = 0;
}
// The trunk: pelvis and chest pitch in space of the upright body (minus = bowed), the chin to the chest by `chin`, and both hands with the weapon go with the chest by `hold`
export function trunk(p, { pelvis, chest, chin = 0, yaw = 0 }, k = 1, hold = 1) {
  p.pelvis.pitch = mix(p.pelvis.pitch, pelvis, k); p.chest.pitch = mix(p.chest.pitch, chest, k); p.head.pitch = mix(p.head.pitch, chest - chin, k);
  p.pelvis.yaw = mix(p.pelvis.yaw, yaw, k); p.chest.yaw = mix(p.chest.yaw, yaw, k); p.pelvis.roll *= 1 - k; p.chest.roll *= 1 - k;
  p.hands.pitch = mix(p.hands.pitch, chest * 0.8, k * hold); p.hands.yaw = mix(p.hands.yaw, yaw * 0.8, k * hold);
}

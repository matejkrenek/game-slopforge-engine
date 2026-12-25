// The legs of the player's own body while they lie, as they look good from its own eyes. Everybody who is seen from the outside has those of lie.js, which look at the ground, at walls and at each other
import * as THREE from 'three';
import { clamp, mix, soft } from './gait.js';

const { sin, cos, abs, max, min, sign, round, PI } = Math, wrap = a => a - round(a / (2 * PI)) * 2 * PI, LOW = 0.075, v = new THREE.Vector3();   // m an ankle is over the ground at least
export const HIPS = [0.115, 0.17, 0.125];   // m the middle of the pelvis is over the ground on the belly, on a side and on the back

// Where an ankle is from its hip and where its knee looks, see lie.js. off = 1 it is already on its way to a side: a long leg has its knee on the ground on the belly and to its own side then
const spot = () => ({ down: 0, wide: 0, front: 0, high: 0, kd: 0, kw: 0, kf: 0, ku: 0, flat: 0 });
const at = (to, down, wide, front, high, kd, kw, kf, ku, flat) => Object.assign(to, { down, wide, front, high, kd, kw, kf, ku, flat });
const A = spot(), B = spot(), blend = (a, b, k) => { for (const n in a) a[n] += (b[n] - a[n]) * k; return a; };
const POSES = {
  belly: (to, right, drawn, much, off) => { const d = mix(right ? 0.12 : 0, soft((drawn - 0.35) / 0.65), much); return at(to, mix(0.99, 0.7, d), mix(0.1, 0.17, d), 0, 0.085, -0.25 * d, d + 0.35 * off, 0, mix(0.12 * d - 0.25 * (1 - d), 0.12, off), 0); },
  lower: (to, right, drawn, much) => { const d = mix(0.5, 0.35 + 0.3 * drawn, much); return at(to, mix(0.92, 0.5, d), 0, mix(0.1, 0.16, d), 0.08, -0.1, 0, 1, 0.02, 0); },
  upper: (to, right, drawn, much) => { const d = mix(0.5, drawn, much); return at(to, mix(0.74, 0.3, d), 0, mix(0.2, 0.34, d), 0.085, -0.2, 0, 0.75, 0.8, 1); },
  back: (to, right, drawn, much) => { const d = mix(right ? 0.62 : 0.5, drawn, much); return at(to, mix(0.84, 0.5, d), 0.25, 0, 0.085, 0, 0.45, 0, 1, 1); }
};

// pelvis = its turn, under = rad the legs are rolled over the axis, al = where they point, around = the roll of the pelvis in quarters, long = m of a leg
export function legs(p, b, pelvis, under, al, around, long) {
  const { lie: s, size } = b, { ankle } = size, k = s.k;
  const r = wrap(under), much = abs(r) / (PI / 2), side = sign(r) || 1, fx = sin(al), fz = cos(al), rx = cos(al), rz = -sin(al), fold = mix(0.42, 1, clamp((s.room - 0.55) / 0.75, 0, 1)), lean = soft(much < 1 ? much : much - 1);
  for (const [n, o] of b.sides) {
    const f = p[n], first = o > 0, t = soft((k - (first ? 0.02 : 0.1)) / (first ? 0.55 : 0.64)), u = (((s.phase / (2 * PI) + (first ? 0 : 0.5)) * s.way) % 1 + 1) % 1, drawn = u < 0.4 ? soft(u / 0.4) : 1 - soft((u - 0.4) / 0.6);
    if (t <= 0) continue;
    const aside = POSES[o === side ? 'lower' : 'upper'];
    if (much < 1) blend(POSES.belly(A, first, drawn, s.pace, soft(lean * 4)), aside(B, first, drawn, s.pace), lean); else blend(aside(A, first, drawn, s.pace), POSES.back(B, first, drawn, s.pace), lean);
    // Its own side is right of the axis on the belly and left of it on the back. In the air of a roll the legs are straight and together
    const spun = min(1, abs(s.spin) / 0.8, max(0, (2 * PI - abs(s.spin)) / 0.8)) * +!!s.spin, own = o * cos(r) * (1 - 0.7 * spun), front = -sin(r);
    const down = mix(A.down, 0.93, spun) * long * fold, x = (A.wide * own + A.front * (1 - spun) * front) * long;
    v.copy(size.at['thigh_' + n]).applyQuaternion(pelvis);
    const hx = b.hips.x + v.x, hz = b.hips.z + v.z, hy = b.hips.y + v.y, y = mix(max(LOW, A.high), clamp(hy, LOW, 0.4), spun), arc = sin(PI * t) * 0.07;
    f.x = mix(f.x, hx + fx * down + rx * x, t); f.z = mix(f.z, hz + fz * down + rz * x, t); f.y = mix(f.y, y - ankle, t) + arc;
    // A leg thrown back from standing has its knee down to the ground, only then it falls out
    const falls = much < 1 ? soft((k - 0.62) / 0.33) : 1, kx = A.kw * own * falls + A.kf * front, ku = (A.ku + (1 - fold) * 0.8) * falls - (1 - falls) * 0.5, kd = A.kd * falls - (1 - falls) * 0.9;
    f.bent = t; f.bx = fx * kd + rx * kx; f.by = ku; f.bz = fz * kd + rz * kx;
    const stands = A.flat * (1 - spun);
    f.pivot = 1 - min(1, t * 3); f.limb = t * (1 - stands); f.flex = -1.15; f.yaw = mix(f.yaw, f.yaw + wrap(al + (around > 1 ? PI : PI / 2 * -side * lean) - o * 0.15 - f.yaw), t * stands); f.pitch *= 1 - t; f.roll *= 1 - t;
    f.kneel *= 1 - t; f.up = 0; f.turns = 0; if (t > 0.03) f.down = 0;
  }
}

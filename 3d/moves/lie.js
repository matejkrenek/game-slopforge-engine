// Lying on the belly, a side or the back, rolling from one to another and crawling, see 3d/lie.js.
// The long axis of the trunk lies on the ground and the body goes around it: the chest first, after the eyes and the weapon, the hips after it and the legs last. The chest is only as high as the eyes need it.
// Belly: both legs long behind the body, a little apart, insteps down. Only in a crawl they push in turns: one knee is drawn to the side while the other leg is long, both at once would look like a frog. Side: the lower leg bent on the ground, the foot of the upper one stands in front of it and pushes. Back: the soles on the ground, knees up and apart, so that the weapon shoots between them.
// Down: from a crouch the weight goes over the hands and the feet are thrown back one after the other, up the same way
import * as THREE from 'three';
import { glide } from '../spring.js';
import { clamp, mix, soft } from './gait.js';

const { sin, cos, abs, max, min, asin, sign, round, PI } = Math, wrap = a => a - round(a / (2 * PI)) * 2 * PI;
const HIPS = [0.115, 0.17, 0.125], NECK = 1.2, LOW = 0.075;   // m the middle of the pelvis is over the ground on the belly, on a side and on the back, rad the head turns from the chest at most, m an ankle is over the ground at least
const Q = () => new THREE.Quaternion(), pelvis = Q(), chest = Q(), head = Q(), q = Q(), was = Q(), v = new THREE.Vector3(), w = new THREE.Vector3(), e = new THREE.Euler();
const three = (a, x) => a < 1 ? mix(x[0], x[1], a) : mix(x[1], x[2], a - 1);
// A body whose head points to `a`, its upper end `lift` rad off the ground, rolled over its long axis
const laid = (to, a, lift, roll) => to.setFromEuler(e.set(-PI / 2 + lift, a, 0, 'YXZ')).multiply(q.setFromEuler(e.set(0, roll, 0, 'YXZ')));
const put = (part, turn, k) => { was.setFromEuler(e.set(part.pitch, part.yaw, part.roll, 'YXZ')).slerp(turn, k); e.setFromQuaternion(was, 'YXZ'); part.pitch = e.x; part.yaw = e.y; part.roll = e.z; };

// Where an ankle is from its hip in lengths of a leg: down = towards the feet, wide = to its own side, front = to where the chest looks, high = m over the ground, knee = [towards the feet, own side, front, up], flat = 1 the sole stands on the ground
// t = 0 to 1 of the push of this leg, 0 = the knee is drawn up, much = how much it crawls, off = 1 it is already on its way to a side: a long leg has its knee on the ground on the belly and to its own side then
const spot = () => ({ down: 0, wide: 0, front: 0, high: 0, kd: 0, kw: 0, kf: 0, ku: 0, flat: 0 });
const at = (to, down, wide, front, high, kd, kw, kf, ku, flat) => Object.assign(to, { down, wide, front, high, kd, kw, kf, ku, flat });
const A = spot(), B = spot();
const POSES = {
  belly: (to, right, drawn, much, off) => { const d = mix(right ? 0.12 : 0, soft((drawn - 0.35) / 0.65), much); return at(to, mix(0.99, 0.7, d), mix(0.1, 0.17, d), 0, 0.085, -0.25 * d, d + 0.35 * off, 0, mix(0.12 * d - 0.25 * (1 - d), 0.12, off), 0); },
  lower: (to, right, drawn, much) => { const d = mix(0.5, 0.35 + 0.3 * drawn, much); return at(to, mix(0.92, 0.5, d), 0, mix(0.1, 0.16, d), 0.08, -0.1, 0, 1, 0.02, 0); },
  upper: (to, right, drawn, much) => { const d = mix(0.5, drawn, much); return at(to, mix(0.74, 0.3, d), 0, mix(0.2, 0.34, d), 0.085, -0.2, 0, 0.75, 0.8, 1); },
  back: (to, right, drawn, much) => { const d = mix(right ? 0.62 : 0.5, drawn, much); return at(to, mix(0.84, 0.5, d), 0.25, 0, 0.085, 0, 0.45, 0, 1, 1); }
};
// The chest `x` of its length higher at its upper end, rad. Near upright it only comes closer to it, so nothing jerks when it gets there
const raise = x => x < 0.5 ? asin(max(-0.15, x)) : asin(0.5) + 0.75 * Math.tanh(1.54 * (x - 0.5));
const blend = (a, b, k) => { for (const n in a) a[n] += (b[n] - a[n]) * k; return a; };

export const lie = () => {
  const over = { chest: glide(0.1), pelvis: glide(0.2), legs: glide(0.3) }, turned = { pelvis: glide(0.12), legs: glide(0.26) };   // the parts go after each other, over the long axis and around on the ground
  let on = false, axis = 0;
  const near = (g, to, dt) => { if (g.x !== null) g.x -= round((g.x - to) / (2 * PI)) * 2 * PI; return g.step(to, dt); };
  return {
    clear() { on = false; for (const g of [...Object.values(over), ...Object.values(turned)]) g.x = null; },
    weight(b) { if (!b.lie || b.lie.k <= 0) { if (on) this.clear(); return 0; } return 1; },   // what is left of the move under it is mixed in below, every part at its own time
    pose(p, b) {
      const { lie: s, dt, size } = b, { upper, lower, ankle } = size, long = (upper + lower) * 0.99, a = s.axis, whole = s.roll + s.spin;
      axis += b.spin * dt;   // the glides are in the world, so that whoever only looks around does not turn on the ground
      on = true;
      const world = a + axis, step = wrap(world), roll = near(over.chest, whole, dt), low = near(over.pelvis, whole, dt), under = near(over.legs, whole, dt), ap = near(turned.pelvis, step, dt) - axis, al = near(turned.legs, step, dt) - axis;
      const k = s.k, sway = sin(s.phase) * s.pace, flat = 1 - abs(sin(roll)), around = abs(wrap(low)) / (PI / 2), T = soft(k / 0.86);
      // The pelvis on the ground, the chest off it as much as the eyes need
      const looks = clamp(b.looks, -0.9, 1.3), off = wrap(-a);
      head.setFromEuler(e.set(looks, 0, -sin(roll) * 0.22, 'YXZ'));
      laid(pelvis, ap + sway * 0.13 * s.way, 0.02 + 0.06 * max(0, around - 1), low + sway * 0.16);
      const high = three(around, HIPS), bow = sin(off) * mix(0.42, 0.15, soft(around - 0.5));
      const need = b.eyeY - high - v.copy(size.at.chest).applyQuaternion(pelvis).y - w.copy(size.eyes).applyQuaternion(head).y;
      laid(chest, a + bow - sway * 0.1 * s.way, raise(need / size.at.head.y), roll - sway * 0.12);
      const bent = head.angleTo(chest); if (bent > NECK) head.slerp(chest, (bent - NECK) / bent);
      put(p.pelvis, pelvis, soft((k - 0.04) / 0.86)); put(p.chest, chest, T);
      e.setFromQuaternion(head, 'YXZ'); p.head.pitch = e.x; p.head.yaw = e.y; p.head.roll = e.z; p.head.free = T;
      for (const of of [p.eyes, p.hands]) for (const n in of) of[n] *= 1 - T;
      p.hands.roll += sway * 0.05; p.hands.y += abs(sway) * 0.008;
      // Legs
      const r = wrap(under), much = abs(r) / (PI / 2), side = sign(r) || 1, fx = sin(al), fz = cos(al), rx = cos(al), rz = -sin(al), fold = mix(0.42, 1, clamp((s.room - 0.55) / 0.75, 0, 1)), lean = soft(much < 1 ? much : much - 1);
      pelvis.setFromEuler(e.set(p.pelvis.pitch, p.pelvis.yaw, p.pelvis.roll, 'YXZ'));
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
  };
};

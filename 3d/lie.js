// Lying on the ground: on what of the body somebody lies and where the head points. Only numbers, no three.js, runs in Node. person.js moves the eyes by it, moves/lie.js the body.
//   person.lie();  person.lying = null or the state below
// The head goes first: whoever crawls ahead lies on the belly, aside on the side, back on the back, always with the eyes and the weapon on what is in front. Who stays and only looks around rolls over under the weapon.
// state = { on: wants to lie, k: 0 to 1 how far down it is, axis: where the head points (yaw in the world), roll: 0 on the belly, PI/2 on the right side, -PI/2 on the left one, PI on the back, side: 'belly' | 'right' | 'left' | 'back', phase: of the crawl, PI = one push of a leg,
//   way: 1 it crawls the head first, -1 the feet first, pace: 0 to 1 how much it crawls, room: m behind the chest that are free for the hips and the legs, left, right: the same to the sides of the legs, spin: rad of a roll over the ground that are left, eye: m of the eyes over the ground, ahead: m they are in front of the chest, turning: s }
import { glide } from './spring.js';
import { soft } from './moves/gait.js';

const { abs, sin, cos, max, min, exp, sign, round, PI, atan2, hypot } = Math, wrap = a => a - round(a / (2 * PI)) * 2 * PI, mix = (a, b, k) => a + (b - a) * k;
export const LYING = {
  down: 0.62, up: 0.72,             // s
  belly: 0.95, aside: 0.78, back: 0.72, aim: 0.5,   // m/s of the crawl, share of it while aiming
  brake: 8.5, push: 0.42,           // m/s2 on the ground after a dive, m of one push of a leg
  turn: 3.4, feet: 0.45,            // rad/s the body turns after the way, s it crawls with the feet first before it turns around
  spin: { time: 0.62, way: 1.35, rest: 0.25 },   // a roll over the ground to a side: s, m, s before the next one
  low: [-0.62, -0.3]                // rad the eyes look down at most, on the belly and on the back
};
// On what one lies who looks `off` rad to the left of where the head points. It stays on one of them as long as it can and goes over quickly
export function rollOf(off, pitch = 0, last = -1) {
  const a = abs(wrap(off)), flat = a < 1.6 ? PI / 2 * soft((a - 0.68) / 0.5) : PI / 2 * (1 + soft((a - 2) / 0.5)), up = soft((pitch - 0.55) / 0.6);   // looking up is only for the back
  return (a > 0.3 && a < 2.85 ? sign(wrap(off)) : last) * mix(flat, PI, up);
}
export const sideOf = roll => { const r = wrap(roll), a = abs(r); return a < PI / 4 ? 'belly' : a > PI * 0.75 ? 'back' : r > 0 ? 'right' : 'left'; };
const EYES = { belly: [0.35, 0.3], side: [0.37, 0.26], back: [0.47, 0.14], rests: [0.27, 0.24] };   // m over the ground and in front of the chest. rests = on the back and looking up, the head lies there

export function createLying() {
  const over = glide(0.42), eye = glide(0.3), ahead = glide(0.3);
  let feet = 0, last = -1, slow = 0, rest = 0, speed = 0;
  const s = { on: false, k: 0, axis: 0, roll: 0, side: 'belly', phase: 0, way: 1, pace: 0, room: 2, left: 2, right: 2, spin: 0, eye: 0.35, ahead: 0.3,
    get spinning() { return s.spin !== 0; },
    get least() { return mix(LYING.low[0], LYING.low[1], soft(abs(wrap(s.roll)) / (PI / 2) - 1)); }   // rad the eyes look down at most
  };
  function eyes(pitch, dt) {
    const a = abs(wrap(s.roll)) / (PI / 2), k = a < 1 ? a : a - 1, from = a < 1 ? EYES.belly : EYES.side, to = a < 1 ? EYES.side : EYES.back, up = soft((pitch - 0.35) / 0.7) * max(0, a - 1);
    s.eye = eye.step(mix(mix(from[0], to[0], k), EYES.rests[0], up) - 0.05 * sin(min(PI, s.spin / 2)), dt); s.ahead = ahead.step(mix(mix(from[1], to[1], k), EYES.rests[1], up), dt);
  }
  Object.assign(s, {
    state: s,
    // axis = where the head will point, at = how far down it already is
    begin(axis, yaw, pitch, at = 0) {
      if (s.k <= 0) { s.k = 0; s.axis = axis; s.pace = s.spin = feet = speed = 0; over.set(s.roll = rollOf(yaw - axis, pitch, last)); eye.x = ahead.x = null; eyes(pitch, 0); }
      s.on = true; s.k = max(s.k, at);
    },
    clear() { s.on = false; s.k = s.pace = s.spin = 0; },
    // A roll over the ground. o = 1 to the right of the body, -1 to its left
    turnOver(o) { if (s.spin || rest > 0 || s.k < 0.8) return false; s.spin = o * 2 * PI; return true; },
    // free = side to which the legs have room to go around, -1 left, 1 right, 0 both. dx, dz = where it wants to go in the world, 0 = nowhere, v = how quickly it goes, axis and spin = of somebody who is led
    step(dt, { yaw, pitch, dx = 0, dz = 0, v = 0, aiming = false, axis = null, spin = 0, free = 0, ease = 1 }) {
      s.k = max(0, min(1, s.k + (s.on ? ease * dt / LYING.down : -dt / LYING.up)));
      const moves = hypot(dx, dz) > 0.3, was = s.axis;
      if (axis !== null) { s.axis = axis; s.spin = spin; } else {
        if (s.spin) { const left = abs(s.spin) - 2 * PI * dt / LYING.spin.time; s.spin = left > 0 ? sign(s.spin) * left : 0; if (!s.spin) rest = LYING.spin.rest; } else rest -= dt;
        let to = 0;
        if (moves && !s.spin) {
          const off = wrap(atan2(-dx, -dz) - s.axis);
          if (abs(off) > 2 && !slow) { if (v < 1.2) feet += dt; if (feet > LYING.feet && !aiming) slow = abs(off) > 2.8 && free ? free : abs(off) > 2.8 ? wrap(yaw - s.axis) > 0 ? -1 : 1 : sign(off); }
          else if (abs(off) < 2) { feet = 0; if (abs(off) < 1.6) slow = 0; }
          if (abs(off) <= 2 || slow) to = max(-1, min(1, off * 3)) * (slow && abs(off) > 2.8 ? slow * sign(off) : 1) * LYING.turn * (aiming ? 0.5 : 1) * soft((s.k - 0.3) / 0.5);
        } else feet = slow = 0;
        speed += (to - speed) * (1 - exp(-dt * 11));
        s.axis = wrap(s.axis + speed * dt);
      }
      if (moves || v > 0.1) { const along = -(moves ? dx : 0) * sin(s.axis) - (moves ? dz : 0) * cos(s.axis); if (abs(along) > 0.25) s.way = sign(along); }
      const turned = abs(wrap(s.axis - was)) / max(dt, 1e-4);
      s.pace += (min(1, max(v / 0.6, turned / 2.2)) * (s.spin ? 0 : 1) - s.pace) * (1 - exp(-dt * 9));
      s.phase += min(1.6, max(v, turned * 0.3)) * dt / LYING.push * PI;
      const off = wrap(yaw - s.axis);
      if (abs(off) > 0.3 && abs(off) < 2.85) last = sign(off);
      const to = rollOf(off, pitch, last);
      over.x -= round((over.x - to) / (2 * PI)) * 2 * PI;   // over the nearer side
      s.roll = wrap(over.step(to, dt)); s.side = sideOf(s.roll);
      eyes(pitch, dt);
      return s;
    },
    // How quickly it crawls now: a push and a rest
    pulse: () => 1 + 0.3 * sin(2 * s.phase) * s.pace
  });
  return s;
}
// How far the eyes are on their way down at k: the knees give way, the hands catch the body, the chest comes down softly
export const sinks = k => soft(k ** 1.25);

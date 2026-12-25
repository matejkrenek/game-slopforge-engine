// The weight of the body when it starts, stops and turns, on top of any way of going: it throws itself forward to start, sits back over bent knees to stop and leans into a turn
import { spring } from '../spring.js';
import { clamp } from './gait.js';

const G = 9.81;
export const rush = () => {
  const ahead = spring(190, 21), aside = spring(190, 21);
  return {
    weight: () => 1,
    clear() { ahead.x = ahead.v = aside.x = aside.v = 0; },
    pose(p, b) {
      const { dt, gust, spin, speed } = b, calm = (1 - b.slide) * (1 - 0.6 * b.crouch) * (1 - 0.5 * b.aim) * (1 - b.air), to = clamp(-gust.z / 2.7, -1, 1) * calm, side = clamp(gust.x / 2.7 - speed * spin / G * 0.8, -1, 1) * calm;
      ahead.x -= to; ahead.step(dt); ahead.x += to; aside.x -= side; aside.step(dt); aside.x += side;
      const f = ahead.x, s = aside.x, stop = Math.max(0, -f);
      p.eyes.z -= f * (f > 0 ? 0.1 : 0.14); p.eyes.x += s * 0.07; p.eyes.y -= stop * 0.1 + Math.abs(s) * 0.03 + Math.max(0, f) * 0.03;
      p.pelvis.pitch -= f * (f > 0 ? 0.2 : 0.02); p.chest.pitch -= f * (f > 0 ? 0.24 : 0.12);
      p.pelvis.roll -= s * 0.16; p.chest.roll -= s * 0.22; p.head.roll -= s * 0.08;
      // The weapon is heavy: it goes on when the body stops, and the head nods. Into a turn the shoulders go first
      p.hands.y -= stop * 0.035; p.hands.z -= stop * 0.035;
      if (!b.own) { p.head.pitch -= stop * 0.09; p.chest.yaw += clamp(spin * 0.045, -0.2, 0.2) * calm * b.moving * b.haste; }
      const brake = stop * (1 - b.moving);   // the front leg is thrown ahead against it
      p.L.z -= brake * 0.24; p.R.z += brake * 0.06; p.R.pitch -= brake * 0.4;
    }
  };
};

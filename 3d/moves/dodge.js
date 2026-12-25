// A dodge: one long low step to any side with the weapon still on the target. The leg behind pushes off, the one ahead is thrown out flat over the ground and takes the weight on its outer edge,
// the hips go first and the trunk hangs behind them, and over the landed leg it swings to the other side and brakes. Then the steps go on from it
import { spring } from '../spring.js';
import { clamp, cycle, mix, soft } from './gait.js';

const { abs, sin, PI } = Math, LANDS = 0.62, PUSH = 0.3, OVER = 0.16;   // share of the time when the leg ahead lands and until which the other one pushes, s it takes to pass over into steps
const UNDER = 0.28;   // where in its step the leg that landed is at the end, the body is over it: so the other one goes past it next and they never go through each other

export const dodge = () => {
  const tilt = spring(240, 22), bow = spring(240, 22);   // how far the trunk hangs behind, to the right and ahead
  let n = 0, x = 0, z = -1, k = 0, w = 0, lead = 1, on = false;
  const clear = () => { tilt.x = tilt.v = bow.x = bow.v = 0; w = k = 0; n = 0; on = false; };
  return {
    clear,
    weight(b) {
      const { dodge: d, dt } = b;
      if (d) {
        if (d.n !== n) { n = d.n; lead = abs(d.x) > 0.3 ? Math.sign(d.x) : cycle(b.phase, 1) > cycle(b.phase, -1) ? 1 : -1; }   // aside the leg on that side goes, ahead and back the one that is in the air
        ({ x, z } = d); k = clamp(d.t / d.time, 0, 1);
      }
      on = !!d;
      if (on && k > LANDS && !b.own) { const to = 2 * PI * (UNDER - (lead > 0 ? 0 : 0.5)) - (b.phase - b.skip); b.skip = to - Math.round(to / (2 * PI)) * 2 * PI; }
      w = clamp(w + (on ? dt / 0.05 : -dt / OVER), 0, 1);
      const to = on ? k < LANDS ? 1 : -0.7 : 0;
      tilt.x -= to * x; tilt.step(dt); tilt.x += to * x; bow.x -= to * -z; bow.step(dt); bow.x += to * -z;
      return w > 0 || abs(tilt.x) + abs(bow.x) > 0.01 ? 1 : 0;
    },
    pose(p, b) {
      const free = 1 - b.slide, m = soft(w) * free, side = tilt.x * free, ahead = bow.x * free, turned = -x * 0.35 * m, whole = b.own ? 0 : 1;   // somebody else is seen to do it with the shoulders and the arms too
      // Hips first, the chest and the head stay behind them
      p.pelvis.roll += side * 0.24; p.chest.roll += side * 0.2; p.head.roll -= side * 0.08;
      p.pelvis.pitch += ahead * 0.1 - 0.12 * m; p.chest.pitch += ahead * 0.14 - 0.2 * m;
      p.pelvis.yaw = mix(p.pelvis.yaw, turned, m); if (!whole) p.chest.yaw = mix(p.chest.yaw, turned * 0.3, m);
      if (whole) {
        p.pelvis.roll += side * 0.06; p.chest.roll += side * 0.13; p.chest.pitch += ahead * 0.1 - 0.08 * m; p.chest.yaw = mix(p.chest.yaw, turned * 0.7, m); p.head.roll -= side * 0.1;
        p.hands.roll += side * 0.08; p.hands.y -= 0.03 * m; p.eyes.x -= side * 0.03;
      }
      p.eyes.x -= side * 0.05; p.eyes.z += ahead * 0.04; p.eyes.y -= 0.03 * m;
      p.hands.roll += side * 0.1;
      if (m <= 0) return;
      for (const [name, o] of b.sides) {
        const f = p[name], first = o === lead, wide = 0.13;
        let far, aft = 0, high = 0, down = 0, pitch = 0;
        if (first) {   // thrown out, lands, and the body comes over it
          const u = clamp(k / LANDS, 0, 1), v = clamp((k - LANDS) / (1 - LANDS), 0, 1);
          far = mix(0, 0.62, soft(u)) - 0.55 * v; high = sin(PI * u) * 0.1; down = k >= LANDS ? 1 : 0; pitch = -z * 0.25 * sin(PI * u);
        } else {       // pushes off its inner edge until it is stretched, then it is pulled after the body
          const u = clamp(k / PUSH, 0, 1), v = soft(clamp((k - PUSH) / (1 - PUSH), 0, 1));
          far = mix(-0.62 * u, whole ? -0.12 * abs(x) + 0.08 * abs(z) : 0.08, v); aft = whole * abs(x) * 0.13 * v; high = sin(PI * v) * 0.14; down = k < PUSH ? 1 : 0; pitch = -0.75 * u * (1 - v);
        }
        f.x = mix(f.x, o * wide * (1 - abs(x) * 0.3) + x * far, m); f.z = mix(f.z, 0.05 + aft + z * far, m); f.y = mix(f.y, high, m);
        f.pitch = mix(f.pitch, pitch, m); f.yaw = mix(f.yaw, turned - o * 0.15, m); f.roll = mix(f.roll, first ? 0 : x * o < 0 ? -o * 0.2 * sin(PI * k) : 0, m);
        f.out = mix(f.out, 0.12, m); f.slack = mix(f.slack, 0.5, m);
        if (m > 0.5) f.down = down;
      }
    }
  };
};

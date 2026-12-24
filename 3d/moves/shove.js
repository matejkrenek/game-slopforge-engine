// Pushing somebody away with the arms: `palm` = the open left hand, `elbow` = the left elbow, `bar` = a long weapon across the body in both hands. What the hands do comes with them from first person, this is the body behind them.
// The push comes from the ground: the back foot stretches, the left one steps under the weight, the hips turn, the shoulder goes after them and a little further. Then the trunk springs back and the foot with it.
// It adds to whatever the legs do: who runs or is in the air only turns the trunk
import { spring } from '../spring.js';
import { clamp, mix } from './gait.js';

// s: `load` = the trunk is wound up, `lands` = the hand touches, `home` = it begins to come back. Then turns in radians: twist of the chest (minus = the left shoulder ahead), wound = the same before it, hips = share of it for the pelvis, bow, side = roll, and how far the head goes ahead and the left foot steps, m
const KINDS = {
  palm: { load: 0.07, lands: 0.17, home: 0.27, wound: 0.28, twist: -0.62, hips: 0.55, bow: -0.16, side: 0.04, ahead: 0.1, step: 0.24 },
  elbow: { load: 0.07, lands: 0.16, home: 0.25, wound: 0.38, twist: -0.95, hips: 0.6, bow: -0.12, side: -0.1, ahead: 0.12, step: 0.26 },
  bar: { load: 0.08, lands: 0.18, home: 0.28, wound: 0.1, twist: -0.12, hips: 0.5, bow: -0.22, side: 0, ahead: 0.11, step: 0.2 }
};
const FAST = 60;   // how quickly the trunk follows, as a spring: more = harder

export const shove = () => {
  // turn = the chest, hips a little ahead of it, reach = the weight and the foot
  const turn = spring(FAST ** 2 / 4, FAST * 0.8), hips = spring(FAST ** 2 / 3, FAST * 0.9), reach = spring(FAST ** 2 / 6, FAST * 0.72);
  let how = KINDS.palm;
  const go = (s, to, dt) => { s.x -= to; s.step(dt); s.x += to; };
  return {
    weight(b) {
      const now = KINDS[b.strike?.kind], t = b.strike?.t ?? 0;
      if (now) how = now;
      const { load, home, wound, twist } = how, out = now && t >= load && t < home, back = now && t < load;
      const to = out ? twist : back ? wound : 0;
      go(hips, to, b.dt); go(turn, to, b.dt); go(reach, out ? 1 : back ? -0.25 : 0, b.dt);
      return Math.abs(turn.x) + Math.abs(hips.x) + Math.abs(reach.x) > 2e-3 ? 1 : 0;
    },
    pose(p, b) {
      const free = 1 - b.slide, r = reach.x, legs = (1 - b.moving) * (1 - b.air) * free * (1 - b.kneel);
      p.pelvis.yaw += hips.x * how.hips * mix(0.4, 1, legs); p.pelvis.pitch += r * how.bow * 0.35;
      p.chest.yaw += turn.x; p.chest.pitch += r * how.bow; p.chest.roll += r * how.side;
      p.eyes.z -= r * how.ahead * free; p.eyes.y -= Math.max(0, r) * 0.035 * legs;
      const step = clamp(r, 0, 1.1) * how.step * legs;
      p.L.z -= step; p.L.y += Math.max(0, reach.v) * 0.004 * legs; p.L.slack = mix(p.L.slack, 0.02, legs * clamp(r * 3, 0, 1));
      p.R.pitch -= step * 1.2; p.R.yaw -= step * 0.6;
      if (step > 0.02) p.L.down = Math.abs(reach.v) > 2.5 ? 0 : p.L.down;
    },
    clear() { for (const s of [turn, hips, reach]) s.x = s.v = 0; }
  };
};

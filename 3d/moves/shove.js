// SHOVES of strikes.js, pushing somebody away with the arms: the open left palm, the left elbow, a long weapon across the body in both hands, and blows of the right hand with a pistol in it. What the hands do comes with them from first person, this is the body behind them.
// The push comes from the ground: the weight sinks on the back foot, that one stretches and rolls over its ball, the left one steps under the weight, the hips turn, the shoulder goes after them and a little further, the chin goes down. Then the trunk springs back and the feet come after it.
// How far it has to go is in b.strike, given by who moves the hands: far = m from the eyes to what should be touched, room = m to a wall in front of the eyes. Without them it goes as far as usual
// It adds to whatever the legs do: who runs, kneels or is in the air only turns the trunk
import { SHOVES } from '../strikes.js';
import { spring } from '../spring.js';
import { clamp, mix, soft } from './gait.js';
import { FEET } from './stand.js';

// s: `load` = the trunk is wound up, `home` = it begins to come back. Then turns in radians: twist of the chest (minus = the left shoulder ahead), wound = the same before it, hips = share of it for the pelvis, bow, side = roll, and how far the head goes ahead and the left foot steps, m,
// reach = m from the eyes the hand, the elbow or the weapon comes to with that
const KINDS = {
  'shove-palm': { load: 0.07, home: 0.27, wound: 0.28, twist: -0.62, hips: 0.55, bow: -0.16, side: 0.04, ahead: 0.1, step: 0.24, reach: 0.79 },
  'shove-elbow': { load: 0.07, home: 0.25, wound: 0.38, twist: -0.95, hips: 0.6, bow: -0.12, side: -0.1, ahead: 0.12, step: 0.26, reach: 0.52 },
  'shove-bar': { load: 0.08, home: 0.28, wound: 0.1, twist: -0.12, hips: 0.5, bow: -0.22, side: 0, ahead: 0.11, step: 0.2, reach: 0.72 },
  'shove-whip': { load: 0.08, home: 0.3, wound: -0.45, twist: 0.75, hips: 0.6, bow: -0.14, side: 0.1, ahead: 0.1, step: 0.22, reach: 0.84 },
  'shove-jab': { load: 0.07, home: 0.27, wound: -0.3, twist: 0.7, hips: 0.55, bow: -0.15, side: 0.03, ahead: 0.11, step: 0.25, reach: 0.98 }
};
// How much `vary` of a kind changes it: a share of the turn, radians to the side, a share of the step
const VARY = [0.22, 0.09, 0.35], SAME = [0, 0, 0];
const FAST = 60;   // how quickly the trunk follows, as a spring: more = harder
// For those who are seen, m: how much further or shorter than usual the body goes after somebody, the most the head is ahead, how far it stays from a wall, how much the weight sinks before it and in it. s: the back foot comes after the body, and all of it is over
const MORE = 0.33, LESS = -0.16, MOST = 0.5, WALL = 0.2, LOAD = 0.05, SINK = 0.075, AFTER = 0.14, OVER = 0.3;
const { sin, PI, abs, max, min } = Math, LANDS = Object.fromEntries(Object.values(SHOVES).map(k => [k.id, k.lands]));

export const shove = () => {
  // turn = the chest, hips a little ahead of it, reach = the weight and the foot, nod = the head, a little after all of it, goes = how much of the way the weight is ahead, from the first moment, nobody is there at once
  const turn = spring(FAST ** 2 / 4, FAST * 0.8), hips = spring(FAST ** 2 / 3, FAST * 0.9), reach = spring(FAST ** 2 / 6, FAST * 0.72), hard = spring(FAST ** 2 / 2.6, FAST * 1.02), nod = spring(FAST ** 2 / 8, FAST * 0.5), goes = spring(FAST ** 2 / 4.6, FAST * 0.84);
  let how = KINDS['shove-palm'], vary = SAME, n = 0, t = 9, lands = 0.17, firm = 0, more = 0, room = 9, toes = 9;   // firm = 0 to 1 how much the legs belong to the push, more = m the body goes further than usual, toes = m a step may be long before it is on the toes of the other one
  const go = (s, to, dt) => { s.x -= to; s.step(dt); s.x += to; };
  return {
    weight(b) {
      const { strike } = b, now = KINDS[strike?.kind.id];
      if (now) {
        if (strike.n !== n) { n = strike.n; firm = (1 - clamp((b.speed - 2.6) / 1.4, 0, 1)) * (1 - b.air) * (1 - b.slide); more = 0; }
        how = now; vary = strike.kind.vary ?? SAME; t = strike.t; lands = LANDS[strike.kind.id];
        room = strike.room ?? 9;
        if (t < lands + 0.03) more = strike.far === undefined ? 0 : clamp(strike.far - how.reach, LESS, MORE);
        if (t < lands) toes = strike.far === undefined ? 9 : strike.far - 0.28;
      } else t += b.dt;
      const { load, home } = how, wide = 1 + vary[0] * VARY[0], wound = how.wound * wide, twist = how.twist * wide * (b.own ? 1 : mix(0.55, 1, soft((room - 0.35) / 0.45))), out = now && t >= load && t < home, back = now && t < load;
      const to = out ? twist : back ? wound : 0;
      go(hips, to, b.dt); go(turn, to, b.dt); go(reach, out ? 1 : back ? -0.25 : 0, b.dt);
      go(hard, now && t >= load - 0.02 && t < home ? 1 : back ? -0.35 : 0, b.dt); go(nod, out ? 1 : back ? -0.5 : 0, b.dt); go(goes, now && t >= 0.015 && t < home ? 1 : 0, b.dt);
      if (abs(turn.x) + abs(hips.x) + abs(reach.x) > 2e-3 || !b.own && firm > 0 && t < how.home + AFTER + OVER) return 1;
      firm = 0;
      return 0;
    },
    pose(p, b) {
      if (b.own) { under(p, b); return; }
      const free = 1 - b.slide, legs = firm * (1 - b.air) * free * (1 - b.kneel), r = hard.x, out = max(0, r), up = 1 - 0.5 * b.crouch;
      const ahead = min(MOST, how.ahead * 1.5 + max(LESS, more), max(0, room - WALL)), step = max(0, min(how.step * (1 + vary[2] * VARY[2]) + 0.04 + more, room - 0.3, toes));
      // The hips lead, the chest is over the front foot when it hits
      p.pelvis.yaw += hips.x * how.hips * mix(0.5, 1, legs); p.pelvis.pitch += r * (how.bow * 0.35 - 0.05 * legs); p.pelvis.roll -= turn.x * 0.06 * legs;
      p.chest.yaw += turn.x; p.chest.pitch += r * (how.bow - 0.35 * max(0, more)); p.chest.roll += r * (how.side + vary[1] * VARY[1]);
      p.head.pitch -= nod.x * 0.16; p.head.yaw += turn.x * 0.2 - hips.v * 0.004; p.head.roll += nod.x * (how.side * 0.8 + vary[1] * 0.06);
      p.eyes.z -= goes.x * ahead * free * mix(0.6, 1, legs);
      p.eyes.y -= (max(0, -r) / 0.35 * LOAD + out * (SINK + 0.18 * max(0, more))) * legs * up;
      p.eyes.x += turn.x * 0.035 * legs;
      if (legs > 0) feet(p, legs, step, ahead);
    },
    clear() { for (const s of [turn, hips, reach, hard, nod, goes]) s.x = s.v = 0; t = 9; firm = more = 0; }
  };
  // The left foot steps ahead and lands with the blow, the right one stays and pushes, then comes after the body. Both stand where they are in the world, whatever walking would do with them
  function feet(p, legs, step, ahead) {
    const { L, R } = p, begin = 0.02, land = lands - 0.01, end = how.home + AFTER, k = legs * soft(t / 0.05) * (1 - soft((t - end) / OVER)), flies = clamp((t - begin) / (land - begin), 0, 1), back = soft((t - how.home) / AFTER);
    const place = (f, x, z, yaw) => { f.x = mix(f.x, x, k); f.z = mix(f.z, z, k); f.yaw = mix(f.yaw, yaw, k); f.roll *= 1 - k; f.y *= 1 - k; f.pitch *= 1 - k; };
    place(L, -0.15, -0.14 + FEET - step * soft(flies) * (1 - 0.75 * back), 0.1);
    place(R, 0.15, 0.15 + FEET + 0.12 * max(0, hard.x) * (1 - back), -0.4 - hips.x * 0.25);
    L.y += 0.055 * sin(PI * flies) * k; L.pitch += (0.3 * sin(PI * min(1, flies * 1.1)) - 0.1 * sin(PI * flies * 2) * (flies < 0.5 ? 1 : 0)) * k;
    R.pitch -= clamp(max(0, hard.x) * (0.3 + 1.1 * max(0, ahead)), 0, 0.75) * k;
    if (k < 0.5) return;
    L.down = flies < 1 ? 0 : 1; L.slack = mix(0.5, 0.16, back); L.out = mix(L.out, 0.14, k);
    R.down = 1; R.slack = mix(0.6, 0.14, back); R.out = mix(R.out, 0.12, k); R.turns = 0.12 * k;
  }
  // The body of the player, seen only by looking down
  function under(p, b) {
    const free = 1 - b.slide, r = reach.x, legs = (1 - b.moving) * (1 - b.air) * free * (1 - b.kneel);
    p.pelvis.yaw += hips.x * how.hips * mix(0.4, 1, legs); p.pelvis.pitch += r * how.bow * 0.35;
    p.chest.yaw += turn.x; p.chest.pitch += r * how.bow; p.chest.roll += r * (how.side + vary[1] * VARY[1]);
    p.eyes.z -= r * how.ahead * free; p.eyes.y -= max(0, r) * 0.035 * legs;
    const step = clamp(r, 0, 1.1) * how.step * (1 + vary[2] * VARY[2]) * legs;
    p.L.z -= step; p.L.y += max(0, reach.v) * 0.004 * legs; p.L.slack = mix(p.L.slack, 0.02, legs * clamp(r * 3, 0, 1));
    p.R.pitch -= step * 1.2; p.R.yaw -= step * 0.6;
    if (step > 0.02) p.L.down = abs(reach.v) > 2.5 ? 0 : p.L.down;
  }
};

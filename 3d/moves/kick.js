// Kicks of strikes.js by the whole body: the other foot stands and turns on its ball, the hips turn into the kick, the knee comes up folded and only then the leg opens, the trunk leans away and the weapon stays at the chest.
// The leg is given from its hip: where the ankle is seen from there, so it is never longer than it can be. A kick may begin before the last one has ended, what is left of that one fades away
import { clamp, cycle, mix, soft, track } from './gait.js';

const { sin, cos, exp, round, PI, max } = Math, D = PI / 180, wrap = a => a - round(a / (2 * PI)) * 2 * PI;
const IN = 0.09, OUT = 0.17, ANKLE = 0.07;   // s the leg takes to come to its way and back to the ground, m its ankle is never lower than

// leg = [s, where it goes: degrees from ahead to the right, up from hanging down (90 = level), how much of its length]. up = where the knee looks: 1 up, -1 down, 0 where the hips look. flex = toes up, rad
// The rest are [s, value] of the pose, added to what the body does anyway (metres, radians, see pose.js). turn = the whole body goes around, `foot` = how the standing foot turns, heel = how far its heel is off the ground
const MOVES = {
  'kick-front': {
    leg: [[0, 20, 5, 0.95], [0.12, 4, 62, 0.5], [0.25, -5, 95, 0.95], [0.31, -6, 97, 1], [0.44, 0, 62, 0.55], [0.62, 8, 8, 0.95]],
    up: [[0, 0.2], [0.12, 1], [0.44, 1], [0.6, 0]], flex: [[0, 0], [0.12, 0.3], [0.25, 0.28], [0.44, 0.1], [0.6, 0]],
    foot: [[0, 0], [0.25, 0.45], [0.36, 0.45], [0.62, 0]], heel: [[0, 0], [0.25, 0.22], [0.44, 0]],
    'pelvis.pitch': [[0, 0], [0.12, 0.12], [0.28, 0.4], [0.62, 0]], 'pelvis.yaw': [[0, 0], [0.12, 0.15], [0.28, 0.55], [0.62, 0]],
    'chest.pitch': [[0, 0], [0.12, 0], [0.28, 0.42], [0.45, 0.1], [0.64, 0]], 'chest.yaw': [[0, 0], [0.28, 0.12], [0.62, 0]],
    'eyes.y': [[0, 0], [0.12, -0.02], [0.28, -0.05], [0.62, 0]], 'eyes.z': [[0, 0], [0.12, 0.02], [0.28, 0.1], [0.62, 0]], 'hands.z': [[0, 0], [0.28, 0.05], [0.62, 0]], 'hands.pitch': [[0, 0], [0.28, 0.12], [0.62, 0]]
  },
  'kick-low': {
    leg: [[0, 140, 12, 0.95], [0.11, 78, 42, 0.78], [0.2, 10, 54, 0.98], [0.26, -26, 52, 0.99], [0.38, 6, 34, 0.78], [0.54, 25, 9, 0.95]],
    up: [[0, 0], [0.12, 0.25], [0.38, 0.3], [0.5, 0]], flex: [[0, 0], [0.1, -0.7], [0.3, -0.8], [0.5, 0]],
    foot: [[0, 0], [0.2, 0.9], [0.28, 1], [0.54, 0]], heel: [[0, 0], [0.2, 0.3], [0.4, 0]],
    'pelvis.yaw': [[0, 0], [0.09, 0.1], [0.2, 1], [0.27, 1.25], [0.54, 0]], 'pelvis.roll': [[0, 0], [0.2, 0.2], [0.54, 0]], 'pelvis.pitch': [[0, 0], [0.2, 0.08], [0.54, 0]],
    'chest.yaw': [[0, 0], [0.09, -0.12], [0.22, 0.45], [0.54, 0]], 'chest.roll': [[0, 0], [0.22, 0.2], [0.54, 0]], 'chest.pitch': [[0, 0], [0.22, 0.06], [0.54, 0]],
    'eyes.x': [[0, 0], [0.22, -0.06], [0.54, 0]], 'eyes.y': [[0, 0], [0.2, -0.05], [0.54, 0]], 'hands.yaw': [[0, 0], [0.22, 0.22], [0.54, 0]], 'hands.roll': [[0, 0], [0.22, 0.1], [0.54, 0]]
  },
  'kick-high': {
    leg: [[0, 140, 12, 0.95], [0.15, 62, 78, 0.52], [0.28, 6, 128, 0.97], [0.34, -20, 126, 1], [0.48, 14, 78, 0.55], [0.7, 25, 10, 0.94]],
    up: [[0, 0], [0.15, 0.5], [0.48, 0.5], [0.66, 0]], flex: [[0, 0], [0.15, -0.6], [0.34, -0.85], [0.6, 0]],
    foot: [[0, 0], [0.15, 0.6], [0.28, 1.5], [0.36, 1.6], [0.7, 0]], heel: [[0, 0], [0.26, 0.38], [0.5, 0]],
    'pelvis.yaw': [[0, 0], [0.14, 0.6], [0.28, 1.45], [0.35, 1.65], [0.7, 0]], 'pelvis.roll': [[0, 0], [0.14, 0.25], [0.3, 0.68], [0.5, 0.25], [0.7, 0]], 'pelvis.pitch': [[0, 0], [0.28, 0.1], [0.7, 0]],
    'chest.yaw': [[0, 0], [0.1, -0.05], [0.3, 0.8], [0.7, 0]], 'chest.roll': [[0, 0], [0.14, 0.2], [0.3, 0.62], [0.7, 0]], 'chest.pitch': [[0, 0], [0.3, 0.22], [0.7, 0]], 'head.roll': [[0, 0], [0.3, 0.2], [0.7, 0]],
    'eyes.x': [[0, 0], [0.3, -0.12], [0.7, 0]], 'eyes.y': [[0, 0], [0.14, -0.02], [0.3, -0.09], [0.7, 0]], 'eyes.z': [[0, 0], [0.3, 0.17], [0.7, 0]],
    'hands.yaw': [[0, 0], [0.3, 0.35], [0.7, 0]], 'hands.roll': [[0, 0], [0.3, 0.35], [0.7, 0]]
  },
  'kick-spin': {
    turn: [[0, 0], [0.1, -0.55], [0.22, -1.9], [0.34, -2.85], [0.42, -3.15], [0.5, -3.4], [0.64, -4.8], [0.8, -6], [0.92, -2 * PI]],
    leg: [[0, 140, 12, 0.95], [0.12, 80, 22, 0.75], [0.24, 14, 42, 0.52], [0.33, 2, 78, 0.62], [0.41, -2, 97, 0.97], [0.46, -2, 98, 1], [0.58, 12, 68, 0.6], [0.72, 70, 26, 0.84], [0.88, 135, 11, 0.95]],
    up: [[0, 0], [0.24, -0.5], [0.34, -1.2], [0.5, -1.2], [0.68, 0]], flex: [[0, 0], [0.3, 0.25], [0.5, 0.25], [0.7, 0]],
    foot: [[0, 0]], heel: [[0, 0], [0.12, 0.3], [0.4, 0.2], [0.6, 0.3], [0.85, 0]],
    'pelvis.pitch': [[0, 0], [0.22, -0.15], [0.42, -0.62], [0.6, -0.25], [0.88, 0]], 'chest.pitch': [[0, 0], [0.22, -0.12], [0.42, -0.72], [0.62, -0.2], [0.88, 0]], 'chest.yaw': [[0, 0], [0.1, -0.2], [0.26, 0.1], [0.42, 0.3], [0.62, -0.1], [0.9, 0]],
    // The head stays on the other one as long as it can and then comes around first
    'head.yaw': [[0, 0], [0.12, 0.5], [0.2, 0.95], [0.3, -0.75], [0.42, -1.05], [0.6, -1], [0.74, -0.75], [0.92, 0]],
    'eyes.y': [[0, 0], [0.22, -0.06], [0.42, -0.24], [0.62, -0.1], [0.88, 0]], 'eyes.z': [[0, 0], [0.22, 0.05], [0.42, 0.38], [0.62, 0.16], [0.88, 0]],
    'hands.pitch': [[0, 0], [0.42, -0.35], [0.88, 0]], 'hands.z': [[0, 0], [0.22, 0.06], [0.42, 0.06], [0.88, 0]]
  }
};
// The eyes of the player do not go around in a spin, so the own trunk stays upright under them. Leaning as it does for the others, it would lie right in the picture
const OWN = 0.1;
const ADDED = [...new Set(Object.values(MOVES).flatMap(m => Object.keys(m).filter(k => k.includes('.'))))], NONE = () => 0;
const READY = Object.fromEntries(Object.entries(MOVES).map(([id, m]) => [id, {
  leg: [1, 2, 3].map(i => track(m.leg.map(k => [k[0], i < 3 ? k[i] * D : k[i]]))), up: track(m.up), flex: track(m.flex), foot: track(m.foot), heel: track(m.heel), turn: m.turn ? track(m.turn) : NONE,
  added: ADDED.map(k => m[k] ? track(m[k]) : NONE)
}]));
const PLACE = ADDED.map(k => k.split('.'));

export const kick = () => {
  const now = ADDED.map(() => 0), left = ADDED.map(() => 0), from = { x: 0, y: 0, z: 0 };   // what is added now, what is left of the last kick
  let n = 0, move = null, t = 0, time = 1, side = 'R', other = 'L', o = 1, turn = 0, rest = 0, share = 0, foot = 0, spare = 0, stood = 0, over = 0;   // turn = the whole body, rest and spare = what is left of it and of the foot, stood = s the other foot has been on the ground, over = s since the end
  return {
    clear() { n = 0; move = null; share = turn = rest = foot = spare = 0; now.fill(0); left.fill(0); },
    weight(b) {
      const s = b.strike, next = s && READY[s.kind.id];
      if (next && s.n !== n) {
        n = s.n; move = next; time = s.kind.time; over = 0;
        for (let i = 0; i < now.length; i++) left[i] = now[i];
        rest = wrap(turn); spare = foot;
        // Out of a run the push goes with the leg that is behind, everything else with the right one
        side = s.kind.id === 'kick-front' && b.moving > 0.6 && b.haste > 0.3 && cycle(b.phase, -1) > cycle(b.phase, 1) ? 'L' : 'R'; other = side === 'R' ? 'L' : 'R'; o = side === 'R' ? 1 : -1;
        const f = b.feet[side]; from.x = f.x; from.y = f.y; from.z = f.z;
        stood = 0;
      }
      if (!move) return 0;
      if (next) t = s.t; else { t += b.dt; over += b.dt; if (t < time - OUT) t = time - OUT; }   // broken off: straight to the end
      if (t >= time && over > 0.12) { move = null; share = turn = rest = foot = spare = 0; now.fill(0); return 0; }
      return 1;
    },
    pose(p, b) {
      const fade = exp(-t * 13), q = o;   // a kick with the left leg is the same in a mirror
      turn = wrap(move.turn(t) + rest * fade); foot = move.foot(t) + spare * fade;
      for (let i = 0; i < now.length; i++) {
        now[i] = move.added[i](t) + left[i] * fade;
        const [part, key] = PLACE[i];
        p[part][key] += now[i] * (key === 'yaw' || key === 'roll' || key === 'x' ? q : 1) * (b.own && b.strike?.kind.around && (key === 'pitch' || key === 'z') ? OWN : 1);
      }
      if (turn) { p.pelvis.yaw += turn; p.chest.yaw += turn; p.head.yaw += turn; p.hands.yaw += turn; }
      stood = b.flying ? 0 : stood + b.dt;
      const end = clamp((time - t) / OUT, 0, 1);
      share = soft(end);
      const begins = soft(t / IN), f = p[side], g = p[other], { upper, lower, ankle, thigh, drop } = b.size;
      // The leg that stands, under the body. In the air it stays as the jump has it
      if (!b.flying) {
        const on = soft(stood / IN), k = share * on;
        g.x = mix(g.x, -o * 0.07, k); g.z = mix(g.z, 0.04, k); g.y = mix(g.y, 0, on);
        g.pitch = mix(g.pitch, -move.heel(t), k); g.roll *= 1 - k; g.yaw = mix(g.yaw, 0.1 * -o, k) + foot * o + turn; g.down = 1; g.turns = 1; g.slack = mix(g.slack, 0.42, k); g.out = mix(g.out, 0.16, k);
      }
      const yaw = p.pelvis.yaw, a = move.leg[0](t) * o, e = move.leg[1](t), long = (upper + lower) * 0.995 * move.leg[2](t);
      const hx = b.hips.x + o * thigh * cos(yaw), hz = b.hips.z - o * thigh * sin(yaw), hy = b.hips.y + drop + o * thigh * sin(p.pelvis.roll);
      const x = mix(from.x, hx + sin(a) * sin(e) * long, begins), z = mix(from.z, hz - cos(a) * sin(e) * long, begins), y = max(b.flying ? -9 : ANKLE, mix(from.y, hy - cos(e) * long, begins));
      f.x = mix(f.x, x, share); f.z = mix(f.z, z, share); f.y = mix(f.y, y - ankle, share);
      f.yaw = yaw + wrap(f.yaw - yaw) * (1 - share); f.pitch *= 1 - share; f.roll *= 1 - share; f.pivot = mix(f.pivot, 0, share);
      f.up = mix(f.up, move.up(t), share); f.out = mix(f.out, 0, share); f.limb = share * begins; f.flex = move.flex(t);
      if (end > 0.25 || b.flying) f.down = 0; else { f.down = 1; f.slack = 0.3; }
    }
  };
};

// Up onto something high, the way and the moments are those of ../climb.js. The eyes and both hands are led by the person, here are the trunk, the head and the legs.
// A leg has places at seven moments: `catch` the hands are on the edge, `pull` the eyes are over it, `over` the arms are straight, `lift` between that and `step`, when the first foot is up, `pass` the other one comes after, `land` it stands.
// A place = [m behind the front of the wall (minus = before it), m to the outside, m up, pitch of the foot, how far the knee goes outwards]. Up is from the hips until `over`, then from the edge to the sole, TOP says the same for an earlier one.
// `first` is the leg that comes up first, the right one or the left one as the plan says, `other` the one after it. kick = the place of a foot on the wall on the way up there, m over the ground
// The trunk has [pitch, yaw, roll] at `catch`, `pull`, `over`, `step` and `land`, a bow is negative. yaw and roll are for the right leg first
import { climbAt } from '../climb.js';
import { clamp, mix, soft, track } from './gait.js';
import { createHandover } from './handover.js';
import { copyPose, createPose } from './pose.js';

const { sin, cos, max, min, exp, PI, round, abs } = Math, wrap = a => a - round(a / (2 * PI)) * 2 * PI;
const IN = 15, OUT = 10, TOE = 0.215, HEEL = 0.09, CLEAR = 0.015, TOP = true;   // IN, OUT = how quickly the difference to the move before and after is gone, 1/s, m from the ankle to the ends of a boot and how far it stays from the wall
const LEGS = ['catch', 'pull', 'over', 'lift', 'step', 'pass', 'land'], TRUNK = ['catch', 'pull', 'over', 'step', 'land'], HIPS = 3;
const UP = { lift: [-0.12, 0.25, 0.13, 0.1, 1], step: [0.16, 0.24, 0, 0, 0.85], pass: [0.2, 0.2, 0, 0, 0.5], land: [0.24, 0.14, 0, 0, 0.05] };
const AFTER = { lift: [-0.22, 0.12, -0.72, -0.5, 0.15], step: [-0.24, 0.12, -0.42, -0.9, 0.15], pass: [-0.12, 0.13, 0.16, -0.8, 0.2], land: [0.46, 0.13, 0, 0, 0] };
const KINDS = {
  'climb-pull': {
    first: { catch: [-0.17, 0.15, -0.46, 0.95, 0.55], pull: [-0.17, 0.17, -0.3, 1, 0.75], over: [-0.17, 0.2, -0.28, 0.8, 0.85], ...UP },
    other: { kick: [-0.17, 0.12, 0.4, 0.9, 0.3], catch: [-0.18, 0.13, -0.72, 0.85, 0.35], pull: [-0.17, 0.13, -0.6, 0.95, 0.45], over: [-0.18, 0.12, -0.72, 0.6, 0.3], ...AFTER },
    pelvis: [[-0.2, 0.1, -0.04], [-0.42, -0.06, 0.06], [-0.78, -0.1, 0.12], [-0.72, 0.05, 0.08], [-0.08, 0, 0]], chest: [[0.06, -0.08, 0.05], [-0.22, 0.1, -0.05], [-0.72, 0.04, 0.05], [-0.82, 0, 0.06], [-0.12, 0, 0]]
  },
  'climb-step': {
    first: { catch: [-0.22, 0.14, -0.42, 0.4, 0.4], pull: [-0.17, 0.18, -0.2, 0.7, 0.7], over: [-0.2, 0.25, 0.02, 0.3, 0.9, TOP], ...UP, lift: [0.06, 0.25, 0.08, 0.05, 0.9], step: [0.18, 0.23, 0, 0, 0.8] },
    other: { kick: [-0.16, 0.08, 0.62, 0.95, 0.2], catch: [-0.17, 0.1, -0.74, 0.8, 0.2], pull: [-0.22, 0.1, -0.82, 0.2, 0.1], over: [-0.3, 0.11, -0.8, -0.5, 0.1], ...AFTER, step: [-0.26, 0.12, -0.2, -1, 0.15], pass: [0.02, 0.13, 0.2, -0.6, 0.15] },
    pelvis: [[-0.12, 0.16, 0], [-0.4, -0.1, 0.08], [-0.75, -0.12, 0.12], [-0.6, 0.08, 0.05], [-0.14, 0, 0]], chest: [[0, -0.14, 0.03], [-0.3, 0.06, 0.02], [-0.78, 0.02, 0.05], [-0.68, -0.04, 0.03], [-0.2, 0, 0]]
  },
  'climb-hook': {
    first: { catch: [-0.18, 0.2, -0.5, 0.8, 0.6], pull: [-0.22, 0.46, -0.4, 0.5, 0.9], over: [-0.24, 0.62, -0.2, 0.4, 1, TOP], ...UP, lift: [0, 0.52, 0.08, 0.1, 1.1], step: [0.15, 0.28, 0, 0, 0.9] },
    other: { kick: [-0.17, 0.1, 0.35, 0.9, 0.3], catch: [-0.18, 0.12, -0.7, 0.9, 0.35], pull: [-0.17, 0.1, -0.62, 0.95, 0.4], over: [-0.2, 0.08, -0.7, 0.3, 0.2], ...AFTER },
    pelvis: [[-0.15, 0.1, 0], [-0.25, 0.1, 0.26], [-0.6, 0.12, 0.36], [-0.72, 0.08, 0.16], [-0.08, 0, 0]], chest: [[0.05, -0.05, 0.03], [-0.1, 0.05, 0.1], [-0.6, 0.06, 0.16], [-0.82, 0, 0.08], [-0.12, 0, 0]]
  },
  'climb-knee': {
    first: { catch: [-0.18, 0.14, -0.5, 0.9, 0.5], pull: [-0.17, 0.15, -0.36, 0.6, 0.55], over: [-0.2, 0.15, -0.2, -0.5, 0.35], ...UP, lift: [-0.34, 0.15, 0.03, -1.1, 0.25], step: [-0.3, 0.14, 0.02, -1.15, 0.2], pass: [-0.08, 0.14, 0.18, -0.8, 0.15], land: [0.46, 0.13, 0, 0, 0] },
    other: { kick: [-0.17, 0.11, 0.4, 0.9, 0.3], catch: [-0.18, 0.13, -0.7, 0.85, 0.35], pull: [-0.17, 0.13, -0.56, 0.95, 0.45], over: [-0.18, 0.13, -0.7, 0.6, 0.3], ...AFTER, lift: [-0.18, 0.18, -0.2, 0.3, 0.6], step: [0.14, 0.18, 0.04, 0, 0.55], pass: [0.2, 0.16, 0, 0, 0.35], land: [0.24, 0.14, 0, 0, 0.05] },
    pelvis: [[-0.18, -0.08, 0.03], [-0.42, 0.08, 0.08], [-0.75, 0.1, 0.1], [-0.42, -0.08, 0.04], [-0.1, 0, 0]], chest: [[0.04, 0.06, 0], [-0.25, -0.06, 0.05], [-0.72, 0, 0.05], [-0.6, 0.04, 0], [-0.16, 0, 0]]
  },
  'climb-tuck': {
    first: { catch: [-0.24, 0.12, -0.7, 0.4, 0.2], pull: [-0.36, 0.13, -0.62, -0.5, 0.15], over: [-0.24, 0.15, -0.34, -0.3, 0.45], ...UP, lift: [-0.12, 0.22, 0.12, 0, 0.9], step: [0.14, 0.22, 0, 0, 0.8] },
    other: { kick: [-0.18, 0.1, 0.35, 0.8, 0.2], catch: [-0.2, 0.12, -0.76, 0.6, 0.2], pull: [-0.32, 0.13, -0.7, -0.4, 0.15], over: [-0.27, 0.15, -0.44, -0.4, 0.4], ...AFTER, lift: [-0.18, 0.22, 0.06, -0.2, 0.85], step: [0.1, 0.22, 0, -0.1, 0.8], pass: [0.2, 0.17, 0.05, -0.2, 0.35] },
    pelvis: [[-0.05, 0.05, 0], [-0.4, 0, 0.02], [-0.9, 0, 0.03], [-0.55, 0, 0.02], [-0.08, 0, 0]], chest: [[0.08, -0.05, 0], [-0.3, 0, 0], [-0.75, 0, 0.02], [-0.9, 0, 0.02], [-0.12, 0, 0]]
  },
  'climb-swing': {
    first: { catch: [-0.12, 0.1, -0.8, 0.5, 0.15], pull: [-0.62, 0.12, -0.72, -0.9, 0.1], over: [-0.22, 0.2, -0.24, 0.2, 0.7], ...UP },
    other: { catch: [-0.16, 0.12, -0.83, 0.4, 0.15], pull: [-0.7, 0.13, -0.66, -1, 0.1], over: [-0.42, 0.12, -0.66, -0.7, 0.15], ...AFTER },
    pelvis: [[0.22, 0.06, 0.03], [-0.55, -0.04, 0.05], [-0.8, -0.1, 0.12], [-0.72, 0.05, 0.08], [-0.08, 0, 0]], chest: [[0.12, -0.04, 0.02], [-0.18, 0.05, 0], [-0.72, 0.04, 0.05], [-0.82, 0, 0.06], [-0.12, 0, 0]]
  }
};
const HEAD = { pitch: [0.12, 0.05, -0.05, -0.1, 0], roll: [0, 0.05, 0.08, 0.03, 0] };   // besides where the person looks: up to the edge, then down to where the feet come
// m the hips are under the eyes of a trunk that bows so
const under = (pelvis, chest) => 0.26 * cos(pelvis) + 0.42 * cos(chest);

export const climb = () => {
  const mine = createPose(), shown = createPose(), { left, keep, add } = createHandover(), now = b => b.vault?.plan.climb ? b.vault : null, feet = {}, way = {};
  let on = null, tracks = null, since = 9, rest = 0;

  function begin(b, p) {
    const { plan, yaw } = b.vault, { at, time, side, vary, top, y: from, near, bare } = plan, kind = KINDS[plan.climb], c = cos(yaw), s = sin(yaw), more = 1 + 0.18 * vary[2];
    const times = { catch: at.catch, pull: at.pull, over: at.over, lift: mix(at.over, at.step, 0.5), step: at.step, pass: mix(at.step, time, 0.42), land: time };
    on = plan; since = 0;
    const hang = LEGS.slice(0, HIPS).map((n, i) => plan.way.up(times[n])[0] - under(kind.pelvis[i][0], kind.chest[i][0])), { ankle } = b.size, ground = from - top;
    tracks = { legs: {}, trunk: {}, head: {}, times };
    for (const [name, o] of b.sides) {
      const keys = kind[(o === side) ? 'first' : 'other'], f = b.feet[name], points = [];
      const u = -f.x * s - f.z * c - near, x = f.x * c - f.z * s;   // where the ankle is, from the wall and to the right of the person
      points.push([0, [u, x, f.y + b.vault.y - top, p[name].pitch, p[name].out]]);
      // From the ground: one foot pushes off and stays until then, the other one is already on its way
      if (!plan.air) {
        if (o !== side) points.push([at.catch * 0.3, [min(u, -0.2), x, ground + ankle + 0.02, -0.45, 0.05]]);
        if (keys.kick && top - from > 1.7) { const [ku, kx, kh, kp, ko] = keys.kick; points.push([at.catch * 0.68, [ku, kx * o, ground + kh * more, kp, ko]]); }
      }
      LEGS.forEach((n, i) => {
        const [ku, kx, kh, kp, ko, over = i >= HIPS] = keys[n], height = over ? kh + ankle : hang[i] + kh * (i === 2 ? 1 : 1 + 0.06 * vary[0] * o), free = !over && -height > bare;   // no wall there: the foot hangs
        points.push([times[n], [free ? min(ku, -0.05) + (n === 'catch' ? 0.2 : 0) : ku, kx * o * (over ? 1 : more), max(height, ground + ankle + 0.02), free ? min(kp, -0.4) : kp, ko]]);
      });
      tracks.legs[name] = [0, 1, 2, 3, 4].map(i => track(points.map(([t, k]) => [t, k[i]])));
    }
    const curves = (rows, start) => [0, 1, 2].map(i => track([[0, start[i]], ...TRUNK.map((n, k) => [times[n], rows[k][i] * (i ? side : 1) * (k < 4 && i ? more : 1)])]));
    for (const part of ['pelvis', 'chest']) tracks.trunk[part] = curves(kind[part], [p[part].pitch, wrap(p[part].yaw - yaw), p[part].roll]);
    for (const n of ['pitch', 'roll']) tracks.head[n] = track([[0, 0], ...TRUNK.map((m, k) => [times[m], HEAD[n][k] * (n === 'roll' ? side : 1)])]);
  }
  function make(to, p, b) {
    const { plan, t, y, yaw } = b.vault, { near, top, things } = plan, { ankle } = b.size, s = sin(yaw), c = cos(yaw), { u } = climbAt(plan, t, way);
    copyPose(to, p);
    for (const part of ['eyes', 'hands', 'head']) for (const n in to[part]) to[part][n] = 0;
    for (const part of ['pelvis', 'chest']) { const [pitch, turn, roll] = tracks.trunk[part].map(f => f(t)); to[part].pitch = pitch; to[part].yaw = turn + yaw * (part === 'chest' ? 0.7 : 0.9); to[part].roll = roll; }
    to.head.pitch = tracks.head.pitch(t); to.head.roll = tracks.head.roll(t);
    for (const [name, o] of b.sides) {
      const f = to[name], first = o === plan.side;
      let [ahead, x, up, pitch, out] = tracks.legs[name].map(g => g(t));
      // A boot never goes through the wall or into the top of it: before it is over the edge it stays in front, on its way over it is lifted
      const toe = ahead + TOE * cos(pitch) + ankle * sin(pitch), heel = ahead - HEEL * cos(pitch) + ankle * sin(pitch), low = up + min(TOE * sin(pitch), -HEEL * sin(pitch)) - ankle * cos(pitch);
      const deep = max(toe, heel) + CLEAR;
      if (deep > 0 && low < CLEAR && !(plan.bare < -up)) { const lift = CLEAR * soft(deep / 0.05) - low, back = soft((lift - 0.06) / 0.4); up += lift * soft(deep / 0.05) * (1 - back); ahead -= deep * back; }
      ahead += near - u;
      f.x = x * c - ahead * s; f.z = -x * s - ahead * c; f.y = up + top - y - ankle;
      f.pitch = pitch; f.yaw = yaw - o * 0.16 * min(1, out); f.roll = 0; f.out = out; f.up = 0.35 + 1.4 * soft((up + 0.4) / 0.4); f.down = 0; f.kneel = 0; f.pivot = 0; f.slack = 0.3; f.limb = 0; f.bent = 0;
    }
  }
  return {
    weight(b) { if (!now(b) && on) { on = null; since = 0; rest = 1; } since += b.dt; return now(b) || rest > 0 ? 1 : 0; },
    pose(p, b) {
      if (now(b)) {
        const fresh = on !== b.vault.plan;
        if (fresh) begin(b, p);
        make(mine, p, b);
        if (fresh) { keep(p, mine); for (const side of ['R', 'L']) for (const n of ['x', 'y', 'z', 'pivot']) left[side][n] = 0; }   // the legs begin where they are
        copyPose(p, mine); add(p, exp(-since * IN));
        copyPose(shown, p); rest = 0;
        return;
      }
      if (rest === 1) { keep(shown, p); rest = 0.999; since = 0; }
      const k = exp(-since * OUT);
      add(p, k);
      for (const side of ['R', 'L']) p[side].y = max(p[side].y, 0);
      if (k < 0.01) rest = 0;
    },
    clear() { on = tracks = null; since = 9; rest = 0; }
  };
};

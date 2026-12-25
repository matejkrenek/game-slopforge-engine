// Rolls as somebody else sees them. What the player sees in a roll, how it goes and how long it takes is in roll-front.js and roll-back.js, the body here only follows it, so it may be changed without changing first person.
// Nobody drew the way of the body. A roll says how the trunk turns and folds, how the legs go and when the feet stand, and bake() finds the rest as the ground does it: the lowest part of the back lies on it and does not slip there,
// so the hips rise over the shoulders and the body travels as far as its own back is long.
//   const pose = tumble({ ahead: true = forwards, time: s, tracks of [s, value]:
//     pelvis, chest: rad from upright the way it goes, 2 PI = all the way around, nod = the head on from the chest, the chin goes to the chest in a roll ahead when it grows and in one back when it falls,
//     turn: rad the hips and the shoulders turn to its side, side: rad they fall to it, tip: rad the head is held away from it,
//     high: m the legs or the leap hold the hips over the ground, 0 = they do not, go: m/s while they do, arms: m the hands come closer to the chest, raise: m they go up along it, up: rad the weapon looks up from where the chest looks,
//     R, L: [s, rad of the thigh ahead from the hip, rad of the knee, rad to the side], lift: s the foot leaves the ground, plant: s it is there again, feet: where it stands at the end from under the hips, [x, z], kneel: { R: [[s, 0 to 1]] } the knee is on the ground })
// They are written for a roll over the right shoulder, over the left one it is all in the mirror
import { clamp, mix, soft, track } from './gait.js';

const { sin, cos, atan2, max, min, abs, exp, log, hypot, PI } = Math, TAU = PI * 2, RATE = 120;
// The body in metres as the parts of the puppet have it, x to the right, y up, z back
const SIZE = { chest: [0, 0.232, 0.008], neck: [0, 0.356, -0.029], thigh: 0.111, upper: 0.434, lower: 0.442, ankle: 0.073, eyes: [0, 0.125, -0.095], arms: [0, 0.239, -0.034] };
// The skin of the trunk and the head in its clothes, as few points as find the lowest one in any way it can lie, to 7 mm. [how far it goes with the next part, its place from the joint of the first one, from that of the next one], both = in the middle and on the other side too
const HIPS = [[0, [0.187, 0.002, -0.028], [0.187, -0.213, -0.104]], [0, [0.075, 0.005, 0.11], [0.075, -0.245, 0.05]], [0, [0, -0.099, -0.119], [0, -0.297, -0.194]], [0, [0.025, -0.095, 0.042], [0.025, -0.326, -0.037]], [0, [0.077, -0.057, 0.073], [0.077, -0.296, 0.002]],
  [0.67, [0.065, 0.172, 0.085], [0.065, -0.075, 0.061]], [0.67, [0.136, 0.135, 0.046], [0.136, -0.106, 0.031]], [1, [0, 0, 0], [0.08, 0.197, 0.078]], [1, [0, 0, 0], [0.078, 0, 0.073]], [1, [0, 0, 0], [0.105, 0.28, 0.054]], [1, [0, 0, 0], [0.107, 0.233, 0.067]], [1, [0, 0, 0], [0.225, 0.23, 0.01]]];
const HEAD = [[0.01, 0.249, -0.003], [0.01, 0.149, -0.221], [0.007, 0.193, 0.064], [0.005, 0.244, -0.099], [0.036, 0.231, 0.025], [0.045, 0.238, -0.081], [0.045, 0.144, -0.213], [0.01, 0.134, 0.073], [0.003, 0.255, -0.041], [0.059, 0.23, -0.012], [0.013, 0.214, 0.053]];

const turned = ([x, y, z], { pitch, yaw, roll }) => {   // as Euler YXZ
  const a = x * cos(roll) - y * sin(roll), b = x * sin(roll) + y * cos(roll), h = b * cos(pitch) - z * sin(pitch), d = b * sin(pitch) + z * cos(pitch);
  return [a * cos(yaw) + d * sin(yaw), h, d * cos(yaw) - a * sin(yaw)];
};
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
// How the arms hang from the eyes, somebody who stands is `still`
const armsOf = (chest, head) => { const a = turned(SIZE.arms, chest), n = turned(SIZE.neck, chest), e = turned(SIZE.eyes, head); return [0, 1, 2].map(i => a[i] - n[i] - e[i]); };
const still = armsOf({ pitch: -0.27, yaw: 0, roll: 0 }, { pitch: 0, yaw: 0, roll: 0 });

const KEYS = ['speed', 'ex', 'ey', 'ez', 'pp', 'py', 'pr', 'cp', 'cy', 'cr', 'hp', 'hy', 'hr', 'close', 'raise', 'up', 'lies', 'Rx', 'Ry', 'Rz', 'Rb', 'Rk', 'Lx', 'Ly', 'Lz', 'Lb', 'Lk'], WIDE = KEYS.length, K = Object.fromEntries(KEYS.map((k, i) => [k, i]));
function bake(roll) {
  const d = roll.ahead ? -1 : 1, one = k => track(roll[k] ?? [[0, 0]]), c = Object.fromEntries(['pelvis', 'chest', 'nod', 'turn', 'side', 'tip', 'high', 'go', 'arms', 'raise', 'up'].map(k => [k, one(k)])), n = Math.ceil(roll.time * RATE), out = [];
  for (const s of ['R', 'L']) { c[s] = [1, 2, 3].map(i => track(roll[s].map(k => [k[0], k[i]]))); c['kneel' + s] = track(roll.kneel?.[s] ?? [[0, 0]]); }
  let z = 0, was = null;
  for (let i = 0; i <= n; i++) {
    const t = i / RATE, turn = c.turn(t), side = c.side(t), pelvis = { pitch: d * c.pelvis(t), yaw: -turn, roll: -side * 0.5 }, chest = { pitch: d * c.chest(t), yaw: -turn * 0.6, roll: -side }, head = { pitch: chest.pitch + d * c.nod(t), yaw: -turn * 0.3, roll: c.tip(t) - side };
    const shoulders = turned(SIZE.chest, pelvis), neck = add(shoulders, turned(SIZE.neck, chest)), at = [];
    for (const q of [1, -1]) {
      for (const [k, [ax, ay, az], [bx, by, bz]] of HIPS) { const b = add(shoulders, turned([q * bx, by, bz], chest)); if (k < 1) { const a = turned([q * ax, ay, az], pelvis); at.push([mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)]); } else at.push(b); }
      for (const [x, y, h] of HEAD) at.push(add(neck, turned([q * x, y, h], head)));
    }
    // The lowest points carry it, several near each other share it
    const sharp = 90; let low = Infinity, all = 0, gone = 0;
    for (const p of at) low = min(low, p[1]);
    const heavy = at.map(p => exp((low - p[1]) * sharp));
    for (const h of heavy) all += h;
    const lies = -low, high = c.high(t), on = soft((lies - high + 0.03) / 0.03), y = max(high, lies);
    if (was) { at.forEach((p, k) => { gone -= (p[2] - was[k][2]) * heavy[k]; }); z += mix(d * c.go(t) / RATE, gone / all, on); }
    was = at;
    out.push({ t, on, turns: { pelvis, chest, head }, hips: [0, y, z], eyes: add([0, y, z], add(neck, turned(SIZE.eyes, head))), middle: z + (shoulders[2] + turned([0, 0.22, 0], chest)[2]) * 0.6 + neck[2] * 0.1 });
  }
  // The person goes with the middle of the trunk, evenly, and is under the eyes at both ends
  const first = out[0], last = out[n], M = Math.round(0.07 * RATE), at = i => out[clamp(i, 0, n)].middle, way = out.map((o, i) => { let sum = 0; for (let k = -M; k <= M; k++) sum += at(i + k); const u = soft(i / n); return sum / (2 * M + 1) + mix(first.eyes[2] - first.middle, last.eyes[2] - last.middle, u); });
  const data = new Float32Array((n + 1) * WIDE);
  out.forEach((o, i) => {
    const { t, turns: { pelvis, chest, head }, eyes, hips } = o, row = i * WIDE, set = (k, v) => { data[row + K[k]] = v; };
    set('speed', d * (way[min(n, i + 1)] - way[max(0, i - 1)]) * RATE / 2);
    set('ex', eyes[0]); set('ey', eyes[1]); set('ez', eyes[2] - way[i]); set('close', c.arms(t)); set('raise', c.raise(t)); set('up', c.up(t)); set('lies', o.on);
    for (const [k, part] of [['p', pelvis], ['c', chest], ['h', head]]) { set(k + 'p', part.pitch); set(k + 'y', part.yaw); set(k + 'r', part.roll); }
    for (const [s, q] of [['R', 1], ['L', -1]]) {
      const [thigh, knee, wide] = c[s].map(f => f(t)), a = add(hips, add(turned([q * SIZE.thigh, 0, 0], pelvis), turned([q * sin(wide) * (SIZE.upper + SIZE.lower * cos(knee)), (-cos(thigh) * SIZE.upper - cos(thigh - knee) * SIZE.lower) * cos(wide), (-sin(thigh) * SIZE.upper - sin(thigh - knee) * SIZE.lower) * cos(wide)], pelvis)));
      const on = soft((t - roll.plant[s] + 0.12) / 0.12), [fx, fz] = roll.feet[s], end = [fx, SIZE.ankle, last.hips[2] + fz];
      a[1] = max(a[1], roll.ahead ? 0.11 + 0.05 * c['kneel' + s](t) : mix(SIZE.ankle, 0.18, soft((t - roll.plant[s] + 0.4) / 0.1)));   // the sole there, or the toes that hang down
      set(s + 'x', mix(a[0], end[0], on)); set(s + 'y', mix(a[1], end[1], on)); set(s + 'z', mix(a[2], end[2], on) - way[i]); set(s + 'b', wide); set(s + 'k', c['kneel' + s](t));
    }
  });
  return { data, n };
}

const HOLDS = [0, 0.02, -0.5], MUZZLE = [0, 0.1, -0.68], LONG = [0, 0.08, -0.98], SOFT = 0.06;   // m from the middle of the shoulders to the hands, to the end of a pistol and to that of a long weapon
const OFF = 0.12, HEEL = 1;   // s a foot takes from standing into the air, rad the heel is up when it lands on the ball
const now = {}, chest = { pitch: 0, yaw: 0, roll: 0 }, head = { ...chest };
export function tumble(roll) {
  const { ahead = false, time, rate = 1, aims, plant } = roll, d = ahead ? -1 : 1, settled = min(plant.R, plant.L) + (ahead ? 0.14 : 0.2);   // s when the arms are as in standing again
  let made = null;
  const sample = t => {
    const { data, n } = made ??= bake(roll), f = clamp(t * RATE, 0, n), i = min(n - 1, f | 0), k = f - i, a = i * WIDE;
    for (let j = 0; j < WIDE; j++) now[KEYS[j]] = data[a + j] + (data[a + j + WIDE] - data[a + j]) * k;
    return now;
  };
  const pose = (p, b, s) => {
    const t = s.t * rate, o = sample(t), q = s.side, k = soft(t / 0.1) * soft((time - t) / 0.18), { ankle } = b.size, more = 1 + 0.15 * s.vary[1];
    const front = s.yaw, over = abs(o.cp) > PI ? d * TAU : 0, c = cos(front), n = sin(front);
    // p is as the moves under this one left it, near its beginning and its end that is mixed in, so all the angles are the shorter way from upright there
    const put = (part, pitch, yaw, side) => { part.pitch = mix(part.pitch, pitch - over, k); part.yaw = mix(part.yaw, front + yaw * q * more, k); part.roll = mix(part.roll, side * q * more, k); };
    put(p.pelvis, o.pp, o.py, o.pr); put(p.chest, o.cp, o.cy, o.cr);
    p.head.pitch = mix(p.head.pitch, o.hp - over - b.pitch, k); p.head.yaw = mix(p.head.yaw, front + o.hy * q * more, k); p.head.roll = mix(p.head.roll, o.hr * q * more, k);
    // Down behind a thing the feet reach for the ground first, the hips are that much higher
    const reaches = s.clock && !ahead ? 0.3 * soft((t - roll.over[1] + 0.06) / 0.2) * soft((time - t) / 0.3) : 0, ex = o.ex * q, ey = o.ey + reaches;
    p.eyes.x = mix(p.eyes.x, ex * c + o.ez * n - b.look.x, k); p.eyes.y = mix(p.eyes.y, ey - b.look.y, k); p.eyes.z = mix(p.eyes.z, o.ez * c - ex * n - b.look.z, k);
    // The hands stay before the chest wherever it is, and with the weapon up they are level
    const level = aims ? soft((t - aims[0] + 0.12) / 0.14) * soft((aims[1] + 0.06 - t) / 0.12) : 0, h = p.hands, held = k * (1 - level), rises = soft((abs(o.cp) - 3.6) / (ahead ? 1.8 : 2.4)), calm = soft((settled - t) / 0.16);   // on the way up the weapon comes back to the target sooner than the chest does
    h.pitch = ((o.cp - over + 0.27) * (1 - rises) + o.up * calm) * held; h.yaw = p.chest.yaw * held; h.roll = p.chest.roll * held * (1 - rises);
    chest.pitch = p.chest.pitch; chest.yaw = p.chest.yaw; chest.roll = p.chest.roll; head.pitch = o.hp - over; head.yaw = p.head.yaw; head.roll = p.head.roll;
    const close = o.close * calm, raise = o.raise * calm, hang = armsOf(chest, head), under = ([x, y, z]) => 0.08 - ey - hang[1] - turned([x, y + raise, z + close], h)[1], softly = deep => deep > SOFT ? deep : deep > -SOFT ? (deep + SOFT) ** 2 / 4 / SOFT : 0;
    // Neither the hands nor the weapon go into the ground. A long one looks away from it first, so that the arms do not have to lift all of it
    const long = b.rifle && ahead;   // back they would go through the chest for it
    if (long) { const flat = cos(h.pitch); h.pitch += Math.sign(flat) * soft(abs(flat) / 0.5) * min(0.7, softly(under(LONG))) * held; }
    const lift = softly(max(under(HOLDS), under(long ? LONG : MUZZLE))), off = turned([hang[0] - still[0], hang[1] - still[1] + raise, hang[2] - still[2] + close], h);
    h.x = off[0] * held; h.y = (off[1] + lift) * held; h.z = off[2] * held;
    if (s.legs?.n !== s.n) s.legs = { n: s.n, ...roll.lift };   // stays with this figure
    for (const [side, a] of b.sides) {
      const own = q > 0 ? side : side === 'R' ? 'L' : 'R', f = p[side], near = b.hips.z * c + b.hips.x * n - b.feet[side].z * c - b.feet[side].x * n;
      if (!ahead && t < s.legs[own] && t > 0.04 && near < 0.34 * soft((0.8 - b.hips.y) / 0.5)) s.legs[own] = t;   // the hips come down where it stands, so it goes sooner
      const lift = soft((t - s.legs[own]) / OFF), ends = soft((time - t) / 0.18), at = plant[own];
      f.slack = 0.7;   // the feet stay where they stand while the body leaves them and comes over them again
      if (lift <= 0) { f.down = 1; if (ahead) f.pitch = mix(f.pitch, -0.9 * soft(t / s.legs[own]), k); continue; }
      const on = soft((t - at + 0.12) / 0.12), w = lift * ends, x = o[own + 'x'] * q, y = o[own + 'y'] + reaches * (1 - on), z = o[own + 'z'], wx = x * c + z * n, wz = z * c - x * n;
      f.x = mix(f.x, wx, w); f.z = mix(f.z, wz, w); f.y = mix(f.y, y - ankle, w);
      // The knee is bent to the front of the leg, wherever that looks when the body is upside down
      const hx = b.hips.x + a * SIZE.thigh * cos(p.pelvis.yaw), dz = (wz - b.hips.z) * c + (wx - hx) * n, dy = y - b.hips.y, far = hypot(dy, dz) || 1, rise = -dz / far * w, before = mix(1, -dy / far, w);
      f.yaw = mix(f.yaw, front - a * 0.12, w); const wide = mix(f.out, o[own + 'b'], w), sw = sin(wide), cw = cos(wide), flat = max(0.02, hypot(sw, cw * before)); f.up = cw * rise / flat; f.out = atan2(sw, cw * before);
      f.pivot = mix(1, on, w); f.limb = w * (1 - on) * soft((y - 0.12) / 0.14); f.flex = mix(-0.45, ahead ? 0.1 : 0.35, soft((t - at + 0.35) / 0.2)); f.pitch = mix(f.pitch, (ahead ? 0.25 : -HEEL) * on * (1 - soft((t - at) / (ahead ? 0.08 : 0.24))), w); f.pitch = mix(f.pitch, -1.05, o[own + 'k'] * w * (1 - on)); f.roll *= 1 - w; f.kneel = mix(f.kneel, o[own + 'k'], w); f.turns = 0;
      f.down = t >= at ? 1 : 0;
    }
  };
  return { pose, sample };
}

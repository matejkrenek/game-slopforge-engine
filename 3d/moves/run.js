// Running and sprinting as a trained soldier does it with a weapon in both hands: long quick steps, the body leans from the ankles, hips turn and drop only a little (more looks like a duck), the shoulders turn against them and roll,
// the head nods a moment after every landing and the weapon in front of the chest goes with the shoulders. Joint angles are those of people at 5 to 6 m/s: the knee gives way to 40 degrees under the weight, folds to 108 behind the body and comes high in front,
// the foot lands under a bent knee and is already on its way back. To the sides the hips turn where it goes and the chest keeps looking ahead, backwards the steps are short and on the balls of the feet
import { clamp, cycle, loop, mix, soft } from './gait.js';

const { sin, cos, atan2, abs, min, exp, hypot, PI } = Math;
const TRAVEL = 0.9, MOST = 0.38, FORE = 0.4, HEEL = 0.055, BALL = 0.135, ANKLE = 0.073;   // m a foot stays under the body, the largest part of two steps it does so, which part of it is in front of the hips
// Swing of a leg from the moment it leaves the ground (0) to the landing (1): where the ankle is in front of the hip and how high, m, and the pitch of the foot
const SWING = [[0, -0.424, 0.152, -0.95], [0.11, -0.47, 0.235, -1.25], [0.25, -0.365, 0.4, -1.45], [0.42, -0.14, 0.4, -1.15], [0.6, 0.17, 0.275, -0.5], [0.76, 0.4, 0.2, 0.02], [0.89, 0.455, 0.135, 0.2], [1, 0.36, 0.0735, 0.08]]
  // As the pose wants it: the flat foot and the height of its lowest point
  .map(([k, ahead, high, a]) => { const d = a > 0 ? HEEL : -BALL; return [k, ahead + d + ANKLE * sin(a) - d * cos(a), high - ANKLE * cos(a) - d * sin(a), a]; });
// The rest of the loop is only there for the right slopes at both ends
const curve = (i, before, after) => { const f = loop([[0, 0], ...SWING.map(s => [0.1 + s[0] * 0.8, s[i]])].map((x, n) => n ? x : [0, before]).concat([[0.96, after]])); return k => f(0.1 + clamp(k, 0, 0.9999) * 0.8); };
const AHEAD = curve(1, -0.3, 0.2), HIGH = curve(2, 0, 0), PITCH = curve(3, -0.6, 0);
const wrap = a => a - Math.round(a / (2 * PI)) * 2 * PI;

export const run = () => {
  let x = 0, z = -1, back = false, rear = 0, hips = 0.1, on = false;   // where it goes, smoothly, 1 = backwards, where the hips are
  return {
    weight: b => { const k = b.moving * b.haste; if (k <= 0) on = false; return k; },
    clear() { on = false; },
    pose(p, b) {
      const { phase, dt, own } = b;
      if (!on) { on = true; x = b.gx; z = b.gz; back = z > 0.35; rear = +back; hips = b.hips.z; }
      const quick = 1 - exp(-dt * 11);
      x += (b.gx - x) * quick; z += (b.gz - z) * quick; hips += (b.hips.z - hips) * (1 - exp(-dt * 8));
      back = z > (back ? 0.05 : 0.35);
      rear += (back - rear) * quick;
      // Legs and hips look where it goes, or away from there
      const way = hypot(x, z) > 0.1 ? (back ? atan2(x, z) : atan2(-x, -z)) : 0, turned = clamp(way * 0.62, -0.95, 0.95), sharp = 1 - 0.45 * rear;
      const other = b.own ? 0 : 1, calm = 1 - 0.6 * b.aim, bends = min(1, hypot(b.gx - x, b.gz - z)), full = clamp((b.speed - 2.4) / 3, 0, 1), middle = 0.8, beat = cos(phase - middle), bounce = cos(2 * (phase - middle)), swing = cos(phase + 0.35);   // middle = the phase when a foot is right under the body, other = seen by somebody else: the player looking down on the own body has calmer shoulders
      const lean = mix(-0.13, -0.24, full) * mix(1, 0.25, rear) * mix(1, 0.6, min(1, abs(way)));
      p.eyes.x = beat * 0.006; p.eyes.y = -0.045 - bounce * mix(0.018, 0.034, full); p.eyes.z = lean * 0.7;
      p.pelvis.pitch = lean - 0.02 - bounce * 0.025; p.pelvis.yaw = turned + swing * 0.08 * sharp; p.pelvis.roll = beat * 0.03;
      p.chest.pitch = lean - 0.07 - bounce * 0.035 + b.pitch * 0.25; p.chest.yaw = turned * 0.22 - cos(phase + 0.1) * mix(0.085, 0.15 * calm, other) * sharp; p.chest.roll = other ? -cos(phase - 0.45) * 0.04 * calm : -beat * 0.016;
      if (other) { p.head.pitch = cos(2 * (phase - middle) - 0.7) * 0.035 * calm; p.head.roll = beat * 0.022; p.head.yaw = -cos(phase - 0.3) * 0.03 * calm; } else { p.head.pitch = bounce * 0.02; p.head.roll = beat * 0.015; }
      // The weapon goes with the chest, a little later. Lowered in a hurry it is closer to the body
      const free = 1 - b.aim, near = b.carry * free, late = cos(phase - 0.35);
      p.hands.x = late * 0.032 * free; p.hands.y = -0.15 * near + cos(2 * (phase - middle) - 0.6) * -0.022 * free;
      p.hands.yaw = p.chest.yaw * 0.5 * free; p.hands.roll = -late * 0.05 * free; p.hands.pitch = bounce * 0.02 * free;
      // Both forearms come to a pistol from the sides, so it is a little away from the chest and lies over to the left. Any closer and the left wrist would break
      const short = near * (1 - min(1, b.blade / 0.15));
      p.hands.x -= 0.03 * short; p.hands.y -= 0.07 * short; p.hands.z -= 0.13 * short; p.hands.pitch += 0.15 * short; p.hands.yaw -= 0.06 * short; p.hands.roll += 0.45 * short;
      const travel = min(TRAVEL, 2 * b.long * MOST), stance = travel / (2 * b.long), size = travel / TRAVEL, low = mix(0.62, 1, full) * mix(1, 0.5, rear);
      for (const [side, o] of b.sides) {
        const f = p[side], u = cycle(phase, o), down = u < stance, k = down ? u / stance : (u - stance) / (1 - stance);
        let far, high = 0, pitch;
        if (down) { far = (FORE - k) * travel; pitch = k < 0.18 ? 0.08 * (1 - k / 0.18) : -0.95 * soft((k - 0.42) / 0.85) / soft(0.58 / 0.85); }
        else { far = AHEAD(k) * size; high = HIGH(k) * low; pitch = PITCH(k) * mix(low, 1, k < 0.2 ? 1 - k * 5 : k > 0.8 ? k * 5 - 4 : 0); }
        // Backwards the same foot goes the other way, lands on its ball and hardly leaves the ground
        if (rear > 0) { far = mix(far, down ? (0.62 - k) * travel : mix(-0.38, 0.62, soft(k)) * travel, rear); pitch = mix(pitch, down ? -0.4 * (1 - soft(k * 2.5)) : mix(0.15, -0.4, soft(k)) - sin(PI * k) * 0.35, rear); high = mix(high, down ? 0 : sin(PI * k) * 0.13, rear); }
        // The narrower the quicker, one foot nearly in front of the other
        const wide = o * (mix(0.1, 0.055, full) + (0.035 * min(1, abs(turned)) + 0.07 * bends) * other), s = sin(way), c = cos(way);
        f.x = wide * c + x * far; f.z = hips - wide * s + z * far; f.y = high;
        f.pitch = pitch; f.roll = down ? 0 : o * 0.1 * sin(PI * k); f.yaw = wrap(way) * 0.92 - o * 0.03;
        f.out = 0.03 + o * (turned + wrap(f.yaw - turned) / 2 - way) * other;   // the knee goes the way of the foot, also when the hips are not turned as far
        f.down = down ? 1 : 0; f.slack = 0.16;
      }
    }
  };
};

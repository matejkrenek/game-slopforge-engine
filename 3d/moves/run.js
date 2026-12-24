// Running with a weapon
import { cycle, mix, soft } from './gait.js';

const { sin, cos, PI } = Math, STANCE = 0.4;
export const run = () => ({
  weight: b => b.moving * b.haste,
  pose(p, b) {
    const { phase, gx, gz, long } = b, swing = cos(phase);
    p.pelvis.pitch = -0.12; p.pelvis.yaw = -swing * 0.1; p.pelvis.roll = swing * 0.03;
    p.chest.pitch = -0.38 + b.pitch * 0.3; p.chest.yaw = swing * 0.02;
    for (const [side, o] of b.sides) {
      const f = p[side], u = cycle(phase, o), on = u < STANCE, k = on ? u / STANCE : (u - STANCE) / (1 - STANCE), far = long * STANCE * 2 * (on ? 0.5 - k : soft(k) - 0.5);
      f.x = o * 0.08 + gx * far; f.z = 0.1 + gz * far; f.y = on ? 0 : sin(PI * k) * 0.32;
      f.pitch = on ? k > 0.6 ? -(k - 0.6) * 1.5 : 0 : mix(-0.6, 0.25, soft(k)) - sin(PI * k) * 0.3;
      f.yaw = -o * 0.12; f.down = on ? 1 : 0; f.slack = 0.3;
    }
  }
});

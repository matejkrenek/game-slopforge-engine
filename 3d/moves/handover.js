// From one move over into another one without a jump: what was between them at that moment is kept and added less and less.
//   const { left, keep, add } = createHandover();  keep(a, b) = how far the pose a is from b now;  add(p, k) = puts the share k of it onto p;  left = that difference, a move may take something out of it
import { createPose } from './pose.js';

const HELD = ['eyes', 'pelvis', 'chest', 'head', 'hands', 'R', 'L'], LEG = ['x', 'y', 'z', 'pitch', 'yaw', 'roll', 'out', 'up', 'kneel', 'pivot'], PART = ['x', 'y', 'z', 'pitch', 'yaw', 'roll'];
const { round, PI } = Math, wrap = a => a - round(a / (2 * PI)) * 2 * PI;

export function createHandover() {
  const left = createPose();
  return {
    left,
    keep(a, b) { for (const part of HELD) for (const n of 'pivot' in a[part] ? LEG : PART) if (n in left[part]) left[part][n] = n === 'yaw' ? wrap(a[part][n] - b[part][n]) : a[part][n] - b[part][n]; },
    add(p, k) { for (const part of HELD) for (const n of 'pivot' in p[part] ? LEG : PART) if (n in left[part]) p[part][n] += left[part][n] * k; }
  };
}

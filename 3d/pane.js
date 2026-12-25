// Whether somebody goes through a pane of glass right now. Only numbers, no three.js, runs in Node
//   throughPane(box, { x, y, z, vx, vz, height, yaw, kicks }, dt)   { x, z: which way, speed } or null. box = { min, max }, thin along x or z, y = of the feet, kicks = a foot or an arm hits right now
export const PANE = { least: 3.6, near: 0.3, kick: 1.05 };   // m/s straight into it that break it: a run, a jump, a slide and a dodge, not a walk. m from the middle of the body to it, the same for a kick
const { min, max, abs, sin, cos } = Math;

export function throughPane({ min: a, max: b }, { x, y, z, vx, vz, height, yaw = 0, kicks = false }, dt) {
  if (b.y < y + 0.13 || a.y > y + height) return null;
  const alongX = b.x - a.x > b.z - a.z, d = alongX ? (a.z + b.z) / 2 - z : (a.x + b.x) / 2 - x, side = d < 0 ? -1 : 1;
  if (abs(d) > 1.6 || (alongX ? x < a.x - 0.2 || x > b.x + 0.2 : z < a.z - 0.2 || z > b.z + 0.2)) return null;
  const v = (alongX ? vz : vx) * side;
  if (v > PANE.least && abs(d) < PANE.near + v * max(dt, 1 / 60) * 1.6) return alongX ? { x: vx / v * 0.5, z: side, speed: v } : { x: side, z: vz / v * 0.5, speed: v };
  if (kicks && abs(d) < PANE.kick && (alongX ? -cos(yaw) : -sin(yaw)) * side > 0.6) return alongX ? { x: 0, z: side, speed: 4 } : { x: side, z: 0, speed: 4 };
  return null;
}

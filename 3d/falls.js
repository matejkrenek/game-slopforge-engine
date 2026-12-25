// Falls of somebody who stays alive: down to the ground and up again on their own. Only numbers, no three.js, runs in Node. person.js moves the eyes by it, moves/floor.js the body, puppet.js both for a figure without a person.
//   person.knock(vx, vz, seed);  fallAt('back', t, to) -> { eye: m of the eyes over the feet, back: m they are behind them, pitch, roll: what the head of the player does }
// A fall = { time: s until it stands, ground: s when the body hits the ground, up: s when it begins to get up, over: m it goes forward over its feet meanwhile, eye, back, pitch, roll: [[s, value], ...] }. The one who jumps into it is up sooner than the one who was knocked over
import { track } from './moves/gait.js';

export const FALLS = {
  // Both legs into somebody out of a jump (kick-drop of strikes.js) and down on the back. How high it flies comes from the jump
  drop: {
    time: 1.7, ground: 0.76, up: 0.98, over: 0.32,
    eye: [[0, 1.62], [0.1, 1.5], [0.2, 1.34], [0.32, 1.1], [0.45, 0.95], [0.6, 0.68], [0.76, 0.4], [0.95, 0.42], [1.18, 0.78], [1.38, 1.06], [1.7, 1.62]],
    back: [[0, 0], [0.1, -0.05], [0.32, 0.36], [0.6, 0.52], [0.95, 0.55], [1.18, 0.12], [1.38, -0.16], [1.7, 0]],
    pitch: [[0, 0], [0.1, -0.05], [0.32, 0.05], [0.62, 0.22], [0.8, 0.02], [1.2, -0.06], [1.7, 0]], roll: [[0, 0], [0.32, 0.12], [0.76, 0.2], [0.98, 0.1], [1.4, -0.05], [1.7, 0]]
  },
  // Knocked over: the feet go away, down on the back
  back: {
    time: 2.5, ground: 0.46, up: 1.5, over: 0.32,
    eye: [[0, 1.62], [0.12, 1.56], [0.3, 1.04], [0.46, 0.44], [0.58, 0.36], [0.8, 0.4], [1.5, 0.42], [1.68, 0.52], [1.92, 0.78], [2.14, 1.06], [2.5, 1.62]],
    back: [[0, 0], [0.12, 0.02], [0.3, 0.32], [0.46, 0.56], [1.5, 0.56], [1.92, 0.12], [2.14, -0.16], [2.5, 0]],
    pitch: [[0, 0], [0.1, -0.12], [0.36, 0.34], [0.52, 0.4], [0.9, 0.04], [1.5, 0], [1.92, -0.06], [2.5, 0]], roll: [[0, 0], [0.3, 0.12], [0.5, 0.26], [1.1, 0.12], [1.7, 0.16], [2.1, -0.06], [2.5, 0]]
  },
  // Struck from behind: over the toes onto the hands and the chest
  front: {
    time: 2.5, ground: 0.5, up: 1.4, over: 0.12,
    eye: [[0, 1.62], [0.14, 1.52], [0.34, 0.9], [0.5, 0.34], [0.62, 0.3], [0.9, 0.36], [1.4, 0.38], [1.68, 0.62], [1.95, 0.92], [2.15, 1.16], [2.5, 1.62]],
    back: [[0, 0], [0.14, -0.08], [0.34, -0.44], [0.5, -0.62], [1.4, -0.6], [1.68, -0.5], [1.95, -0.3], [2.5, 0]],
    pitch: [[0, 0], [0.12, 0.1], [0.38, -0.34], [0.56, -0.3], [0.95, 0.02], [1.4, 0], [1.7, -0.12], [2.5, 0]], roll: [[0, 0], [0.34, 0.1], [0.55, 0.22], [1.1, 0.06], [1.7, -0.1], [2.5, 0]]
  }
};
const READY = Object.fromEntries(Object.entries(FALLS).map(([n, f]) => [n, Object.fromEntries(['eye', 'back', 'pitch', 'roll'].map(k => [k, track(f[k])]))]));
export function fallAt(name, t, to = {}) { const f = READY[name]; for (const k in f) to[k] = f[k](t); return to; }
// Which way somebody falls who faces `yaw` and is thrown at vx, vz
export const fallOf = (yaw, vx, vz) => -vx * Math.sin(yaw) - vz * Math.cos(yaw) > 0.35 * Math.hypot(vx, vz) ? 'front' : 'back';

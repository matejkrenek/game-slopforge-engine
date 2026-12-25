// Plays a list of actions on a weapon and keeps every moment of it, so that it can be shown forwards, backwards and as slowly as needed.
// demo = { set, length (s), script: [[time, action, ...arguments], ...] }, action is a function of the weapon. 'insert' takes a number of rounds
import { createWeapon } from './make.js';
import { STEP } from './pistol.js';
import { poseOf } from './pose.js';

// Copy of the state, the magazine too
export function snapshot(s) {
  const m = s.magazine;
  const copy = structuredClone({ ...s, magazine: m && { ...m, mag: { state: m.mag.state } } });
  return copy;
}

export function record(spec, demo) {
  const weapon = createWeapon(spec, { random: () => 0.5 }).set(demo.set), events = [], frames = [];
  weapon.on(({ magazine, ...e }) => events.push(e));
  const script = [...demo.script].sort((a, b) => a[0] - b[0]);
  const count = Math.round(demo.length / STEP), every = 4;   // a picture each 0.5 ms
  for (let i = 0, next = 0; i <= count; i++) {
    while (next < script.length && script[next][0] <= i * STEP + 1e-9) {
      const [, action, ...args] = script[next++];
      if (action === 'insert') weapon.insert(weapon.magazine(args[0])); else weapon[action](...args);
    }
    if (i % every === 0) frames.push(snapshot(weapon.state));
    weapon.update(STEP);
  }
  const step = STEP * every;
  return {
    events, frames, step, length: (frames.length - 1) * step,
    state: t => frames[Math.max(0, Math.min(frames.length - 1, Math.round(t / step)))],
    pose(t) { return poseOf(spec, this.state(t)); }
  };
}

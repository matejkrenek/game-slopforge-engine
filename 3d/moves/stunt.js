// Rolls and flips of stunts.js by the whole body: how much of one there is, where its middle is and how it goes around. What the trunk and the legs do in it is in its own file, pose(p, b, s) of the kind.
// b.stunt = the state of 3d/stunts.js as seen from the figure. When it ends, what is left of it fades into the moves under it
import { wholeOf } from '../stunts.js';
import { createCrash } from './crash.js';
import { soft } from './gait.js';

const { PI, min, round } = Math, wrap = a => a - round(a / (2 * PI)) * 2 * PI, IN = 0.07, OUT = 0.16;

export const stunt = () => {
  let now = null, n = 0, w = 0;
  const crash = createCrash(), turn = { pitch: 0, yaw: 0, roll: 0 }, last = {};
  return {
    clear() { now = null; w = n = 0; },
    weight(b) {
      const s = b.stunt;
      if (s) { if (s.n !== n) { n = s.n; w = min(w, 0.3); } now = Object.assign(last, s); w = min(1, w + b.dt / IN); }
      else if (now) { w -= b.dt / OUT; if (w <= 0) { w = 0; now = null; } }
      return soft(w);
    },
    pose(p, b) {
      const s = now, { kind } = s, W = p.whole, seen = kind.seen && !b.own;   // somebody else rolls as the ground makes the body go, see tumble.js
      if (s.fails && s.off) crash(p, b, s); else if (seen) kind.seen(p, b, s); else kind.pose(p, b, s);
      wholeOf(s, turn);
      W.pitch = wrap(turn.pitch); W.yaw = wrap(turn.yaw); W.roll = wrap(turn.roll); W.axis = s.yaw;
      W.x = W.z = 0; W.y = s.middle; W.own = b.stunt && !kind.placed && !seen ? s.loose : 0; W.rest = !s.fails ? kind.rest?.(s) ?? 0 : s.landed < 0 ? 0 : s.fails === 'over' ? soft(s.landed / 0.1) : soft(s.landed / s.downs * 2 - 1);
    }
  };
};

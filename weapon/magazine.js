// A magazine: rounds one on another over a spring. Plain data in `state`, so it can be saved, and functions for filling it by hand.
// The last item of rounds is the top one. A round is { id, kind: 'live' | 'case' }
import { createBus } from './events.js';

let made = 0;
export const makeRound = () => ({ id: ++made, kind: 'live' });
const DEEP = 0.85;   // how far a round must be pressed to fit under the lips

// spec = spec.magazine of the weapon, room = how many rounds fit in, more than `spec.rounds` are only counted, its model does not show them. bus and clock are shared with the weapon, so that its journal knows about the magazine too
export function createMagazine(spec, { rounds = 0, room = spec.rounds, bus = createBus(), clock = () => 0 } = {}) {
  const say = (name, data) => bus.emit(name, { t: clock(), ...data });
  const state = {
    rounds: Array.from({ length: Math.min(rounds, room) }, makeRound),
    rise: 0,        // the column is this much of one round lower than it will be, 0 = at rest
    hand: null      // the round being pressed in: { round, press: 0 to 1, tuck: 0 to 1 }
  };
  let slips = 0;
  const load = () => Math.min(1, (state.rounds.length + 1) / room);   // the spring is stiffer with every round
  return {
    state, spec,
    get count() { return state.rounds.length; },
    get full() { return state.rounds.length >= room; },
    get load() { return load(); },
    offer(round = makeRound()) {
      if (state.hand) return false;
      if (state.rounds.length >= room) { say('refused', { what: 'round', why: 'full' }); return false; }
      state.hand = { round, press: 0, tuck: 0 };
      say('round-offer', { count: state.rounds.length });
      return true;
    },
    // Down on the follower, 0 to 1. speed in mm/s only for the event
    press(depth, speed = 0) {
      const h = state.hand;
      if (!h) return;
      const before = h.press;
      h.press = Math.min(1, Math.max(h.tuck > 0 ? DEEP : 0, depth));
      if (before < DEEP && h.press >= DEEP) say('round-press', { count: state.rounds.length, speed, force: load() });
    },
    // Backwards under the lips, 0 to 1. Works only while the round is pressed down
    tuck(way, speed = 0) {
      const h = state.hand;
      if (!h || h.press < DEEP) return;
      h.tuck = Math.min(1, Math.max(0, way));
      if (h.tuck < 1) return;
      const force = load();
      state.rounds.push(h.round);
      state.hand = null;
      say('round-in', { count: state.rounds.length, full: state.rounds.length >= room, speed, force, precision: 1 / (1 + slips) });
      slips = 0;
    },
    // The thumb is gone. A round that is not under the lips jumps out, it is returned
    let() {
      const h = state.hand;
      if (!h) return null;
      state.hand = null;
      if (h.press > 0.1) { slips++; say('round-slip', { count: state.rounds.length, force: h.press * load() }); }
      return h.round;
    },
    // Pushes the top round out
    take() {
      if (state.hand || !state.rounds.length) return null;
      const round = state.rounds.pop();
      state.rise = 1;
      say('round-out', { round, count: state.rounds.length, force: load(), precision: 1 });
      return round;
    }
  };
}

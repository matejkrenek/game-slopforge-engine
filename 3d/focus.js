// Slow motion that has to be earned: a bar that fills up, and time that then runs slower for a moment, less for the one who earned it. Only numbers, runs in Node
//   const focus = createFocus(); focus.add(0.2); if (focus.full) focus.start('me', now);
//   const { world, me, foe } = focus.at(now);   in every picture: how fast the time runs for the world and for both, 1 = as usual. `now` is any clock in real seconds
// Two games that share a clock, such as `room.time()`, give start() the same moment and have the same time all the way.
// How a stage uses it: loop.speed = world, stage.pace = me / world. Who looks around by a mouse stays quick by itself, sights come up as quickly as usual with person.sharp = 1 / me
const { max, min } = Math, soft = x => x * x * (3 - 2 * x);

// into, holds, out = s it slows down, stays and comes back. world = how fast everything runs then, own = the one who started it
export function createFocus({ begins = 0, into = 0.12, holds = 0.95, out = 0.35, world = 0.28, own = 0.55 } = {}) {
  const lasts = into + holds + out;
  let energy = begins, run = null;   // { who, from }
  const focus = {
    lasts,
    get energy() { return energy; },   // 0 to 1
    get full() { return energy >= 1; },
    get who() { return run?.who ?? null; },   // 'me', 'foe' or null
    get left() { return run ? 1 - run.gone : 0; },   // of the one that goes on, 1 to 0
    // Returns how much of it fitted in. The one who is in it earns nothing, so it cannot feed itself
    add(n) { if (!(n > 0) || run?.who === 'me') return 0; const was = energy; energy = min(1, energy + n); return energy - was; },
    // false = one still goes on. Whoever starts it pays, whether it is worth it is up to the game (`full`)
    start(who, from) {
      if (run) return false;
      if (who === 'me') energy = 0;
      run = { who, from, gone: 0 };
      return true;
    },
    stop() { run = null; },
    reset() { run = null; energy = begins; },
    at(now) {
      if (run && now - run.from >= lasts) run = null;
      if (!run) return { world: 1, me: 1, foe: 1, deep: 0 };
      const t = max(0, now - run.from), deep = soft(min(1, t / into, (lasts - t) / out)), slow = 1 + (world - 1) * deep, less = 1 + (own - 1) * deep;
      run.gone = t / lasts;
      return { world: slow, me: run.who === 'me' ? less : slow, foe: run.who === 'foe' ? less : slow, deep };
    }
  };
  return focus;
}

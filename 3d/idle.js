// Small moves of somebody who only stands and holds a thing: every now and then the hands take a firmer hold, shift on the grip or stretch a finger.
//   const idle = createIdle(moves, { person, hands: gun.hands, onGrip: force => sound });
//   idle.update(dt, quiet, busy);       in every frame. quiet = the person stands and does nothing, busy = the hands are needed at once
// Only numbers, runs in Node too. One move: {
//   id, often: how often it comes compared to others, 1 if not said
//   steps: [[time in s, what, value], ...], what is
//     'thing'            value for person.shift(): the thing with both hands on it
//     'right', 'left'    value for hands.shift(): the hand on the thing
//     'grip'             the glove takes hold, value = force 0 to 1
//   At the end everything goes back to where it was, in `home` seconds
// }
const between = ([a, b], random) => a + (b - a) * random();
const times = (list, k) => list.map(x => x * k);
const scaled = ({ at, turn, fingers, time }, k) => ({ ...at && { at: times(at, k) }, ...turn && { turn: times(turn, k) }, ...fingers && { fingers: Object.fromEntries(Object.entries(fingers).map(([f, a]) => [f, times(a, k)])) }, ...time && { time } });
const NONE = [0, 0, 0], OPEN = { thumb: NONE, index: NONE, middle: NONE, ring: NONE, little: NONE };

// every = seconds of quiet before a move, first = before the first one after the hands did something. strength, pace = no two moves are the same
export function createIdle(moves, { person, hands, onGrip = () => {}, every = [6, 13], first = [3.5, 7], strength = [0.8, 1.15], pace = [0.9, 1.12], random = Math.random } = {}) {
  let wait = between(first, random), now = null, last = null;
  const rest = time => {
    person.shift({ at: NONE, turn: NONE, time });
    for (const side of ['right', 'left']) hands.shift(side, { at: NONE, turn: NONE, fingers: OPEN, time });
  };
  // Not the same one twice in a row
  function choose() {
    const list = moves.length > 1 ? moves.filter(m => m !== last) : moves;
    let left = random() * list.reduce((n, m) => n + (m.often ?? 1), 0);
    return list.find(m => (left -= m.often ?? 1) < 0) ?? list.at(-1);
  }
  const idle = {
    get move() { return now?.move.id ?? null; },
    start(id) {
      const move = id ? moves.find(m => m.id === id) : choose();
      now = { move, t: 0, i: 0, k: between(strength, random), pace: between(pace, random) };
      last = move;
    },
    // Breaks it off, the hands are back in a moment
    stop() {
      if (now) rest(0.16);
      now = null;
      wait = between(first, random);
    },
    update(dt, quiet = true, busy = false) {
      if (busy) return idle.stop();
      if (!now) {
        if (!quiet || !moves.length) return;
        if ((wait -= dt) > 0) return;
        idle.start();
      }
      now.t += dt * now.pace;
      const { steps, home = 0.5 } = now.move;
      while (now.i < steps.length && now.t >= steps[now.i][0]) {
        const [, what, value] = steps[now.i++];
        if (what === 'grip') onGrip(value * now.k);
        else if (what === 'thing') person.shift(scaled(value, now.k));
        else hands.shift(what, scaled(value, now.k));
      }
      if (now.i < steps.length) return;
      rest(home);
      now = null;
      wait = between(every, random);
    }
  };
  return idle;
}

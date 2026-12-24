// Smooth movement of somebody who is seen only now and then: states come over the network in irregular steps, the picture shows them a moment later.
// const trail = createTrail({ angles: ['yaw'] }); trail.add(time, { x, y, yaw }, room.time()) when a state comes, const s = trail.at(room.time()) in every picture. Runs in Node too
//   delay    seconds back at the start. With the third value of add() it then follows the connection: as little as lets nearly every state come in time. Without it it stays, at least twice the gap between two states
//   least, most   between what the delay may be
//   ahead    how long a movement goes on by itself when nothing comes, seconds
//   angles   names of values in radians, they turn the shorter way
// Numbers are blended, everything else is taken from the older state. null = nothing has come yet. What else the other player does is shown as late as trail.delay says, so that it fits the movement
const MEMORY = 3, ENOUGH = 20, SURE = 0.97, SPARE = 0.002;   // s of the connection that are remembered, states before it is trusted, share of them that come in time, s added
const PAUSE = 0.4, SLOWER = 0.25, FASTER = 0.1;              // s without a state that are no fault of the connection, how much slower or faster time may run while the delay changes
const BASE = 0.025;                                          // s between two states that say well enough which way a movement goes on

export function createTrail({ delay = 0.1, least = 0.01, most = 0.3, ahead = 0.1, angles = [] } = {}) {
  let states = [], needs = [], wanted = delay, asked = null, count = 0;
  const turn = d => d - Math.PI * 2 * Math.round(d / (Math.PI * 2));
  function mix(a, b, k) {
    const s = { ...a.state };
    for (const key in s) {
      const from = a.state[key], to = b.state[key];
      if (Number.isFinite(from) && Number.isFinite(to)) s[key] = from + (angles.includes(key) ? turn(to - from) : to - from) * k;
    }
    return s;
  }
  // Until this state came only the one before it was known, so the picture had to be at least that far back. It has the way, its changes, gaps and lost states in it
  function measure(time, now) {
    const before = states.at(-1);
    if (!before || time <= before.time || time - before.time > PAUSE) return;
    needs.push({ now, need: now - before.time });
    while (needs[0].now < now - MEMORY || needs.length > 600) needs.shift();
    if (needs.length < ENOUGH || ++count % 8) return;
    const sorted = needs.map(n => n.need).sort((a, b) => a - b);
    wanted = Math.max(least, Math.min(most, sorted[Math.floor(sorted.length * SURE)] + SPARE));
  }
  const trail = {
    delay,
    // now = when it came, by the same clock as `time`
    add(time, state, now) {
      if (!Number.isFinite(time) || !state) return;
      if (Number.isFinite(now)) measure(time, now);
      let i = states.length;
      while (i && states[i - 1].time > time) i--;
      if (i && states[i - 1].time === time) return;
      states.splice(i, 0, { time, state });
      if (states.length > 120) states.shift();
    },
    at(time) {
      // The delay changes little by little, so that nobody jumps
      const passed = asked === null ? 0 : Math.max(0, Math.min(0.1, time - asked));
      asked = time;
      trail.delay += Math.max(-FASTER * passed, Math.min(SLOWER * passed, wanted - trail.delay));
      if (!states.length) return null;
      const t = time - trail.delay;
      let i = states.length - 1;
      while (i > 0 && states[i].time > t) i--;
      const a = states[i], b = states[i + 1];
      if (b) return t <= a.time ? { ...a.state } : mix(a, b, (t - a.time) / (b.time - a.time));
      if (!i || t <= a.time) return { ...a.state };
      let j = i - 1;
      while (j > 0 && a.time - states[j].time < BASE) j--;
      return mix(states[j], a, 1 + Math.min(t - a.time, ahead) / (a.time - states[j].time));
    },
    // After a jump to another place, such as a new life: nothing glides from the old one. What is known of the connection stays
    clear() { states = []; }
  };
  return trail;
}

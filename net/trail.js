// Smooth movement of somebody who is seen only now and then: states come over the network in irregular steps, the picture shows them `delay` seconds later.
// const trail = createTrail({ angles: ['yaw'] }); trail.add(time, { x, y, yaw }) when a state comes, const s = trail.at(room.time()) in every picture. Runs in Node too
//   delay    seconds back, at least twice the gap between two states (0.1 for 20 to 30 a second)
//   ahead    how long a movement goes on by itself when nothing comes, seconds
//   angles   names of values in radians, they turn the shorter way
// Numbers are blended, everything else is taken from the older state. null = nothing has come yet
export function createTrail({ delay = 0.1, ahead = 0.1, angles = [] } = {}) {
  let states = [];
  const turn = d => d - Math.PI * 2 * Math.round(d / (Math.PI * 2));
  function mix(a, b, k) {
    const s = { ...a.state };
    for (const key in s) {
      const from = a.state[key], to = b.state[key];
      if (Number.isFinite(from) && Number.isFinite(to)) s[key] = from + (angles.includes(key) ? turn(to - from) : to - from) * k;
    }
    return s;
  }
  return {
    delay,
    add(time, state) {
      if (!Number.isFinite(time) || !state) return;
      let i = states.length;
      while (i && states[i - 1].time > time) i--;
      if (i && states[i - 1].time === time) return;
      states.splice(i, 0, { time, state });
      if (states.length > 60) states.shift();
    },
    at(time) {
      if (!states.length) return null;
      const t = time - this.delay;
      let i = states.length - 1;
      while (i > 0 && states[i].time > t) i--;
      const a = states[i], b = states[i + 1];
      if (b) return t <= a.time ? { ...a.state } : mix(a, b, (t - a.time) / (b.time - a.time));
      const before = states[i - 1];
      if (!before || t <= a.time) return { ...a.state };
      return mix(before, a, 1 + Math.min(t - a.time, ahead) / (a.time - before.time));
    },
    // After a jump to another place, such as a new life: nothing glides from the old one
    clear() { states = []; }
  };
}

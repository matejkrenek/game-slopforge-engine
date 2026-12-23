// What a suppressor on the muzzle does to a shot, worked out from masses and speeds instead of picked by hand. Only numbers, no three.js, runs in Node.
//   const can = createSuppressor(spec, { body: shooting.body, speed: 332, air: 20 });
//   const shot = can.shot();     once for every shot, before anything reads it
//   can.update(dt); can.heat     0 cold to 1 very hot: it warms up with shots and cools down for minutes, smoke curls out of it meanwhile
// spec = { mass: kg, reach: m from the wrist to its middle,
//   keeps: share of the push of the gas it takes away, quiet: how much quieter it is, dB, gain: share of speed the bullet gains in the longer way, sag: rad the barrel bends down under it,
//   back: how many times more gas comes out of the chamber, warm: s until the air inside is fresh again }
// body = the weapon: { mass: kg loaded, bullet: kg, powder: kg, wrist: m from the wrist to its middle, hands: how hard the hands and arms are to turn, kg m2, arms: kg of them that go back with the weapon }
const { sqrt, exp, min, max } = Math;
const JET = 1200;            // m/s, how fast the gas leaves an open barrel
const LOUD = 160;            // dB of an open pistol shot at the ear
const COOL = 75, SHOTS = 45; // s until a third of the heat is left, shots in a row that make it very hot

// How fast sound is in the air of so many degrees, m/s. A quicker bullet cracks and no suppressor helps against that
export const soundSpeed = (celsius = 20) => 331.3 * sqrt(1 + celsius / 273.15);

export function createSuppressor(spec, { body, speed, air = 20 }) {
  const { mass, reach, keeps = 0.7, quiet = 30, gain = 0.01, sag = 0, back = 2, warm = 40 } = spec;
  // The push of a shot: the bullet, the powder that goes half as fast with it, and the gas that rushes out behind them
  const fast = speed * (1 + gain), push = (v, jet) => body.bullet * v + body.powder * (v / 2 + jet), impulse = push(fast, JET * (1 - keeps)) / push(speed, JET);
  // The same push turns and moves more mass. What sits far in front of the wrist is the hardest to turn
  const turned = body.hands + body.mass * body.wrist ** 2, moved = body.mass + body.arms;
  const rise = impulse * turned / (turned + mass * reach ** 2), shove = impulse * moved / (moved + mass);
  const crack = fast / soundSpeed(air);
  let heat = 0, since = Infinity;
  return {
    spec, speed: fast / speed, impulse, rise, shove, sag, crack: crack > 1, air: soundSpeed(air),
    heavy: 1 + mass / body.mass,     // how much more weight the hands have to turn, for hold() in person.js
    get heat() { return heat; },
    get fresh() { return since > warm; },
    // The first shot is louder and flashes: there is still air inside and the last of the powder burns in it. Later there is only gas
    shot() {
      const first = since > warm, louder = quiet - (first ? 6 : 0);
      since = 0; heat = min(1, heat + (1 - heat) / SHOTS);
      return {
        first, crack: crack > 1, decibels: LOUD - louder,
        ears: 10 ** (-louder / 30),  // how much of a shot the ears feel
        flash: first ? 0.3 : 0.05, smoke: 0.5 + 0.5 * heat, port: back
      };
    },
    update(dt) { since += dt; heat *= exp(-dt / COOL); },
    cool() { heat = 0; since = Infinity; },
    // How far away somebody notices the shot at all, m. Without a suppressor it is everywhere. The crack comes from the whole way of the bullet
    heard: (first = false) => (crack > 1 ? 24 : 9) * (first ? 1.5 : 1)
  };
}

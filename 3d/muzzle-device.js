// What a thing on the muzzle does to a shot: a suppressor, a compensator or a muzzle brake. Worked out from masses, speeds and where the gas goes. Only numbers, no three.js, runs in Node.
//   const device = createMuzzleDevice(spec, { body: shooting.body, speed: 332, air: 20 });
//   const shot = device.shot();        once for every shot, before anything reads it
//   device.update(dt); device.heat     0 cold to 1 very hot: it warms up with shots and cools down for minutes, smoke curls out of it meanwhile
// spec = { mass: kg, reach: m from the wrist to its middle, and what of this it does:
//   keeps: share of the push of the gas forward it takes away, 1 = all goes to the sides, more = some of it goes back,
//   up: share of the push of the gas it sends up, which holds the muzzle down, side: share of the gas that goes out on both sides, only seen,
//   wide, flat: how many times further to the sides and up and down pellets go, for a mouth that is not round,
//   spread: share of the scatter of bullets that is left, steady: share of the unsteadiness of the hands that is left,
//   quiet: how much quieter it is, dB, less than 0 = louder. Only quiet ones have a crack, a louder first shot and are not heard from afar,
//   flash, smoke: shares of the fire and of the gas in front that are left, back: how many times more gas comes out of the chamber,
//   jet: how much stronger than usual the fire through its holes is, only seen,
//   felt: { rise, shove, pace } what the hands feel on top of the physics, so that a player knows at the first shot what is on the muzzle. rise and shove multiply what is worked out, pace = how fast the weapon goes up and comes back, 0.7 = slow and heavy,
//   gain: share of speed the bullet gains, sag: rad the barrel bends down under it, warm: s until the air inside is fresh again }
// body = the weapon: { mass: kg loaded, bullet: kg, powder: kg, wrist: m from the wrist to its middle, high: m from the wrist up to the barrel,
//   hands: how hard the hands and arms are to turn, kg m2, arms: kg of them that go back with the weapon }
const { sqrt, exp, min, max } = Math;
const JET = 1200;            // m/s, how fast the gas leaves an open barrel
const LOUD = 160;            // dB of an open pistol shot at the ear
const COOL = 75, SHOTS = 45; // s until a third of the heat is left, shots in a row that make it very hot

// How fast sound is in the air of so many degrees, m/s. A quicker bullet cracks and no suppressor helps against that
export const soundSpeed = (celsius = 20) => 331.3 * sqrt(1 + celsius / 273.15);

export function createMuzzleDevice(spec, { body, speed, air = 20 }) {
  const { mass, reach, keeps = 0, up = 0, side = 0, spread = 1, wide = 1, flat = 1, steady = 1, quiet = 0, gain = 0, sag = 0, jet = 1, felt = {}, back = 1, warm = 40 } = spec, soft = quiet > 0, { flash = soft ? 0.05 : 1, smoke = soft ? 0.5 : 1 } = spec;
  // The push of a shot: the bullet, the powder that goes half as fast with it, and the gas that rushes out behind them
  const fast = speed * (1 + gain), push = (v, jet) => body.bullet * v + body.powder * (v / 2 + jet), open = push(speed, JET), impulse = push(fast, JET * (1 - keeps)) / open;
  // Gas that goes up pushes the muzzle down. It has a long arm, the shot itself only the height of the barrel over the wrist
  const held = up * body.powder * JET / open * reach / (body.high ?? 0.045);
  // The same push turns and moves more mass. What sits far in front of the wrist is the hardest to turn
  const turned = body.hands + body.mass * body.wrist ** 2, moved = body.mass + body.arms;
  const rise = max(0, impulse - held) * turned / (turned + mass * reach ** 2) * (felt.rise ?? 1), shove = impulse * moved / (moved + mass) * (felt.shove ?? 1);
  const crack = soft && fast > soundSpeed(air);
  let heat = 0, since = Infinity;
  return {
    spec, speed: fast / speed, impulse, rise, shove, pace: felt.pace ?? 1, sag, spread, wide, flat, steady, crack, quiet: soft, air: soundSpeed(air),
    heavy: 1 + mass / body.mass,     // how much more weight the hands have to turn, for hold() in person.js
    get heat() { return heat; },
    get fresh() { return since > warm; },
    // The first shot through a suppressor is louder and flashes: there is still air inside and the last of the powder burns in it. Later there is only gas
    shot() {
      const first = soft && since > warm, louder = quiet - (first ? 6 : 0);
      since = 0; heat = min(1, heat + (1 - heat) / SHOTS);
      return {
        first, crack, quiet: soft, decibels: LOUD - louder,
        ears: 10 ** (-louder / 30),  // how much of a shot the ears feel, over 1 = more than without it
        flash: first ? max(flash, 0.3) : flash, smoke: smoke * (1 + heat), port: back, up, side, jet
      };
    },
    update(dt) { since += dt; heat *= exp(-dt / COOL); },
    cool() { heat = 0; since = Infinity; },
    // How far away somebody notices the shot at all, m. The crack comes from the whole way of the bullet
    heard: (first = false) => soft ? (crack ? 24 : 9) * (first ? 1.5 : 1) : Infinity
  };
}

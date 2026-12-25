// What stays after a shot: the aim itself goes up and aside, and the next bullet flies wider. recoil.js moves the weapon and brings it back by itself, this moves where the player looks and has to be pulled back by the mouse.
// Only numbers, no three.js, runs in Node.
//   const climb = createAfterkick(() => shooting); climb.kick(much); climb.step(dt, person); climb.spread(person, both)
// shooting: {
//   climb: {
//     up, side: radians of one shot, side to the left as in recoil.js, chance: radians of it to any side
//     sway: radians to one side and then to the other as a burst goes on, always the same way, so it can be learned
//     keeps: share of the climb that is left late in a burst, when the shoulder leans into it, by: shots until then
//     back: share of it that comes back by itself, rest: s after the last shot before it does, time: s it takes
//   }
//   spread, loose, bloom: radians of chance: always, more of it at the hip, more of it at the hip after many quick shots
// }
// Whoever pulls the weapon down meanwhile, with the mouse or as a bot, has done a part of the way back, so it does not go below the target afterwards
const { abs, exp, hypot, max, min, sin, PI } = Math;
const FLOW = 0.03, SOFT = 0.12, CALM = 9, COOL = 0.35, HEAT = 0.2, SIGHTS = 0.15, JUMP = 0.5;
// FLOW = s a shot needs to move the aim, SOFT = s until the way back has its speed, CALM = shots of a burst forgotten in a second, COOL = s until a third of the heat is left, HEAT = how much of what is missing to all of it one shot adds,
// SIGHTS = share of the bloom that is left over the sights, JUMP = rad in one frame that nobody pulls: somebody was put elsewhere
const mix = (a, b, k) => a + (b - a) * k, round = a => a - Math.round(a / (2 * PI)) * 2 * PI;

// How well the weapon is held: { kick, spread } = how many times stronger a shot is felt and how many times wider it goes at the hip. both = both hands are on it.
// Walking and running spread bullets. A slide, a jump, a flip and a run along a wall do not: they are there to shoot from
export function holdOf({ aim = 0, crouch = 0, lying = null, speed = 0, sliding = false, airborne = false, stunting = null, wallrun = null, dodging = null, vault = null } = {}, both = true) {
  const down = lying ? 1 : 0, low = down || sliding ? 0 : min(1, max(0, crouch)), trick = sliding || airborne || stunting || wallrun || dodging || vault;
  return {
    kick: mix(1.12, 1, aim) * mix(1, 0.85, low) * (down ? 0.65 : 1) * (both || trick ? 1 : 1.3),
    spread: mix(1, 0.75, low) * (down ? 0.6 : 1) * (trick || down ? 1 : 1 + 0.5 * min(1, speed / 5)) * (both || trick ? 1 : 1.25)
  };
}

// What all things on a weapon do together. stats of a thing = { rise, side, shove, spread, hip }, shares that are left, 1 or nothing = as without it, two things are multiplied:
//   rise: how far a shot turns the weapon and the aim up, side: how far aside, shove: how hard it pushes back and shakes the head, spread: of all bullets, hip: only of what is added at the hip
export function helpOf(stats) {
  const all = { rise: 1, side: 1, shove: 1, spread: 1, hip: 1 };
  for (const one of stats) for (const k in all) all[k] *= one?.[k] ?? 1;
  return all;
}

export function createAfterkick(shooting, { random = Math.random } = {}) {
  const due = [0, 0], owed = [0, 0], chance = () => random() * 2 - 1;   // [up, left]: what a shot has still to move, what comes back by itself
  let n = 0, heat = 0, since = Infinity, last = null;
  const move = (person, up, left) => { person.pitch = max(-1.45, min(1.45, person.pitch + up)); person.yaw += left; };
  const climb = {
    get heat() { return heat; }, get burst() { return n; }, get owed() { return [...owed]; },
    // much = how many times stronger than usual, less = { rise, side } shares that are left of it
    kick(much = 1, { rise = 1, side: aside = rise } = {}) {
      const { climb: c } = shooting();
      since = 0; heat += (1 - heat) * HEAT;
      if (c) {
        const { up = 0, side = 0, chance: any = 0, sway = 0, keeps = 1, by = 6 } = c;
        due[0] += much * rise * (up * mix(keeps, 1, exp(-((n / by) ** 2))) + any * 0.5 * chance());
        due[1] += much * aside * (side + sway * min(1, n / by) * sin(n * 0.55) + any * chance());
      }
      n++;
    },
    step(dt, person) {
      heat *= exp(-dt / COOL); since += dt;
      const { climb: c } = shooting(), { back = 1, rest = 0.12, time = 0.2 } = c ?? {};
      if (since > rest) n = max(0, n - CALM * dt);
      if (!c || person.led) { climb.stop(); return; }
      if (last) [person.pitch - last[0], round(person.yaw - last[1])].forEach((pulled, i) => {
        if (abs(pulled) > JUMP) due[i] = owed[i] = 0;
        else if (pulled * owed[i] < 0) owed[i] = abs(pulled) >= abs(owed[i]) ? 0 : owed[i] + pulled;
      });
      const k = 1 - exp(-dt / FLOW), home = since > rest ? 1 - exp(-dt / time * min(1, (since - rest) / SOFT)) : 0, by = [0, 0];
      for (const i of [0, 1]) {
        const now = due[i] * k, goes = owed[i] * home;
        due[i] -= now; owed[i] += now * back - goes; by[i] = now - goes;
      }
      if (hypot(...by) > 1e-9) move(person, ...by);
      last = [person.pitch, person.yaw];
    },
    // Another weapon is in the hand: nothing of it is left to do
    stop() { due.fill(0); owed.fill(0); last = null; },
    // Radians of chance for the next bullet. Over the sights it goes where they point, so there only little is added
    // help = { spread, hip } from helpOf()
    spread(person, both = true, { spread: all = 1, hip = 1 } = {}) {
      const { spread = 0, loose = 0, bloom = 0 } = shooting(), free = 1 - person.aim;
      return all * (spread + hip * loose * free * holdOf(person, both).spread + bloom * heat * mix(SIGHTS, hip, free));
    }
  };
  return climb;
}

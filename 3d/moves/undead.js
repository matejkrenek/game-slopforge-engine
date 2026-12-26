// How the dead walk: they drag one leg and haul it after the other, run with their arms loose, crawl when they have no legs, climb out of the ground, and strike, seize, slam, spit. For figures of puppet.js without a person.
//   one.manner = { gait: 'shamble' | 'run' | 'crawl' | 'spider', limp: -1 left to 1 right leg is dead, hunch: rad forwards, reach: 0 to 1 how high the arms are held, sway: 0 to 1, wild: 0 to 1 how much it twitches, wide: rad arms are away from the body,
//     stiff: 0 to 1 how straight the knees stay, droop: 0 to 1 how low the head hangs, neck: rad the head lies on a shoulder, without it chance says so, twist: rad one shoulder goes ahead of the other,
//     cast: 0 to 1 it is in plaster: knees and elbows do not bend, each leg goes around the other in a bow and the whole body leans over the one it stands on, splint: -1 left or 1 right arm is tied up beside the body and does nothing };
//   one.prey = null or Vector3 in the world: what it reaches for (`one.reach`) and holds in a 'grab', for one that crawls what it gets hold of from the ground. Without it the arms only go to the front
//   one.mount = null or how it gets onto a thing or over it, see clamber.js
//   one.climb = 0 to 1 while it digs itself out, the game brings one.sunk to 0 meanwhile;  one.strike({ name: 'swipe' | 'grab' | 'slam' | 'spit' | 'scream', time, lands });  one.jaw comes out of it. A grab holds on from `lands` until shortly before `time`
//   strike({ name: 'shriek', time, lands }): it breathes in until `lands`, the chest opens and the head goes back, then it screams with the whole body until `time`. strike({ name: 'choke' }): both hands go to its throat and it doubles up. one.halt() breaks either of them off
//   one.over = 0 to 1, one.leaps = 0 to 1 for the gait 'spider': on all fours with the joints bent the wrong way, over a floor on its belly with the head first, or under a ceiling (over = 1) on its back with the feet first and the head hanging down. strike({ name: 'dangle' }) there: its hands let go and it reaches down. leaps = it is in the air and stretches out for one.prey. See `over` in puppet.js
//   one.hold = 0 to 1: it has got hold of one.prey and hangs on it, for as long as the game says, best 0.6 m away. Meanwhile strike({ name: 'bite' }) goes for the neck and strike({ name: 'pull' }) tears whoever it holds down
// Everything is seen from the figure here: right, up, back, and turns as in puppet.js: a limb goes to the front by plus, the trunk by minus
//
// One round of the walk, `c` from 0 to 1: the good foot lands at 0 and carries the body while the dead leg is dragged after it, then the body falls onto the dead leg for a short moment (LATE) and is caught by the good one again. The figure itself moves evenly, `surge` is how the body hangs behind and falls ahead of that.
// Arms that hold nothing up, the head and the trunk hang on springs, so they swing on after every step instead of moving with it.
import * as THREE from 'three';
import { spring } from '../spring.js';
import { createClamber } from './clamber.js';

const { sin, cos, min, max, abs, sqrt, PI, exp, hypot, floor, random } = Math, soft = k => { k = max(0, min(1, k)); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k, ease = (dt, rate) => 1 - exp(-dt * rate), part = x => x - floor(x);
const LATE = 0.07, BALL = 0.135, GRIP = 0.12, SIDE = 0.19, LETS = 0.32, SOFT = 15, ROOM = 0.3, PALM = 0.075;   // share of a round the dead leg lands later, m from the ankle to the ball of the foot, m from the wrist to the middle of the palm, m each hand is beside the middle of what it holds, s it needs to let go, how sharply the hips go over from one leg to the other, m an arm keeps between the shoulder and the wrist when it holds somebody who is very near: it goes around them then
// 1 at `at` of the round, 0 at `wide` before and after it
const hump = (c, at, wide) => { const d = abs(c - at - Math.round(c - at)) / wide; return d < 1 ? 0.5 + 0.5 * cos(PI * d) : 0; };
// A slow random way between -1 and 1
const drift = (t, seed) => (sin(t * 1.1 + seed) + sin(t * 1.93 + seed * 2.7) + sin(t * 0.47 + seed * 5.1)) / 3;
// A spring that is pulled to `to` instead of to 0
const follow = (s, to, dt) => { s.x -= to; s.step(dt); s.x += to; return s.x; };

export function createUndead({ at, P, Q, along, hip, upper, lower, ankle, parentOf }) {
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), foot = new THREE.Vector3(), knee = new THREE.Vector3(), bend = new THREE.Vector3(), hand = new THREE.Vector3(), elbow = new THREE.Vector3(), front = new THREE.Vector3(), pole = new THREE.Vector3(), prey = new THREE.Vector3(), goal = new THREE.Vector3(), palm = new THREE.Vector3(), thumb = new THREE.Vector3();
  const UPPER = -at.fore_R.y, LOWER = -at.hand_R.y, SIDES = [['R', 1], ['L', -1]], HANG = at.thigh_R.x;
  const S = { roll: spring(70, 9), pitch: spring(80, 10), nod: spring(120, 7), loll: spring(60, 6), jerkY: spring(420, 26), jerkZ: spring(420, 26), R: spring(30, 2.6), L: spring(30, 2.6), outR: spring(40, 4), outL: spring(40, 4), sink: spring(260, 19), dip: spring(170, 13), hips: spring(320, 30), ribs: spring(320, 30), hipsRoll: spring(200, 20), ribsRoll: spring(200, 20) };
  const feet = { R: { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, out: 0 }, L: { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, out: 0 } }, raised = { R: new THREE.Vector3(), L: new THREE.Vector3() };
  let phase = 0, round = 0, moving = 0, under = 0, flies = 0, near = 0, held0 = 0, runs = 0, hard = 0, spin = 0, facing = null, time = 0, seed = 0, was = null, jaw = 0.1, jerk = { y: 0, z: 0, next: 2, until: 0 };
  const turn = (name, x, y, z) => { const p = parentOf(name); P[name].copy(at[name]); if (name === 'arm_R' || name === 'arm_L') P[name].add(raised[name.at(-1)]); P[name].applyQuaternion(Q[p]).add(P[p]); Q[name].copy(Q[p]).multiply(q.setFromEuler(e.set(x, y, z, 'YXZ'))); };
  // Two bones from `from` to `to`, the joint between them goes to `pole`
  function two(from, to, pole, a, b, middle) {
    v.subVectors(to, from);
    let d = v.length();
    const far = (a + b) * 0.998;
    if (d > far) { to.copy(from).addScaledVector(v, far / d); d = far; }
    v.normalize();
    const x = max(-a, min(a, (a * a - b * b + d * d) / (2 * d)));
    bend.copy(pole).addScaledVector(v, -pole.dot(v)).normalize();
    return middle.copy(from).addScaledVector(v, x).addScaledVector(bend, sqrt(max(0, a * a - x * x)));
  }
  // The foot stands at `foot`, the knee looks to the front and `out`, or down to the ground when it lies
  function leg(side, out, pitch, yaw, down = 0) {
    const thigh = 'thigh_' + side, shin = 'shin_' + side, sole = 'foot_' + side;
    P[thigh].copy(at[thigh]).applyQuaternion(Q.pelvis).add(P.pelvis);
    front.set(out, -down, down - 1);
    two(P[thigh], foot, front, upper, lower, knee);
    front.copy(bend);
    along(Q[thigh], P[thigh], knee, front); P[shin].copy(knee);
    along(Q[shin], knee, foot, front); P[sole].copy(foot);
    Q[sole].setFromEuler(e.set(pitch, yaw, 0, 'YXZ'));
  }
  // The wrist is at `hand`, the elbow goes to `pole`. The hand goes on with the forearm turned by `flat`,
  // or its fingers go along `palm` with the back of the hand up: the forearm takes a half of that turn
  function arm(side, flat, share = 0, inwards = side === 'R' ? -1 : 1) {
    const a = 'arm_' + side, f = 'fore_' + side, h = 'hand_' + side;
    P[a].copy(at[a]).add(raised[side]).applyQuaternion(Q.chest).add(P.chest);
    two(P[a], hand, pole, UPPER, LOWER, elbow);
    front.copy(bend).negate();
    along(Q[a], P[a], elbow, front); P[f].copy(elbow);
    if (share > 0) front.lerp(thumb.set(inwards, 0.15, 0), 0.5 * share);
    along(Q[f], elbow, hand, front); P[h].copy(hand);
    Q[h].copy(Q[f]).multiply(q.setFromEuler(e.set(flat, 0, 0)));
    if (share > 0) { along(q, hand, elbow.copy(hand).add(palm), thumb); Q[h].slerp(q, share); }
  }
  // An arm that already hangs somewhere goes to `goal`, so much of the way
  function reachFor(side, o, share) {
    const a = P['arm_' + side], f = P['fore_' + side], h = P['hand_' + side];
    pole.subVectors(f, a).normalize(); v.subVectors(h, a).normalize(); pole.addScaledVector(v, -pole.dot(v)).normalize();
    pole.lerp(v.set(o * 0.75, -1, 0.25).normalize(), share).normalize();
    hand.copy(h).lerp(goal, share);
    arm(side, 0.1, share);
  }
  // Now and then something pulls at its head and at a shoulder, and holds it there for a moment
  function twitch(dt, wild) {
    if ((jerk.next -= dt) < 0) { const k = 0.35 + 0.65 * wild; jerk = { y: (random() - 0.5) * 1.3 * k, z: (random() - 0.5) * 1.1 * k, next: (0.7 + random() * 5) / (0.4 + wild), until: 0.07 + random() * random() * 0.7 }; }
    const on = (jerk.until -= dt) > 0;
    follow(S.jerkY, on ? jerk.y : 0, dt); follow(S.jerkZ, on ? jerk.z : 0, dt);
  }
  // What it is after, seen from the figure. High up without it
  function sees(one, high) {
    if (!one.prey) return prey.set(0, high, -1);
    const s = sin(one.yaw), c = cos(one.yaw), x = one.prey.x - one.position.x, z = one.prey.z - one.position.z;
    return prey.set(x * c - z * s, one.prey.y - one.position.y, x * s + z * c).divideScalar(one.scale);
  }
  function count(step, late, stepped) { const now = phase / (2 * PI), n = floor(now) + floor(now - late); if (n !== round) { const good = floor(now) !== floor((phase - step) / (2 * PI)); round = n; stepped(good); } }

  function walk(one, dt, { habit, speed, gx, gz, blow, look, step: stepped }) {
    const m = one.manner, limp = abs(m.limp ?? 0), bad = (m.limp ?? 0) < 0 ? -1 : 1, wild = m.wild ?? 0.2, climb = one.climb ?? 1, sway = m.sway ?? 0.5, stiff = m.stiff ?? 0.5, side = m.splint ? -m.splint : habit.hand;
    hard += ((m.cast ?? 0) - hard) * ease(dt, 5);
    runs += ((m.gait === 'run' ? 1 : 0) - runs) * ease(dt, 9);
    const run = runs, lame = limp * (1 - run);
    moving += (min(1, speed / (m.gait === 'run' ? 1.6 : 0.5)) - moving) * ease(dt, 7);
    near += (one.reach - near) * ease(dt, 5);
    const stride = mix(0.46, 0.92, run) * habit.beat * sqrt(max(0.5, speed / mix(1, 3.6, run))), late = 0.5 + LATE * lame, pace = (speed + min(0.5, spin * 0.22) * (1 - moving)) * dt / stride * PI;
    phase += pace;
    count(pace, late, good => { const k = moving * (good ? 0.7 : 0.7 + 0.8 * lame); S.nod.v -= 1.5 * k * (1 - run); S.pitch.v -= 0.35 * k * (1 - run); stepped((good ? -bad : bad) > 0 ? 0 : 1); });
    twitch(dt, wild);
    // How far each blow is: back = it gathers, out = it is where it goes
    const n = blow?.name, t = blow?.t ?? 0, L = blow?.lands ?? 0.4, T = blow?.time ?? 1, is = x => n === x ? 1 : 0, swipe = is('swipe'), grab = is('grab'), slam = is('slam'), spit = is('spit'), scream = is('scream'), bites = is('bite'), pull = is('pull'), shriek = is('shriek');
    // It breathes in, throws the scream out and stays in it. Whoever chokes heaves again and again
    const draws = shriek * soft(t / L) * (1 - soft((t - L) / 0.14)), cries = shriek * soft((t - L + 0.05) / 0.14) * soft((T - t) / 0.55), thrown = cries * exp(-max(0, t - L) * 3.2), shakes = cries * (0.6 * sin(t * 43) + 0.4 * sin(t * 67 + 1)), chokes = is('choke') * soft(t / 0.16) * soft((T - t) / 0.5), heaves = chokes * max(0, sin(t * 8.5)) ** 2;
    const droop = (m.droop ?? 0.3) * (1 - 0.6 * near) * (1 - (one.hold ?? 0)) * (1 - max(draws, cries, chokes));
    held0 += (min(1, one.hold ?? 0) - held0) * ease(dt, 14);
    const on = blow ? soft(t / (L * 0.4)) * soft((T - t) / (grab ? min(LETS, (T - L) * 0.7) : (T - L) * 0.7)) : 0, down = blow ? soft((t - L * 0.62) / (L * 0.38)) : 0, back = on * (1 - down), out = on * down;
    // Once it holds somebody it pulls and shakes, and bites again and again
    const got = grab * out * soft((t - L) / 0.1), holds = max(got, held0), since = grab ? max(0, t - L) : time * 0.8, tug = holds * (0.6 * sin(since * 11) + 0.4 * sin(since * 17.3 + 1)) * (0.75 + 0.25 * drift(time * 3, seed)), snap = got * (0.5 - 0.5 * cos(since * 15)), clings = held0 * (1 - got), tears = pull * on * soft(t / L), grips = max(on * grab * (1 - held0), held0);

    // --- Feet first, the hips hang on them
    const c = part(phase / (2 * PI)), a = c * 2 * PI, over = cos(a - 0.64 * PI), haul = hump(c, 0.14, 0.24) * lame * moving, falls = hump(c, 0.76, 0.26) * lame * moving, steps = max(moving, min(1, spin * 0.6));   // over = 1 on the good foot, -1 on the dead one
    let y = 0, weight = 0;
    for (const [s, o] of SIDES) {
      const f = feet[s], dead = o === bad, u = part(phase / (2 * PI) - (dead ? late : 0)), stance = mix(dead ? mix(0.6, 0.45, lame) : mix(0.6, 0.66, lame), 0.42, run), stands = u < stance, k = stands ? u / stance : (u - stance) / (1 - stance), l = dead ? lame : 0, g = l ? k * k * k * (k * (6 * k - 15) + 10) : k * k * (3 - 2 * k);
      const range = 2 * stride * stance * moving, far = range * (stands ? 0.5 - k : g - 0.5) - 0.15 * l * moving, swings = stands ? 0 : sin(PI * k), flat = 1 - 0.75 * hard;
      // It rolls over the ball of the foot. The dead one is dragged on its toes, turned out, in a bow around the other
      const heel = stands ? soft((k - 0.6) / 0.4) * mix(0.62, 0.8, run) * (1 - 0.35 * l) * moving * flat : mix(mix(0.62, 0.8, run) * (1 - 0.35 * l), -0.12, g) * moving * flat, toes = l * (stands ? 0.1 : 0.34 * (1 - soft((k - 0.75) / 0.25))) * moving, pitch = max(heel, toes), roll = max(0, pitch);
      f.pitch = -pitch; f.yaw = -o * (0.17 + 0.5 * l);
      f.y = ankle * cos(roll) + BALL * sin(roll) + swings * (0.035 - 0.012 * hard + 0.2 * run) * (1 - 0.95 * l) * steps;
      const z = -BALL + BALL * cos(roll) - ankle * sin(roll);
      f.x = o * (0.115 + 0.04 * sway + 0.03 * l - 0.05 * run * moving + (slam + grab) * on * 0.05 + (0.06 * l + 0.1 * hard) * swings * moving + 0.035 * hard) + gx * (far - z);
      f.z = (1 - moving) * (o * 0.06 + (dead ? 0.1 * limp : 0)) + gz * far + z * moving + out * (swipe + slam + grab) * (o === side ? -0.2 : 0.14);
      f.out = o * mix(0.16 + 0.25 * l, 0.16, run);
      // How high this leg lets the hips be, the lower one counts
      const long = (upper + lower) * mix(0.976, 0.998, max(stiff, 0.6 * l, hard)), w = exp(-SOFT * (f.y + sqrt(max(0.2, long * long - f.z * f.z - (f.x - o * HANG) ** 2)) + swings * 0.05 * (1 - l)));
      y += w; weight++;
    }
    y = -Math.log(y / weight) / SOFT;
    // The trunk falls onto the dead leg and is thrown to the front to haul it
    // Who holds somebody stands up straight, face to face
    const lean = mix(m.hunch ?? 0.2, 0.1, held0) + run * 0.12 * moving + 0.17 * haul + 0.07 * near * (1 - held0) + out * (0.42 * slam + 0.26 * swipe + 0.3 * grab + 0.34 * spit) - back * (0.38 * slam + 0.14 * swipe + 0.2 * grab + 0.42 * spit) - on * scream * 0.32 + tug * 0.08 + bites * (0.15 * out - 0.1 * back) + tears * 0.55 - 0.34 * draws - 0.1 * cries + 0.42 * thrown + 0.42 * chokes + 0.24 * heaves;
    const quick = hip - 0.035 - 0.05 * lean - 0.08 * moving - (1 - abs(sin(phase))) * 0.05 * moving + abs(sin(phase)) * 0.045 * moving;   // it runs with bent knees and leaves the ground
    y = mix(y - 0.004 - 0.014 * max(0, lean) - 0.028 * falls + 0.012 * held0, quick, run) - out * 0.05 * slam - 0.16 * tears - 0.05 * cries - 0.07 * chokes - 0.03 * heaves;
    const surge = -(0.012 + 0.03 * lame) * sin(a - 2 * PI * 0.72) * moving * (1 - run), aside = -bad * over * (0.02 + 0.02 * sway + 0.02 * lame + 0.035 * hard) * moving * (1 - run * 0.6), idle = drift(time * 1.2, seed) * mix(0.07, 0.015, moving) * sway;
    P.pelvis.set(aside + idle - limp * bad * 0.03 * (1 - moving), y, surge - 0.02 * lean - 0.05 * out * (grab + swipe) + 0.03 * tug + 0.1 * tears);
    const swing = cos(a) * -bad * moving, tilt = follow(S.roll, bad * (over * (0.05 * sway + 0.07 * lame) * moving - 0.15 * falls + 0.06 * haul) * (1 - run) + (drift(time * 0.7, seed + 2) * 0.05 - idle * 1.6) * sway, dt), bow = follow(S.pitch, lean + drift(time * 0.9, seed + 11) * 0.07 * (1 - moving), dt), hike = bad * (0.05 * lame * moving + 0.07 * haul + 0.05 * falls);
    Q.pelvis.setFromEuler(e.set(-bow * 0.38, swing * (0.1 + 0.12 * run) - bad * 0.12 * lame * moving, hike + tilt * 0.25 + (1 - run) * bad * over * mix(-0.025, 0.13, hard) * moving, 'YXZ'));
    const twist = (m.twist ?? habit.bent * 0.35) * (1 - near) * (1 - run);
    turn('chest', -bow * 0.62 - habit.lean + 0.02 * drift(time * 13, seed + 3) * wild, -swing * (0.17 + 0.19 * run) + bad * 0.12 * lame * moving + twist + drift(time * 0.8, seed + 1) * 0.1 * sway + swipe * side * (-0.42 * back + 0.5 * out) + S.jerkY.x * 0.14 + tug * 0.12 + 0.07 * cries * sin(t * 2.6), tilt * 0.75 - hike + S.jerkZ.x * 0.12 + 0.012 * shakes);
    // The head hangs and rolls after the steps, the eyes stay on whoever it is after
    const neck = (m.neck ?? habit.tilt * 1.9) * (1 - 0.35 * near);
    S.nod.step(dt); follow(S.loll, neck - tilt * 0.7 + drift(time * 0.6, seed + 5) * 0.1, dt);
    turn('head', bow * (1 - 0.35 * droop) + habit.lean + one.look - 0.34 * droop + S.nod.x + 0.1 * near * (1 - held0) - back * 0.1 * slam - out * 0.3 * spit - out * 0.12 * grab + back * 0.25 * grab - snap * 0.22 + bites * (0.34 * back - 0.06 * out) + on * scream * 0.42 + back * spit * 0.35 + 0.3 * draws + 0.22 * cries - 0.2 * thrown + 0.03 * shakes - 0.1 * chokes - 0.3 * heaves,
      swing * 0.1 - twist * 0.8 + look + drift(time * 0.9, seed + 4) * 0.22 * (1 - near) + S.jerkY.x + got * 0.2 * sin(since * 23) + clings * 0.05 * tug + bites * out * (0.12 * sin(t * 26) - side * 0.3) + 0.05 * shakes, S.loll.x + S.jerkZ.x + got * side * 0.3 + clings * bad * -0.22 + bites * out * side * 0.4);

    // --- Arms
    sees(one, 1.42);
    for (const [s, o] of SIDES) {
      const mine = side === o ? 1 : 0, dead = o === bad ? 1 : 0, loose = drift(time * 1.2, seed + 6 + o), held = min(1, (m.reach ?? 0.3) * (dead ? 0.6 : 1.3)), forth = cos(a) * (dead ? 1 : -1) * moving, closes = max(out * grab, held0);
      raised[s].set(0, 0.018 * near - 0.022 * dead * limp * (1 - near) + 0.03 * back * grab - 0.05 * tears + 0.05 * draws + 0.02 * cries + 0.03 * chokes, -0.05 * max(near, held0) - 0.02 * closes + 0.03 * cries);
      // They hang straight down whatever the trunk does, and swing
      const hang = follow(S[s], forth * 0.13 - surge * 1.5 + loose * 0.05, dt), away = follow(S['out' + s], (m.wide ?? 0.12) + habit.wide * 0.5 - o * tilt * 1.1, dt);
      let up = bow + hang + held * 0.72 + loose * 0.1 * held, bent = 0.2 + max(0, hang) * 0.7 + held * 0.95 + habit.bent * 0.35 * o + loose * 0.14, wide = max(0.05, away), wrist = 0.2 - held * 0.95 + loose * 0.2;
      const race = cos(phase - 0.5) * (dead ? 1 : -1) * moving;
      up = mix(up, 0.05 + lean * 0.75 + race * 0.91 + loose * 0.1 + held * 0.95, run); bent = mix(bent, 0.22 + held * 0.75 + moving * (0.55 + 0.35 * race) + habit.bent * 0.4 * o + loose * 0.12, run); wide = mix(wide, (m.wide ?? 0.12) + habit.wide * 0.6 + 0.12 * moving, run); wrist = mix(wrist, 0.15 + held * 0.3 + loose * 0.2, run);
      const share = swipe * (mine ? 1 : 0.2);
      up = mix(up, 2.35, back * share); bent = mix(bent, 1.15, back * share); wide = mix(wide, 0.75, back * share);
      up = mix(up, 0.95 + lean * 0.5, out * share); bent = mix(bent, 0.18, out * share); wide = mix(wide, -0.42, out * share);
      up = mix(up, 2.95, back * slam); bent = mix(bent, 0.75, back * slam); wide = mix(wide, 0.12, back * slam);
      up = mix(up, 0.85 + lean * 0.5, out * slam); bent = mix(bent, 0.12, out * slam); wide = mix(wide, -0.12, out * slam);
      up = mix(up, -0.35, on * (scream + spit * 0.8)); bent = mix(bent, 0.75, on * (scream + spit * 0.8)); wide = mix(wide, 0.55, on * (scream + spit * 0.8));
      const spread = drift(time * 5, seed + 9 + o) * 0.08;
      up = mix(up, 0.3 + spread, draws); bent = mix(bent, 0.95, draws); wide = mix(wide, 0.42, draws); wrist = mix(wrist, -0.55, draws);
      up = mix(up, -0.5 + spread + 0.6 * thrown + 0.03 * shakes, cries); bent = mix(bent, 0.4 + 0.04 * shakes, cries); wide = mix(wide, 0.95 + spread + 0.08 * o * sin(t * 2.1), cries); wrist = mix(wrist, -0.7, cries);
      if (climb < 1) {   // hands first, then they push the ground away
        const high = 1 - soft((climb - 0.42) / 0.3), claw = sin(time * 7 + o * 1.4) * 0.22 * (1 - climb);
        up = mix(up, mix(0.35, 2.9 + claw, high), 1 - soft((climb - 0.85) / 0.15)); bent = mix(bent, mix(0.5, 0.45 - claw, high), 1 - soft((climb - 0.85) / 0.15)); wide = mix(wide, mix(0.55, 0.12, high), 1 - soft((climb - 0.85) / 0.15));
      }
      const tied = o === m.splint ? hard : 0, set = hard * (1 - soft((1 - climb) / 0.15)) * (1 - held0) * (1 - 0.5 * on * mine);
      up = mix(mix(up, up * 0.6 + 0.2, set), 0.62 + 0.03 * loose, tied * set); bent = mix(bent, o === m.splint ? 1.2 : 0.62, set); wide = mix(mix(wide, wide + 0.16, set), 0.86, tied * set); wrist = mix(wrist, 0.1, set);
      turn('arm_' + s, up, 0.15 * held * o * (1 - tied), wide * o);
      turn('fore_' + s, max(0.05, bent), 0, 0);
      turn('hand_' + s, wrist, 0, 0);
      // Out for whom it is after: one hand claws ahead while the other comes back. Then wide open, and both close on them and do not let go
      const goes = max(near * (1 - on * (swipe + slam + spit + scream) - max(draws, cries, chokes)), grips) * (climb < 1 ? 0 : 1) * (1 - tied) * (1 - 0.35 * hard);
      if (goes > 0.002) {
        const claw = sin(time * (2.6 + wild * 2) + (o > 0 ? 0 : 2.3) + seed), shoulder = P['arm_' + s];
        goal.copy(prey); goal.x += o * SIDE * 0.9; goal.y += 0.05 * claw + 0.06 * loose; v.subVectors(goal, shoulder);
        const d = v.length(), long = (UPPER + LOWER) * (0.84 + 0.11 * claw);
        goal.copy(shoulder).addScaledVector(v, min(long, max(0.2, d - GRIP - 0.05)) / d);
        if (grips > 0) {
          v.set(o * 0.56, max(1.2, prey.y) + 0.14, -0.42); goal.lerp(v, back * grab * (1 - held0));
          v.copy(prey); v.x += o * SIDE; v.y += 0.02 * o * side; v.z += GRIP + 0.02 + 0.05 * tug + 0.16 * tears; v.x += tug * 0.02; v.y -= 0.42 * tears; v.z = min(v.z, shoulder.z - ROOM + 0.1 * tears); goal.lerp(v, closes);
        }
        // Fingers droop and stretch in turn, then lie over the shoulders
        palm.set(-o * mix(0.15, 0.42, closes), mix(mix(-0.2 - 0.4 * claw, 0.7, back * grab), -0.22, closes), -1);
        reachFor(s, o, goes);
      }
      if (chokes > 0.002) {   // around its own throat
        goal.set(o * 0.05, -0.045 - 0.03 * mine, -0.1).applyQuaternion(Q.chest).add(P.head); goal.addScaledVector(v.set(o, -0.4, -0.3), 0.05);
        palm.set(-o * 0.85, 0.5, 0.25);
        reachFor(s, o, chokes);
      }
    }
    for (const [s] of SIDES) { const f = feet[s]; foot.set(f.x, f.y, f.z); leg(s, f.out, f.pitch, f.yaw); }
    const chew = 0.14 + 0.1 * drift(time * 3, seed + 7) + 0.1 * droop + near * 0.18;
    return max(chew * (1 - got) + 0.16 * clings, on * (0.32 * swipe + grab * (0.62 * (1 - got) + 0.5 * (got - snap)) + bites * 0.68 * (1 - soft((t - L) / 0.09) * 0.95) + 0.5 * tears + 0.5 * slam + 0.62 * spit * out + 0.2 * spit * back + 0.62 * scream), 0.34 * draws, cries * (0.98 + 0.05 * shakes), chokes * (0.35 + 0.4 * heaves / max(chokes, 0.01)), climb < 1 ? 0.4 : 0);
  }

  // On its chest: a hand goes far out, slaps down and hauls the body after it, so it comes on in jerks, winding like a lizard. A leg that is still whole pushes, stumps only twitch
  function crawl(one, dt, { habit, speed, blow, look, step: stepped }) {
    const m = one.manner, wild = m.wild ?? 0.2, gone = n => one.gone?.has(n), stride = 0.42 * habit.beat, side = gone('fore_' + (habit.hand > 0 ? 'R' : 'L')) ? -habit.hand : habit.hand;
    moving += (min(1, speed / 0.3) - moving) * ease(dt, 6);
    near += (one.reach - near) * ease(dt, 5);
    const pace = (speed + min(0.3, spin * 0.15) * (1 - moving)) * dt / stride * PI;
    phase += pace;
    count(pace, 0.5, first => { S.nod.v -= 1.3 * moving; stepped(first ? 0 : 1); });
    twitch(dt, wild);
    const L = blow?.lands ?? 0.4, T = blow?.time ?? 1, t = blow?.t ?? 0, on = blow ? soft(t / (L * 0.5)) * soft((T - t) / ((T - L) * 0.6)) : 0, voice = blow?.name === 'shriek' ? 1 : blow?.name === 'choke' ? 0.5 : 0, cries = voice * soft((t - L + 0.05) / 0.14) * soft((T - t) / 0.55), draws = voice * soft(t / L) * (1 - soft((t - L) / 0.14)), hits = voice ? 0 : on, out = blow ? hits * soft((t - L * 0.6) / (L * 0.4)) : 0, back = hits - out, holds = out * soft((t - L) / 0.1), tug = holds * sin(max(0, t - L) * 14);
    const c = part(phase / (2 * PI)), a = c * 2 * PI, wind = cos(a) * moving + drift(time * 0.9, seed + 12) * 0.45 * (1 - moving), pull = (hump(c, 0.14, 0.22) + hump(c, 0.64, 0.22)) * moving, surge = -0.034 * sin(2 * a - 4 * PI * 0.15) * moving, breath = drift(time * 1.7, seed + 8) * 0.03;
    // wind = 1 when the right hand is far out: that shoulder goes ahead and down, the hips the other way
    P.pelvis.set(-wind * 0.05, 0.13 + 0.012 * abs(wind), 0.5 + surge);
    Q.pelvis.setFromEuler(e.set(-1.45, -wind * 0.1, -wind * 0.2, 'YXZ'));
    turn('chest', 0.36 + 0.17 * pull + breath + 0.24 * hits - 0.1 * holds + 0.16 * draws + 0.3 * cries, wind * 0.2 + side * 0.12 * back, wind * 0.44 + side * (0.12 * back + 0.26 * out) + tug * 0.08);
    S.nod.step(dt); follow(S.loll, (m.neck ?? habit.tilt * 1.9) + wind * 0.12, dt);
    turn('head', 0.9 - 0.15 * pull + one.look * 0.4 + S.nod.x + drift(time * 1.4, seed) * 0.08 - 0.2 * holds + 0.12 * cries, -S.loll.x * 0.5 + look * 0.6, -wind * 0.32 - side * 0.2 * out + drift(time * 1.1, seed + 4) * 0.2 + S.loll.x * 0.5 + S.jerkY.x * 0.8 + tug * 0.12);
    sees(one, 0.4);
    if (!one.prey) prey.set(0, 0.32, -1);
    for (const [s, o] of SIDES) {
      raised[s].set(0, 0.025 + 0.035 * o * wind, 0);
      const u = part(phase / (2 * PI) - (o > 0 ? 0 : 0.5)), pulls = u < 0.56, k = pulls ? u / 0.56 : (u - 0.56) / 0.44, f = soft(k), strike = o === side ? 1 : 0, range = 2 * stride * 0.56, front = -0.66;
      // It stays where it lies while the body passes it, then goes over the ground in a bow, up and out, and slaps down
      const lift = pulls ? 0 : sin(PI * min(1, k * 1.04) ** 1.35) * moving;
      hand.set(o * (0.25 + 0.13 * (pulls ? k * k : lift + (1 - f) * (1 - lift))), 0.05 + 0.17 * lift, mix(front + range * 0.55 + o * 0.08, front + range * (pulls ? k : 1 - f), moving));
      goal.set(o * 0.32, 0.5, -0.34); hand.lerp(goal, back * strike);
      goal.copy(prey); goal.z += GRIP; goal.x += tug * 0.03; goal.z += 0.05 * tug; hand.lerp(goal, out * strike);
      const up = max(lift, hits * strike);
      pole.set(o * 0.85, 0.75, 0.4);
      palm.set(o * -0.12, mix(-0.12, 0.35, up * (1 - out * strike)) - 0.15 * out * strike, -1);
      arm(s, 0, 1);
      // Legs
      const whole = !gone('thigh_' + s) && !gone('shin_' + s) && !gone('foot_' + s) ? 1 : 0, w = part(u + 0.5), draws = w < 0.5 ? soft(w / 0.5) : 1 - soft((w - 0.5) / 0.5), up2 = whole * draws * moving, kick = (1 - whole) * 0.05 * sin(time * (3 + wild * 4) + o * 2 + seed);
      foot.set(o * (0.16 + 0.12 * up2) - wind * 0.07 + kick, 0.075 + 0.04 * whole, 0.5 + surge + mix(0.86, 0.8, whole) - 0.3 * up2 - 0.03 * o + abs(kick) * -0.8);
      leg(s, o * (mix(0.4, 1.2, whole) + 1.6 * up2), -1.2, -o * (0.5 + 0.5 * up2), 1 - whole);
      P['shin_' + s].y = max(P['shin_' + s].y, 0.07);   // knees touch the ground
    }
    return max(0.24 + 0.12 * drift(time * 3, seed + 7) + pull * 0.12 + near * 0.15, back * 0.6, 0.3 * draws, 0.98 * cries, holds * (0.35 + 0.2 * sin(max(0, t - L) * 18)));
  }

  // On all fours like a spider, the back bent through, knees and elbows higher than it. The floor it stands on is y = 0 even when that is a ceiling: `under` = 1 then, it is bent over backwards and the feet go first.
  // Every limb keeps the place it took in the world until it is its turn, then it is thrown to where the body will be in the middle of the next step. The hips and the shoulders follow the limbs, so the trunk winds like that of a lizard, and sinks when a limb lands
  const LIMBS = [['R', 1, true, 0], ['L', -1, false, 0.07], ['L', -1, true, 0.5], ['R', 1, false, 0.57]].map(([s, o, front, at]) => ({ s, o, front, at, x: 0, z: 0, fromX: 0, fromZ: 0, t: -1, time: 0.15, high: 0.1, offX: 0, offZ: 0, lx: 0, lz: 0, lift: 0 }));
  const AIR = 0.44;   // share of a round each limb is in the air
  let planted = false, cock = 0, cocks = 1, fidgets = 1;
  function spider(one, dt, { habit, speed, gx, gz, blow, look, step: stepped }) {
    const m = one.manner, wild = m.wild ?? 0.6, side = habit.hand, before = under;
    moving += (min(1, speed / 0.5) - moving) * ease(dt, 10);
    under += ((one.over ?? 0) - under) * ease(dt, 9); flies += ((one.leaps ?? 0) - flies) * ease(dt, 14);
    near += (one.reach - near) * ease(dt, 5);
    const up = under > 0.5, flip = up ? -1 : 1, size = one.scale, ys = sin(one.yaw), yc = cos(one.yaw), stride = 1.22 * habit.beat * sqrt(max(0.3, speed / 3.2)), round_ = stride / max(speed, 0.2);   // m and s of one round
    const seenX = (x, z) => ((x - one.position.x) * yc - (z - one.position.z) * ys) / size * flip, seenZ = (x, z) => ((x - one.position.x) * ys + (z - one.position.z) * yc) / size;
    const placeX = (x, z) => one.position.x + (x * flip * yc + z * ys) * size, placeZ = (x, z) => one.position.z + (z * yc - x * flip * ys) * size;
    twitch(dt, wild);
    const n = blow?.name, L = blow?.lands ?? 0.4, T = blow?.time ?? 1, t = blow?.t ?? 0, on = blow ? soft(t / (L * 0.5)) * soft((T - t) / ((T - L) * 0.6)) : 0, dangle = n === 'dangle' ? soft(t / (L * 0.55)) : 0, hits = n === 'dangle' ? 0 : 1, out = hits * on * soft((t - L * 0.55) / (L * 0.45)), back = hits * on - out;
    // --- The limbs first
    const last = phase, restX = l => l.o * (l.front ? mix(0.33, 0.36, under) : mix(0.33, 0.35, under)), restZ = l => l.front ? mix(-0.36, 0.44, under) : mix(0.36, -0.42, under);
    if (speed > 0.25) phase += dt / round_ * 2 * PI;
    if (!planted || flies > 0.6 || (before > 0.5) !== up) {
      for (const l of LIMBS) { l.x = placeX(restX(l), restZ(l)); l.z = placeZ(restX(l), restZ(l)); l.t = -1; l.lift = 0; }
      planted = true;
    }
    fidgets -= dt;
    const airborne = () => LIMBS.filter(l => l.t >= 0).length, vx = speed * gx * flip, vz = speed * gz;
    let lands = 0;
    for (const l of LIMBS) {
      const u0 = part(last / (2 * PI) - l.at), u1 = part(phase / (2 * PI) - l.at), x = seenX(l.x, l.z), z = seenZ(l.x, l.z), off = hypot(x - restX(l) - l.offX, z - restZ(l) - l.offZ), its = speed > 0.25 && u1 < u0;
      // It is its turn, the body has turned or gone away from it, or it cannot keep still
      const bored = speed < 0.25 && fidgets < 0 && random() < 0.3;
      if (l.t < 0 && (its || off > 0.52 || speed < 0.25 && off > 0.13 && airborne() < 2 || bored)) {
        l.t = 0; l.fromX = l.x; l.fromZ = l.z; l.time = speed > 0.25 ? max(0.1, min(0.3, round_ * AIR * (0.9 + 0.2 * random()))) : 0.16 + 0.1 * random();
        l.high = (l.front ? 0.13 : 0.10) * (0.75 + 0.6 * random()); l.offX = (random() - 0.4) * 0.09 * l.o; l.offZ = (random() - 0.5) * 0.1;
        if (bored) fidgets = 0.5 + 1.8 * random();
      }
      if (l.t >= 0) {
        l.t += dt / l.time;
        const ahead = max(0, 1 - l.t) * l.time + (speed > 0.25 ? round_ * (1 - AIR) / 2 : 0), tx = restX(l) + l.offX + vx * ahead, tz = restZ(l) + l.offZ + vz * ahead, k = min(1, l.t), g = soft(k ** 0.85);
        const wx = placeX(tx, tz), wz = placeZ(tx, tz);
        l.x = l.fromX + (wx - l.fromX) * g; l.z = l.fromZ + (wz - l.fromZ) * g; l.lift = l.high * sin(PI * k ** 0.7) * min(1.6, 0.6 + off * 1.2);
        if (l.t >= 1) { l.t = -1; l.lift = 0; lands++; S.sink.v -= (0.22 + 0.3 * moving) * (l.front ? 1.2 : 0.8); S.dip.v += l.o * (0.5 + 0.9 * moving) * (l.front ? 1 : -0.7); if (flies < 0.3) stepped(l.front ? 0 : 1); }
      }
      l.lx = seenX(l.x, l.z); l.lz = seenZ(l.x, l.z);
    }
    S.sink.step(dt); S.dip.step(dt);
    const [hR, fL, hL, fR] = LIMBS, reach = (a, b) => max(-0.5, min(0.5, (b.lz - restZ(b)) - (a.lz - restZ(a))));
    const hips = follow(S.hips, reach(fR, fL) * 0.5, dt), ribs = follow(S.ribs, reach(hR, hL) * 0.3, dt), hipsRoll = follow(S.hipsRoll, (fL.lift - fR.lift) * 1.1, dt), ribsRoll = follow(S.ribsRoll, (hL.lift - hR.lift) * 1.3, dt);
    const breath = drift(time * 1.6, seed + 8) * 0.03 + 0.025 * sin(time * 5.2), shake = dangle * sin(time * 31) * (0.5 + 0.5 * drift(time * 5, seed)), sways = dangle * 0.12 * sin(time * 3.1), ground = 1 - flies, aside = (fR.lx + fL.lx + hR.lx + hL.lx) / 4, along_ = (fR.lz + fL.lz + hR.lz + hL.lz) / 4 - (restZ(fR) + restZ(hR)) / 2;
    // The hips, and the trunk leans from there: over a floor to the front, under a ceiling to the back
    const tilt = mix(mix(mix(-1.74, 1.02, under), 0.12, dangle), -0.7, flies) + breath * 0.5 + 0.35 * back - 0.1 * out + sways;
    P.pelvis.set((aside * 0.3) * ground, mix(mix(0.47, 0.31, under), 0.44, dangle) + S.sink.x * (1 - 0.5 * dangle) + 0.25 * flies + 0.05 * back, mix(mix(0.3, -0.14, under), -0.05, dangle) + max(-0.08, min(0.08, along_ * 0.35)) * ground);
    // Around its own length the trunk of one on all fours turns by z and winds to the sides by y of the world
    Q.pelvis.setFromEuler(e.set(0, hips * ground, (hipsRoll + S.dip.x * 0.5) * ground, 'YXZ')).multiply(q.setFromEuler(e.set(tilt, 0, 0)));
    const bent = mix(mix(0.40, 0.18, under), 0.14, dangle) - 0.12 * flies + breath + 0.25 * back - 0.2 * out + 0.12 * S.jerkY.x;
    // The chest turns against the hips. Seen from a trunk that lies, to the side is z and around itself is y
    const wind = (ribs - hips) * ground + side * (0.35 * out - 0.25 * back), rolls = (ribsRoll - hipsRoll + S.dip.x) * ground, lies = sin(tilt + bent * 0.5), stands = cos(tilt + bent * 0.5);
    turn('chest', bent, wind * stands + rolls * lies + S.jerkY.x * 0.2, rolls * stands - wind * lies + S.jerkZ.x * 0.15);
    // The head is held still over it and cocked, then it snaps to the other side
    if ((cocks -= dt) < 0) { cocks = 0.5 + 2.2 * random(); cock = (random() < 0.5 ? -1 : 1) * (0.15 + 0.6 * random()); }
    S.nod.step(dt); follow(S.loll, (m.neck ?? habit.tilt * 2.4) * 0.4 + cock, dt);
    const level = tilt + bent, wants = one.look * (1 - 2 * under) + (up ? 0.1 : 0.12);
    turn('head', 0, 0, 0);
    Q.head.setFromEuler(e.set(max(level - 1.2, min(level + 1.5, wants)) + S.nod.x + 0.12 * shake - 0.15 * out, look + ribs * 0.4 + S.jerkY.x * 1.1 + 0.35 * shake + drift(time * 1.1, seed + 4) * 0.2 * (1 - near), S.loll.x * (1 - 0.35 * near) + S.jerkZ.x * 1.2 + 0.2 * shake, 'YXZ'));
    sees(one, 1.1);
    if (up) { prey.x = -prey.x; prey.y = 0.9 - prey.y; }   // it hangs upside down
    for (const l of LIMBS) {
      const { s, o } = l;
      if (l.front) {
        const strike = o === side ? 1 : 0.15, free = max(dangle, flies), rise = l.lift / 0.13;
        raised[s].set(0, 0.035 * rise * moving, 0);
        hand.set(l.lx, PALM + l.lift, l.lz);
        goal.set(o * 0.34, 0.85, -0.2); hand.lerp(goal, back * strike);
        goal.copy(prey); goal.x += o * 0.1; hand.lerp(goal, out * strike);
        const shoulder = v.copy(at['arm_' + s]).applyQuaternion(Q.chest).add(P.chest);
        if (free > 0) { elbow.copy(shoulder); goal.copy(prey); goal.x += o * SIDE; goal.sub(elbow); const d = goal.length(); goal.multiplyScalar(min(UPPER + LOWER, d) * (0.88 + 0.1 * sin(time * 9 + o * 1.4)) / d).add(elbow); hand.lerp(goal, free); }
        // The elbow stands out over the hand
        pole.set(o * 0.95, mix(0.9, 0.55, under), mix(0.55, 0.3, under)).lerp(v.set(o, 0.1, 0.3), free);
        const flat = max(out * strike, free), droops = min(1, rise * 0.8);
        palm.set(o * mix(0.42, 0.6, under), mix(-0.1, -0.1, under) - 0.75 * droops, mix(-1, 0.8, under)).normalize().lerp(v.set(0, up ? 1 : -0.1, -1), flat);
        arm(s, 0, 1, up ? o * 0.9 * (1 - flat) - o * flat : -o);
        continue;
      }
      // A foot, on its toes, the knee is up beside the body
      const f = 'foot_' + s, thigh = 'thigh_' + s, shin = 'shin_' + s, rise = l.lift / 0.1;
      foot.set(l.lx, ankle + mix(0.05, 0.02, under) + l.lift, l.lz);
      goal.set(o * 0.24, 0.25, 0.75); foot.lerp(goal, flies);
      P[thigh].copy(at[thigh]).applyQuaternion(Q.pelvis).add(P.pelvis);
      two(P[thigh], foot, pole.set(o * 0.85, 1, mix(-0.45, 0.1, under)), upper, lower, knee);
      front.copy(bend);
      along(Q[thigh], P[thigh], knee, front); P[shin].copy(knee);
      along(Q[shin], knee, foot, front); P[f].copy(foot);
      Q[f].setFromEuler(e.set(-mix(0.5, 0.22, under) * ground - 1.1 * flies - 0.5 * rise * ground, -o * 0.6, 0, 'YXZ'));
    }
    return max(0.2 + 0.14 * drift(time * 3, seed + 7) + near * 0.15, 0.75 * dangle, 0.7 * flies, 0.6 * on * hits);
  }

  const clamber = createClamber({ at, P, Q, foot, hand, pole, palm, arm, leg, two, along, upper, lower, ankle });
  return {
    raised,
    reset() {
      clamber.reset();
      under = flies = 0; planted = false; cocks = random(); fidgets = random() * 2;
      phase = random() * 6; round = floor(phase / (2 * PI)) + floor(phase / (2 * PI) - 0.5); moving = near = held0 = runs = hard = spin = 0; facing = null; time = random() * 100; seed = random() * 50; was = null; jaw = 0.1;
      jerk = { y: 0, z: 0, next: random() * 4, until: 0 };
      for (const s of Object.values(S)) s.x = s.v = 0;
      raised.R.set(0, 0, 0); raised.L.set(0, 0, 0);
    },
    // Writes places and turns of all parts, seen from the figure. s = { habit, speed (m/s by its own size), gx, gz (the way it goes, seen from it), blow, look, step(foot) }
    pose(one, dt, s) {
      time += dt * (0.8 + 0.2 * hypot(1, s.speed));
      const { gait } = one.manner, by = one.yaw - (facing ?? one.yaw);
      facing = one.yaw;
      spin += (min(4, abs(by - Math.round(by / (2 * PI)) * 2 * PI) / dt) - spin) * ease(dt, 8);
      if (was === null) { runs = gait === 'run' ? 1 : 0; hard = one.manner.cast ?? 0; S.pitch.x = one.manner.hunch ?? 0.2; }
      if (was && was !== gait && (was === 'crawl' || gait === 'crawl')) one.blend(0.5); else if (was && was !== gait && (was === 'spider' || gait === 'spider')) one.blend(0.35);
      if (was !== 'spider' && gait === 'spider') { under = one.over ?? 0; planted = false; }
      was = gait;
      let open = gait === 'crawl' ? crawl(one, dt, s) : gait === 'spider' ? spider(one, dt, s) : walk(one, dt, s);
      open = max(open, clamber.step(one, dt, s.habit.hand));
      one.raised.R.copy(raised.R); one.raised.L.copy(raised.L);
      jaw += (max(0, open) - jaw) * ease(dt, 16);
      one.jaw = jaw;
    }
  };
}

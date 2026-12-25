// How the dead walk: they shuffle with one leg behind, run with their arms loose, crawl when they have no legs, climb out of the ground, and strike, grab, slam, spit. For figures of puppet.js without a person.
//   one.manner = { gait: 'shamble' | 'run' | 'crawl', limp: -1 left to 1 right leg, hunch: rad forwards, reach: 0 to 1 how high the arms are held, sway: 0 to 1, wild: 0 to 1 how much it twitches, wide: rad arms are away from the body };
//   one.climb = 0 to 1 while it digs itself out, the game brings one.sunk to 0 meanwhile;  one.strike({ name: 'swipe' | 'grab' | 'slam' | 'spit' | 'scream', time, lands });  one.jaw comes out of it
// Everything is seen from the figure here: right, up, back, and turns as in puppet.js: a limb goes to the front by plus, the trunk by minus
import * as THREE from 'three';

const { sin, cos, min, max, abs, sqrt, PI, exp, hypot } = Math, soft = k => { k = max(0, min(1, k)); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;
// 0 to 1 at `up`, back to 0 at the end
const bump = (t, from, up, down, end) => soft((t - from) / (up - from)) * soft((end - t) / (end - down));
// A slow random way between -1 and 1
const drift = (t, seed) => (sin(t * 1.1 + seed) + sin(t * 1.93 + seed * 2.7) + sin(t * 0.47 + seed * 5.1)) / 3;

export function createUndead({ at, P, Q, along, hip, upper, lower, ankle, parentOf }) {
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), foot = new THREE.Vector3(), knee = new THREE.Vector3(), bend = new THREE.Vector3(), hand = new THREE.Vector3(), elbow = new THREE.Vector3(), front = new THREE.Vector3();
  const UPPER = -at.fore_R.y, LOWER = -at.hand_R.y;
  let phase = 0, step = 0, moving = 0, near = 0, time = 0, seed = 0, was = null, jaw = 0.1;
  const turn = (name, x, y, z) => { const p = parentOf(name); P[name].copy(at[name]).applyQuaternion(Q[p]).add(P[p]); Q[name].copy(Q[p]).multiply(q.setFromEuler(e.set(x, y, z, 'YXZ'))); };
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
  // The foot stands at `foot`, the knee looks to the front and `out`
  function leg(side, out, pitch, yaw) {
    const thigh = 'thigh_' + side, shin = 'shin_' + side, sole = 'foot_' + side;
    P[thigh].copy(at[thigh]).applyQuaternion(Q.pelvis).add(P.pelvis);
    front.set(out, 0, -1);
    two(P[thigh], foot, front, upper, lower, knee);
    front.copy(bend);
    along(Q[thigh], P[thigh], knee, front); P[shin].copy(knee);
    along(Q[shin], knee, foot, front); P[sole].copy(foot);
    Q[sole].setFromEuler(e.set(pitch, yaw, 0, 'YXZ'));
  }
  // The hand is at `hand`, the elbow goes to `pole`
  function arm(side, pole, flat) {
    const a = 'arm_' + side, f = 'fore_' + side, h = 'hand_' + side;
    P[a].copy(at[a]).applyQuaternion(Q.chest).add(P.chest);
    two(P[a], hand, pole, UPPER, LOWER, elbow);
    front.copy(bend).negate();
    along(Q[a], P[a], elbow, front); P[f].copy(elbow);
    along(Q[f], elbow, hand, front); P[h].copy(hand);
    Q[h].copy(Q[f]).multiply(q.setFromEuler(e.set(flat, 0, 0)));
  }

  function walk(one, dt, { habit, speed, gx, gz, blow, look, step: stepped }) {
    const m = one.manner, run = m.gait === 'run' ? 1 : 0, limp = abs(m.limp ?? 0), bad = (m.limp ?? 0) < 0 ? -1 : 1, wild = m.wild ?? 0.2, climb = one.climb ?? 1;
    moving += (min(1, speed / (run ? 1.6 : 0.5)) - moving) * (1 - exp(-dt * 7));
    near += (one.reach - near) * (1 - exp(-dt * 5));
    const stride = (run ? 0.92 : 0.5) * habit.beat * sqrt(max(0.5, speed / (run ? 3.6 : 1)));
    phase += speed * dt / stride * PI;
    if (Math.floor(phase / PI) !== step) { step = Math.floor(phase / PI); stepped(step & 1); }
    // How far each blow is: back = it gathers, down = it goes out
    const n = blow?.name, t = blow?.t ?? 0, L = blow?.lands ?? 0.4, T = blow?.time ?? 1, on = blow ? soft(t / (L * 0.4)) * soft((T - t) / (T - L) / 0.7) : 0, down = blow ? soft((t - L * 0.62) / (L * 0.38)) : 0, back = on * (1 - down), out = on * down;
    const is = x => n === x ? 1 : 0, swipe = is('swipe'), grab = is('grab'), slam = is('slam'), spit = is('spit'), scream = is('scream');
    // The trunk falls onto the bad leg and is thrown up again by the good one
    const heavy = cos(phase) * bad, onBad = max(0, heavy) * limp * moving, shake = wild * (drift(time * 6, seed) * 0.6 + drift(time * 13, seed + 3) * 0.4), sway = (m.sway ?? 0.5) * (1 - run * 0.5);
    const lean = (m.hunch ?? 0.2) + run * 0.12 * moving + out * (0.42 * slam + 0.26 * swipe + 0.3 * grab + 0.34 * spit) - back * (0.38 * slam + 0.14 * swipe + 0.12 * grab + 0.42 * spit) - on * scream * 0.32;
    const y = hip - 0.035 - 0.05 * lean - (0.025 + 0.055 * run) * moving - (1 - abs(sin(phase))) * (0.03 + 0.02 * run) * moving - onBad * 0.05 - out * (0.1 * slam + 0.05 * grab) + (run ? abs(sin(phase)) * 0.045 * moving : 0);
    P.pelvis.set(sin(phase) * -0.03 * sway * moving + bad * onBad * 0.05 + drift(time, seed) * 0.018 * sway, y, -0.02 * lean);
    const swing = cos(phase) * moving;
    Q.pelvis.setFromEuler(e.set(-lean * 0.38, -swing * (0.12 + 0.1 * run), sin(phase) * 0.05 * sway * moving - bad * onBad * 0.13, 'YXZ'));
    const side = habit.hand;
    turn('chest', -lean * 0.62 - habit.lean + sin(phase * 2) * 0.03 * moving + shake * 0.05, swing * (0.2 + 0.16 * run) + drift(time * 0.8, seed + 1) * 0.12 * sway + swipe * side * (-0.42 * back + 0.5 * out), bad * onBad * 0.16 + drift(time * 0.7, seed + 2) * 0.07 * sway + habit.tilt * 0.25);
    const twitch = max(0, drift(time * 2.3, seed + 9) - 0.62) * 2.4 * wild;
    turn('head', lean * 0.86 + habit.lean + one.look - 0.05 + shake * 0.12 - back * 0.1 * slam - out * 0.3 * (grab + spit) + on * scream * 0.42 + back * spit * 0.35, -swing * 0.12 + look + drift(time * 0.9, seed + 4) * 0.2 * (1 - near) + twitch, habit.tilt * 1.6 + drift(time * 0.6, seed + 5) * 0.16 * sway + twitch * 0.5);
    for (const [s, o] of [['R', 1], ['L', -1]]) {
      const forth = cos(phase - 0.5) * -o * moving, mine = habit.hand === o ? 1 : 0, loose = drift(time * 1.2, seed + 6 + o), held = (m.reach ?? 0.3) * (mine ? 1.25 : 0.7);
      let up = 0.05 + lean * 0.75 + forth * (0.16 + 0.75 * run) + loose * 0.1 + held * 0.95, bent = 0.22 + held * 0.75 + run * moving * (0.55 + 0.35 * forth) + habit.bent * 0.4 * o + loose * 0.12, wide = (m.wide ?? 0.12) + habit.wide * 0.6 + run * 0.12 * moving, twist = 0.15 * held, wrist = 0.15 + held * 0.3 + loose * 0.2;
      up = mix(up, 1.42 + lean * 0.5 + forth * 0.1 + loose * 0.12 - o * habit.tilt, near); bent = mix(bent, 0.35 + 0.2 * mine + loose * 0.12, near); wide = mix(wide, 0.06, near); wrist = mix(wrist, -0.25, near);
      const share = swipe * (mine ? 1 : 0.2);
      up = mix(up, 2.35, back * share); bent = mix(bent, 1.15, back * share); wide = mix(wide, 0.75, back * share);
      up = mix(up, 0.95 + lean * 0.5, out * share); bent = mix(bent, 0.18, out * share); wide = mix(wide, -0.42, out * share);
      up = mix(up, 1.15, back * grab); bent = mix(bent, 1.0, back * grab); wide = mix(wide, 0.6, back * grab);
      up = mix(up, 1.5 + lean * 0.6, out * grab); bent = mix(bent, 0.3 + 0.4 * soft((t - L) / 0.2), out * grab); wide = mix(wide, -0.1, out * grab);
      up = mix(up, 2.95, back * slam); bent = mix(bent, 0.75, back * slam); wide = mix(wide, 0.12, back * slam);
      up = mix(up, 0.85 + lean * 0.5, out * slam); bent = mix(bent, 0.12, out * slam); wide = mix(wide, -0.12, out * slam);
      up = mix(up, -0.35, on * (scream + spit * 0.8)); bent = mix(bent, 0.75, on * (scream + spit * 0.8)); wide = mix(wide, 0.55, on * (scream + spit * 0.8));
      if (climb < 1) {   // hands first, then they push the ground away
        const high = 1 - soft((climb - 0.42) / 0.3), claw = sin(time * 7 + o * 1.4) * 0.22 * (1 - climb);
        up = mix(up, mix(0.35, 2.9 + claw, high), 1 - soft((climb - 0.85) / 0.15)); bent = mix(bent, mix(0.5, 0.45 - claw, high), 1 - soft((climb - 0.85) / 0.15)); wide = mix(wide, mix(0.55, 0.12, high), 1 - soft((climb - 0.85) / 0.15));
      }
      turn('arm_' + s, up, twist * o, wide * o);
      turn('fore_' + s, max(0.05, bent), 0, 0);
      turn('hand_' + s, wrist, 0, 0);
      // The bad leg stays behind and is dragged after the good one, on its toes
      const lame = o === bad ? limp : 0, stance = run ? 0.42 : mix(0.62, 0.5, lame), u = (((phase / (2 * PI) - (o > 0 ? 0 : 0.5)) % 1) + 1) % 1, stands = u < stance, k = stands ? u / stance : (u - stance) / (1 - stance), f = k * k * (3 - 2 * k), reach = stride * moving * (1 - 0.25 * lame);
      const far = reach * stance * 2 * (stands ? 0.5 - k : f - 0.5) - 0.17 * lame * moving, lift = stands ? 0 : sin(PI * k) * (0.045 + 0.24 * run) * moving * (1 - 0.92 * lame);
      const heel = stands && k > 0.66 ? (k - 0.66) * (0.14 + 0.25 * run) * moving : 0;
      foot.set(o * (0.13 + 0.04 * lame - 0.05 * run * moving) + gx * far + (slam + grab) * on * o * 0.05, ankle + lift + heel + 0.035 * lame * moving, (1 - moving) * o * 0.07 + gz * far + (out * (swipe + grab + slam) * (o === side ? -0.2 : 0.12)));
      leg(s, o * (0.16 + 0.25 * lame), (stands ? (k < 0.2 ? 0.16 * (1 - k * 5) * (1 - lame) : k > 0.6 ? -(k - 0.6) * (1.1 + run) : 0) : mix(-0.5 - 0.5 * run, 0.16, f)) * moving - 0.3 * lame * moving, -o * (0.16 + 0.55 * lame));
    }
    const chew = 0.16 + 0.1 * drift(time * 3, seed + 7) + near * 0.16;
    return max(chew, on * (0.32 * swipe + 0.55 * grab * (1 - 0.8 * soft((t - L) / 0.08)) + 0.5 * slam + 0.62 * spit * out + 0.2 * spit * back + 0.62 * scream), climb < 1 ? 0.4 : 0);
  }

  // On its chest, pulled by one hand after the other. Legs that are there trail behind
  function crawl(one, dt, { habit, speed, blow, look, step: stepped }) {
    const m = one.manner, wild = m.wild ?? 0.2;
    moving += (min(1, speed / 0.3) - moving) * (1 - exp(-dt * 6));
    near += (one.reach - near) * (1 - exp(-dt * 5));
    const stride = 0.42;
    phase += speed * dt / stride * PI;
    if (Math.floor(phase / PI) !== step) { step = Math.floor(phase / PI); stepped(step & 1); }
    const L = blow?.lands ?? 0.4, T = blow?.time ?? 1, t = blow?.t ?? 0, on = blow ? soft(t / (L * 0.5)) * soft((T - t) / (T - L)) : 0, out = blow ? on * soft((t - L * 0.6) / (L * 0.4)) : 0, back = on - out, roll = sin(phase) * moving, side = habit.hand;
    P.pelvis.set(roll * 0.03, 0.135 + 0.012 * abs(roll), 0.52);
    Q.pelvis.setFromEuler(e.set(-1.42, roll * 0.1, roll * 0.16, 'YXZ'));
    turn('chest', 0.3 + 0.1 * abs(cos(phase)) * moving + 0.28 * on, -roll * 0.1, -roll * 0.22 + side * 0.1 * on);
    turn('head', 0.62 - 0.2 * on + one.look * 0.5 + drift(time * 1.4, seed) * 0.12, look * 0.6 + drift(time * 1.1, seed + 4) * 0.25, habit.tilt * 1.5 + drift(time * 0.8, seed + 5) * 0.2);
    for (const [s, o] of [['R', 1], ['L', -1]]) {
      // From far in front of the shoulder to beside the ribs, then over the ground to the front again
      const u = (((phase / (2 * PI) - (o > 0 ? 0 : 0.5)) % 1) + 1) % 1, pulls = u < 0.58, k = pulls ? u / 0.58 : (u - 0.58) / 0.42, f = k * k * (3 - 2 * k), strike = o === side ? 1 : 0;
      hand.set(o * (0.27 + 0.05 * sin(PI * k) * (pulls ? 0 : 1)), 0.05 + (pulls ? 0 : sin(PI * k) * 0.12 * moving), pulls ? mix(-0.62, -0.1, k) : mix(-0.1, -0.62, f));
      hand.x = mix(hand.x, o * 0.3, back * strike); hand.y = mix(hand.y, 0.55, back * strike); hand.z = mix(hand.z, -0.3, back * strike);
      hand.x = mix(hand.x, -o * 0.02, out * strike); hand.y = mix(hand.y, 0.3, out * strike); hand.z = mix(hand.z, -0.86, out * strike);
      arm(s, v.set(o * 0.9, 0.55, 0.35).clone(), 0.5 + 0.3 * (pulls ? 0 : 1));
      const lazy = o > 0 ? 0.2 : 0.75;
      foot.set(o * (0.17 + 0.07 * lazy) + roll * 0.05, 0.075, 0.52 + 0.78 - 0.13 * lazy - 0.05 * o * roll);
      leg(s, o * 1.2, -1.2, -o * 0.5);
      // Knees touch the ground
      P['shin_' + s].y = max(P['shin_' + s].y, 0.07);
    }
    return max(0.2 + 0.12 * drift(time * 3, seed + 7) + near * 0.15, on * 0.5) + 0 * wild;
  }

  return {
    reset() { phase = Math.random() * 6; step = Math.floor(phase / PI); moving = near = 0; time = Math.random() * 100; seed = Math.random() * 50; was = null; jaw = 0.1; },
    // Writes places and turns of all parts, seen from the figure. s = { habit, speed (m/s by its own size), gx, gz (the way it goes, seen from it), blow, look, step(foot) }
    pose(one, dt, s) {
      time += dt * (0.8 + 0.2 * hypot(1, s.speed));
      const { gait } = one.manner;
      if (was && was !== gait && (was === 'crawl' || gait === 'crawl')) one.blend(0.5);
      was = gait;
      const open = gait === 'crawl' ? crawl(one, dt, s) : walk(one, dt, s);
      jaw += (max(0, open) - jaw) * (1 - exp(-dt * 16));
      one.jaw = jaw;
    }
  };
}

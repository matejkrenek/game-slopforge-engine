// How hands hold things, as data, and hands that go smoothly from one hold to another.
//   const hands = createHands(arms, grips, name => nodes[name]);
//   hands.hold('right', 'pistol'); hands.hold('left', 'magazine', { time: 0.25 });
//   hands.finger = true;                                    the finger goes to the trigger
//   hands.update(dt, valuesOf(spec, weapon.state));         after the parts have moved
// One grip: {
//   id, name, hand: 'right' | 'left',
//   part: name of the part it holds. Its place is in the coordinates of that part, so the hand goes with it. '' = the space of the arms
//   at: [x, y, z] of the wrist in metres, turn: [x, y, z] degrees (order YXZ), an unturned hand has its fingers to -Z and its back up
//   fingers: { thumb, index, middle, ring, little }, each [curl, curl, curl, spread, roll] in degrees added to a resting hand, see arms.js
//     or { off: [...], by: 'trigger', poses: [[value, [...]], ...] } = follows a number of the weapon (weapon/pose.js, valuesOf), `off` is where it lies until hands.finger is true
//   way: [x, y, z] metres it makes a detour by when it comes or leaves, so that it does not go through things
//   show: [parts] what the editor leaves visible, touch: [grips] of the other hand it lies on
// }
import * as THREE from 'three';
import { openStore } from '../lib/store.js';
import { FINGERS } from './arms.js';
import { glide } from './spring.js';

const RAD = Math.PI / 180, ZERO = [0, 0, 0, 0, 0], soft = k => k * k * (3 - 2 * k);
const HALF = 60 * RAD;   // from this half of a turn on, a hand thinks which way round it goes
const PALM = new THREE.Vector3(0, -0.015, -0.075);   // its middle, from the wrist of an unturned hand
const blend = (a, b, k) => ZERO.map((_, i) => (a[i] ?? 0) + ((b[i] ?? 0) - (a[i] ?? 0)) * k);

// When a finger sets out for a new grip, as a part of the whole way: thumb and index lead, the little one comes last, and each goes from the knuckle to the tip
const LATE = { thumb: 0, index: 0.04, middle: 0.12, ring: 0.2, little: 0.27 }, EACH = 0.05, SPAN = 1 - LATE.little - 2 * EACH;
const own = (k, f, joint) => soft(Math.min(1, Math.max(0, (k - LATE[f] - Math.min(joint, 2) * EACH) / SPAN)));
// Fingers are never quite still. Degrees
const alive = (t, f, joint) => { const n = FINGERS.indexOf(f) * 2.3 + joint * 0.7; return Math.sin(t * 1.1 + n) * 0.5 + Math.sin(t * 2.7 + n * 1.9) * 0.3; };

export function fingerOf(f, values = {}, on = 1) {
  if (!f) return ZERO;
  if (Array.isArray(f)) return f;
  const v = values[f.by] ?? 0, { poses } = f;
  let i = 1;
  while (i < poses.length - 1 && v > poses[i][0]) i++;
  const [a, from] = poses[i - 1], [b, to] = poses[i] ?? poses[0];
  const now = blend(from, to, b === a ? 0 : Math.min(1, Math.max(0, (v - a) / (b - a))));
  return on < 1 && f.off ? blend(f.off, now, on) : now;
}
export const turnOf = (turn, q = new THREE.Quaternion()) => q.setFromEuler(new THREE.Euler(turn[0] * RAD, turn[1] * RAD, turn[2] * RAD, 'YXZ'));

export function createHands(arms, grips, nodeOf) {
  const all = new Map(grips.map(g => [g.id, g])), over = new Map(), known = id => over.get(id) ?? all.get(id), inverse = new THREE.Matrix4(), m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), scale = new THREE.Vector3(), axis = new THREE.Vector3(), turnBy = new THREE.Quaternion(), axisTurn = new THREE.Quaternion(), middle = new THREE.Quaternion(), rootTurn = new THREE.Quaternion();
  const sides = Object.fromEntries(['right', 'left'].map(side => [side, { arm: arms[side], grip: null, from: null, k: 1, time: 0.25 }]));
  let on = 0, values = {}, clock = 0;
  // Where a grip puts the hand now, in the space of the arms
  function read(grip, out = { at: new THREE.Vector3(), turn: new THREE.Quaternion(), fingers: {} }) {
    out.at.set(...grip.at);
    if (grip.quaternion) out.turn.copy(grip.quaternion); else turnOf(grip.turn, out.turn);
    const node = grip.part && nodeOf(grip.part);
    if (node) {
      node.updateWorldMatrix(true, false);
      m.compose(out.at, out.turn, one).premultiply(node.matrixWorld).premultiply(inverse).decompose(out.at, out.turn, scale);
    }
    for (const f of FINGERS) out.fingers[f] = fingerOf(grip.fingers[f], values, soft(on));
    return out;
  }
  // Half a turn can go either way and the shorter one may be the one no arm can do. A forearm turns over with the thumb up, never with it down
  function wrongWay(side, from, by) {
    if (by.w < 0) by.set(-by.x, -by.y, -by.z, -by.w);
    const half = Math.acos(Math.min(1, by.w));
    if (half < HALF) return false;
    const thumb = angle => far.set(side === 'left' ? 1 : -1, 0, 0).applyQuaternion(middle.copy(from).multiply(axisTurn.setFromAxisAngle(axis, angle))).applyQuaternion(rootTurn).y;
    axis.set(by.x, by.y, by.z).normalize(); arms.root.getWorldQuaternion(rootTurn);
    return thumb(half - Math.PI) > thumb(half) + 0.3;
  }
  // Moves of a hand on top of its grip: where they go and where they are now
  const shifts = Object.fromEntries(['right', 'left'].map(side => [side, { to: { at: ZERO, turn: ZERO, fingers: {} }, at: [0, 0, 0].map(() => glide(0.3)), turn: [0, 0, 0].map(() => glide(0.3)), fingers: Object.fromEntries(FINGERS.map(f => [f, ZERO.map(() => glide(0.3))])) }]));
  const far = new THREE.Vector3();
  // The pose with the shift added. The pose itself stays as it is, because the next hold() starts from it
  function shifted(side, pose, dt) {
    const { to, at, turn, fingers } = shifts[side], { part } = sides[side].grip, node = part && nodeOf(part);
    const move = at.map((g, i) => g.step(to.at[i], dt)), angle = turn.map((g, i) => g.step(to.turn[i], dt)), out = { at: pose.at.clone(), turn: pose.turn.clone(), fingers: {} };
    far.set(...move);
    if (node) far.transformDirection(m.copy(node.matrixWorld).premultiply(inverse)).multiplyScalar(Math.hypot(...move));
    // Around the palm, that is what touches the thing
    out.at.add(far).add(far.copy(PALM).applyQuaternion(out.turn));
    out.turn.multiply(turnOf(angle, turnBy));
    out.at.sub(far.copy(PALM).applyQuaternion(out.turn));
    for (const f of FINGERS) { const more = fingers[f].map((g, i) => g.step(to.fingers[f]?.[i] ?? 0, dt)); out.fingers[f] = f === 'index' && hands.finger ? pose.fingers[f] : more.map((x, i) => x + (pose.fingers[f][i] ?? 0)); }
    return out;
  }
  const refresh = () => { for (const s of Object.values(sides)) if (s.grip) s.grip = known(s.grip.id) ?? s.grip; };
  const hands = {
    arms, grips: all, sides, finger: false,
    life: 1,                                // how much fingers move on their own, 0 = still, and hands are where they should be at once
    fingerTime: 0.07,                       // how long the finger takes to the trigger, s
    get onTrigger() { return on; },
    // A new grip, or another shape of one that a hand may be holding right now
    add(grip) { all.set(grip.id, grip); refresh(); },
    // Grips that take the place of those with the same id as long as something is on the weapon, such as another hold of the left hand on a grip under the handguard. A list of all of them, [] = none
    replace(list) { over.clear(); for (const grip of list) over.set(grip.id, grip); refresh(); },
    // null = the arm is not seen. time = 0 at once, free = true lets the part go, so that it does not take the hand along when it flies away
    hold(side, id, { time = 0.28, free = false } = {}) {
      const s = sides[side], next = id === null ? null : known(id);
      if (next === undefined) throw new Error(`There is no grip "${id}", there are: ${[...all.keys()].join(', ')}`);
      if (next === s.grip) return;
      // From where it is now, even in the middle of another way. It is kept in the coordinates of the part it leaves
      if (s.grip && next && time > 0) {
        const { at, turn, fingers } = s.pose, part = free ? '' : s.grip.part, node = part && nodeOf(part);
        arms.root.updateWorldMatrix(true, false);
        m.compose(at, turn, one).premultiply(arms.root.matrixWorld);
        if (node) { node.updateWorldMatrix(true, false); m.premultiply(inverse.copy(node.matrixWorld).invert()); }
        const a = new THREE.Vector3(), q = new THREE.Quaternion();
        if (!node) { a.copy(at); q.copy(turn); } else m.decompose(a, q, scale);
        s.from = { part, at: a.toArray(), quaternion: q, fingers: structuredClone(fingers), way: s.grip.way };
        s.time = time;
        // It keeps the speed it had, so a move that is broken off turns into the next one
        // A hand that only rode on a part needs none, it still rides on it
        const own = free || s.k < 1;
        s.round = null;
        s.push = own && s.speed ? s.speed.clone().multiplyScalar(time) : null; s.twist = own && s.spin ? s.spin.clone().multiplyScalar(time) : null;
        s.k = 0;
      } else { s.from = null; s.k = 1; }
      s.grip = next;
    },
    // A small move of a hand on the thing it holds, on top of its grip: { at: [x, y, z] metres along the axes of the part, turn: [x, y, z] degrees around the palm, fingers: { ring: [curl, ...] added }, time: how long it takes, s }.
    // What is not given stays as it is, null = back to the grip
    shift(side, to) {
      const s = shifts[side], { at, turn, fingers, time = 0.3 } = to ?? { at: ZERO, turn: ZERO, fingers: Object.fromEntries(FINGERS.map(f => [f, ZERO])) };
      if (at) { s.to.at = at; for (const g of s.at) g.time = time; }
      if (turn) { s.to.turn = turn; for (const g of s.turn) g.time = time; }
      for (const f in fingers) { s.to.fingers[f] = fingers[f]; for (const g of s.fingers[f]) g.time = time; }
    },
    gripOf: side => sides[side].grip?.id ?? null,
    still: side => sides[side].k >= 1,
    update(dt = 0, now = {}) {
      values = now; clock += dt;
      const step = dt / hands.fingerTime;
      on = Math.max(0, Math.min(1, on + (hands.finger ? step : -step * 0.35)));
      arms.root.updateWorldMatrix(true, false);
      for (const [side, s] of Object.entries(sides)) {
        const seen = s.arm.root.visible;
        s.arm.root.visible = !!s.grip;
        if (!s.grip) continue;
        inverse.copy(arms.root.matrixWorld).invert();
        const pose = s.pose = read(s.grip);
        if (s.from) {
          s.k = Math.min(1, s.k + dt / s.time);
          const k = soft(s.k), a = read(s.from), swing = Math.sin(Math.PI * k);
          pose.at.lerpVectors(a.at, pose.at, k);
          // The turn keeps the way round it has begun, also when both ends move and the other way becomes shorter
          turnBy.copy(a.turn).invert().multiply(pose.turn);
          if (s.round ? turnBy.dot(s.round) < 0 : wrongWay(side, a.turn, turnBy)) turnBy.set(-turnBy.x, -turnBy.y, -turnBy.z, -turnBy.w);
          s.round = (s.round ?? new THREE.Quaternion()).copy(turnBy);
          const half = Math.acos(Math.max(-1, Math.min(1, turnBy.w)));
          if (half > 1e-4) pose.turn.copy(a.turn).multiply(axisTurn.setFromAxisAngle(axis.set(turnBy.x, turnBy.y, turnBy.z).normalize(), 2 * half * k));
          for (let i = 0; i < 3; i++) pose.at.setComponent(i, pose.at.getComponent(i) + swing * ((s.from.way?.[i] ?? 0) * (1 - k) + (s.grip.way?.[i] ?? 0) * k));
          if (s.push) {
            const left = s.k * (1 - s.k) ** 3;
            pose.at.addScaledVector(s.push, left);
            if (s.twist.lengthSq() > 1e-8) pose.turn.premultiply(turnBy.setFromAxisAngle(axis.copy(s.twist).normalize(), s.twist.length() * left));
          }
          // Fingers open on the way
          for (const f of FINGERS) pose.fingers[f] = ZERO.map((_, i) => { const part = own(s.k, f, i), v = (a.fingers[f][i] ?? 0) + ((pose.fingers[f][i] ?? 0) - (a.fingers[f][i] ?? 0)) * part; return i < 3 ? v * (1 - 0.55 * Math.sin(Math.PI * part)) : v; });
          if (s.k >= 1) s.from = null;
        }
        for (const f of FINGERS) if (f !== 'index' || !hands.finger) pose.fingers[f] = ZERO.map((_, i) => (pose.fingers[f][i] ?? 0) + (i < 3 ? hands.life * alive(clock, f, i) : 0));
        // The speed of the hand, for the next hold()
        if (dt > 0 && s.last) {
          s.speed = (s.speed ?? new THREE.Vector3()).copy(pose.at).sub(s.last.at).divideScalar(dt);
          turnBy.copy(pose.turn).multiply(axisTurn.copy(s.last.turn).invert());
          if (turnBy.w < 0) turnBy.set(-turnBy.x, -turnBy.y, -turnBy.z, -turnBy.w);
          s.spin = (s.spin ?? new THREE.Vector3()).set(turnBy.x, turnBy.y, turnBy.z).multiplyScalar(2 / dt);
        }
        if (dt > 0 || !s.last) s.last = { at: pose.at.clone(), turn: pose.turn.clone() };
        s.arm.quick = s.grip.fingers.index?.by === 'trigger' && hands.finger ? ['index'] : null;
        s.arm.set(shifted(side, pose, dt), seen && hands.life ? dt : 0);
      }
    }
  };
  return hands;
}

// Grips of one thing with the changes saved in the Objects view: onList(grips) now and after every change
export function openGrips(id, grips, onList, onStatus = () => {}) {
  const of = g => id + '-' + g.id;
  let saved = new Map();
  const list = () => grips.map(g => saved.get(of(g)) ?? g);
  const store = openStore(docs => { saved = new Map(docs.map(d => [d.id, d.grip])); onList(list()); }, onStatus, 'grips', d => d?.id?.startsWith(id + '-') && Array.isArray(d.grip?.at) && FINGERS.every(f => d.grip.fingers?.[f]));
  return {
    list, ready: store.ready,
    changed: g => saved.has(of(g)),
    save(grip) { store.save({ id: of(grip), grip }); },
    reset(grip) { store.remove(of(grip)); }
  };
}

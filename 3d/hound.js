// Dogs on joints, for a crowd of them: they sneak, trot, gallop, leap at somebody and bite, give way where they are hit, go on with fewer legs and fall down limp. The same as puppet.js for an animal on four legs, and a figure of it can be used in the same way.
//   const hounds = createHounds(await loadModel(url), { solids: person.walls, onStep, onLand, onThud }), crowd = createCrowd(scene, { hound: model }, {});
//   const one = hounds.add({ x, z, yaw });  crowd.add('hound', one);  one.move(vx, vz, dt) ... one.strike({ name: 'pounce', time, lands, go }) ... one.hit('head', way, power); one.fall({ part, way, power }); hounds.update(dt);
// The model stands on its four legs and looks to -Z. Its parts have the names of PARTS: arm, fore and hand are the front leg from the shoulder, the elbow and the wrist down, thigh, shin and foot the back one from the hip, the knee and the hock. `rest` in its extras says where each joint is, m.
// Every part is turned against that pose, so without a turn it stands as the model does. The neck has no part of its own: the skin bends between the chest and the head
// one.manner = { hunch: 0 to 1 how low it goes: it sneaks, and when it stands it stares and growls }, one.prey = Vector3 in the world it looks at, one.look = rad up
// one.mount = null or how it gets onto a thing, see moves/clamber.js: it leaps
import * as THREE from 'three';
import { limit } from './joints.js';
import { LEAP } from './moves/clamber.js';
import { PARTS } from './puppet.js';
import { createRagdoll } from './ragdoll.js';
import { spring } from './spring.js';

const { sin, cos, min, max, abs, sqrt, atan2, hypot, exp, random, PI } = Math, clamp = (x, a = 0, b = 1) => max(a, min(b, x)), soft = k => { k = clamp(k); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;
const PARENT = Object.fromEntries(PARTS.map(p => { const [k, s] = p.split('_'), up = { chest: 'pelvis', head: 'chest', arm: 'chest', fore: 'arm', hand: 'fore', thigh: 'pelvis', shin: 'thigh', foot: 'shin' }[k]; return [p, up && (['arm', 'fore', 'thigh', 'shin'].includes(up) ? `${up}_${s}` : up)]; }));
// Its legs: parts from the top, share of the step they are apart when it walks, trots and gallops
const LEGS = [
  { id: 'thigh_L', parts: ['thigh_L', 'shin_L', 'foot_L'], o: -1, front: false, off: [0, 0, 0] }, { id: 'arm_L', parts: ['arm_L', 'fore_L', 'hand_L'], o: -1, front: true, off: [0.25, 0.5, 0.5] },
  { id: 'thigh_R', parts: ['thigh_R', 'shin_R', 'foot_R'], o: 1, front: false, off: [0.5, 0.5, 0.13] }, { id: 'arm_R', parts: ['arm_R', 'fore_R', 'hand_R'], o: 1, front: true, off: [0.75, 1, 0.64] }
];
const PACES = [[0, 0.9], [1, 1.35], [2.5, 2.2], [6, 2.9], [9, 3.4]];   // steps of one leg a second at m/s
const paceOf = v => { for (let i = 1; i < PACES.length; i++) { const [a, p] = PACES[i - 1], [b, q] = PACES[i]; if (v < b) return mix(p, q, (v - a) / (b - a)); } return PACES.at(-1)[1]; };
export const FLOORED = 1.45;   // s from being thrown over until it stands again
const STRAYS = 0.24;          // m a paw may be from where it should stand
const UNDER = 0.12;          // m further under the body the back paws step when it goes than where they stand
const DROP = 0.4;             // m the end of the trunk goes down that has no legs any more

// Where the joints of a model are, null = it stands like a person and says nothing
export function restOf(model) {
  let rest = null;
  model.root.traverse(o => { if (o.userData?.rest) ({ rest } = o.userData); });
  return rest && Object.fromEntries(PARTS.map(p => [p, new THREE.Vector3(...rest[p])]));
}

// most = the largest number of dogs, onStep(one, foot, speed), onLand(one) = its strike is where it reaches, onThud(one, part, speed, [x, y, z]) = a part of a falling one hits something. model may also be the joints themselves, as restOf() gives them
export function createHounds(model, { most = 12, solids = [], onStep = () => {}, onLand = () => {}, onThud = () => {} } = {}) {
  const rest = model.root ? restOf(model) : model, list = [], spare = [], late = new Map();
  const at = Object.fromEntries(PARTS.map(p => [p, PARENT[p] ? rest[p].clone().sub(rest[PARENT[p]]) : rest[p].clone()]));
  const BASE = new THREE.Vector3(0, mix(rest.arm_R.y, rest.head.y, 0.25), mix(rest.arm_R.z, rest.head.z, 0.12)), base = BASE.clone().sub(rest.chest), NECK = rest.head.clone().sub(BASE);   // where the neck begins, seen from the chest, and from there to the head
  const HEIGHT = rest.chest.y, BETWEEN = rest.thigh_R.z - rest.arm_R.z, SHARE = (rest.chest.z - rest.arm_R.z) / BETWEEN;   // share of what the hips do that the middle does
  const SIZES = LEGS.map(({ parts: [a, b, c] }) => ({ upper: rest[a].distanceTo(rest[b]), lower: rest[b].distanceTo(rest[c]), sole: rest[c].y, a: rest[b].clone().sub(rest[a]).normalize(), b: rest[c].clone().sub(rest[b]).normalize() }));
  const v = new THREE.Vector3(), w = new THREE.Vector3(), u = new THREE.Vector3(), q = new THREE.Quaternion(), r = new THREE.Quaternion(), e = new THREE.Euler(), size = new THREE.Vector3(), paw = new THREE.Vector3(), end = new THREE.Vector3(), knee = new THREE.Vector3(), pole = new THREE.Vector3(), way = new THREE.Vector3(), leg = new THREE.Quaternion(), level = new THREE.Quaternion();
  const unseen = new THREE.MeshBasicMaterial({ visible: false }), little = new THREE.BoxGeometry(0.08, 0.08, 0.08);   // until a crowd says what shape they have
  let turn = 0;

  function create() {
    const P = Object.fromEntries(PARTS.map(n => [n, new THREE.Vector3()])), Q = Object.fromEntries(PARTS.map(n => [n, new THREE.Quaternion()])), was = Object.fromEntries(PARTS.map(n => [n, { p: new THREE.Vector3(), q: new THREE.Quaternion() }])), old = Object.fromEntries(PARTS.map(n => [n, { p: new THREE.Vector3(), q: new THREE.Quaternion() }]));
    const S = { x: spring(130, 13), z: spring(130, 13), sink: spring(150, 15), roll: spring(120, 11), pitch: spring(120, 11), yaw: spring(110, 12), headYaw: spring(150, 11), headPitch: spring(150, 11) }, root = new THREE.Quaternion(), neck = new THREE.Quaternion();
    let doll = null, blow = -1, landed = false, blowing = null, fallen = null, phase = 0, pace = 0, moving = 0, turning = 0, before = 0, low = 0, growls = 0, lame = [0, 0, 0, 0], gaze = 0, lift = 0, time = 0, last = 1 / 60, fade = 1, fading = 0.2, habit = {}, steps = [], restless = 0, stood = null, drops = 0, down = 0;   // s it lies
    const paws = LEGS.map(() => ({ on: false, x: 0, z: 0, ex: 0, ez: 0 }));   // where each paw stands in the world, and how far that is from where it would be in an even step, seen from the dog
    const one = {
      mute: true,       // its mouth is moved here, see face.js for people
      parts: P, turns: Q, position: new THREE.Vector3(), yaw: 0, scale: 1, vx: 0, vz: 0, look: 0, reach: 0, prey: null, hold: 0, sunk: 0, posture: null, data: {}, climb: 1, mount: null, gone: new Set(), hits: 0, struck: 0, manner: null, jaw: 0,
      frames: Object.fromEntries(PARTS.map(n => [n, new THREE.Matrix4()])),
      get limp() { return !!doll; }, get asleep() { return !!doll?.asleep; }, get striking() { return blow >= 0; }, get speed() { return hypot(one.vx, one.vz); }, get middle() { return P.chest; }, get down() { return !!fallen; },
      get lift() { return lift * one.scale; },   // m it is over the ground in a leap
      move(vx, vz, dt) { one.vx = vx; one.vz = vz; one.position.x += vx * dt; one.position.z += vz * dt; },
      // Thrown on its side at this speed, also out of a leap, and up again on its own after FLOORED. It is moved by the game meanwhile
      knock(vx, vz, vary = [0, 0, 0]) {
        if (doll || fallen) return;
        one.vx = vx; one.vz = vz; blow = -1; blowing = null;
        const aside = vx * cos(one.yaw) - vz * sin(one.yaw);
        fallen = { t: 0, side: abs(aside) > 0.3 ? -Math.sign(aside) : vary[0] < 0 ? -1 : 1, from: lift, spin: vary[1] * 0.5, time: FLOORED * (1 + 0.12 * vary[2]) };
      },
      // how = { name, time: s it takes, lands: s when it reaches, go: s when a pounce leaves the ground }. Names: pounce, snap, bark
      strike(how = { name: 'snap', time: 0.7, lands: 0.3 }) { if (blow < 0 && !doll && !fallen) { blow = 0; landed = false; blowing = how; } },
      get swing() { return blow < 0 ? null : { ...blowing, t: blow }; },
      blend(s = 0.3) { if (!doll) { keep(); fading = s; } },
      // A blow into a part: way = unit vector in the world, power about 1 for a pistol, at = where in the world
      hit(part, way, power = 1, at = null) {
        if (doll) { shove(part, way, power * 1.6, at); return; }
        one.hits++; one.struck = power;
        const s = sin(one.yaw), c = cos(one.yaw), x = way.x * c - way.z * s, z = way.x * s + way.z * c, k = min(2.4, power) * 1.7, n = LEGS.findIndex(l => l.parts.includes(part)), ahead = n < 0 ? part === 'pelvis' ? -1 : 1 : LEGS[n].front ? 1 : -1;
        S.x.v += x * 1.5 * k; S.z.v += z * 1.3 * k; S.sink.v += 0.7 * k; S.roll.v -= x * 3.6 * k; S.pitch.v += z * ahead * 1.6 * k; S.yaw.v -= x * ahead * 3.2 * k;
        if (part === 'head') { S.headYaw.v -= (x * 11 + (random() - 0.5) * 4) * k; S.headPitch.v += (z * 7 - way.y * 6) * k; } else { S.headYaw.v += x * 4 * k; S.headPitch.v -= 2.4 * k; }
        if (n >= 0) lame[n] = min(1, lame[n] + 0.6 * k);
      },
      fall({ part = 'chest', way = null, power = 1, at: from = null, deep = false } = {}) {
        if (doll) return;
        const k = one.scale;
        doll = createRagdoll({
          bodies: PARTS.map(n => {
            const { mass, middle, heavy, balls = [], rods = [] } = SHAPE[n.split('_')[0]], zero = n === 'head' ? w.copy(NECK).multiplyScalar(-k).applyQuaternion(Q.head).add(P.head).clone() : P[n], all = x => x.map(x => x * k);
            q.copy(Q[n]).multiply(r.copy(was[n].q).invert());
            const spin = 2 * Math.acos(clamp(abs(q.w), 0, 1)) / last * (q.w < 0 ? -1 : 1) / (hypot(q.x, q.y, q.z) || 1);
            return { at: zero, turn: Q[n], mass, middle: all(middle), heavy: heavy.map(x => x * k * k), balls: balls.map(all), rods: rods.map(all), v: v.subVectors(P[n], was[n].p).divideScalar(last).toArray().map(x => clamp(x, -7, 7)), spin: [q.x, q.y, q.z].map(x => clamp(x * spin, -12, 12)) };
          }),
          joints: PARTS.slice(1).map((n, i) => { const [kind, s] = n.split('_'), [name, rate, first, fade, hold] = TENSION[kind]; return { name, side: s === 'L' ? -1 : 1, of: PARTS.indexOf(PARENT[n]), to: i + 1, at: (n === 'head' ? base : at[n]).toArray().map(x => x * k), rate, hold, fade: fade * (0.8 + random() * 0.4), first: part === 'head' ? rate : first }; }),
          apart: APART
        }, { solids: deep ? [] : solids, floor: deep ? -Infinity : 0, onHit: (i, speed, p) => onThud(one, PARTS[i], speed, p) });
        const s = random() < 0.5 ? -1 : 1;   // nobody dies standing on four stiff legs
        doll.push(1, [cos(one.yaw) * s * 16, 0, -sin(one.yaw) * s * 16], v.copy(P.chest).setY(P.chest.y + 0.12));
        for (const { parts: [, , end], o } of LEGS) doll.push(PARTS.indexOf(end), [-cos(one.yaw) * s * 1.4 - sin(one.yaw) * o * 0.5, 0, sin(one.yaw) * s * 1.4 - cos(one.yaw) * o * 0.5]);
        if (way) shove(part, way, power * 1.6, from);
        fallen = blowing = null; blow = -1; lift = down = 0;
      },
      update(dt) {
        if (dt <= 0) return;
        for (const n of PARTS) { was[n].p.copy(P[n]); was[n].q.copy(Q[n]); }
        last = dt; time += dt;
        if (doll) { one.jaw += (0.42 - one.jaw) * (1 - exp(-dt * 6)); if (!doll.asleep) { doll.update(dt); topple(dt); lie(); } } else { pose(dt); settle(dt); }
        place();
      },
      reset({ x = 0, y = 0, z = 0, yaw = 0, scale = 1 } = {}) {
        doll = fallen = blowing = null; blow = -1; pace = moving = turning = low = growls = gaze = lift = 0; lame = [0, 0, 0, 0]; before = yaw; fade = 1; phase = random(); time = random() * 9; steps = []; restless = 0; for (const p of paws) { p.on = false; p.ex = p.ez = 0; }
        habit = { tilt: (random() - 0.5) * 0.12, beat: 0.94 + random() * 0.12, breath: 2.4 + random() };
        Object.assign(one, { yaw, scale, vx: 0, vz: 0, look: 0, reach: 0, prey: null, hold: 0, sunk: 0, data: {}, manner: null, jaw: 0, hits: 0, struck: 0, climb: 1, mount: null }); stood = null; drops = 0;
        one.position.set(x, y, z); one.gone.clear();
        for (const s of Object.values(S)) s.x = s.v = 0;
        pose(1e-3); place();
        for (const n of PARTS) { was[n].p.copy(P[n]); was[n].q.copy(Q[n]); }
        return one;
      }
    };
    one.targets = PARTS.map(n => { const o = new THREE.Mesh(little, unseen); o.matrixAutoUpdate = false; o.userData = { part: n, puppet: one }; return o; });

    function keep() { for (const n of PARTS) { old[n].p.copy(P[n]).sub(one.position); old[n].q.copy(Q[n]); } fade = 0; }
    function settle(dt) {
      if (fade >= 1) return;
      fade = min(1, fade + dt / fading);
      const k = 1 - soft(fade);
      for (const n of PARTS) { P[n].lerp(v.copy(old[n].p).add(one.position), k); Q[n].slerp(old[n].q, k); }
    }

    // --- On its feet. Everything here is seen from the dog, then turned to the world
    function pose(dt) {
      const speed = one.speed / one.scale, s = sin(one.yaw), c = cos(one.yaw), gx = speed > 0.05 ? (one.vx * c - one.vz * s) / one.speed : 0, gz = speed > 0.05 ? (one.vx * s + one.vz * c) / one.speed : -1, near = k => 1 - exp(-dt * k);
      for (const x of Object.values(S)) x.step(dt);
      const spun = (one.yaw - before) - Math.round((one.yaw - before) / (2 * PI)) * 2 * PI, still = !!fallen;
      before = one.yaw;
      turning += (clamp(dt > 2e-3 ? spun / dt : 0, -5, 5) - turning) * near(9);
      pace += (speed - pace) * near(9); moving += (soft(speed / 0.5) - moving) * near(10);
      low += (clamp(one.manner?.hunch ?? 0) - low) * near(6); growls += (low * (1 - moving) * (blow < 0 ? 1 : 0) - growls) * near(5);
      const steps_ = max(moving, clamp(abs(turning) * 0.5 - 0.1), restless), trot = soft((pace - 1.1) / 0.8), gallop = soft((pace - 3) / 1.1), duty = mix(mix(0.66, 0.46, trot), 0.28, gallop), beat = paceOf(max(pace, 0.7 * steps_)) * habit.beat / sqrt(one.scale) * (1 + 0.55 * abs(turning) * (1 - moving));
      if (steps_ > 0.02) phase += beat * dt;
      const half = min(0.3, pace * duty / beat / 2) * moving, wave = 2 * PI * phase;

      // What it does with its whole body
      let y = 0, z = 0, nose = 0, loose = 0, front = null, back = null, jaw = 0, neckUp = 0, headUp = 0, headTurn = 0, squat = 0, tuck = 0, on = 1;
      lift = 0;
      if (blow >= 0) {
        blow += dt;
        const { name, time: whole, lands } = blowing, t = blow;
        if (name === 'pounce') {
          const go = blowing.go ?? lands * 0.45, end_ = max(lands + 0.12, whole - 0.22), k = clamp((t - go) / (end_ - go)), air = t > go && t < end_, crouch = soft(t / (go * 0.8)) * (1 - soft((t - go) / 0.09)), land = soft((t - end_ + 0.03) / 0.07) * soft((whole - t) / 0.16);
          squat = 0.15 * crouch + 0.1 * land; z = 0.07 * crouch; nose = 0.1 * crouch - 0.12 * land;
          if (air) { lift = 4 * k * (1 - k) * 0.5; loose = soft(k / 0.12) * soft((1 - k) / 0.12); nose = mix(0.5, -0.42, soft(k)) * loose; front = [0, mix(0.2, -0.02, k), mix(-0.36, -0.2, k)]; back = [0, mix(-0.02, 0.2, k), mix(0.3, -0.12, soft((k - 0.45) / 0.5))]; tuck = mix(-0.2, 0.25, soft(k)) * loose; }
          jaw = 0.75 * soft((t - go * 0.5) / 0.15) * (1 - soft((t - lands) / 0.06)) + 0.12; neckUp = -0.3 * crouch + 0.15 * loose; headUp = 0.3 * crouch + 0.12 * loose;
        } else if (name === 'snap') {
          const k = soft(t / lands) * (1 - soft((t - lands - 0.08) / (whole - lands - 0.08))), back_ = soft(t / (lands * 0.5)) * (1 - soft((t - lands * 0.5) / (lands * 0.5)));
          z = 0.07 * back_ - 0.17 * k; nose = 0.16 * k; neckUp = 0.25 * k - 0.2 * back_; headUp = 0.25 * k; squat = 0.04 * back_; on = 1 - 0.6 * k;
          jaw = 0.8 * soft(t / (lands * 0.7)) * (1 - soft((t - lands + 0.03) / 0.05)); headTurn = sin((t - lands) * 34) * 0.28 * soft((t - lands) / 0.05) * soft((whole - t) / 0.2);
        } else {   // bark
          const k = abs(sin(min(1, t / whole) * PI * 2)) ** 0.7;
          jaw = 0.6 * k; neckUp = 0.22 * k; headUp = 0.14 * k; nose = 0.05 * k; z = 0.03 * k;
        }
        if (!landed && blow >= lands) { landed = true; onLand(one); }
        if (blow > whole) { blow = -1; blowing = null; }
      }
      let roll = 0, over = 0;
      if (fallen) {
        const t = fallen.t += dt, up = fallen.time - 0.55;
        over = soft(t / 0.24) * (1 - soft((t - up) / 0.42));
        roll = fallen.side * 1.42 * over; lift = fallen.from * max(0, 1 - t / 0.26) ** 2 + 0.1 * sin(PI * clamp(t / 0.28)); loose = max(over, t < up ? soft(t / 0.1) : 0); nose = 0.22 * sin(PI * clamp((t - up) / 0.5)); jaw = 0.5 * (1 - soft((t - 0.5) / 0.3)); moving *= 1 - over;
        front = back = [0, 0, 0];
        if (t >= fallen.time) fallen = null;
      }
      // Up onto a thing: down on its haunches, a leap, and it lands on its front paws. When the ground is gone from under it, it stretches them down
      const { mount } = one, sinks = stood === null ? 0 : (stood - one.position.y) / dt;
      stood = one.position.y; drops += ((!mount && sinks > 1.1 && sinks < 20 ? 1 : 0) - drops) * near(14);
      if (mount) {
        const { k } = mount, [go, flies] = LEAP, t = clamp((k - go) / flies), crouch = soft(k / (go * 0.8)) * (1 - soft((k - go) / 0.05)), land = soft((k - go - flies + 0.04) / 0.05) * soft((1 - k) / 0.12), air = soft(t / 0.12) * soft((1 - t) / 0.1);
        squat = 0.14 * crouch + 0.09 * land; z = 0.07 * crouch; nose = 0.16 * crouch + mix(0.62, -0.25, soft(t)) * air - 0.1 * land; loose = max(loose, air); tuck = mix(-0.2, 0.28, soft(t)) * air;
        front = [0, mix(0.12, 0.02, t), mix(-0.3, -0.2, t)]; back = [0, mix(-0.04, 0.2, soft(t * 1.4)), mix(0.3, -0.1, soft((t - 0.35) / 0.5))]; neckUp += 0.2 * crouch; jaw = max(jaw, 0.25 * air);
      } else if (drops > 0.01) { nose -= 0.32 * drops; loose = max(loose, drops); front = [0, -0.04, -0.24]; back = [0, 0.1, 0.14]; }
      if (one.climb < 1) { const k = 1 - one.climb; nose += 0.7 * min(1, k * 1.6); loose = max(loose, min(1, k * 2)); front = [0, 0.1 + 0.07 * sin(time * 13), -0.12]; back = [0, 0, 0.05 * sin(time * 11)]; }

      // Legs that are gone, and those that hurt
      const off = LEGS.map(l => l.parts.some(p => one.gone.has(p)) ? 1 : 0), lost = [off[1] + off[3], off[0] + off[2]], drags = [lost[0] > 1 ? 1 : 0, lost[1] > 1 ? 1 : 0];
      LEGS.forEach((_, i) => { lame[i] = max(0, lame[i] - dt / 0.6); });
      const dips = n => LEGS.reduce((sum, l, i) => sum + (l.front === !n ? off[i] * max(0, sin(wave - 2 * PI * l.off[0])) * 0.05 * (1 - drags[n]) * steps_ + lame[i] * 0.09 : 0), 0);
      const sinkF = drags[0] * DROP * 0.9 + dips(0) + (lost[0] === 1 ? 0.03 : 0), sinkB = drags[1] * DROP + drags[0] * 0.1 + dips(1) + (lost[1] === 1 ? 0.03 : 0), heave = drags[0] || drags[1] ? 0.03 * sin(wave) * steps_ : 0;

      // The trunk hangs on the middle of the back
      const bob = -0.012 * trot * (1 - gallop) * cos(wave * 2) * steps_ + 0.045 * gallop * sin(wave - 0.6) + sin(time * habit.breath * 2.1) * 0.003, stiff = growls * 0.004 * sin(time * 71);
      y = HEIGHT - 0.028 - 0.016 * trot - 0.11 * low * (1 - gallop) - squat - S.sink.x - mix(sinkB, sinkF, 1 - SHARE) + bob * (1 - drags[0]) + heave + stiff;
      y = mix(y, 0.17, over) + lift;
      nose += atan2(sinkB - sinkF, BETWEEN) + 0.12 * gallop * sin(wave - 1.9) - 0.03 * low + S.pitch.x;
      roll += -clamp(turning * pace * 0.035, -0.3, 0.3) + 0.03 * sin(wave) * steps_ * (1 - gallop) + S.roll.x;
      const gather = 0.18 * gallop * cos(wave + 0.35) + tuck, bend = clamp(turning * 0.09, -0.35, 0.35) + S.yaw.x, sway = 0.05 * sin(wave) * steps_ * (1 - gallop);
      Q.chest.setFromEuler(e.set(nose - gather * 0.55, bend + sway + (fallen?.spin ?? 0) * over, roll, 'YXZ'));
      Q.pelvis.setFromEuler(e.set(nose + gather, -bend - sway, roll * (over || 1) + 0.04 * sin(wave) * steps_ * (1 - gallop), 'YXZ'));
      P.chest.set(S.x.x, y, rest.chest.z + z + S.z.x);
      P.pelvis.copy(at.chest).applyQuaternion(Q.pelvis).negate().add(P.chest);

      // The neck and the head stay level while the body moves under them. It looks at its prey
      let to = 0;
      if (one.prey && !still) { const dx = one.prey.x - one.position.x, dz = one.prey.z - one.position.z, a = atan2(-dx, -dz) - one.yaw; to = a - Math.round(a / (2 * PI)) * 2 * PI; to = abs(to) > 2.2 ? 0 : clamp(to, -1.05, 1.05); }
      gaze += (to - gaze) * near(8);
      const down = -0.72 * low * (1 - 0.5 * gallop) - 0.3 * gallop - 0.12 * trot * (1 - gallop) + neckUp, nod = 0.05 * sin(wave * 2) * steps_ * (1 - gallop) + 0.07 * gallop * sin(wave - 0.4), shiver = growls * 0.02 * sin(time * 63);
      level.setFromEuler(e.set(down + nod + S.headPitch.x * 0.4 + drags[0] * 0.5, gaze * 0.45 + S.headYaw.x * 0.4, 0, 'YXZ'));
      neck.copy(Q.chest).multiply(level).slerp(level, 0.75 * (1 - over));
      level.setFromEuler(e.set(-0.05 + 0.08 * low * (1 - moving) + headUp + clamp(one.look * 0.9, -0.5, 0.8) * (1 - loose) + S.headPitch.x + shiver - 0.05 * gallop, gaze + headTurn + S.headYaw.x, habit.tilt * (1 - moving) + roll * 0.2 * over, 'YXZ'));
      Q.head.copy(neck).slerp(level, 1 - 0.85 * over);
      P.head.copy(NECK).applyQuaternion(neck).add(v.copy(base).applyQuaternion(Q.chest)).add(P.chest);
      const pant = 0.1 + 0.07 * sin(time * 17) * (0.4 + 0.6 * moving) + 0.16 * gallop;
      one.jaw = max(jaw, mix(pant, 0.16 + 0.03 * sin(time * 57), growls), abs(S.headPitch.x) * 1.5);

      // Legs: a paw stays where it stands in the world while the body goes over it and turns. In the air it comes back to an even step
      let astray = 0;
      LEGS.forEach((l, i) => {
        const [a, b, d] = l.parts, z_ = SIZES[i], share = l.off, apart = mix(mix(share[0], share[1], trot), share[2], gallop), x = phase - apart, step = Math.floor(x), n = x - step, stands = n < duty, k = stands ? n / duty : (n - duty) / (1 - duty), f = soft(k), forth = half * (stands ? 1 - 2 * k : 2 * f - 1) + (stands ? 0 : gallop * (l.front ? 0.17 * sin(PI * k * k) : -0.25 * sin(PI * k) ** 2 * (1 - k))), rise = stands ? 0 : sin(PI * k) * mix(mix(0.06, 0.08, trot), 0.15, gallop) * steps_;
        if (steps[i] !== step) { if (steps[i] !== undefined && steps_ > 0.3 && !loose && !off[i] && !fallen) onStep(one, i, speed); steps[i] = step; }
        const up = l.front ? 'chest' : 'pelvis', hung = max(loose, off[i], (l.front ? drags[0] : drags[1])), aside = rest[d].x * (1 - 0.3 * gallop + 0.18 * low + 0.25 * squat);
        P[a].copy(at[a]).applyQuaternion(Q[up]).add(P[up]);
        if (l.front) P[a].z -= forth * 0.12 * (1 - hung);   // the shoulder blade goes with the leg
        // On the ground: the paw, and from there up to the wrist or the hock
        let lean = atan2(forth, 0.55) * 0.85 - (stands ? 0 : sin(PI * k) * (l.front ? 1.15 : 0.7) * steps_ * mix(0.6, 1, max(trot, gallop))) - (l.front ? 0 : 0.25 * low + squat * 1.6);
        paw.set(aside + gx * forth * on, rise, rest[d].z - (l.front ? 0 : UNDER * moving * (1 - low + 0.5 * gallop)) + z * (1 - on) + gz * forth);
        const own = paws[i];
        if (!stands) lean = mix(own.lean ?? lean, lean, soft(k / 0.4));   // from how it left the ground
        if (hung > 0.5 || still) { own.on = false; own.ex = own.ez = 0; } else if (stands) {
          if (own.on) {
            const wx = (own.x - one.position.x) / one.scale, wz = (own.z - one.position.z) / one.scale;
            own.ex = wx * c - wz * s - paw.x; own.ez = wx * s + wz * c - paw.z;
            const off_ = hypot(own.ex, own.ez), most_ = off_ > 0.8 ? 0 : min(1, STRAYS / (off_ || 1));   // too far, or it was put elsewhere: it slips
            own.ex *= most_; own.ez *= most_;
          }
          const px = paw.x + own.ex, pz = paw.z + own.ez;
          own.x = one.position.x + (px * c + pz * s) * one.scale; own.z = one.position.z + (pz * c - px * s) * one.scale; own.on = true;
          own.lx = own.ex; own.lz = own.ez;
        } else { own.on = false; const ahead = turning * duty / beat / 2; own.ex = (own.lx ?? 0) * (1 - f) + paw.z * ahead * f; own.ez = (own.lz ?? 0) * (1 - f) - paw.x * ahead * f; }   // when it turns it reaches over to that side
        paw.x += own.ex; paw.z += own.ez;
        if (!off[i]) astray = max(astray, hypot(own.ex, own.ez));
        const sideways = atan2(paw.x - P[a].x, P[a].y - paw.y) * (1 - hung);
        leg.setFromEuler(e.set(lean, 0, sideways));
        end.set(0, z_.sole, 0).applyQuaternion(leg).add(paw);
        // Too far for the leg: it goes up on the toes
        if (stands && hung < 0.5) {
          own.lean = lean;
          const reach = (z_.upper + z_.lower) * 0.995, straight = atan2(P[a].z - paw.z, P[a].y - paw.y);
          for (let j = 1; j <= 5 && end.distanceTo(P[a]) > reach; j++) { leg.setFromEuler(e.set(own.lean = mix(lean, straight, j / 5), 0, sideways)); end.set(0, z_.sole, 0).applyQuaternion(leg).add(paw); }
        }
        // In the air, or lying: it hangs on the body
        if (hung > 0) {
          const [hx, hy, hz] = (l.front ? front : back) ?? [0, 0, 0], kicks = over * sin(time * (l.front ? 15 : 13) + i * 2) * 0.09, tucked = off[i] || (l.front ? drags[0] : drags[1]) ? 1 : 0;
          v.copy(rest[d]).sub(rest[up]).add(w.set(hx, hy + 0.05 * over + tucked * (0.1 + 0.03 * sin(wave * 2 + i) * steps_), hz + kicks + tucked * (l.front ? 0.1 : 0.14))).applyQuaternion(Q[up]).add(P[up]);
          end.lerp(v, hung);
          q.setFromEuler(e.set((l.front ? -0.5 - hz * 1.6 : -0.2 - hz * 2) * (1 - over * 0.5) - tucked * 0.5, 0, 0)).premultiply(Q[up]);
          leg.slerp(q, hung);
        }
        end.y = max(end.y, 0.03);
        // Two bones: the elbow looks back, the knee to the front, so each bends as it does in the model
        way.subVectors(end, P[a]);
        const full = (z_.upper + z_.lower) * 0.999, least = abs(z_.upper - z_.lower) + 0.06, far = clamp(way.length(), least, full);
        way.normalize(); end.copy(P[a]).addScaledVector(way, far);
        pole.set(0, 0, l.front ? 1 : -1).applyQuaternion(Q[up]); pole.addScaledVector(way, -pole.dot(way)).normalize();
        const along = clamp((z_.upper ** 2 - z_.lower ** 2 + far * far) / (2 * far), -z_.upper, z_.upper);
        knee.copy(P[a]).addScaledVector(way, along).addScaledVector(pole, sqrt(max(0, z_.upper ** 2 - along ** 2)));
        turnTo(Q[a], Q[up], z_.a, u.subVectors(knee, P[a]).normalize()); P[b].copy(knee);
        turnTo(Q[b], Q[a], z_.b, u.subVectors(end, knee).normalize()); P[d].copy(end); Q[d].copy(leg);

      });
      restless = speed < 0.3 && blow < 0 && !loose && low < 0.98 && astray > (restless ? 0.03 : 0.09) ? 0.6 : 0;   // it stands badly, so it steps until it stands well
      for (const { parts: [a, b, d], o, front } of LEGS) {
        limit(front ? 'dog-shoulder' : 'dog-hip', o, Q[front ? 'chest' : 'pelvis'], Q[a]); hang(b, a);
        limit(front ? 'dog-elbow' : 'dog-knee', o, Q[a], Q[b]); hang(d, b);
        limit(front ? 'dog-wrist' : 'dog-hock', o, Q[b], Q[d]);
      }
      root.setFromAxisAngle(v.set(0, 1, 0), one.yaw);
      for (const n of PARTS) { P[n].multiplyScalar(one.scale).applyQuaternion(root).add(one.position); Q[n].premultiply(root); }
    }
    const turnTo = (to, from, bone, goes) => to.copy(from).premultiply(r.setFromUnitVectors(v.copy(bone).applyQuaternion(from), goes)), hang = (n, p) => P[n].copy(at[n]).applyQuaternion(Q[p]).add(P[p]);

    // --- Limp
    function shove(part, way, power, from) {
      const i = PARTS.indexOf(part), k = ({ pelvis: 14, chest: 20, head: 8 }[part] ?? 5) * power;
      doll.push(i, [way.x * k, way.y * k + 0.2 * k, way.z * k], from);
    }
    // Nobody who is dead stays standing on stiff legs or sitting
    function topple(dt) {
      if ((down += dt) < 0.7) return;
      down = 0.35;
      if (max(P.chest.y, P.pelvis.y) - one.position.y < 0.32 * one.scale) return;
      const s = random() < 0.5 ? -1 : 1;
      for (const n of ['chest', 'pelvis']) doll.push(PARTS.indexOf(n), [cos(one.yaw) * s * 14, 0, -sin(one.yaw) * s * 14], v.copy(P[n]).setY(P[n].y + 0.1));
    }
    function lie() {
      const k = one.scale;
      PARTS.forEach((n, i) => Q[n].copy(doll.bodies[i].q));
      for (const { name, side, b, slack } of doll.joints) if (slack <= 0) { const n = PARTS[doll.bodies.indexOf(b)]; limit(name, side, Q[PARENT[n]], Q[n], false); }
      doll.zero(0, P.pelvis);
      PARTS.forEach((n, i) => { if (i) P[n].copy(n === 'head' ? base : at[n]).multiplyScalar(k).add(doll.gap(i - 1, v)).applyQuaternion(Q[PARENT[n]]).add(P[PARENT[n]]); });
      P.head.add(v.copy(NECK).multiplyScalar(k).applyQuaternion(Q.head));
    }
    function place() {
      size.setScalar(one.scale);
      one.targets.forEach(o => {
        const n = o.userData.part;
        one.frames[n].compose(v.copy(P[n]).setY(P[n].y - one.sunk), Q[n], size);
        if (one.gone.has(n)) o.matrix.makeTranslation(0, -1000, 0); else o.matrix.copy(one.frames[n]);
        o.updateMatrixWorld(true);
      });
    }
    return one;
  }

  // A dog without strength: kg, metres from the joint of each part. middle = its centre of mass, heavy = how hard it is to turn, balls = what of it lies on the ground, rods = what others cannot go through. The one of the head begins where the neck does
  const bone = (from, to) => rest[to].clone().sub(rest[from]).toArray(), half = b => b.map(x => x / 2), limb = (from, to, mass, radius) => { const b = bone(from, to), h = max(0.004, mass * hypot(...b) ** 2 * 0.3); return { mass, middle: half(b), heavy: [h, h * 0.6], balls: [[...half(b), radius]], rods: [[...b.map(x => x * 0.3), ...b.map(x => x * 0.95), radius * 0.85]] }; };
  const tip = (joint, x, y, z, radius) => ({ mass: 0.7, middle: [0, y / 2, 0], heavy: [0.005, 0.004], balls: [[0, 0, 0, radius], [x, y, z, radius]], rods: [[0, y * 0.1, 0, 0, y * 0.9, 0, radius * 0.9]] });
  const chest = rest.arm_R.z - rest.chest.z, { y: ny, z: nz } = NECK;
  const SHAPE = {
    pelvis: { mass: 7, middle: [0, -0.02, -0.03], heavy: [0.12, 0.1], balls: [[-0.055, -0.02, 0.02, 0.085], [0.055, -0.02, 0.02, 0.085], [0, 0, -0.12, 0.09]], rods: [[0, 0, 0.02, 0, -0.01, -0.13, 0.085]] },
    chest: { mass: 14, middle: [0, -0.06, chest * 0.55], heavy: [0.34, 0.3], balls: [-1, 1].flatMap(s => [[s * 0.04, -0.09, chest * 0.95, 0.1], [s * 0.04, -0.08, chest * 0.3, 0.1], [s * 0.03, 0.01, chest * 0.7, 0.09]]), rods: [[0, -0.05, chest * 0.9, 0, -0.03, -0.02, 0.115]] },
    head: { mass: 4.2, middle: [0, ny * 0.8, nz * 0.9], heavy: [0.07, 0.06], balls: [[0, ny * 0.45, nz * 0.45, 0.07], [0, ny + 0.02, nz - 0.06, 0.075], [0, ny - 0.02, nz - 0.2, 0.05], [0, ny - 0.035, nz - 0.31, 0.03]], rods: [[0, ny * 0.35, nz * 0.35, 0, ny, nz, 0.062], [0, ny, nz, 0, ny - 0.03, nz - 0.28, 0.048]] },
    arm: limb('arm_R', 'fore_R', 1.6, 0.045), fore: limb('fore_R', 'hand_R', 1, 0.03), hand: tip('hand_R', 0, -rest.hand_R.y + 0.03, -0.04, 0.028),
    thigh: limb('thigh_R', 'shin_R', 2.6, 0.055), shin: limb('shin_R', 'foot_R', 1.3, 0.032), foot: tip('foot_R', 0, -rest.foot_R.y + 0.03, -0.05, 0.026)
  };
  for (const n of ['arm', 'fore', 'thigh', 'shin']) for (const list of [SHAPE[n].balls, SHAPE[n].rods, [SHAPE[n].middle]]) for (const x of list) { x[0] = 0; if (x.length > 6) x[3] = 0; }   // one for both sides
  const TENSION = { chest: ['dog-back', 8, 26, 0.4, 10], head: ['dog-neck', 7, 24, 0.3, 8], arm: ['dog-shoulder', 5, 18, 0.35, 6], fore: ['dog-elbow', 5, 18, 0.35, 6], hand: ['dog-wrist', 9, 18, 0.4, 9], thigh: ['dog-hip', 5, 18, 0.4, 6], shin: ['dog-knee', 5, 18, 0.4, 6], foot: ['dog-hock', 9, 18, 0.4, 9] };
  const kindOf = n => n.split('_')[0], APART = PARTS.flatMap((a, i) => PARTS.slice(i + 1).filter(b => PARENT[a] !== b && PARENT[b] !== a && !(a === 'pelvis' && (b === 'head' || kindOf(b) === 'arm')) && !(a === 'chest' && ['thigh', 'fore'].includes(kindOf(b))) && !(a.at(-1) === b.at(-1) && PARENT[PARENT[b]] === a)).map(b => [i, PARTS.indexOf(b)]));

  return {
    list, rest,
    // options: x, y, z, yaw, scale. null = there are too many
    add(options) { if (list.length >= most) return null; const one = (spare.pop() ?? create()).reset(options); list.push(one); return one; },
    remove(one) {
      const i = list.indexOf(one);
      if (i < 0) return;
      list.splice(i, 1); spare.push(one);
      for (const o of one.targets) { o.matrix.makeTranslation(0, -1000, 0); o.updateMatrixWorld(true); }
    },
    prepare(n, each = () => {}) { while (spare.length + list.length < min(n, most)) { const one = create(); one.reset(); each(one); list.push(one); this.remove(one); } },
    // sees = as in puppet.js
    update(dt, sees = null) {
      turn++;
      list.forEach((one, i) => {
        const owed = dt + (late.get(one) ?? 0);
        if (sees && !one.down && owed < 0.05 && (turn + i) % 3 && !sees(one)) { late.set(one, owed); return; }
        late.delete(one); one.update(owed);
      });
    }
  };
}

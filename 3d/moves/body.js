// How a person stands and goes, seen from the outside: puts the moves of index.js together and finds where every part of the puppet is. puppet.js calls it for a figure with a `posture`.
//   const body = createBody({ at, hip, upper, lower, ankle, eyes });  body.update(dt, one, P, Q, along);  body.clear();
// at = joints of the puppet, P and Q = places and turns of its parts, they are written in the world.
//
// A move is a function that makes { weight(b), pose(p, b), clear() } for one figure, so it may keep springs and times of its own; clear() forgets them when the figure stands up somewhere else.
//   weight(b)   0 to 1, how much of it there is now. 0 = pose() is not called
//   pose(p, b)  p is the posture (pose.js) as the moves before left it. It changes what it wants, the result is mixed in by the weight
// b = what the person does now:
//   dt, time, sides = [['R', 1], ['L', -1]], size = { hip, upper, lower, ankle, eyes, thigh, drop: how far the joint of a leg is to the side of the pelvis and over it }, eyed = the player looks out of it, own = the body of the player: the eyes and the arms of first person do not go with it, `eyes` and `hands` of the pose are left out. The player sees it by looking down, so `pitch` goes only as low as UPRIGHT: who bows over the own feet has the chest behind the eyes
//   speed m/s, vx, vz the same with its direction seen from the figure (-vz = ahead), gx, gz only the direction (the last one when it stands, it turns smoothly), gust = { x, z } m/s how much quicker it goes than a moment ago, minus = it brakes, spin rad/s to the left
//   phase, long = steps, see gait.js: 2 PI are two, `long` metres each. moving 0 to 1, haste 0 walking to 1 running. skip = radians added to the phase of the person for this figure, a move may set it, it goes back to a whole step by itself
//   crouch, slide, lean, pitch, aim, carry (1 = the weapon is lowered in a hurry), ready (it is being fired or worked on, so no move may turn it) as in person.js, onward = wants to run, also in a slide
//   vault = null, or how it goes over a thing, see vault.js of the engine: { plan, t: s since the beginning, u: metres gone, left: s to the end, y: height of its feet in the world, yaw: where the way goes, seen from the figure }
//   wallrun = null, or how it runs along a wall, the state of wallrun.js: x, z the way along it and nx, nz the way out of it seen from the figure, y: height of its feet in the world
//   dodge = null, or a quick step to a side: { x, z: where it goes, seen from the figure, t: s since the beginning, time: s it takes, n: which one it is }
//   strike = null or what it strikes with, see strikes.js: { kind, t: s since the beginning, n: which one it is }, aimed = null or { x, y, z }: where strike.at is, seen from the figure, thrown 0 to 1 = it was thrown off its balance and only stumbles, brushed = null or { yaw, pitch } rad: somebody sweeps its arms aside in this frame
//   tumble = null, or how it falls and gets up, see falls.js: { name, fall, t: s since the beginning, n, vary, yaw: where its front is, seen from the figure }
//   stunt = null, or a roll or a flip, the state of stunts.js: { kind, t, u, air, left, landed, ... }, x, z where it goes and yaw where its front is, seen from the figure
//   raising = how quickly the sights come up, aims a second, minus = down, jolt = m a shot pushes the hands back right now
//   lie = null, or how it lies, the state of lie.js with `axis` seen from the figure, eyeY = m the eyes of the person are over the ground, look = { x, y, z } where they are from its feet, looks = rad they look up
//   kneel 0 to 1, how much of it rests on the right knee, see crouch.js
//   blade = rad the trunk stands sideways behind a long weapon, see hold() in person.js. rifle = whether the weapon is one of the long ones, blade is 0 with them too in a stunt
//   grip = m the right wrist is in front of the eyes, a rifle is held further than a pistol
//   which foot is in the air: cycle(b.phase, o) of gait.js says for each one how far it is since it landed
//   air 0 to 1, flying (true), airTime s since the feet left the ground, vy m/s, high = metres above where it jumped, over = above what is under the feet, landed = s since the last landing, fell = its speed in m/s
//   hips = where the pelvis was in the last frame, feet = { R, L } where the ankles were
//
// To see how moves go over into each other: body.trace = {} and then in every frame trace[name of a move] = how much it changed the posture that the moves before it left, 0 = nothing, about 1 = a whole step or a deep bow
//
// Every foot with down = 1 is held where it stands in the world until it swings again, or until its place is further than `slack` or turned more than TURN away: then it steps there, one foot at a time
import * as THREE from 'three';
import { spring } from '../spring.js';
import { clamp, soft } from './gait.js';
import { MOVES } from './index.js';
import { clearPose, copyPose, createPose, farPose, mixPose } from './pose.js';

const { sin, cos, min, max, abs, sqrt, PI, exp, hypot, round } = Math, SIDES = [['R', 1], ['L', -1]];
const TURN = 0.6, STEP = 0.24, LIFT = 0.07, HEEL = 0.055, BALL = 0.135, KNEE = 0.06, FAR = 1, UPRIGHT = -0.2, BOW = 0.7, TOES = 0.13, BEHIND = 0.3, UNDER = 0.12, WAIST = 0.75;   // rad, s and m of a step on the spot, m from the ankle back to the heel and forward to the ball, how high the middle of a knee is that lies on the ground, m of a leap that is no walking, rad the player's body bows at most for looking down, share of a bow that is left of it, m its feet stand further ahead: so its chest does not cover its legs and shoes, m the body goes back and down when it is turned away from where the eyes look, rad the chest turns behind a long weapon against hips that slide elsewhere
const PASS = { wide: 0.11, long: 0.1, full: 0.1, from: 0.42 };   // m between the ankles of a leg that passes the other one, so much more with the foot across the way, and how far before and after that it goes around
const wrap = a => a - round(a / (2 * PI)) * 2 * PI;
const yaws = { R: 0, L: 0 };
// How heavy the parts are (the arms with the chest) and how far their middle is over their joint, m, and what may lie on the ground: part, place in it, how thick it is there, m
const HEAVY = [['pelvis', 0.16, 0.03], ['chest', 0.44, 0.22], ['head', 0.08, 0.1], ['thigh_R', 0.1, -0.18], ['thigh_L', 0.1, -0.18], ['shin_R', 0.045, -0.18], ['shin_L', 0.045, -0.18], ['foot_R', 0.015, 0], ['foot_L', 0.015, 0]], ROUND = [['pelvis', 0.09, -0.02, 0.03, 0.12], ['pelvis', -0.09, -0.02, 0.03, 0.12], ['chest', 0, 0.1, 0.01, 0.13], ['chest', 0.09, 0.32, 0.02, 0.13], ['chest', -0.09, 0.32, 0.02, 0.13], ['chest', 0.19, 0.36, 0, 0.07], ['chest', -0.19, 0.36, 0, 0.07],
  ['head', 0, 0.12, 0, 0.12], ['shin_R', 0, 0, 0, 0.06], ['shin_L', 0, 0, 0, 0.06], ['foot_R', 0, 0, 0, 0.08], ['foot_L', 0, 0, 0, 0.08]];
const slip = new THREE.Vector3(), wanted = new THREE.Vector3(), pivot = new THREE.Vector3(), whirl = new THREE.Quaternion(), placed = new THREE.Matrix4();
const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), root = new THREE.Quaternion(), foot = new THREE.Vector3(), knee = new THREE.Vector3(), bend = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4();
const turnOf = (to, t) => to.setFromEuler(e.set(t.pitch, t.yaw, t.roll, 'YXZ'));

export function createBody({ at, hip, upper, lower, ankle, eyes }) {
  const at0 = at, pose = createPose(), next = createPose(), moves = MOVES.map(make => make()), dip = spring(260, 30);
  const feet = Object.fromEntries(SIDES.map(([s]) => [s, { x: 0, z: 0, y: 0, yaw: 0, held: false, step: -1, fx: 0, fz: 0, fyaw: 0, ox: 0, oz: 0, oyaw: 0, side: 1, by: 0 }]));   // held at x, z; step = how long it steps from fx, fz; ox, oz = how far from its place it was when it began to swing
  const b = {
    dt: 0, time: 0, sides: SIDES, size: { at, hip, upper, lower, ankle, eyes, thigh: at.thigh_R.x, drop: at.thigh_R.y }, own: false, speed: 0, vx: 0, vz: 0, gx: 0, gz: -1, gust: { x: 0, z: 0 }, spin: 0, phase: 0, long: 0.74, moving: 0, haste: 0, skip: 0,
    crouch: 0, kneel: 0, slide: 0, lean: 0, pitch: 0, aim: 0, raising: 0, jolt: 0, carry: 0, ready: false, grip: 0.4, blade: 0, rifle: false, onward: false, dodge: null, vault: null, wallrun: null, strike: null, aimed: null, brushed: null, tumble: null, stunt: null, lie: null, eyeY: eyes.y, look: { x: 0, y: eyes.y, z: 0 }, looks: 0, thrown: 0, air: 0, flying: false, airTime: 0, vy: 0, high: 0, over: 0, landed: 9, fell: 0, hips: { x: 0, y: hip, z: 0 }, feet: { R: { x: 0, y: 0, z: 0 }, L: { x: 0, y: 0, z: 0 } }
  };
  let fresh = true, before = 0, facing = 0, lx = 0, lz = 0, lastY = 0, from = 0, looks = 0, ax = 0, az = 0, going = 0;   // speed a moment ago in the world, where the figure was

  function clear() {
    fresh = true; fell = false; fall = -1; dip.x = dip.v = going = 0;
    Object.assign(b, { dodge: null, vault: null, wallrun: null, strike: null, tumble: null, stunt: null, lie: null, thrown: 0, raising: 0, jolt: 0, kneel: 0, moving: 0, haste: 0, skip: 0, spin: 0, air: 0, flying: false, airTime: 0, vy: 0, high: 0, over: 0, landed: 9, fell: 0, time: 0 });
    for (const f of Object.values(feet)) { f.held = false; f.step = -1; f.ox = f.oz = f.oyaw = 0; }
    for (const move of moves) move.clear?.();
  }
  function read(dt, one) {
    const { crouch = 0, slide = 0, lean = 0, pitch = 0, aim = 0, carry = 0, blade = 0, air = false, grip = 0.4, onward = false, dodge = null, vault = null, wallrun = null, strike = null, tumble = null, stunt = null, lie = null, thrown = 0, ready = false, jolt = 0, gait } = one.posture, k = one.scale, ease = x => 1 - exp(-dt * x), s = sin(one.yaw), c = cos(one.yaw), { x, y, z } = one.position;
    if (hypot(x - ax, z - az) > FAR && !fresh) clear();
    if (fresh) { facing = one.yaw; before = gait.phase; lx = one.vx; lz = one.vz; lastY = y; }
    ax = x; az = z;
    b.dt = dt; b.time += dt; b.own = one.steady; b.eyed = !!one.eyed;
    b.speed = one.speed / k; b.vx = (one.vx * c - one.vz * s) / k; b.vz = (one.vx * s + one.vz * c) / k;
    if (b.speed > 0.05) { const turn = b.moving < 0.1 ? 1 : ease(18); b.gx += (b.vx / b.speed - b.gx) * turn; b.gz += (b.vz / b.speed - b.gz) * turn; }
    lx += (one.vx - lx) * ease(5); lz += (one.vz - lz) * ease(5);
    b.gust.x = ((one.vx - lx) * c - (one.vz - lz) * s) / k; b.gust.z = ((one.vx - lx) * s + (one.vz - lz) * c) / k;
    b.spin += (clamp(wrap(one.yaw - facing) / dt, -12, 12) - b.spin) * ease(9); facing = one.yaw;
    const gone = gait.phase - before; before = gait.phase;
    if (gone > 1e-4 && gone < 1) b.long += (min(2.2, b.speed * dt * PI / gone) - b.long) * ease(10);   // how far a step takes it, so that feet do not slide
    b.skip = wrap(b.skip) * exp(-dt * 2 * b.moving);
    b.phase = gait.phase + b.skip;
    // Slow steps, aiming or in a crouch, are whole steps too. Whoever lands out of a run runs on at once, though the gait begins again only slowly
    const steps = min(1, gait.moving * 2.2);
    if (air) going = max(going, steps); else going *= exp(-dt * (b.speed > 1 ? 3 : 20));
    b.moving = max(steps, going);
    b.haste += (clamp((b.speed - 2.4) / 1.9, 0, 1) - b.haste) * ease(8);
    b.raising += ((fresh ? 0 : clamp((aim - b.aim) / dt, -6, 6)) - b.raising) * ease(40); b.jolt = jolt;
    Object.assign(b, { crouch: clamp(crouch, 0, 1), slide, lean, pitch: b.own ? max(UPRIGHT, pitch) : pitch, aim, carry, onward, strike, thrown, ready, brushed: one.brushed });
    one.brushed = null;
    const to = strike?.at;
    b.aimed = to ? Object.assign(b.aimed ?? {}, { x: ((to.x - x) * c - (to.z - z) * s) / k, y: (to.y - y) / k, z: ((to.x - x) * s + (to.z - z) * c) / k }) : null;
    looks = pitch;
    b.vault = vault && { plan: vault.plan, t: vault.t, u: vault.u, left: vault.left, y, yaw: wrap(Math.atan2(-vault.plan.dx, -vault.plan.dz) - one.yaw) };
    b.wallrun = wallrun && Object.assign(b.wallrun ?? {}, wallrun, { d: wallrun.d / k, stride: wallrun.stride / k, y: y / k, x: wallrun.x * c - wallrun.z * s, z: wallrun.x * s + wallrun.z * c, nx: wallrun.nx * c - wallrun.nz * s, nz: wallrun.nx * s + wallrun.nz * c });
    b.dodge = dodge && Object.assign(b.dodge ?? {}, { t: dodge.t, time: dodge.time, n: dodge.n, x: dodge.x * c - dodge.z * s, z: dodge.x * s + dodge.z * c });
    b.tumble = tumble && Object.assign(b.tumble ?? {}, tumble, { yaw: wrap(tumble.yaw - one.yaw) });
    b.stunt = stunt && Object.assign(b.stunt ?? {}, stunt, { x: stunt.x * c - stunt.z * s, z: stunt.x * s + stunt.z * c, yaw: wrap(stunt.yaw - one.yaw) });
    if (stunt?.wall) { const { nx, nz, tx, tz } = stunt; Object.assign(b.stunt, { nx: nx * c - nz * s, nz: nx * s + nz * c, tx: tx * c - tz * s, tz: tx * s + tz * c, gap: stunt.gap / k, along: stunt.along / k, rise: stunt.rise / k, slide: stunt.slide / k }); }
    b.lie = lie && Object.assign(b.lie ?? {}, { k: lie.k, on: lie.on, roll: lie.roll, spin: lie.spin, phase: lie.phase, pace: lie.pace, way: lie.way, room: lie.room / k, left: lie.left / k, right: lie.right / k, axis: wrap(lie.axis - one.yaw) });
    b.eyeY = (one.posture.eyes.y - y) / k; b.looks = pitch;
    const ex = (one.posture.eyes.x - x) / k, ez = (one.posture.eyes.z - z) / k;
    b.look.x = ex * c - ez * s; b.look.y = b.eyeY; b.look.z = ex * s + ez * c;
    b.rifle = blade > 0;
    b.blade += (blade * (1 - 0.35 * slide * aim) * (b.own || vault || strike || tumble || stunt || lie ? 0 : 1) - b.blade) * (fresh ? 1 : ease(7));
    b.grip += (grip - b.grip) * (fresh ? 1 : ease(10));
    if (air && !b.flying) { b.airTime = 0; from = lastY; b.vy = 0; }
    if (air) { b.vy = one.posture.vy ?? clamp((y - lastY) / dt, -12, 12); b.airTime += dt; b.high = y - from; b.over = (one.posture.above ?? max(0, b.high)) / k; b.fell = max(0, -b.vy); } else { if (b.flying) b.landed = 0; else b.landed += dt; b.vy = b.high = b.over = 0; }
    b.flying = air; lastY = y; b.air += ((air ? 1 : 0) - b.air) * ease(14);
  }
  // The trunk from the pelvis up. The head looks where the person looks, as far as the neck lets it
  function trunk(P, Q, turned) {
    const { pelvis, chest, head } = pose;
    turnOf(Q.pelvis, pelvis); turnOf(Q.chest, chest);
    P.chest.copy(at.chest).applyQuaternion(Q.pelvis).add(P.pelvis);
    P.head.copy(at.head).applyQuaternion(Q.chest).add(P.chest);
    Q.head.setFromEuler(e.set(chest.pitch + clamp(looks + head.pitch - chest.pitch, -0.9, 0.95), head.yaw + turned, head.roll, 'YXZ'));
    if (head.free > 0) Q.head.slerp(q.setFromEuler(e.set(head.pitch, head.yaw + turned, head.roll, 'YXZ')), head.free);
  }
  function hang(P, Q, n, parent, x, z) { P[n].copy(at[n]).applyQuaternion(Q[parent]).add(P[parent]); Q[n].copy(Q[parent]).multiply(q.setFromEuler(e.set(x, 0, z, 'YXZ'))); }
  // Legs do not go through each other: a foot in the air goes around the one that stands, always on its own side. Returns how far, m along `passed`
  const passed = { x: 0, z: 0 };
  function pass(side, f, other, x, z, tx, tz, yaw, one, lifted) {
    const k = one.scale, s = sin(one.yaw), c = cos(one.yaw), n = hypot(b.gx, b.gz) + 1e-6, wx = (b.gx * c + b.gz * s) / n, wz = (b.gz * c - b.gx * s) / n;   // the way in the world
    passed.x = -wz; passed.z = wx;
    const far = ((x - other.x) * wx + (z - other.z) * wz) / k, aside = ((x - other.x) * passed.x + (z - other.z) * passed.z) / k;
    const aslant = abs(sin(yaw - Math.atan2(-wx, -wz))), near = soft((PASS.from - abs(far)) / (PASS.from - PASS.full)) * b.moving * soft(n * 1.6 - 0.6), to = ((tx - other.x) * passed.x + (tz - other.z) * passed.z) / k;   // a boot that is not turned to where it goes is wider. While he turns back there is no way for a moment
    if (lifted || near <= 0) {   // its own side of the body. Where the hips look across the way there is none, then the one where it is going to land
      const own = (-b.gz * cos(pose.pelvis.yaw) - b.gx * sin(pose.pelvis.yaw)) / n * (side === 'R' ? 1 : -1);
      f.side = Math.sign(abs(own) > 0.35 ? own : to) || 1;
    }
    const lacks = near * (PASS.wide + PASS.long * aslant) - aside * f.side;
    return f.side * k * near * (lacks + hypot(lacks, 0.015)) / 2;
  }
  // Where a foot is now, in the figure: held in the world, on its way, or as the pose wants. To = { x, y, z, yaw }
  const now = { x: 0, y: 0, z: 0, yaw: 0 };
  function tread(side, one, dt) {
    const p = pose[side], f = feet[side], other = feet[side === 'R' ? 'L' : 'R'], k = one.scale, s = sin(one.yaw), c = cos(one.yaw);
    const tx = one.position.x + (p.x * c + p.z * s) * k, tz = one.position.z + (p.z * c - p.x * s) * k, tyaw = one.yaw + p.yaw;   // its place in the world
    let x = tx, z = tz, yaw = tyaw, y = 0;
    if (fresh) { f.held = p.down > 0.5; f.x = tx; f.z = tz; f.yaw = tyaw; f.step = -1; f.ox = f.oz = f.oyaw = 0; }
    else if (f.step >= 0 && p.down > 0.5) {
      f.step += dt / STEP;
      const g = soft(f.step);
      x = f.fx + (tx - f.fx) * g; z = f.fz + (tz - f.fz) * g; yaw = f.fyaw + wrap(tyaw - f.fyaw) * g; y = sin(PI * min(1, f.step)) * LIFT;
      if (f.step >= 1) { f.step = -1; f.held = true; f.ox = f.oz = f.oyaw = 0; }
    } else if (p.down > 0.5) {
      const ease = exp(-dt * 14);
      if (!f.held) { f.held = true; f.step = -1; f.x = tx + f.ox; f.z = tz + f.oz; f.yaw = tyaw + f.oyaw; }
      if (p.turns) f.yaw += wrap(tyaw - f.yaw) * p.turns;
      x = f.x; z = f.z; yaw = f.yaw;
      const off = hypot(x - tx, z - tz), most = p.slack * k;
      if (b.moving > 0.5) {   // while it goes on, the leg only slips as much as it must
        if (off > most) { x = tx + (x - tx) * most / off; z = tz + (z - tz) * most / off; }
        yaw = tyaw + clamp(wrap(yaw - tyaw), -TURN, TURN);
      } else if ((off > most || abs(wrap(yaw - tyaw)) > TURN) && other.step < 0) { f.step = 0; f.held = false; f.fx = x; f.fz = z; f.fyaw = yaw; }
      else if (off > most * 4) { x = tx + (x - tx) * ease; z = tz + (z - tz) * ease; }
    } else {   // it swings: from where it stood it comes to its way little by little
      const lifted = f.held || f.step >= 0;
      if (lifted) { f.held = false; f.step = -1; f.ox = f.x - tx; f.oz = f.z - tz; f.oyaw = wrap(f.yaw - tyaw); }
      const ease = exp(-dt * 14);
      f.ox *= ease; f.oz *= ease; f.oyaw *= ease;
      x += f.ox; z += f.oz; yaw += f.oyaw;
      if (b.moving > 0 && !b.own && !b.flying) { const by = pass(side, f, other, x, z, tx, tz, yaw, one, lifted); f.by = lifted ? by : f.by + (by - f.by) * (1 - b.haste * exp(-dt * 40)); x += f.by * p.pivot * passed.x; z += f.by * p.pivot * passed.z; }   // a leg that kicks or falls has a way of its own
    }
    // A leg is only so quick, also when the move under it changes at once
    if (!fresh) {
      const far = hypot(x - f.x, z - f.z), most = (2.2 * b.speed + 3.5 + 14 * p.limb) * k * dt;
      if (far > most) { x = f.x + (x - f.x) * most / far; z = f.z + (z - f.z) * most / far; if (f.step < 0 && !f.held) { f.ox = x - tx; f.oz = z - tz; } }
    }
    f.x = x; f.z = z; f.yaw = yaw;
    const dx = (x - one.position.x) / k, dz = (z - one.position.z) / k;
    now.x = dx * c - dz * s; now.z = dx * s + dz * c; now.y = p.y + y; now.yaw = wrap(yaw - one.yaw);
    return now;
  }
  // The ankle of a foot that rolls over its heel or its ball
  function ankleOf(to, place, p) {
    const r = p.pivot, a = p.pitch * r, l = p.roll * r, d = a > 0 ? HEEL : -BALL;   // z of the point it rolls over
    const y = ankle * cos(a) + d * sin(a), z = d + ankle * sin(a) - d * cos(a);
    const s = sin(place.yaw), c = cos(place.yaw), side = -sin(l) * ankle;
    return to.set(place.x + side * c + z * s, place.y + ankle + (y - ankle) * r, place.z + z * c - side * s);
  }

  // The whole body around its middle, or the one of the player around the eyes when the view goes around too. placed = the same as a matrix
  function around(P, Q, one) {
    const W = pose.whole, { stunt } = one.posture, eyed = b.own && stunt?.seen, k = eyed ? 1 : W.own;   // as much as it goes by its middle: feet that still stand do not turn with it
    whirl.setFromAxisAngle(UP, W.axis).multiply(q.setFromEuler(e.set(W.pitch * k, W.yaw * k, W.roll * k, 'YXZ'))).multiply(q.setFromAxisAngle(UP, -W.axis));
    if (eyed) { v.copy(one.posture.eyes).sub(one.position).applyQuaternion(root).divideScalar(one.scale); wanted.copy(v); pivot.copy(v).add(slip); } else {
      pivot.set(0, 0, 0);
      for (const [n, much, y] of HEAVY) pivot.addScaledVector(v.set(0, y, 0).applyQuaternion(Q[n]).add(P[n]), much);
      wanted.copy(pivot).sub(slip).lerp(v.set(W.x, W.y, W.z), W.own);
    }
    for (const n in P) { P[n].sub(pivot).applyQuaternion(whirl).add(wanted); Q[n].premultiply(whirl); }
    if (!eyed) {   // it lies on what is the lowest, and nothing of it goes into the ground
      let deep = Infinity;
      for (const [n, x, y, z, r] of ROUND) deep = min(deep, v.set(x, y, z).applyQuaternion(Q[n]).add(P[n]).y - r);
      const { clock, over } = b.stunt ?? {}, real = deep + (clock ? over / one.scale : b.over);   // over a thing it lies where the feet of the person are, and only the ground itself holds it up
      const up = real < 0 ? -real * W.own : -(clock ? deep : real) * W.rest * W.own;
      for (const n in P) P[n].y += up;
      wanted.y += up;
    }
    placed.makeRotationFromQuaternion(whirl).setPosition(v.copy(pivot).applyQuaternion(whirl).negate().add(wanted));
  }

  // Whoever fell is on the ground in the middle of a movement and lies there in another one. The joints go over from what they were in the last frame, so nothing jumps, and the bones keep their length. fall = left of it, s since then
  const last = { turns: {}, pelvis: new THREE.Vector3(), eyes: new THREE.Vector3(), hands: new THREE.Quaternion() }, late = { pelvis: new THREE.Vector3(), eyes: new THREE.Vector3(), hands: new THREE.Quaternion(), turns: {}, ends: {} }, FALLEN = ['pelvis', 'chest', 'head', 'thigh_R', 'shin_R', 'foot_R', 'thigh_L', 'shin_L', 'foot_L'], NONE = new THREE.Quaternion();
  let fell = false, fall = -1;
  function settle(P, Q, one, shift, dt) {
    const falls = !!(b.tumble || b.stunt?.fails && b.stunt.off), begins = fell && !falls && b.lie?.k >= 1;
    fell = falls;
    if (!falls && !begins && fall < 0) return;
    root.setFromAxisAngle(UP, one.yaw);   // from the figure to the world
    const { eyes: at } = one.posture;
    if (begins) {
      fall = 0;
      late.pelvis.copy(P.pelvis).applyQuaternion(root).multiplyScalar(one.scale).add(one.position).sub(last.pelvis).negate();
      for (const n of FALLEN) (late.turns[n] ??= new THREE.Quaternion()).copy(q.copy(root).multiply(Q[n]).invert()).premultiply(last.turns[n]), (late.ends[n] ??= new THREE.Quaternion()).copy(last.turns[n]);
      if (shift) { late.eyes.copy(last.eyes).sub(v.copy(at).applyMatrix4(shift)); late.hands.copy(last.hands).multiply(q.setFromRotationMatrix(shift).invert()); }
    }
    if (fall >= 0) {
      fall += begins ? 0 : dt;
      const k = (1 + 26 * fall) * exp(-26 * fall);   // soft at the beginning too
      if (k < 0.004) { fall = -1; if (!falls) return; }
      else if (!falls) {
        whirl.copy(root).invert();
        for (const n of FALLEN) {
          const bone = /thigh|shin/.test(n);
          Q[n].premultiply(root);
          if (bone) v.set(0, -1, 0).applyQuaternion(Q[n]).lerp(w.set(0, -1, 0).applyQuaternion(late.ends[n]), k).normalize();
          Q[n].premultiply(q.slerpQuaternions(NONE, late.turns[n], k));
          if (bone) Q[n].premultiply(q.setFromUnitVectors(w.set(0, -1, 0).applyQuaternion(Q[n]), v));   // a leg goes the straight way, whatever its knee turns
          Q[n].premultiply(whirl);
        }
        P.pelvis.add(v.copy(late.pelvis).applyQuaternion(whirl).multiplyScalar(k / one.scale));
        const hung = (n, parent, x, y, z) => P[n].set(x, y, z).applyQuaternion(Q[parent]).add(P[parent]), put = (n, parent) => hung(n, parent, at0[n].x, at0[n].y, at0[n].z);
        put('chest', 'pelvis'); put('head', 'chest');
        for (const [side] of SIDES) { put('thigh_' + side, 'pelvis'); hung('shin_' + side, 'thigh_' + side, 0, -upper, 0); hung('foot_' + side, 'shin_' + side, 0, -lower, 0); put('arm_' + side, 'chest'); }
        let deep = 0;
        for (const [n, x, y, z, r] of ROUND) deep = min(deep, v.set(x, y, z).applyQuaternion(Q[n]).add(P[n]).y - r * 0.8);
        for (const n in P) if (!/fore|hand/.test(n) || !one.posture.arms) P[n].y -= deep * k;
        if (shift) {
          v.copy(at).applyMatrix4(shift).addScaledVector(late.eyes, k);
          q.setFromRotationMatrix(shift).premultiply(whirl.slerpQuaternions(NONE, late.hands, k));
          shift.makeRotationFromQuaternion(q).setPosition(v.sub(w.copy(at).applyQuaternion(q)));
        }
      } else fall = -1;
    }
    if (!falls) return;
    last.pelvis.copy(P.pelvis).applyQuaternion(root).multiplyScalar(one.scale).add(one.position);
    for (const n of FALLEN) (last.turns[n] ??= new THREE.Quaternion()).copy(root).multiply(Q[n]);
    if (shift) { last.eyes.copy(at).applyMatrix4(shift); last.hands.setFromRotationMatrix(shift); }
  }
  // shift = matrix in the world that the hands of somebody seen from the outside go by
  function update(dt, one, P, Q, along, shift, turned = 0) {
    read(dt, one);
    clearPose(pose);
    moves.forEach((move, i) => {
      const k = move.weight(b);
      if (k > 0) { copyPose(next, pose); move.pose(next, b); }
      if (body.trace) body.trace[MOVES[i].name] = k > 0 ? farPose(pose, next) * min(1, k) : 0;
      if (k > 0) mixPose(pose, next, k);
    });
    // Behind a long weapon the left shoulder and hip go ahead
    pose.chest.yaw -= b.blade; pose.pelvis.yaw -= b.blade * 0.5 * (1 - b.slide);   // in a slide the hips go with the knees
    if (b.blade > 0 && b.slide > 0) pose.chest.yaw = max(pose.chest.yaw, min(pose.chest.yaw + b.blade, pose.pelvis.yaw - WAIST));
    if (b.own) {
      const { eyes, hands, chest } = pose, free = b.lie || b.stunt?.kind.placed, ahead = b.tumble || free ? 0 : TOES * (1 - b.moving * b.haste) * (1 - b.air);
      eyes.x = eyes.y = eyes.z = hands.x = hands.y = hands.z = hands.pitch = hands.yaw = hands.roll = 0;
      if (!free) chest.pitch = max(chest.pitch, chest.pitch * BOW);
      pose.R.z -= ahead; pose.L.z -= ahead;
    }
    // Feet first: hips go half of the way after feet that still stand turned
    const ankles = b.feet, lies = b.lie ? soft(b.lie.k * 2) : 0;
    let off = 0;
    for (const [side] of SIDES) { const n = tread(side, one, dt); off += wrap(n.yaw - pose[side].yaw) / 4; yaws[side] = n.yaw; ankleOf(foot, n, pose[side]); ankles[side].x = foot.x; ankles[side].y = foot.y; ankles[side].z = foot.z; }
    pose.pelvis.yaw += off * (1 - lies);
    // The body hangs under the eyes
    P.pelvis.set(0, hip, 0);
    trunk(P, Q, 0);
    const W = pose.whole, loose = W.own;
    root.setFromAxisAngle(UP, one.yaw).invert();
    v.copy(one.posture.eyes).sub(one.position).applyQuaternion(root).divideScalar(one.scale);
    v.x += pose.eyes.x; v.y += pose.eyes.y; v.z += pose.eyes.z;
    q.copy(Q.head);
    if (b.own && !b.tumble && !b.lie && !b.stunt?.kind.placed) {   // the eyes of the player do not turn with the body, so the neck stays behind them also when it goes around, and then further: a shoulder and the back come to where the chest was
      const away = min(1, 1 - cos(pose.head.yaw));
      q.setFromAxisAngle(UP, -pose.head.yaw).multiply(Q.head);
      v.z += BEHIND * away; v.y -= UNDER * away;
    }
    v.sub(w.copy(eyes).setX(eyes.x + (b.own ? 0 : pose.head.x)).applyQuaternion(q).add(P.head));
    P.pelvis.add(v);
    // Off the ground it goes by its middle: first it is put together standing upright, then all of it is turned and brought to where it is
    slip.set(0, 0, 0);
    if (loose > 0) {
      slip.set(-P.pelvis.x, hip - P.pelvis.y, -P.pelvis.z).multiplyScalar(loose); P.pelvis.add(slip);
    }
    // The body sinks when a leg that carries it would not reach the ground. Under the eyes of the player too: they stay where they are, the neck is not seen
    let low = 0;
    const full = (upper + lower) * 0.995;
    for (const [side] of SIDES) {
      if (pose[side].down < 0.5) continue;
      foot.copy(at['thigh_' + side]).applyQuaternion(Q.pelvis).add(P.pelvis);
      const a = ankles[side], flat = hypot(foot.x - a.x, foot.z - a.z);
      low = max(low, min(b.own ? 0.25 : 0.12, foot.y - a.y - sqrt(max(0, full * full - flat * flat))));
    }
    dip.x += low; dip.step(dt); dip.x -= low;   // goes to -low
    const sunk = min(0, dip.x);
    P.pelvis.y += sunk;
    trunk(P, Q, turned);
    b.hips.x = P.pelvis.x; b.hips.y = P.pelvis.y; b.hips.z = P.pelvis.z;
    for (const [side, o] of SIDES) {
      const p = pose[side], thigh = 'thigh_' + side, shin = 'shin_' + side, sole = 'foot_' + side, a = ankles[side], yaw = yaws[side];
      P[thigh].copy(at[thigh]).applyQuaternion(Q.pelvis).add(P.pelvis);
      v.subVectors(foot.set(a.x, a.y, a.z), P[thigh]);
      let d = v.length();
      if (d > full) { foot.copy(P[thigh]).addScaledVector(v, full / d); d = full; }
      v.normalize();
      const x = (upper * upper - lower * lower + d * d) / (2 * d);
      // The knee looks between where the hip and the toes look
      const way = pose.pelvis.yaw + wrap(yaw - pose.pelvis.yaw) / 2 - o * p.out;
      bend.set(-sin(way), p.kneel > 0 ? max(p.up, min(1, p.kneel * 3)) : p.up, -cos(way));   // a leg that gets up from its knee: up too, so the knee does not turn over when the foot goes past the hip
      if (p.bent > 0) bend.normalize().lerp(w.set(p.bx, p.by, p.bz).normalize(), p.bent);
      bend.addScaledVector(v, -bend.dot(v)).normalize();
      knee.copy(P[thigh]).addScaledVector(v, x).addScaledVector(bend, sqrt(max(0, upper * upper - x * x)));
      if (p.kneel > 0) {   // the thigh turns to where its knee lies on the ground in the way it looks
        const high = clamp(P[thigh].y - KNEE, 0, upper), long = sqrt(upper * upper - high * high);
        knee.sub(P[thigh]).lerp(w.set(-sin(way) * long, -high, -cos(way) * long), p.kneel).setLength(upper).add(P[thigh]);
        foot.sub(knee).setLength(lower).add(knee);
      }
      if (knee.y < KNEE) {   // it lies on the ground, the lower leg goes from there
        const high = P[thigh].y - KNEE, long = sqrt(max(0, upper * upper - high * high));
        w.subVectors(knee, P[thigh]).setY(0);
        if (w.lengthSq() < 1e-6) w.copy(bend).setY(0);
        knee.copy(P[thigh]).addScaledVector(w.normalize(), long); knee.y = max(KNEE, P[thigh].y - upper);
        foot.sub(knee).setLength(lower).add(knee);
      }
      if (p.kneel > 0) foot.y = max(foot.y, ankle * 0.7);   // nor does the foot go under it
      w.copy(bend);
      along(Q[thigh], P[thigh], knee, w); P[shin].copy(knee);
      along(Q[shin], knee, foot, w); P[sole].copy(foot);
      Q[sole].setFromEuler(e.set(p.pitch, yaw, p.roll, 'YXZ'));
      if (p.limb > 0) Q[sole].slerp(q.setFromEuler(e.set(p.flex, 0, 0, 'YXZ')).premultiply(Q[shin]), p.limb);
      // Until the real arms are known
      if (!one.posture.arms) { hang(P, Q, 'arm_' + side, 'chest', 0.5, 0.15 * o); hang(P, Q, 'fore_' + side, 'arm_' + side, 1.2, 0); hang(P, Q, 'hand_' + side, 'fore_' + side, 0, 0); }
      else P['arm_' + side].copy(at['arm_' + side]).applyQuaternion(Q.chest).add(P.chest);
    }
    // What the hands do in the world: around the middle of the chest, and with the head
    if (shift) {
      const { eyes, hands } = pose;
      w.set(eyes.x + slip.x, eyes.y + sunk + slip.y, eyes.z + slip.z);
      v.copy(at.arm_R).setX(0).applyQuaternion(Q.chest).add(P.chest).sub(w);   // where the chest would be with the eyes of the person
      turnOf(q, hands);
      w.add(v).sub(knee.copy(v).applyQuaternion(q)); w.x += hands.x; w.y += hands.y; w.z += hands.z;
      shift.makeRotationFromQuaternion(q).setPosition(w);
      if (loose > 0) { around(P, Q, one); shift.premultiply(placed); }
      m.makeRotationAxis(UP, one.yaw).scale(foot.setScalar(one.scale)).setPosition(one.position);
      shift.premultiply(m).multiply(m.invert());
    } else if (loose > 0) around(P, Q, one);
    settle(P, Q, one, shift, dt);
    fresh = false;
  }
  const body = { b, pose, update, clear, trace: null };
  return body;
}

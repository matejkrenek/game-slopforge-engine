// Figures made of stiff parts on joints: they walk, run, strike, give way where they are hit (flinch.js) and fall down limp (ragdoll.js). Any number of them is drawn at once.
//   const puppets = createPuppets(stage.scene, await loadModel(url), { solids: person.walls, onStep, onThud });
//   const one = puppets.add({ x, z, yaw });  one.move(vx, vz, dt) ... one.hit('head', way, power); one.fall({ part, way, power }); puppets.update(dt);
// The model has the nodes of PARTS, nested as they hang: zero of each is the joint, the bone goes down -Y and the front looks to -Z, so the figure stands straight with its arms down.
// one.posture = { ... } makes it stand as somebody else says instead of walking on its own, see `posture` below: a person with a weapon, figure.js
// one.manner = { ... } makes it walk like somebody else than a person, see moves/undead.js
// one.targets = meshes for gun.target(), one for each part, `userData.part` is its name. They are not drawn, but marks on them are
import * as THREE from 'three';
import { spring } from './spring.js';
import { fallAt, fallOf, FALLS } from './falls.js';
import { createBody } from './moves/body.js';
import { createFlinch } from './flinch.js';
import { leg, limit } from './joints.js';
import { createUndead } from './moves/undead.js';
import { createRagdoll } from './ragdoll.js';

const { sin, cos, min, max, abs, sqrt, PI, exp, hypot } = Math, soft = k => { k = max(0, min(1, k)); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;
const LIMBS = ['arm', 'fore', 'hand', 'thigh', 'shin', 'foot'], PARENT = { chest: 'pelvis', head: 'chest', arm: 'chest', fore: 'arm', hand: 'fore', thigh: 'pelvis', shin: 'thigh', foot: 'shin' };
export const PARTS = ['pelvis', 'chest', 'head', ...LIMBS.flatMap(n => [n + '_L', n + '_R'])];
const parentOf = name => { const [kind, side] = name.split('_'), p = PARENT[kind]; return p && (LIMBS.includes(p) ? `${p}_${side}` : p); };
const LEGS = ['thigh', 'shin', 'foot'], PUSH = 13, HEAVY = { chest: 2.1, pelvis: 1.8, head: 0.9 };   // m/s a pistol gives to a point of the usual weight, times more where the blow is spread over more of them
const BLOW = 0.72, LANDS = 0.4;   // s: how long a strike takes, when it lands

const ONE = new THREE.Quaternion(), v = new THREE.Vector3(), w = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), q = new THREE.Quaternion(), r = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4(), size = new THREE.Vector3();
// Turn of a part whose bone goes from a to b and whose front looks to `front`
export const OVER = 0.9;   // m from `position` of one that hangs from a ceiling up to that ceiling, times its scale
const ROLL = 0.42;         // s it needs to turn over
function along(to, a, b, front) {
  Y.subVectors(a, b).normalize();
  Z.copy(front).addScaledVector(Y, -front.dot(Y)).normalize().negate();
  return to.setFromRotationMatrix(m.makeBasis(X.crossVectors(Y, Z), Y, Z));
}
const basis = (to, right, up) => { X.copy(right).normalize(); Y.copy(up).addScaledVector(X, -up.dot(X)).normalize(); return to.setFromRotationMatrix(m.makeBasis(X, Y, Z.crossVectors(X, Y))); };

// most = the largest number of figures, onStep(one, foot, speed), onLand(one) = its strike is where it reaches, onThud(one, part, speed, [x, y, z]) = a part of a falling one hits something, draw = false: only its joints and what bullets meet, somebody else draws the bodies, see crowd.js
export function createPuppets(scene, model, { most = 24, solids = [], draw = true, onStep = () => {}, onLand = () => {}, onThud = () => {} } = {}) {
  const late = new Map();   // s a figure nobody sees has not moved for yet
  let turn = 0;
  const at = Object.fromEntries(PARTS.map(n => [n, model.part(n).position.clone()])), meshOf = n => { const o = model.part(n); return o.isMesh ? o : o.children.find(c => c.isMesh && !PARTS.includes(c.name)); };
  const HIP = at.pelvis.y, UPPER = -at.shin_R.y, LOWER = -at.foot_R.y, SOLE = meshOf('foot_R').geometry;
  if (!SOLE.boundingBox) SOLE.computeBoundingBox();
  const ANKLE = -SOLE.boundingBox.min.y;
  const EYES = new THREE.Vector3(0, 0.125, -0.095);   // from the joint of the neck
  const TOE = new THREE.Vector3(0, -ANKLE * 0.55, -0.16), PALM = new THREE.Vector3(0, -0.15, 0), CROWN = new THREE.Vector3(0, 0.2, -0.01), NECK = at.head;
  const sheets = !draw ? [] : PARTS.map(n => {
    const from = meshOf(n), o = new THREE.InstancedMesh(from.geometry, from.material, most);
    o.name = n; o.count = 0; o.frustumCulled = false; o.castShadow = o.receiveShadow = true; o.raycast = () => {};
    for (let i = 0; i < most; i++) o.setColorAt(i, new THREE.Color(1, 1, 1));
    scene.add(o);
    return o;
  });
  const unseen = new THREE.MeshBasicMaterial({ visible: false }), list = [], spare = [];
  // What bullets hit is never drawn and puts itself where it belongs, so nothing that walks through the scene has to look at every one of them
  const boxes = new THREE.Group();
  boxes.visible = false; boxes.updateMatrixWorld = () => {}; scene.add(boxes);
  function create() {
    const P = Object.fromEntries(PARTS.map(n => [n, new THREE.Vector3()])), Q = Object.fromEntries(PARTS.map(n => [n, new THREE.Quaternion()])), was = Object.fromEntries(PARTS.map(n => [n, { p: new THREE.Vector3(), q: new THREE.Quaternion() }]));
    const S = Object.fromEntries(['turn'].map(n => [n, spring(90, 11)])), root = new THREE.Quaternion(), foot = new THREE.Vector3(), knee = new THREE.Vector3(), bend = new THREE.Vector3();
    const lies = {}, old = { p: Object.fromEntries(PARTS.map(n => [n, new THREE.Vector3()])), q: Object.fromEntries(PARTS.map(n => [n, new THREE.Quaternion()])) };   // where the eyes are in a fall, the pose when it began or ended
    let fading = 0.16, fallen = null, roll = 0, falls = 0, fade = 1, doll = null, phase = 0, step = 0, blow = -1, landed = false, blowing = null, moving = 0, haste = 0, near = 0, last = 1 / 60, habit = {}, steady = false, down = 0, tries = 0;   // s it lies, how many times it was helped down
    const body = createBody({ at, hip: HIP, upper: UPPER, lower: LOWER, ankle: ANKLE, eyes: EYES }), reached = Object.fromEntries(['R', 'L'].map(s => [s, { elbow: new THREE.Vector3(), wrist: new THREE.Vector3(), palm: new THREE.Vector3() }]));
    const undead = createUndead({ at, P, Q, along, hip: HIP, upper: UPPER, lower: LOWER, ankle: ANKLE, parentOf });
    const flinch = createFlinch(LIVELY), T = JOINTS.map(() => new THREE.Vector3()), N = JOINTS.map(() => new THREE.Vector3());   // where the points are by the animation, and with what blows did
    const one = {
      parts: P, turns: Q, position: new THREE.Vector3(), yaw: 0, scale: 1, color: new THREE.Color(), vx: 0, vz: 0,
      look: 0,          // radians the head is turned up
      reach: 0,         // 0 to 1: arms stretched out in front, for one that is nearly there
      prey: null,       // Vector3 in the world: what one with a manner reaches for and gets hold of, see moves/undead.js
      hold: 0,          // 0 to 1: it holds that and does not let go
      over: 0,          // 1 = it hangs from a ceiling, only with the manner 'spider': it turns over around its middle in a moment, and what it stands on is OVER * scale above `position` then
      leaps: 0,         // 0 to 1: it is in the air and stretches out, for the same manner
      sunk: 0,          // metres under the floor, to hide one that lies there
      // How a person stands: { eyes: Vector3 where the eyes are in the world, pitch: how far up they look, lean: -1 left to 1 right, crouch, slide, aim, carry: 0 to 1, grip: m the right wrist is in front of the eyes, air: true off the ground, vy (m/s) and above (m over what is under the feet) meanwhile,
      // gait: from person.js, arms: null or { R: { elbow, wrist, palm }, L } in the world, before `shift` }. The body hangs under the eyes, the legs reach the ground from there, see moves/body.js
      posture: null,
      shift: new THREE.Matrix4(),   // how the body moves the hands and the weapon of somebody with a posture, in the world, on top of where the person has them
      get body() { return body; },
      raised: { R: new THREE.Vector3(), L: new THREE.Vector3() },   // how far the shoulders of somebody with a posture are from their rest, seen from the chest, m without the scale, see girdle.js. Written in onStand
      brushed: null,                // { yaw, pitch } rad the arms of somebody with a posture are swept aside by who strikes, yaw to its left, given again in every frame it lasts, see moves/stagger.js
      onStand: null,                // () the trunk and the legs are where they are in this frame, the arms not yet: `shift` can still be changed
      data: {},         // of the game
      frames: Object.fromEntries(PARTS.map(n => [n, new THREE.Matrix4()])),   // where every part is
      mount: null,      // how it gets onto a thing, see moves/clamber.js. The game brings `position` along by mountAt() of it
      climb: 1,         // less than 1 while it digs itself out of the ground, see moves/undead.js
      gone: new Set(),  // parts that came off: nothing hits them any more
      hits: 0, struck: 0,   // blows it got so far and the power of the last one, for its face
      manner: null, jaw: 0,   // how it moves without a person, see moves/undead.js, and how far that opens its mouth, rad
      get limp() { return !!doll; }, get asleep() { return !!doll?.asleep; }, get striking() { return blow >= 0; },
      get speed() { return hypot(one.vx, one.vz); },
      get middle() { return P.chest; },
      // Speed over the ground, the legs follow it. Where it goes and what is in its way is up to the game
      move(vx, vz, dt) { one.vx = vx; one.vz = vz; one.position.x += vx * dt; one.position.z += vz * dt; },
      // Off its feet at this speed and up again on its own, see falls.js, for a figure without a person. It is moved by the game meanwhile, `down` = it lies or gets up. vary = [-1 to 1, three times]: how this fall differs from others
      knock(vx, vz, vary = [0, 0, 0]) {
        if (doll || fallen) return;
        const name = fallOf(one.yaw, vx, vz);
        one.vx = vx; one.vz = vz; blow = -1; body.clear(); keep();
        if (roll > 0.5) fading = 0.5;   // from a ceiling it turns over on its way down
        roll = one.over = one.leaps = 0;
        fallen = { name, fall: FALLS[name], t: 0, n: ++falls, vary, yaw: one.yaw };
        one.posture = { eyes: new THREE.Vector3(), pitch: 0, gait: { phase: 0, moving: 0, vx: 0, vz: 0 }, tumble: fallen, arms: null };
      },
      get down() { return !!fallen; },
      // how = { name, time: s it takes, lands: s when it reaches }, only for one with a manner
      strike(how = null) { if (blow < 0 && !doll && !fallen) { blow = 0; landed = false; blowing = how; habit.hand = -habit.hand; } },
      // It breaks that off, in the middle of it
      halt() { if (blow >= 0) { one.blend(0.2); blow = -1; blowing = null; } },
      // What it is just doing with its arms and how far it is: { name, time, lands, t } or null
      get swing() { return blow < 0 || !blowing ? null : { ...blowing, t: blow }; },
      // The next pose comes out of the one it has now, over so many seconds
      blend(time = 0.4) { if (!doll) { keep(); fading = time; } },
      // How the blows moved what is in both hands: { from, to: middle between the wrists, turn }, null = not at all
      given: null,
      get steady() { return steady; }, set steady(on) { steady = on; },   // true = it never steps aside after a blow
      // A blow into a part: way = unit vector in the world, power about 1 for a pistol, at = Vector3 where in the world, none = the middle of the part
      hit(part, way, power = 1, at = null) {
        if (doll) { knock(part, way, power * 1.6, at); return; }
        one.hits++; one.struck = power;
        const s = sin(one.yaw), c = cos(one.yaw), [kind, side] = part.split('_'), o = side === 'L' ? 0 : 1;
        points(T);
        for (const [i, share] of spread(part, at, i => T[i])) { const h = PUSH * (HEAVY[kind] ?? 1) * power * share * min(1.5, LIVELY.points[i].w * 1.4); flinch.push(i, [way.x * h, way.y * h, way.z * h]); }
        flinch.weaken(0.35 + 0.4 * power);
        if (kind === 'head') S.turn.v += ((at ? v.copy(at).sub(P.head).cross(way).y * 90 : 0) - (way.x * c - way.z * s) * 5) * power;
        if (LEGS.includes(kind)) {   // the knee gives way and the body drops on that side
          const knee = o ? I.kneeR : I.kneeL, hip = o ? I.hipR : I.hipL, k = min(1.6, power);
          flinch.push(knee, [-s * 1.6 * k, -0.6 * k, -c * 1.6 * k]); flinch.push(hip, [0, -2.6 * k, 0]); flinch.push(I.waist, [0, -1.2 * k, 0]);
          if (kind !== 'thigh' && !steady) flinch.sweep(o, way.x * 0.2 * k, way.z * 0.2 * k);
        }
      },
      // Lets go of everything. off = the head comes off, deep = it goes over the edge of something high: nothing around stops it and there is no ground, the game takes it away when it is deep enough
      fall({ part = 'chest', way = null, power = 1, at = null, off = false, deep = false } = {}) {
        if (doll) return;
        const k = one.scale;
        doll = createRagdoll({
          bodies: BODIES.map(({ part: n, middle, heavy, balls, rods, mass }) => {
            q.copy(Q[n]).multiply(r.copy(was[n].q).invert());
            const spin = 2 * Math.acos(max(-1, min(1, abs(q.w)))) / last * (q.w < 0 ? -1 : 1) / (hypot(q.x, q.y, q.z) || 1), from = v.set(...middle).multiplyScalar(k).applyQuaternion(was[n].q).add(was[n].p), to = w.set(...middle).multiplyScalar(k).applyQuaternion(Q[n]).add(P[n]);
            return { at: P[n], turn: Q[n], mass, middle: middle.map(x => x * k), heavy: heavy.map(x => x * k * k), balls: balls.map(x => x.map(x => x * k)), rods: rods.map(x => x.map(x => x * k)), v: to.sub(from).divideScalar(last).toArray().map(x => max(-7, min(7, x))), spin: [q.x, q.y, q.z].map(x => max(-14, min(14, x * spin))) };
          }),
          joints: tensionOf(part).map(j => ({ ...j, at: HANGS[j.to].map(x => x * k) })), apart: APART
        }, { solids: deep ? [] : solids, floor: deep ? -Infinity : 0, onHit: (i, speed, p) => onThud(one, PARTS[i], speed, p) });
        if (off) doll.joints[PARTS.indexOf('head') - 1].on = false;
        doll.free = off; down = tries = 0;
        if (way) knock(part, way, power * 1.6, at);
        if (part === 'head') { const s = sin(one.yaw), c = cos(one.yaw); for (const n of ['shin_L', 'shin_R']) doll.push(PARTS.indexOf(n), [-s * 9, 0, -c * 9], P[n]); doll.push(0, [0, -25, 0]); }   // nothing holds the knees any more
        flinch.clear(); one.given = null;
      },
      update(dt) {
        if (dt <= 0) return;
        for (const n of PARTS) { was[n].p.copy(P[n]); was[n].q.copy(Q[n]); }
        last = dt;
        if (doll) { if (!doll.asleep) { doll.update(dt); topple(dt); lie(); } } else { walk(dt); giveWay(dt); if (one.posture || one.manner?.gait !== 'spider') human(); }   // whose joints are broken has no such limits
        place();
      }
    };
    // Meshes that bullets hit
    one.targets = PARTS.map(n => {
      const o = new THREE.Mesh(meshOf(n).geometry, unseen);
      o.matrixAutoUpdate = false; o.userData = { part: n, puppet: one };
      boxes.add(o);
      return o;
    });
    // blend = s in which the pose it has now, such as that of a limp one, goes over into the next one, 0 = at once
    one.reset = ({ x = 0, y = 0, z = 0, yaw = 0, scale = 1, color = '#fff', blend = 0 } = {}) => {
      if (blend) for (const n of PARTS) { old.p[n].copy(P[n]); old.q[n].copy(Q[n]); }
      doll = fallen = blowing = null; fade = 1; blow = -1; undead.reset(); near = moving = haste = 0; phase = Math.random() * 6; step = Math.floor(phase / PI);
      one.position.set(x, y, z); one.yaw = yaw; one.scale = scale; one.color.set(color); one.vx = one.vz = one.look = one.reach = one.hold = one.sunk = one.over = one.leaps = roll = 0; one.data = {}; one.manner = one.prey = one.mount = null; one.jaw = one.hits = one.struck = 0; one.climb = 1; one.gone.clear(); one.posture = one.brushed = null; one.raised.R.set(0, 0, 0); one.raised.L.set(0, 0, 0); body.clear();
      for (const s of Object.values(S)) s.x = s.v = 0;
      flinch.clear(); one.given = null;
      const rnd = k => (Math.random() * 2 - 1) * k;
      habit = { hand: Math.random() < 0.5 ? 1 : -1, tilt: rnd(0.2), lean: rnd(0.07), wide: 0.1 + Math.random() * 0.14, bent: rnd(0.35), lag: rnd(0.4), beat: 0.9 + Math.random() * 0.2 };
      walk(1e-3); place();
      for (const n of PARTS) { was[n].p.copy(P[n]); was[n].q.copy(Q[n]); }
      if (blend) { for (const n of PARTS) old.p[n].sub(one.position); fade = 0; fading = blend; }
      return one;
    };
    // --- On its feet. Everything here is seen from the figure, then turned to the world
    function walk(dt) {
      const speed = one.speed / one.scale, s = sin(one.yaw), c = cos(one.yaw), gx = speed > 0.05 ? (one.vx * c - one.vz * s) / one.speed : 0, gz = speed > 0.05 ? (one.vx * s + one.vz * c) / one.speed : -1;
      for (const x of Object.values(S)) x.step(dt);
      if (fallen) tumble(dt);
      if (one.posture) { stand(dt); settle(dt); return; }
      if (one.manner) {
        const time = blowing?.time ?? BLOW;
        if (blow >= 0) { blow += dt; if (!landed && blow >= (blowing?.lands ?? LANDS)) { landed = true; onLand(one); } if (blow > time) { blow = -1; blowing = null; } }
        roll += max(-dt / ROLL, min(dt / ROLL, (one.manner.gait === 'spider' ? one.over : 0) - roll));
        undead.pose(one, dt, { habit, speed, gx, gz, blow: blow < 0 ? null : { name: blowing?.name ?? 'swipe', t: blow, time, lands: blowing?.lands ?? LANDS }, look: S.turn.x, step: foot => onStep(one, foot, speed) });
        toWorld(); settle(dt); return;
      }
      moving += (min(1, speed / 1.2) - moving) * (1 - exp(-dt * 8));
      haste += (max(0, min(1, (speed - 1.6) / 2.6)) - haste) * (1 - exp(-dt * 6));
      near += (one.reach - near) * (1 - exp(-dt * 7));
      const stride = 0.74 * habit.beat * sqrt(max(0.7, speed / 1.7));
      phase += speed * dt / stride * PI;
      if (Math.floor(phase / PI) !== step) { step = Math.floor(phase / PI); onStep(one, step & 1, speed); }
      if (blow >= 0) { blow += dt; if (!landed && blow >= LANDS) { landed = true; onLand(one); } if (blow > BLOW) blow = -1; }
      const hitting = blow < 0 ? 0 : soft(blow / 0.12) * soft((BLOW - blow) / 0.25), down = blow < 0 ? 0 : soft((blow - 0.26) / (LANDS - 0.26));
      const reach = stride * moving, stance = 0.6 - 0.2 * haste, swing = cos(phase) * moving;
      const y = HIP - 0.018 - (0.012 + 0.05 * haste) * moving - (1 - abs(sin(phase))) * 0.035 * moving - 0.05 * down * hitting;
      P.pelvis.set(sin(phase) * -0.012 * moving, y, 0);
      Q.pelvis.setFromEuler(e.set(-0.05 - 0.1 * haste, -swing * 0.14, cos(phase) * 0.03 * moving, 'YXZ'));
      const turn = (name, x, y, z) => { const p = parentOf(name); P[name].copy(at[name]).applyQuaternion(Q[p]).add(P[p]); Q[name].copy(Q[p]).multiply(q.setFromEuler(e.set(x, y, z, 'YXZ'))); };
      turn('chest', -0.05 - 0.16 * haste - habit.lean - 0.28 * down * hitting + 0.12 * hitting * (1 - down), swing * 0.3 + hitting * habit.hand * mix(-0.35, 0.3, down), sin(phase * 2) * 0.01);
      turn('head', 0.1 + 0.2 * haste + habit.lean + one.look, -swing * 0.16 + S.turn.x, habit.tilt);
      for (const [side, o] of [['R', 1], ['L', -1]]) {
        const forth = cos(phase + habit.lag * 0.4) * -o * moving, mine = hitting * (habit.hand === o ? 1 : 0.25);
        let up = 0.08 + forth * (0.45 + 0.4 * haste), elbow = 0.25 + (0.35 + 0.95 * haste) * moving + forth * 0.25 + habit.bent * 0.6, out = habit.wide, twist = 0;
        up = mix(up, 1.25 + forth * 0.12 + habit.bent * 0.3, near); elbow = mix(elbow, 0.42 + forth * 0.1, near); out = mix(out, -0.05, near);
        up = mix(up, mix(2.75, 0.75, down), mine); elbow = mix(elbow, mix(1.35, 0.25, down), mine); out = mix(out, mix(0.25, -0.12, down), mine);
        turn('arm_' + side, up, twist * o, out * o);
        turn('fore_' + side, max(0.05, elbow), 0, 0);
        turn('hand_' + side, mix(0.1, -0.25, near), 0, 0);
        // Legs: the foot stays where it landed while the body goes over it, the knee follows from that
        const thigh = 'thigh_' + side, shin = 'shin_' + side, sole = 'foot_' + side, u = (((phase / (2 * PI) - (o > 0 ? 0 : 0.5)) % 1) + 1) % 1, on = u < stance, k = on ? u / stance : (u - stance) / (1 - stance), f = k * k * (3 - 2 * k);
        const far = reach * stance * 2 * (on ? 0.5 - k : f - 0.5), lift = on ? 0 : sin(PI * k) * (0.09 + 0.26 * haste) * moving;
        P[thigh].copy(at[thigh]).applyQuaternion(Q.pelvis).add(P.pelvis);
        foot.set(o * (0.12 - 0.05 * haste * moving) + gx * far, ANKLE + lift + (on && k > 0.7 ? (k - 0.7) * 0.2 * moving : 0), (1 - moving) * o * 0.06 + gz * far + 0.06 * haste);
        v.subVectors(foot, P[thigh]);
        let d = v.length();
        const full = (UPPER + LOWER) * 0.998;
        if (d > full) { foot.copy(P[thigh]).addScaledVector(v, full / d); d = full; }
        v.normalize();
        const a = (UPPER * UPPER - LOWER * LOWER + d * d) / (2 * d);
        bend.set(o * 0.12, 0, -1).addScaledVector(v, -(o * 0.12 * v.x - v.z)).normalize();
        knee.copy(P[thigh]).addScaledVector(v, a).addScaledVector(bend, sqrt(max(0, UPPER * UPPER - a * a)));
        w.copy(bend);
        along(Q[thigh], P[thigh], knee, w); P[shin].copy(knee);
        along(Q[shin], knee, foot, w); P[sole].copy(foot);
        Q[sole].setFromEuler(e.set((on ? (k < 0.2 ? 0.25 * (1 - k * 5) : k > 0.6 ? -(k - 0.6) * 1.5 : 0) : mix(-0.6, 0.25, f) - lift) * moving, -o * 0.12, 0, 'YXZ'));
      }
      toWorld(); settle(dt);
    }
    // --- Down and up again without a person. The way in and out of it goes over in a moment from the last pose
    function keep() { for (const n of PARTS) { old.p[n].copy(P[n]).sub(one.position); old.q[n].copy(Q[n]); } fade = 0; fading = 0.16; }
    function settle(dt) {
      if (fade >= 1) return;
      fade = min(1, fade + dt / fading);
      const k = 1 - soft(fade);
      for (const n of PARTS) { P[n].lerp(v.copy(old.p[n]).add(one.position), k); Q[n].slerp(old.q[n], k); }
    }
    function tumble(dt) {
      fallen.t += dt;
      if (fallen.t >= fallen.fall.time) { fallen = null; one.posture = null; keep(); return; }
      fallAt(fallen.name, fallen.t, lies);
      const { eyes } = one.posture, back = lies.back * one.scale;
      eyes.set(one.position.x + back * sin(fallen.yaw), one.position.y + lies.eye * one.scale, one.position.z + back * cos(fallen.yaw));
      one.yaw = fallen.yaw;
    }
    function toWorld() {
      root.setFromAxisAngle(v.set(0, 1, 0), one.yaw);
      if (roll > 0) {
        r.setFromAxisAngle(v.set(0, 0, 1), soft(roll) * PI);
        for (const n of PARTS) { P[n].y -= OVER / 2; P[n].applyQuaternion(r); P[n].y += OVER / 2; Q[n].premultiply(r); }
      }
      for (const n of PARTS) { P[n].multiplyScalar(one.scale).applyQuaternion(root).add(one.position); Q[n].premultiply(root); }
    }
    // --- As a person stands: moves/body.js, and the arms as they really are
    function stand(dt) {
      body.update(dt, one, P, Q, along, steady ? null : one.shift, S.turn.x);
      moving = body.b.moving; haste = body.b.haste;
      toWorld();
      one.onStand?.();
      const { arms } = one.posture;
      if (!arms) return;
      for (const side of ['R', 'L']) {
        P['arm_' + side].add(shoulderOf(side));
        const arm = 'arm_' + side, fore = 'fore_' + side, hand = 'hand_' + side, { elbow, wrist, palm } = reached[side];
        for (const n in reached[side]) { reached[side][n].copy(arms[side][n]); if (!steady) reached[side][n].applyMatrix4(one.shift); }
        along(Q[arm], P[arm], elbow, w.subVectors(wrist, elbow)); P[fore].copy(elbow);
        v.set(1, 0, 0).applyQuaternion(Q[arm]);
        along(Q[fore], elbow, wrist, w.subVectors(elbow, wrist).normalize().cross(v)); P[hand].copy(wrist);
        along(Q[hand], wrist, palm, w.set(0, 0, -1).applyQuaternion(Q[fore]));
      }
    }
    // --- What blows do to it
    // Every point of the skeleton from the turns and places of the parts
    function points(to) { JOINTS.forEach(([n, end], i) => { if (end) to[i].copy(end).multiplyScalar(one.scale).applyQuaternion(Q[n]).add(P[n]); else to[i].copy(P[n]); }); return to; }
    // Which points take a blow and how much of it: those near to where it came. where(i) = the place of a point
    function spread(part, at, where) {
      const near = AROUND[part] ?? ENDS[part];
      if (!at) return ENDS[part].map((i, n) => [i, n ? 0.6 : 0.4]);
      const list = near.map(i => [i, 1 / (where(i).distanceToSquared(at) + 0.006)]), all = list.reduce((sum, [, k]) => sum + k, 0);
      return list.map(([i, k]) => [i, k / all]);
    }
    // Limbs and the head hang on the trunk exactly where their joints are: bones never stretch
    function hang() {
      P.chest.copy(at.chest).multiplyScalar(one.scale).applyQuaternion(Q.pelvis).add(P.pelvis);
      for (const n of ['head', 'arm_L', 'arm_R', 'thigh_L', 'thigh_R']) { const p = parentOf(n); P[n].copy(at[n]).multiplyScalar(one.scale).applyQuaternion(Q[p]).add(P[p]); }
      for (const side of ['R', 'L']) P['arm_' + side].add(shoulderOf(side));
    }
    const shoulderOf = side => v.copy(one.raised[side]).multiplyScalar(one.scale).applyQuaternion(Q.chest);
    const bone = (name, a, b, c, d) => Q[name].premultiply(r.setFromUnitVectors(X.subVectors(b, a).normalize(), Y.subVectors(d, c).normalize()));
    function giveWay(dt) {
      one.given = null;
      if (!flinch.awake) return;
      points(T);
      if (!flinch.update(dt, T, !steady && one.speed < 0.6)) return;
      T.forEach((t, i) => N[i].copy(t).add(flinch.offsets[i]));
      const mid = (to, p, a, b) => to.addVectors(p[a], p[b]).multiplyScalar(0.5);
      // The two parts with three points
      const trunk = p => [basis(new THREE.Quaternion(), v.subVectors(p[I.hipR], p[I.hipL]), mid(w, p, I.hipL, I.hipR).negate().add(p[I.waist])), basis(new THREE.Quaternion(), v.subVectors(p[I.armR], p[I.armL]), mid(w, p, I.armL, I.armR).sub(p[I.waist]))];
      const before = trunk(T), after = trunk(N);
      Q.pelvis.premultiply(after[0].multiply(before[0].invert())); Q.chest.premultiply(after[1].multiply(before[1].invert()));
      mid(P.pelvis, N, I.hipL, I.hipR).sub(v.addVectors(at.thigh_L, at.thigh_R).multiplyScalar(one.scale / 2).applyQuaternion(Q.pelvis));
      hang();
      for (const [name, a, b, c] of BONES) {
        if (/^(fore|shin)/.test(name)) continue;   // goes with the upper one
        if (c === undefined) { bone(name, T[a], T[b], N[a], N[b]); continue; }   // the foot is already where it stands
        // Two bones of a limb: the end stays where it is, the joint between them goes where both reach
        const lower = BONES.find(x => x[1] === b)[0], from = P[name], u = T[a].distanceTo(T[b]), d = T[b].distanceTo(T[c]), way = v.subVectors(N[c], from), far = min(way.length(), (u + d) * 0.999);
        way.normalize(); foot.copy(from).addScaledVector(way, far);
        const x = max(-u, min(u, (u * u - d * d + far * far) / (2 * far)));
        bend.subVectors(N[b], from); bend.addScaledVector(way, -bend.dot(way)).normalize();
        knee.copy(from).addScaledVector(way, x).addScaledVector(bend, sqrt(max(0, u * u - x * x)));
        bone(name, T[a], T[b], from, knee); P[lower].copy(knee); bone(lower, T[b], T[c], knee, foot);
        P[(name.startsWith('arm') ? 'hand_' : 'foot_') + name.at(-1)].copy(foot);
      }
      const from = mid(new THREE.Vector3(), T, I.wristL, I.wristR), to = mid(new THREE.Vector3(), N, I.wristL, I.wristR);
      one.given = { from, to, turn: new THREE.Quaternion().setFromUnitVectors(mid(v, T, I.armL, I.armR).negate().add(from).normalize(), mid(w, N, I.armL, I.armR).negate().add(to).normalize()) };
    }
    // --- What no move and no blow can do: every joint stays in the range of a human, see joints.js. The chest, the eyes and the arms of a person stay where they are, the pelvis goes after the legs
    const hips = { R: { hip: new THREE.Vector3(), foot: new THREE.Vector3(), P: {}, Q: {} }, L: { hip: new THREE.Vector3(), foot: new THREE.Vector3(), P: {}, Q: {} } }, sized = {}, tilt = new THREE.Quaternion(), still = new THREE.Quaternion();
    for (const s of ['R', 'L']) for (const n of LEGS) { hips[s].P[n] = P[`${n}_${s}`]; hips[s].Q[n] = Q[`${n}_${s}`]; }
    const first = ['R', 'L'].flatMap(s => LEGS.map(n => ({ at: P[`${n}_${s}`], turn: Q[`${n}_${s}`], p: new THREE.Vector3(), q: new THREE.Quaternion() })));
    function human() {
      const k = one.scale, floor = one.position.y - (one.posture?.above ?? 0) * +!!one.posture?.air - (one.mount ? 9 : 0);
      sized.upper = UPPER * k; sized.lower = LOWER * k; sized.sole = ANKLE * k; sized.heel = 0.055 * k; sized.ball = 0.135 * k;
      for (const f of first) { f.p.copy(f.at); f.q.copy(f.turn); }
      for (let turn = 0; ; turn++) {
        // The back between them: the pelvis gives way
        r.copy(Q.chest);
        if (limit('back', 1, Q.pelvis, r) > 0 || turn || r.dot(Q.chest) < 0.999999) { Q.pelvis.premultiply(r.invert().premultiply(Q.chest)).normalize(); P.pelvis.copy(P.chest).sub(v.copy(at.chest).multiplyScalar(k).applyQuaternion(Q.pelvis)); }
        let missed = 0;
        tilt.identity();
        if (turn) for (const f of first) { f.at.copy(f.p); f.turn.copy(f.q); }
        for (const [side, o] of [['R', 1], ['L', -1]]) {
          const { hip, P: p, Q: q } = hips[side];
          hip.copy(p.thigh.copy(at['thigh_' + side]).multiplyScalar(k).applyQuaternion(Q.pelvis).add(P.pelvis));
          v.copy(p.foot);
          const over = leg(o, Q.pelvis, p, q, sized, floor);
          if (over > 0.01) { missed = 1; still.setFromUnitVectors(X.subVectors(p.foot, hip).normalize(), Y.subVectors(v, hip).normalize()); tilt.premultiply(still.slerp(ONE, 1 - min(0.4, over / max(still.angleTo(ONE), 1e-4)))); }
        }
        if (turn > 1 || !missed) break;
        Q.pelvis.premultiply(tilt);   // a leg that goes further than its hip takes the pelvis with it
      }
      limit('neck', 1, Q.chest, Q.head);
      if (one.posture) return;
      for (const [s, o] of [['_R', 1], ['_L', -1]]) {   // arms that hold nothing
        limit('shoulder', o, Q.chest, Q['arm' + s]); P['fore' + s].copy(at['fore' + s]).multiplyScalar(k).applyQuaternion(Q['arm' + s]).add(P['arm' + s]);
        limit('elbow', o, Q['arm' + s], Q['fore' + s]); P['hand' + s].copy(at['hand' + s]).multiplyScalar(k).applyQuaternion(Q['fore' + s]).add(P['fore' + s]);
      }
    }
    // --- Limp
    // Nobody who is dead stays sitting
    function topple(dt) {
      down += dt;
      if (down < 0.8 || tries > 4) return;
      const feet = max(P.foot_L.y, P.foot_R.y), hips = min(P.thigh_L.y, P.thigh_R.y), neck = P.head;
      if (min(hips, neck.y) - feet < 0.2 * one.scale && neck.y - one.position.y < 0.34 * one.scale) return;
      tries++; down = 0.4;
      v.subVectors(neck, P.pelvis).setY(0); w.subVectors(P.thigh_R, P.thigh_L).setY(0).normalize().multiplyScalar(v.dot(w) < 0 ? -1 : 1).addScaledVector(v.normalize(), 0.5).multiplyScalar(40);
      doll.push(PARTS.indexOf('chest'), w.toArray(), neck);
    }
    // A blow into what lies or falls, kg m/s at the points that take it
    function knock(part, way, power, at) {
      points(T);
      const few = AROUND[part] && at ? 1.6 : 1;
      for (const [i, share] of spread(part, at, i => T[i])) { const h = 3.2 * DEAD[i] * (part === 'head' ? 0.7 : LEGS.includes(part.split('_')[0]) ? 0.8 : 1) * power * share * few * min(1.6, 1.8 / JOINTS[i][3]); doll.push(PARTS.indexOf(JOINTS[i][0]), [way.x * h, way.y * h + 0.2 * h, way.z * h], T[i]); }
    }
    // Parts go where the bodies are. Each hangs exactly on the one before it, so no bone ever stretches, and none is seen further than its joint goes
    function lie() {
      PARTS.forEach((n, i) => Q[n].copy(doll.bodies[i].q));
      for (const { name, side, b, slack, on } of doll.joints) if (on && slack <= 0) { const i = doll.bodies.indexOf(b); limit(name, side, Q[parentOf(PARTS[i])], Q[PARTS[i]], false); }
      doll.zero(0, P.pelvis);
      PARTS.forEach((n, i) => { if (i) P[n].copy(at[n]).multiplyScalar(one.scale).add(doll.gap(i - 1, v)).applyQuaternion(Q[parentOf(n)]).add(P[parentOf(n)]); });
      if (doll.free) doll.zero(PARTS.indexOf('head'), P.head);
      for (const side of ['R', 'L']) doll.gap(PARTS.indexOf('arm_' + side) - 1, one.raised[side]).divideScalar(one.scale);   // shoulders that were raised come down, see girdle.js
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

  // Points that take blows: [part, its end or null for its joint, radius, weight]
  const J = {
    hipL: ['thigh_L', null, 0.1, 3], hipR: ['thigh_R', null, 0.1, 3], waist: ['chest', null, 0.1, 3], armL: ['arm_L', null, 0.075, 2.2], armR: ['arm_R', null, 0.075, 2.2], neck: ['chest', NECK, 0.06, 2],
    base: ['head', null, 0.07, 1.4], crown: ['head', CROWN, 0.095, 1.4],
    elbowL: ['fore_L', null, 0.045, 0.8], elbowR: ['fore_R', null, 0.045, 0.8], wristL: ['hand_L', null, 0.035, 0.6], wristR: ['hand_R', null, 0.035, 0.6], palmL: ['hand_L', PALM, 0.03, 0.4], palmR: ['hand_R', PALM, 0.03, 0.4],
    kneeL: ['shin_L', null, 0.062, 1.6], kneeR: ['shin_R', null, 0.062, 1.6], heelL: ['foot_L', null, 0.055, 1], heelR: ['foot_R', null, 0.055, 1], toeL: ['foot_L', TOE, 0.03, 0.6], toeR: ['foot_R', TOE, 0.03, 0.6]
  };
  const JOINTS = Object.values(J), I = Object.fromEntries(Object.keys(J).map((k, i) => [k, i])), sides = f => ['L', 'R'].flatMap(s => f(s).map(([a, b, ...more]) => [I[a] ?? I[a + s], I[b] ?? I[b + s], ...more]));
  const STICKS = [['hipL', 'hipR'], ['hipL', 'waist'], ['hipR', 'waist'], ['waist', 'armL'], ['waist', 'armR'], ['armL', 'armR'], ['armL', 'neck'], ['armR', 'neck'], ['waist', 'neck'], ['neck', 'base'], ['base', 'crown']].map(([a, b]) => [I[a], I[b]])
    .concat(sides(() => [['arm', 'elbow', , 0.045], ['elbow', 'wrist', , 0.038], ['wrist', 'palm'], ['hip', 'knee', , 0.07], ['knee', 'heel', , 0.05], ['heel', 'toe']]));
  // On its feet: how strongly muscles keep each point in its place, the weapon keeps both hands together
  const HOLD = { hip: 170, waist: 180, arm: 170, neck: 170, base: 190, crown: 190, elbow: 150, wrist: 150, palm: 150, knee: 120, heel: 0, toe: 0 };
  const LIVELY = { points: Object.entries(J).map(([k, [, , , weight]]) => { const hold = HOLD[k.replace(/[LR]$/, '')]; return { w: hold ? 1 / weight : 0, hold }; }), sticks: [...STICKS, [I.wristL, I.wristR], [I.hipL, I.neck], [I.hipR, I.neck]], feet: [[I.heelL, I.toeL], [I.heelR, I.toeR]], hips: [I.hipL, I.hipR] };
  // part, from, to, the end of the next bone for the upper one of a limb. Upper ones come first
  const BONES = [['head', I.base, I.crown], ...['L', 'R'].flatMap(s => [['arm', 'elbow', 'arm_', 'wrist'], ['elbow', 'wrist', 'fore_'], ['wrist', 'palm', 'hand_'], ['hip', 'knee', 'thigh_', 'heel'], ['knee', 'heel', 'shin_'], ['heel', 'toe', 'foot_']].map(([a, b, n, c]) => [n + s, I[a + s], I[b + s], I[c + s]]))];
  // What the points weigh when nobody carries them any more, kg: the trunk is heavy, hands and feet only follow it
  const DEAD = Object.keys(J).map(k => ({ hip: 9.5, waist: 13, arm: 7, neck: 4, base: 2, crown: 3.6, elbow: 2.2, wrist: 1.2, palm: 0.5, knee: 5.5, heel: 2.8, toe: 0.6 })[k.replace(/[LR]$/, '')]);
  // One without strength, metres and kg, seen from the joint of each part. middle = centre of mass, heavy = how hard it is to turn across and along its bone (light parts more than they are, so that they do not whirl), balls = [x, y, z, radius] what lies on the ground,
  // rods = [from, to, radius] what others cannot go through: the body in its clothes. Those of limbs begin where they are out of the trunk
  const UP = -at.fore_R.y, DOWN = -at.hand_R.y, HIGH = at.head.y, WAIST = at.chest.y;
  const SHAPE = {
    pelvis: { mass: 12, middle: [0, 0.03, -0.015], heavy: [0.12, 0.12], balls: [[-0.075, 0, -0.015, 0.1], [0.075, 0, -0.015, 0.1], [-0.06, WAIST * 0.6, -0.03, 0.1], [0.06, WAIST * 0.6, -0.03, 0.1]], rods: [[-0.07, 0, -0.015, 0.07, 0, -0.015, 0.1], [-0.055, WAIST * 0.6, -0.03, 0.055, WAIST * 0.6, -0.03, 0.105]] },
    chest: { mass: 26, middle: [0, HIGH * 0.35, -0.04], heavy: [0.48, 0.36], balls: [-1, 1].flatMap(s => [[s * 0.055, 0, -0.04, 0.105], [s * 0.065, HIGH * 0.5, -0.05, 0.11], [s * 0.11, HIGH * 0.7, -0.03, 0.08]]), rods: [-1, 1].map(s => [s * 0.055, 0, -0.04, s * 0.06, HIGH * 0.55, -0.045, 0.105]) },
    head: { mass: 5.5, middle: [0, 0.1, -0.03], heavy: [0.035, 0.03], balls: [[0, 0.07, -0.04, 0.085], [0, 0.15, -0.035, 0.09]], rods: [[0, 0.06, -0.035, 0, 0.14, -0.035, 0.09]] },
    arm: { mass: 2.4, middle: [0, -UP * 0.45, 0], heavy: [0.022, 0.009], balls: [[0, 0, 0, 0.065], [0, -UP * 0.5, 0, 0.052]], rods: [[0, -UP * 0.42, 0, 0, -UP, 0, 0.05]] },
    fore: { mass: 1.5, middle: [0, -DOWN * 0.43, 0], heavy: [0.013, 0.006], balls: [[0, 0, 0, 0.047], [0, -DOWN * 0.5, 0, 0.044]], rods: [[0, -DOWN * 0.05, 0, 0, -DOWN * 0.95, 0, 0.043]] },
    hand: { mass: 0.6, middle: [0, -0.07, 0], heavy: [0.004, 0.003], balls: [[0, 0, 0, 0.036], [0, -0.09, 0, 0.032], [0, -0.15, -0.01, 0.022]], rods: [[0, -0.02, 0, 0, -0.13, 0, 0.032]] },
    thigh: { mass: 8.5, middle: [0, -UPPER * 0.43, -0.01], heavy: [0.16, 0.045], balls: [[0, -UPPER * 0.5, -0.01, 0.08]], rods: [[0, -UPPER * 0.32, -0.015, 0, -UPPER * 0.92, -0.01, 0.082]] },
    shin: { mass: 3.6, middle: [0, -LOWER * 0.42, 0.005], heavy: [0.06, 0.018], balls: [[0, 0, -0.005, 0.068], [0, -LOWER * 0.5, 0.01, 0.06]], rods: [[0, -LOWER * 0.05, 0, 0, -LOWER * 0.9, 0.005, 0.06]] },
    foot: { mass: 1.3, middle: [0, -ANKLE * 0.5, -0.05], heavy: [0.012, 0.01], balls: [[0, 0.035 - ANKLE, 0.04, 0.035], [0.028, 0.03 - ANKLE, -0.15, 0.03], [-0.028, 0.03 - ANKLE, -0.15, 0.03]], rods: [[0, -ANKLE * 0.5, 0.03, 0, -ANKLE * 0.55, -0.15, 0.038]] }
  };
  const HANGS = PARTS.map(n => at[n].toArray()), BODIES = PARTS.map(n => ({ part: n, ...SHAPE[n.split('_')[0]] }));
  // Everything is solid for everything else, only neighbours on one joint are not: what the joint does not let them do they never do
  const kind = n => n.split('_')[0], APART = PARTS.flatMap((a, i) => PARTS.slice(i + 1).filter(b => parentOf(a) !== b && parentOf(b) !== a && !(kind(a) === 'thigh' && kind(b) === 'foot' && a.at(-1) === b.at(-1)) && !(a === 'pelvis' && b === 'head')).map(b => [i, PARTS.indexOf(b)]));
  // Every joint has a tension of its own, see ragdoll.js: [part, joint of a human, rate, rate while muscles still hold, seconds until they let go, hold]
  const TENSION = [['head', 'neck', 9, 26, 0.35, 12], ['chest', 'back', 10, 30, 0.5, 14], ['arm', 'shoulder', 4, 14, 0.3, 5], ['fore', 'elbow', 5, 15, 0.3, 6], ['hand', 'wrist', 12, 16, 0.4, 14], ['thigh', 'hip', 5, 18, 0.5, 5], ['shin', 'knee', 5, 18, 0.45, 5], ['foot', 'ankle', 14, 18, 0.6, 14]];
  // A shot into the head turns all muscles off at once, one into a limb those of that limb
  function tensionOf(part) {
    const [hit, side = ''] = part.split('_'), legs = LEGS.includes(hit);
    return TENSION.flatMap(([k, name, rate, first, fade, hold]) => PARTS.filter(n => kind(n) === k).map(n => ({ name, side: n.endsWith('L') ? -1 : 1, of: PARTS.indexOf(parentOf(n)), to: PARTS.indexOf(n), rate, hold, fade: fade * (0.8 + Math.random() * 0.4), first: hit === 'head' || side && n.endsWith(side) && LEGS.includes(k) === legs ? rate : first }))).sort((a, b) => a.to - b.to);   // in the order of PARTS
  }
  const ENDS = { pelvis: [I.hipL, I.waist], chest: [I.waist, I.neck], head: [I.base, I.crown], ...Object.fromEntries(BONES.slice(1).map(([n, a, b]) => [n, [a, b]])) };

  const AROUND = { pelvis: [I.hipL, I.hipR, I.waist], chest: [I.waist, I.armL, I.armR, I.neck, I.hipL, I.hipR], head: [I.base, I.crown, I.neck] };

  // Where the joints are when a figure stands without a turn, by its parts
  const placed = {};
  for (const n of PARTS) { const p = parentOf(n); placed[n] = at[n].clone(); if (p) placed[n].add(placed[p]); }

  return {
    list, sheets, rest: placed,
    // options: x, z, yaw, scale, color (multiplies the colours of the model). null = there are too many
    add(options) {
      if (list.length >= most) return null;
      const one = (spare.pop() ?? create()).reset(options);
      list.push(one);
      return one;
    },
    // Takes one away for good. Its meshes will be used again, so clear what the game put on them
    remove(one) {
      const i = list.indexOf(one);
      if (i < 0) return;
      list.splice(i, 1); spare.push(one);
      for (const o of one.targets) { o.matrix.makeTranslation(0, -1000, 0); o.updateMatrixWorld(true); }
    },
    // Figures made ahead, so that nothing is created in the middle of a game. each(one) is called once for every one
    prepare(n, each = () => {}) { while (spare.length + list.length < min(n, most)) { const one = create(); one.reset(); each(one); list.push(one); this.remove(one); } },
    // sees = (figure) => whether anybody can see it now. The others move every third time only, by all the time since, unless they fall
    update(dt, sees = null) {
      turn++;
      list.forEach((one, i) => {
        const owed = dt + (late.get(one) ?? 0);
        if (sees && !one.down && owed < 0.05 && (turn + i) % 3 && !sees(one)) { late.set(one, owed); return; }
        late.delete(one); one.update(owed);
      });
      sheets.forEach((o, k) => {
        list.forEach((one, i) => { o.setMatrixAt(i, one.targets[k].matrix); o.setColorAt(i, one.color); });
        o.count = list.length;
        o.instanceMatrix.needsUpdate = o.instanceColor.needsUpdate = true;
      });
    }
  };
}

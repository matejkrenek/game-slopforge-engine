// Figures made of stiff parts on joints: they walk, run, strike, give way where they are hit (flinch.js) and fall down limp (ragdoll.js). Any number of them is drawn at once.
//   const puppets = createPuppets(stage.scene, await loadModel(url), { solids: person.walls, onStep, onThud });
//   const one = puppets.add({ x, z, yaw });  one.move(vx, vz, dt) ... one.hit('head', way, power); one.fall({ part, way, power }); puppets.update(dt);
// The model has the nodes of PARTS, nested as they hang: zero of each is the joint, the bone goes down -Y and the front looks to -Z, so the figure stands straight with its arms down.
// one.posture = { ... } makes it stand as somebody else says instead of walking on its own, see `posture` below: a person with a weapon, figure.js
// one.targets = meshes for gun.target(), one for each part, `userData.part` is its name. They are not drawn, but marks on them are
import * as THREE from 'three';
import { spring } from './spring.js';
import { fallAt, fallOf, FALLS } from './falls.js';
import { createBody } from './moves/body.js';
import { createFlinch } from './flinch.js';
import { facing, leg, limit, overTurn } from './joints.js';
import { createRagdoll } from './ragdoll.js';

const { sin, cos, min, max, abs, sqrt, PI, exp, hypot } = Math, soft = k => { k = max(0, min(1, k)); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;
const LIMBS = ['arm', 'fore', 'hand', 'thigh', 'shin', 'foot'], PARENT = { chest: 'pelvis', head: 'chest', arm: 'chest', fore: 'arm', hand: 'fore', thigh: 'pelvis', shin: 'thigh', foot: 'shin' };
export const PARTS = ['pelvis', 'chest', 'head', ...LIMBS.flatMap(n => [n + '_L', n + '_R'])];
const parentOf = name => { const [kind, side] = name.split('_'), p = PARENT[kind]; return p && (LIMBS.includes(p) ? `${p}_${side}` : p); };
const LEGS = ['thigh', 'shin', 'foot'], PUSH = 13, HEAVY = { chest: 2.1, pelvis: 1.8, head: 0.9 };   // m/s a pistol gives to a point of the usual weight, times more where the blow is spread over more of them
const BLOW = 0.72, LANDS = 0.4;   // s: how long a strike takes, when it lands

const ONE = new THREE.Quaternion(), v = new THREE.Vector3(), w = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), q = new THREE.Quaternion(), r = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4(), size = new THREE.Vector3();
// Turn of a part whose bone goes from a to b and whose front looks to `front`
function along(to, a, b, front) {
  Y.subVectors(a, b).normalize();
  Z.copy(front).addScaledVector(Y, -front.dot(Y)).normalize().negate();
  return to.setFromRotationMatrix(m.makeBasis(X.crossVectors(Y, Z), Y, Z));
}
const basis = (to, right, up) => { X.copy(right).normalize(); Y.copy(up).addScaledVector(X, -up.dot(X)).normalize(); return to.setFromRotationMatrix(m.makeBasis(X, Y, Z.crossVectors(X, Y))); };

// most = the largest number of figures, onStep(one, foot, speed), onLand(one) = its strike is where it reaches, onThud(one, part, speed, [x, y, z]) = a part of a falling one hits something
export function createPuppets(scene, model, { most = 24, solids = [], onStep = () => {}, onLand = () => {}, onThud = () => {} } = {}) {
  const at = Object.fromEntries(PARTS.map(n => [n, model.part(n).position.clone()])), meshOf = n => { const o = model.part(n); return o.isMesh ? o : o.children.find(c => c.isMesh && !PARTS.includes(c.name)); };
  const HIP = at.pelvis.y, UPPER = -at.shin_R.y, LOWER = -at.foot_R.y, SOLE = meshOf('foot_R').geometry;
  if (!SOLE.boundingBox) SOLE.computeBoundingBox();
  const ANKLE = -SOLE.boundingBox.min.y;
  const EYES = new THREE.Vector3(0, 0.125, -0.095);   // from the joint of the neck
  const TOE = new THREE.Vector3(0, -ANKLE * 0.55, -0.16), PALM = new THREE.Vector3(0, -0.15, 0), CROWN = new THREE.Vector3(0, 0.2, -0.01), NECK = at.head;
  const sheets = PARTS.map(n => {
    const from = meshOf(n), o = new THREE.InstancedMesh(from.geometry, from.material, most);
    o.name = n; o.count = 0; o.frustumCulled = false; o.castShadow = o.receiveShadow = true; o.raycast = () => {};
    for (let i = 0; i < most; i++) o.setColorAt(i, new THREE.Color(1, 1, 1));
    scene.add(o);
    return o;
  });
  const unseen = new THREE.MeshBasicMaterial({ visible: false }), list = [], spare = [];
  // Rest turns of the two parts that have three points
  const restPelvis = basis(new THREE.Quaternion(), v.subVectors(at.thigh_R, at.thigh_L), w.copy(at.chest).sub(X.addVectors(at.thigh_L, at.thigh_R).multiplyScalar(0.5))).clone().invert();
  const restChest = basis(new THREE.Quaternion(), v.subVectors(at.arm_R, at.arm_L), w.addVectors(at.arm_L, at.arm_R).multiplyScalar(0.5)).clone().invert();

  function create() {
    const P = Object.fromEntries(PARTS.map(n => [n, new THREE.Vector3()])), Q = Object.fromEntries(PARTS.map(n => [n, new THREE.Quaternion()])), was = Object.fromEntries(PARTS.map(n => [n, new THREE.Vector3()]));
    const S = Object.fromEntries(['turn'].map(n => [n, spring(90, 11)])), root = new THREE.Quaternion(), foot = new THREE.Vector3(), knee = new THREE.Vector3(), bend = new THREE.Vector3();
    const lies = {}, old = { p: Object.fromEntries(PARTS.map(n => [n, new THREE.Vector3()])), q: Object.fromEntries(PARTS.map(n => [n, new THREE.Quaternion()])) };   // where the eyes are in a fall, the pose when it began or ended
    let fallen = null, falls = 0, fade = 1, doll = null, phase = 0, step = 0, blow = -1, landed = false, moving = 0, haste = 0, near = 0, last = 1 / 60, habit = {}, steady = false, down = 0, tries = 0;   // s it lies, how many times it was helped down
    const body = createBody({ at, hip: HIP, upper: UPPER, lower: LOWER, ankle: ANKLE, eyes: EYES }), reached = Object.fromEntries(['R', 'L'].map(s => [s, { elbow: new THREE.Vector3(), wrist: new THREE.Vector3(), palm: new THREE.Vector3() }]));
    const flinch = createFlinch(LIVELY), T = JOINTS.map(() => new THREE.Vector3()), N = JOINTS.map(() => new THREE.Vector3());   // where the points are by the animation, and with what blows did
    const one = {
      parts: P, turns: Q, position: new THREE.Vector3(), yaw: 0, scale: 1, color: new THREE.Color(), vx: 0, vz: 0,
      look: 0,          // radians the head is turned up
      reach: 0,         // 0 to 1: arms stretched out in front, for one that is nearly there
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
        fallen = { name, fall: FALLS[name], t: 0, n: ++falls, vary, yaw: one.yaw };
        one.posture = { eyes: new THREE.Vector3(), pitch: 0, gait: { phase: 0, moving: 0, vx: 0, vz: 0 }, tumble: fallen, arms: null };
      },
      get down() { return !!fallen; },
      strike() { if (blow < 0 && !doll && !fallen) { blow = 0; landed = false; habit.hand = -habit.hand; } },
      // How the blows moved what is in both hands: { from, to: middle between the wrists, turn }, null = not at all
      given: null,
      get steady() { return steady; }, set steady(on) { steady = on; },   // true = it never steps aside after a blow
      // A blow into a part: way = unit vector in the world, power about 1 for a pistol, at = Vector3 where in the world, none = the middle of the part
      hit(part, way, power = 1, at = null) {
        if (doll) { knock(part, way, power * 1.6, at); return; }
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
      // Lets go of everything. off = the head comes off
      fall({ part = 'chest', way = null, power = 1, at = null, off = false } = {}) {
        if (doll) return;
        for (const side of ['R', 'L']) { const n = 'arm_' + side; P[n].sub(shoulderOf(side)); was[n].sub(v); one.raised[side].set(0, 0, 0); }   // a limp body has its shoulders where the doll has them
        const k = one.scale, speed = n => [(P[n].x - was[n].x) / last, (P[n].y - was[n].y) / last, (P[n].z - was[n].z) / last].map(x => max(-7, min(7, x)));
        const points = JOINTS.map(([n, end, r], i) => { const p = end ? w.copy(end).multiplyScalar(k).applyQuaternion(Q[n]).add(P[n]) : P[n]; return { at: p.toArray(), r: r * k, w: 1 / DEAD[i], v: speed(n) }; });
        doll = createRagdoll({ points, sticks: STICKS, limits: LIMITS.map(([a, b, lo, hi]) => [a, b, lo * k, hi && hi * k]), stiff: tensionOf(part, off) }, { solids, bend: bends, onHit: (i, speed, p) => onThud(one, JOINTS[i][0], speed, p) });
        if (off) for (const s of doll.sticks) if (s.a === I.neck && s.b === I.base) s.on = false;
        doll.free = off; down = tries = strained.length = 0;
        if (way) knock(part, way, power * 1.6, at);
        if (part === 'head') { const s = sin(one.yaw), c = cos(one.yaw); for (const i of [I.kneeL, I.kneeR]) doll.push(i, [-s * 1.7, 0, -c * 1.7]); for (const i of [I.hipL, I.hipR]) doll.push(i, [0, -1.3, 0]); }   // nothing holds the knees any more
        flinch.clear(); one.given = null;
      },
      update(dt) {
        if (dt <= 0) return;
        for (const n of PARTS) was[n].copy(P[n]);
        last = dt;
        if (doll) { if (!doll.asleep) { doll.update(dt); topple(dt); lie(); } } else { walk(dt); giveWay(dt); human(); }
        place();
      }
    };
    // Meshes that bullets hit
    one.targets = PARTS.map(n => {
      const o = new THREE.Mesh(sheets[PARTS.indexOf(n)].geometry, unseen);
      o.matrixAutoUpdate = false; o.userData = { part: n, puppet: one };
      scene.add(o);
      return o;
    });
    one.reset = ({ x = 0, z = 0, yaw = 0, scale = 1, color = '#fff' } = {}) => {
      doll = fallen = null; fade = 1; blow = -1; near = moving = haste = 0; phase = Math.random() * 6; step = Math.floor(phase / PI);
      one.position.set(x, 0, z); one.yaw = yaw; one.scale = scale; one.color.set(color); one.vx = one.vz = one.look = one.reach = one.sunk = 0; one.data = {}; one.posture = one.brushed = null; one.raised.R.set(0, 0, 0); one.raised.L.set(0, 0, 0); body.clear();
      for (const s of Object.values(S)) s.x = s.v = 0;
      flinch.clear(); one.given = null;
      const rnd = k => (Math.random() * 2 - 1) * k;
      habit = { hand: Math.random() < 0.5 ? 1 : -1, tilt: rnd(0.2), lean: rnd(0.07), wide: 0.1 + Math.random() * 0.14, bent: rnd(0.35), lag: rnd(0.4), beat: 0.9 + Math.random() * 0.2 };
      walk(1e-3); place();
      for (const n of PARTS) was[n].copy(P[n]);
      return one;
    };
    // --- On its feet. Everything here is seen from the figure, then turned to the world
    function walk(dt) {
      const speed = one.speed / one.scale, s = sin(one.yaw), c = cos(one.yaw), gx = speed > 0.05 ? (one.vx * c - one.vz * s) / one.speed : 0, gz = speed > 0.05 ? (one.vx * s + one.vz * c) / one.speed : -1;
      for (const x of Object.values(S)) x.step(dt);
      if (fallen) tumble(dt);
      if (one.posture) { stand(dt); settle(dt); return; }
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
    function keep() { for (const n of PARTS) { old.p[n].copy(P[n]).sub(one.position); old.q[n].copy(Q[n]); } fade = 0; }
    function settle(dt) {
      if (fade >= 1) return;
      fade = min(1, fade + dt / 0.16);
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
      for (const [name, a, b, , c] of BONES) {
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
      const k = one.scale, floor = one.position.y - (one.posture?.above ?? 0) * +!!one.posture?.air;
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
      const p = doll.points, feet = max(p[I.heelL].y, p[I.heelR].y), hips = min(p[I.hipL].y, p[I.hipR].y);
      if (min(hips, p[I.neck].y) - feet < 0.2 * one.scale && p[I.neck].y - one.position.y < 0.34 * one.scale) return;
      tries++; down = 0.4;
      v.set(p[I.neck].x - p[I.hipL].x / 2 - p[I.hipR].x / 2, 0, p[I.neck].z - p[I.hipL].z / 2 - p[I.hipR].z / 2);
      w.set(p[I.hipR].x - p[I.hipL].x, 0, p[I.hipR].z - p[I.hipL].z).normalize().multiplyScalar(v.dot(w) < 0 ? -1 : 1).addScaledVector(v.normalize(), 0.5);
      for (const i of [I.neck, I.armL, I.armR, I.waist, I.hipL, I.hipR]) doll.push(i, [w.x * 1.3, 0, w.z * 1.3]);
    }
    function knock(part, way, power, at) {
      const place = i => { const { x, y, z } = doll.points[i]; return v.set(x, y, z); }, few = AROUND[part] && at ? 1.6 : 1;
      for (const [i, share] of spread(part, at, place)) { const h = 3.2 * (part === 'head' ? 0.7 : 1) * power * share * few * min(1.6, 1.8 / JOINTS[i][3]); doll.push(i, [way.x * h, way.y * h + 0.2 * h, way.z * h]); }
    }
    // How far joints go, as in a human: every bone stays in a cone, the shoulders turn only a little against the hips, knees bend only forward and elbows only back
    // One that fell with a joint further than that is not pushed back, that would lift the body: the joint only never goes there again
    const strained = [];
    const beyond = (n, angle, most) => { const now = strained[n] = max(most, min(strained[n] ?? Infinity, angle)); return angle - now; };
    function bends(p) {
      let n = 0;
      const hips = frame(p, HIPS, I.hipL, I.hipR, I.hipL, I.hipR, I.waist), ribs = frame(p, RIBS, I.armL, I.armR, I.waist, I.waist, I.neck);
      for (const [a, b, of, center, half, after, before] of CONES) {
        if (b === I.crown && doll.free) { n++; continue; }
        const F = of === 'chest' ? ribs : hips;
        v.set(p[b].x - p[a].x, p[b].y - p[a].y, p[b].z - p[a].z).normalize();
        w.set(F[0] * center.x + F[3] * center.y + F[6] * center.z, F[1] * center.x + F[4] * center.y + F[7] * center.z, F[2] * center.x + F[5] * center.y + F[8] * center.z);
        const over = beyond(n++, v.angleTo(w), half);
        if (over > 0) turnApart(p, after, before, p[a], v.cross(w).normalize(), over * 0.4);
      }
      // The waist turns about the line of the back
      const L = p[I.armL], R = p[I.armR], sx = R.x - L.x, sy = R.y - L.y, sz = R.z - L.z, turned = -Math.atan2(sx * hips[6] + sy * hips[7] + sz * hips[8], sx * hips[0] + sy * hips[1] + sz * hips[2]), over = beyond(n++, abs(turned), TWIST);
      if (over > 0) turnApart(p, UPSIDE, DOWNSIDE, p[I.waist], v.set(hips[3], hips[4], hips[5]), over * (turned > 0 ? -0.4 : 0.4));
      for (const [a, b, c, name, sign, after, before] of HINGES) {
        const A = p[a], B = p[b], C = p[c];
        v.set(B.x - A.x, B.y - A.y, B.z - A.z).normalize(); w.set(C.x - B.x, C.y - B.y, C.z - B.z).normalize();   // the upper and the lower bone
        X.set(1, 0, 0).applyQuaternion(Q[name]); X.addScaledVector(v, -X.dot(v)).normalize();
        const bent = Math.atan2(sign * w.dot(Z.crossVectors(v, X)), w.dot(v)), aside = sign > 0 ? Math.asin(max(-1, min(1, w.dot(X)))) : 0;
        const back = beyond(n++, bent < -2.4 ? 0 : -bent, 0), side = beyond(n++, abs(aside), ASIDE);
        if (back > 0) turnApart(p, after, before, B, Y.copy(X).multiplyScalar(sign), -back * 0.4);
        if (side > 0) turnApart(p, after, before, B, Y.crossVectors(X, w).normalize(), side * (aside > 0 ? 0.4 : -0.4));
        // The way the limb closes is the front of its upper bone. When the hip or the shoulder cannot turn that far, the lower bone goes around the upper one, and one that broke through to the other side goes straight again
        const angle = v.angleTo(w), much = soft((angle - 0.15) / 0.3);
        if (much > 0) {
          facing(root, v, Y.copy(w).multiplyScalar(-sign));
          const arm = sign < 0, wrung = overTurn(arm ? 'shoulder' : 'hip', name.endsWith('R') ? 1 : -1, trunkOf(arm ? RIBS : HIPS, arm ? restRibs : restPelvis, r), root), far = abs(wrung), broken = angle < 1.2 ? soft((far - 1) / 0.5) : 0;
          if (far > 0 && broken < 1) turnApart(p, after, TRUNK, B, v, (wrung > 0 ? -1 : 1) * min(0.12, far * 0.3) * much * (1 - broken));
          if (broken > 0) turnApart(p, after, before, B, Y.crossVectors(w, v).normalize(), min(0.12, angle * 0.3) * much * broken);
        }
      }
      // Feet: the toes stay in front of the shin
      for (const [heel, toe, name, up] of SOLES) {
        v.set(p[toe].x - p[heel].x, p[toe].y - p[heel].y, p[toe].z - p[heel].z).normalize(); w.copy(FORE).applyQuaternion(Q[name]);
        const over = beyond(n++, v.angleTo(w), FLEX);
        if (over > 0) turnApart(p, [toe], up, p[heel], v.cross(w).normalize(), over * 0.4);
      }
    }
    const trunkOf = (F, rest, to) => to.setFromRotationMatrix(m.set(F[0], F[3], F[6], 0, F[1], F[4], F[7], 0, F[2], F[5], F[8], 0, 0, 0, 0, 1)).multiply(rest);
    // Turns two groups of points against each other about their joint. The figure as a whole neither moves nor turns by it
    function turnApart(p, after, before, joint, axis, angle) {
      const jx = joint.x, jy = joint.y, jz = joint.z, { x: ax, y: ay, z: az } = axis;
      let all = 0, x = 0, y = 0, z = 0;
      for (const list of [after, before]) for (const i of list) { const o = p[i], k = 1 / o.w; all += k; x += o.x * k; y += o.y * k; z += o.z * k; }
      x /= all; y /= all; z /= all;
      const heavy = list => {
        let sum = 0;
        for (const i of list) { const o = p[i], a = o.x - jx, b = o.y - jy, c = o.z - jz, dx = ay * c - az * b, dy = az * a - ax * c, dz = ax * b - ay * a, u = o.x - x, v = o.y - y, w = o.z - z; sum += (ax * (v * dz - w * dy) + ay * (w * dx - u * dz) + az * (u * dy - v * dx)) / o.w; }
        return max(1e-3, sum);
      };
      const one = heavy(after), two = heavy(before);
      let mx = 0, my = 0, mz = 0;
      const turn = (list, k) => { for (const i of list) { const o = p[i], a = o.x - jx, b = o.y - jy, c = o.z - jz, dx = (ay * c - az * b) * k, dy = (az * a - ax * c) * k, dz = (ax * b - ay * a) * k; o.x += dx; o.y += dy; o.z += dz; mx += dx / o.w; my += dy / o.w; mz += dz / o.w; } };
      turn(after, angle * two / (one + two)); turn(before, -angle * one / (one + two));
      for (const list of [after, before]) for (const i of list) { const o = p[i]; o.x -= mx / all; o.y -= my / all; o.z -= mz / all; }
    }
    // Parts go where the points are
    function lie() {
      const p = doll.points, get = (to, i) => to.set(p[i].x, p[i].y, p[i].z);
      get(P.pelvis, I.hipL).add(get(v, I.hipR)).multiplyScalar(0.5);
      basis(Q.pelvis, get(v, I.hipR).sub(get(w, I.hipL)).clone(), get(w, I.waist).sub(P.pelvis)).multiply(restPelvis);
      P.pelvis.sub(v.addVectors(at.thigh_L, at.thigh_R).multiplyScalar(one.scale / 2).applyQuaternion(Q.pelvis));
      const right = get(v, I.armR).sub(get(w, I.armL)).clone(), up = get(v, I.armL).add(get(w, I.armR)).multiplyScalar(0.5).sub(get(w, I.waist)).clone();
      basis(Q.chest, right, up).multiply(restChest);
      hang();
      if (doll.free) get(P.head, I.base);
      for (const [name, a, b, rest, c, most] of BONES) {
        get(bend, b).sub(get(w, a)).normalize();   // where the bone goes
        // From the part it hangs on only swung there, then turned about itself as much as the joint lets it
        const base = root.copy(Q[parentOf(name)]);
        const ahead = AHEAD[name.slice(0, -2)];
        if (ahead) base.multiply(ahead);   // from the middle of its cone, the opposite way has no turn of its own
        q.setFromUnitVectors(v.copy(rest).applyQuaternion(base).normalize(), bend).multiply(base);
        r.copy(q).invert().multiply(Q[name]);
        let turn = 2 * Math.atan2(r.x * rest.x + r.y * rest.y + r.z * rest.z, r.w * rest.length());
        turn -= Math.round(turn / (2 * PI)) * 2 * PI;
        let free = most;
        if (c !== undefined) {   // the front of a thigh and of an upper arm is where the knee and the elbow point
          const sign = name.startsWith('arm') ? 1 : -1;
          v.set(p[b].x - (p[a].x + p[c].x) / 2, p[b].y - (p[a].y + p[c].y) / 2, p[b].z - (p[a].z + p[c].z) / 2).applyQuaternion(r.copy(q).invert());
          const much = soft(hypot(v.x, v.z) / one.scale / 0.06 - 0.3), want = Math.atan2(sign * v.x, sign * v.z) * -1;
          let off = want - turn; off -= Math.round(off / (2 * PI)) * 2 * PI;
          // An elbow or a knee that looks broken is worse than a shoulder that is turned too far until bends() has it back
          turn += max(-40 * last, min(40 * last, off * much)); free += 2 * much;
        }
        turn = max(-free, min(free, turn));
        Q[name].copy(q).multiply(r.setFromAxisAngle(w.copy(rest).normalize(), turn)).normalize();
        if (name.startsWith('foot')) limit('ankle', name.endsWith('R') ? 1 : -1, Q[parentOf(name)], Q[name], false);
        const next = NEXT[name];
        if (next) P[next].copy(at[next]).multiplyScalar(one.scale).applyQuaternion(Q[name]).add(P[name]);
      }
    }
    function place() {
      size.setScalar(one.scale);
      one.targets.forEach(o => {
        const n = o.userData.part;
        o.matrix.compose(v.copy(P[n]).setY(P[n].y - one.sunk), Q[n], size);
        o.updateMatrixWorld(true);
      });
    }
    return one;
  }

  // Points of a limp figure: [part, its end or null for its joint, radius, weight]
  const J = {
    hipL: ['thigh_L', null, 0.1, 3], hipR: ['thigh_R', null, 0.1, 3], waist: ['chest', null, 0.1, 3], armL: ['arm_L', null, 0.075, 2.2], armR: ['arm_R', null, 0.075, 2.2], neck: ['chest', NECK, 0.06, 2],
    base: ['head', null, 0.07, 1.4], crown: ['head', CROWN, 0.095, 1.4],
    elbowL: ['fore_L', null, 0.045, 0.8], elbowR: ['fore_R', null, 0.045, 0.8], wristL: ['hand_L', null, 0.035, 0.6], wristR: ['hand_R', null, 0.035, 0.6], palmL: ['hand_L', PALM, 0.03, 0.4], palmR: ['hand_R', PALM, 0.03, 0.4],
    kneeL: ['shin_L', null, 0.062, 1.6], kneeR: ['shin_R', null, 0.062, 1.6], heelL: ['foot_L', null, 0.055, 1], heelR: ['foot_R', null, 0.055, 1], toeL: ['foot_L', TOE, 0.03, 0.6], toeR: ['foot_R', TOE, 0.03, 0.6]
  };
  const JOINTS = Object.values(J), I = Object.fromEntries(Object.keys(J).map((k, i) => [k, i])), sides = f => ['L', 'R'].flatMap(s => f(s).map(([a, b, ...more]) => [I[a] ?? I[a + s], I[b] ?? I[b + s], ...more]));
  const STICKS = [['hipL', 'hipR'], ['hipL', 'waist'], ['hipR', 'waist'], ['waist', 'armL'], ['waist', 'armR'], ['armL', 'armR'], ['armL', 'neck'], ['armR', 'neck'], ['waist', 'neck'], ['neck', 'base'], ['base', 'crown']].map(([a, b]) => [I[a], I[b]])
    .concat(sides(() => [['arm', 'elbow', , 0.045], ['elbow', 'wrist', , 0.038], ['wrist', 'palm'], ['hip', 'knee', , 0.07], ['knee', 'heel', , 0.05], ['heel', 'toe']]));
  // Shortest and longest distances, metres of a figure of the size 1: how far joints bend and what does not go through what
  const trunk = at.arm_R.y + at.chest.y - at.thigh_R.y, arm = -at.fore_R.y - at.hand_R.y;
  const LIMITS = sides(() => [['hip', 'arm', trunk * 0.78, trunk * 1.12], ['arm', 'wrist', arm * 0.4], ['hip', 'heel', (UPPER + LOWER) * 0.42], ['knee', 'toe', LOWER * 0.86, LOWER * 1.34], ['elbow', 'palm', -at.hand_R.y + 0.09], ['elbow', 'waist', 0.2], ['wrist', 'waist', 0.17], ['knee', 'waist', 0.3], ['knee', 'arm', trunk * 0.72]])
    .concat([['kneeL', 'kneeR', 0.13, 0.6], ['heelL', 'heelR', 0.11], ['crown', 'waist', NECK.y * 0.95], ['crown', 'armL', 0.2], ['crown', 'armR', 0.2], ['hipL', 'armR', trunk * 0.84, trunk * 1.3], ['hipR', 'armL', trunk * 0.84, trunk * 1.3]].map(([a, b, ...x]) => [I[a], I[b], ...x]));
  // On its feet: how strongly muscles keep each point in its place, the weapon keeps both hands together
  const HOLD = { hip: 170, waist: 180, arm: 170, neck: 170, base: 190, crown: 190, elbow: 150, wrist: 150, palm: 150, knee: 120, heel: 0, toe: 0 };
  const LIVELY = { points: Object.entries(J).map(([k, [, , , weight]]) => { const hold = HOLD[k.replace(/[LR]$/, '')]; return { w: hold ? 1 / weight : 0, hold }; }), sticks: [...STICKS, [I.wristL, I.wristR], [I.hipL, I.neck], [I.hipR, I.neck]], feet: [[I.heelL, I.toeL], [I.heelR, I.toeR]], hips: [I.hipL, I.hipR] };
  // part, from, to, its rest direction, the end of the next bone for the upper one of a limb, radians it turns about itself. Upper ones come first
  const DOWN = new THREE.Vector3(0, -1, 0), BONES = [['head', I.base, I.crown, CROWN, undefined, 0.9], ...['L', 'R'].flatMap(s => [['arm', 'elbow', 'arm_', DOWN, 'wrist', 1.66], ['elbow', 'wrist', 'fore_', DOWN, , 0.1], ['wrist', 'palm', 'hand_', PALM, , 1], ['hip', 'knee', 'thigh_', DOWN, 'heel', 1.1], ['knee', 'heel', 'shin_', DOWN, , 0.1], ['heel', 'toe', 'foot_', TOE, , 0.25]].map(([a, b, n, rest, c, most]) => [n + s, I[a + s], I[b + s], rest, I[c + s], most]))];
  const AHEAD = Object.fromEntries(Object.entries({ arm: 1, thigh: 0.84, fore: 1.2, shin: -1.2 }).map(([n, k]) => [n, new THREE.Quaternion().setFromAxisAngle(v.set(1, 0, 0), k)]));
  const NEXT = Object.fromEntries(['L', 'R'].flatMap(s => [['arm', 'fore'], ['fore', 'hand'], ['thigh', 'shin'], ['shin', 'foot']].map(([a, b]) => [`${a}_${s}`, `${b}_${s}`])));
  // Joints of a limp one: [the joint, point after it, on which part, middle of the cone in that part, its half in radians, points that move with it, those on the other side]
  const HIPS = new Array(9), RIBS = new Array(9), TWIST = 0.6, ASIDE = 0.25, restRibs = basis(new THREE.Quaternion(), v.subVectors(at.arm_R, at.arm_L), w.copy(NECK)).clone().invert();
  const way = (forward, out = 0, up = -1) => new THREE.Vector3(0, up, 0).applyAxisAngle(X.set(1, 0, 0), forward * PI / 180 * -up).applyAxisAngle(Z.set(0, 0, 1), out * PI / 180);
  const UPSIDE = [I.armL, I.armR, I.neck, I.base, I.crown], DOWNSIDE = [I.hipL, I.hipR, I.waist], TRUNK = [...DOWNSIDE, I.armL, I.armR, I.neck];
  const CONES = [['waist', 'neck', 'pelvis', way(16, 0, 1), 36, UPSIDE, DOWNSIDE], ['neck', 'crown', 'chest', way(8, 0, 1), 34, [I.base, I.crown], [I.armL, I.armR, I.neck, I.waist]],
    ...['L', 'R'].flatMap((s, i) => [['hip' + s, 'knee' + s, 'pelvis', way(48, i ? 12 : -12), 66, [I['knee' + s], I['heel' + s]], TRUNK], ['arm' + s, 'elbow' + s, 'chest', way(60, i ? 35 : -35), 100, [I['elbow' + s], I['wrist' + s]], TRUNK]])]
    .map(([a, b, of, center, half, ...groups]) => [I[a], I[b], of, center.applyQuaternion(of === 'chest' ? restRibs : restPelvis), half * PI / 180, ...groups]);
  // Axes of a part from its points: to the right, up and back
  function frame(p, to, l, r, a, b, c) {
    let x = p[r].x - p[l].x, y = p[r].y - p[l].y, z = p[r].z - p[l].z, k = 1 / (hypot(x, y, z) || 1);
    to[0] = x *= k; to[1] = y *= k; to[2] = z *= k;
    let u = p[c].x - (p[a].x + p[b].x) / 2, v = p[c].y - (p[a].y + p[b].y) / 2, w = p[c].z - (p[a].z + p[b].z) / 2;
    k = u * x + v * y + w * z; u -= x * k; v -= y * k; w -= z * k; k = 1 / (hypot(u, v, w) || 1);
    to[3] = u *= k; to[4] = v *= k; to[5] = w *= k;
    to[6] = y * w - z * v; to[7] = z * u - x * w; to[8] = x * v - y * u;
    return to;
  }
  // What the points weigh when nobody carries them any more, kg: the trunk is heavy, hands and feet only follow it
  const DEAD = Object.keys(J).map(k => ({ hip: 9.5, waist: 13, arm: 7, neck: 4, base: 2, crown: 3.6, elbow: 2.2, wrist: 1.2, palm: 0.5, knee: 5.5, heel: 2.8, toe: 0.6 })[k.replace(/[LR]$/, '')]);
  // Every joint has a tension of its own, see `stiff` in ragdoll.js: [points around it, rate, rate while muscles still hold, seconds until they let go, hold]
  const back = [I.hipL, I.hipR, I.waist, I.armL, I.armR, I.neck], TENSION = [
    ['neck', '', [I.armL, I.armR, I.neck, I.base, I.crown], 7, 18, 0.35, 3], ['back', '', back, 9, 22, 0.5, 5],
    ...['L', 'R'].flatMap(s => { const i = k => I[k + s]; return [
      ['arm', s, [I.armL, I.armR, I.waist, I.neck, i('elbow')], 2.5, 9, 0.3, 0.8], ['fore', s, [i('arm'), i('elbow'), i('wrist')], 3.5, 10, 0.3, 1], ['hand', s, [i('elbow'), i('wrist'), i('palm')], 9, 9, 1, 1.5],
      ['thigh', s, [I.hipL, I.hipR, I.waist, i('knee')], 4, 14, 0.55, 1.2], ['shin', s, [i('hip'), i('knee'), i('heel')], 3, 16, 0.45, 0.8], ['foot', s, [i('knee'), i('heel'), i('toe')], 14, 14, 1, 3]
    ]; })];
  // A shot into the head turns all muscles off at once, one into a limb those of that limb
  function tensionOf(part, off) {
    const [kind, side = ''] = part.split('_'), legs = LEGS.includes(kind);
    return TENSION.filter(([n]) => !off || n !== 'neck').map(([n, s, of, rate, first, fade, hold]) => [of, rate, kind === 'head' || side && s === side && LEGS.includes(n) === legs ? rate : first, fade * (0.8 + Math.random() * 0.4), hold]);
  }
  const HINGES = sides(s => [['arm', 'elbow', 'arm_' + s, -1], ['hip', 'knee', 'thigh_' + s, 1]]).map(([a, b, n, sign]) => [a, b, I[(sign > 0 ? 'heel' : 'wrist') + n.at(-1)], n, sign, sign > 0 ? [I['heel' + n.at(-1)], I['toe' + n.at(-1)]] : [I['wrist' + n.at(-1)], I['palm' + n.at(-1)]], [a, b]]);
  // Toes of a limp foot, from the heel, seen from the shin: hanging a little, and how far they go from there
  const SOLES = sides(s => [['heel', 'toe', 'shin_' + s]]).map(([a, b, n]) => [a, b, n, [a, I['knee' + n.at(-1)]]]), FORE = TOE.clone().normalize().applyAxisAngle(X.set(1, 0, 0), -14 * PI / 180), FLEX = 40 * PI / 180;
  const ENDS = { pelvis: [I.hipL, I.waist], chest: [I.waist, I.neck], head: [I.base, I.crown], ...Object.fromEntries(BONES.slice(1).map(([n, a, b]) => [n, [a, b]])) };

  const AROUND = { pelvis: [I.hipL, I.hipR, I.waist], chest: [I.waist, I.armL, I.armR, I.neck, I.hipL, I.hipR], head: [I.base, I.crown, I.neck] };

  return {
    list, sheets,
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
    update(dt) {
      for (const one of list) one.update(dt);
      PARTS.forEach((n, k) => {
        const o = sheets[k];
        list.forEach((one, i) => { o.setMatrixAt(i, one.targets[k].matrix); o.setColorAt(i, one.color); });
        o.count = list.length;
        o.instanceMatrix.needsUpdate = o.instanceColor.needsUpdate = true;
      });
    }
  };
}

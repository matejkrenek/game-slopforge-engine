// Figures made of stiff parts on joints: they walk, run, strike, give way where they are hit (flinch.js) and fall down limp (ragdoll.js). Any number of them is drawn at once.
//   const puppets = createPuppets(stage.scene, await loadModel(url), { solids: person.walls, onStep, onThud });
//   const one = puppets.add({ x, z, yaw });  one.move(vx, vz, dt) ... one.hit('head', way, power); one.fall({ part, way, power }); puppets.update(dt);
// The model has the nodes of PARTS, nested as they hang: zero of each is the joint, the bone goes down -Y and the front looks to -Z, so the figure stands straight with its arms down.
// one.posture = { ... } makes it stand as somebody else says instead of walking on its own, see `posture` below: a person with a weapon, figure.js
// one.targets = meshes for gun.target(), one for each part, `userData.part` is its name. They are not drawn, but marks on them are
import * as THREE from 'three';
import { spring } from './spring.js';
import { createFlinch } from './flinch.js';
import { createRagdoll } from './ragdoll.js';

const { sin, cos, min, max, abs, sqrt, PI, exp, hypot } = Math, soft = k => { k = max(0, min(1, k)); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;
const LIMBS = ['arm', 'fore', 'hand', 'thigh', 'shin', 'foot'], PARENT = { chest: 'pelvis', head: 'chest', arm: 'chest', fore: 'arm', hand: 'fore', thigh: 'pelvis', shin: 'thigh', foot: 'shin' };
export const PARTS = ['pelvis', 'chest', 'head', ...LIMBS.flatMap(n => [n + '_L', n + '_R'])];
const parentOf = name => { const [kind, side] = name.split('_'), p = PARENT[kind]; return p && (LIMBS.includes(p) ? `${p}_${side}` : p); };
const LEGS = ['thigh', 'shin', 'foot'], PUSH = 7, HEAVY = { chest: 2.1, pelvis: 1.8, head: 0.9 };   // m/s a pistol gives to a point of the usual weight, times more where the blow is spread over more of them
const BLOW = 0.72, LANDS = 0.4;   // s: how long a strike takes, when it lands

const v = new THREE.Vector3(), w = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), q = new THREE.Quaternion(), r = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4(), size = new THREE.Vector3();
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
    let doll = null, planted = 0, turning = 0, air = 0, long = 0.74, phase = 0, step = 0, blow = -1, landed = false, moving = 0, haste = 0, near = 0, last = 1 / 60, habit = {}, steady = false, down = 0, tries = 0;   // s it lies, how many times it was helped down
    const flinch = createFlinch(LIVELY), T = JOINTS.map(() => new THREE.Vector3()), N = JOINTS.map(() => new THREE.Vector3());   // where the points are by the animation, and with what blows did
    const one = {
      parts: P, turns: Q, position: new THREE.Vector3(), yaw: 0, scale: 1, color: new THREE.Color(), vx: 0, vz: 0,
      look: 0,          // radians the head is turned up
      reach: 0,         // 0 to 1: arms stretched out in front, for one that is nearly there
      sunk: 0,          // metres under the floor, to hide one that lies there
      // How a person stands: { eyes: Vector3 where the eyes are in the world, pitch: how far up they look, lean: -1 left to 1 right, crouch, slide: 0 to 1, air: true off the ground,
      // gait: from person.js, arms: null or { R: { shoulder, elbow, wrist, palm }, L } in the world }. The body hangs under the eyes, the legs reach the ground from there
      posture: null,
      data: {},         // of the game
      get limp() { return !!doll; }, get asleep() { return !!doll?.asleep; }, get striking() { return blow >= 0; },
      get speed() { return hypot(one.vx, one.vz); },
      get middle() { return P.chest; },
      // Speed over the ground, the legs follow it. Where it goes and what is in its way is up to the game
      move(vx, vz, dt) { one.vx = vx; one.vz = vz; one.position.x += vx * dt; one.position.z += vz * dt; },
      strike() { if (blow < 0 && !doll) { blow = 0; landed = false; habit.hand = -habit.hand; } },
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
        const k = one.scale, speed = n => [(P[n].x - was[n].x) / last, (P[n].y - was[n].y) / last, (P[n].z - was[n].z) / last].map(x => max(-7, min(7, x)));
        const points = JOINTS.map(([n, end, r, weight]) => { const p = end ? w.copy(end).multiplyScalar(k).applyQuaternion(Q[n]).add(P[n]) : P[n]; return { at: p.toArray(), r: r * k, w: 1 / weight, v: speed(n) }; });
        doll = createRagdoll({ points, sticks: STICKS, limits: LIMITS.map(([a, b, lo, hi]) => [a, b, lo * k, hi && hi * k]), tone: toneOf(part) }, { solids, bend: bends, onHit: (i, speed, p) => onThud(one, JOINTS[i][0], speed, p) });
        if (off) for (const s of doll.sticks) if (s.a === I.neck && s.b === I.base) s.on = false;
        doll.free = off; down = tries = 0;
        if (way) knock(part, way, power * 1.6, at);
        if (part === 'head') { const s = sin(one.yaw), c = cos(one.yaw); for (const i of [I.kneeL, I.kneeR]) doll.push(i, [-s * 1.7, 0, -c * 1.7]); for (const i of [I.hipL, I.hipR]) doll.push(i, [0, -1.3, 0]); }   // nothing holds the knees any more
        flinch.clear(); one.given = null;
      },
      update(dt) {
        if (dt <= 0) return;
        for (const n of PARTS) was[n].copy(P[n]);
        last = dt;
        if (doll) { if (!doll.asleep) { doll.update(dt); topple(dt); lie(); } } else { walk(dt); giveWay(dt); }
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
      doll = null; blow = -1; near = moving = haste = 0; phase = Math.random() * 6; step = Math.floor(phase / PI);
      one.position.set(x, 0, z); one.yaw = yaw; one.scale = scale; one.color.set(color); one.vx = one.vz = one.look = one.reach = one.sunk = 0; one.data = {}; one.posture = null; planted = yaw; turning = air = 0;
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
      if (one.posture) { stand(dt, speed, gx, gz); return; }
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
      toWorld();
    }
    function toWorld() {
      root.setFromAxisAngle(v.set(0, 1, 0), one.yaw);
      for (const n of PARTS) { P[n].multiplyScalar(one.scale).applyQuaternion(root).add(one.position); Q[n].premultiply(root); }
    }
    // --- As a person stands
    function stand(dt, speed, gx, gz) {
      const { eyes, pitch = 0, lean = 0, crouch = 0, slide = 0, gait, arms } = one.posture, ease = k => 1 - exp(-dt * k);
      const gone = gait.phase - phase;
      if (gone > 1e-4 && gone < 1) long += (min(1.6, speed * dt * PI / gone) - long) * ease(10);   // how far a step takes it, so that feet do not slide
      phase = gait.phase; moving = gait.moving;
      haste += (max(0, min(1, (speed - 2.2) / 2.4)) - haste) * ease(6);
      air += ((one.posture.air ? 1 : 0) - air) * ease(14);
      // Feet stay where they are while the body turns a little, then they step after it
      let off = planted - one.yaw; off -= Math.round(off / (2 * PI)) * 2 * PI;
      if (abs(off) > 0.6) turning = 1;
      if (turning || moving > 0.05) off *= exp(-dt * (moving > 0.05 ? 14 : 7));
      if (abs(off) < 0.04) turning = 0;
      planted = one.yaw + off;
      const lift = turning ? min(1, abs(off) * 2.4) * 0.07 : 0, swing = cos(phase) * moving, up = 1 - slide;
      // The trunk, first to know where the body hangs, then in its place
      const chain = turned => {
        const low = mix(-0.04 - 0.12 * crouch - 0.08 * haste, 0.5, slide), high = mix(-0.1 - 0.34 * crouch - 0.16 * haste + pitch * 0.3, 0.16, slide);
        Q.pelvis.setFromEuler(e.set(low, off * 0.5 - swing * 0.1, cos(phase) * 0.03 * moving - lean * 0.1, 'YXZ'));
        const turn = (name, x, y, z) => { const p = parentOf(name); P[name].copy(at[name]).applyQuaternion(Q[p]).add(P[p]); Q[name].copy(Q[p]).multiply(q.setFromEuler(e.set(x, y, z, 'YXZ'))); };
        turn('chest', high, -off * 0.5 + swing * 0.12, -lean * 0.3);
        turn('head', max(-0.9, min(0.95, pitch - low - high)), -swing * 0.02 + turned, lean * 0.18);
        return turn;
      };
      P.pelvis.set(0, HIP, 0);
      chain(0);
      root.setFromAxisAngle(v.set(0, 1, 0), one.yaw).invert();
      v.copy(eyes).sub(one.position).applyQuaternion(root).divideScalar(one.scale).sub(w.copy(EYES).applyQuaternion(Q.head).add(P.head));
      P.pelvis.add(v);
      const turn = chain(S.turn.x), back = 0.1 + 0.1 * crouch, stance = 0.6 - 0.2 * haste;
      for (const [side, o] of [['R', 1], ['L', -1]]) {
        turn('arm_' + side, 0.5, 0, 0.15 * o); turn('fore_' + side, 1.2, 0, 0); turn('hand_' + side, 0, 0, 0);   // until the real ones are known
        const thigh = 'thigh_' + side, shin = 'shin_' + side, sole = 'foot_' + side, u = (((phase / (2 * PI) - (o > 0 ? 0 : 0.5)) % 1) + 1) % 1, on = u < stance, k = on ? u / stance : (u - stance) / (1 - stance), f = k * k * (3 - 2 * k);
        const far = long * moving * stance * 2 * (on ? 0.5 - k : f - 0.5), high = on ? 0 : sin(PI * k) * (0.08 + 0.24 * haste) * moving, rear = o > 0 ? 1 : 0, still = 1 - moving, kneel = crouch * rear * still;
        P[thigh].copy(at[thigh]).applyQuaternion(Q.pelvis).add(P.pelvis);
        // Standing: the right foot a little behind and turned out, wider and further apart in a crouch
        const x = o * (0.13 + 0.05 * crouch - 0.05 * haste * moving), z = (rear ? 0.13 : -0.12) * (1 + 0.9 * crouch) * still, s = sin(off), c = cos(off);
        foot.set(x * c + z * s + gx * far, ANKLE + high + lift * (rear ? max(0, sin(off * 9)) : max(0, -sin(off * 9))) + 0.075 * kneel + air * (rear ? 0.2 : 0.1) + (on && k > 0.7 ? (k - 0.7) * 0.2 * moving : 0), z * c - x * s + gz * far + back);
        if (slide) foot.lerp(v.set(o * 0.13, ANKLE + 0.02, P.pelvis.z + (rear ? 0.09 : 0.05)), slide);   // on the knees, the feet behind
        v.subVectors(foot, P[thigh]);
        let d = v.length();
        const full = (UPPER + LOWER) * 0.998;
        if (d > full) { foot.copy(P[thigh]).addScaledVector(v, full / d); d = full; }
        v.normalize();
        const a = (UPPER * UPPER - LOWER * LOWER + d * d) / (2 * d), out = o * (0.16 + 0.16 * crouch) + sin(-off) * 0.7;
        bend.set(out, 0, -1); bend.addScaledVector(v, -bend.dot(v)).normalize();
        knee.copy(P[thigh]).addScaledVector(v, a).addScaledVector(bend, sqrt(max(0, UPPER * UPPER - a * a)));
        w.copy(bend);
        along(Q[thigh], P[thigh], knee, w); P[shin].copy(knee);
        along(Q[shin], knee, foot, w); P[sole].copy(foot);
        Q[sole].setFromEuler(e.set((on ? (k < 0.2 ? 0.25 * (1 - k * 5) : k > 0.6 ? -(k - 0.6) * 1.5 : 0) : mix(-0.6, 0.25, f) - high) * moving * up - 0.65 * kneel - 0.5 * air - 1.35 * slide, off - o * (0.12 + 0.2 * rear * still), 0, 'YXZ'));
      }
      toWorld();
      if (!arms) return;
      for (const side of ['R', 'L']) {
        const { elbow, wrist, palm } = arms[side], arm = 'arm_' + side, fore = 'fore_' + side, hand = 'hand_' + side;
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
      P.chest.copy(N[I.waist]);
      for (const [name, a, b] of BONES) {
        P[name].copy(N[a]);
        Q[name].premultiply(r.setFromUnitVectors(v.subVectors(T[b], T[a]).normalize(), w.subVectors(N[b], N[a]).normalize()));
      }
      const from = mid(new THREE.Vector3(), T, I.wristL, I.wristR), to = mid(new THREE.Vector3(), N, I.wristL, I.wristR);
      one.given = { from, to, turn: new THREE.Quaternion().setFromUnitVectors(mid(v, T, I.armL, I.armR).negate().add(from).normalize(), mid(w, N, I.armL, I.armR).negate().add(to).normalize()) };
    }
    // --- Limp
    // Nobody who is dead stays sitting on their heels
    function topple(dt) {
      down += dt;
      if (down < 0.8 || tries > 4) return;
      const p = doll.points, feet = max(p[I.heelL].y, p[I.heelR].y), hips = min(p[I.hipL].y, p[I.hipR].y);
      if (min(hips, p[I.neck].y) - feet < 0.2 * one.scale) return;
      tries++; down = 0.4;
      v.set(p[I.neck].x - p[I.hipL].x / 2 - p[I.hipR].x / 2, 0, p[I.neck].z - p[I.hipL].z / 2 - p[I.hipR].z / 2);
      w.set(p[I.hipR].x - p[I.hipL].x, 0, p[I.hipR].z - p[I.hipL].z).normalize().multiplyScalar(v.dot(w) < 0 ? -1 : 1).addScaledVector(v.normalize(), 0.5);
      for (const i of [I.neck, I.armL, I.armR, I.waist, I.hipL, I.hipR]) doll.push(i, [w.x * 1.3, 0.2, w.z * 1.3]);
    }
    function knock(part, way, power, at) {
      const place = i => { const { x, y, z } = doll.points[i]; return v.set(x, y, z); }, few = AROUND[part] && at ? 1.6 : 1;
      for (const [i, share] of spread(part, at, place)) { const h = 2.4 * (part === 'head' ? 0.7 : 1) * power * share * few * min(1.6, doll.points[i].w * 1.8); doll.push(i, [way.x * h, way.y * h + 0.2 * h, way.z * h]); }
    }
    // Knees bend only forward and elbows only back. The back and the neck bend backwards only a little
    function bends(p) {
      for (const [a, b, c, name, most] of SPINE) {
        const B = p[b], C = p[c];
        let x = 0, y = 0, z = 0;
        for (const i of a) { x += p[i].x / a.length; y += p[i].y / a.length; z += p[i].z / a.length; }
        v.set(0, 0, -1).applyQuaternion(Q[name]);
        const s = (B.x - (x + C.x) / 2) * v.x + (B.y - (y + C.y) / 2) * v.y + (B.z - (z + C.z) / 2) * v.z - most * one.scale;
        if (s <= 0) continue;
        const k = s * 0.35;
        B.x -= v.x * k; B.y -= v.y * k; B.z -= v.z * k;
        for (const i of [...a, c]) { p[i].x += v.x * k / 2; p[i].y += v.y * k / 2; p[i].z += v.z * k / 2; }
      }
      for (const [a, b, c, name, sign] of HINGES) {
        const A = p[a], B = p[b], C = p[c];
        v.set(0, 0, -sign).applyQuaternion(Q[name]);
        const s = (B.x - (A.x + C.x) / 2) * v.x + (B.y - (A.y + C.y) / 2) * v.y + (B.z - (A.z + C.z) / 2) * v.z;
        if (s >= 0) continue;
        const k = -s * 0.4;
        B.x += v.x * k; B.y += v.y * k; B.z += v.z * k;
        for (const o of [A, C]) { o.x -= v.x * k / 2; o.y -= v.y * k / 2; o.z -= v.z * k / 2; }
      }
    }
    // Parts go where the points are
    function lie() {
      const p = doll.points, get = (to, i) => to.set(p[i].x, p[i].y, p[i].z);
      get(P.pelvis, I.hipL).add(get(v, I.hipR)).multiplyScalar(0.5);
      basis(Q.pelvis, get(v, I.hipR).sub(get(w, I.hipL)).clone(), get(w, I.waist).sub(P.pelvis)).multiply(restPelvis);
      P.pelvis.sub(v.addVectors(at.thigh_L, at.thigh_R).multiplyScalar(one.scale / 2).applyQuaternion(Q.pelvis));
      get(P.chest, I.waist);
      const right = get(v, I.armR).sub(get(w, I.armL)).clone(), up = get(v, I.armL).add(get(w, I.armR)).multiplyScalar(0.5).sub(P.chest).clone();
      basis(Q.chest, right, up).multiply(restChest);
      for (const [name, a, b, rest] of BONES) {
        get(P[name], a);
        v.copy(rest).applyQuaternion(Q[name]).normalize();
        Q[name].premultiply(r.setFromUnitVectors(v, get(w, b).sub(P[name]).normalize())).normalize();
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
  const LIMITS = sides(() => [['hip', 'arm', trunk * 0.78, trunk * 1.12], ['arm', 'wrist', arm * 0.4], ['hip', 'heel', (UPPER + LOWER) * 0.42], ['knee', 'toe', LOWER * 0.86, LOWER * 1.16], ['elbow', 'palm', -at.hand_R.y + 0.09], ['elbow', 'waist', 0.2], ['wrist', 'waist', 0.17], ['knee', 'waist', 0.3], ['knee', 'arm', trunk * 0.72]])
    .concat([['kneeL', 'kneeR', 0.13, 0.6], ['heelL', 'heelR', 0.11], ['crown', 'waist', NECK.y * 0.95], ['crown', 'armL', 0.2], ['crown', 'armR', 0.2], ['hipL', 'armR', trunk * 0.84, trunk * 1.3], ['hipR', 'armL', trunk * 0.84, trunk * 1.3]].map(([a, b, ...x]) => [I[a], I[b], ...x]));
  // On its feet: how strongly muscles keep each point in its place, the weapon keeps both hands together
  const HOLD = { hip: 75, waist: 85, arm: 70, neck: 80, base: 110, crown: 120, elbow: 60, wrist: 65, palm: 65, knee: 45, heel: 0, toe: 0 };
  const LIVELY = { points: Object.entries(J).map(([k, [, , , weight]]) => { const hold = HOLD[k.replace(/[LR]$/, '')]; return { w: hold ? 1 / weight : 0, hold }; }), sticks: [...STICKS, [I.wristL, I.wristR], [I.hipL, I.neck], [I.hipR, I.neck]], feet: [[I.heelL, I.toeL], [I.heelR, I.toeR]], hips: [I.hipL, I.hipR] };
  // How stiff it still is when it falls: a shot into the head turns everything off at once, one into a leg that leg
  const toneOf = part => { const [kind, side] = part.split('_'), all = kind === 'head' ? 0.1 : 1; return [
    ...['L', 'R'].flatMap(s => [[I['hip' + s], I['heel' + s], (LEGS.includes(kind) && side === s ? 0 : 0.35) * all, 0.55], [I['arm' + s], I['wrist' + s], 0.08 * all, 0.5], [I['hip' + s], I.neck, 0.3 * all, 0.6]]),
    [I.waist, I.crown, 0.2 * all, 0.5]].filter(t => t[2]); };
  const DOWN = new THREE.Vector3(0, -1, 0), BONES = [['head', I.base, I.crown, CROWN], ...sides(s => [['arm', 'elbow', 'arm_' + s, DOWN], ['elbow', 'wrist', 'fore_' + s, DOWN], ['wrist', 'palm', 'hand_' + s, PALM], ['hip', 'knee', 'thigh_' + s, DOWN], ['knee', 'heel', 'shin_' + s, DOWN], ['heel', 'toe', 'foot_' + s, TOE]]).map(([a, b, n, rest]) => [n, a, b, rest])];
  const SPINE = [[[I.hipL, I.hipR], I.waist, I.neck, 'pelvis', 0.055], [[I.waist], I.neck, I.crown, 'chest', 0.075]];   // from, the joint, to, whose front, m it may go in front of the line
  const HINGES = sides(s => [['arm', 'elbow', 'arm_' + s, -1], ['hip', 'knee', 'thigh_' + s, 1]]).map(([a, b, n, sign]) => [a, b, I[(sign > 0 ? 'heel' : 'wrist') + n.at(-1)], n, sign]);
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

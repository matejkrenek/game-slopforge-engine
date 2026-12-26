// A person seen by somebody else: the body, legs and head around the same arms and the same weapon as in first person, so every move of the hands is seen from the outside too.
//   const actor = createDouble(stage, { person: { eye: 1.62 }, sfx });              a stage of his own in the same scene: his person, his hand, nobody's eyes
//     with outside: false his arms are those of first person, for what is only looked at, see take.js
//   const gun = await createFirearm(actor, weapon);                                  the same data as for the player
//   const figure = await createFigure(actor, { model, parts, tint: { shirt: '#222', trousers: ['#a98', '#564', '#432', '#111'] }, spots: { trousers: url }, lift: { eyes: 0.1 } });     lift = how much light a mesh has of its own
//   every frame: actor.person.update(dt, move, aim, run); figure.pose(dt, gun.hands.arms); gun.update(dt); figure.draw();
//   player.target(mesh, 'foam', { marks: 0, onHit }) for figure.targets;  figure.hit(part, way, power, { at, normal }); figure.fall({ part, way, power, at, normal }); figure.rise();
//   figure.wear('mask', url, '#334') puts on another piece instead of the mesh `mask`, see wear() below
//   figure.onHit = ({ part, at, normal, way, power, deadly, limp, blunt }) => ... after every blow, also into one who lies there (limp). blunt = no bullet but a kick or a push, given to hit() and fall(): it hurts and does not bleed. at, normal = Vector3 in the world on the parts that bullets hit, null = nobody knows; deadly = he falls because of it
// The player can have the same body: createFigure(stage, { own: true, ... }). Who looks down sees it from the neck to the shoes, without the arms, those are the ones of first person. Its whole shadow falls into the world with those of the real arms
//   and the weapon, figure.meet(from, way, far) is where a line meets what is seen of it, and figure.targets are where bullets of others hit the player. It never moves the arms of first person: figure.pose(dt, gun.hands.arms); gun.update(dt); figure.draw(dt); show(false) hides it with its shadow
//   With person.truth it is true first person: the body moves as the one of anybody else, its arms go from its own shoulders to the weapon and the eyes of the player are in its head, see embody() in person.js. While it is not shown the hands of first person are as ever
// model = a skinned body without hands on a skeleton with the usual names of HumanIK and Mixamo: Hips > Spine > Spine1 > Spine2 > Neck > Head, Spine2 > RightShoulder > RightArm > RightForeArm > RightForeArmRoll > RightHand,
//   Hips > RightUpLeg > RightLeg > RightFoot > RightToeBase and the same with Left. It may stand in any pose with its front to -Z, bones may have any axes. Those that are missing are left out, only Hips, Spine2, Head and the limbs must be there.
//   RightForeArmRoll is the lower half of the forearm, it turns with the hand. Bones of the arms have the axes of those in the model of the arms (arms.js): +Y to the end, +Z the back of the hand.
//   Hands are those of first person with their gloves, the mesh `sleeve` of the arms is replaced by the sleeves of the body
// parts = a model for puppet.js inside of it, it is not drawn: bullets hit it and it falls
import * as THREE from 'three';
import { dye, loadSpots, redyes } from './dye.js';
import { createEyes } from './eyes.js';
import { createContact, follow } from './contact.js';
import { copyOf } from './fabric.js';
import { createGirdle } from './girdle.js';
import { limit, strain } from './joints.js';
import { closeRims } from './lid.js';
import { loadModel } from './models.js';
import { createPierce } from './pierce.js';
import { createPerson } from './person.js';
import { keyOf, openPiece } from './pieces.js';
import { HELD, SHADE } from './picture.js';
import { createPuppets } from './puppet.js';
import { glide } from './spring.js';
import { createStains } from './stains.js';

const { abs, min, max, asin, sqrt } = Math, SIDES = [['R', 'right', 1], ['L', 'left', -1]];
const LOOSE = { thumb: [12, 14, 10, 0, 0], index: [22, 28, 16, 0, 0], middle: [28, 34, 20, 0, 0], ring: [32, 38, 22, 0, 0], little: [34, 40, 24, 0, 0] };   // fingers that hold nothing

// The bones between two parts of the puppet: from which to which, and how far on the way each one is turned
const TRUNK = { Hips: ['pelvis', 'chest', 0], Spine: ['pelvis', 'chest', 0.33], Spine1: ['pelvis', 'chest', 0.67], Spine2: ['pelvis', 'chest', 1], Neck: ['chest', 'head', 0.4], Head: ['chest', 'head', 1] };
const LEG = { UpLeg: 'thigh', Leg: 'shin', Foot: 'foot' }, ARM = { Arm: 'upper', ForeArm: 'fore', ForeArmRoll: 'twist', Hand: 'hand' }, SIDE = { R: 'Right', L: 'Left' };
const WRIST = 0.036, ROOM = 0.045;   // m a wrist is thick, how much further it stays from the belly of somebody on the back
const LONG = 0.45;     // m from which a weapon is a long one
const FAST = 4;        // m/s a part goes away from a wall at most
const UP = new THREE.Vector3(0, 1, 0), FRONT = new THREE.Vector3(0, 0, -1), UNIT = new THREE.Vector3(1, 1, 1);
// Turn of a limb from a to b whose front looks to `front`, as puppet.js turns its parts
const ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3(), basis = new THREE.Matrix4();
function toward(to, a, b, front) {
  ay.subVectors(a, b).normalize(); az.copy(front).addScaledVector(ay, -front.dot(ay)).normalize().negate();
  return to.setFromRotationMatrix(basis.makeBasis(ax.crossVectors(ay, az), ay, az));
}
function along(a, b, front) {
  const y = a.clone().sub(b).normalize(), z = front.clone().addScaledVector(y, -front.dot(y)).normalize().negate();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
}

// The skeleton of the body, moved by the parts of the puppet and by the bones of the arms. Every bone gets its place in the world
function createRig(root, inside) {
  root.updateMatrixWorld(true); inside.root.updateMatrixWorld(true);
  const bones = {}, rest = {}, list = [], world = new Map();
  root.traverse(o => {
    if (!o.isBone) return;
    bones[o.name] = o; list.push(o);
    rest[o.name] = { p: o.getWorldPosition(new THREE.Vector3()), q: o.getWorldQuaternion(new THREE.Quaternion()) };
    world.set(o, { p: new THREE.Vector3(), q: new THREE.Quaternion() });
  });
  for (const n of ['Hips', 'Spine2', 'Head', ...Object.values(SIDE).flatMap(s => ['Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot'].map(b => s + b))]) if (!bones[n]) throw new Error(`The figure has no bone "${n}", it has: ${Object.keys(bones).join(', ')}`);
  // Where the joints of the trunk of the puppet are in the body: its height and legs may differ
  const joint = n => inside.part(n).getWorldPosition(new THREE.Vector3()).sub(inside.part('pelvis').getWorldPosition(new THREE.Vector3())).add(rest.Hips.p), pivot = { pelvis: joint('pelvis'), chest: joint('chest'), head: joint('head') };
  const trunk = Object.entries(TRUNK).filter(([n]) => bones[n]).map(([n, [a, b, k]]) => ({ to: world.get(bones[n]), a, b, k, rest: rest[n].q, fromA: rest[n].p.clone().sub(pivot[a]), fromB: rest[n].p.clone().sub(pivot[b]) }));
  const limbs = SIDES.map(([s, side]) => {
    const name = n => SIDE[s] + n, get = n => bones[name(n)] && world.get(bones[name(n)]), at = n => rest[name(n)].p;
    const turns = { UpLeg: along(at('UpLeg'), at('Leg'), FRONT), Leg: along(at('Leg'), at('Foot'), FRONT), Foot: new THREE.Quaternion() };
    const legs = Object.entries(LEG).map(([n, part]) => ({ to: get(n), part: `${part}_${s}`, off: turns[n].invert().multiply(rest[name(n)].q) }));
    const shoulder = bones[name('Shoulder')] && { to: get('Shoulder'), rest: rest[name('Shoulder')].q, from: at('Shoulder').clone().sub(pivot.chest), way: at('Arm').clone().sub(at('Shoulder')).normalize() };
    const toe = bones[name('ToeBase')] && { to: get('ToeBase'), rest: rest[name('ToeBase')].q, from: at('ToeBase').clone().sub(at('Foot')) };
    return { s, side, legs, shoulder, toe, ankle: at('Foot').y, arms: Object.entries(ARM).filter(([n]) => bones[name(n)]).map(([n, bone]) => ({ to: get(n), bone })) };
  });
  // What of the body is solid for its own arms, see contact.js: bones, where they are in the rest and which part of the puppet a limb goes with
  const SOLID = [...trunk.map(t => Object.keys(TRUNK).find(n => bones[n] && world.get(bones[n]) === t.to)).map(n => ({ name: n, bones: [n], at: rest[n].p, turn: new THREE.Quaternion(), front: true, head: /Neck|Head/.test(n), joint: trunk.find(t => t.to === world.get(bones[n])) })),
    ...SIDES.flatMap(([s]) => ['UpLeg', 'Leg'].map((n, i) => ({ name: SIDE[s] + n, bones: [SIDE[s] + n], at: rest[SIDE[s] + n].p, turn: along(rest[SIDE[s] + n].p, rest[SIDE[s] + (i ? 'Foot' : 'Leg')].p, FRONT), part: `${LEG[n]}_${s}` })))];
  const line = (a, b) => ({ from: rest[a].p, way: rest[b].p.clone().sub(rest[a].p).normalize() });
  const sleeves = { upper: SIDES.map(([s]) => ({ name: SIDE[s] + 'Arm', ...line(SIDE[s] + 'Arm', SIDE[s] + 'ForeArm') })), fore: SIDES.flatMap(([s]) => ['ForeArm', 'ForeArmRoll'].filter(n => bones[SIDE[s] + n]).map(n => ({ name: SIDE[s] + n, ...line(SIDE[s] + 'ForeArm', SIDE[s] + 'Hand') }))) };
  function bend({ parts: P, turns: Q, scale: k }, { to, a, b, k: share, fromA, fromB }) {
    q.slerpQuaternions(Q[a], Q[b], share);
    v.copy(fromA).multiplyScalar(k).applyQuaternion(Q[a]).add(P[a]); w.copy(fromB).multiplyScalar(k).applyQuaternion(Q[b]).add(P[b]);
    to.p.lerpVectors(v, w, share);
    return q;
  }
  const driven = new Set([...trunk, ...limbs.flatMap(l => [...l.legs, ...l.arms, l.shoulder, l.toe])].filter(Boolean).map(j => j.to)), moved = list.filter(o => driven.has(world.get(o)));   // others, such as eyes, go with their parents
  const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), elbow = new THREE.Vector3(), m = new THREE.Matrix4(), size = new THREE.Vector3(), back = new THREE.Matrix4();
  // Arms of first person come from behind the eyes, only their hands are where hands would be. So the arms of the body go from its own shoulders to the wrists, elbows down and out
  const bent = Object.fromEntries(SIDES.map(([s, , o]) => {
    const at = n => rest[SIDE[s] + n].p, fore = at('Hand').distanceTo(at('ForeArm')), roll = rest[SIDE[s] + 'ForeArmRoll'];
    return [s, { upper: at('ForeArm').distanceTo(at('Arm')), fore, twist: roll ? roll.p.distanceTo(at('ForeArm')) : 0, out: new THREE.Vector3(o * 0.5, -1, 0.15) }];
  }));
  function reach(chain, { upper: a, fore: b, twist, out }, shoulder, chest, k, free) {
    const get = n => chain.find(j => j.bone === n)?.to, upper = get('upper'), fore = get('fore'), low = get('twist'), wrist = get('hand').p, full = (a + b) * k * 0.995;
    v.subVectors(wrist, shoulder);
    // A hand right at the shoulder would throw the elbow from side to side, so the shoulder gives way backwards there
    w.set(0, 0, -1).applyQuaternion(chest);
    const near = max(0, 1 - v.length() / 0.4), gap = max(0, 0.25 - v.dot(w)) * min(1, near * 2);
    v.addScaledVector(w, gap);
    const d = max(0.05, min(full, v.length())), x = max(-a * k, min(a * k, ((a * a - b * b) * k * k + d * d) / (2 * d)));
    v.normalize();
    upper.p.copy(wrist).addScaledVector(v, -d);   // the shoulder goes after a hand that is too far
    w.copy(out).applyQuaternion(chest); w.addScaledVector(v, -w.dot(v)).normalize();
    elbow.copy(upper.p).addScaledVector(v, x).addScaledVector(w, sqrt(max(0, a * a * k * k - x * x)));
    free?.(upper.p, elbow, wrist);
    const lay = (to, way) => to.q.premultiply(q.setFromUnitVectors(w.set(0, 1, 0).applyQuaternion(to.q), way));
    lay(upper, v.subVectors(elbow, upper.p).normalize());
    v.subVectors(wrist, elbow).normalize();
    fore.p.copy(elbow); lay(fore, v);
    if (low) { low.p.copy(elbow).addScaledVector(v, twist * k); lay(low, v); }
  }
  return {
    bones, SOLID, sleeves,
    collar: Object.fromEntries(limbs.filter(l => l.shoulder).map(l => [l.s, { root: l.shoulder.from, joint: inside.part('arm_' + l.s).position }])),   // both ends of the collarbones, seen from the chest
    // Where the solid parts are now
    solid(one, contact) { for (const { name, joint, part } of SOLID) { if (joint) { const turn = bend(one, joint); contact.place(name, joint.to.p, turn, one.scale); } else contact.place(name, one.parts[part], one.turns[part], one.scale); } },
    // one = the puppet, arms = from arms.js or null, limp = he fell, loose = the arms have shoulders of their own, those of first person, free(side) = what moves their elbows out of the body
    set(one, arms, limp, loose, free) {
      const { parts: P, turns: Q, scale: k, sunk } = one;
      for (const t of trunk) t.to.q.copy(bend(one, t)).multiply(t.rest);
      for (const { s, side, legs, shoulder, toe, ankle, arms: chain } of limbs) {
        for (const { to, part, off } of legs) { to.p.copy(P[part]); to.q.copy(Q[part]).multiply(off); }
        if (toe) {   // the heel goes up, the toes stay on the ground
          const foot = 'foot_' + s, up = v.copy(FRONT).applyQuaternion(Q[foot]).y, near = limp ? 0 : max(0, min(1, 1 - (P[foot].y - one.position.y - ankle * k - 0.1) / 0.1));
          toe.to.p.copy(toe.from).multiplyScalar(k).applyQuaternion(Q[foot]).add(P[foot]);
          toe.to.q.copy(Q[foot]).multiply(q.setFromAxisAngle(w.set(1, 0, 0), min(0.75, max(0, -asin(max(-1, min(1, up))))) * near)).multiply(toe.rest);
        }
        if (arms) for (const { to, bone } of chain) arms[side].bones[bone].matrixWorld.decompose(to.p, to.q, size);
        const [upper, fore] = chain, start = P['arm_' + s];
        if (arms) {
          if (loose) reach(chain, bent[s], start, Q.chest, k, free?.[s]);
        } else for (const { to, bone } of chain) { const part = { upper: 'arm_', fore: 'fore_', twist: 'fore_', hand: 'hand_' }[bone] + s; to.p.copy(P[part]); to.q.copy(Q[part]).multiply(q.setFromAxisAngle(w.set(1, 0, 0), Math.PI)); }
        if (shoulder) {
          const { to, rest, from, way } = shoulder;
          to.p.copy(from).multiplyScalar(k).applyQuaternion(Q.chest).add(P.chest);
          v.copy(way).applyQuaternion(Q.chest); w.subVectors(upper.to.p, to.p).normalize();
          to.q.setFromUnitVectors(v, w).multiply(Q.chest).multiply(rest);
        }
      }
      size.copy(UNIT).multiplyScalar(k);
      root.updateMatrixWorld(true);
      for (const o of moved) {   // parents come first
        const { p, q } = world.get(o);
        p.y -= sunk;
        o.matrixWorld.compose(p, q, size);
        m.multiplyMatrices(back.copy(o.parent.matrixWorld).invert(), o.matrixWorld).decompose(o.position, o.quaternion, o.scale);
      }
      root.updateMatrixWorld(true);
    }
  };
}

// What createFirearm and other parts of a stage need, for somebody else than the player. input = what he does: input.press('fire', true)
export function createDouble(stage, { person: options = {}, outside = true } = {}) {
  const { scene } = stage, person = createPerson({ ...options, outside }), held = new Set();
  person.walls.push(...stage.person.walls);
  scene.add(person.hand);
  let worn = null, thing = null;
  const plain = o => { o?.traverse(m => { m.layers.set(0); if (m.isMesh) m.castShadow = m.receiveShadow = true; }); return o; }, quiet = { volume() {}, play() {} };
  const actor = {
    outside, scene, person, picture: stage.picture, sfx: quiet, uiSounds: quiet, senses: { ears: 0, level: 'off', feel() {}, setLevel() {} }, data: {},
    input: { wheel: 0, down: action => held.has(action), press(action, on) { if (on) held.add(action); else held.delete(action); }, clear() { held.clear(); } },
    loop: { get speed() { return stage.loop.speed; }, set speed(v) {} }, pace: 1,   // the time belongs to the player, pace = how much quicker than the world this one is
    get worn() { return worn; },
    hold(object, pose) { thing = object; person.hold(object, pose); return plain(object); },
    get held() { return thing; },
    moved: null,   // () => matrix in the world: how the body of his figure moves the hands and the weapon in this frame, on top of where his person has them. After figure.pose()
    wear(object) { if (worn !== object) worn?.removeFromParent(); worn = object; if (object) person.hand.add(object); return plain(object); }
  };
  return actor;
}

// A thing in the hand as a few points on its surface: along its length what is the highest, the lowest and the furthest to both sides
const corners = new WeakMap();
function cornersOf(object, slices = 10) {
  if (corners.has(object)) return corners.get(object);
  const all = [], box = new THREE.Box3(), back = new THREE.Matrix4(), to = new THREE.Matrix4(), p = new THREE.Vector3();
  object.updateWorldMatrix(true, true); back.copy(object.matrixWorld).invert();
  object.traverseVisible(o => { if (!o.isMesh || !o.geometry?.attributes.position) return; to.multiplyMatrices(back, o.matrixWorld); const { position } = o.geometry.attributes, by = Math.max(1, Math.floor(position.count / 400)); for (let i = 0; i < position.count; i += by) { p.fromBufferAttribute(position, i).applyMatrix4(to); box.expandByPoint(p); all.push(p.clone()); } });
  const found = new Set();
  for (let n = 0; n < slices; n++) {
    const from = box.min.z + (box.max.z - box.min.z) * n / slices, end = from + (box.max.z - box.min.z) / slices, here = all.filter(q => q.z >= from && q.z <= end);
    for (const f of [q => q.y, q => -q.y, q => q.x, q => -q.x]) { let best = null; for (const q of here) if (!best || f(q) > f(best)) best = q; if (best) found.add(best); }
  }
  const list = [...found];
  corners.set(object, list);
  return list;
}

// The geometry of a piece for a skeleton that has the same bones and more of them
const fitted = new WeakMap();
function fit(geometry, from, to) {
  const order = from.bones.map(b => to.bones.findIndex(o => o.name === b.name)), lost = order.indexOf(-1);
  if (lost >= 0) throw new Error(`The body has no bone "${from.bones[lost].name}" for what it should wear`);
  const known = fitted.get(geometry) ?? {}, key = order.join();
  fitted.set(geometry, known);
  if (known[key]) return known[key];
  const out = geometry.clone(), index = out.attributes.skinIndex;
  for (let i = 0; i < index.count; i++) index.setXYZW(i, order[index.getX(i)], order[index.getY(i)], order[index.getZ(i)], order[index.getW(i)]);
  return known[key] = out;
}

// What the player sees of the own body: the same piece without triangles of the head and the arms. They would be right in the eyes, and the arms of first person are drawn by another camera, so they are never at the same place
const UNSEEN = /^(Neck|Head|(Right|Left)Arm)$/, open = [new WeakMap(), new WeakMap()];   // with everything on them
const unseen = bone => !!bone?.isBone && (UNSEEN.test(bone.name) || unseen(bone.parent));
const LOW = /(Hips|Leg|Foot|ToeBase)$/;
const onNeck = bone => !!bone?.isBone && (/^(Neck|Head)$/.test(bone.name) || onNeck(bone.parent));   // a collar goes away with only a little of it, it is right under the eyes
// whole = with the arms, only the head is away, for eyes that are in it
function ofOwn(geometry, skeleton, whole) {
  const known = open[+whole];
  if (known.has(geometry)) return known.get(geometry);
  const { index, attributes: { skinIndex: bone, skinWeight: weight, position } } = geometry, away = skeleton.bones.map(b => onNeck(b) ? 3 : !whole && unseen(b) ? 1 : 0), gone = new Uint8Array(position.count), left = [];
  for (let i = 0; i < position.count; i++) { let k = 0; for (let n = 0; n < 4; n++) k += away[bone.getComponent(i, n)] * weight.getComponent(i, n); gone[i] = k > 0.8 ? 1 : 0; }
  for (let i = 0; i < (index ?? position).count; i += 3) { const [a, b, c] = [0, 1, 2].map(n => index ? index.getX(i + n) : i + n); if (!gone[a] && !gone[b] && !gone[c]) left.push(a, b, c); }
  const out = new THREE.BufferGeometry();
  Object.assign(out.attributes, geometry.attributes);   // the same numbers on the graphics card, only another list of triangles and of bones:
  // what is left of the shoulders and the collar stays with the chest. The arms reach for the hands of first person, so the edge would be torn after them
  const chest = skeleton.bones.findIndex(b => b.name === 'Spine2'), hold = skeleton.bones.map((b, i) => away[i] || !whole && /Shoulder$/.test(b.name) ? chest : i), held = out.attributes.skinIndex = bone.clone();
  for (let i = 0; i < held.count; i++) held.setXYZW(i, hold[bone.getX(i)], hold[bone.getY(i)], hold[bone.getZ(i)], hold[bone.getW(i)]);
  out.setIndex(left);
  out.userData = { empty: !left.length, low: left.every(i => LOW.test(skeleton.bones[bone.getX(i)].name)) };   // low = only on the legs
  if (whole) {   // see VEIL
    const upper = skeleton.bones.map(b => /(Right|Left)Arm$/.test(b.name)), lower = skeleton.bones.map(b => /ForeArm(Roll)?$/.test(b.name)), ahead = new Float32Array(position.count);
    for (let i = 0; i < ahead.length; i++) { let a = 0, b = 0; for (let n = 0; n < 4; n++) { const o = bone.getComponent(i, n), k = weight.getComponent(i, n); if (upper[o]) a += k; if (lower[o]) b += k; } ahead[i] = AHEAD[0] + (AHEAD[1] - AHEAD[0]) * min(1, 6 * a * b); }
    out.setAttribute('ahead', new THREE.BufferAttribute(ahead, 1));
  }
  known.set(geometry, out);
  return out;
}

// The part of the puppet that a bone belongs to
const partOf = name => { const s = name.startsWith('Right') ? '_R' : '_L'; return /(Foot|ToeBase)$/.test(name) ? 'foot' + s : /UpLeg/.test(name) ? 'thigh' + s : /Leg/.test(name) ? 'shin' + s : name === 'Hips' ? 'pelvis' : 'chest'; };

// Who looks down looks right into the holes that are left there, and into the waist of the trousers, so the body is full. Only a hem and a cuff stay open, they look down
const LID = { wants: ({ main, up }) => !/(Leg|Foot|ToeBase|ForeArm|Hand)$/.test(main.name) && up.y > -0.8 };

// A little nearer than the clothes, on the same rays: a glove goes up to the elbow and would come through where the cloth is bent sharply
const VEIL = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }), AHEAD = [0.015, 0.06];   // m, at an elbow
VEIL.onBeforeCompile = shader => { shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n\tgl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 - min(0.5, ahead / length(mvPosition.xyz))), 1.0);`).replace('#include <common>', '#include <common>\nattribute float ahead;'); };

// In a deep fold of a bent sleeve the cloth lies inside out. Its place in the shadow map would be under itself, so right before the eyes there would be a black hole
function litInside(material) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => { before.call(material, shader, renderer); shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', '#define receiveShadow (receiveShadow && gl_FrontFacing)\n#include <lights_fragment_begin>'); };
  material.customProgramCacheKey = () => 'inside ' + key;
}

export async function createFigure(actor, { model, parts, tint = {}, spots = {}, lift = {}, scale = 1, own = false, picture = actor.picture }) {
  const { scene, person } = actor, [body, inside] = await Promise.all([loadModel(model), loadModel(parts)]), puppets = createPuppets(scene, inside, { most: 1, solids: person.walls, onThud: (one, part, speed, at) => figure.onThud?.(part, speed, at) });
  for (const o of puppets.sheets) o.visible = false;
  const one = puppets.add({}), rig = createRig(body.root, inside), painted = new Map(), worn = new Map(), m = new THREE.Matrix4(), v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), flat = new THREE.Quaternion();
  const alone = () => own && !person.embodied;   // first person without the body: the eyes and the hands do not go with it
  one.scale = scale; one.steady = own;
  body.root.traverse(o => {
    if (!o.isSkinnedMesh) return;
    o.frustumCulled = false; o.material = o.material.clone();
    if (own) { o.layers.set(SHADE); o.castShadow = o.receiveShadow = true; litInside(o.material); }
    painted.set(o.name, o.material);
    if (lift[o.name] && !own) { o.material.emissiveMap = o.material.map; o.material.emissive.copy(o.material.color); o.material.emissiveIntensity = lift[o.name]; }   // the shade under a cap would swallow the eyes
    worn.set(o.name, { mesh: o, first: { geometry: o.geometry, material: { ...o.material } }, key: '', wanted: 0, there: false, color: [], going: Promise.resolve(true), piece: null });
  });
  // The player sees the own clothes as other meshes than those that cast the shadow: the shadow has its head and arms, and it never falls on the hands of first person
  if (own) for (const it of worn.values()) {
    const { mesh } = it, seen = it.seen = new THREE.SkinnedMesh(ofOwn(mesh.geometry, mesh.skeleton, false), mesh.material);
    seen.name = mesh.name + ' seen'; seen.frustumCulled = false; seen.receiveShadow = seen.userData.inside = true;   // inside = only for these eyes, see replay.js
    seen.bind(mesh.skeleton, mesh.bindMatrix);
    mesh.parent.add(seen);
    seen.position.copy(mesh.position); seen.quaternion.copy(mesh.quaternion); seen.scale.copy(mesh.scale);
    closeRims(seen, LID);
    // The hands and the weapon are drawn over the world. When the eyes are in the head the same clothes stand before them with no colour, only as something that is in the way: a hand comes out of its sleeve
    const veil = it.veil = new THREE.SkinnedMesh(seen.geometry, VEIL);
    veil.name = mesh.name + ' veil'; veil.frustumCulled = veil.visible = false; veil.userData.inside = true; veil.renderOrder = -1; veil.layers.set(HELD);
    veil.bind(mesh.skeleton, mesh.bindMatrix);
    mesh.parent.add(veil);
    veil.position.copy(mesh.position); veil.quaternion.copy(mesh.quaternion); veil.scale.copy(mesh.scale);
    closeRims(veil, LID);
  }
  const pierce = own ? createPierce(() => [...worn.values()].map(it => it.seen), { but: /Arm|Hand/ }) : null, drawn = new THREE.Vector3(), since = new THREE.Vector3();   // drawn = where it stood when its bones were set
  if (own) for (const it of worn.values()) pierce.ready(it.seen.geometry);
  const eyes = own ? null : createEyes(rig.bones, person);
  scene.add(body.root);
  const stains = own ? null : createStains(body.root);
  const reach = { R: { elbow: new THREE.Vector3(), wrist: new THREE.Vector3(), palm: new THREE.Vector3() }, L: { elbow: new THREE.Vector3(), wrist: new THREE.Vector3(), palm: new THREE.Vector3() } };
  const posture = { eyes: new THREE.Vector3(), pitch: 0, lean: 0, crouch: 0, slide: 0, aim: 0, carry: 0, grip: 0.4, air: false, gait: person.gait, arms: null };
  const sight = new THREE.Vector3();
  let there = true, limp = false, arms = null, dressed = false, step = 0;
  // The body is solid for its arms and its weapon. The shape is taken from the clothes when they are worn for the first time and after every change
  const contact = createContact(), shown = new THREE.Matrix4(), unshown = new THREE.Matrix4(), moved = new THREE.Matrix4(), S = new THREE.Vector3(), E = new THREE.Vector3(), W = new THREE.Vector3(), apart = new THREE.Vector3(), load = { of: null, corners: [], points: [], way: new THREE.Vector3(), long: 0 };
  contact.strain = (s, shoulder, elbow, wrist) => Math.max(0, strain(s, shoulder, elbow, wrist, one.turns.chest) - 0.05);   // see joints.js. The last 3 degrees are left to the holds as they are
  const legs = { busy: false, was: [0, 1, 2].map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() })), points: SIDES.flatMap(() => [0.05, 0.05, 0.05, 0.042, 0.042, 0.045]).map(r => ({ r, from: new THREE.Vector3(), at: new THREE.Vector3() })) };
  // --- Walls: first the trunk gives way with everything on it, then each leg, then the weapon. Only somebody seen from the outside, the player's own body stays under the eyes
  const vec = () => new THREE.Vector3(), round = r => ({ at: vec(), r }), room = { on: false, from: vec(), trunk: [0.13, 0.13, 0.13, 0.09, 0.09, 0.1, 0.1].map(round), body: vec(), gun: vec(), R: vec(), L: vec(), foot: [0.05, 0.045, 0.045].map(round), to: vec(), hip: vec(), knee: vec(), sole: vec(), front: vec(), turned: { R: new THREE.Quaternion(), L: new THREE.Quaternion() }, across: glide(0.22), port: new THREE.Quaternion(), turn: new THREE.Quaternion(), tried: [] }, bent = new THREE.Quaternion(), IN = { head: [0, 0.1, -0.01], chest: [0, 0.18, 0], pelvis: [0, 0.04, 0] };
  const BONES = Object.fromEntries(['shin_R', 'foot_R'].map(n => [n, inside.part(n).position.length()]));
  // What somebody goes over right now is no wall for the trunk and the legs: moves/vault.js leads them over it
  let passed = null, others = [], left = 0;   // left = s it is still none after it, until the last leg is away
  function solids() {
    const plan = posture.vault?.plan;
    if (plan) left = 0.25; else if (!passed || (left -= step) <= 0) { passed = null; return person.walls; }
    if (!plan || passed === plan) return others;
    if (plan.climb) { passed = plan; return others = person.walls.filter(b => !plan.things.includes(b)); }
    const { x, z, dx, dz, near, far, top } = passed = plan, end = far ?? near + 0.5, ax = x + dx * near, az = z + dz * near, bx = x + dx * end, bz = z + dz * end, ASIDE = 0.1;
    return others = person.walls.filter(({ min: a, max: b }) => b.y > top + 0.02 || max(ax, bx) + ASIDE < a.x || min(ax, bx) - ASIDE > b.x || max(az, bz) + ASIDE < a.z || min(az, bz) - ASIDE > b.z);
  }
  function wallsOf() {
    const { parts: P, turns: Q, position: at, scale: k } = one, some = !alone() && contact.near(solids(), at, at.y, step) > 0;
    if (!some && !room.on) return false;
    const { from, trunk, body, to } = room;
    from.set(at.x, max(P.chest.y, at.y + 0.2), at.z);
    ['head', 'chest', 'pelvis'].forEach((n, i) => trunk[i].at.set(...IN[n]).multiplyScalar(k).applyQuaternion(Q[n]).add(P[n]));
    ['arm_R', 'arm_L', 'thigh_R', 'thigh_L'].forEach((n, i) => trunk[i + 3].at.copy(P[n]));
    follow(body, contact.free(trunk, from, to, true), FAST * step);
    room.on = some || room.across.x > 0.002 || body.lengthSq() + room.gun.lengthSq() + room.R.lengthSq() + room.L.lengthSq() > 1e-8;
    if (body.lengthSq() > 1e-10) { for (const n in P) P[n].add(body); one.shift.premultiply(moved.makeTranslation(body.x, body.y, body.z)); }
    return true;
  }
  function legsOf() {
    const { parts: P, turns: Q, scale: k } = one, { foot, to, hip, knee, sole, body, front } = room, u = BONES.shin_R * k, l = BONES.foot_R * k, stands = posture.stunt || posture.air ? 0 : 1;
    for (const [s] of SIDES) {
      const thigh = 'thigh_' + s, shin = 'shin_' + s, end = 'foot_' + s, give = room[s], lies = give.lengthSq() > 1e-6 ? room.turned[s] : Q[end];   // while it is held back: as its ankle let it be a moment ago
      hip.copy(P[thigh]);
      sole.copy(P[end]).addScaledVector(body, -stands);   // who stands leaves the feet where they are
      foot[0].at.copy(sole); foot[1].at.set(0, -0.05, -0.18).multiplyScalar(k).applyQuaternion(lies).add(sole); foot[2].at.set(0, -0.05, 0.06).multiplyScalar(k).applyQuaternion(lies).add(sole);
      contact.free(foot, hip, to);
      const deep = to.length(), loose = deep > 1e-4 ? 1 - one.body.pose[s].down : 0;
      if (loose > 0) {   // a foot in the air stops at the wall and the leg bends, instead of going aside along it
        const away = -to.dot(v.subVectors(sole, hip).normalize()) / deep;
        if (away > 0.2) to.lerp(v.multiplyScalar(-deep / away), loose * min(1, (away - 0.2) / 0.3));
      }
      follow(give, to, (to.lengthSq() < give.lengthSq() ? 1.5 : 5) * FAST * step);
      sole.add(give);
      const side = s === 'R' ? 1 : -1, moves = sole.distanceToSquared(P[end]) > 1e-8, over = moves ? (at, front) => limit('hip', side, Q.pelvis, toward(bent, hip, at, front)) : null;
      if (!moves) { knee.copy(P[shin]); contact.knee(s, hip, knee, sole, step, Q.pelvis); if (knee.distanceToSquared(P[shin]) < 1e-6) continue; }
      v.subVectors(sole, hip);
      const d = max(abs(u - l) + 0.14 * k, min((u + l) * 0.998, v.length())), x = (u * u - l * l + d * d) / (2 * d);
      v.normalize(); sole.copy(hip).addScaledVector(v, d);
      w.subVectors(P[shin], hip); w.addScaledVector(v, -w.dot(v));
      front.set(0, 0, -1).applyQuaternion(Q[thigh]); front.addScaledVector(v, -front.dot(v));
      if (w.length() < 0.06 * k) w.lerp(front.setLength(0.06 * k), 1 - w.length() / (0.06 * k));   // a leg that was straight bends where its thigh looks
      knee.copy(hip).addScaledVector(v, x).addScaledVector(w.normalize(), Math.sqrt(max(0, u * u - x * x)));
      contact.knee(s, hip, knee, sole, step, Q.pelvis, over);
      front.subVectors(knee, hip); front.addScaledVector(v, -front.dot(v));   // where the knee looks
      toward(Q[thigh], hip, knee, front); toward(Q[shin], knee, sole, front);
      P[shin].copy(knee); P[end].copy(sole);
    }
  }
  // A long weapon with no room in front of it is turned across the chest, the muzzle up and to the left, as far as it has to be. The right hand stays where it is
  function across() {
    const { points, corners, way, long } = load, R = points[corners.length];
    let want = 0;
    if (long > LONG && !(posture.vault || posture.stunt)) {
      v.copy(way).transformDirection(moved); w.set(-1, 0.8, -0.1).normalize().applyQuaternion(room.turn.setFromAxisAngle(UP, person.yaw));
      room.port.setFromUnitVectors(v, w);
      let least = Infinity;
      for (let k = 0; k <= 1; k += 0.125) {
        spin(k);
        const d = contact.free(room.tried, room.from, room.to).length() + k * 0.05;
        if (d < least - 0.002) { least = d; want = k; }
        if (!k && d < 0.03) break;
      }
    }
    const k = room.across.step(want, step);
    if (k < 0.002) return;
    spin(k);
    points.forEach((p, i) => p.at.copy(room.tried[i].at));
    v.copy(R.at); w.copy(v).applyQuaternion(q).sub(v).negate();   // around the wrist
    one.shift.premultiply(moved.makeTranslation(apart.x, apart.y, apart.z)); apart.set(0, 0, 0);
    one.shift.premultiply(moved.makeRotationFromQuaternion(q).setPosition(w));
  }
  function spin(k) {
    const { points, corners } = load, at = points[corners.length].at;
    q.identity().slerp(room.port, k);
    points.forEach((p, i) => { const to = room.tried[i] ??= { at: vec(), r: 0 }; to.r = p.r; to.at.copy(p.at).sub(at).applyQuaternion(q).add(at); });
    room.tried.length = points.length;
  }
  one.onStand = () => {
    const tight = wallsOf();
    if (!dressed) { dressed = true; contact.measure([...worn.values()].map(it => it.mesh), rig.SOLID, rig.sleeves); }
    rig.solid(one, contact);
    contact.ground = one.position.y - (posture.air ? posture.above ?? Infinity : 0);
    if (!posture.arms) { if (tight) legsOf(); return; }
    // Arms are where they were against the chest a moment ago
    const loose = posture.stunt ? one.body.pose.whole.own : 0;
    contact.haste = 1 - 0.45 * loose;
    if (loose > 0 || legs.busy) {
      legs.busy = loose > 0;
      for (const p of legs.points) p.at.copy(p.from).applyQuaternion(one.turns.chest).add(one.parts.chest);
      for (const [s] of SIDES) {
        const names = ['thigh_', 'shin_', 'foot_'].map(n => n + s), hip = one.parts[names[0]], was = legs.was;
        names.forEach((n, i) => { was[i].p.copy(one.parts[n]); was[i].q.copy(one.turns[n]); });
        contact.part(s, legs.points, hip, one.parts.chest, [SIDE[s] + 'UpLeg', SIDE[s] + 'Leg'], angle => {
          const much = angle.length();
          q.identity(); if (much > 1e-6) q.setFromAxisAngle(v.copy(angle).divideScalar(much), much);
          names.forEach((n, i) => { if (i) one.parts[n].copy(was[i].p).sub(was[0].p).applyQuaternion(q).add(was[0].p); one.turns[n].copy(q).multiply(was[i].q); });
          for (const [n, i] of [['UpLeg', 0], ['Leg', 1]]) contact.place(SIDE[s] + n, one.parts[names[i]], one.turns[names[i]], one.scale);
        }, loose, step);
      }
    }
    if (tight) { legsOf(); rig.solid(one, contact); }
    if (alone()) return;
    if (tight && passed) contact.near(person.walls, one.position, one.position.y, step);   // the arms and the weapon do not go through it either
    person.hand.updateWorldMatrix(true, false);
    moved.multiplyMatrices(one.shift, person.hand.matrixWorld);
    const back = max(0, v.set(0, 0, -1).applyQuaternion(one.turns.chest).y);   // on the back the wrists are a little over the belly, so that there is room for elbows to lie down beside them
    for (const p of load.points) { p.at.copy(p.from).applyMatrix4(moved); if (p.wrist) p.r = WRIST + ROOM * back; }
    const props = posture.vault ? load.points.slice(0, -2) : load.points;   // a left hand that leans on a thing holds no weapon
    contact.push(props, step, one.parts.arm_R, apart);
    if (tight) {
      for (const p of load.points) p.at.add(apart);
      room.from.add(room.body);
      across();
      apart.add(follow(room.gun, contact.free(props, room.from, room.to), FAST * step));
    }
    if (apart.lengthSq() > 1e-10) one.shift.premultiply(moved.makeTranslation(apart.x, apart.y, apart.z));
    shoulders();
  };
  // An elbow in the space of the arms, see arms.js
  const clearOf = s => (shoulder, elbow, wrist, dt) => {
    if (passed && s === 'L') contact.near(others, one.position, one.position.y, dt);   // this one leans on the thing
    S.copy(shoulder).applyMatrix4(shown); E.copy(elbow).applyMatrix4(shown); W.copy(wrist).applyMatrix4(shown);
    contact.arm(s, S, E, W, dt, one.scale);
    elbow.copy(E).applyMatrix4(unshown);
  };
  // The shoulders go after the hands, see girdle.js
  const girdle = createGirdle(rig.collar);
  function shoulders() {
    q.copy(one.turns.chest).invert();
    for (const [i, [s]] of SIDES.entries()) if (rig.collar[s]) one.raised[s].copy(girdle.step(s, v.copy(load.points[load.corners.length + i * 2].at).add(apart).sub(one.parts['arm_' + s]).applyQuaternion(q).divideScalar(one.scale), step, one.body.b));
  }
  const outOf = { R: (a, b, c) => contact.arm('R', a, b, c, step, one.scale), L: (a, b, c) => contact.arm('L', a, b, c, step, one.scale) };
  // The arms as they are drawn, seen from the chest
  function keep() {
    q.copy(one.turns.chest).invert();
    let i = 0;
    for (const [s] of SIDES) {
      const [a, e, h] = ['Arm', 'ForeArm', 'Hand'].map((n, k) => [S, E, W][k].setFromMatrixPosition(rig.bones[SIDE[s] + n].matrixWorld));
      for (const [from, to, k] of [[a, e, 0.62], [a, e, 0.82], [a, e, 1], [e, h, 0.4], [e, h, 0.7], [e, h, 1.15]]) legs.points[i++].from.lerpVectors(from, to, k).sub(one.parts.chest).applyQuaternion(q);
    }
  }
  // What has to stay out of the body: both hands and the weapon, as they are in the hand of the person now
  function weigh() {
    const { held } = actor;
    if (load.of !== held) {
      load.of = held; load.corners = held ? cornersOf(held) : []; load.long = load.corners.reduce((far, c) => max(far, -c.z), 0) - load.corners.reduce((far, c) => min(far, -c.z), 0);
      load.points = [...load.corners.map(() => { const at = new THREE.Vector3(); return { from: new THREE.Vector3(), at, r: 0.004, stock: at }; }), ...SIDES.flatMap(() => [WRIST, 0.045].map((r, i) => ({ from: new THREE.Vector3(), at: new THREE.Vector3(), r, wrist: !i })))];
    }
    person.hand.updateWorldMatrix(true, false); moved.copy(person.hand.matrixWorld).invert();   // of the hand as it is drawn
    if (held) { held.updateWorldMatrix(true, false); m.multiplyMatrices(moved, held.matrixWorld); load.way.set(0, 0, -1).transformDirection(m); load.corners.forEach((c, i) => load.points[i].from.copy(c).applyMatrix4(m)); }
    if (own) person.unmoved(moved.copy(person.hand.matrixWorld)).invert();   // `reach` is where the person has the hands
    let i = load.corners.length;
    for (const [s] of SIDES) for (const n of ['wrist', 'palm']) load.points[i++].from.copy(reach[s][n]).applyMatrix4(moved);
  }

  const figure = {
    one, body, targets: one.targets, own, contact,                              // contact = its solid shape, see contact.js
    onHit: null,                                                     // see at the top
    eyes,                                                            // see eyes.js, null when the model has none or nobody sees them
    stains,                                                          // blood on the clothes, see blood.js. null = nobody sees them
    onThud: null,                                                    // (part, speed, [x, y, z]) something of him hits the ground
    get limp() { return limp; },
    get arms() { return arms; },                                     // from arms.js, with the hands and gloves
    get apart() { return apartness; },
    // The colour of one mesh of the model, multiplied with its picture. A list of four colours = camouflage, for meshes that have their `spots`, see dye.js. at = another picture of the spots, for a piece that was put on
    paint(name, color, at = spots[name]) {
      const mat = painted.get(name);
      if (!mat) throw new Error(`The figure has no "${name}", it has: ${[...painted.keys()].join(', ')}`);
      dye(mat, color, at);
      if (lift[name]) mat.emissive.copy(mat.color);
    },
    // Another piece instead of one mesh of the model: a file with a skinned mesh of the same name whose bones are called as those of the body and stand in the same place, null = back to what the model has.
    // `color` and `at` as in paint(), given once it is there. The old one is worn until then, or until there is a draft of the new one, see pieces.js. false = meanwhile something else was asked for.
    // Asking again for what is worn or on its way only changes its colour
    wear(name, url, color, at) {
      const it = worn.get(name), key = keyOf(url);
      if (color !== undefined) it.color = [color, at];
      if (key !== it.key) { it.key = key; it.there = false; it.going = change(it, name, url, ++it.wanted); it.going.catch(() => { if (it.key === key) it.key = null; }); }   // what failed may be asked for again
      else if (it.there && color !== undefined) figure.paint(name, ...it.color);
      return it.going;
    },
    // The body goes under the eyes of the person and the arms get their shoulders. After the person moved, before the weapon
    pose(dt, worn = arms) {
      arms = worn; step = dt;
      if (own) inhabit(person.truth && there && !limp);
      if (!limp) {
        const { position, yaw, camera } = person, { vx, vz } = person.gait;
        one.position.copy(position); one.yaw = yaw; one.vx = vx; one.vz = vz;
        Object.assign(posture, { pitch: person.pitch, lean: person.lean, crouch: person.crouch, slide: person.slide ?? 0, dodge: person.dodging, aim: person.aim, carry: person.carry, blade: person.blade, air: person.airborne, vy: person.vy, above: person.above, onward: person.onward, vault: person.vault, wallrun: person.wallrun, strike: person.striking, stunt: person.stunting, thrown: person.reeling, tumble: person.tumble, ready: !!person.ready, jolt: person.kick?.push[2] ?? 0, lie: person.lying, gait: person.gait });
        posture.eyes.copy(camera.position);
        one.posture = posture;
      }
      puppets.update(dt);
      if (room.on) for (const [s] of SIDES) room.turned[s].copy(one.turns['foot_' + s]);
      if (own && arms) for (const [, side] of SIDES) for (const o of arms[side].meshes) if (o.name === 'sleeve') o.userData.inner = o.userData.inside = true;   // it casts on the hands, into the world the sleeve of the body does
      if (!arms || limp || alone()) return;
      arms.root.updateWorldMatrix(true, false);
      m.copy(arms.root.matrixWorld);
      m.premultiply(carried());
      shown.copy(m); unshown.copy(m.invert());
      if (own) {
        // On the back, looking past the head: the view is the other way up than the face, so the arms would come from above right before the eyes
        v.set(0, 1, 0).applyQuaternion(one.turns.head);
        q.setFromEuler(look.set(person.pitch, person.yaw, 0, 'YXZ')); q.premultiply(person.turned);
        over.step(max(0, min(1, (0.3 - v.dot(w.set(0, 1, 0).applyQuaternion(q))) / 0.5)), dt);
        apartness = max(person.bent, over.x < 0.01 ? 0 : over.x);
      }
      for (const [s, side] of SIDES) {
        arms[side].shoulder.copy(one.parts['arm_' + s]).applyMatrix4(m);
        arms[side].clear = clearOf(s);
        if (own) { const { shoulder } = arms[side], k = apartness * apartness * (3 - 2 * apartness); shoulder.lerp(arms[side].home, k); arms[side].seated = 1 - k; if (k) arms[side].clear = null; }   // then, and bent over some work, the arms are those of first person
        else for (const o of arms[side].meshes) if (o.name === 'sleeve') o.visible = false;
      }
      if (own) person.embody(one.shift, sight.copy(one.body.b.size.eyes).multiplyScalar(one.scale).applyQuaternion(one.turns.head).add(one.parts.head), dt);
    },
    // After the weapon: everything where it is drawn
    draw(dt = 0) {
      if (arms) {
        arms.root.updateWorldMatrix(true, false);
        if (limp) lie(dt);
        for (const [s, side] of SIDES) {
          const arm = arms[side], r = reach[s], to = shown.copy(arms.root.matrixWorld);
          if (own) person.unmoved(to);
          r.elbow.copy(arm.joints.elbow).applyMatrix4(to); r.wrist.copy(arm.joints.wrist).applyMatrix4(to);
          r.palm.set(0, 0, -0.1).applyQuaternion(arm.turn).add(arm.joints.wrist).applyMatrix4(to);
        }
        if (!limp && !alone()) weigh();
        if (!limp) { posture.arms = reach; posture.grip = v.subVectors(reach.R.wrist, posture.eyes).dot(w.set(-Math.sin(person.yaw), 0, -Math.cos(person.yaw))); }
        // The body (one.shift) and blows move the weapon with the hands. The animation above does not know about it, otherwise it would go on and on
        if (!limp && !own) {
          const { hand } = person;
          hand.updateMatrix(); hand.matrix.premultiply(carried()).decompose(hand.position, hand.quaternion, hand.scale);
          hand.updateMatrixWorld(true);
        }
      }
      arms?.root.updateMatrixWorld(true);
      eyes?.update(dt, limp || !posture.arms ? null : seen());
      rig.set(one, arms, limp, alone(), limp ? null : outOf);
      if (posture.stunt && arms && !limp) keep();
      if (own) { glance(); pierce.moved(); drawn.copy(one.position); }
    },
    // Where a line meets what the player sees of the own body: { part, point, normal, distance } or null. See `itself` in firearm.js
    meet(from, way, far) {
      if (!pierce || limp) return null;
      since.subVectors(one.position, drawn);
      const hit = pierce.find(from.clone().sub(since), way, far);
      if (hit) { hit.point.add(since); hit.part = partOf(hit.bone); }
      return hit;
    },
    hit(part, way, power = 1, { at = null, normal = null, blunt = false } = {}) { one.hit(part, way, power, at); if (!limp) eyes?.flinch(1); figure.onHit?.({ part, at, normal, way, power, deadly: false, limp, blunt }); },
    fall(how = {}) {
      if (limp) return;
      limp = true; one.fall(how); eyes?.close();
      const { part = 'chest', way = null, power = 1, at = null, normal = null, blunt = false } = how;
      if (way) figure.onHit?.({ part, at, normal, way, power, deadly: true, limp: false, blunt });
    },
    // On his feet again, where the person is now. blend = s in which he gets there from how he lies, best with person.wake()
    rise({ blend = 0 } = {}) {
      limp = false; stains?.clear();
      const { x, y, z } = person.position;
      one.reset({ x, y, z, yaw: person.yaw, scale, blend });
      posture.arms = null; contact.clear(); girdle.clear(); room.on = false; for (const n of ['body', 'gun', 'R', 'L']) room[n].set(0, 0, 0); room.across.set(0);
      eyes?.open();
    },
    show(on) { body.root.visible = there = on; if (own && !on) inhabit(false); if (own) actor.picture.shade = on; else person.hand.visible = on; }
  };
  // Into the body or out of it, see person.js. Nothing of how it was before counts any more
  function inhabit(on) {
    if (person.embodied === !!on) return;
    person.inhabit(on);
    one.steady = !person.embodied; one.eyed = person.embodied; posture.arms = null; contact.clear(); one.body.clear();
    for (const it of worn.values()) show(it);
    if (!on && arms) for (const [, side] of SIDES) { const arm = arms[side]; arm.shoulder.copy(arm.home); arm.seated = 0; arm.clear = null; }
  }
  function show({ mesh, seen, veil }) { for (const o of [seen, veil]) { o.geometry = ofOwn(mesh.geometry, mesh.skeleton, person.embodied); closeRims(o, LID); } pierce.ready(seen.geometry); }
  let apartness = 0;   // 0 = the arms are those of the body, 1 = those of first person
  const over = glide(0.08), look = new THREE.Euler();
  // The own body costs nothing in a picture where none of it is
  const view = new THREE.Frustum(), ball = new THREE.Sphere(), near = ['Hips', 'Spine2', 'RightForeArm', 'LeftForeArm', 'RightHand', 'LeftHand', ...['Right', 'Left'].flatMap(s => ['UpLeg', 'Leg', 'Foot'].map(n => s + n))].map(n => rig.bones[n]);
  function glance() {
    const { camera } = person, on = !limp && (person.embodied ? apartness : person.bent) < 0.01;   // bent over a table the eyes are not where the neck is
    view.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const inHead = on && person.embodied, looks = (bone, i) => {
      const small = i > 1 && i < 6;   // an arm, those of first person are drawn anyway
      if (small && !inHead) return false;
      ball.center.setFromMatrixPosition(bone.matrixWorld); ball.radius = small ? 0.16 : 0.32;
      return view.intersectsSphere(ball);
    };
    const seen = on && near.some(looks), low = seen && (!inHead || near.some((bone, i) => (i < 1 || i > 5) && looks(bone, i)));
    for (const it of worn.values()) { const { empty, low: legs } = it.seen.geometry.userData; it.seen.visible = !empty && (legs ? low : seen); it.veil.visible = inHead && it.seen.visible; }
    if (arms) for (const [, side] of SIDES) for (const o of arms[side].meshes) if (o.name === 'sleeve') o.visible = !inHead;   // the arms of the body are there
  }
  const PICTURES = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'];
  const LOOK = [...PICTURES, 'roughness', 'metalness', 'side'], programOf = m => m.side + PICTURES.map(k => +!!m[k]).join('');
  // Other pictures than those it had, or its first camouflage, may need another program. It is made here, otherwise the next picture of the page would wait for it
  async function ahead(it, name, material) {
    const { material: mat } = it.mesh, [color, at = spots[name]] = it.color, spotted = redyes(mat, color) && at;
    if (!picture || !scene.environment || programOf(mat) === programOf(material) && !spotted) return;
    const next = copyOf(mat);
    for (const k of LOOK) next[k] = material[k];
    if (mat.emissiveMap) next.emissiveMap = material.map;
    next.onBeforeCompile = mat.onBeforeCompile; next.customProgramCacheKey = mat.customProgramCacheKey;
    if (spotted) dye(next, color, at);
    it.next?.dispose(); it.next = next;   // the program lives as long as something has it
    await picture.compile(Object.create(it.mesh, { material: { value: next } }), person.camera, scene);
  }
  function put(it, name, geometry, material) {
    const { material: mat } = it.mesh, was = programOf(mat);   // it stays, blood and colours are drawn in it
    if (it.mesh.geometry !== geometry) dressed = false;
    it.mesh.geometry = geometry;
    if (it.seen) show(it);
    for (const k of LOOK) mat[k] = material[k];
    if (mat.emissiveMap) mat.emissiveMap = material.map;
    if (was !== programOf(mat)) mat.needsUpdate = true;   // only then it is another program
    it.there = true;
    if (it.color.length) figure.paint(name, ...it.color);
    if (it.seen) picture?.compile(it.seen, person.camera, scene).catch(console.error);   // so that the first look down does not hitch
  }
  async function change(it, name, url, turn) {
    const piece = url ? openPiece(url) : null, gone = () => { if (turn === it.wanted) return false; piece?.close(); return true; };
    if (piece) {
      try {
        const { geometry, skeleton, material } = await piece.shape(name), [color, at] = it.color;
        if (gone()) return false;
        if (Array.isArray(color) && at) await loadSpots(at);
        if (gone()) return false;
        const shape = fit(geometry, skeleton, it.mesh.skeleton), draft = !piece.whole && piece.draft();
        if (draft) { await ahead(it, name, { ...material, ...draft }); if (gone()) return false; put(it, name, shape, { ...material, ...draft }); }
        const pictures = await piece.pictures();
        for (const t of new Set(Object.values(pictures))) { if (gone()) return false; if (t) await picture?.ready?.(t); }
        await ahead(it, name, { ...material, ...pictures });
        if (gone()) return false;
        put(it, name, shape, { ...material, ...pictures });
      } catch (e) { piece.close(); throw e; }
    } else {
      await ahead(it, name, it.first.material);
      if (gone()) return false;
      put(it, name, it.first.geometry, it.first.material);
    }
    it.piece?.close(); it.piece = piece;
    return true;
  }
  const jolted = new THREE.Matrix4(), back = new THREE.Matrix4();
  // What the moves of the body and the last blows do to the weapon and both hands, in the world
  function carried() {
    if (!one.given) return one.shift;
    const { from, to, turn } = one.given;
    return jolted.makeRotationFromQuaternion(turn).setPosition(to).multiply(back.makeTranslation(-from.x, -from.y, -from.z)).multiply(one.shift);
  }
  // What the eyes know about the hands: where they are and how much the weapon is turned from where he looks
  const hands = { R: reach.R, L: reach.L, turned: 0 };
  function seen() {
    hands.turned = person.sightLine().way.angleTo(w.set(0, 0, -1).applyQuaternion(person.camera.quaternion));
    return hands;
  }
  // Arms of one who fell hang on the joints of the puppet
  function lie(dt) {
    const { parts: P, turns: Q } = one, to = m.copy(arms.root.matrixWorld).invert().clone();
    arms.root.getWorldQuaternion(flat).invert();
    for (const [s, side, o] of SIDES) {
      const local = n => P[n + '_' + s].clone().applyMatrix4(to), turn = Q['hand_' + s];
      // An unturned hand has its fingers to -Z and its back up, the hand of the puppet hangs down with the back outside
      Z.set(0, 1, 0).applyQuaternion(turn); Y.set(o, 0, 0).applyQuaternion(turn);
      q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X.crossVectors(Y, Z), Y, Z)).premultiply(flat);
      arms[side].root.visible = true;
      arms[side].lie({ shoulder: local('arm'), elbow: local('fore'), wrist: local('hand'), turn: q, inner: w.set(0, 0, -1).applyQuaternion(Q['arm_' + s]).applyQuaternion(flat), fingers: LOOSE }, dt);
    }
  }
  if (!own) actor.moved = carried;
  for (const [name, color] of Object.entries(tint)) figure.paint(name, color);
  if (own) figure.show(true);
  return figure;
}

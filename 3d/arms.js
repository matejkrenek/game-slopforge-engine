// Arms of the player: a skinned model of the right arm, its mirror for the left one, both reach by the shoulder and elbow to wherever the hand should be.
//   const arms = await createArms(url); parent.add(arms.root);
//   arms.right.set({ at: Vector3, turn: Quaternion, fingers: { index: [curl, curl, curl, spread, roll], ... } });
// `at` is the wrist and `turn` the hand in the space of arms.root: an unturned hand has its fingers to -Z and its back up. Metres; fingers in degrees added to the resting hand:
// three joints from the knuckle to the tip, more = closed, spread = to the thumb, roll = around the finger. The same numbers mean the same shape on both hands.
//   await arms.wear(url) puts on other gloves: a model with the same skeleton, its meshes come instead of those with the same name, the rest stays. Nothing = back to what the model has
//                      { model, map } = with another picture of colours on the mesh `glove`, so skins of one cut share the model. A sleeve in the model of a glove is left out
//   await arms.dress('sleeve', url) puts on another piece beside the gloves: only the mesh of that name from a model whose bones are called as those here, they may stand elsewhere. { model, map } = with another picture of colours. null = the first one
//   arms.paint('skin', '#c08a6a') colours the meshes of that name on both arms, also those of gloves put on later. null = as they were made. A name that is not worn is no error.
//   The meshes have to be light and grey for it, see dye.js. arms.paint('sleeve', [four colours], url of the spots) is camouflage
// picture: that of the stage, puts the pictures of new gloves on the graphics card one by one before they are worn, seen() = false: that stage is not drawn now, so nothing is sent there. await ready(meshes) = makes their programs before they are worn
// outside: true = arms of somebody who is seen: the shoulders stay where they are and the wrists bend as they must (figure.js)
// The model has bones upper, fore, twist (lower forearm, turns with the hand), hand and thumb1 to little3. In each +Y runs along it and +Z is the back of the finger or hand.
import * as THREE from 'three';
import { copyOf, dressed, flesh } from './fabric.js';
import { closeRims } from './lid.js';
import { loadModel, loadPicture, loadShape, pieceOf } from './models.js';
import { keyOf, openPiece } from './pieces.js';
import { glide } from './spring.js';
import { dye } from './dye.js';

export const FINGERS = ['thumb', 'index', 'middle', 'ring', 'little'];
const RAD = Math.PI / 180, { min, max } = Math, V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
// From the axes of the hand in `turn` (fingers -Z, back +Y) to the axes of its bone (fingers +Y, back +Z)
const BONE = new THREE.Quaternion().setFromAxisAngle(X, -Math.PI / 2);
// Small angles stay, large ones come only near to the limit
const eased = (a, limit) => Math.sign(a) * limit * (1 - Math.exp(-Math.abs(a) / limit));
// Parts of the turn of the hand that the upper arm and the upper forearm take, and where the turn starts from the other side, radians for the right arm
const SHARE = [0.5, 0.75], CUT = -0.75 * Math.PI;
const SHOULDER = { wants: ({ main }) => main.name === 'upper', round: 0.7 };
const flipped = new WeakMap();   // geometry: the same in a mirror, for everybody who has it
const flip = o => { o.position.x *= -1; o.quaternion.y *= -1; o.quaternion.z *= -1; };

function turnedOver(geometry) {
  const g = geometry.clone();
  for (const name of ['position', 'normal', 'tangent']) {
    const a = g.attributes[name]; if (!a) continue;
    const { array, itemSize } = a;   // floats, a copy of its own
    for (let i = 0; i < array.length; i += itemSize) { array[i] = -array[i]; if (name === 'tangent') array[i + 3] = -array[i + 3]; }
  }
  const { array } = g.index;
  for (let i = 0; i < array.length; i += 3) { const a = array[i]; array[i] = array[i + 1]; array[i + 1] = a; }
  g.boundingBox = g.boundingSphere = null;
  return g;
}
// The other hand: the shape, its bones and their rest are seen in a mirror. In a mirrored bone +X is turned round, so that its axes stay right-handed
function mirrored(root) {
  root.updateMatrixWorld(true);
  root.traverse(o => { if (o.isBone) flip(o); });
  root.updateMatrixWorld(true);
  const done = new Map();
  root.traverse(o => {
    if (!o.isSkinnedMesh) return;
    let g = flipped.get(o.geometry);
    if (!g) flipped.set(o.geometry, g = turnedOver(o.geometry));
    o.geometry = g;
    let skeleton = done.get(o.skeleton);
    if (!skeleton) done.set(o.skeleton, skeleton = new THREE.Skeleton(o.skeleton.bones));   // the new rest is what the bones show now
    o.bind(skeleton, o.matrixWorld);
  });
  return root;
}

function createArm(root, side, { shoulder, elbow, wrist, outside }) {
  const bones = {}, rest = {}, mirror = side === 'left' ? -1 : 1, meshes = [];
  root.traverse(o => { if (o.isBone) { bones[o.name] = o; rest[o.name] = { q: o.quaternion.clone(), p: o.position.clone() }; } if (o.isSkinnedMesh) { o.frustumCulled = false; o.material.side = THREE.DoubleSide; meshes.push(o); } });
  const lengthOf = names => names.reduce((n, b) => n + bones[b].position.length(), 0), upperLength = lengthOf(['fore']), foreLength = lengthOf(['twist', 'hand']);
  const from = V(), pole = V(), way = V(), bend = V(), end = V(), back = V(), side3 = V(), back2 = V(), basis = new THREE.Matrix4(), q = Q(), parent = Q(), turned = Q(), angles = new THREE.Euler();
  const holder = bones.upper.parent;
  // Every joint glides to where it should be, so nothing jumps when a grip or a state changes all at once
  const joints = {}, bends = [glide(0.16), glide(0.16)], elbows = [0, 1, 2].map(() => glide(0)), rolls = new Map();
  // Turns a bone so that its +Y looks along `along` and +Z as near to `up` as it can. It rolls around itself smoothly: `up` may come over to the other side at once
  function aim(bone, along, up, dt) {
    back.copy(up).addScaledVector(along, -up.dot(along)).normalize();
    let roll = rolls.get(bone);
    if (!roll) rolls.set(bone, roll = { back: V(), cross: V(), off: glide(0.2) });
    if (dt > 0 && roll.back.lengthSq()) {
      // Where the bone was turned, on the way it looks now, and how far it is from there to where it should be
      const old = side3.copy(roll.back).addScaledVector(along, -roll.back.dot(along)).normalize(), far = Math.atan2(roll.cross.crossVectors(old, back).dot(along), old.dot(back));
      const v = roll.off.v;
      roll.off.x = far; roll.off.v = v;
      const left = roll.off.step(0, dt);
      back.applyAxisAngle(along, -left);
    } else roll.off.set(0);
    roll.back.copy(back);
    side3.crossVectors(along, back);
    turned.setFromRotationMatrix(basis.makeBasis(side3, along, back));
    bone.quaternion.copy(parent).invert().multiply(turned);
    parent.copy(turned);
  }
  // How far a hand with its back to `to` is turned around the forearm from `up`. Which way round: a forearm turns the palm up over the thumb, never the other way
  function rollOf(up, to, along) {
    back2.copy(up).addScaledVector(along, -up.dot(along));
    const far = Math.atan2(side3.crossVectors(back2, to).dot(along), back2.dot(to)) * mirror;
    return (far < CUT ? far + 2 * Math.PI : far) * mirror;
  }
  const arm = {
    side, root, bones, meshes, mirror, shoulder: new THREE.Vector3(...shoulder), elbow: new THREE.Vector3(...elbow), wrist: [...wrist], elbowTime: 0.09, home: new THREE.Vector3(...shoulder), seated: outside ? 1 : 0, length: upperLength + foreLength, clear: null,   // how far this wrist bends, and how long the elbow takes to follow, s, clear(shoulder, elbow, wrist, dt) = moves the elbow out of the body, see contact.js, home = where the shoulder is without a body, seated = 1: it is in the joint of a body, 0: it comes from behind the eyes
    at: V(), turn: Q(), fingers: {}, joints: { shoulder: V(), elbow: V(), wrist: V() },   // where they are now, in the space of the arms
    // The rest of a finger's joint with angles added, for `bone` and for computing where a finger would be
    joint(name, k, a, out = Q()) {
      out.copy(rest[name + (k + 1)].q);
      if (!a) return out;
      return out.multiply(q.setFromEuler(angles.set(-a[k] * RAD, k ? 0 : (a[4] ?? 0) * RAD * mirror, k ? 0 : (a[3] ?? 0) * RAD * mirror, 'ZXY')));
    },
    place: name => rest[name].p,
    fingerTime: 0.11,                                          // how long a joint of a finger takes to catch up when it should be elsewhere at once, s
    curl(fingers, dt = 0) {
      for (const f of FINGERS) {
        const now = joints[f] ??= [0, 1, 2, 3, 4].map(() => glide(0));
        arm.fingers[f] = now.map((g, i) => { g.time = arm.quick?.includes(f) ? arm.fingerTime / 3 : arm.fingerTime; return g.step(fingers[f][i] ?? 0, dt); });
        for (let k = 0; k < 3; k++) arm.joint(f, k, arm.fingers[f], bones[f + (k + 1)].quaternion);
      }
    },
    set({ at, turn, fingers }, dt = 0) {
      arm.at.copy(at); arm.turn.copy(turn);
      if (fingers) arm.curl(fingers, dt);
      // Two bones to the wrist. Too far = the arm comes from a nearer shoulder, a hand never lets go of what it holds
      from.copy(arm.shoulder);
      way.subVectors(at, from);
      let d = way.length();
      const full = (upperLength + foreLength) * 0.995;
      way.divideScalar(d || 1);
      if (d > full) { from.copy(at).addScaledVector(way, -full); d = full; }
      const along = (upperLength ** 2 - foreLength ** 2 + d * d) / (2 * d), out = Math.sqrt(max(0, upperLength ** 2 - along * along));
      pole.copy(arm.elbow).addScaledVector(way, -arm.elbow.dot(way)).normalize();
      bend.copy(from).addScaledVector(way, along).addScaledVector(pole, out);
      // The elbow is heavy: it follows a moment later, so the wrist bends in every move and settles after it
      elbows.forEach((g, i) => { g.time = arm.elbowTime * 2; bend.setComponent(i, g.step(bend.getComponent(i), dt)); });
      // Of somebody who is seen it only turns around the line from the shoulder to the hand, a moment late: both bones keep their length and the arm stays in its joint
      if (arm.seated > 0.5) {
        end.copy(bend).sub(from); end.addScaledVector(way, -end.dot(way));
        if (end.lengthSq() < 1e-6) end.copy(pole);
        bend.copy(from).addScaledVector(way, along).addScaledVector(end.normalize(), out);
      }
      arm.clear?.(arm.shoulder, bend, at, dt);
      // A forearm goes nearly straight on from the hand. When the elbow would break the wrist, it moves, and the shoulder with it, nobody sees that one
      const grip = Q().copy(turn).multiply(BONE);
      end.subVectors(at, bend).applyQuaternion(turned.copy(grip).invert()).normalize();
      if (arm.seated < 1) {
        const bent = bends[0].step(eased(Math.atan2(end.z, end.y), arm.wrist[0] * RAD), dt), aside = bends[1].step(eased(Math.asin(Math.max(-1, Math.min(1, end.x))), arm.wrist[1] * RAD), dt);
        end.lerp(back2.set(Math.sin(aside), Math.cos(aside) * Math.cos(bent), Math.cos(aside) * Math.sin(bent)), 1 - arm.seated).normalize();
      }
      end.applyQuaternion(grip);
      bend.copy(at).addScaledVector(end, -foreLength);
      way.subVectors(bend, arm.shoulder).normalize();   // from the real shoulder, so the open end of the sleeve stays behind the eyes also when the hand comes up quickly
      from.copy(bend).addScaledVector(way, -upperLength);
      return place(grip, dt);
    },
    // Without a hold, for one who fell: the joints are known. inner = the way the elbow closes
    lie({ shoulder, elbow, wrist, turn, inner, fingers }, dt = 0) {
      if (fingers) arm.curl(fingers, dt);
      way.subVectors(elbow, shoulder).normalize(); end.subVectors(wrist, elbow).normalize();
      from.copy(shoulder); bend.copy(from).addScaledVector(way, upperLength); arm.at.copy(bend).addScaledVector(end, foreLength); arm.turn.copy(turn);
      pole.copy(inner).negate();
      return place(Q().copy(turn).multiply(BONE), dt);
    }
  };
  // Bones from the shoulder `from` over the elbow `bend` to the wrist, `pole` = where the elbow points
  function place(grip, dt) {
    const { at, joints } = arm;
    joints.shoulder.copy(from); joints.elbow.copy(bend); joints.wrist.copy(at);
    parent.identity();
    bones.upper.position.copy(from);
    pole.negate();
    // The lower forearm turns with the hand, but only around itself
    const dorsal = V().copy(Z).applyQuaternion(grip), forward = V().subVectors(at, bend).normalize();
    const over = Math.min(1, max(0, (Math.abs(dorsal.dot(forward)) - 0.6) / 0.3));
    dorsal.lerp(V().copy(Y).applyQuaternion(grip).multiplyScalar(dorsal.dot(forward) > 0 ? -1 : 1), 0.7 * over);   // a hand bent back does not flip the sleeve
    // The rest of the arm shares that turn. If one joint took all of it, a palm turned up would wring the sleeve there like a candy wrapper
    const roll = rollOf(pole, dorsal, forward), upperWay = end.subVectors(bend, from).normalize();
    aim(bones.upper, upperWay, back2.copy(pole).applyAxisAngle(upperWay, roll * SHARE[0]), dt);
    aim(bones.fore, forward, back2.copy(pole).addScaledVector(forward, -pole.dot(forward)).applyAxisAngle(forward, roll * SHARE[1]), dt);
    aim(bones.twist, forward, dorsal, dt);
    bones.hand.quaternion.copy(parent).invert().multiply(grip);
    return arm;
  }
  holder.position.set(0, 0, 0); holder.quaternion.identity(); holder.updateMatrixWorld(true);
  return arm;
}

// A mesh `skin` is the bare hand, and a glove has in the alpha of its colours what every place is made of (fabric.js). One material for both hands and everybody who wears it
const materials = new WeakMap();
function materialsOf(root) {
  root.traverse(o => {
    const how = o.isSkinnedMesh && { glove: dressed, skin: flesh }[o.name];
    if (!how) return;
    let m = materials.get(o.material);
    if (!m) { materials.set(o.material, m = how(o.material)); m.side = THREE.DoubleSide; }
    o.material = m;
  });
}

// The same with another picture of colours, also one for both hands and everybody
const coloured = new WeakMap();
async function colouredOf(material, map) {
  if (!coloured.has(material)) coloured.set(material, new Map());
  const texture = await loadPicture(map), all = coloured.get(material);
  if (!all.has(map)) all.set(map, Object.assign(copyOf(material), { map: texture, side: THREE.DoubleSide }));
  return all.get(map);
}

// shoulder = where the right one is, elbow = the way the right elbow points, wrist = degrees it bends at most: to the palm or back, and to the sides
export async function createArms(url, { shoulder = [0.19, -0.2, 0.18], elbow = [0.45, -1, 0.1], wrist = [10, 24], outside = false, picture = null, seen = () => true, ready = null } = {}) {
  const files = await Promise.all([loadModel(url), loadModel(url)]), root = new THREE.Group();
  root.name = 'arms';
  for (const f of files) materialsOf(f.root);
  mirrored(files[1].root);
  const [right, left] = files.map((f, i) => { const g = new THREE.Group(); g.add(f.root); root.add(g); return createArm(f.root, i ? 'left' : 'right', { shoulder: [shoulder[0] * (i ? -1 : 1), shoulder[1], shoulder[2]], elbow: [elbow[0] * (i ? -1 : 1), elbow[1], elbow[2]], wrist, outside }); });
  // Other gloves hang on the same bones. A later call wins even when its model loads sooner
  const own = [right, left].map(a => a.meshes), place = own.map(list => list[0].parent), sets = new Map(), pieces = new Map(), turns = new Map();
  let wanted = 0, gloves = [[], []];
  // Colours by the name of a mesh. Materials are shared by everybody with the same model, so a painted mesh has one of its own
  const paints = new Map(), plain = new WeakMap();
  function tint(meshes) {
    for (const o of meshes) {
      if (!paints.has(o.name)) continue;
      const { color, spots } = paints.get(o.name);
      if (!plain.has(o)) { plain.set(o, o.material); o.material = copyOf(o.material); }
      dye(o.material, color ?? '#fff', spots);
      if (color === null) o.material.color.copy(plain.get(o).color);
    }
  }
  function painted() { for (const arm of [right, left]) tint(arm.meshes); close(); }
  // A sleeve ends at the shoulder. With a hand on a thing under the player that end is in the picture, so it is round there and not open
  function close() { if (!outside) for (const arm of [right, left]) for (const o of arm.meshes) if (o.name === 'sleeve') closeRims(o, SHOULDER); }
  close();
  function paint(name, color, spots = null) { paints.set(name, { color, spots }); painted(); }
  // only = the name of the one mesh that is wanted, pictures = instead of those of the model, map = other colours of a glove
  async function dressed(url, { only, pictures, map } = {}) {
    let models;
    if (only) { const { clone } = await import('three/addons/utils/SkeletonUtils.js'), { scene } = await loadShape(url); models = [{ root: clone(scene) }, { root: clone(scene) }]; }
    else models = await Promise.all([loadModel(url), loadModel(url)]);
    for (const f of models) materialsOf(f.root);
    if (map) for (const f of models) { const list = []; f.root.traverse(o => { if (o.isSkinnedMesh && o.name === 'glove') list.push(o); }); for (const o of list) o.material = await colouredOf(o.material, String(map)); }
    mirrored(models[1].root);
    return [right, left].map((arm, i) => {
      const list = [];
      models[i].root.updateMatrixWorld(true);
      models[i].root.traverse(o => { if (o.isSkinnedMesh && (only ? o.name === only : o.name !== 'sleeve')) list.push(o); });
      for (const o of list) {
        if (pictures) { o.material = Object.assign(o.material.clone(), pictures); o.castShadow = o.receiveShadow = true; }
        const { bones, boneInverses } = o.skeleton;
        o.bind(new THREE.Skeleton(bones.map(b => arm.bones[b.name]), boneInverses), o.bindMatrix);
        o.frustumCulled = false; o.material.side = THREE.DoubleSide;
      }
      return list;
    });
  }
  async function wear(piece) {
    const turn = ++wanted, { model, map } = pieceOf(piece), key = keyOf(piece);
    if (key && !sets.has(key)) { const set = dressed(model, { map }); sets.set(key, set); set.catch(() => sets.delete(key)); }
    const set = key ? await sets.get(key) : [[], []];
    if (picture && seen()) for (const t of new Set(set.flat().flatMap(o => Object.values(o.material)).filter(v => v?.isTexture))) { if (turn !== wanted) return false; await picture.ready(t); }
    if (turn !== wanted) return false;
    if (seen()) { tint(set.flat()); await ready?.(set.flat()); }
    if (turn !== wanted) return false;
    gloves = set;
    put();
    return true;
  }
  // Pieces win over gloves, gloves over what the model has
  function put() {
    [right, left].forEach((arm, i) => {
      const list = [];
      for (const layer of [...[...pieces.values()].map(set => set[i]), gloves[i], own[i]]) { const names = new Set(list.map(o => o.name)); list.push(...layer.filter(o => !names.has(o.name))); }
      for (const o of arm.meshes) o.removeFromParent();
      arm.meshes = list;
      for (const o of arm.meshes) place[i].add(o);
    });
    painted();
  }
  // Asking again for what is there or on its way only changes its colour, see also pieces.js
  function dress(name, piece, color, spots) {
    const it = turns.get(name) ?? { key: '', wanted: 0, going: Promise.resolve(true), open: null }, key = keyOf(piece);
    turns.set(name, it);
    if (color !== undefined) { it.color = { color, spots }; if (key === it.key && it.there) paint(name, color, spots); }
    if (key !== it.key) { it.key = key; it.there = false; it.going = change(it, name, piece, ++it.wanted); it.going.catch(() => { if (it.key === key) it.key = null; }); }
    return it.going;
  }
  async function change(it, name, piece, turn) {
    const open = piece ? openPiece(piece) : null;
    try {
      const pictures = open && (await open.shape(name), await open.pictures()), set = open && await dressed(pieceOf(piece).model, { only: name, pictures });
      if (set && it.wanted === turn && seen()) await ready?.(set.flat());
      if (it.wanted !== turn) { open?.close(); return false; }
      if (set) pieces.set(name, set); else pieces.delete(name);
    } catch (e) { open?.close(); throw e; }
    it.there = true;
    if (it.color) paints.set(name, it.color);
    put();
    it.open?.close(); it.open = open;
    arms.onDress?.();
    return true;
  }
  const arms = { root, right, left, wear, dress, paint, onDress: null };   // onDress() = there are new meshes after dress()
  return arms;
}

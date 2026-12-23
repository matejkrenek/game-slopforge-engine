// A person seen by somebody else: the body, legs and head around the same arms and the same weapon as in first person, so every move of the hands is seen from the outside too.
//   const actor = createDouble(stage, { person: { eye: 1.62 }, sfx });              a stage of his own in the same scene: his person, his hand, nobody's eyes
//     with outside: false his arms are those of first person, for what is only looked at, see take.js
//   const gun = await createFirearm(actor, weapon);                                  the same data as for the player
//   const figure = await createFigure(actor, { model, parts, tint: { hood: '#222' } });
//   every frame: actor.person.update(dt, move, aim, run); figure.pose(dt, gun.hands.arms); gun.update(dt); figure.draw();
//   player.target(mesh, 'foam', { marks: 0, onHit }) for figure.targets;  figure.fall({ part, way, power }); figure.rise();
// The player can have the same body: createFigure(stage, { own: true, ... }). Nobody sees it from the inside, but its shadow falls into the world with those of the real arms and the weapon,
//   and figure.targets are where bullets of others hit the player. It never moves the arms of first person: figure.pose(dt, gun.hands.arms); gun.update(dt); figure.draw(dt); show(false) hides the shadow
// model = a skinned body without arms with bones pelvis, chest, head, arm_R, thigh_R, shin_R, foot_R and _L, each as the part of the same name in puppet.js. parts = a model for puppet.js inside of it, it is not drawn: bullets hit it and it falls
import * as THREE from 'three';
import { loadModel } from './models.js';
import { createPerson } from './person.js';
import { SHADE } from './picture.js';
import { createPuppets } from './puppet.js';

const { sin, cos } = Math, SIDES = [['R', 'right', 1], ['L', 'left', -1]];
const LOOSE = { thumb: [12, 14, 10, 0, 0], index: [22, 28, 16, 0, 0], middle: [28, 34, 20, 0, 0], ring: [32, 38, 22, 0, 0], little: [34, 40, 24, 0, 0] };   // fingers that hold nothing

// What createFirearm and other parts of a stage need, for somebody else than the player. input = what he does: input.press('fire', true)
export function createDouble(stage, { person: options = {}, outside = true } = {}) {
  const { scene } = stage, person = createPerson({ ...options, outside }), held = new Set();
  person.walls.push(...stage.person.walls);
  scene.add(person.hand);
  let worn = null;
  const plain = o => { o?.traverse(m => { m.layers.set(0); if (m.isMesh) m.castShadow = m.receiveShadow = true; }); return o; }, quiet = { volume() {}, play() {} };
  const actor = {
    outside, scene, person, picture: stage.picture, sfx: quiet, uiSounds: quiet, senses: { ears: 0, level: 'off', feel() {}, setLevel() {} }, data: {},
    input: { wheel: 0, down: action => held.has(action), press(action, on) { if (on) held.add(action); else held.delete(action); }, clear() { held.clear(); } },
    loop: { get speed() { return stage.loop.speed; }, set speed(v) {} },   // the time belongs to the player
    get worn() { return worn; },
    hold(object, pose) { person.hold(object, pose); return plain(object); },
    wear(object) { if (worn !== object) worn?.removeFromParent(); worn = object; if (object) person.hand.add(object); return plain(object); }
  };
  return actor;
}

export async function createFigure(actor, { model, parts, tint = {}, scale = 1, own = false }) {
  const { scene, person } = actor, [body, inside] = await Promise.all([loadModel(model), loadModel(parts)]), puppets = createPuppets(scene, inside, { most: 1, solids: person.walls, onThud: (one, part, speed, at) => figure.onThud?.(part, speed, at) });
  for (const o of puppets.sheets) o.visible = false;
  const one = puppets.add({}), bones = {}, painted = new Map(), m = new THREE.Matrix4(), v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), flat = new THREE.Quaternion();
  one.scale = scale;
  body.root.traverse(o => {
    if (o.isBone) bones[o.name] = o;
    if (!o.isSkinnedMesh) return;
    o.frustumCulled = false; o.material = o.material.clone();
    if (own) { o.layers.set(SHADE); o.castShadow = true; }
    painted.set(o.name, o.material);
  });
  scene.add(body.root);
  const reach = { R: { elbow: new THREE.Vector3(), wrist: new THREE.Vector3(), palm: new THREE.Vector3() }, L: { elbow: new THREE.Vector3(), wrist: new THREE.Vector3(), palm: new THREE.Vector3() } };
  const posture = { eyes: new THREE.Vector3(), pitch: 0, lean: 0, crouch: 0, slide: 0, air: false, gait: person.gait, arms: null };
  let limp = false, arms = null;

  const figure = {
    one, body, targets: one.targets,
    onThud: null,                                                    // (part, speed, [x, y, z]) something of him hits the ground
    get limp() { return limp; },
    // The colour of one mesh of the model, multiplied with its picture
    paint(name, color) { const mat = painted.get(name); if (!mat) throw new Error(`The figure has no "${name}", it has: ${[...painted.keys()].join(', ')}`); mat.color.set(color); },
    // The body goes under the eyes of the person and the arms get their shoulders. After the person moved, before the weapon
    pose(dt, worn = arms) {
      arms = worn;
      if (!limp) {
        const { position, yaw, camera } = person, { vx, vz } = person.gait;
        one.position.copy(position); one.yaw = yaw; one.vx = vx; one.vz = vz;
        Object.assign(posture, { pitch: person.pitch, lean: person.lean, crouch: person.crouch, slide: person.slide ?? 0, air: person.airborne, gait: person.gait });
        posture.eyes.copy(camera.position);
        one.posture = posture;
      }
      puppets.update(dt);
      if (!arms || limp || own) return;
      arms.root.updateWorldMatrix(true, false);
      m.copy(arms.root.matrixWorld).invert();
      for (const [s, side] of SIDES) arms[side].shoulder.copy(one.parts['arm_' + s]).applyMatrix4(m);
    },
    // After the weapon: everything where it is drawn
    draw(dt = 0) {
      const { parts: P, turns: Q } = one;
      if (arms) {
        arms.root.updateWorldMatrix(true, false);
        if (limp && !own) lie(dt);
        for (const [s, side] of SIDES) {
          const arm = arms[side], r = reach[s], to = arms.root.matrixWorld;
          r.elbow.copy(arm.joints.elbow).applyMatrix4(to); r.wrist.copy(arm.joints.wrist).applyMatrix4(to);
          r.palm.set(0, 0, -0.1).applyQuaternion(arm.turn).add(arm.joints.wrist).applyMatrix4(to);
        }
        if (!limp) posture.arms = reach;
      }
      for (const name in bones) {
        const b = bones[name];
        b.position.copy(P[name]).setY(P[name].y - one.sunk); b.quaternion.copy(Q[name]); b.scale.setScalar(one.scale);
        const s = name.startsWith('arm_') && !limp && arms ? reach[name[4]] : null;
        if (s) {   // where the arm really is in this frame
          Y.subVectors(P[name], s.elbow).normalize(); Z.set(0, 0, 1).applyQuaternion(Q[name]);
          Z.addScaledVector(Y, -Z.dot(Y)).normalize();
          b.quaternion.setFromRotationMatrix(m.makeBasis(X.crossVectors(Y, Z), Y, Z));
        }
      }
      body.root.updateMatrixWorld(true);
    },
    hit(part, way, power) { one.hit(part, way, power); },
    fall(how) { if (limp) return; limp = true; one.fall(how); },
    // On his feet again, where the person is now
    rise() {
      limp = false;
      const { x, z } = person.position;
      one.reset({ x, z, yaw: person.yaw, scale });
      posture.arms = null;
    },
    show(on) { body.root.visible = on; if (own) actor.picture.shade = on; else person.hand.visible = on; }
  };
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
  for (const [name, color] of Object.entries(tint)) figure.paint(name, color);
  if (own) figure.show(true);
  return figure;
}

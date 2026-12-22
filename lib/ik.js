// The arm [upper arm, forearm, palm] reaches so that the palm holds the weapon's handle at y = at
import * as THREE from 'three';

const V = () => new THREE.Vector3();
const world = o => o.getWorldQuaternion(new THREE.Quaternion());
const basis = (y, z) => {
  const x = V().crossVectors(y, z).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, V().crossVectors(x, y)));
};

export function reach([upper, fore, hand], palm, handle, at) {
  const torso = upper.parent;
  torso.updateWorldMatrix(true, true);
  handle.updateWorldMatrix(true, false);
  const side = Math.sign(upper.position.x) || 1, scale = torso.getWorldScale(V()).x;
  const shoulder = upper.getWorldPosition(V()), grip = handle.localToWorld(V().set(0, at, 0));
  // Palm: thumb towards the weapon's head, wrist towards the shoulder
  const axis = V().set(0, 1, 0).transformDirection(handle.matrixWorld);
  const up = V().subVectors(shoulder, grip);
  up.addScaledVector(axis, -up.dot(axis)).normalize();
  const handQ = basis(up, axis);
  const wrist = V().set(...palm).multiplyScalar(-scale).applyQuaternion(handQ).add(grip);

  const a = fore.position.length() * scale, b = hand.position.length() * scale;
  const dir = V().subVectors(wrist, shoulder), full = dir.length();
  const weight = THREE.MathUtils.clamp((1.3 - full / (a + b)) / 0.2, 0, 1);   // does not reach for a weapon that is too far
  if (!weight) return;
  const d = Math.min(full, (a + b) * 0.998);
  dir.normalize();
  const along = (a * a - b * b + d * d) / (2 * d), out = Math.sqrt(Math.max(0, a * a - along * along));
  const pole = V().set(side, -0.7, -0.5).transformDirection(torso.matrixWorld);   // elbow out and down
  pole.addScaledVector(dir, -pole.dot(dir)).normalize();
  const elbow = shoulder.clone().addScaledVector(dir, along).addScaledVector(pole, out);
  const end = shoulder.clone().addScaledVector(dir, d);
  const bend = pole.clone().negate();
  const segment = (from, to) => basis(V().subVectors(from, to).normalize(), bend);

  let parent = world(torso);
  for (const [bone, q] of [[upper, segment(shoulder, elbow)], [fore, segment(elbow, end)], [hand, handQ]]) {
    bone.quaternion.slerp(parent.clone().invert().multiply(q), weight);
    parent.multiply(bone.quaternion);
  }
}

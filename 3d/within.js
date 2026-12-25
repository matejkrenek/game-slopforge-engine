// Parts that are inside of a closed thing are not drawn: the magazine of a pistol alone would be forty things to draw, and nobody sees the rounds in it.
//   const inside = keepWithin(scene, root, { mag_spring: [0, 4.2], striker: [2.4, 9] }, { nodes, open: () => 0, far: true });
// Numbers come from tools/within.mjs: the most mm² of a part that can be seen from anywhere, while the thing is closed and while its slide moves. 0 = not drawn at all then. The others are seen through some slot, so they are left out only
// where that would be less than half of a point of the picture. open() = 0 closed, 1 the slide moves, more = everything is drawn. far = false: it is held right in front of the eyes, only those with 0 are left out
// picture.render() asks for it: leaveOut() before a picture and bringBack() after it, so nothing else ever meets a thing without its parts
import * as THREE from 'three';

const LEAST = 0.5, REACH = 0.3;   // points of the picture, m from the middle of the thing to its end
const at = new THREE.Vector3(), eye = new THREE.Vector3();

export function keepWithin(scene, root, sizes, { nodes, open, far = false }) {
  const names = new Map(Object.entries(nodes).map(([name, o]) => [o, name])), list = [];
  root.traverse(o => {
    if (!o.isMesh) return;
    let part = o;
    while (part && !names.has(part)) part = part.parent;
    const mm = sizes[names.get(part)];
    if (mm) list.push([o, mm]);
  });
  const one = { root, list, open, far };
  (scene.userData.within ??= new Set()).add(one);
  return one;
}

const out = [], masks = [], drawn = new WeakSet();
const leave = object => { out.push(object); masks.push(object.layers.mask); object.layers.mask = 0; };
// Marks, cases and particles wait in the scene with nothing in them, and three.js would still set the whole material for each. It is drawn once, so that everything of it is on the graphics card
export function leaveEmpty(object) {
  if (object.isInstancedMesh ? object.count : !object.geometry.isInstancedBufferGeometry || object.geometry.instanceCount) return;
  if (drawn.has(object)) leave(object); else if (object.visible) drawn.add(object);
}
// lines = how many the picture has
export function leaveOut(scene, camera, lines) {
  for (const { root, list, open, far } of scene.userData.within ?? []) {
    let top = root;
    while (top.parent && top.visible) top = top.parent;
    const n = top === scene ? open() : 2;
    if (n > 1) continue;
    let most = 0;
    if (far) {
      const away = Math.max(0.1, at.setFromMatrixPosition(root.matrixWorld).distanceTo(eye.setFromMatrixPosition(camera.matrixWorld)) - REACH), points = camera.projectionMatrix.elements[5] * lines / 2 / (away * 1000);   // of one mm
      most = LEAST / points ** 2;
    }
    for (const [object, mm] of list) if (mm[n] <= most) leave(object);
  }
}
export function bringBack() {
  for (let i = 0; i < out.length; i++) out[i].layers.mask = masks[i];
  out.length = masks.length = 0;
}

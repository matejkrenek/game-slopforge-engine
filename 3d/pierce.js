// Where a line goes into clothes as they are bent right now, to a millimetre: for the own body of the player, whose stiff parts for bullets are thinner than what is seen and leave gaps in the joints. For one shot, not for every frame.
//   const pierce = createPierce(() => meshes, { but: /names of bones whose cloth does not count/ }); pierce.ready(geometry) for new clothes; pierce.moved() after every move of the bones; pierce.find(from, way, far) = { point, normal, distance, bone: name of the bone that holds the cloth there } or null
// Skinned meshes only, their bones have to be where they were drawn. Cloth is asked in patches, so a question takes a small part of a ms
import * as THREE from 'three';
import { later } from './surfaces.js';

const CELL = 0.09, SPARE = 1.5;   // m a patch of cloth is large, how much larger it can get when it is bent

// Triangles that lie together: { corners, middle: the corner nearest to the middle, far: m from it to the furthest one }
const patches = new WeakMap();
function patchesOf(geometry) { if (!patches.has(geometry)) for (const _ of cut(geometry)); return patches.get(geometry); }
function* cut(geometry) {
  const { index, attributes: { position: P, skinIndex } } = geometry, cells = new Map(), list = [], p = new THREE.Vector3(), o = new THREE.Vector3();
  for (let t = 0; t < (index ?? P).count; t += 3) {
    if (t % 3000 === 0) yield;
    const [a, b, c] = [0, 1, 2].map(n => index ? index.getX(t + n) : t + n), key = [P.getX(a), P.getY(a), P.getZ(a)].map(x => Math.floor(x / CELL)).join() + ',' + skinIndex.getX(a);   // legs that touch are two patches
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(a, b, c);
  }
  for (const corners of cells.values()) {
    yield;
    const sum = corners.reduce((s, i) => s.add(p.fromBufferAttribute(P, i)), new THREE.Vector3()).divideScalar(corners.length), away = i => p.fromBufferAttribute(P, i).distanceTo(sum), middle = corners.reduce((a, b) => away(b) < away(a) ? b : a);
    o.fromBufferAttribute(P, middle);
    list.push({ corners: Uint32Array.from(corners), middle, far: Math.sqrt(corners.reduce((d, i) => Math.max(d, p.fromBufferAttribute(P, i).distanceToSquared(o)), 0)) * SPARE + 0.005 });
  }
  patches.set(geometry, list);
}

export function createPierce(meshes, { but = null } = {}) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  const kept = new WeakMap();   // geometry: places of its corners in the world and after which move they were computed, the same seen along the line and in which question
  let turn = 0, move = 1;

  const find = (from, way, far) => {
    let best = null;
    right.set(...Math.abs(way.y) < 0.9 ? [0, 1, 0] : [1, 0, 0]).cross(way).normalize(); up.crossVectors(way, right);
    turn++;
    for (const mesh of meshes()) {
      const { geometry, skeleton, bindMatrix } = mesh, { attributes: { position: P, skinIndex, skinWeight } } = geometry;
      const matrices = skeleton.bones.map((bone, i) => new THREE.Matrix4().multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[i]).multiply(bindMatrix).elements);
      let k = kept.get(geometry);
      if (!k) kept.set(geometry, k = { seen: new Float32Array(P.count * 3), asked: new Uint32Array(P.count), world: new Float32Array(P.count * 3), made: new Uint32Array(P.count) });
      const { seen, asked, world, made } = k;
      // x and y aside of the line, z along it
      const place = i => {
        const o = i * 3;
        if (asked[i] === turn) return o;
        asked[i] = turn;
        if (made[i] !== move) { made[i] = move; bend(i, o); }
        const X = world[o] - from.x, Y = world[o + 1] - from.y, Z = world[o + 2] - from.z;
        seen[o] = X * right.x + Y * right.y + Z * right.z; seen[o + 1] = X * up.x + Y * up.y + Z * up.z; seen[o + 2] = X * way.x + Y * way.y + Z * way.z;
        return o;
      };
      function bend(i, o) {
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
        let X = 0, Y = 0, Z = 0;
        for (let n = 0; n < 4; n++) {
          const w = skinWeight.getComponent(i, n);
          if (!w) continue;
          const e = matrices[skinIndex.getComponent(i, n)];
          X += w * (e[0] * x + e[4] * y + e[8] * z + e[12]); Y += w * (e[1] * x + e[5] * y + e[9] * z + e[13]); Z += w * (e[2] * x + e[6] * y + e[10] * z + e[14]);
        }
        world[o] = X; world[o + 1] = Y; world[o + 2] = Z;
      }
      const scale = skeleton.bones[0].matrixWorld.getMaxScaleOnAxis() * bindMatrix.getMaxScaleOnAxis() * new THREE.Vector3().setFromMatrixColumn(skeleton.boneInverses[0], 0).length();
      for (const { corners, middle, far: wide } of patchesOf(geometry)) {
        const M = place(middle), R = wide * scale;
        if (seen[M] * seen[M] + seen[M + 1] * seen[M + 1] > R * R || seen[M + 2] < -R || seen[M + 2] > (best?.distance ?? far) + R) continue;
        for (let t = 0; t < corners.length; t += 3) ask(corners[t], corners[t + 1], corners[t + 2]);
      }
      function ask(i, j, k) {
        const A = place(i), B = place(j), C = place(k);
        const p = seen[A] * seen[B + 1] - seen[B] * seen[A + 1], q = seen[B] * seen[C + 1] - seen[C] * seen[B + 1], r = seen[C] * seen[A + 1] - seen[A] * seen[C + 1], all = p + q + r;
        if (!all || !(p >= 0 && q >= 0 && r >= 0 || p <= 0 && q <= 0 && r <= 0)) return;
        const d = (q * seen[A + 2] + r * seen[B + 2] + p * seen[C + 2]) / all;
        if (d < 0 || d > (best?.distance ?? far)) return;
        let bone = 0;
        for (let n = 1; n < 4; n++) if (skinWeight.getComponent(i, n) > skinWeight.getComponent(i, bone)) bone = n;
        const { name } = skeleton.bones[skinIndex.getComponent(i, bone)];
        if (but?.test(name)) return;
        const at = (to, o) => to.set(0, 0, 0).addScaledVector(right, seen[o]).addScaledVector(up, seen[o + 1]).addScaledVector(way, seen[o + 2]);
        at(a, A); at(b, B).sub(a); at(c, C).sub(a);
        best = { distance: d, normal: new THREE.Vector3().crossVectors(b, c).normalize(), bone: name };
      }
    }
    if (!best) return null;
    if (best.normal.dot(way) > 0) best.normal.negate();
    best.point = from.clone().addScaledVector(way, best.distance);
    return best;
  };
  // Clothes that were put on are cut into patches ahead, otherwise the first shot would wait for it
  return { find, moved() { move++; }, ready(geometry) { later(function* () { if (!patches.has(geometry)) yield* cut(geometry); }()); } };
}

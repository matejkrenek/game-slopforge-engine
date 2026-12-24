// Marks that stay on surfaces: holes in paper, pits in rubber, concrete, wood and metal, drawn in code. They can be counted.
//   const marks = createMarks('paper'); target.add(marks.mesh); marks.add(point, normal);   in the coordinates of what they are on
import * as THREE from 'three';
import { later, rough } from './surfaces.js';

const KINDS = 4, SIZE = 128, textures = new Map();
const soft = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
// size = how many times the picture is larger than the bullet. pixel(r = distance from the middle in radii of the bullet, noise around it, fine noise) gives [r, g, b, opacity]
export const MARKS3D = {
  paper: { size: 3, rough: 0.95, pixel(r, n, f) {   // a dark hole, its grey wiped edge and torn fibres
    const edge = 0.86 + (n - 0.5) * 0.35, hole = soft(edge + 0.05, edge - 0.04, r), wipe = soft(edge + 0.5, edge + 0.1, r), torn = soft(1.55 + n * 0.9, 1.0, r) * soft(0.45, 0.7, f);
    const c = hole > 0.5 ? 0.02 : 0.2 + 0.55 * soft(edge + 0.1, edge + 0.55, r);
    return [c, c * 0.98, c * 0.94, Math.max(hole, wipe * 0.75, torn * 0.7)];
  } },
  snow: { size: 6.5, rough: 1, pixel(r, n, f) {   // a soft hole, blue inside, with a thrown out edge
    const hole = soft(2.3 + n * 1.2, 0.4, r), edge = soft(5 + n, 2.6, r) * (1 - hole), c = 0.97 - hole * 0.42 - (1 - f) * 0.05;
    return [c * (1 - hole * 0.14), c * (1 - hole * 0.05), c, Math.max(hole, edge * 0.45)];
  } },
  rubber: { size: 3.4, rough: 1, pixel(r, n, f) { const hole = soft(0.75 + n * 0.3, 0.3, r), torn = soft(1.7 + n * 0.8, 0.8, r); return [0.03 + 0.1 * torn * f * (1 - hole), 0.03 + 0.1 * torn * f * (1 - hole), 0.032 + 0.1 * torn * f * (1 - hole), Math.max(hole, torn * 0.8)]; } },
  concrete: { size: 7, rough: 1, pixel(r, n, f) { const pit = soft(1.6 + n * 1.6, 0.5, r), dust = soft(3.4, 1, r + n); const c = 0.62 + 0.25 * f - pit * 0.4 * soft(1.6, 0, r); return [c, c * 0.98, c * 0.95, Math.max(pit, dust * 0.35)]; } },
  sand: { size: 7, rough: 1, pixel(r, n, f) { const pit = soft(2.6 + n, 0.3, r), rim = soft(4.2 + n * 1.6, 2.4, r); const c = 0.72 + 0.12 * f - pit * 0.34; return [c, c * 0.8, c * 0.56, Math.max(pit * 0.85, rim * 0.4)]; } },   // a small crater that fell in
  clay: { size: 8, rough: 1, pixel(r, n, f) { const hole = soft(1.0, 0.5, r), pit = soft(2.4 + n * 2.4, 1.2, r), dust = soft(4, 1.4, r + n); const c = 0.6 + 0.16 * f - hole * 0.42; return [c, c * 0.78, c * 0.58, Math.max(pit, dust * 0.35)]; } },
  cloth: { size: 2.6, rough: 1, pixel(r, n, f) { const hole = soft(1.0 + n * 0.25, 0.8, r), torn = soft(1.7 + n * 0.6, 1, r) * soft(0.4, 0.7, f); return [0.05, 0.04, 0.035, Math.max(hole, torn * 0.5)]; } },
  wood: { size: 4.5, rough: 0.9, pixel(r, n, f) { const hole = soft(0.95 + n * 0.2, 0.7, r), torn = soft(1.4 + n * 1.6, 1, r); return hole > 0.5 ? [0.03, 0.02, 0.015, 1] : [0.62 + f * 0.15, 0.47 + f * 0.12, 0.3 + f * 0.1, torn * 0.9]; } },
  plastic: { size: 4, rough: 0.8, pixel(r, n, f) {   // a dark hole, its edge pushed in and white from the strain
    const hole = soft(1.0 + n * 0.15, 0.8, r), white = soft(2.0 + n * 1.2, 0.9, r) * soft(0.25, 0.6, f);
    const c = hole > 0.5 ? 0.015 : 0.78;
    return [c, c * 0.95, c * 0.85, Math.max(hole, white * 0.7)];
  } },
  metal: { size: 5, rough: 0.35, metal: 1, pixel(r, n, f) { const pit = soft(1.3, 0.6, r), ring = soft(2.2 + n, 1.2, r); const c = 0.75 - pit * 0.45; return [c, c, c * 0.98, Math.max(pit, ring * 0.7)]; } }
};
function textureOf(kind) {
  if (textures.has(kind)) return textures.get(kind);
  const { size, pixel } = MARKS3D[kind], data = new Uint8Array(SIZE * KINDS * SIZE * 4), around = rough('hole-' + kind, 9, 9, 3), fine = rough('fibre-' + kind, 20, 20, 2);
  const t = new THREE.DataTexture(data, SIZE * KINDS, SIZE);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  // Transparent until it is done, it takes a moment
  later(function* () {
    for (let j = 0; j < SIZE; j++) {
      for (let i = 0; i < SIZE * KINDS; i++) {
        const cell = Math.floor(i / SIZE), x = ((i % SIZE + 0.5) / SIZE * 2 - 1) * size, y = ((j + 0.5) / SIZE * 2 - 1) * size, r = Math.hypot(x, y), u = Math.atan2(y, x) / (Math.PI * 2) + 0.5;
        const c = pixel(r, around(u, 0.1 + cell * 0.23), fine(i / SIZE / KINDS, j / SIZE)), fade = soft(size, size * 0.85, r);
        for (let k = 0; k < 4; k++) data[(j * SIZE * KINDS + i) * 4 + k] = Math.max(0, Math.min(1, c[k] * (k === 3 ? fade : 1))) * 255;
      }
      yield;
    }
    t.needsUpdate = true;
  }());
  textures.set(kind, t);
  return t;
}

// radius = of the bullet in metres, most = the oldest one is replaced when there are more
export function createMarks(kind = 'concrete', { radius = 0.0045, most = 300 } = {}) {
  const look = MARKS3D[kind] ?? MARKS3D.concrete, geo = new THREE.PlaneGeometry(1, 1), cell = new THREE.InstancedBufferAttribute(new Float32Array(most), 1);
  geo.setAttribute('cell', cell);
  const material = new THREE.MeshStandardMaterial({ map: textureOf(MARKS3D[kind] ? kind : 'concrete'), transparent: true, depthWrite: false, roughness: look.rough, metalness: look.metal ?? 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  material.onBeforeCompile = s => { s.vertexShader = 'attribute float cell;\n' + s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = vec2((vMapUv.x + cell) / ${KINDS}.0, vMapUv.y);`); };
  material.customProgramCacheKey = () => 'marks';
  const mesh = new THREE.InstancedMesh(geo, material, most), list = [], o = new THREE.Object3D(), to = new THREE.Vector3();
  mesh.count = 0; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.raycast = () => {}; mesh.renderOrder = 1;
  let next = 0;
  return {
    mesh, list,
    get count() { return list.length; },
    add(point, normal, data = {}) {
      const i = next++ % most;
      o.position.copy(point).addScaledVector(normal, 0.0004);
      o.up.set(0, 1, 0);
      if (Math.abs(normal.y) > 0.9) o.up.set(0, 0, 1);
      o.lookAt(to.copy(o.position).add(normal));
      o.rotateZ(Math.random() * 6.28);
      o.scale.setScalar(radius * look.size * 2 * (0.95 + Math.random() * 0.1));
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      cell.setX(i, Math.floor(Math.random() * KINDS));
      cell.needsUpdate = mesh.instanceMatrix.needsUpdate = true;
      mesh.count = Math.min(next, most);
      list.push({ x: point.x, y: point.y, z: point.z, ...data });
      if (list.length > most) list.shift();
    },
    clear() { list.length = 0; next = 0; mesh.count = 0; }
  };
}

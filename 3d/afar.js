// Simpler shapes for things that are far. Whoever stands next to a thing sees every edge of it, from across a corridor the same thing is a few hundred pixels and most of its triangles are smaller than one.
//   const afar = createAfar(); for (const _ of afar.add(mesh)) await rest();     in small steps, makes the shapes of one mesh that stands still
//   scene.userData.afar = afar;                                                  picture.js asks it for every picture, shadows keep the whole shape
// Corners that lie together in a cube become one. A cube is used only from where it is smaller than about a pixel, so it changes with the zoom and with the size of the picture too
// Hard edges stay hard: corners that look different (normal, uv, color...) stay apart, only their place is the same, so nothing opens between them
// A mesh of many things counts from its nearest corner, so what stands in one mesh should stand together, see rooms.js. A shape that changes later (`needsUpdate` of its corners) is drawn whole from then on
import * as THREE from 'three';

const CUBES = [0.01, 0.03, 0.09];      // m, sides of the cubes
const PIXELS = 1.2;                    // how large a cube may be in the picture
const LEAST = 300, WORTH = 0.75;       // triangles from which it is tried, the most of the shape before that may stay so that the next one is kept
const PIECE = 1500;                    // corners between two breaths
const { floor, round, hypot, imul, max } = Math, known = new WeakMap();   // shapes of a geometry are made once, also when it stands in more places

export function createAfar() {
  const list = [], at = new THREE.Vector3();
  return {
    get count() { return list.length; },
    *add(mesh) {
      const { geometry } = mesh, { position } = geometry.attributes, version = position.version;
      let shapes = known.get(geometry), most = (geometry.index?.count ?? position.count) / 3;
      if (!shapes) {
        known.set(geometry, shapes = []);
        geometry.addEventListener('dispose', function over() { geometry.removeEventListener('dispose', over); known.delete(geometry); for (const s of shapes) s.shape.dispose(); });
        mesh.updateWorldMatrix(true, false);
        const size = max(1e-6, mesh.matrixWorld.getMaxScaleOnAxis());
        if (most >= LEAST) for (const cube of CUBES) { const shape = yield* simpler(geometry, cube / size), n = shape.index.count / 3; if (n && n < most * WORTH) { shapes.push({ cube, shape }); most = n; } else shape.dispose(); }
      }
      if (shapes.length) list.push({ mesh, geometry, version, box: new THREE.Box3().setFromObject(mesh), shapes });
    },
    // instead(mesh, shape) is called for every one that is far enough. high = of the picture in pixels
    look(camera, high, instead) {
      const near = 2 / (camera.projectionMatrix.elements[5] * high) * PIXELS;   // m a cube may have for every m of distance
      at.setFromMatrixPosition(camera.matrixWorld);
      for (const { mesh, geometry, version, box, shapes } of list) {
        if (!mesh.visible || mesh.geometry !== geometry || geometry.attributes.position.version !== version) continue;
        const most = box.distanceToPoint(at) * near;
        for (let i = shapes.length - 1; i >= 0; i--) if (shapes[i].cube <= most) { instead(mesh, shapes[i].shape); break; }
      }
    }
  };
}

// The same shape with all corners in a cube at one place. Triangles that become a line are left out
export function* simpler(geometry, cube) {
  const { index, attributes } = geometry, { position } = attributes, names = Object.keys(attributes).filter(n => n !== 'position'), count = position.count, corners = index ? index.count : count;
  const cells = new Map(), looks = new Map(), sums = [], best = [], far = [], cellOf = new Uint32Array(count), lookOf = new Uint32Array(count), first = [], cellOfLook = [];
  for (let i = 0; i < count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i), key = (floor(x / cube) + 65536) * 131072 * 65536 + (floor(z / cube) + 65536) * 65536 + (floor(y / cube) & 65535);
    let c = cells.get(key);
    if (c === undefined) { cells.set(key, c = best.length); best.push(-1); far.push(Infinity); sums.push(0, 0, 0, 0); }
    cellOf[i] = c;
    sums[c * 4] += x; sums[c * 4 + 1] += y; sums[c * 4 + 2] += z; sums[c * 4 + 3]++;
    let h = 0;
    for (const name of names) { const a = attributes[name], fine = name === 'normal' ? 1.5 : name === 'uv' ? 0.7 / cube : 12; for (let s = 0; s < a.itemSize; s++) h = imul(h ^ round(a.getComponent(i, s) * fine), 0x5bd1e995) ^ (h >>> 13); }
    const look = c * 4294967296 + (h >>> 0);
    let l = looks.get(look);
    if (l === undefined) { looks.set(look, l = first.length); first.push(i); cellOfLook.push(c); }
    lookOf[i] = l;
    if (i % PIECE === PIECE - 1) yield;
  }
  for (let i = 0; i < count; i++) {
    const c = cellOf[i], n = sums[c * 4 + 3], d = hypot(position.getX(i) - sums[c * 4] / n, position.getY(i) - sums[c * 4 + 1] / n, position.getZ(i) - sums[c * 4 + 2] / n);
    if (d < far[c]) { far[c] = d; best[c] = i; }
    if (i % PIECE === PIECE - 1) yield;
  }
  const place = new Int32Array(first.length).fill(-1), order = [], list = [];
  for (let t = 0; t < corners; t += 3) {
    const [a, b, c] = index ? [index.getX(t), index.getX(t + 1), index.getX(t + 2)] : [t, t + 1, t + 2];
    if (cellOf[a] !== cellOf[b] && cellOf[b] !== cellOf[c] && cellOf[a] !== cellOf[c]) for (const i of [a, b, c]) { const l = lookOf[i]; if (place[l] < 0) { place[l] = order.length; order.push(l); } list.push(place[l]); }
    if (t % (3 * PIECE) === 3 * (PIECE - 1)) yield;
  }
  const shape = new THREE.BufferGeometry();
  for (const name of ['position', ...names]) {
    const from = attributes[name], { itemSize } = from, to = new THREE.BufferAttribute(new from.array.constructor(order.length * itemSize), itemSize, from.normalized);
    order.forEach((l, n) => { const i = name === 'position' ? best[cellOfLook[l]] : first[l]; for (let s = 0; s < itemSize; s++) to.array[n * itemSize + s] = from.array[i * itemSize + s]; });
    shape.setAttribute(name, to);
  }
  shape.setIndex(new THREE.BufferAttribute(order.length < 65536 ? new Uint16Array(list) : new Uint32Array(list), 1));
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  shape.boundingSphere = geometry.boundingSphere; shape.boundingBox = geometry.boundingBox;
  return shape;
}

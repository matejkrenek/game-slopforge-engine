// A rougher shape of a thing for shadow maps only. A shadow map has a pixel of 1 to 4 cm, a hand has triangles of 2 mm: most of the work of the graphics card would be triangles that hit no pixel at all.
//   for (const _ of roughen(mesh)) ...;         makes it, in small steps, once for every geometry. picture.compile() does it for everything that casts
//   const shape = coarse(mesh, pixel);          pixel = how large one of the map is on it, m. null when there is none, or when it would not help
// Corners that lie together in a cube no larger than that pixel become one of them, so every corner stays on the real surface, bends with its own bones and nothing opens between triangles.
// It has buffers of its own with only what a shadow needs, corners in the order they are used in
import * as THREE from 'three';

const CUBES = [0.006, 0.012];          // m, the side of the cube, from the finest shape
const LEAST = 1500, WORTH = 0.6;       // triangles from which it is tried, the most of them that may stay so that it is used
const PIECE = 1500;                    // corners or triangles between two breaths
const known = new WeakMap();

export function* roughen(mesh) {
  const { geometry } = mesh, { position, skinIndex, skinWeight } = geometry?.attributes ?? {};
  if (!position || known.has(geometry)) return;
  const many = (geometry.index?.count ?? position.count) / 3, whole = !geometry.drawRange.start && geometry.drawRange.count === Infinity;
  if (many < LEAST || !whole || mesh.isInstancedMesh || Array.isArray(mesh.material) || geometry.morphAttributes.position || !!skinIndex !== !!mesh.isSkinnedMesh) return;
  const k = { version: position.version, shapes: [] };
  known.set(geometry, k);
  geometry.addEventListener('dispose', function over() { geometry.removeEventListener('dispose', over); for (const shape of k.shapes) shape?.dispose(); known.delete(geometry); });
  mesh.updateWorldMatrix(true, false);
  const size = Math.max(1e-6, mesh.matrixWorld.getMaxScaleOnAxis());
  for (let n = 0; n < CUBES.length; n++) k.shapes[n] = yield* make(geometry, position, skinIndex, skinWeight, CUBES[n] / size);
}

export function coarse({ geometry }, pixel) {
  const k = pixel >= CUBES[0] ? known.get(geometry) : null;
  if (!k || k.version !== geometry.attributes.position.version) return null;   // one that changes its form is drawn as it is
  for (let n = CUBES.length - 1; n >= 0; n--) if (pixel >= CUBES[n] && k.shapes[n]) return k.shapes[n];
  return null;
}

function* make(geometry, position, skinIndex, skinWeight, cube) {
  const { index } = geometry, count = position.count, corners = index ? index.count : count, cells = new Map(), cellOf = new Uint32Array(count);
  const sums = [], best = [], far = [];   // of every cell: [x, y, z, how many], its corner, how far that one is from the middle
  for (let i = 0; i < count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    let bone = 0;
    if (skinIndex) for (let n = 1, most = skinWeight.getX(i); n < 4; n++) { const w = skinWeight.getComponent(i, n); if (w > most) { most = w; bone = n; } }
    // Corners of two fingers that touch each other are kept apart by their bones
    const key = ((Math.floor(x / cube) & 1023) * 1024 + (Math.floor(y / cube) & 1023)) * 1048576 + (Math.floor(z / cube) & 1023) * 1024 + (skinIndex ? skinIndex.getComponent(i, bone) & 1023 : 0);
    let c = cells.get(key);
    if (c === undefined) { cells.set(key, c = best.length); best.push(-1); far.push(Infinity); sums.push(0, 0, 0, 0); }
    cellOf[i] = c;
    sums[c * 4] += x; sums[c * 4 + 1] += y; sums[c * 4 + 2] += z; sums[c * 4 + 3]++;
    if (i % PIECE === PIECE - 1) yield;
  }
  for (let i = 0; i < count; i++) {
    const c = cellOf[i], n = sums[c * 4 + 3], d = Math.hypot(position.getX(i) - sums[c * 4] / n, position.getY(i) - sums[c * 4 + 1] / n, position.getZ(i) - sums[c * 4 + 2] / n);
    if (d < far[c]) { far[c] = d; best[c] = i; }
    if (i % PIECE === PIECE - 1) yield;
  }
  const place = new Int32Array(best.length).fill(-1), order = [], list = [], seen = new Set(), all = best.length;
  for (let t = 0; t < corners; t += 3) {
    const a = cellOf[index ? index.getX(t) : t], b = cellOf[index ? index.getX(t + 1) : t + 1], c = cellOf[index ? index.getX(t + 2) : t + 2];
    if (a !== b && b !== c && a !== c) {
      // The same triangle only once, from whichever corner it begins
      const key = a < b && a < c ? (a * all + b) * all + c : b < c ? (b * all + c) * all + a : (c * all + a) * all + b;
      if (!seen.has(key)) { seen.add(key); for (const n of [a, b, c]) { if (place[n] < 0) { place[n] = order.length; order.push(best[n]); } list.push(place[n]); } }
    }
    if (t % (3 * PIECE) === 3 * (PIECE - 1)) yield;
  }
  if (!list.length || list.length > corners * WORTH) return null;
  const shape = new THREE.BufferGeometry(), take = (from, size, into) => { const to = new into(order.length * size); order.forEach((i, n) => { for (let s = 0; s < size; s++) to[n * size + s] = from.getComponent(i, s); }); return new THREE.BufferAttribute(to, size); };
  shape.setAttribute('position', take(position, 3, Float32Array));
  if (skinIndex) { shape.setAttribute('skinIndex', take(skinIndex, 4, Uint16Array)); shape.setAttribute('skinWeight', take(skinWeight, 4, Float32Array)); }
  shape.setIndex(new THREE.BufferAttribute(order.length < 65536 ? new Uint16Array(list) : new Uint32Array(list), 1));
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  shape.boundingSphere = geometry.boundingSphere; shape.boundingBox = geometry.boundingBox;
  return shape;
}

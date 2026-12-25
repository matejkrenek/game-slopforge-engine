// The same thing with far fewer triangles, for what lies on the ground and stays there: cases, magazines, a weapon somebody dropped. It looks the same from where people stand.
//   const shape = lighter(geometry, cube);        corners that lie together in a cube of that side (m, in the size of the geometry) and look the same way become one. Made once and kept
//   for (const _ of (work = lighten(root, { cube, skip }))) ...;    a whole thing of many meshes: the last value of the generator is a group with one mesh for each material, in the place of root. skip(mesh, inside) = true: it is left out, inside = something larger is all around it
//   dispose(group) when it is not wanted any more, the shapes of lighter() stay
// Corners keep everything they have (normal, tangent, uv, colour), so light and pictures on it do not change
import * as THREE from 'three';

const known = new WeakMap(), PIECE = 700, SMALL = 90;   // corners or triangles between two breaths, triangles that are not worth the work

export function* lightening(geometry, cube) {
  const all = known.get(geometry) ?? new Map();
  known.set(geometry, all);
  if (all.has(cube)) return all.get(cube);
  const { index, attributes } = geometry, { position, normal, uv } = attributes, corners = index ? index.count : position.count;
  if (corners / 3 < SMALL || geometry.morphAttributes.position || attributes.skinIndex) { all.set(cube, geometry); return geometry; }
  const cells = new Map(), cellOf = new Uint32Array(position.count), first = [], sums = [], way = x => x < -0.4 ? 0 : x > 0.4 ? 2 : 1;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    // An edge stays sharp because its two sides look elsewhere, and a picture is not pulled over a seam
    const place = `${Math.floor(x / cube)},${Math.floor(y / cube)},${Math.floor(z / cube)}`, key = `${place},${normal ? way(normal.getX(i)) * 9 + way(normal.getY(i)) * 3 + way(normal.getZ(i)) : 0},${uv ? Math.floor(uv.getX(i) * 12) + ',' + Math.floor(uv.getY(i) * 12) : 0}`;
    let c = cells.get(key);
    if (c === undefined) { cells.set(key, c = first.length); first.push(i); sums.push(place); }
    cellOf[i] = c;
    if (i % PIECE === PIECE - 1) yield;
  }
  // All corners of one cube go to the same point, whichever way they look, so nothing opens between them
  const middle = new Map();
  for (let i = 0; i < position.count; i++) {
    const key = sums[cellOf[i]];
    let m = middle.get(key);
    if (!m) middle.set(key, m = [0, 0, 0, 0]);
    m[0] += position.getX(i); m[1] += position.getY(i); m[2] += position.getZ(i); m[3]++;
    if (i % PIECE === PIECE - 1) yield;
  }
  const list = [];
  for (let t = 0; t < corners; t += 3) {
    const [a, b, c] = [0, 1, 2].map(k => cellOf[index ? index.getX(t + k) : t + k]);
    if (sums[a] !== sums[b] && sums[b] !== sums[c] && sums[a] !== sums[c]) list.push(a, b, c);
    if (t % (3 * PIECE) === 3 * (PIECE - 1)) yield;
  }
  if (list.length > corners * 0.8) { all.set(cube, geometry); return geometry; }
  const shape = new THREE.BufferGeometry();
  for (const name in attributes) {
    const from = attributes[name], { itemSize } = from, to = new Float32Array(first.length * itemSize);
    first.forEach((i, n) => { for (let s = 0; s < itemSize; s++) to[n * itemSize + s] = from.getComponent(i, s); });
    shape.setAttribute(name, new THREE.BufferAttribute(to, itemSize));
  }
  first.forEach((_, n) => { const m = middle.get(sums[n]); shape.attributes.position.setXYZ(n, m[0] / m[3], m[1] / m[3], m[2] / m[3]); });
  shape.setIndex(first.length < 65536 ? new THREE.BufferAttribute(new Uint16Array(list), 1) : new THREE.BufferAttribute(new Uint32Array(list), 1));
  all.set(cube, shape);
  return shape;
}
export function lighter(geometry, cube) { const work = lightening(geometry, cube); for (;;) { const { done, value } = work.next(); if (done) return value; } }

export function* lighten(root, { cube = 0.0015, skip = () => false } = {}) {
  root.updateWorldMatrix(true, true);
  const back = root.matrixWorld.clone().invert(), meshes = [], kinds = new Map(), turn = new THREE.Matrix3(), v = new THREE.Vector3(), size = new THREE.Vector3();
  const look = o => {
    if (!o.visible) return;
    if (o.isMesh && !Array.isArray(o.material)) {
      const { geometry } = o, matrix = new THREE.Matrix4().multiplyMatrices(back, o.matrixWorld);
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const box = geometry.boundingBox.clone().applyMatrix4(matrix), { x, y, z } = box.getSize(size);
      meshes.push({ mesh: o, matrix, box, large: x * y * z });
    }
    o.children.forEach(look);
  };
  if (root.isMesh) look(root); else root.children.forEach(look);   // the root itself may be hidden just now
  for (const m of meshes) {
    if (skip(m.mesh, meshes.some(o => o !== m && o.large > 2 * m.large && o.box.containsBox(m.box)))) continue;
    const shape = yield* lightening(m.mesh.geometry, cube / m.matrix.getMaxScaleOnAxis()), names = Object.keys(shape.attributes).sort(), key = m.mesh.material.uuid + names;
    if (!kinds.has(key)) kinds.set(key, { material: m.mesh.material, names, parts: [], points: 0, corners: 0 });
    const kind = kinds.get(key);
    kind.parts.push({ shape, matrix: m.matrix }); kind.points += shape.attributes.position.count; kind.corners += shape.index?.count ?? shape.attributes.position.count;
  }
  const group = new THREE.Group();
  for (const { material, names, parts, points, corners } of kinds.values()) {
    const whole = new THREE.BufferGeometry(), index = points < 65536 ? new Uint16Array(corners) : new Uint32Array(corners);
    for (const name of names) { const { itemSize } = parts[0].shape.attributes[name]; whole.setAttribute(name, new THREE.BufferAttribute(new Float32Array(points * itemSize), itemSize)); }
    let from = 0, at = 0;
    for (const { shape, matrix } of parts) {
      const { count } = shape.attributes.position, mirrored = matrix.determinant() < 0;
      turn.getNormalMatrix(matrix);
      for (const name of names) {
        const a = shape.attributes[name], to = whole.attributes[name];
        for (let i = 0; i < count; i++) {
          if (name === 'position') { v.fromBufferAttribute(a, i).applyMatrix4(matrix); to.setXYZ(from + i, v.x, v.y, v.z); }
          else if (name === 'normal') { v.fromBufferAttribute(a, i).applyMatrix3(turn).normalize(); to.setXYZ(from + i, v.x, v.y, v.z); }
          else if (name === 'tangent') { v.fromBufferAttribute(a, i).transformDirection(matrix); to.setXYZW(from + i, v.x, v.y, v.z, a.getW(i)); }
          else for (let s = 0; s < a.itemSize; s++) to.setComponent(from + i, s, a.getComponent(i, s));
        }
      }
      const n = shape.index?.count ?? count;
      for (let i = 0; i < n; i++) { const k = mirrored ? i - i % 3 + 2 - i % 3 : i; index[at + i] = from + (shape.index ? shape.index.getX(k) : k); }
      from += count; at += n;
      yield;
    }
    whole.setIndex(new THREE.BufferAttribute(index, 1));
    const mesh = new THREE.Mesh(whole, material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
export function dispose(group) { group.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); }

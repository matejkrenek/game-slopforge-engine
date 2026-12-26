// Quick answers to what a bullet, a drop of blood or a look meets first on a large mesh. three.js tries every triangle, a merged town has hundreds of thousands of them and one shot then stops the game.
//   quicken(mesh);      raycasting of this mesh gives the same nearest hit, only that one. For geometry that does not change
//   mesh.userData.skips = (triangle) => true for one that is not there any more
// Triangles are sorted into boxes inside of boxes. A box takes 32 bytes, so two of them, always the two that are asked about together, are one line of the processor's memory (64 bytes),
// and corners of triangles that lie beside each other in the world lie beside each other in the memory too
import { Matrix4, Mesh, Ray, BackSide, DoubleSide } from 'three';
import { pace } from './surfaces.js';

const LEAST = 64, LEAF = 4;             // triangles from which it is worth it, the most in one box at the end
const trees = new WeakMap(), slow = Mesh.prototype.raycast, back = new Matrix4(), ray = new Ray(), stack = new Int32Array(128);

// Boxes: min x, y, z, first, max x, y, z, count as 8 numbers of 4 bytes. count 0 = there are two more boxes from `first` on, otherwise so many triangles from `first` on
// A picture of the page can come at every `yield`
function* plant({ index, attributes: { position: P } }) {
  const n = (index ? index.count : P.count) / 3 | 0, corner = index ? i => index.getX(i) : i => i;
  const from = new Float32Array(n * 9), low = new Float32Array(n * 3), high = new Float32Array(n * 3), order = new Uint32Array(n);
  for (let t = 0; t < n; t++) {
    order[t] = t;
    for (let k = 0; k < 3; k++) { const c = corner(t * 3 + k), o = t * 9 + k * 3; from[o] = P.getX(c); from[o + 1] = P.getY(c); from[o + 2] = P.getZ(c); }
    if (!(t % 4096)) yield;
    for (let a = 0; a < 3; a++) { const o = t * 9 + a, x = from[o], y = from[o + 3], z = from[o + 6]; low[t * 3 + a] = Math.min(x, y, z); high[t * 3 + a] = Math.max(x, y, z); }
  }
  // The first pair begins at box 2, so that every pair begins at an even one and lies in one line
  const buffer = new ArrayBuffer(64 * (n + 2)), box = new Float32Array(buffer), whole = new Int32Array(buffer), todo = [0, 0, n];
  let made = 2, done = 0;
  while (todo.length) {
    if (done > 4096) { done = 0; yield; }
    const b = todo.pop(), a = todo.pop(), at = todo.pop() * 8;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    done += b - a;
    const mid = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = a; i < b; i++) {
      const o = order[i] * 3;
      if (low[o] < x0) x0 = low[o]; if (low[o + 1] < y0) y0 = low[o + 1]; if (low[o + 2] < z0) z0 = low[o + 2];
      if (high[o] > x1) x1 = high[o]; if (high[o + 1] > y1) y1 = high[o + 1]; if (high[o + 2] > z1) z1 = high[o + 2];
      for (let k = 0; k < 3; k++) { const m = low[o + k] + high[o + k]; if (m < mid[k]) mid[k] = m; if (m > mid[k + 3]) mid[k + 3] = m; }
    }
    box[at] = x0; box[at + 1] = y0; box[at + 2] = z0; box[at + 4] = x1; box[at + 5] = y1; box[at + 6] = z1;
    if (b - a <= LEAF) { whole[at + 3] = a; whole[at + 7] = b - a; continue; }
    // Cut in the middle of the longest side
    const s = [0, 1, 2].map(k => mid[k + 3] - mid[k]), k = s[0] >= s[1] && s[0] >= s[2] ? 0 : s[1] >= s[2] ? 1 : 2, cut = (mid[k] + mid[k + 3]) / 2;
    let i = a, j = b - 1;
    while (i <= j) { const o = order[i] * 3 + k; if (low[o] + high[o] < cut) i++; else { const t = order[i]; order[i] = order[j]; order[j--] = t; } }
    if (i === a || i === b) i = a + b >> 1;
    whole[at + 3] = made; whole[at + 7] = 0;
    todo.push(made, a, i, made + 1, i, b);
    made += 2;
  }
  yield;
  const corners = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) corners.set(from.subarray(order[i] * 9, order[i] * 9 + 9), i * 9);
  return { box: box.slice(0, made * 8), whole: new Int32Array(buffer.slice(0, made * 32)), corners, order };
}

// The number of the nearest triangle on the way, -1 = none. side: 1 = only those that face the ray, -1 = only those turned away, 0 = all
function nearest({ box, whole, corners, order }, { origin: { x: ox, y: oy, z: oz }, direction: { x: dx, y: dy, z: dz } }, near, far, side, skips = null) {
  const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
  let best = far, found = -1, top = 0;
  const meets = (at, best) => {
    const a = (box[at] - ox) * ix, b = (box[at + 4] - ox) * ix, c = (box[at + 1] - oy) * iy, d = (box[at + 5] - oy) * iy, e = (box[at + 2] - oz) * iz, f = (box[at + 6] - oz) * iz;
    // A way along a side of a box gives NaN, such a box is looked into
    const enter = Math.max(a < b ? a : b, c < d ? c : d, e < f ? e : f), leave = Math.min(a > b ? a : b, c > d ? c : d, e > f ? e : f);
    return leave < 0 || enter > leave * 1.0000004 + 1e-7 || enter > best ? Infinity : enter === enter ? enter : 0;
  };
  if (meets(0, best) === Infinity) return -1;
  stack[top++] = 0;
  while (top) {
    const at = stack[--top] * 8, first = whole[at + 3], count = whole[at + 7];
    if (!count) {
      const a = meets(first * 8, best), b = meets(first * 8 + 8, best);
      // The nearer one is on top
      if (a <= b) { if (b < Infinity) stack[top++] = first + 1; if (a < Infinity) stack[top++] = first; } else { if (a < Infinity) stack[top++] = first; stack[top++] = first + 1; }
      continue;
    }
    for (let i = first, o = first * 9; i < first + count; i++, o += 9) {
      const ax = corners[o], ay = corners[o + 1], az = corners[o + 2], ux = corners[o + 3] - ax, uy = corners[o + 4] - ay, uz = corners[o + 5] - az, vx = corners[o + 6] - ax, vy = corners[o + 7] - ay, vz = corners[o + 8] - az;
      const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx, det = ux * px + uy * py + uz * pz;
      if (det === 0 || det * side < 0) continue;
      const k = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * px + sy * py + sz * pz) * k;
      if (u < -1e-7 || u > 1 + 1e-7) continue;
      const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (dx * qx + dy * qy + dz * qz) * k;
      if (v < -1e-7 || u + v > 1 + 1e-7) continue;
      const t = (vx * qx + vy * qy + vz * qz) * k;
      if (t >= near && t < best && !skips?.(order[i])) { best = t; found = order[i]; }
    }
  }
  return found;
}

// Trees grow in the background, a few ms for every picture of the page. A ray that comes earlier waits for the rest of its own
const growing = new Map();
let grower = null;
function finish(geometry) {
  const work = growing.get(geometry) ?? plant(geometry);
  growing.delete(geometry);
  for (;;) { const { done, value } = work.next(); if (done) { trees.set(geometry, value); return value; } }
}
async function grow() {
  const rest = pace(2);
  while (growing.size) {
    const [geometry, work] = growing.entries().next().value, { done, value } = work.next();
    if (done) { growing.delete(geometry); trees.set(geometry, value); }
    await rest();
  }
  grower = null;
}

function raycast(caster, hits) {
  const { geometry, material, matrixWorld } = this;
  let tree = trees.get(geometry);
  tree ??= finish(geometry);
  back.copy(matrixWorld).invert();
  ray.copy(caster.ray).applyMatrix4(back);
  // How far it is in the space of the mesh, which may be scaled
  const e = back.elements, { x, y, z } = caster.ray.direction, long = Math.hypot(e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, e[2] * x + e[6] * y + e[10] * z);
  const t = nearest(tree, ray, caster.near * long, caster.far * long * 1.000001, material.side === DoubleSide ? 0 : material.side === BackSide ? -1 : 1, this.userData.skips);
  if (t < 0) return;
  // three.js says everything else about that one triangle
  const { start, count } = geometry.drawRange;
  geometry.drawRange.start = t * 3; geometry.drawRange.count = 3;
  slow.call(this, caster, hits);
  geometry.drawRange.start = start; geometry.drawRange.count = count;
}

// Its tree begins to grow now, not at the first hit: it takes about a tenth of a second for a hundred thousand triangles, only once for every geometry
export function quicken(mesh) {
  const { geometry: g } = mesh;
  if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.isInstancedMesh || Array.isArray(mesh.material) || mesh.raycast !== slow || Object.keys(g.morphAttributes).length || (g.index ?? g.attributes.position).count < LEAST * 3 || g.drawRange.count !== Infinity) return mesh;
  if (!trees.has(g) && !growing.has(g)) {
    if (typeof requestAnimationFrame === 'undefined') finish(g);   // no page, no hurry
    else { growing.set(g, plant(g)); grower ??= Promise.resolve().then(grow); }
  }
  mesh.raycast = raycast;
  return mesh;
}

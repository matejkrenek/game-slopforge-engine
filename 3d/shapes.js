// Shapes for realistic scenes. Sizes in metres, uv in metres too, so a surface has the same scale on everything
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Box with rounded edges. Nothing real has perfectly sharp ones, and the light on an edge is what makes it look real. edge 0 = a plain box, enough for walls
const boxes = new Map();   // places have many of the same size and rounding one takes a while, a copy does not
export function box(w, h, d, edge = 0.004, steps = 2) {
  const key = [w, h, d, edge, steps].join();
  if (!boxes.has(key)) boxes.set(key, build(w, h, d, edge, steps));
  return boxes.get(key).clone();
}
function build(w, h, d, edge, steps) {
  const geo = edge ? new RoundedBoxGeometry(w, h, d, steps, edge) : new THREE.BoxGeometry(w, h, d).toNonIndexed();
  const p = geo.attributes.position, uv = geo.attributes.uv, side = p.count / 6;
  for (let i = 0; i < p.count; i++) {
    const s = Math.floor(i / side), x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (s < 2) uv.setXY(i, s ? z : -z, y); else if (s < 4) uv.setXY(i, x, s === 2 ? -z : z); else uv.setXY(i, s === 4 ? x : -x, y);
  }
  geo.clearGroups();
  return new THREE.BufferGeometry().copy(geo);
}
// Turned part, like from a lathe, along Z. profile = [[z, radius], ...]; a corner is sharp but with a small bevel
export function turned(profile, { bevel = 0.0006, seg = 64 } = {}) {
  const points = [];
  profile.forEach(([z, r], i) => {
    const a = profile[i - 1], b = profile[i + 1], toward = q => { const l = Math.hypot(q[0] - z, q[1] - r) || 1, k = Math.min(bevel, l / 2.1) / l; return [z + (q[0] - z) * k, r + (q[1] - r) * k]; };
    if (a && b) points.push(toward(a), toward(b)); else points.push([z, r]);
  });
  // Every flat strip has its own normals: a vertex is doubled where two strips meet
  const position = [], normal = [], uv = [], index = [];
  let along = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const [z0, r0] = points[i], [z1, r1] = points[i + 1], l = Math.hypot(z1 - z0, r1 - r0), nr = (z1 - z0) / l, nz = -(r1 - r0) / l, base = position.length / 3;
    if (!l) continue;
    for (let j = 0; j <= seg; j++) {
      const a = j / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      position.push(c * r0, s * r0, z0, c * r1, s * r1, z1);
      normal.push(c * nr, s * nr, nz, c * nr, s * nr, nz);
      uv.push(a * Math.max(r0, r1), along, a * Math.max(r0, r1), along + l);
      if (j < seg) { const k = base + j * 2; index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    along += l;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  return geo;
}

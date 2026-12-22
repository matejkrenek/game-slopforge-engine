// Shapes shared between models
import * as THREE from 'three';

const { sin, cos, abs, max, PI } = Math;

// A squarer sphere: n = 2 is a sphere, larger n gets close to a box
export function block(n = 3, seg = 32, rows = 24) {
  const geo = new THREE.SphereGeometry(1, seg, rows), p = geo.attributes.position, q = geo.attributes.normal;
  const v = new THREE.Vector3(), pow = (a, e) => Math.sign(a) * abs(a) ** e;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar((abs(v.x) ** n + abs(v.y) ** n + abs(v.z) ** n) ** (-1 / n));
    p.setXYZ(i, v.x, v.y, v.z);
    v.set(pow(v.x, n - 1), pow(v.y, n - 1), pow(v.z, n - 1)).normalize();
    q.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}
// A body pulled through cross-sections top to bottom: [y, half width x, half depth z, offset x, offset z]; n = squareness of the section
export function loft(rings, n = 2.8, seg = 28, steps = 5) {
  rings = rings.map(([y, w, d, x = 0, z = 0]) => [y, w, d, x, z]);
  const at = f => {
    const i = Math.min(Math.floor(f), rings.length - 2), u = f - i;
    const [a, b, c, d] = [-1, 0, 1, 2].map(k => rings[Math.min(rings.length - 1, max(0, i + k))]);
    return b.map((_, k) => {
      const [o, l, r, e] = [a[k], b[k], c[k], d[k]];
      return l + 0.5 * u * (r - o + u * (2 * o - 5 * l + 4 * r - e + u * (3 * (l - r) + e - o)));
    });
  };
  const pos = [], idx = [], rows = (rings.length - 1) * steps;
  const pole = r => pos.push(r[3], r[0], r[4]);
  pole(rings[0]);
  for (let j = 0; j <= rows; j++) {
    const [y, w, d, x, z] = at(j / steps);
    for (let i = 0; i < seg; i++) {
      const a = i / seg * PI * 2, c = cos(a), e = sin(a);
      pos.push(x + w * Math.sign(c) * abs(c) ** (2 / n), y, z + d * Math.sign(e) * abs(e) ** (2 / n));
    }
  }
  pole(rings.at(-1));
  const id = (j, i) => 1 + j * seg + i % seg, last = 1 + (rows + 1) * seg;
  for (let i = 0; i < seg; i++) {
    idx.push(0, id(0, i + 1), id(0, i), last, id(rows, i), id(rows, i + 1));
    for (let j = 0; j < rows; j++) idx.push(id(j, i), id(j, i + 1), id(j + 1, i), id(j, i + 1), id(j + 1, i + 1), id(j + 1, i));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
// Shell: part of an ellipsoid r = [x, y, z] between the angles from and to measured from the top. to may be a function of azimuth (0 = front, PI/2 = +x)
const onDome = ([x, y, z], th, a) => new THREE.Vector3(x * sin(th) * sin(a), y * cos(th), z * sin(th) * cos(a));
const angle = (to, a) => typeof to === 'function' ? to(a) : to;
export function dome(r, to, from = 0, seg = 48, rows = 14) {
  const geo = new THREE.PlaneGeometry(1, 1, seg, rows), p = geo.attributes.position, n = geo.attributes.normal;
  for (let j = 0, i = 0; j <= rows; j++) for (let c = 0; c <= seg; c++, i++) {
    const a = c / seg * PI * 2, v = onDome(r, from + (angle(to, a) - from) * j / rows, a);
    p.setXYZ(i, v.x, v.y, v.z);
    v.set(v.x / r[0] ** 2, v.y / r[1] ** 2, v.z / r[2] ** 2).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}
// A rim along the edge of a shell
export function domeRim(r, to, tube, seg = 64) {
  const pts = Array.from({ length: seg }, (_, i) => { const a = i / seg * PI * 2; return onDome(r, angle(to, a), a); });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), seg * 2, tube, 10, true);
}
// A curved horn: points [x, y, z] from root to tip
export function horn(points, r, seg = 28, sides = 16) {
  const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(path, seg, r, sides), p = geo.attributes.position, v = new THREE.Vector3();
  for (let j = 0; j <= seg; j++) {
    const c = path.getPointAt(j / seg), k = max(0.03, 1 - (j / seg) ** 1.4);
    for (let i = 0; i <= sides; i++) {
      const at = j * (sides + 1) + i;
      v.fromBufferAttribute(p, at).sub(c).multiplyScalar(k).add(c);
      p.setXYZ(at, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

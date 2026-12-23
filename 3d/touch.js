// Fingers on the surface of things: finds how far they can close, and how deep a hand is inside something. For the editor of grips and for tests, not for every frame.
//   const solid = createSolid([object, ...], { space }); const fingers = closeFingers(arm, solid, { at, turn, fingers });
// A thing is solid between its first and last surface across X, computed for each mesh alone. That holds for weapons and their parts and does not mind inner details
import * as THREE from 'three';
import { FINGERS } from './arms.js';

const HELD_BY = /^hand$|\d$/;   // bones of the hand and its fingers
const { floor, ceil, min, max, sqrt } = Math;

// Distance to the surface on a grid, negative inside, in the coordinates of `space`. objects: meshes or groups, invisible ones are left out. cell in metres
export function createSolid(objects, { space, cell = 0.001, margin = 0.02 } = {}) {
  const inverse = new THREE.Matrix4(), lists = [], box = new THREE.Box3(), v = new THREE.Vector3(), m = new THREE.Matrix4();
  if (space) { space.updateWorldMatrix(true, false); inverse.copy(space.matrixWorld).invert(); }
  for (const object of objects) { object.updateWorldMatrix(true, true); object.traverseVisible(o => { if (o.isMesh && !o.userData.fill && !o.userData.ghost && o.geometry.attributes.position) collect(o); }); }
  function collect(o) {
    const { position, skinIndex, skinWeight } = o.geometry.attributes, index = o.geometry.index, n = position.count, points = new Float32Array(n * 3);
    m.multiplyMatrices(inverse, o.matrixWorld);
    if (o.isSkinnedMesh) o.skeleton.update();
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(position, i); if (o.isSkinnedMesh) o.applyBoneTransform(i, v); v.applyMatrix4(m).toArray(points, i * 3); }
    // A bent hand is taken bone by bone, otherwise the room between the fingers would be full
    const bone = i => { let best = 0; for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k; return skinIndex.getComponent(i, best); };
    const groups = new Map();
    for (let t = 0; t < (index ? index.count : n); t += 3) {
      const a = index ? index.getX(t) : t, b = index ? index.getX(t + 1) : t + 1, c = index ? index.getX(t + 2) : t + 2, key = o.isSkinnedMesh ? bone(a) : 0;
      if (o.isSkinnedMesh && !HELD_BY.test(o.skeleton.bones[key].name)) continue;   // sleeves are not in the way
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(a, b, c);
    }
    for (const tri of groups.values()) { lists.push([points, tri]); for (const i of tri) box.expandByPoint(v.fromArray(points, i * 3)); }
  }
  box.expandByScalar(margin);
  const low = box.min, size = box.getSize(new THREE.Vector3()), nx = ceil(size.x / cell), ny = ceil(size.y / cell), nz = ceil(size.z / cell), full = new Uint8Array(nx * ny * nz);
  const first = new Float32Array(ny * nz), last = new Float32Array(ny * nz);
  for (const [p, tri] of lists) {
    first.fill(Infinity); last.fill(-Infinity);
    for (let t = 0; t < tri.length; t += 3) {
      const [a, b, c] = [tri[t] * 3, tri[t + 1] * 3, tri[t + 2] * 3], y = i => (p[i + 1] - low.y) / cell - 0.5, z = i => (p[i + 2] - low.z) / cell - 0.5;
      const ya = y(a), yb = y(b), yc = y(c), za = z(a), zb = z(b), zc = z(c), area = (yb - ya) * (zc - za) - (yc - ya) * (zb - za);
      if (Math.abs(area) < 1e-9) continue;
      for (let j = max(0, ceil(min(ya, yb, yc))); j <= min(ny - 1, floor(max(ya, yb, yc))); j++) for (let k = max(0, ceil(min(za, zb, zc))); k <= min(nz - 1, floor(max(za, zb, zc))); k++) {
        const u = ((yb - j) * (zc - k) - (yc - j) * (zb - k)) / area, w = ((yc - j) * (za - k) - (ya - j) * (zc - k)) / area;
        if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue;
        const x = u * p[a] + w * p[b] + (1 - u - w) * p[c], i = j * nz + k;
        first[i] = min(first[i], x); last[i] = max(last[i], x);
      }
    }
    for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
      const i = j * nz + k;
      if (first[i] > last[i]) continue;
      for (let x = max(0, ceil((first[i] - low.x) / cell - 0.5)); x <= min(nx - 1, floor((last[i] - low.x) / cell - 0.5)); x++) full[(x * ny + j) * nz + k] = 1;
    }
  }
  const outside = spread(full, nx, ny, nz, 1), inside = spread(full, nx, ny, nz, 0), field = new Float32Array(full.length);
  for (let i = 0; i < field.length; i++) field[i] = (outside[i] > 0 ? sqrt(outside[i]) - 0.5 : 0.5 - sqrt(inside[i])) * cell;
  const at = (x, y, z) => field[(x * ny + y) * nz + z];
  const solid = {
    cell,
    distance(p) {
      const x = (p.x - low.x) / cell - 0.5, y = (p.y - low.y) / cell - 0.5, z = (p.z - low.z) / cell - 0.5;
      if (x < 0 || y < 0 || z < 0 || x >= nx - 1 || y >= ny - 1 || z >= nz - 1) return margin;
      const i = floor(x), j = floor(y), k = floor(z), a = x - i, b = y - j, c = z - k;
      let s = 0;
      for (let n = 0; n < 8; n++) s += at(i + (n & 1), j + (n >> 1 & 1), k + (n >> 2)) * (n & 1 ? a : 1 - a) * (n & 2 ? b : 1 - b) * (n & 4 ? c : 1 - c);
      return s;
    }
  };
  return solid;
}
// Squared distance in cells to the nearest cell with `value` (Felzenszwalb, one axis after another)
function spread(full, nx, ny, nz, value) {
  const f = new Float32Array(full.length), size = max(nx, ny, nz), row = new Float32Array(size), hull = new Int32Array(size), edge = new Float32Array(size + 1);
  for (let i = 0; i < f.length; i++) f[i] = full[i] === value ? 0 : 1e6;
  const line = (start, step, n) => {
    for (let i = 0; i < n; i++) row[i] = f[start + i * step];
    let k = 0; hull[0] = 0; edge[0] = -Infinity; edge[1] = Infinity;
    for (let q = 1; q < n; q++) {
      let s;
      while ((s = (row[q] + q * q - row[hull[k]] - hull[k] ** 2) / (2 * (q - hull[k]))) <= edge[k]) k--;
      hull[++k] = q; edge[k] = s; edge[k + 1] = Infinity;
    }
    for (let q = 0, i = 0; q < n; q++) { while (edge[i + 1] < q) i++; f[start + q * step] = (q - hull[i]) ** 2 + row[hull[i]]; }
  };
  for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) line((x * ny + y) * nz, 1, nz);
  for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) line(x * ny * nz + z, nz, ny);
  for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) line(y * nz + z, ny * nz, nx);
  return f;
}

// Points of the glove that belong to each bone, in the coordinates of that bone, thinned out
const SKIN = new WeakMap();
export function skinOf(arm, gap = 0.003) {
  if (SKIN.has(arm)) return SKIN.get(arm);
  const out = {}, taken = new Set(), v = new THREE.Vector3();
  for (const o of arm.meshes) {
    const { position, skinIndex, skinWeight } = o.geometry.attributes;
    for (let i = 0; i < position.count; i++) for (let k = 0; k < 4; k++) if (skinWeight.getComponent(i, k) > 0.6) {
      const b = skinIndex.getComponent(i, k), name = o.skeleton.bones[b].name;
      if (!HELD_BY.test(name)) continue;
      v.fromBufferAttribute(position, i).applyMatrix4(o.bindMatrix);
      const key = name + [v.x, v.y, v.z].map(x => Math.round(x / gap));
      if (taken.has(key)) continue;
      taken.add(key);
      (out[name] ??= []).push(v.clone().applyMatrix4(o.skeleton.boneInverses[b]));
    }
  }
  SKIN.set(arm, out);
  return out;
}
const HAND = new THREE.Matrix4().makeRotationX(-Math.PI / 2), one = new THREE.Vector3(1, 1, 1);
const handMatrix = ({ at, turn }) => new THREE.Matrix4().compose(at, turn, one).multiply(HAND);
// Matrices of the three bones of a finger with given angles
function bonesOf(arm, name, hand, angles) {
  const list = [], q = new THREE.Quaternion();
  let m = hand;
  for (let k = 0; k < 3; k++) list.push(m = m.clone().multiply(new THREE.Matrix4().compose(arm.place(name + (k + 1)), arm.joint(name, k, angles, q), one)));
  return list;
}
const p = new THREE.Vector3();
const nearest = (points, m, solid) => { let d = Infinity; for (const a of points ?? []) d = min(d, solid.distance(p.copy(a).applyMatrix4(m))); return d; };
const fingerDepth = (arm, name, hand, angles, solid, from = 0) => { const skin = skinOf(arm), ms = bonesOf(arm, name, hand, angles); let d = Infinity; for (let k = from; k < 3; k++) d = min(d, nearest(skin[name + (k + 1)], ms[k], solid)); return d; };

// Closes fingers from open until they touch. pose = { at, turn, fingers } in the space of the solid; its spread and roll stay, its curls say how far a joint may go
// press = how deep a glove gives way, open = curls it starts from. Returns new angles of the fingers in `only`
export function closeFingers(arm, solid, pose, { only = FINGERS, press = 0.0008, open = [-25, -10, -10], limit = [75, 85, 60], step = 1 } = {}) {
  const hand = handMatrix(pose), out = {};
  for (const f of only) {
    const [,, , spreadBy = 0, roll = 0] = pose.fingers[f] ?? [], a = [...open, spreadBy, roll], top = f === 'thumb' ? [40, 50, 60] : limit;
    // All joints together until the first one touches, then those behind it go on alone. The tip bends with the middle joint, as it does on a real finger
    const bend = ks => { for (const k of ks) a[k] = min(top[k], a[k] + step * (k === 2 && ks.length > 1 ? 0.45 : 1)); };
    for (const ks of f === 'thumb' ? [[0], [1, 2], [2]] : [[0, 1, 2], [1, 2], [2], [0]]) for (;;) {
      const before = [...a];
      bend(ks);
      if (a.every((v, i) => v === before[i])) break;
      if (fingerDepth(arm, f, hand, a, solid) < -press) { a.splice(0, 5, ...before); break; }
    }
    out[f] = a;
  }
  return out;
}
// Makes a pose sit: nothing goes into the thing, the pads of the fingers and the palm touch it, fingers do not go through each other, and all stays near the pose it started from.
// touch = { bone: how much it should touch, 0 to 1 }, points = [[bone, [x, y, z] in the resting hand, [x, y, z] in the space of the solid, weight]] places that should meet, all in metres
// loose = how far from the start it may go: { at: metres, turn: degrees, curl: degrees, spread: degrees }, fixed = fingers that are left as they are
export function fitHand(arm, solid, pose, { touch = {}, points = [], loose = {}, press = 0.0008, fixed = [], rounds = 60 } = {}) {
  const L = { at: 0.012, turn: 10, curl: 18, spread: 6, ...loose }, skin = skinOf(arm), moved = FINGERS.filter(f => !fixed.includes(f));
  const start = Object.fromEntries(FINGERS.map(f => [f, [0, 1, 2, 3, 4].map(i => pose.fingers[f]?.[i] ?? 0)]));
  // Wrist in mm and degrees, then curls and spread of every finger
  const names = [...[0, 1, 2].map(i => ['at', i]), ...[0, 1, 2].map(i => ['turn', i]), ...moved.flatMap(f => (f === 'thumb' ? [0, 1, 2, 3, 4] : [0, 1, 2, 3]).map(i => [f, i]))];
  const x = names.map(() => 0), sizes = names.map(([n, i]) => n === 'at' ? L.at * 1000 : n === 'turn' ? L.turn : i < 3 ? L.curl : L.spread);
  const pads = Object.fromEntries(Object.entries(skin).map(([b, list]) => [b, list.filter(a => a.z < 0)])), rest = restOf(arm), angles = new THREE.Euler();
  const targets = points.map(([bone, at, to, weight = 1]) => ({ bone, at: new THREE.Vector3(...at).applyMatrix4(rest[bone].clone().invert()), to: new THREE.Vector3(...to), weight }));
  const build = x => {
    const out = { at: pose.at.clone(), turn: pose.turn.clone(), fingers: structuredClone(start) }, e = [0, 0, 0];
    names.forEach(([n, i], k) => { if (n === 'at') out.at.setComponent(i, out.at.getComponent(i) + x[k] / 1000); else if (n === 'turn') e[i] = x[k]; else out.fingers[n][i] += x[k]; });
    out.turn.multiply(new THREE.Quaternion().setFromEuler(angles.set(...e.map(v => v * Math.PI / 180))));
    return out;
  };
  const cost = x => {
    const now = build(x), hand = handMatrix(now), ms = { hand };
    for (const f of FINGERS) bonesOf(arm, f, hand, now.fingers[f]).forEach((m, k) => { ms[f + (k + 1)] = m; });
    let c = 0;
    x.forEach((v, i) => { c += (v / sizes[i]) ** 2 * 0.6; });
    for (const [bone, list] of Object.entries(skin)) for (const a of list) { const d = solid.distance(p.copy(a).applyMatrix4(ms[bone])) + press; if (d < 0) c += (d * 1000) ** 2 * 1.5 - d * 400; }
    for (const [bone, weight] of Object.entries(touch)) { const d = max(0, nearest(pads[bone], ms[bone], solid) + press * 0.5) * 1000; c += d * d * 0.35 * weight; }
    for (const t of targets) c += (p.copy(t.at).applyMatrix4(ms[t.bone]).distanceTo(t.to) * 1000) ** 2 * 0.02 * t.weight;
    for (const f of moved) {
      const a = now.fingers[f];
      for (let k = 0; k < 3; k++) { const top = f === 'thumb' ? 60 : [80, 90, 60][k], low = f === 'thumb' ? -35 : [-35, -12, -12][k]; c += (max(0, a[k] - top) ** 2 + max(0, low - a[k]) ** 2) * 0.05; }
      c += max(0, Math.abs(a[3]) - (f === 'thumb' ? 35 : 13)) ** 2 * 0.15;
      if (f !== 'thumb') c += (a[2] - a[1] * 0.5) ** 2 * 0.0015;   // the last two joints bend together
    }
    // Neighbours lie side by side
    for (let i = 1; i < 4; i++) for (let k = 1; k < 4; k++) for (let n = max(1, k - 1); n <= min(3, k + 1); n++) {
      const gap = between(ms[FINGERS[i] + k], arm, FINGERS[i] + k, ms[FINGERS[i + 1] + n], FINGERS[i + 1] + n) * 1000 - (i === 3 ? 15.5 : 17);
      if (gap < 0) c += gap * gap * 0.3;
    }
    return c;
  };
  let best = cost(x);
  const steps = sizes.map(s => s / 3);
  for (let r = 0; r < rounds && Math.max(...steps.map((s, i) => s / sizes[i])) > 0.004; r++) for (let i = 0; i < x.length; i++) {
    const old = x[i];
    let won = false;
    for (const way of [1, -1]) { x[i] = old + steps[i] * way; const c = cost(x); if (c < best - 1e-7) { best = c; won = true; steps[i] *= way > 0 ? 1.4 : -1.4; break; } }
    if (!won) { x[i] = old; steps[i] *= 0.55; }
  }
  return Object.assign(build(x), { cost: best });
}
// Bones of the resting hand
function restOf(arm) { const hand = HAND, out = { hand }; for (const f of FINGERS) bonesOf(arm, f, hand, null).forEach((m, k) => { out[f + (k + 1)] = m; }); return out; }
// Shortest distance of the axes of two bones, metres
const LENGTHS = new WeakMap(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3(), R = new THREE.Vector3();
function lengthOf(arm, bone) {
  let list = LENGTHS.get(arm);
  if (!list) LENGTHS.set(arm, list = {});
  const next = bone.slice(0, -1) + (+bone.at(-1) + 1);
  return list[bone] ??= arm.bones[next] ? arm.place(next).length() : 0.017;
}
function between(ma, arm, a, mb, b) {
  A.setFromMatrixPosition(ma); C.setFromMatrixPosition(mb);
  B.set(0, lengthOf(arm, a), 0).applyMatrix4(ma).sub(A); D.set(0, lengthOf(arm, b), 0).applyMatrix4(mb).sub(C);
  R.subVectors(A, C);
  const aa = B.dot(B), ee = D.dot(D), f = D.dot(R), c = B.dot(R), bb = B.dot(D), den = aa * ee - bb * bb;
  let s = den > 1e-12 ? min(1, max(0, (bb * f - c * ee) / den)) : 0, t = (bb * s + f) / ee;
  if (t < 0) { t = 0; s = min(1, max(0, -c / aa)); } else if (t > 1) { t = 1; s = min(1, max(0, (bb - c) / aa)); }
  return R.addScaledVector(B, s).addScaledVector(D, -t).length();
}
// How deep each part of the hand is inside, metres, negative = that far from it
export function depthOf(arm, solid, pose) {
  const hand = handMatrix(pose), out = { hand: -nearest(skinOf(arm).hand, hand, solid) };
  for (const f of FINGERS) bonesOf(arm, f, hand, pose.fingers[f]).forEach((m, k) => { out[f + (k + 1)] = -nearest(skinOf(arm)[f + (k + 1)], m, solid); });
  return out;
}

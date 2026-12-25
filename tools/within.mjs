// How much of the inside of a weapon can be seen from anywhere: springs, the striker, rounds in the magazine. 3d/within.js leaves out what cannot be seen.
//   within({ gltf, round, mechanics, off, glass, views, grain }) → { part: [mm² while it is closed, mm² while its slide moves] } of everything that is hardly seen
//   gltf, round = the parsed models of the weapon and of its round, off = nodes that something on the weapon can replace, glass = names of materials that are seen through
//   views = how many directions it is looked at from, for both, grain = m, size of one point
// Everything is drawn without a graphics card and without perspective, for every part the picture with the most of it counts.
import * as THREE from 'three';
import { applyPose, openness, poseOf, record, valuesOf } from '../weapon/index.js';

const READ = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const SHIFTS = new Set(['column', 'pressed']), HARDLY = 80;   // what moves by these depends on how many rounds are left, so it hides nothing, mm² above which a part is not worth the number

// Meshes as { position, index, node, glass }, the nodes are those of the model
function open(gltf, glass) {
  const bin = Buffer.from(gltf.buffers[0].uri.split(',')[1], 'base64'), nodes = gltf.nodes.map(n => {
    const o = new THREE.Object3D(); o.name = n.name;
    if (n.matrix) { new THREE.Matrix4().fromArray(n.matrix).decompose(o.position, o.quaternion, o.scale); return o; }
    if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); if (n.scale) o.scale.fromArray(n.scale);
    return o;
  }), root = new THREE.Object3D(), meshes = [];
  const read = i => { const a = gltf.accessors[i], v = gltf.bufferViews[a.bufferView], n = SIZE[a.type], from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0); if (v.byteStride && v.byteStride !== n * READ[a.componentType].BYTES_PER_ELEMENT) throw Error('woven geometry'); return new READ[a.componentType](bin.buffer.slice(bin.byteOffset + from, bin.byteOffset + from + a.count * n * READ[a.componentType].BYTES_PER_ELEMENT)); };
  gltf.nodes.forEach((n, i) => {
    for (const c of n.children ?? []) nodes[i].add(nodes[c]);
    if (n.mesh !== undefined) for (const p of gltf.meshes[n.mesh].primitives) meshes.push({ position: read(p.attributes.POSITION), index: read(p.indices), node: nodes[i], glass: glass.includes(gltf.materials[p.material]?.name) });
  });
  for (const i of gltf.scenes[gltf.scene ?? 0].nodes) root.add(nodes[i]);
  return { root, meshes, nodes: Object.fromEntries(nodes.map(o => [o.name, o])) };
}

export function within({ gltf, round, mechanics, off = [], glass = [], views = 600, grain = 0.0004 }) {
  const gun = open(gltf, glass), { root, nodes } = gun, meshes = [...gun.meshes];
  const put = (name, into) => { if (!into) { into = nodes[name] = new THREE.Object3D(); into.name = name; root.add(into); } const copy = open(round, []); into.add(copy.root); for (const m of copy.meshes) meshes.push({ ...m, loose: true }); };
  for (const name of Object.keys(nodes)) if (/^(mag|load)_round_/.test(name)) put(name, nodes[name]);
  if (!mechanics.cylinder) { put('round_chamber'); put('round_feed'); }
  if (mechanics.magazine.tube) put('round_load');
  const names = new Set(Object.keys(nodes)), above = o => { const all = []; for (; o; o = o.parent) if (nodes[o.name] === o) all.push(o.name); return all; };
  const loose = new Set([...off, ...mechanics.moves.filter(m => SHIFTS.has(m.by)).map(m => m.part)]), can = [];
  for (const m of meshes) { const all = above(m.node); m.part = all[0]; m.loose ||= m.glass || all.some(n => loose.has(n)); can.push(m.part); }

  // Everything that can be told apart in a closed weapon and in one whose slide moves: the first, the least and the most of every number, and the slide on its way
  const states = [new Map(), new Map()], ends = [{}, {}], sizes = {};
  for (const demo of mechanics.demos) for (const s of record(mechanics, demo).frames) {
    const n = openness(mechanics, s);
    if (n > 1) continue;
    const v = valuesOf(mechanics, s), keep = states[n];
    for (const k in v) { const e = ends[n][k] ??= {}; if (!(v[k] >= e.low)) { e.low = v[k]; keep.set(k + ' low', s); } if (!(v[k] <= e.high)) { e.high = v[k]; keep.set(k + ' high', s); } }
    if (n) keep.set('slide ' + Math.floor(v.slide / 8), s);
  }
  for (const part of can) sizes[part] = [0, 0];
  const to = new THREE.Matrix4(), turn = new THREE.Matrix4();
  for (const open of [0, 1]) {
    const poses = [...new Set(states[open].values())];
    for (const [n, s] of poses.entries()) {
      applyPose(nodes, poseOf(mechanics, s)); root.updateMatrixWorld(true);
      const shown = meshes.filter(m => { for (let o = m.node; o; o = o.parent) if (!o.visible) return false; return true; });
      for (const m of shown) { m.at = new Float32Array(m.position.length); const e = m.node.matrixWorld.elements, p = m.position; for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) m.at[i + k] = e[k] * p[i] + e[4 + k] * p[i + 1] + e[8 + k] * p[i + 2] + e[12 + k]; m.out = new Float32Array(m.position.length); }
      const each = Math.ceil(views / poses.length);
      for (let i = 0; i < each; i++) {
        // Points of a spiral over the whole ball, other ones in every state
        const y = 1 - 2 * (i + (n + 0.5) / poses.length) / each, a = (i + n / poses.length) * 2.399963, r = Math.sqrt(1 - y * y);
        turn.lookAt(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), new THREE.Vector3(), new THREE.Vector3(0, 1, 0.001)); to.copy(turn).invert();
        for (const [part, points] of look(shown, to.elements, grain)) sizes[part][open] = Math.max(sizes[part][open], points * (grain * 1000) ** 2);
      }
    }
  }
  // With another number of rounds left a round stands where the next one stood
  const all = Object.fromEntries(Object.entries(sizes).map(([part, [shut, back]]) => {
    const [, name, i] = part.match(/^(.*_round_)(\d+)$/) ?? [], near = name ? [i - 1, +i + 1].map(n => sizes[name + String(n).padStart(i.length, '0')] ?? [0, 0]) : [];
    return [part, [Math.max(shut, ...near.map(n => n[0])), Math.max(shut, back, ...near.flat())]];
  }));
  return Object.fromEntries(Object.entries(all).filter(([part, [shut]]) => names.has(part) && !off.includes(part) && shut < HARDLY).sort(([a], [b]) => a < b ? -1 : 1).map(([part, list]) => [part, list.map(n => Math.ceil(n * 10) / 10)]));
}

// One picture: first everything that hides others, then how many points of each part are in front of it
function look(meshes, e, grain) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { at, out } of meshes) for (let i = 0; i < at.length; i += 3) {
    const a = at[i], b = at[i + 1], c = at[i + 2], x = out[i] = (e[0] * a + e[4] * b + e[8] * c) / grain, y = out[i + 1] = (e[1] * a + e[5] * b + e[9] * c) / grain;
    out[i + 2] = e[2] * a + e[6] * b + e[10] * c;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const w = Math.ceil(x1 - x0) + 1, h = Math.ceil(y1 - y0) + 1, depth = new Float32Array(w * h).fill(-Infinity);
  const draw = ({ out, index }, count) => {
    let points = 0;
    for (let t = 0; t < index.length; t += 3) {
      const A = index[t] * 3, B = index[t + 1] * 3, C = index[t + 2] * 3, ax = out[A] - x0, ay = out[A + 1] - y0, bx = out[B] - x0, by = out[B + 1] - y0, cx = out[C] - x0, cy = out[C + 1] - y0;
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (area <= 0) continue;   // its back is not drawn
      const l = Math.ceil(Math.min(ax, bx, cx)), r = Math.floor(Math.max(ax, bx, cx)), d = Math.ceil(Math.min(ay, by, cy)), u = Math.floor(Math.max(ay, by, cy));
      for (let y = d; y <= u; y++) for (let x = l; x <= r; x++) {
        const p = (cx - bx) * (y - by) - (cy - by) * (x - bx), q = (ax - cx) * (y - cy) - (ay - cy) * (x - cx), s = area - p - q;
        if (p < 0 || q < 0 || s < 0) continue;
        const z = (p * out[A + 2] + q * out[B + 2] + s * out[C + 2]) / area, i = y * w + x;
        if (count) { if (z >= depth[i] - 2e-5) points++; } else if (z > depth[i]) depth[i] = z;
      }
    }
    return points;
  };
  for (const m of meshes) if (!m.loose) draw(m);
  const seen = new Map();
  for (const m of meshes) { const points = draw(m, true); if (points) seen.set(m.part, (seen.get(m.part) ?? 0) + points); }
  return seen;
}

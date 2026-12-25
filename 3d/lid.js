// Closes holes of a skinned mesh with its own cloth, so that nobody looks into an empty sleeve or into a body without its neck.
//   closeRims(mesh, { wants: ({ main, up }) => true, round: 0 });
// Every rim of the mesh that is wanted gets a lid from its edges to its middle. The lid is a child of the mesh with the same skeleton and material, call it again when the mesh gets another geometry or material: it is quick, lids are kept with geometries.
// Rims smaller than SMALL stay, such as slits of pockets. main = the bone that moves most of the rim, up = where the hole looks in the rest pose, a unit vector. round = how high the middle is over the rim, a share of its radius: 0 flat, 0.6 as a shoulder
import * as THREE from 'three';

const lids = new WeakMap(), NOTHING = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3)), SMALL = 0.04, RINGS = [[0.55, 0.8], [0, 1]];   // m, how far from the middle a ring is, how high

export function closeRims(mesh, how) {
  let lid = mesh.children.find(o => o.userData.lid);
  const g = lidOf(mesh.geometry, mesh.skeleton, how);
  if (!lid) {
    if (!g) return null;
    lid = new THREE.SkinnedMesh(NOTHING, mesh.material);
    lid.name = mesh.name + ' lid'; lid.userData.lid = true; lid.frustumCulled = false; lid.receiveShadow = mesh.receiveShadow; lid.layers.mask = mesh.layers.mask;
    mesh.add(lid);
  }
  lid.geometry = g ?? NOTHING; lid.material = mesh.material; lid.visible = !!g;
  if (lid.skeleton !== mesh.skeleton) lid.bind(mesh.skeleton, mesh.bindMatrix);
  return lid;
}

// Both of these go through a hundred thousand of numbers while the game runs, so they are tables of integers and not a Map with texts: at once instead of a tenth of a second
// The first vertex at the place of each vertex, those in corners first. Places are rounded to 0.01 mm
function placesOf(position, corner) {
  const { count } = position, at = new Int32Array(count * 3), first = new Int32Array(count).fill(-1);
  for (let i = 0; i < count; i++) { at[i * 3] = Math.round(position.getX(i) * 1e5); at[i * 3 + 1] = Math.round(position.getY(i) * 1e5); at[i * 3 + 2] = Math.round(position.getZ(i) * 1e5); }
  const table = tableFor(count), mask = table.length - 1;
  const put = i => {
    if (first[i] >= 0) return;
    const x = at[i * 3], y = at[i * 3 + 1], z = at[i * 3 + 2];
    for (let h = mix(Math.imul(x, 0x9E3779B1) ^ Math.imul(y, 0x85EBCA77) ^ Math.imul(z, 0xC2B2AE3D)) & mask; ; h = h + 1 & mask) {
      const o = table[h];
      if (o < 0) { table[h] = first[i] = i; return; }
      if (at[o * 3] === x && at[o * 3 + 1] === y && at[o * 3 + 2] === z) { first[i] = o; return; }
    }
  };
  for (let i = 0; i < corner.length; i++) put(corner[i]);
  for (let i = 0; i < count; i++) put(i);
  return first;
}
// (a, b) => does an edge of a triangle go from a to b
function edgesOf(one, next) {
  const table = tableFor(one.length), mask = table.length - 1;
  const find = (a, b) => {
    let h = mix(Math.imul(a, 0x9E3779B1) ^ Math.imul(b, 0x85EBCA77)) & mask;
    while (table[h] >= 0 && (one[table[h]] !== a || one[next(table[h])] !== b)) h = h + 1 & mask;
    return h;
  };
  for (let i = 0; i < one.length; i++) { const h = find(one[i], one[next(i)]); if (table[h] < 0) table[h] = i; }
  return (a, b) => table[find(a, b)] >= 0;
}
const tableFor = n => new Int32Array(2 ** Math.ceil(Math.log2(n * 2 + 2))).fill(-1), mix = h => h ^ h >>> 15 ^ h >>> 7;

function lidOf(geometry, skeleton, { wants, round = 0 }) {
  if (lids.has(geometry)) return lids.get(geometry);
  const { index, attributes: { position, uv, skinIndex, skinWeight } } = geometry, vec = i => new THREE.Vector3().fromBufferAttribute(position, i), spot = i => new THREE.Vector2().fromBufferAttribute(uv, i);
  // Seams of the picture are no rims: vertices at one place are one
  const next = i => i % 3 === 2 ? i - 2 : i + 1, corner = Uint32Array.from({ length: (index ?? position).count }, index ? (_, i) => index.getX(i) : (_, i) => i), same = placesOf(position, corner);
  const one = corner.map(i => same[i]), edges = edgesOf(one, next);
  const group = new Map(), root = i => { while (group.get(i) !== i) i = group.get(i); return i; }, rim = [], rims = new Map();
  for (let i = 0; i < one.length; i++) {
    const A = one[i], B = one[next(i)];
    if (A === B || edges(B, A)) continue;
    for (const o of [A, B]) if (!group.has(o)) group.set(o, o);
    group.set(root(A), root(B));
    rim.push({ a: corner[i], b: corner[next(i)], A });
  }
  for (const e of rim) { const r = root(e.A); if (!rims.has(r)) rims.set(r, []); rims.get(r).push(e); }
  const out = { position: [], normal: [], uv: [], skinIndex: [], skinWeight: [] }, places = new Map();   // places = the cloth for a lid by the bone it is on
  for (const list of rims.values()) if (list.length > 2) close(list);
  function close(list) {
    const middle = new THREE.Vector3(), up = new THREE.Vector3(), moved = new Map();
    let radius = 0;
    for (const { a } of list) {
      middle.addScaledVector(vec(a), 1 / list.length);
      for (let n = 0; n < 4; n++) { const o = skinIndex.getComponent(a, n); moved.set(o, (moved.get(o) ?? 0) + skinWeight.getComponent(a, n) / list.length); }
    }
    for (const { a, b } of list) { up.add(vec(b).sub(middle).cross(vec(a).sub(middle))); radius += vec(a).distanceTo(middle) / list.length; }
    if (!up.lengthSq() || radius < SMALL) return;
    up.normalize();
    const most = [...moved].sort((a, b) => b[1] - a[1]).slice(0, 4), all = most.reduce((sum, [, k]) => sum + k, 0);
    if (!wants({ main: skeleton.bones[most[0][0]], up })) return;
    while (most.length < 4) most.push([0, 0]);
    const spread = patch(most[0][0], radius * 1.3), X = new THREE.Vector3(1, 0, 0).addScaledVector(up, -up.x), Y = new THREE.Vector3();
    if (X.lengthSq() < 0.1) X.set(0, 0, 1).addScaledVector(up, -up.z);
    Y.crossVectors(up, X.normalize());
    // The vertex i of the rim on the ring k: 0 is the rim itself. There it hangs on its own bones, inside on those of the whole rim
    const add = (i, k) => {
      const [near, high] = k ? RINGS[k - 1] : [1, 0], p = vec(i), aside = p.clone().sub(middle), far = aside.length() || 1;
      out.uv.push(spread.u + aside.dot(X) * near * spread.k, spread.v + aside.dot(Y) * near * spread.k);
      out.position.push(...p.copy(middle).addScaledVector(aside, near).addScaledVector(up, high * round * radius));
      out.normal.push(...aside.multiplyScalar(near * Math.min(1, round * 1.5) / far).add(up).normalize());
      for (let n = 0; n < 4; n++) { out.skinIndex.push(k ? most[n][0] : skinIndex.getComponent(i, n)); out.skinWeight.push(k ? most[n][1] / all : skinWeight.getComponent(i, n)); }
    };
    for (const { a, b } of list) for (const [i, k] of [[b, 0], [a, 0], [a, 1], [b, 0], [a, 1], [b, 1], [b, 1], [a, 1], [a, 2]]) add(i, k);
  }
  // A lid is one flat piece of the cloth, cut out where the picture goes on without a seam all around: { u, v } of its middle and k = how much of the picture is in a metre
  function patch(bone, radius) {
    if (!places.has(bone)) places.set(bone, find(bone));
    const { u, v, k, room } = places.get(bone);
    return { u, v, k: Math.min(k, room / radius) };
  }
  function find(bone) {
    const near = [], seams = [], split = new Uint8Array(position.count), used = new Uint8Array(position.count);
    for (const i of corner) used[i] = 1;
    for (let i = 0; i < position.count; i++) { const o = same[i]; if (Math.abs(uv.getX(i) - uv.getX(o)) + Math.abs(uv.getY(i) - uv.getY(o)) > 1e-3) split[o] = 1; }
    for (let i = 0; i < position.count; i++) {
      const o = same[i];
      if (split[o] || group.has(o)) seams.push(uv.getX(i), uv.getY(i));
      else if (used[i]) for (let n = 0; n < 4; n++) if (skinIndex.getComponent(i, n) === bone && skinWeight.getComponent(i, n) > 0.4) { near.push(i); break; }
    }
    let best = near[0] ?? corner[0], room = -1;
    for (let n = 0; n < near.length; n += Math.ceil(near.length / 100)) {
      const u = uv.getX(near[n]), v = uv.getY(near[n]);
      let far = Infinity;
      for (let i = 0; i < seams.length && far > room; i += 2) far = Math.min(far, (seams[i] - u) ** 2 + (seams[i + 1] - v) ** 2);
      if (far > room) { room = far; best = near[n]; }
    }
    let flat = 0, real = 0;
    for (let i = 0; i < corner.length; i++) if (corner[i] === best) { const o = corner[next(i)]; flat += spot(o).distanceTo(spot(best)); real += vec(o).distanceTo(vec(best)); }
    return { u: uv.getX(best), v: uv.getY(best), k: flat / (real || 1), room: Math.sqrt(Math.max(0, room)) };
  }
  let lid = null;
  if (out.position.length) {
    lid = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['skinWeight', 4]]) lid.setAttribute(name, new THREE.Float32BufferAttribute(out[name], size));
    lid.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(out.skinIndex, 4));
  }
  lids.set(geometry, lid);
  return lid;
}

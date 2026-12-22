// Hits: a weapon or spell strikes the model, presses its shape into the mesh, the body flinches and a mark stays.
// Every mesh can be deformed, it refines itself at the point of impact. Particles are drawn by lib/fx.js on the `impact` event
// An item can have `hit`: { move: 'swing' | 'thrust' | 'shot', spell: 'fire' | 'lightning' | 'rock' }, otherwise it is worked out from the shape
import * as THREE from 'three';
import { createKit } from './kit.js';
import { bake } from './bake.js';
import { pixelate } from './pixel.js';

const { abs, min, max, sin, cos, exp, floor, ceil, hypot, sqrt, random, PI } = Math;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), clamp = (x, a = 0, b = 1) => min(b, max(a, x)), smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };

// depth = how deep it lets itself be dented, keep = how much of that stays, soft = how the surroundings sink, lip = raised edge, wound = colour of the mark
const MATERIALS = {
  flesh: { depth: 1, keep: 0.75, soft: 1, lip: 0.4, wound: [0.85, 0.16, 0.2] },
  cloth: { depth: 0.85, keep: 0.5, soft: 1.1, lip: 0.1, wound: [0.4, 0.36, 0.36] },
  metal: { depth: 0.8, keep: 1, soft: 0.7, lip: 0.2, wound: [0.45, 0.45, 0.5] },
  wood: { depth: 0.55, keep: 0.95, soft: 0.3, lip: 0.3, wound: [1.5, 1.35, 1.1] },
  stone: { depth: 0.4, keep: 1, soft: 0.15, lip: 0, wound: [0.55, 0.55, 0.58] },
  bone: { depth: 0.45, keep: 1, soft: 0.2, lip: 0.1, wound: [0.5, 0.4, 0.35] }
};
export const SETS = {};   // material of a gear set, filled by the game: extend({ setMaterials })
// depth in model units at full force, spread = width of the sinking surroundings
const HOWS = {
  cut: { depth: 0.36, spread: 0.08, soft: 0.8, lip: 1.3 },
  blunt: { depth: 0.34, spread: 0.13, soft: 1.2, lip: 0.8 },
  pierce: { depth: 0.4, spread: 0.07, soft: 1.4, lip: 1.2 },
  fire: { depth: 0.3, spread: 0.12, soft: 1.2, lip: 0.3, wound: [0.16, 0.13, 0.13], flash: '#ff8a2a', wide: true },
  lightning: { depth: 0.16, spread: 0.05, soft: 1.2, lip: 0.6, conform: true, wound: [0.12, 0.12, 0.2], flash: '#9fd0ff' },
  rock: { depth: 0.36, spread: 0.13, soft: 1.2, lip: 0.8 }
};
export const SPELLS = { fire: 'Fireball', lightning: 'Lightning', rock: 'Stone' };
const HINTS = [[/bow/i, { move: 'shot' }], [/wand/i, { spell: 'fire' }], [/spear|trident|fork|rapier|dagger/i, { move: 'thrust' }]];

// --- The flying tool: a group and the point it hits with ---
const glow = color => new THREE.MeshBasicMaterial({ color });
const SPELL_SHAPES = {
  fire(kit, g) {
    kit.add(g, new THREE.IcosahedronGeometry(0.25, 1), glow('#ff7a1f'), [0, -0.25, 0]);
    for (let i = 0; i < 5; i++) kit.add(g, new THREE.IcosahedronGeometry(0.17 - i * 0.028, 0), glow(i % 2 ? '#ffd23f' : '#ff4d1a'), [sin(i * 2.3) * 0.07, -0.4 - i * 0.14, cos(i * 2.3) * 0.07]);
  },
  lightning(kit, g) {
    const box = new THREE.BoxGeometry(1, 1, 1), bright = glow('#d9efff'), blue = glow('#7fb8ff');
    const bar = (a, b, w, m) => {
      const d = b.clone().sub(a), o = kit.add(g, box, m, a.clone().add(b).multiplyScalar(0.5).toArray(), [w, d.length() + w / 2, w]);
      o.quaternion.setFromUnitVectors(UP, d.normalize());
    };
    let a = V();
    for (let i = 1; i < 9; i++) { const b = V((random() - 0.5) * 0.4, -i * 0.42, (random() - 0.5) * 0.4); bar(a, b, 0.05 + i * 0.006, i % 2 ? bright : blue); a = b; }
    // Branches along the surface, they press in as a forked burn
    for (let i = 0; i < 6; i++) {
      let p = V(), t = i / 6 * 2 * PI;
      for (let k = 0; k < 4; k++) { t += (random() - 0.5) * 1.3; const q = p.clone().add(V(cos(t) * 0.1, 0, sin(t) * 0.1)); bar(p, q, 0.055 - k * 0.008, bright); p = q; }
    }
  },
  rock(kit, g) { kit.add(g, new THREE.IcosahedronGeometry(0.27, 0), Object.assign(kit.mat('#7d7a75', 0.9), { flatShading: true }), [0, -0.25, 0], [1, 1, 0.85], [0.4, 0.3, 0]); }
};
function arrow(kit, g) {
  kit.add(g, new THREE.ConeGeometry(0.045, 0.14, 4), new THREE.MeshStandardMaterial({ color: '#c3ccd4', metalness: 1, roughness: 0.3 }), [0, -0.07, 0]);
  kit.add(g, new THREE.CylinderGeometry(0.02, 0.02, 0.8, 6), kit.mat('#8a5a30'), [0, -0.52, 0]);
  for (let i = 0; i < 3; i++) kit.add(g, new THREE.BoxGeometry(0.012, 0.2, 0.075), kit.mat('#c94f3d'), [sin(i * 2.1) * 0.04, -0.83, cos(i * 2.1) * 0.04], [1, 1, 1], [0, i * 2.1, 0]);
}

function makeTool({ item, spell }) {
  const kit = createKit(), group = new THREE.Group();
  const hint = item?.hit ?? HINTS.find(([r]) => r.test(item?.name ?? ''))?.[1] ?? {};
  spell ??= hint.spell;
  let { move } = hint, how = spell;
  if (move === 'shot' && /pistol|thunder|slingshot/i.test(item.name)) spell = how = 'rock';
  if (spell) { SPELL_SHAPES[spell](kit, group); move = 'shot'; }
  else if (move === 'shot') { arrow(kit, group); how = 'pierce'; }
  else item.parts(kit, () => group);
  bake(group);
  pixelate(group);
  const points = [];
  for (const m of group.children) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) points.push([p.getX(i), p.getY(i), p.getZ(i)]); }
  const top = points.reduce((a, p) => p[1] > a[1] ? p : a), head = points.filter(p => p[1] > max(0.22, top[1] * 0.35));
  const far = head.reduce((a, p) => max(a, p[0]), 0);
  move ??= far < 0.07 ? 'thrust' : 'swing';
  let at = top;
  if (move === 'swing') {
    const edge = head.filter(p => p[0] > far - 0.045), ys = edge.map(p => p[1]), wide = edge.reduce((a, p) => max(a, abs(p[2])), 0);
    at = [far, (min(...ys) + max(...ys)) / 2, 0];
    how = wide < 0.05 ? 'cut' : 'blunt';
  } else how ??= 'pierce';
  return { group, move, how, spell, arrow: move === 'shot' && !spell, at: V(...at), mass: item?.hands === 2 ? 1.25 : 1 };
}

// --- Imprint: a height map of the weapon against a height map of the surface, both along the impact direction (axis s) ---
// The imprint is computed in pieces (yield) so it fits between frames and nothing stalls on impact
const N = 80, CHUNK = 3000, BUDGET = 5;   // CHUNK = indices at once, BUDGET = ms per frame (doubled after the hit)
function* raster(out, pos, index, cell, sign, edges) {
  const put = (x, y, s) => {
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    const i = floor(y) * N + floor(x);
    if (s * sign > out[i] * sign) out[i] = s;
  };
  const line = (ax, ay, as, bx, by, bs) => {
    const n = min(300, ceil(hypot(bx - ax, by - ay) * 2));
    for (let i = 0; i <= n; i++) { const u = n ? i / n : 0; put(ax + (bx - ax) * u, ay + (by - ay) * u, as + (bs - as) * u); }
  };
  for (let t = 0; t < index.length; t += 3) {
    if (t % CHUNK === 0) yield;
    const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
    const ax = pos[a] / cell + N / 2, ay = pos[a + 1] / cell + N / 2, bx = pos[b] / cell + N / 2, by = pos[b + 1] / cell + N / 2, cx = pos[c] / cell + N / 2, cy = pos[c + 1] / cell + N / 2;
    const x0 = max(0, floor(min(ax, bx, cx))), x1 = min(N - 1, ceil(max(ax, bx, cx))), y0 = max(0, floor(min(ay, by, cy))), y1 = min(N - 1, ceil(max(ay, by, cy)));
    if (x0 > x1 || y0 > y1) continue;
    const as = pos[a + 2], bs = pos[b + 2], cs = pos[c + 2];
    if (edges) { line(ax, ay, as, bx, by, bs); line(bx, by, bs, cx, cy, cs); line(cx, cy, cs, ax, ay, as); } else put(ax, ay, as);
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (abs(area) < 1e-6) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const v = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / area, w = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / area;
      if (v >= 0 && w >= 0 && v + w <= 1) put(px, py, as + (bs - as) * v + (cs - as) * w);
    }
  }
}
function blur(src, r) {
  let a = src;
  for (let pass = 0; pass < 4; pass++) {
    const b = new Float32Array(N * N), dx = pass % 2 ? N : 1, dy = pass % 2 ? 1 : N;
    for (let j = 0; j < N; j++) {
      let sum = 0;
      for (let i = -r; i < N; i++) {
        if (i + r < N) sum += a[j * dy + (i + r) * dx];
        if (i - r - 1 >= 0) sum -= a[j * dy + (i - r - 1) * dx];
        if (i >= 0) b[j * dy + i * dx] = sum / (2 * r + 1);
      }
    }
    a = b;
  }
  return a;
}
function sampler(field, cell) {
  return (u, v) => {
    const x = u / cell + N / 2 - 0.5, y = v / cell + N / 2 - 0.5, i = floor(x), j = floor(y);
    if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return NaN;
    const k = j * N + i, fx = x - i, fy = y - j;
    return (field[k] * (1 - fx) + field[k + 1] * fx) * (1 - fy) + (field[k + N] * (1 - fx) + field[k + N + 1] * fx) * fy;
  };
}

const indexOf = geo => geo.index ? geo.index.array : Uint32Array.from({ length: geo.attributes.position.count }, (_, i) => i);
function transformed(array, m) {
  const e = m.elements, out = new Float32Array(array.length);
  for (let i = 0; i < array.length; i += 3) {
    const x = array[i], y = array[i + 1], z = array[i + 2];
    for (let k = 0; k < 3; k++) out[i + k] = e[k] * x + e[k + 4] * y + e[k + 8] * z + e[k + 12];
  }
  return out;
}

// Splits long edges around the hit so the imprint has something to form from. It splits by edges, so no holes appear.
// A triangle with no split edge is done, later passes only handle the new ones. Also returns the points in impact coordinates.
// The imprint does not reach deeper than `deepest`, no splitting there
function* refine(geo, start, center, radius, longest, deepest) {
  const { position, normal, color } = geo, base = position.length / 3, index = geo.index;
  const more = { at: [], pos: [], nor: [], col: [] }, src = { at: start, pos: position, nor: normal, col: color };
  const get = (name, i, k) => i < base ? src[name]?.[i * 3 + k] ?? 1 : more[name][(i - base) * 3 + k];
  let count = base, mids = new Map();
  const mid = (a, b) => {
    const ax = get('at', a, 0), ay = get('at', a, 1), az = get('at', a, 2), bx = get('at', b, 0), by = get('at', b, 1), bz = get('at', b, 2);
    const long = (ax - bx) ** 2 + (ay - by) ** 2 + (az - bz) ** 2;
    if (long <= longest * longest || (az > deepest && bz > deepest)) return -1;
    const far = ((ax + bx) / 2 - center[0]) ** 2 + ((ay + by) / 2 - center[1]) ** 2 + (((az + bz) / 2 - center[2]) * 0.7) ** 2;
    if (far >= (radius + sqrt(long) * 0.6) ** 2) return -1;
    const key = a < b ? a * 4194304 + b : b * 4194304 + a, known = mids.get(key);
    if (known !== undefined) return known;
    const n = [0, 1, 2].map(k => get('nor', a, k) + get('nor', b, k)), l = hypot(...n) || 1;
    for (let k = 0; k < 3; k++) {
      for (const name of ['at', 'pos', 'col']) more[name].push((get(name, a, k) + get(name, b, k)) / 2);
      more.nor.push(n[k] / l);
    }
    mids.set(key, count);
    return count++;
  };
  // Fast rejection of original triangles far from the hit
  const away = (a, b, c) => {
    const az = start[a + 2], bz = start[b + 2], cz = start[c + 2], z0 = min(az, bz, cz);
    if (z0 > deepest) return true;
    const x0 = min(start[a], start[b], start[c]), x1 = max(start[a], start[b], start[c]), y0 = min(start[a + 1], start[b + 1], start[c + 1]), y1 = max(start[a + 1], start[b + 1], start[c + 1]), z1 = max(az, bz, cz);
    const x = (x0 + x1) / 2 - center[0], y = (y0 + y1) / 2 - center[1], z = ((z0 + z1) / 2 - center[2]) * 0.7;
    return sqrt(x * x + y * y + z * z) > radius + 1.1 * sqrt((x1 - x0) ** 2 + (y1 - y0) ** 2 + (z1 - z0) ** 2);
  };
  const kept = new Uint32Array(index.length), done = [];
  let size = 0, open = index;
  for (let pass = 0; pass < 7 && open.length; pass++) {
    const next = [];
    mids = new Map();
    for (let t = 0; t < open.length; t += 3) {
      if (t % CHUNK === 0) yield;
      let a = open[t], b = open[t + 1], c = open[t + 2];
      let ab = -1, bc = -1, ca = -1;
      if (pass ? pass < 6 : !away(a * 3, b * 3, c * 3)) { ab = mid(a, b); bc = mid(b, c); ca = mid(c, a); }
      const n = (ab >= 0) + (bc >= 0) + (ca >= 0);
      if (!n) { if (pass) done.push(a, b, c); else { kept[size++] = a; kept[size++] = b; kept[size++] = c; } }
      else if (n === 3) next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      else {
        // rotate so that with one edge ab is the split one, and with two ca is the unsplit one
        while (n === 1 ? ab < 0 : ca >= 0) [a, b, c, ab, bc, ca] = [b, c, a, bc, ca, ab];
        if (n === 1) next.push(a, ab, c, ab, b, c); else next.push(a, ab, c, ab, bc, c, ab, b, bc);
      }
    }
    open = next;
  }
  const join = name => { const all = new Float32Array(count * 3); if (src[name]) all.set(src[name]); else all.fill(1); all.set(more[name], base * 3); return all; };
  const out = new THREE.BufferGeometry(), all = new Uint32Array(size + done.length);
  all.set(kept.subarray(0, size));
  all.set(done, size);
  out.setAttribute('position', new THREE.BufferAttribute(join('pos'), 3));
  out.setAttribute('normal', new THREE.BufferAttribute(join('nor'), 3));
  out.setAttribute('color', new THREE.BufferAttribute(join('col'), 3));
  out.setIndex(new THREE.BufferAttribute(all, 1));
  return { geo: out, at: join('at') };
}
// New normals of the moved points. Seam points (same place and direction) stay joined, sharp edges stay sharp
function* normals(before, normal, after, index, moved) {
  const groups = new Map(), group = new Int32Array(before.length / 3).fill(-1), sums = [], r = x => Math.round(x * 2000);
  for (const i of moved) {
    const k = i * 3, key = `${r(before[k])},${r(before[k + 1])},${r(before[k + 2])},${Math.round(normal[k] * 3)},${Math.round(normal[k + 1] * 3)},${Math.round(normal[k + 2] * 3)}`;
    let g = groups.get(key);
    if (g === undefined) { groups.set(key, g = groups.size); sums.push(0, 0, 0); }
    group[i] = g;
  }
  const add = (g, x, y, z) => { sums[g * 3] += x; sums[g * 3 + 1] += y; sums[g * 3 + 2] += z; };
  yield;
  for (let t = 0; t < index.length; t += 3) {
    if (t % (CHUNK * 10) === 0) yield;
    const ga = group[index[t]], gb = group[index[t + 1]], gc = group[index[t + 2]];
    if (ga < 0 && gb < 0 && gc < 0) continue;
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const ex = after[b] - after[a], ey = after[b + 1] - after[a + 1], ez = after[b + 2] - after[a + 2], fx = after[c] - after[a], fy = after[c + 1] - after[a + 1], fz = after[c + 2] - after[a + 2];
    const x = ey * fz - ez * fy, y = ez * fx - ex * fz, z = ex * fy - ey * fx;
    if (ga >= 0) add(ga, x, y, z);
    if (gb >= 0 && gb !== ga) add(gb, x, y, z);
    if (gc >= 0 && gc !== ga && gc !== gb) add(gc, x, y, z);
  }
  const out = Float32Array.from(normal);
  for (const i of moved) {
    const g = group[i] * 3, l = hypot(sums[g], sums[g + 1], sums[g + 2]);
    if (l) for (let k = 0; k < 3; k++) out[i * 3 + k] = sums[g + k] / l;
  }
  return out;
}

export function createImpact({ camera, canvas, compile }) {
  let kit, def, size = 1, flying = [], waves = [], stamps = [], stuck = [], springs = {}, pose = null, stop = 0, pain = 0, side = 1;
  const damaged = new Set(), knock = { x: V(), v: V() };
  const api = { on: false, weapon: { spell: 'fire' }, power: 0.7 };

  const live = o => { for (let p = o; p; p = p.parent) { if (p === kit.root) return true; if (!p.visible || p.userData.flying) return false; } return false; };
  const dynamic = m => !m.frustumCulled;   // the mouth writes its own points every frame
  const meshes = () => { const list = []; kit.root.traverse(o => { if (o.isMesh && o.layers.mask === 1 && live(o)) list.push(o); }); return list; };
  const kindOf = mesh => {
    if (mesh.material.userData.metal) return 'metal';
    for (let p = mesh; p; p = p.parent) if (p.userData.item) return SETS[p.userData.item.set] ?? 'cloth';
    return 'flesh';
  };
  const boneOf = o => { while (o && !o.isBone) o = o.parent; return o; };
  const remove = g => g.removeFromParent();   // shares its shape and material with the prepared tool

  // Tools and shaders stay ready, nothing may be compiled at the moment of impact
  const tools = new Map(), painted = new THREE.Group();
  let ready = null;
  function toolFor({ item, spell }) {
    const key = item ?? spell + (spell === 'lightning' ? floor(random() * 4) : '');
    if (!tools.has(key)) { const tool = makeTool({ item, spell }); compile(tool.group); tools.set(key, tool); }
    const tool = tools.get(key);
    return { ...tool, group: tool.group.clone() };
  }
  function prepare() {
    ready = api.weapon;
    toolFor(ready);
    const kinds = new Set(), old = [...painted.children];
    painted.clear();
    for (const { material: m } of meshes()) {
      const kind = [m.type, m.customProgramCacheKey(), m.flatShading, m.side, m.transparent].join();
      if (kinds.has(kind)) continue;
      kinds.add(kind);
      const geo = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'color']) geo.setAttribute(name, new THREE.Float32BufferAttribute(9, 3));
      const mesh = new THREE.Mesh(geo, paintable(m));
      mesh.castShadow = mesh.receiveShadow = true;
      painted.add(mesh);
    }
    compile(painted);
    old.forEach(o => { o.geometry.dispose(); o.material.dispose(); });
  }
  const paintable = material => Object.assign(material.clone(), { onBeforeCompile: material.onBeforeCompile, customProgramCacheKey: material.customProgramCacheKey, vertexColors: true });

  function own(mesh) {
    if (mesh.userData.whole) return;
    const { geometry, material } = mesh, m = paintable(material);
    mesh.userData.whole = { geometry, material };
    mesh.material = m;
    damaged.add(mesh);
  }

  // The mesh shape once the previous wound has settled
  function settled(mesh) {
    const { attributes: { position, normal, color } } = mesh.geometry, out = { position: position.array, normal: normal.array, color: color?.array, index: indexOf(mesh.geometry) };
    for (const w of waves) for (const p of w.parts) if (p.geo === mesh.geometry) {
      out.position = p.p0.slice();
      out.normal = p.n0.slice();
      for (const v of p.moved) for (let i = v * 3; i < v * 3 + 3; i++) { out.position[i] += p.d[i] * p.keep; out.normal[i] += (p.n1[i] - p.n0[i]) * p.keep; }
    }
    return out;
  }

  // --- The imprint is computed while the weapon flies, the mesh is swapped only on impact ---
  function* press(hit) {
    const { tool, D, power } = hit, how = HOWS[tool.how];
    const target = hit.mesh.localToWorld(hit.local.clone()), mat = MATERIALS[kindOf(hit.mesh)], flight = tool.group.matrix.clone();
    place(hit, 0, target);
    const shape = tool.group.matrix.clone().premultiply(kit.root.matrixWorld);
    tool.group.matrix.copy(flight);

    const u = V().crossVectors(abs(D.y) < 0.9 ? UP : V(1, 0, 0), D).normalize(), v = V().crossVectors(D, u);
    const frame = new THREE.Matrix4().makeBasis(u, v, D).setPosition(target).invert(), cell = 0.018 * size, reach = cell * N / 2;
    const front = new Float32Array(N * N).fill(-1e9), surface = new Float32Array(N * N).fill(1e9), sphere = new THREE.Sphere();
    const near = meshes().filter(m => {
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      return sphere.copy(m.geometry.boundingSphere).applyMatrix4(m.matrixWorld).center.distanceTo(target) < sphere.radius + reach * 1.3;
    }).map(mesh => ({ mesh, m: frame.clone().multiply(mesh.matrixWorld) }));
    const solid = near.filter(o => !dynamic(o.mesh));
    for (const o of solid) { o.from = o.mesh.geometry; o.geo = settled(o.mesh); o.at = transformed(o.geo.position, o.m); yield* raster(surface, o.at, o.geo.index, cell, -1); }
    for (const mesh of tool.group.children) yield* raster(front, transformed(mesh.geometry.attributes.position.array, frame.clone().multiply(shape)), indexOf(mesh.geometry), cell, 1, true);

    // The weapon stops where it first touches the surface near the hit point
    let gap = 1e9;
    for (let r = 9; gap > 1e8 && r < N; r *= 2) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i;
      if (hypot(i - N / 2, j - N / 2) < r && front[k] > -1e8 && surface[k] < 1e8) gap = min(gap, surface[k] - front[k]);
    }
    if (gap > 1e8) gap = 0;
    const push = how.depth * mat.depth * tool.mass * (0.35 + power * 0.9) * size;
    hit.gap = gap;
    hit.push = push;
    yield;

    const raw = new Float32Array(N * N);
    for (let k = 0; k < raw.length; k++) if (front[k] > -1e8 && surface[k] < 1e8) raw[k] = how.conform ? (front[k] > -0.1 * size ? push : 0) : clamp(front[k] + gap + push - surface[k], 0, push * 1.1);
    const print = blur(raw, 1), r = max(2, Math.round(how.spread * size / cell)), sag = blur(raw, r), rim = blur(raw, min(20, r * 2)), press = new Float32Array(N * N);
    yield;
    let sagTop = 1e-6;
    for (const x of sag) sagTop = max(sagTop, x);
    let cx = 0, cy = 0, sum = 1e-6, radius = 0;
    for (let k = 0; k < press.length; k++) {
      const p = max(print[k], sag[k] * how.soft * mat.soft);
      press[k] = p - max(0, rim[k] - p) * how.lip * mat.lip;
      cx += print[k] * (k % N); cy += print[k] * floor(k / N); sum += print[k];
    }
    cx /= sum; cy /= sum;
    for (let k = 0; k < press.length; k++) if (abs(press[k]) > 0.004 * size) radius = max(radius, hypot(k % N - cx, floor(k / N) - cy));
    // Fill the surface in beyond the silhouette's edge
    for (let n = 0; n < 4; n++) {
      const old = surface.slice();
      for (let k = N; k < N * N - N; k++) if (old[k] > 1e8) surface[k] = min(old[k - 1], old[k + 1], old[k - N], old[k + N]);
    }
    const P = sampler(press, cell), S = sampler(surface, cell), W = sampler(how.wide ? sag : print, cell), full = how.wide ? sagTop * 0.8 : push * 0.3;
    const shift = (x, y, s) => {
      const p = P(x, y);
      if (!p || abs(p) < 1e-4) return 0;
      const d = max(0, s - S(x, y)) / (2.6 * abs(p) + 0.08 * size);
      return d < 1 ? p * (1 - d) ** 2 : 0;
    };
    const center = [(cx + 0.5 - N / 2) * cell, (cy + 0.5 - N / 2) * cell, 0];
    center[2] = S(center[0], center[1]);
    if (!(abs(center[2]) < 1e3)) center[2] = 0;

    // How deep the imprint goes
    let deepest = -1e9;
    for (let k = 0; k < press.length; k++) if (abs(press[k]) > 1e-4 && surface[k] < 1e8) deepest = max(deepest, surface[k] + 2.6 * abs(press[k]) + 0.08 * size);

    const wave = { t: 0, parts: [], flash: new THREE.Color(how.flash ?? '#ffffff'), a: 0 };
    for (const { mesh, m, from, geo: old, at } of solid) {
      const s = sphere.copy(from.boundingSphere).applyMatrix4(m);
      if (hypot(s.center.x - center[0], s.center.y - center[1], s.center.z - center[2]) > s.radius + radius * cell + 0.1 * size) continue;
      const { geo, at: q } = yield* refine(old, at, center, radius * cell, 0.034 * size, deepest), p0 = geo.attributes.position.array.slice(), count = p0.length / 3;
      const back = m.clone().invert().elements, d = new Float32Array(p0.length), moved = [], color = geo.attributes.color.array;
      const own_ = MATERIALS[kindOf(mesh)], wound = how.wound ?? own_.wound;
      for (let i = 0; i < count; i++) {
        if (i % CHUNK === 0) yield;
        const [x, y, z] = [q[i * 3], q[i * 3 + 1], q[i * 3 + 2]], ds = z > deepest ? 0 : shift(x, y, z);
        if (!ds) continue;
        moved.push(i);
        for (let k = 0; k < 3; k++) d[i * 3 + k] = back[8 + k] * ds;
        const w = smooth(W(x, y) / full) * clamp(1.6 - (z - S(x, y)) / (0.07 * size));
        if (w > 0) for (let k = 0; k < 3; k++) color[i * 3 + k] += (wound[k] - color[i * 3 + k]) * w;
      }
      if (!moved.length) { geo.dispose(); continue; }
      const n0 = geo.attributes.normal.array.slice(), p1 = p0.slice();
      for (const i of moved) for (let k = i * 3; k < i * 3 + 3; k++) p1[k] += d[k];
      geo.computeBoundingSphere();
      wave.parts.push({ mesh, from, geo, moved, p0, d, n0, n1: yield* normals(p0, n0, p1, geo.index.array, moved), keep: own_.keep });
    }
    wave.keep = mat.keep;
    while (hit.landed === undefined) yield true;   // wait for the impact
    wave.parts = wave.parts.filter(p => {
      if (p.mesh.geometry !== p.from || !live(p.mesh)) { p.geo.dispose(); return false; }
      own(p.mesh);
      if (p.from !== p.mesh.userData.whole.geometry) p.from.dispose();
      for (const w of waves) w.parts = w.parts.filter(o => o.mesh !== p.mesh);
      p.mesh.geometry = p.geo;
      return true;
    });
    for (const { mesh, m } of near) if (dynamic(mesh)) stamps.push({ mesh, m, back: m.clone().invert().elements, shift, wave });
    if (stamps.length > 16) stamps.shift();
    waves.push(wave);
  }
  // Wounds are computed one at a time, each builds on the mesh left by the previous one
  let jobs = [];
  function work() {
    const until = performance.now() + BUDGET * (flying.some(h => h.landed) ? 2 : 1);
    while (jobs.length && performance.now() < until) {
      const { done, value: waiting } = jobs[0].next();
      if (done) jobs.shift();
      else if (waiting) return;
    }
  }

  // --- Impact ---
  function contact(hit) {
    const { tool, D, power } = hit, target = hit.mesh.localToWorld(hit.local.clone()), kind = kindOf(hit.mesh);
    hit.landed = true;
    // --- Body reaction ---
    const bone = boneOf(hit.mesh), force = power * tool.mass * (tool.how === 'pierce' ? 0.6 : 1), arm = V(), axis = V();
    let weight = 1;
    for (let b = bone; b?.isBone; b = b.parent, weight *= 0.68) {
      b.getWorldPosition(arm);
      arm.subVectors(target, arm).divideScalar(size);
      axis.crossVectors(arm, D).divideScalar(arm.lengthSq() + 0.12).multiplyScalar(9 * force * weight * (b.parent?.isBone ? 1 : 0.4)).clampLength(0, 11);
      axis.applyQuaternion(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
      (springs[b.name] ??= { x: V(), v: V() }).v.add(axis);
    }
    const push3 = V(D.x, min(0, D.y) * 0.5, D.z).multiplyScalar(1.9 * force);
    knock.v.add(push3.applyQuaternion(kit.root.quaternion.clone().invert()));
    stop = 0.04;
    pain = 1;
    dispatchEvent(new CustomEvent('impact', { detail: { point: target.clone().addScaledVector(D, 0), normal: hit.normal(), dir: D.clone(), power, material: kind, how: tool.how } }));
    hit.hold = tool.spell ? 0 : tool.arrow ? 0.25 : kind === 'metal' || kind === 'stone' ? 0.1 : 0.24;
  }

  // Course: quickly in, then springing back to the permanent mark
  const level = (t, keep) => t < 0.05 ? smooth(t / 0.05) : t < 0.16 ? 1 : keep + (1 - keep) * exp(-(t - 0.16) * 9) * cos((t - 0.16) * 34);
  function bend(part, a) {
    const pos = part.geo.attributes.position, nor = part.geo.attributes.normal, { moved, p0, d, n0, n1 } = part;
    for (const v of moved) for (let i = v * 3; i < v * 3 + 3; i++) { pos.array[i] = p0[i] + d[i] * a; nor.array[i] = n0[i] + (n1[i] - n0[i]) * a; }
    pos.needsUpdate = nor.needsUpdate = true;
  }


  // --- Weapon flight: back 1 = wind-up, 0 = contact ---
  const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
  function place(hit, back, target, extra = 0) {
    const { tool, D, Y } = hit, z = V(), at = target.clone().addScaledVector(D, extra);
    if (tool.move === 'swing') m1.makeBasis(D, Y, z.crossVectors(D, Y));
    else {
      m1.makeBasis(z.crossVectors(D, Y), D, Y);
      at.addScaledVector(D, -back * (tool.move === 'shot' ? 4.5 : 1.1) * size);
    }
    m1.scale(V(size, size, size)).setPosition(at);
    m1.multiply(m2.makeTranslation(-tool.at.x, -tool.at.y, -tool.at.z));
    if (tool.move === 'swing') m1.multiply(m2.makeTranslation(0, -0.6, 0)).multiply(m2.makeRotationZ(back * 2)).multiply(m2.makeTranslation(0, 0.6, 0));
    tool.group.matrix.copy(kit.root.matrixWorld).invert().multiply(m1);
  }

  function strike({ point, normal, mesh, item, spell, power = api.power }) {
    const tool = toolFor({ item, spell }), view = camera.getWorldDirection(V()), right = V().crossVectors(view, UP).normalize();
    side = -side;
    const D = normal.clone().negate();
    if (tool.move === 'swing') D.multiplyScalar(0.85).addScaledVector(right, side * 0.6).addScaledVector(UP, -0.25);
    else if (tool.how === 'lightning') D.multiplyScalar(0.8).addScaledVector(UP, -0.7);
    else D.addScaledVector(view, 0.5);
    D.normalize();
    const Y = V().copy(UP).addScaledVector(view, 0.35);
    Y.addScaledVector(D, -Y.dot(D)).normalize().applyAxisAngle(D, side * (0.25 + random() * 0.6));
    tool.group.matrixAutoUpdate = false;
    tool.group.userData.flying = true;
    kit.root.add(tool.group);
    const local = mesh.worldToLocal(point.clone()), n = normal.clone().applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion()).invert());
    const hit = { tool, D, Y, mesh, local, power, t: 0, gap: 0, push: 0, normal: () => n.clone().applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion())) };
    hit.time = tool.how === 'lightning' ? 0.09 : tool.move === 'shot' ? 0.32 : 0.26;
    place(hit, 1, point);
    flying.push(hit);
    jobs.push(press(hit));
  }

  function fly(hit, dt) {
    hit.t += dt;
    const target = hit.mesh.localToWorld(hit.local.clone());
    if (!hit.landed) {
      if (hit.t < hit.time) { const u = hit.t / hit.time; place(hit, hit.tool.move === 'swing' ? 1 - u ** 2.2 : 1 - u, target); return true; }
      contact(hit);
      hit.t = 0;
      hit.rest = hit.mesh.localToWorld(hit.local.clone());
    }
    const { tool } = hit, sink = hit.gap + hit.push * smooth(hit.t / 0.05);
    if (hit.t <= hit.hold) { place(hit, 0, hit.rest, sink); return true; }
    if (tool.arrow) {
      // An arrow stays stuck
      const bone = boneOf(hit.mesh) ?? kit.root;
      tool.group.updateMatrixWorld(true);
      tool.group.matrix.copy(bone.matrixWorld).invert().multiply(tool.group.matrixWorld);
      bone.add(tool.group);
      stuck.push(tool.group);
      return false;
    }
    const u = (hit.t - hit.hold) / 0.3;
    if (tool.spell || u >= 1) { remove(tool.group); return false; }
    place(hit, u * u * 0.9, hit.rest, sink - hit.push * smooth(u * 3));
    if (u > 0.6) tool.group.matrix.scale(V(1, 1, 1).multiplyScalar(1 - (u - 0.6) / 0.4 + 1e-3));
    return true;
  }

  const spin = new THREE.Quaternion(), step = (s, dt, k, c) => {
    for (let left = dt; left > 0; left -= 0.008) { const h = min(left, 0.008); s.v.addScaledVector(s.x, -k * h).multiplyScalar(exp(-c * h)); s.x.addScaledVector(s.v, h); }
    return s.x.lengthSq() + s.v.lengthSq() * 0.01 > 1e-6;
  };

  // Returns the bones to the pose without the jolt, so it does not add up into the animation
  function before() {
    pose?.forEach(([b, q, p]) => { b.quaternion.copy(q); b.position.copy(p); });
    pose = null;
  }
  Object.assign(api, {
    before, strike,
    refresh() { ready = null; },   // the model changed its gear
    get speed() { return stop > 0 ? 0.3 : 1; },
    face(f = {}) {
      if (pain <= 0) return f;
      const k = smooth(pain * 1.6), hurt = { eye: 0.2, brow: -0.55, browY: 0.04, open: 0.13, smile: -0.06 }, out = { ...f };
      for (const n in hurt) if (n in (def.neutral ?? {})) { const x = f[n] ?? def.neutral[n]; out[n] = x + (hurt[n] - x) * k; }
      return out;
    },
    // The mouth is rewritten every frame, so the imprint is added to it again each time
    skin() {
      for (const { mesh, m, back, shift, wave } of stamps) {
        const pos = mesh.geometry.attributes.position, q = transformed(pos.array, m);
        for (let i = 0; i < pos.count; i++) {
          const ds = shift(q[i * 3], q[i * 3 + 1], q[i * 3 + 2]) * wave.a;
          if (ds) for (let k = 0; k < 3; k++) pos.array[i * 3 + k] += back[8 + k] * ds;
        }
        pos.needsUpdate = true;
      }
    },
    update(dt) {
      if (!kit) return;
      if (api.on && ready !== api.weapon) prepare();
      before();
      stop -= dt;
      pain -= dt * 1.5;
      if (flying.length || jobs.length) kit.root.updateMatrixWorld(true);
      flying = flying.filter(h => fly(h, dt));
      work();
      waves = waves.filter(w => {
        w.t += dt;
        const end = w.t > 0.8;
        w.a = end ? w.keep : level(w.t, w.keep);
        // The whole model flashes for a moment
        for (const { material: m } of meshes()) if (m.emissive) { m.emissive.copy(w.flash); m.emissiveIntensity = max(0, 0.8 - w.t * 8); }
        for (const p of w.parts) {
          bend(p, end ? p.keep : level(w.t, p.keep));
        }
        return !end;
      });
      const saved = [];
      for (const [n, s] of Object.entries(springs)) {
        const b = kit.bones[n];
        if (!step(s, dt, 190, 11)) { delete springs[n]; continue; }
        saved.push([b, b.quaternion.clone(), b.position.clone()]);
        const angle = s.x.length();
        if (angle > 1e-5) b.quaternion.premultiply(spin.setFromAxisAngle(s.x.clone().divideScalar(angle), angle));
      }
      if (step(knock, dt, 130, 12)) {
        const root = Object.values(kit.bones).find(b => !b.parent?.isBone);
        if (!saved.some(([b]) => b === root)) saved.push([root, root.quaternion.clone(), root.position.clone()]);
        root.position.add(knock.x);
      }
      pose = saved;
    },
    // Heals the model
    heal() {
      jobs = [];
      waves = [];
      stamps = [];
      stuck.forEach(remove);
      stuck = [];
      for (const mesh of damaged) {
        const { geometry, material } = mesh.userData.whole, { transparent, opacity } = mesh.material;
        mesh.geometry.dispose();
        mesh.material.dispose();
        Object.assign(mesh, { geometry, material: Object.assign(material, { transparent, opacity }) });
        delete mesh.userData.whole;
      }
      damaged.clear();
    },
    setModel(nextDef, nextKit) {
      if (kit) { before(); flying.forEach(h => remove(h.tool.group)); api.heal(); }
      def = nextDef;
      kit = nextKit;
      ready = null;
      flying = [];
      springs = {};
      knock.x.set(0, 0, 0);
      knock.v.set(0, 0, 0);
      stop = pain = 0;
      if (kit) size = kit.root.scale.x;
    }
  });

  let down = null;
  const ray = new THREE.Raycaster();
  canvas.addEventListener('pointerdown', e => { down = api.on && !e.button ? [e.clientX, e.clientY] : null; });
  canvas.addEventListener('pointerup', e => {
    if (!api.on || !down || !kit || hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2), camera);
    kit.root.updateMatrixWorld(true);
    const h = ray.intersectObjects(meshes().filter(m => !dynamic(m)), false)[0];
    if (!h) return;
    const normal = h.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(h.object.matrixWorld)).normalize();
    if (normal.dot(ray.ray.direction) > 0) normal.negate();
    strike({ ...api.weapon, point: h.point, normal, mesh: h.object });
  });
  return api;
}

// Walls that break where they are shot: a bullet leaves a pit in the middle of a wall, an edge or a corner really loses a piece. What is gone is gone for bullets, for people and for the picture.
//   const crumble = createCrumble(scene, { walls: person.walls });
//   crumble.add({ mesh, size: [2, 1, 0.4], frame: mesh.matrixWorld, target: mesh, walls: [box] });       one thing that can break, see add()
//   gun.target(mesh, 'concrete', { mark: crumble.hit });   crumble.update(dt) in every frame, crumble.clear() = everything whole again
//   crumble.onBreak = bite => send(bite);   crumble.apply(bite)      the same damage in the game of somebody else. The order does not matter
// How it works: around a hit the thing is a grid of numbers, below 0 = there is something, made only where it is needed, in chunks of 8 x 8 x 8 cells. A hit cuts a rough lump out of the numbers and the surface is found again (marching cubes).
// The rest of the thing stays the triangles it was made of, with holes where the chunks are. A core is never lost, so a cover stays a cover
import * as THREE from 'three';
import { triTable } from 'three/addons/objects/MarchingCubes.js';
import { createMarks } from './marks.js';

const { min, max, abs, floor, round, sqrt, hypot, random, PI } = Math;
const CELL = 0.02, N = 8, M = N + 1;                  // m, cells of a chunk along one side, its numbers
const DEEP = 0.1, WIDE = 0.3;                         // m: how deep a flat side may be dug, and how much of an edge may go (sum of the ways to both sides)
const MOST = 700, SPEND = 1.2;                        // chunks at once in a map, ms of one picture, the rest waits for the next one
const PIECES = 600, STEADY = 90;                      // pieces lying around, pictures after which a broken wall is still again for shadows
const PISTOL = 460;                                   // J of a 9 mm bullet, its pits are the measure
const BROKEN = { concrete: [0.33, 0.32, 0.3], clay: [0.6, 0.45, 0.3] };   // colour inside, as light

const hash = n => { n = Math.imul(n ^ n >>> 15, 0x2c1b3c6d); n = Math.imul(n ^ n >>> 12, 0x297a2d39); return ((n ^ n >>> 15) >>> 0) / 4294967296; };
const lattice = (i, j, k) => hash(Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1440662683));
// Soft noise -1 to 1 of a place in the world
function noise(x, y, z) {
  const i = floor(x), j = floor(y), k = floor(z), u = x - i, v = y - j, w = z - k, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), c = w * w * (3 - 2 * w);
  const row = (j, k) => { const p = lattice(i, j, k); return p + (lattice(i + 1, j, k) - p) * a; };
  const p = row(j, k), q = row(j, k + 1), f = p + (row(j + 1, k) - p) * b;
  return 2 * (f + (q + (row(j + 1, k + 1) - q) * b - f) * c) - 1;
}

// ---- Shapes. at(x, y, z) = way to the surface, below 0 inside. spare(x, y, z, deep, wide) = above 0 where it may break off
const near = [0, 0];
const put = d => { if (d < near[0]) { near[1] = near[0]; near[0] = d; } else if (d < near[1]) near[1] = d; };
const spare = (deep, wide) => max(deep - near[0], wide - near[0] - near[1]);
// edge = m by which its edges are round, closed = sides [-x, x, -y, y, -z, z] that lean on something, nothing breaks from there
// Every form has its middle at 0. The sizes are those of the thing it is for
export function boxForm([w, h, d], edge = 0, closed = []) {
  const a = w / 2, b = h / 2, c = d / 2;
  return {
    closed,
    at(x, y, z) { const i = abs(x) - a + edge, j = abs(y) - b + edge, k = abs(z) - c + edge, most = max(i, j, k); return (most > 0 ? hypot(max(i, 0), max(j, 0), max(k, 0)) : most) - edge; },
    spare(x, y, z, deep, wide) { near[0] = near[1] = 1e3; if (!closed[0]) put(x + a); if (!closed[1]) put(a - x); if (!closed[2]) put(y + b); if (!closed[3]) put(b - y); if (!closed[4]) put(z + c); if (!closed[5]) put(c - z); return spare(deep, wide); }
  };
}
// A flat outline pulled along z, thick m. loops = [[[x, y], ...], ...], those inside of others are holes
export function outlineForm(loops, thick) {
  const [mx, my] = [0, 1].map(k => { const all = loops.flat().map(p => p[k]); return (min(...all) + max(...all)) / 2; });
  const lines = loops.map(l => l.map(([x, y]) => [x - mx, y - my])).flatMap(l => l.map((p, i) => [...p, ...l[(i + 1) % l.length]])).filter(([x, y, u, v]) => x !== u || y !== v);
  const known = new Map();   // it is asked for the same places at many depths
  const side = (x, y) => {
    const key = x + y * 1009.37;
    let d = known.get(key);
    if (d === undefined) { if (known.size > 5000) known.clear(); known.set(key, d = measure(x, y)); }
    return d;
  };
  const measure = (x, y) => {
    let best = Infinity, inside = false;
    for (const [x0, y0, x1, y1] of lines) {
      const u = x1 - x0, v = y1 - y0, k = max(0, min(1, ((x - x0) * u + (y - y0) * v) / (u * u + v * v))), p = x0 + u * k - x, q = y0 + v * k - y, d = p * p + q * q;
      if (d < best) best = d;
      if (y0 > y !== y1 > y && x < x0 + u * (y - y0) / v) inside = !inside;
    }
    return inside ? -sqrt(best) : sqrt(best);
  };
  return {
    at(x, y, z) { return max(side(x, y), abs(z) - thick / 2); },
    spare(x, y, z, deep, wide) { near[0] = near[1] = 1e3; put(-side(x, y)); put(thick / 2 - abs(z)); return spare(deep, wide); }
  };
}
// Standing and round: profile = [[height, radius], ...] from below up
export function roundForm(profile) {
  const bottom = profile[0][0], h = profile.at(-1)[0] - bottom;
  const r = y => { const at = y + h / 2 + bottom; for (let i = 1; i < profile.length; i++) { const [a, p] = profile[i - 1], [b, q] = profile[i]; if (at <= b || i === profile.length - 1) return p + (q - p) * max(0, min(1, (at - a) / (b - a))); } };
  return {
    at(x, y, z) { return max(hypot(x, z) - r(y), abs(y) - h / 2); },
    spare(x, y, z, deep, wide) { near[0] = near[1] = 1e3; put(r(y) - hypot(x, z)); put(h / 2 - abs(y)); return spare(deep, wide); }
  };
}

// ---- Material: the same as before, only where something broke off it is rough inside
const INSIDE = `
varying float vFresh; varying vec3 vTorn; uniform vec3 inside;
float dice3(vec3 p) { p = fract(p * vec3(0.1031, 0.1137, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float lump3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(dice3(i), dice3(i + vec3(1, 0, 0)), f.x), mix(dice3(i + vec3(0, 1, 0)), dice3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(dice3(i + vec3(0, 0, 1)), dice3(i + vec3(1, 0, 1)), f.x), mix(dice3(i + vec3(0, 1, 1)), dice3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float grit3(vec3 p) { return lump3(p * 110.0) * 0.5 + lump3(p * 270.0) * 0.3 + lump3(p * 45.0) * 0.4; }`;
export function breakable(base, color) {
  const m = base.clone(), before = base.onBeforeCompile, key = base.customProgramCacheKey();
  m.defines = { ...base.defines };   // clone() forgets them, see close.js
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.uniforms.inside = { value: new THREE.Vector3(...color) };
    s.vertexShader = 'attribute float fresh; varying float vFresh; varying vec3 vTorn;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFresh = fresh; vTorn = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + INSIDE)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
float broke = 0.0, crumb = 0.0;
if (vFresh > 0.001) {
  crumb = grit3(vTorn);
  broke = smoothstep(0.42, 0.52, vFresh + (crumb - 0.6) * 0.55 * step(vFresh, 0.999));
  float stone = smoothstep(0.62, 0.7, lump3(vTorn * 62.0 + 7.0));   // gravel in it
  vec3 raw = inside * (0.62 + 0.62 * crumb) * mix(vec3(1.0), vec3(0.74, 0.72, 0.7) + 0.5 * dice3(floor(vTorn * 40.0)), stone * 0.7);
  diffuseColor.rgb = mix(diffuseColor.rgb, raw, broke);
  roughnessFactor = mix(roughnessFactor, 0.96, broke);
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (broke > 0.0) {
  float e = 0.0012;
  vec3 slope = vec3(grit3(vTorn + vec3(e, 0, 0)), grit3(vTorn + vec3(0, e, 0)), grit3(vTorn + vec3(0, 0, e))) - crumb;
  float close3 = 1.0 - smoothstep(4.0, 14.0, length(vViewPosition));
  normal = normalize(mix(normal, normalize(nonPerturbedNormal - (viewMatrix * vec4(slope, 0.0)).xyz * 4.5 * close3), broke));
}`);
  };
  m.customProgramCacheKey = () => key + ' breaks';
  return m;
}

// ---- Triangles in one buffer, each part in a place of its own, so only what changed goes to the graphics card
const SIZES = { position: 3, normal: 3, uv: 2, color: 3, fresh: 1 };
function createSoup(mesh, sphere) {
  let room = 0, used = 0, arrays = {};
  function grow(need) {
    room = max(6000, need, room * 2);
    const g = new THREE.BufferGeometry();
    for (const k in SIZES) {
      const list = new Float32Array(room * SIZES[k]);
      if (arrays[k]) list.set(arrays[k].array);
      g.setAttribute(k, arrays[k] = new THREE.BufferAttribute(list, SIZES[k]).setUsage(THREE.DynamicDrawUsage));
    }
    g.boundingSphere = sphere;
    mesh.geometry?.dispose();
    mesh.geometry = g;
  }
  const touch = (from, count) => { for (const k in SIZES) { const a = arrays[k]; a.addUpdateRange(from * SIZES[k], count * SIZES[k]); a.needsUpdate = true; } };
  return {
    // part = { from, room } that belongs to whoever asks, data = arrays by name
    write(part, data, count) {
      if (count > part.room) {
        if (part.room) { arrays.position.array.fill(0, part.from * 3, (part.from + part.room) * 3); touch(part.from, part.room); }
        const want = Math.ceil(count * 1.25 / 3) * 3;
        if (used + want > room) grow(used + want);
        part.from = used; part.room = want; used += want;
      }
      if (!part.room) return;
      for (const k in SIZES) { const s = SIZES[k]; arrays[k].array.set(data[k].subarray(0, count * s), part.from * s); if (k === 'position') arrays[k].array.fill(0, (part.from + count) * s, (part.from + part.room) * s); }
      touch(part.from, part.room);
      mesh.geometry.setDrawRange(0, used);
    }
  };
}
// Where triangles are put together before they go into the soup
const pad = { count: 0, room: 0, data: {} };
function space(more) {
  if (pad.count + more <= pad.room) return;
  pad.room = max(4096, (pad.count + more) * 2);
  for (const k in SIZES) { const list = new Float32Array(pad.room * SIZES[k]); if (pad.data[k]) list.set(pad.data[k]); pad.data[k] = list; }
}

// ---- Flat polygons with everything their corners have: x, y, z in the thing, then normal, uv, colour
const FULL = 11;
function split(poly, axis, at, keepLow) {
  const low = [], high = [], n = poly.length / FULL;
  for (let i = 0; i < n; i++) {
    const a = i * FULL, b = (i + 1) % n * FULL, p = poly[a + axis] - at, q = poly[b + axis] - at;
    const copy = to => { for (let k = 0; k < FULL; k++) to.push(poly[a + k]); };
    if (p <= 0) copy(low);
    if (p >= 0) copy(high);
    if (p < 0 && q > 0 || p > 0 && q < 0) { const t = p / (p - q); for (let k = 0; k < FULL; k++) { const v = poly[a + k] + (poly[b + k] - poly[a + k]) * t; low.push(v); high.push(v); } }
  }
  const solid = l => l.length >= 3 * FULL ? l : null;
  return keepLow ? [solid(low), solid(high)] : [solid(high), solid(low)];
}
// What is left of the polygons outside of a box
function cut(polys, lo, hi) {
  const out = [];
  for (let poly of polys) {
    let away = false;
    for (let k = 0; k < 3 && !away; k++) { let a = Infinity, b = -Infinity; for (let i = k; i < poly.length; i += FULL) { a = min(a, poly[i]); b = max(b, poly[i]); } away = b <= lo[k] || a >= hi[k]; }
    if (away) { out.push(poly); continue; }
    for (let k = 0; k < 3 && poly; k++) {
      let rest;
      [rest, poly] = split(poly, k, lo[k], true); if (rest) out.push(rest);
      if (!poly) break;
      [rest, poly] = split(poly, k, hi[k], false); if (rest) out.push(rest);
    }
  }
  return out;
}

const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Vector3(), local = new THREE.Ray(), turn = new THREE.Matrix3();
const CORNER = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], EDGE = [[0, 1], [1, 2], [3, 2], [0, 3], [4, 5], [5, 6], [7, 6], [4, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
const NODE = CORNER.map(([x, y, z]) => x + y * M + z * M * M), points = new Float32Array(36);

function createBlock({ mesh, from = 0, count = Infinity, size, frame = new THREE.Matrix4(), edge = 0, closed = [], form = null, target = null, walls = [], core = true, material }) {
  const cells = size.map(s => max(5, round(s / CELL))), step = size.map((s, i) => s / cells[i]), half = size.map(s => s / 2), many = cells.map(n => Math.ceil((n + 1) / N)), chunks = new Map(), dirty = new Set();
  const thin = min(...size), deep = core ? min(DEEP, thin * 0.3) : 1e3, back = frame.clone().invert(), shape = form ?? boxForm(size, min(edge, thin / 2.2), [...closed]), bounds = new THREE.Box3(new THREE.Vector3(...half).negate(), new THREE.Vector3(...half)).applyMatrix4(frame);
  const node = (k, i) => (i - 0.5) * step[k] - half[k], whole = walls.map(b => ({ min: { ...b.min }, max: { ...b.max } })), slow = target?.raycast;
  let polys = null, ways = null, soup = null, seen = null, kept = null, flat = { from: 0, room: 0 }, cutAway = false, hidden = false;

  const chunkAt = (i, j, k) => chunks.get(i + many[0] * (j + many[1] * k));
  // How far the surface is from a place in the thing, with everything that broke off
  function field(x, y, z) {
    const a = (x + half[0]) / step[0] + 0.5, b = (y + half[1]) / step[1] + 0.5, c = (z + half[2]) / step[2] + 0.5, i = floor(a), j = floor(b), k = floor(c);
    if (chunks.size && i >= 0 && j >= 0 && k >= 0 && i <= cells[0] && j <= cells[1] && k <= cells[2]) {
      const list = chunkAt(floor(i / N), floor(j / N), floor(k / N))?.list;
      if (list) {
        const o = i % N + (j % N) * M + (k % N) * M * M, u = a - i, s = b - j, t = c - k, row = o => list[o] + (list[o + 1] - list[o]) * u, sheet = o => { const p = row(o); return p + (row(o + M) - p) * s; }, p = sheet(o);
        return p + (sheet(o + M * M) - p) * t;
      }
    }
    return shape.at(x, y, z);
  }
  function make(ci, cj, ck) {
    const list = new Float32Array(M * M * M);
    for (let k = 0, o = 0; k < M; k++) for (let j = 0; j < M; j++) for (let i = 0; i < M; i++, o++) list[o] = shape.at(node(0, ci * N + i), node(1, cj * N + j), node(2, ck * N + k));
    return { list, ci, cj, ck, part: { from: 0, room: 0 }, clipped: false };
  }
  // The triangles it was made of. They leave the mesh they came from, which may have many other things in it
  function open() {
    const g = mesh.geometry, { position: P, normal: O, uv: U, color: C } = g.attributes, n = min(count, (g.index?.count ?? P.count) - from), id = g.index ? i => g.index.getX(i) : i => i, world = new THREE.Matrix4().multiplyMatrices(back, mesh.matrixWorld);
    turn.getNormalMatrix(mesh.matrixWorld);
    polys = []; ways = [];
    for (let t = 0; t < n; t += 3) {
      const poly = [];
      for (let c = 0; c < 3; c++) {
        const i = id(from + t + c);
        v.fromBufferAttribute(P, i).applyMatrix4(world); w.fromBufferAttribute(O, i).applyMatrix3(turn).normalize();
        poly.push(v.x, v.y, v.z, w.x, w.y, w.z, U ? U.getX(i) : 0, U ? U.getY(i) : 0, C ? C.getX(i) : 1, C ? C.getY(i) : 1, C ? C.getZ(i) : 1);
      }
      polys.push(poly);
      learn(poly);
    }
    ways.sort((a, b) => b.area - a.area);
    ways = ways.filter(o => o.area > ways[0].area * 0.004).slice(0, 40);
    seen = new THREE.Mesh(undefined, material);
    seen.castShadow = mesh.castShadow; seen.receiveShadow = true; seen.matrixAutoUpdate = false; seen.raycast = () => {}; seen.userData.steady = STEADY; seen.name = 'broken';
    soup = createSoup(seen, bounds.getBoundingSphere(new THREE.Sphere()));
  }
  // How its picture lies on each of its sides: uv = u0 + place * u
  function learn(p) {
    const e = [1, 2].map(i => [0, 1, 2].map(k => p[i * FULL + k] - p[k])), n = [e[0][1] * e[1][2] - e[0][2] * e[1][1], e[0][2] * e[1][0] - e[0][0] * e[1][2], e[0][0] * e[1][1] - e[0][1] * e[1][0]], area = hypot(...n);
    if (area < 1e-9) return;
    const unit = n.map(x => x / area), old = ways.find(o => o.n[0] * unit[0] + o.n[1] * unit[1] + o.n[2] * unit[2] > 0.9999);
    if (old) { old.area += area; return; }
    const a = e[0], b = e[1], aa = a[0] ** 2 + a[1] ** 2 + a[2] ** 2, bb = b[0] ** 2 + b[1] ** 2 + b[2] ** 2, ab = a[0] * b[0] + a[1] * b[1] + a[2] * b[2], det = aa * bb - ab * ab;
    const grad = c => { const s = p[FULL + c] - p[c], t = p[2 * FULL + c] - p[c]; return [0, 1, 2].map(k => (a[k] * (bb * s - ab * t) + b[k] * (aa * t - ab * s)) / det); }, u = grad(6), s = grad(7);
    ways.push({ n: unit, area, u, v: s, u0: p[6] - u[0] * p[0] - u[1] * p[1] - u[2] * p[2], v0: p[7] - s[0] * p[0] - s[1] * p[1] - s[2] * p[2], color: p.slice(8, 11) });
  }
  function hide() {
    hidden = true;
    mesh.userData.steady ??= 12;
    if (!from && count === Infinity) { mesh.visible = false; return; }
    const P = mesh.geometry.attributes.position;
    kept = P.array.slice(from * 3, (from + count) * 3);
    P.array.fill(0, from * 3, (from + count) * 3);
    P.addUpdateRange(from * 3, count * 3); P.needsUpdate = true;
  }
  function flats() {
    pad.count = 0;
    for (const p of polys) {
      const n = p.length / FULL;
      space((n - 2) * 3);
      for (let i = 1; i < n - 1; i++) for (const c of [0, i, i + 1]) {
        const o = c * FULL, k = pad.count++, d = pad.data;
        v.set(p[o], p[o + 1], p[o + 2]).applyMatrix4(frame).toArray(d.position, k * 3);
        for (let a = 0; a < 3; a++) { d.normal[k * 3 + a] = p[o + 3 + a]; d.color[k * 3 + a] = p[o + 8 + a]; }
        d.uv[k * 2] = p[o + 6]; d.uv[k * 2 + 1] = p[o + 7]; d.fresh[k] = 0;
      }
    }
    soup.write(flat, pad.data, pad.count);
  }
  // The surface of one chunk
  function skin({ list, ci, cj, ck, part }) {
    const ni = min(N, cells[0] + 1 - ci * N), nj = min(N, cells[1] + 1 - cj * N), nk = min(N, cells[2] + 1 - ck * N), x0 = node(0, ci * N), y0 = node(1, cj * N), z0 = node(2, ck * N), [sx, sy, sz] = step;
    pad.count = 0;
    for (let k = 0; k < nk; k++) for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
      const o = i + j * M + k * M * M;
      let kind = 0;
      for (let c = 0; c < 8; c++) if (list[o + NODE[c]] < 0) kind |= 1 << c;
      if (!kind || kind === 255) continue;
      for (let t = kind << 4; triTable[t] !== -1; t += 3) {
        for (let c = 0; c < 3; c++) {
          const [a, b] = EDGE[triTable[t + 2 - c]], p = list[o + NODE[a]], s = list[o + NODE[b]], m = p / (p - s), A = CORNER[a], B = CORNER[b];
          points[c * 3] = x0 + (i + A[0] + (B[0] - A[0]) * m) * sx; points[c * 3 + 1] = y0 + (j + A[1] + (B[1] - A[1]) * m) * sy; points[c * 3 + 2] = z0 + (k + A[2] + (B[2] - A[2]) * m) * sz;
        }
        const ax = points[3] - points[0], ay = points[4] - points[1], az = points[5] - points[2], bx = points[6] - points[0], by = points[7] - points[1], bz = points[8] - points[2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const l = hypot(nx, ny, nz);
        if (l < 1e-10) continue;
        nx /= l; ny /= l; nz /= l;
        let way = ways[0], best = -2;
        for (const o of ways) { const d = o.n[0] * nx + o.n[1] * ny + o.n[2] * nz; if (d > best + 1e-4) { best = d; way = o; } }
        w.set(nx, ny, nz).transformDirection(frame);
        space(3);
        const d = pad.data;
        for (let c = 0; c < 3; c++) {
          const n = pad.count++, x = points[c * 3], y = points[c * 3 + 1], z = points[c * 3 + 2];
          v.set(x, y, z).applyMatrix4(frame).toArray(d.position, n * 3); w.toArray(d.normal, n * 3);
          d.uv[n * 2] = way.u0 + way.u[0] * x + way.u[1] * y + way.u[2] * z; d.uv[n * 2 + 1] = way.v0 + way.v[0] * x + way.v[1] * y + way.v[2] * z;
          d.color[n * 3] = way.color[0]; d.color[n * 3 + 1] = way.color[1]; d.color[n * 3 + 2] = way.color[2];
          d.fresh[n] = max(0, min(1, (-shape.at(x, y, z) - 0.003) / 0.005));
        }
      }
    }
    soup.write(part, pad.data, pad.count);
  }

  const block = {
    bounds, core, target, shape, frame, size, chunks, field,
    get broken() { return chunks.size > 0; },
    get mesh() { return hidden ? seen : null; },   // what is drawn instead of it
    // Cuts a lump out. lost(x, y, z, size) gets some of the places in the world that were full before, and how much a cell holds
    bite({ planes, x, y, z, far }, lost) {
      v.set(x, y, z).applyMatrix4(back);
      const c = v.toArray(), lo = c.map((p, k) => max(0, floor((p - far + half[k]) / step[k] + 0.5))), hi = c.map((p, k) => min(cells[k] + 1, Math.ceil((p + far + half[k]) / step[k] + 0.5)));
      if (lo.some((a, k) => a > hi[k])) return 0;
      let gone = 0;
      const e = frame.elements, first = lo.map(a => max(0, floor((a - 1) / N))), last = hi.map((a, k) => min(many[k] - 1, floor(a / N)));
      for (let ck = first[2]; ck <= last[2]; ck++) for (let cj = first[1]; cj <= last[1]; cj++) for (let ci = first[0]; ci <= last[0]; ci++) {
        const id = ci + many[0] * (cj + many[1] * ck), old = chunks.get(id), chunk = old ?? make(ci, cj, ck), { list } = chunk;
        let changed = false;
        for (let k = max(0, lo[2] - ck * N); k <= min(N, hi[2] - ck * N); k++) for (let j = max(0, lo[1] - cj * N); j <= min(N, hi[1] - cj * N); j++) for (let i = max(0, lo[0] - ci * N); i <= min(N, hi[0] - ci * N); i++) {
          const o = i + j * M + k * M * M, f = list[o], a = node(0, ci * N + i), b = node(1, cj * N + j), d = node(2, ck * N + k);
          const X = e[0] * a + e[4] * b + e[8] * d + e[12], Y = e[1] * a + e[5] * b + e[9] * d + e[13], Z = e[2] * a + e[6] * b + e[10] * d + e[14];
          let g = Infinity;
          for (let p = 0; p < planes.length; p += 4) { const t = planes[p + 3] - planes[p] * (X - x) - planes[p + 1] * (Y - y) - planes[p + 2] * (Z - z); if (t < g) g = t; }
          if (g <= f - 0.012) continue;
          g += noise(X * 38, Y * 38, Z * 38) * 0.006;
          if (core && g > f) g = min(g, shape.spare(a, b, d, deep, WIDE));
          if (g <= f) continue;
          if (f < 0 && g >= 0 && i < N && j < N && k < N) { gone++; lost?.(X, Y, Z); }
          list[o] = g; changed = true;
        }
        if (!changed) continue;
        if (!old) chunks.set(id, chunk);
        dirty.add(chunk);
      }
      if (dirty.size && !cutAway) { cutAway = true; if (target) target.raycast = raycast; }
      return gone * step[0] * step[1] * step[2];
    },
    // Pieces that hold on to nothing any more fall too. Only around the place, `far` m
    loose({ x, y, z }, far, lost) {
      v.set(x, y, z).applyMatrix4(back);
      const c = v.toArray(), lo = c.map((p, k) => max(0, floor((p - far + half[k]) / step[k] + 0.5))), n = c.map((p, k) => min(cells[k] + 1, Math.ceil((p + far + half[k]) / step[k] + 0.5)) - lo[k] + 1);
      if (n.some(k => k < 1)) return 0;
      const [a, b, d] = n, full = new Uint8Array(a * b * d), todo = [];
      for (let k = 0, o = 0; k < d; k++) for (let j = 0; j < b; j++) for (let i = 0; i < a; i++, o++) {
        const p = lo[0] + i, r = lo[1] + j, s = lo[2] + k, list = chunkAt(floor(p / N), floor(r / N), floor(s / N))?.list;
        if ((list ? list[p % N + r % N * M + s % N * M * M] : shape.at(node(0, p), node(1, r), node(2, s))) >= 0) continue;
        full[o] = 1;
        if (i === 0 || j === 0 || k === 0 || i === a - 1 || j === b - 1 || k === d - 1) { full[o] = 2; todo.push(o); }
      }
      while (todo.length) {
        const o = todo.pop(), i = o % a, j = floor(o / a) % b, k = floor(o / a / b);
        if (i > 0 && full[o - 1] === 1) { full[o - 1] = 2; todo.push(o - 1); } if (i < a - 1 && full[o + 1] === 1) { full[o + 1] = 2; todo.push(o + 1); }
        if (j > 0 && full[o - a] === 1) { full[o - a] = 2; todo.push(o - a); } if (j < b - 1 && full[o + a] === 1) { full[o + a] = 2; todo.push(o + a); }
        if (k > 0 && full[o - a * b] === 1) { full[o - a * b] = 2; todo.push(o - a * b); } if (k < d - 1 && full[o + a * b] === 1) { full[o + a * b] = 2; todo.push(o + a * b); }
      }
      let gone = 0;
      for (let o = 0; o < full.length; o++) {
        if (full[o] !== 1) continue;
        const p = lo[0] + o % a, r = lo[1] + floor(o / a) % b, s = lo[2] + floor(o / a / b);
        // A number on the border belongs to more chunks
        for (const ck of new Set([floor(s / N), floor((s - 1) / N)])) for (const cj of new Set([floor(r / N), floor((r - 1) / N)])) for (const ci of new Set([floor(p / N), floor((p - 1) / N)])) {
          if (ci < 0 || cj < 0 || ck < 0 || ci >= many[0] || cj >= many[1] || ck >= many[2]) continue;
          const id = ci + many[0] * (cj + many[1] * ck), chunk = chunks.get(id) ?? make(ci, cj, ck);
          chunks.set(id, chunk); dirty.add(chunk);
          chunk.list[p - ci * N + (r - cj * N) * M + (s - ck * N) * M * M] = 0.3 * step[0];
        }
        gone++; w.set(node(0, p), node(1, r), node(2, s)).applyMatrix4(frame); lost?.(w.x, w.y, w.z);
      }
      return gone * step[0] * step[1] * step[2];
    },
    // Draws what changed, no more than fits before the time `end`
    draw(end) {
      if (!dirty.size) return;
      let done = 0, fresh = false;
      if (!polys) { open(); if (performance.now() > end) return; }
      for (const chunk of dirty) {
        if (done && performance.now() > end) break;
        if (!chunk.clipped) {
          const { ci, cj, ck } = chunk, at = [ci, cj, ck];
          // A little over the border, so that no light comes through, but nothing stays between two chunks
          const over = (k, way) => { const n = [ci, cj, ck]; n[k] += way; return chunkAt(...n)?.clipped ? 0.0004 : -0.0004; };
          chunk.clipped = fresh = true;
          polys = cut(polys, at.map((c, k) => c ? node(k, c * N) - over(k, -1) : -1e3), at.map((c, k) => c < many[k] - 1 ? node(k, (c + 1) * N) + over(k, 1) : 1e3));
        }
        skin(chunk);
        dirty.delete(chunk); done++;
      }
      if (!hidden) hide();   // now the new one stands there
      if (fresh) flats();
    },
    get waits() { return dirty.size; },
    // What stops people ends where the thing ends now. Only for one that stands along the axes and is the whole box
    shrink() {
      if (!walls.length || !core || form) return;
      const e = frame.elements, axis = k => [0, 1, 2].find(i => abs(e[k * 4 + i]) > 0.999);
      const to = [0, 1, 2].map(axis);
      if (to.includes(undefined)) return;
            for (let k = 0; k < 3; k++) for (const s of [-1, 1]) {
        const a = (k + 1) % 3, b = (k + 2) % 3;
        let empty = 0;
        const has = i => { const at = [0, 0, 0]; at[k] = i; for (at[a] = 1; at[a] <= cells[a]; at[a]++) for (at[b] = 1; at[b] <= cells[b]; at[b]++) { const list = chunkAt(floor(at[0] / N), floor(at[1] / N), floor(at[2] / N))?.list; if (!list || list[at[0] % N + at[1] % N * M + at[2] % N * M * M] < 0) return true; } return false; };
        while (empty < min(WIDE / step[k] + 1, cells[k] / 2 - 1) && !has(s < 0 ? 1 + empty : cells[k] - empty)) empty++;
        if (!empty) continue;
        const world = to[k], up = e[k * 4 + world] * s > 0, name = 'xyz'[world], edge = (up ? bounds.max : bounds.min)[name] - (up ? 1 : -1) * empty * step[k];
        for (const wall of walls) if (up) wall.max[name] = min(wall.max[name], edge); else wall.min[name] = max(wall.min[name], edge);
      }
    },
    mend() {
      if (!chunks.size) return;
      chunks.clear(); dirty.clear();
      if (cutAway && target) target.raycast = slow;
      cutAway = false;
      walls.forEach((b, i) => { Object.assign(b.min, whole[i].min); Object.assign(b.max, whole[i].max); });
      if (!polys) return;
      if (!hidden) {} else if (kept) { const P = mesh.geometry.attributes.position; P.array.set(kept, from * 3); P.addUpdateRange(from * 3, count * 3); P.needsUpdate = true; kept = null; } else mesh.visible = true;
      seen.removeFromParent(); seen.geometry.dispose();
      hidden = false; polys = ways = soup = seen = null; flat = { from: 0, room: 0 };
    }
  };
  // The nearest place where a ray meets what is left
  function raycast(caster, hits) {
    local.copy(caster.ray).applyMatrix4(back);
    const { origin: o, direction: d } = local;
    let from = caster.near, to = caster.far;
    for (let k = 0; k < 3; k++) {
      const p = o.getComponent(k), r = d.getComponent(k), h = half[k] + 0.001;
      if (abs(r) < 1e-9) { if (abs(p) > h) return; continue; }
      const a = (-h - p) / r, b = (h - p) / r;
      from = max(from, min(a, b)); to = min(to, max(a, b));
    }
    if (from > to) return;
    const at = t => field(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t), little = CELL * 0.4;
    let t = from, last = at(t);
    if (last < 0) { if (from > caster.near) t = from; else return; }   // it begins inside
    else for (;;) {
      if (t >= to) return;
      const next = min(to, t + max(little, last * 0.5)), f = at(next);
      if (f < 0) { let a = t, b = next; for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (at(m) < 0) b = m; else a = m; } t = b; break; }
      t = next; last = f;
    }
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, s = CELL * 0.6;
    q.set(field(x + s, y, z) - field(x - s, y, z), field(x, y + s, z) - field(x, y - s, z), field(x, y, z + s) - field(x, y, z - s));
    if (q.lengthSq() < 1e-12) q.copy(d).negate();
    q.normalize().transformDirection(frame);
    hits.push({ distance: t, point: caster.ray.at(t, new THREE.Vector3()), object: target, face: { normal: q.clone().transformDirection(turned.copy(target.matrixWorld).invert()) }, uv: null });
  }
  const turned = new THREE.Matrix4();
  return block;
}

// A lump with flat sides, always the same for the same number. planes = normal and distance of each side
function lump({ p: [x, y, z], r, s }) {
  const planes = [], many = 13, a = hash(s) * 2 * PI, b = Math.acos(2 * hash(s + 1) - 1), turn = new THREE.Euler(a, b, hash(s + 2) * 2 * PI);
  let far = 0;
  for (let i = 0; i < many; i++) {
    const h = 1 - 2 * (i + 0.5) / many, o = sqrt(1 - h * h), k = i * 2.39996;
    v.set(Math.cos(k) * o, h, Math.sin(k) * o).applyEuler(turn);
    const d = r * (0.74 + 0.42 * hash(s + 3 + i));
    planes.push(v.x, v.y, v.z, d); far = max(far, d);
  }
  return { planes, x, y, z, far: far * 1.35 + 0.01 };
}

// Small stones for everything that falls
function stone() {
  const g = new THREE.IcosahedronGeometry(1, 0), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); v.multiplyScalar(0.55 + 0.75 * lattice(round(v.x * 50), round(v.y * 50), round(v.z * 50))); P.setXYZ(i, v.x, v.y * 0.8, v.z * 1.15); }
  g.computeVertexNormals();
  return g;
}

let warmed = false;
// walls = boxes on which pieces stay lying (person.walls), floor = y of the ground, random = only for what is not told to others
export function createCrumble(scene, { walls = [], floor: ground = 0 } = {}) {
  const blocks = [], shreds = [], kinds = new Map(), marks = new Map(), pits = [], pieces = [], waiting = [], owned = new Set(), free = new THREE.Object3D(), tint = new THREE.Color();
  let rubble = null, turn = 0, moving = false;
  const solidAt = (x, y, z, all = false) => { for (const b of blocks) { if (!b.core && !all || x < b.bounds.min.x || x > b.bounds.max.x || y < b.bounds.min.y || y > b.bounds.max.y || z < b.bounds.min.z || z > b.bounds.max.z) continue; v.set(x, y, z).applyMatrix4(b.back); if (b.field(v.x, v.y, v.z) < 0) return true; } return false; };

  // How much of the surroundings is empty: 0 = the middle of a wall, 0.5 = an edge, 0.75 = a corner
  const ball = Array.from({ length: 48 }, (_, i) => { const h = 1 - 2 * (i % 24 + 0.5) / 24, o = sqrt(1 - h * h), k = i * 2.39996, r = i < 24 ? 0.03 : 0.065; return [Math.cos(k) * o * r, h * r, Math.sin(k) * o * r]; });
  function openAt({ x, y, z }) { let full = 0; for (const [i, j, k] of ball) if (y + j < ground || solidAt(x + i, y + j, z + k, true)) full++; return max(0, 1 - 2 * full / ball.length); }
  const marksOf = surface => {
    if (!marks.has(surface)) { const m = createMarks(surface, { most: 1200 }); scene.add(m.mesh); marks.set(surface, m); }
    return marks.get(surface);
  };
  function throwOff(places, volume, color, { x, y, z }, n) {
    const many = min(18, round(3 + volume * 60000)), size = Math.cbrt(volume / many) * 0.75;
    for (let i = 0; i < many && places.length; i++) {
      const [px, py, pz] = places[floor(random() * places.length)], s = min(0.036, max(0.005, size * (0.3 + random() ** 2 * 1.5)));
      const piece = { x: px + n[0] * 0.02, y: py, z: pz + n[2] * 0.02, vx: n[0] * (0.4 + random() * 1.5) + (random() - 0.5) * 1.1, vy: n[1] * 0.8 + random() * 1.4 - 0.3, vz: n[2] * (0.4 + random() * 1.5) + (random() - 0.5) * 1.1, a: random() * 6, b: random() * 6, wa: (random() - 0.5) * 24, wb: (random() - 0.5) * 24, s, n, color, still: false, wide: 0.7 + random() * 0.6 };
      const at = pieces.length < PIECES ? pieces.length : turn;
      if (at === turn && pieces.length === PIECES) turn = (turn + 1) % PIECES;
      pieces[at] = piece; paint(at); moving = true;
    }
  }
  function paint(i) { const { color } = pieces[i], k = 0.75 + 0.4 * hash(i); rubble.setColorAt(i, tint.setRGB(color[0] * k, color[1] * k, color[2] * k)); rubble.instanceColor.addUpdateRange(i * 3, 3); rubble.instanceColor.needsUpdate = true; }
  function under(p) { let top = ground; for (const wall of walls) { const { min: a, max: b } = wall; if (b.y > top && b.y <= p.y + 0.02 && p.x > a.x && p.x < b.x && p.z > a.z && p.z < b.z && (!owned.has(wall) || solidAt(p.x, b.y - 0.03, p.z))) top = b.y; } return top; }
  function fall(dt) {
    if (!moving) return;
    moving = false;
    pieces.forEach((p, i) => {
      if (p.done) return;
      p.done = p.still;   // drawn once more where it stays, then nothing is done for it
      if (!p.still) {
        moving = true;
        for (let left = min(dt, 0.1); left > 1e-6; left -= 0.012) {
          const h = min(left, 0.012);
          p.vy -= 9.81 * h;
          const y = under(p) + p.s * 0.55;
          p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h; p.a += p.wa * h; p.b += p.wb * h;
          if (p.y <= y) {
            p.y = y;
            if (p.vy > -0.6) { p.still = hypot(p.vx, p.vz) < 0.15; p.vy = 0; p.vx *= 0.7; p.vz *= 0.7; p.wa *= 0.6; p.wb *= 0.6; } else { p.vy *= -0.28; p.vx *= 0.6; p.vz *= 0.6; p.wa *= 0.7; p.wb *= 0.7; }
          } else if (solidAt(p.x, p.y, p.z)) { p.x += p.n[0] * 0.012; p.z += p.n[2] * 0.012; p.vx = p.n[0] * 0.5 + p.vx * 0.2; p.vz = p.n[2] * 0.5 + p.vz * 0.2; if (!p.n[0] && !p.n[2]) { p.y += 0.012; p.vy = abs(p.vy) * 0.3; } }
        }
      }
      free.position.set(p.x, p.y, p.z); free.rotation.set(p.a, p.b, 0); free.scale.set(p.s * p.wide, p.s, p.s / p.wide); free.updateMatrix();
      rubble.setMatrixAt(i, free.matrix); rubble.instanceMatrix.addUpdateRange(i * 16, 16); rubble.instanceMatrix.needsUpdate = true;
    });
    rubble.count = pieces.length;
  }

  const crumble = {
    blocks, pits, onBreak: null,
    counts: () => true,    // counts(gun) = false: what it hits is told by somebody else, apply() does it
    get pieces() { return pieces; },
    get chunks() { let n = 0; for (const b of blocks) n += b.chunks.size; return n; },
    solidAt,
    // One thing that can break, all of it before the picture is made ready (stage.start, stage.visit):
    //   mesh, from, count   its triangles: a mesh of its own, or a part of one with more things in it (which corners, only without an index)
    //   size, frame         [w, h, d] of the box around it and where its middle is, turned any way, never stretched
    //   edge                m by which the edges of the box are round. closed = its sides [-x, x, -y, y, -z, z] where nobody gets or that lean on something: nothing breaks from there. form = another shape, see boxForm()
    //   target              the mesh bullets hit there, gets its own raycast() once it is broken. walls = boxes of person.walls that belong to it, they shrink with it
    //   core                false: all of it may go, for paint, tiles and boards that lie on another one
    //   surface             'concrete' or 'clay', color = inside of it, as light
    add({ surface = 'concrete', color = BROKEN[surface] ?? BROKEN.concrete, ...spec }) {
      const { material } = spec.mesh, key = material.uuid + color;
      if (!kinds.has(key)) {
        const own = breakable(material, color), ghost = new THREE.Mesh(new THREE.BufferGeometry(), own);
        for (const k in SIZES) ghost.geometry.setAttribute(k, new THREE.BufferAttribute(new Float32Array(3 * SIZES[k]), SIZES[k]));
        ghost.visible = false; ghost.castShadow = ghost.receiveShadow = true; ghost.raycast = () => {};
        scene.add(ghost);   // so that its program is made with all the others
        kinds.set(key, own);
      }
      if (!rubble) {
        rubble = new THREE.InstancedMesh(stone(), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), PIECES);
        rubble.setColorAt(0, tint.set('#fff')); rubble.count = 0; rubble.frustumCulled = false; rubble.receiveShadow = true; rubble.raycast = () => {};
        scene.add(rubble);
      }
      marksOf(surface);
      const block = createBlock({ ...spec, frame: (spec.frame ?? new THREE.Matrix4()).clone(), material: kinds.get(key) });
      Object.assign(block, { surface, color, back: block.frame.clone().invert() });
      blocks.push(block);
      for (const wall of spec.walls ?? []) owned.add(wall);
      return block;
    },
    // Triangles without a shape of their own that lie on something breakable, such as snow on a wall: those a lump touches are gone
    shred({ mesh, from = 0, count = mesh.geometry.attributes.position.count }) { shreds.push({ mesh, from, count, kept: null, bounds: null }); },
    // After the last add(): sides of boxes that lean on another one or stand on the ground do not break off. Without it a wall of more boxes could be shot through where they meet
    join() {
      for (const b of blocks) {
        const { closed } = b.shape;
        if (!closed || !b.core) continue;
        for (let s = 0; s < 6; s++) {
          let all = true;
          for (const [i, j] of [[0, 0], [-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) {
            const k = s >> 1, at = [0, 0, 0];
            at[k] = (s & 1 ? 1 : -1) * (b.size[k] / 2 + 0.015); at[(k + 1) % 3] = i * b.size[(k + 1) % 3] / 2; at[(k + 2) % 3] = j * b.size[(k + 2) % 3] / 2;
            q.set(...at).applyMatrix4(b.frame);
            if (q.y > ground && !solidAt(q.x, q.y, q.z)) { all = false; break; }
          }
          if (all) closed[s] = true;
        }
      }
      warm();
    },
    // For `mark` of gun.target(): decides what a bullet does here
    hit({ point, normal, speed, surface }, gun) {
      if (!crumble.counts(gun)) return true;
      const power = min(2.2, Math.cbrt((gun?.bullet?.mass ?? 0.008) * speed * speed / 2 / PISTOL)), open = openAt(point), dug = pits.filter(p => hypot(p[0] - point.x, p[1] - point.y, p[2] - point.z) < 0.055).length;
      const mm = x => round(x * 1000) / 1000, n = [normal.x, normal.y, normal.z].map(mm), s = floor(random() * 1e6);
      if (open < 0.1 && dug < 2 && power < 1.7 || crumble.chunks > MOST) { const pit = { p: [point.x, point.y, point.z].map(x => round(x * 1e4) / 1e4), n, r: 0, k: mm(power), s, on: surface }; crumble.apply(pit); crumble.onBreak?.(pit); return true; }
      const r = 0.038 * power * (0.8 + 0.5 * random()) * (1 + 1.7 * open), out = 0.3 * r;
      const bite = { p: [point.x + normal.x * out, point.y + normal.y * out, point.z + normal.z * out].map(mm), n, r: mm(r), k: mm(power), s, on: surface };
      crumble.apply(bite); crumble.onBreak?.(bite);
      return true;
    },
    // { p: place, n: way out of the wall, r: size of the lump in m, 0 = only a mark, k: how strong, s: a number that says how it looks, on: surface }
    apply({ p, n, r, k = 1, s = 0, on }) {
      if (!r) { marksOf(marks.has(on) ? on : 'concrete').add(v.set(...p), w.set(...n), { size: 0.8 + 0.3 * k }); pits.push(p); if (pits.length > 400) pits.shift(); return; }
      waiting.push({ p, n, r, s });
    },
    update(dt) {
      const end = performance.now() + SPEND;
      while (waiting.length && performance.now() < end) strike(waiting.shift());
      if (performance.now() < end) for (const b of blocks) {
        if (!b.waits) continue;
        b.draw(end);
        if (b.mesh && !b.mesh.parent) scene.add(b.mesh);
        if (performance.now() > end) break;
      }
      fall(dt);
    },
    clear() {
      for (const b of blocks) b.mend();
      for (const o of shreds) if (o.kept) { const P = o.mesh.geometry.attributes.position; P.array.set(o.kept, o.from * 3); P.addUpdateRange(o.from * 3, o.count * 3); P.needsUpdate = true; o.kept = null; }
      for (const m of marks.values()) m.clear();
      waiting.length = pits.length = pieces.length = turn = 0; moving = false;
      if (rubble) rubble.count = 0;
    }
  };
  function strike({ p, n, r, s }) {
    const cutter = lump({ p, r, s }), { far } = cutter, [x, y, z] = p, places = [];
    let volume = 0, color = null;
    const lost = (a, b, c) => { places.push([a, b, c]); };
    for (const b of blocks) {
      if (x + far < b.bounds.min.x || x - far > b.bounds.max.x || y + far < b.bounds.min.y || y - far > b.bounds.max.y || z + far < b.bounds.min.z || z - far > b.bounds.max.z) continue;
      let gone = b.bite(cutter, lost);
      if (gone && b.core) { gone += b.loose(cutter, far + 0.05, lost); b.shrink(); }
      if (gone && (b.core || !color)) color = b.color;
      volume += gone;
    }
    for (const o of shreds) tear(o, cutter, r);
    for (const m of marks.values()) m.wipe(v.set(...p), r + 0.012);
    for (let i = pits.length - 1; i >= 0; i--) if (hypot(pits[i][0] - x, pits[i][1] - y, pits[i][2] - z) < r + 0.01) pits.splice(i, 1);
    if (places.length) throwOff(places, volume, color, cutter, n);
  }
  // Breaks something nobody sees, so that the first shot does not wait until the browser has translated all this code
  function warm() {
    if (warmed) return;
    warmed = true;
    const material = new THREE.MeshBasicMaterial(), mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.4), material), b = createBlock({ mesh, size: [1, 1, 0.4], target: mesh, material });
    for (let i = 0; i < 6; i++) { const cutter = lump({ p: [0.5, i * 0.12 - 0.3, 0.2], r: 0.09, s: i }); b.bite(cutter); b.loose(cutter, 0.15); b.shrink(); b.draw(Infinity); }
    b.mend(); mesh.geometry.dispose(); material.dispose();
  }
  function tear(o, { x, y, z }, r) {
    const P = o.mesh.geometry.attributes.position, { array } = P, end = (o.from + o.count) * 3;
    if (!o.bounds) { o.bounds = new THREE.Box3(); for (let i = o.from; i < o.from + o.count; i++) o.bounds.expandByPoint(v.fromBufferAttribute(P, i)); }
    if (o.bounds.distanceToPoint(v.set(x, y, z)) > r) return;
    let some = false;
    for (let i = o.from * 3; i < end; i += 9) {
      const a = (array[i] + array[i + 3] + array[i + 6]) / 3 - x, b = (array[i + 1] + array[i + 4] + array[i + 7]) / 3 - y, c = (array[i + 2] + array[i + 5] + array[i + 8]) / 3 - z;
      if (a * a + b * b + c * c > r * r) continue;
      o.kept ??= array.slice(o.from * 3, end);
      array.fill(0, i, i + 9); some = true;
    }
    if (some) { o.mesh.userData.steady ??= 12; P.addUpdateRange(o.from * 3, o.count * 3); P.needsUpdate = true; }
  }
  return crumble;
}

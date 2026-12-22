// Turns a world (generator.js) into 3D: terrain, water, things, crates and enemies. Everything uses one material with colours in vertices, things are instanced
import { PROJECT } from '../project.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { build } from '../ui/render3d.js';
import { bake } from '../lib/bake.js';
import { KINDS } from './things.js';
import { SHAPES, flat } from './shapes.js';
import { HORIZON } from './generator.js';
import { BIOMES, LIQUIDS } from './rules.js';
import { SALT, random } from './helpers.js';

const time = { value: 0 }, ramp = new THREE.DataTexture(new Uint8Array([95, 95, 150, 205, 255]), 5, 1, THREE.RedFormat);
ramp.needsUpdate = true;
// See-through spot over the character in the game: [character position from the camera, width], 0 = off
export const veil = { value: new THREE.Vector4() };
// Haze beyond the map edge: colour and [edge, where it starts, where nothing is left]. Every world sets it in update
const haze = { value: new THREE.Color() }, span = { value: new THREE.Vector3(1e6, 1, 2) };
const rgb = c => new THREE.Color(c);

// Pixel material: texture squares are fixed in the world and vanish with distance so they do not shimmer. A colour above 1 glows even in shadow
function paint({ move = 'none', texels = 8, liquid = false } = {}) {
  const m = new THREE.MeshToonMaterial({ gradientMap: ramp, vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    s.uniforms.time = time;
    Object.assign(s.uniforms, { veil, haze, span });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTexel;\nvarying float vFar;\nuniform float time;\nuniform vec3 span;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTexel = position * ${texels}.0 + 0.013;
        vec2 spot = position.xz;
        #ifdef USE_INSTANCING
          spot = (instanceMatrix * vec4(position, 1.0)).xz;
          float phase = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.4;
          ${move === 'wind' ? 'transformed.xz += vec2(sin(time * 1.6 + phase), cos(time * 1.2 + phase)) * position.y * position.y * 0.012;' : ''}
          ${move === 'breathe' ? 'transformed.y *= 1.0 + sin(time * 3.2 + phase * 5.0) * 0.025;' : ''}
        #endif
        vFar = length(max(abs(spot) - span.x, 0.0));`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vTexel; varying float vFar; uniform float time; uniform vec4 veil; uniform vec3 haze, span;
        float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float fade = smoothstep(span.y, span.z, vFar);
        if (fade > 0.7) {   // far at the back it dissolves into the background
          ivec2 q = ivec2(gl_FragCoord.xy) & 3; int v = q.x ^ q.y;
          if ((fade - 0.7) / 0.3 > (float(((v & 1) << 3) | ((q.y & 1) << 2) | (v & 2) | ((q.y & 2) >> 1)) + 0.5) / 16.0) discard;
        }
        if (veil.w > 0.0) {
          vec3 eye = -vViewPosition; float far = length(veil.xyz), along = dot(eye, veil.xyz) / far;
          if (along < far - 1.3) {
            float off = length(eye - veil.xyz / far * along) / (veil.w * (0.35 + 0.65 * along / far));
            if (off < 0.75 || off < 1.0 && (int(gl_FragCoord.x) + int(gl_FragCoord.y)) % 2 == 0) discard;
          }
        }
        float near = 1.0 - smoothstep(0.5, 1.6, max(length(dFdx(vTexel)), length(dFdy(vTexel))));
        vec3 glow = max(vColor.rgb - 1.0, 0.0);
        ${liquid ? `float wave = sin(vTexel.x * 0.35 + time * 0.9 + sin(vTexel.z * 0.22 + time * 0.5) * 2.0) + sin(vTexel.z * 0.41 - time * 0.7);
          wave += (hash(floor(vTexel) + 9.0) - 0.5) * 0.7 * near;
          diffuseColor.rgb *= wave > 1.45 ? 1.35 : wave < -1.3 ? 0.88 : 1.0;` : `float grain = hash(floor(vTexel) + 40.0);
          diffuseColor.rgb *= mix(1.0, grain < 0.16 ? 0.82 : grain > 0.88 ? 1.14 : 1.0, near);`}`)
      .replace('#include <opaque_fragment>', 'outgoingLight += step(0.001, glow.r + glow.g + glow.b) * diffuseColor.rgb * 0.55;\noutgoingLight = mix(outgoingLight, haze, fade);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => ['world', move, texels, liquid].join();
  return m;
}
const LAND = paint({ texels: 4 }), WATER = paint({ texels: 3, liquid: true }), STILL = paint(), WIND = paint({ move: 'wind' }), ALIVE = paint({ move: 'breathe' });

// --- Shapes of things
const colored = (geo, color, light) => {
  const c = rgb(color), k = light ? 1.02 / Math.max(c.r, c.g, c.b) : 1, a = new Float32Array(geo.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = c.r * k; a[i + 1] = c.g * k; a[i + 2] = c.b * k; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
};
const shapes = new Map();
function thing(kind) {
  if (!shapes.has(kind)) shapes.set(kind, mergeGeometries(KINDS[kind].parts.map(([shape, color, at, size, rot = [0, 0, 0], light, extra]) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...size));
    return colored(flat(SHAPES[shape](extra).applyMatrix4(m)), color, light);
  })));
  return shapes.get(kind);
}
// A library model simplified into a grid, so that many can stand in the world
function simple(geo, grid) {
  const p = geo.attributes.position, ids = new Map(), at = [], sum = [], out = [], seen = new Set();
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)], key = v.map(x => Math.round(x / grid)).join();
    let k = ids.get(key);
    if (k === undefined) { ids.set(key, k = sum.length); sum.push([0, 0, 0, 0]); }
    const s = sum[k];
    s[0] += v[0]; s[1] += v[1]; s[2] += v[2]; s[3]++;
    at.push(k);
  }
  for (let i = 0; i < geo.index.count; i += 3) { const t = [0, 1, 2].map(k => at[geo.index.getX(i + k)]); const same = [...t].sort((a, b) => a - b).join(); if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2] && !seen.has(same) && seen.add(same)) for (const k of t) out.push(sum[k][0] / sum[k][3], sum[k][1] / sum[k][3], sum[k][2] / sum[k][3]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}
function figure(models, id, grid) {
  if (!shapes.has(id)) {
    const def = models.find(m => m.id === id), made = build(def), box = new THREE.Group();
    made.pose(Object.keys(def.anims)[0], 0.4);
    box.add(made.root);
    bake(box);
    shapes.set(id, mergeGeometries(box.children.map(m => { const g = colored(simple(m.geometry, grid), m.material.color ?? '#888', m.material.isMeshBasicMaterial && m.material.color.getHSL({}).l > 0.3); m.geometry.dispose(); m.material.dispose(); return g; }).filter(g => g.attributes.position.count)));
  }
  return shapes.get(id);
}

// --- Terrain: tile tops and cliff walls
function ground(world) {
  const { size: n, tile, corners, road, water, biome, biomes, border } = world, half = n / 2, pos = [], col = [], r = random(world.seed, SALT.colors), BOTTOM = -3.2;
  const looks = biomes.map(b => ({ ground: BIOMES[b].ground.map(rgb), side: rgb(BIOMES[b].side), path: rgb(BIOMES[b].path) })), wood = rgb('#8a6238');
  const c = new THREE.Color(), tri = (...v) => { for (const p of v) { pos.push(...p); col.push(c.r, c.g, c.b); } };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, look = looks[biome[i]], h = [0, 1, 2, 3].map(k => corners[i * 4 + k]), P = (k, v = h[k]) => [(x + (k & 1) - half) * tile, v, (y + (k >> 1) - half) * tile];
    if (road[i] && water[i]) c.copy(wood).multiplyScalar(x + y & 1 ? 1 : 0.88);
    else if (road[i]) c.copy(look.path).multiplyScalar(0.95 + r() * 0.1);
    else c.copy(look.ground[0]).lerp(look.ground[1], r()).multiplyScalar(border[i] ? 0.86 : 1);
    if (!world.land(i)) c.multiplyScalar(0.6);
    tri(P(0), P(2), P(1), P(1), P(2), P(3));
    // a wall where the neighbour is lower; at the world's edge all the way down
    for (const [dx, dy, a, b, na, nb] of [[1, 0, 3, 1, 2, 0], [-1, 0, 0, 2, 1, 3], [0, 1, 2, 3, 0, 1], [0, -1, 1, 0, 3, 2]]) {
      const u = x + dx, v = y + dy, out = u < 0 || v < 0 || u >= n || v >= n, j = (v * n + u) * 4, past = out ? world.outside?.(u, v).h ?? BOTTOM : 0, la = out ? past : corners[j + na], lb = out ? past : corners[j + nb];
      if (out && !world.land(i) || h[a] <= la + 0.01 && h[b] <= lb + 0.01) continue;   // the side of water at the edge is drawn by liquid()
      const ta = Math.min(h[a], la), tb = Math.min(h[b], lb), lip = 0.28;
      if (h[a] - ta > 0.6 || h[b] - tb > 0.6) {   // a strip of grass on top, soil below
        c.copy(road[i] ? look.path : look.ground[0]).multiplyScalar(0.8);
        const ma = Math.max(ta, h[a] - lip), mb = Math.max(tb, h[b] - lip);
        tri(P(a), P(b), P(a, ma), P(b), P(b, mb), P(a, ma));
        c.copy(look.side).multiplyScalar(0.94 + r() * 0.12);
        tri(P(a, ma), P(b, mb), P(a, ta), P(b, mb), P(b, tb), P(a, ta));
      } else { c.copy(road[i] ? look.path : look.side); tri(P(a), P(b), P(a, ta), P(b), P(b, tb), P(a, ta)); }
    }
  }
  return surface(pos, col, LAND);
}
function surface(pos, col, material) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.receiveShadow = true;
  m.castShadow = material === LAND;
  return m;
}
const SURFACE = -0.35;
function liquid(world) {
  const { size: n, tile } = world, half = n / 2, pos = [], col = [], [, deep, foam] = LIQUIDS[world.rules.water.kind] ?? LIQUIDS.water, hot = world.rules.water.kind === 'lava';
  const a = rgb(deep), b = rgb(foam), wet = (x, y) => x < 0 || y < 0 || x >= n || y >= n || !world.land(y * n + x);
  if (hot) { a.multiplyScalar(1.05 / a.r); b.multiplyScalar(1.05 / b.r); }
  const at = (x, y, h = SURFACE) => { const shore = wet(x, y) && wet(x - 1, y) && wet(x, y - 1) && wet(x - 1, y - 1) ? a : b; pos.push((x - half) * tile, h, (y - half) * tile); col.push(shore.r, shore.g, shore.b); };
  const deepAt = (x, y, h) => { pos.push((x - half) * tile, h, (y - half) * tile); col.push(a.r, a.g, a.b); };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (world.land(y * n + x) && !world.water[y * n + x]) continue;
    at(x, y); at(x, y + 1); at(x + 1, y); at(x + 1, y); at(x, y + 1); at(x + 1, y + 1);
    for (const [on, x0, y0, x1, y1] of [[x === 0, x, y, x, y + 1], [x === n - 1, x + 1, y + 1, x + 1, y], [y === 0, x + 1, y, x, y], [y === n - 1, x, y + 1, x + 1, y + 1]]) if (on && !world.outside) {
      deepAt(x0, y0, SURFACE); deepAt(x0, y0, -3.2); deepAt(x1, y1, SURFACE); deepAt(x1, y1, SURFACE); deepAt(x0, y0, -3.2); deepAt(x1, y1, -3.2);
    }
  }
  return pos.length ? surface(pos, col, WATER) : null;
}

// --- Surroundings beyond the edge: coarser 2 × 2 tiles in eight sectors, so only the side being looked at is drawn
function around(world) {
  const { size: n, tile, biomes } = world, half = n / 2, r = random(world.seed, SALT.surroundings), parts = Array.from({ length: 8 }, () => ({ land: [[], []], sea: [[], []] })), c = new THREE.Color();
  const looks = biomes.map(b => ({ ground: BIOMES[b].ground.map(rgb), side: rgb(BIOMES[b].side) })), [, deep, foam] = LIQUIDS[world.rules.water.kind] ?? LIQUIDS.water, hot = world.rules.water.kind === 'lava', A = rgb(deep), B = rgb(foam);
  if (hot) { A.multiplyScalar(1.05 / A.r); B.multiplyScalar(1.05 / B.r); }
  const isIn = (x, y) => x >= 0 && y >= 0 && x < n && y < n;
  const height = (x, y) => { if (!isIn(x, y)) return world.outside(x, y).h; const i = y * n + x; return world.land(i) ? world.level[i] * world.rules.terrain.step : -1.1; };
  const wet = (x, y) => isIn(x, y) ? !world.land(y * n + x) : world.outside(x, y).water;
  for (let y = -HORIZON; y < n + HORIZON; y += 2) for (let x = -HORIZON; x < n + HORIZON; x += 2) {
    if (isIn(x, y)) continue;
    const o = world.outside(x, y);
    if (o.d > HORIZON) continue;
    const part = parts[Math.floor((Math.atan2(y + 1 - half, x + 1 - half) / Math.PI / 2 + 1) * 8) % 8], [pos, col] = part[o.water ? 'sea' : 'land'];
    const P = (a, b, h) => pos.push((x + a - half) * tile, h, (y + b - half) * tile), color = () => col.push(c.r, c.g, c.b);
    if (o.water) {
      for (const [a, b] of [[0, 0], [0, 2], [2, 0], [2, 0], [0, 2], [2, 2]]) { P(a, b, SURFACE); c.copy(wet(x + a, y + b) && wet(x + a - 1, y + b) && wet(x + a, y + b - 1) && wet(x + a - 1, y + b - 1) ? A : B); color(); }
      continue;
    }
    const look = looks[o.biome];
    c.copy(look.ground[0]).lerp(look.ground[1], r());
    for (const [a, b] of [[0, 0], [0, 2], [2, 0], [2, 0], [0, 2], [2, 2]]) { P(a, b, o.h); color(); }
    for (const [dx, dy, a, b] of [[2, 0, [2, 2], [2, 0]], [-1, 0, [0, 0], [0, 2]], [0, 2, [0, 2], [2, 2]], [0, -1, [2, 0], [0, 0]]]) {
      const low = Math.min(height(x + dx, y + dy), height(x + dx + (dy ? 1 : 0), y + dy + (dx ? 1 : 0)));
      if (low >= o.h - 0.01) continue;
      const lip = Math.max(low, o.h - 0.28);
      for (const [top, bottom, k, from] of [[o.h, lip, 0.8, look.ground[0]], [lip, low, 0.94 + r() * 0.12, look.side]]) {
        if (top - bottom < 0.01) continue;
        c.copy(from).multiplyScalar(k);
        P(...a, top); P(...b, top); P(...a, bottom); P(...b, top); P(...b, bottom); P(...a, bottom);
        for (let i = 0; i < 6; i++) color();
      }
    }
  }
  const mesh = ([pos, col], material) => { if (!pos.length) return null; const m = surface(pos, col, material); m.castShadow = m.receiveShadow = false; return m; };
  return { land: parts.map(p => mesh(p.land, LAND)).filter(Boolean), sea: parts.map(p => mesh(p.sea, WATER)).filter(Boolean) };
}

// --- Light by mood: [sun, strength, sky, ground, ambient strength, direction, sky colour for the game]
const LIGHT = {
  day: ['#fff0d6', 2.7, '#dfe8ff', '#6a6256', 1.5, [30, 50, 22], '#9cc4dc'], evening: ['#ffb070', 2.8, '#c9b8e0', '#6a4a48', 1.25, [46, 24, 16], '#e09a72'],
  night: ['#b4c8ff', 2.4, '#96a4e0', '#4a4468', 1.7, [-26, 44, 20], '#1c2340'], mist: ['#e6edf5', 1.5, '#e8eef6', '#7d838c', 2, [16, 54, 24], '#b9c4cd'], hell: ['#ffc09a', 2.9, '#dcb0b0', '#6a3a34', 1.7, [-34, 36, 14], '#4a1a18']
};
function lamps(rules) {
  const [sunColor, k, sky, earth, around, dir, back] = LIGHT[rules.time] ?? LIGHT.day, power = rules.power / 100, group = new THREE.Group(), sun = new THREE.DirectionalLight(sunColor, k * power);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.08;
  group.add(new THREE.HemisphereLight(sky, earth, around * power), sun, sun.target);
  // The shadow is only computed around the point being looked at
  const aim = (target, reach) => {
    const len = Math.hypot(...dir), far = reach * 2 + 60;
    sun.target.position.copy(target);
    sun.position.set(target.x + dir[0] / len * far / 2, target.y + dir[1] / len * far / 2, target.z + dir[2] / len * far / 2);
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far });
    sun.shadow.camera.updateProjectionMatrix();
    sun.target.updateMatrixWorld();
  };
  aim(new THREE.Vector3(), 40);
  return { group, sun, aim, background: rgb(back) };
}

// A whole world for the editor, the game and cutscenes. sky = haze colour beyond the edge when the background is not `background`. secret = all crates look alike, the tier shows only on opening. layers = groups by layer, sharp = ground and water, pixel = things on it
export function buildWorld(world, models, { hero = PROJECT.hero, secret = false, sky } = {}) {
  const root = new THREE.Group(), sharp = new THREE.Group(), pixel = new THREE.Group(), layers = { terrain: new THREE.Group(), water: new THREE.Group() }, light = lamps(world.rules.light), dispose = [];
  root.add(sharp, pixel);
  sharp.add(layers.terrain, layers.water);
  const land = ground(world), sea = liquid(world);
  layers.terrain.add(land);
  if (sea) layers.water.add(sea);
  dispose.push(land.geometry, sea?.geometry);
  if (world.outside) {
    const far = around(world);
    if (far.land.length) layers.terrain.add(...far.land);
    if (far.sea.length) layers.water.add(...far.sea);
    dispose.push(...[...far.land, ...far.sea].map(x => x.geometry));
  }
  const mist = sky ? rgb(sky) : light.background, edge = world.size / 2 * world.tile, reach = [edge, 14, (HORIZON - 1) * world.tile];
  const update = t => { time.value = t; haze.value.copy(mist); span.value.set(...reach); };
  update(time.value);
  const meshes = [], spots = new Map(), groups = new Map(), tint = random(world.seed, SALT.shade), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  for (const o of [...world.objects, ...(world.outer ?? []), ...(hero ? [{ layer: 'start', kind: hero, x: world.start.x, y: world.heightAt(world.start.x, world.start.z), z: world.start.z, rot: 0.6, scale: 1 }] : [])]) {
    const key = o.layer + '/' + (secret && o.layer === 'crates' ? 'common' : o.kind);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  }
  for (const [key, list] of groups) {
    const [layer, kind] = key.split('/'), own = KINDS[kind], chest = layer === 'crates';
    if (!own && !models.some(d => d.id === (chest ? 'crate-' + kind : kind))) continue;
    const mesh = new THREE.InstancedMesh(own ? thing(kind) : figure(models, chest ? 'crate-' + kind : kind, chest ? 0.05 : 0.085), own ? own.sway ? WIND : STILL : chest ? STILL : ALIVE, list.length);
    list.forEach((o, i) => {
      spots.set(o, [mesh, i]);
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(o.x, o.y, o.z), q.setFromAxisAngle(up, o.rot), new THREE.Vector3().setScalar(o.scale)));
      if (own?.tint) c.set(BIOMES[world.biomes[world.biome[Math.floor(o.z / world.tile + world.size / 2) * world.size + Math.floor(o.x / world.tile + world.size / 2)]]].ground[1]).multiplyScalar(1.15 + tint() * 0.3);
      else c.setScalar(own ? 0.88 + tint() * 0.22 : 1);
      mesh.setColorAt(i, c);
    });
    mesh.castShadow = kind !== 'grass' && kind !== 'flowers';
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    layers[layer] ??= new THREE.Group();
    pixel.add(layers[layer]);
    layers[layer].add(mesh);
    dispose.push(mesh);
    meshes.push(mesh);
  }
  const frustum = new THREE.Frustum(), ball = new THREE.Sphere(), rest = [], lean = new THREE.Quaternion(), axis = new THREE.Vector3(), at = new THREE.Matrix4();
  function start(mesh) {
    const u = mesh.userData, a = mesh.instanceMatrix.array;
    u.total = mesh.count;
    mesh.geometry.computeBoundingSphere();
    mesh.frustumCulled = false;
    mesh.onBeforeShadow = () => { mesh.count = u.near; };
    mesh.onBeforeRender = () => { mesh.count = u.now; };
    return { at: a.slice(), tint: mesh.instanceColor.array.slice(), size: Array.from({ length: mesh.count }, (_, i) => Math.hypot(a[i * 16], a[i * 16 + 1], a[i * 16 + 2])) };
  }
  function put(o, scale, tilt) {
    const [mesh, i] = spots.get(o) ?? [];
    if (!mesh) return;
    q.setFromAxisAngle(up, o.rot);
    if (tilt) q.premultiply(tilt);
    at.compose(new THREE.Vector3(o.x, o.y, o.z), q, new THREE.Vector3().setScalar(scale));
    if (mesh.userData.all) at.toArray(mesh.userData.all.at, i * 16);
    else { mesh.setMatrixAt(i, at); mesh.instanceMatrix.needsUpdate = true; }
  }
  return {
    root, sharp, pixel, layers, light, lights: light.group, background: light.background, heightAt: world.heightAt, walkable: world.walkable,
    update,
    // Hides one thing from the world (an opened crate)
    hide(o, on = true) { put(o, on ? 0 : o.scale); },
    // Tilt of a thing after a blow: direction in the world and strength in radians
    lean(o, x, z, by) { put(o, o.scale, lean.setFromAxisAngle(axis.set(z, 0, -x).normalize(), by)); },
    // For the game: keeps only things in view or casting a shadow around the point at. Call before every draw
    cull(camera, at, reach) {
      frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const mesh of meshes) {
        const u = mesh.userData, all = u.all ??= start(mesh), to = mesh.instanceMatrix.array, tint = mesh.instanceColor.array, r = mesh.geometry.boundingSphere.radius + mesh.geometry.boundingSphere.center.length();
        let n = 0;
        const take = i => { for (let k = 0; k < 16; k++) to[n * 16 + k] = all.at[i * 16 + k]; for (let k = 0; k < 3; k++) tint[n * 3 + k] = all.tint[i * 3 + k]; n++; };
        rest.length = 0;
        for (let i = 0; i < u.total; i++) {
          const x = all.at[i * 16 + 12], z = all.at[i * 16 + 14], dx = x - at.x, dz = z - at.z;
          if (mesh.castShadow && dx * dx + dz * dz < reach * reach) take(i);   // shadow casters first, the shadow then draws only them
          else { ball.center.set(x, all.at[i * 16 + 13], z); ball.radius = r * all.size[i]; if (frustum.intersectsSphere(ball)) rest.push(i); }
        }
        u.near = n;
        for (const i of rest) take(i);
        u.now = mesh.count = n;
        mesh.visible = n > 0;
        for (const [a, size] of [[mesh.instanceMatrix, 16], [mesh.instanceColor, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * size); a.needsUpdate = true; }
      }
    },
    dispose() { root.removeFromParent(); light.group.removeFromParent(); light.sun.shadow.map?.dispose(); dispose.forEach(d => d?.dispose()); }   // the shapes stay for the next world
  };
}

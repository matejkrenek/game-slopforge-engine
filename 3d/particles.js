// Realistic particles for scenes seen up close: smoke, flames, sparks, crumbs. All are drawn at once, as flat pictures turned to the eye.
//   const particles = createParticles3d(scene); particles.emit({ at, speed, life: 0.8, size: [0.02, 0.2], color: [0.5, 0.5, 0.5], opacity: 0.3, shape: 'smoke' });
//   particles.update(dt);   once per picture
// Colours are light, not paint: smoke is up to 1 in the light of `particles.light`, a flame that dazzles has 10 and more
import * as THREE from 'three';
import { HELD } from './picture.js';
import { later, rough } from './surfaces.js';

const CELLS = 4, SIZE = 256;   // the picture has 4 x 4 shapes
export const PARTICLE_SHAPES = { smoke: [0, 1, 2, 3], flame: [4, 5, 6, 7], star: [8, 9, 10, 11], scrap: [12, 13], dot: [14], spark: [15] };

let picture = null;
function shapes() {
  if (picture) return picture;
  const all = SIZE * CELLS, data = new Uint8Array(all * all), clouds = rough('puff', 6, 6, 5), rays = rough('rays', 9, 9, 3);
  const soft = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
  const draw = [
    // smoke: a ball eaten by noise
    (r, a, x, y, i) => { const c = clouds(x * 0.2 + 0.25 + i * 0.13, y * 0.2 + 0.25 + i * 0.31), f = clouds(x * 0.42 + 0.5 + i * 0.2, y * 0.42 + 0.5 + i * 0.07); return soft(0.95, -0.25, r + (c - 0.5) * 1.9) * (0.15 + 1.5 * soft(0.3, 0.75, f)) * soft(1, 0.55, r) * 0.85; },
    // flame: brighter in the middle, torn at the edge
    (r, a, x, y, i) => { const c = clouds(x * 0.3 + 0.4 + i * 0.17, y * 0.3 + 0.4 + i * 0.09); return soft(0.95, 0, r + (c - 0.45) * 1.3) ** 1.8 * soft(1, 0.75, r); },
    // star: tongues of fire to the sides, seen from behind the barrel
    (r, a, x, y, i) => { const u = a / (Math.PI * 2) + 0.5, k = rays(u, 0.13 + i * 0.21), l = 0.25 + 0.75 * soft(0.42, 0.72, k); return soft(l, 0, r) ** 2.2 * (0.55 + 0.45 * clouds(u, r * 0.3)) + soft(0.22, 0, r) * 0.6; },
    // two torn scraps, a dot and a spark
    (r, a, x, y, i) => i < 2 ? soft(0.62, 0.58, r + (rays(a / (Math.PI * 2) + 0.5, 0.4 + i * 0.3) - 0.5) * 0.7) : i === 2 ? soft(1, 0, r) ** 1.5 : soft(1, 0, Math.abs(x) * 1.6) ** 2 * soft(1, 0.2, Math.abs(y))
  ];
  picture = new THREE.DataTexture(data, all, all, THREE.RedFormat);
  picture.minFilter = THREE.LinearFilter; picture.magFilter = THREE.LinearFilter;
  picture.needsUpdate = true;
  // Empty until it is done, it takes a moment
  later(function* () {
    for (let j = 0; j < all; j++) {
      for (let k = 0; k < all; k++) {
        const x = (k % SIZE + 0.5) / SIZE * 2 - 1, y = (j % SIZE + 0.5) / SIZE * 2 - 1;
        data[j * all + k] = Math.max(0, Math.min(1, draw[Math.floor(j / SIZE)](Math.hypot(x, y), Math.atan2(y, x), x, y, Math.floor(k / SIZE)))) * 255;
      }
      yield;
    }
    picture.needsUpdate = true;
  }());
  return picture;
}

const VERTEX = `
attribute vec4 place;   // position, turn
attribute vec4 shape;   // width, height, cell, share of light it takes from around
attribute vec3 along;   // the direction it is stretched in, 0 = none
attribute vec4 tint;
uniform vec3 light, flashAt, flash;
varying vec2 vMap;
varying vec4 vTint;
void main() {
  vec4 p = viewMatrix * vec4(place.xyz, 1.0);
  vec2 q = position.xy * shape.xy, side;
  if (dot(along, along) > 0.0) {
    vec3 a = (viewMatrix * vec4(along, 0.0)).xyz, s = cross(a, p.xyz);
    s = length(s) > 1e-5 ? normalize(s) : vec3(1.0, 0.0, 0.0);
    p.xyz += s * q.x + normalize(a) * q.y;
  } else {
    float c = cos(place.w), n = sin(place.w);
    p.xy += vec2(q.x * c - q.y * n, q.x * n + q.y * c);
  }
  gl_Position = projectionMatrix * p;
  vMap = (vec2(mod(shape.z, 4.0), floor(shape.z / 4.0)) + position.xy * 0.98 + 0.5) / 4.0;
  vec3 d = place.xyz - flashAt;
  vTint = vec4(tint.rgb * mix(vec3(1.0), light + flash / (0.02 + dot(d, d)), shape.w), tint.a);
}`;
const FRAGMENT = `
uniform sampler2D map;
varying vec2 vMap;
varying vec4 vTint;
void main() {
  float m = texture2D(map, vMap).r;
  if (m < 0.004) discard;
  gl_FragColor = vTint * m;   // light is added, opacity takes away what is behind
}`;

export function createParticles3d(scene, { most = 1500, light = [0.8, 0.76, 0.7], random = Math.random } = {}) {
  const uniforms = { map: { value: shapes() }, light: { value: new THREE.Vector3(...light) }, flashAt: { value: new THREE.Vector3() }, flash: { value: new THREE.Vector3() } };
  const material = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, transparent: true, forceSinglePass: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const quad = new THREE.PlaneGeometry(1, 1);
  // One mesh for the world and one for what must be seen in front of the thing in the hand
  const sheets = [0, HELD].map(layer => {
    const geo = new THREE.InstancedBufferGeometry(), list = {};
    geo.index = quad.index; geo.setAttribute('position', quad.attributes.position);
    for (const [name, n] of [['place', 4], ['shape', 4], ['along', 3], ['tint', 4]]) { list[name] = new THREE.InstancedBufferAttribute(new Float32Array(most * n), n).setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, list[name]); }
    geo.instanceCount = 0;
    const mesh = new THREE.Mesh(geo, material);
    mesh.frustumCulled = false; mesh.renderOrder = 10; mesh.raycast = () => {};
    mesh.layers.set(layer);
    scene.add(mesh);
    return { geo, list, mesh };
  });
  const live = [], spare = [];
  let time = 0;

  function move(p, dt) {
    p.age += dt;
    const k = p.drag ? Math.exp(-p.drag * dt) : 1;
    p.vx *= k; p.vy = p.vy * k - p.fall * dt; p.vz *= k;
    if (p.stir) {   // air is never still
      const s = p.stir * dt;
      p.vx += Math.sin(p.y * 23 + time * 1.9 + p.seed) * s; p.vz += Math.sin(p.y * 19 - time * 1.6 + p.seed * 2) * s; p.vy += Math.sin(p.x * 21 + time * 1.3 + p.seed) * s * 0.5;
    }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.y < p.floor) { p.y = p.floor; p.vx = p.vy = p.vz = p.spin = 0; }
    p.turn += p.spin * dt;
  }
  return {
    meshes: sheets.map(s => s.mesh),
    get count() { return live.length; },
    light: uniforms.light.value,
    // A flash lights the smoke around it: place and colour, null = dark
    flash(at, color) { if (at) uniforms.flashAt.value.copy(at); uniforms.flash.value.set(...(color ?? [0, 0, 0])); },
    // at, speed = vectors, life s, size [from, to] metres, color [r, g, b], opacity 0 (only adds light) to 1, shape one of PARTICLE_SHAPES,
    // rise = share of the life in which it appears, fade = power by which it disappears, stretch = metres of length per m/s, drag per second, fall m/s2 (below 0 rises), stir = how much the air moves it,
    // lit = takes the light around, tumble = a flat scrap that turns over, floor = height where it stays lying, held = in front of the thing in the hand, late = how long ago it was born
    emit({ at, speed = null, life = 1, size = [0.05, 0.05], color = [1, 1, 1], opacity = 0, shape = 'smoke', rise = 0, fade = 1, stretch = 0, drag = 0, fall = 0, stir = 0, spin = 0, lit = false, tumble = 0, floor = -Infinity, held = false, late = 0, along = null }) {
      if (live.length >= most) return;
      const p = spare.pop() ?? {}, cells = PARTICLE_SHAPES[shape];
      Object.assign(p, { x: at.x, y: at.y, z: at.z, vx: speed?.x ?? 0, vy: speed?.y ?? 0, vz: speed?.z ?? 0, age: 0, life, from: size[0], to: size[1], r: color[0], g: color[1], b: color[2], opacity, cell: cells[Math.floor(random() * cells.length)], rise, fade, stretch, drag, fall, stir, spin, lit: lit ? 1 : 0, tumble, floor, held, along, seed: random() * 6.28, turn: stretch || along ? 0 : random() * 6.28 });
      if (late > 0) move(p, late);
      live.push(p);
    },
    // Moves everything by dt. What was born after it is drawn once before it gets older, however short its life is
    update(dt) {
      time += dt;
      for (let i = live.length - 1; i >= 0; i--) { const p = live[i]; move(p, dt); if (p.age >= p.life) { spare.push(p); live[i] = live.at(-1); live.pop(); } }
    },
    // Writes the state for drawing, after everything new was emitted
    draw() {
      const n = [0, 0];
      for (const p of live) {
        const { geo, list } = sheets[p.held ? 1 : 0], i = n[p.held ? 1 : 0]++, k = Math.min(1, p.age / p.life), w = p.from + (p.to - p.from) * (1 - (1 - k) ** 2.2);
        const seen = (p.rise ? Math.min(1, k / p.rise) : 1) * (1 - k) ** p.fade, long = p.stretch ? Math.max(w, Math.hypot(p.vx, p.vy, p.vz) * p.stretch) : w;
        list.place.setXYZW(i, p.x, p.y, p.z, p.turn);
        list.shape.setXYZW(i, p.tumble ? w * Math.abs(Math.cos(p.seed + p.age * p.tumble)) + w * 0.08 : w, p.along ? p.along.long : long, p.cell, p.lit);
        if (p.along) list.along.setXYZ(i, p.along.x, p.along.y, p.along.z); else if (p.stretch) list.along.setXYZ(i, p.vx, p.vy, p.vz + 1e-6); else list.along.setXYZ(i, 0, 0, 0);
        // Smoke gives as much light as it covers, a flame its own
        const c = p.opacity ? seen * p.opacity : seen;
        list.tint.setXYZW(i, p.r * c, p.g * c, p.b * c, p.opacity * seen);
      }
      sheets.forEach(({ geo, list }, s) => { geo.instanceCount = n[s]; if (n[s]) for (const a of Object.values(list)) { a.clearUpdateRanges(); a.addUpdateRange(0, n[s] * a.itemSize); a.needsUpdate = true; } });
    },
    clear() { spare.push(...live); live.length = 0; time = 0; },
    dispose() { for (const { geo, mesh } of sheets) { mesh.removeFromParent(); geo.dispose(); } material.dispose(); }
  };
}

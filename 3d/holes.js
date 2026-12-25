// Real holes that bullets leave in thin things: nothing is drawn there, so what is behind them is seen, with torn edges, and inside of a thicker board its wall.
//   const holes = holesOf(scene, picture);  holes.add({ at, way, length, radius, surface }) in the world, holes.update() in every picture    for everything that stands still
//   const holes = createHoles({ mesh });    the same for one mesh that moves, places are then its own
// Materials know nothing about it. Where something is really hit, a copy of its material that looks for holes is used, everything else is drawn as before. The copy asks one small table
// which holes are near a pixel (space is cut into cubes), so hundreds of them cost as much as one.
import * as THREE from 'three';

const CUBE = 0.07, HEADS = 64, WIDE = 128, REACH = 4.2, AROUND = 0.035;   // m, side of the table of cubes, of the other two, radii around a hole where its edge is seen, m before and behind the measured wall that belong to it
// How each thing tears. look = number for the shader, flaps = [how many stand out behind, width, length in radii, how far they are bent out], [the same in front], colour
const TEARS = {
  paper: { look: 0, wide: 1, back: [5, 1.05, 1.7, 0.75], front: [2, 0.4, 0.7, 0.5], color: '#d8d2c2' },
  cloth: { look: 1, wide: 0.9, back: [6, 0.14, 2.2, 0.6], front: [3, 0.12, 1.3, 0.5], color: '#8d8578' },
  wood: { look: 2, wide: 0.95, back: [8, 0.42, 3.4, 0.62], front: [3, 0.25, 1.3, 0.4], color: '#b08a58' },
  metal: { look: 3, wide: 1.05, back: [0, 0, 0, 0], front: [0, 0, 0, 0], color: '#8f8f8c' },   // no flaps: drawn sheets are bent and lie elsewhere than what bullets meet
  plastic: { look: 4, wide: 1, back: [4, 0.6, 0.9, 0.7], front: [0, 0, 0, 0], color: '#cfc6b4' }
};
const MOST_FLAPS = 11;

const GLSL = `
uniform highp sampler2D holeHeads, holeLinks, holeList;
varying vec3 vHole, vHoleEye;
// How far the edge of a hole is in the way of v (it lies across the hole), out = 1 where the bullet left
float holeEdge(vec3 v, vec3 way, float radius, float look, float seed, float out_, out float turn) {
  vec3 side = normalize(cross(way, abs(way.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  turn = atan(dot(v, cross(way, side)), dot(v, side));
  float n = sin(turn * 3.0 + seed) * 0.5 + sin(turn * 5.0 + seed * 2.3) * 0.3 + sin(turn * 11.0 + seed * 4.1) * 0.2;
  if (look < 0.5) {   // round, with five tears, each of another length
    float k = turn * 2.5 + seed, chance = fract(sin(mod(floor(k / 3.14159 + 0.5), 5.0) * 12.9 + floor(seed * 10.0)) * 437.5);
    return radius * (0.92 + 0.12 * n + 1.35 * chance * chance * pow(abs(cos(k)), 12.0));
  }
  if (look < 1.5) return radius * (0.8 + 0.3 * n);
  if (look < 2.5) return radius * (0.9 + 0.14 * n + out_ * (0.45 + 0.5 * n));
  if (look < 3.5) return radius * (1.0 + 0.05 * n + out_ * (0.18 + 0.16 * n));
  return radius * (1.0 + 0.1 * n);
}
int holeHead(vec3 p) {
  ivec3 c = ivec3(floor(p / ${CUBE.toFixed(3)}));
  int h = (c.x * 73856093) ^ (c.y * 19349663) ^ (c.z * 83492791);
  h = (h ^ (h >> 13)) & ${HEADS * HEADS - 1};
  return int(texelFetch(holeHeads, ivec2(h % ${HEADS}, h / ${HEADS}), 0).r);
}
vec4 holeRow(int hole, int k) { int i = hole * 3 + k; return texelFetch(holeList, ivec2(i % ${WIDE}, i / ${WIDE}), 0); }
`;
// Shared by both drawings, they have to agree to the last pixel
const THROUGH = `
float holeIn(float d, float R, float px) { return (1.0 - smoothstep(R - px * 0.5, R + px * 0.5, d)) * min(1.0, 3.1416 * R * R / (px * px)); }   // smaller than a pixel: only its share
// 1 = the look ends on the wall inside, 0 = it goes right through. far = how deep it gets
float holeWall(vec3 v, float d, float R, float r, vec4 b, vec3 eye, out float far) {
  vec3 across = eye - b.xyz * dot(eye, b.xyz);
  float A = dot(across, across), B = dot(v, across), C = min(d * d - R * R, 0.0);
  far = A < 1e-7 ? 1e3 : (-B + sqrt(max(B * B - A * C, 0.0))) / A * abs(dot(eye, b.xyz));
  return b.w < 0.004 ? 0.0 : smoothstep(b.w + r * 0.15, b.w - r * 0.15, far);
}`;
const MAIN = `
float holeSolid = 1.0, holeMetal = 0.0, holeRough = 0.0;   // share of bare metal, share of torn rough stuff
vec3 holeBend = vec3(0.0);
{
  float px = max(length(dFdx(vHole)), length(dFdy(vHole)));
  #ifdef USE_MAP
    vec2 uvx = dFdx(vMapUv), uvy = dFdy(vMapUv);
    vec3 grain = dFdx(vHole) * uvy.y - dFdy(vHole) * uvx.y;
  #else
    vec3 grain = vec3(1.0, 0.0, 0.0);
  #endif
  int link = holeHead(vHole);
  vec3 eye = normalize(vHole - vHoleEye);
  for (int i = 0; i < 40 && link > 0; i++) {
    vec4 entry = texelFetch(holeLinks, ivec2((link - 1) % ${WIDE}, (link - 1) / ${WIDE}), 0);
    int hole = int(entry.r);
    link = int(entry.g);
    vec4 a = holeRow(hole, 0), b = holeRow(hole, 1), c = holeRow(hole, 2);
    vec3 v = vHole - a.xyz;
    float along = dot(v, b.xyz);
    if (along < -${AROUND} || along > b.w + ${AROUND}) continue;
    v -= b.xyz * along;
    float d = length(v), r = a.w;
    if (d > r * ${REACH.toFixed(1)}) continue;
    float turn, out_ = b.w > 0.004 && along > b.w * 0.5 ? 1.0 : 0.0, R = holeEdge(v, b.xyz, r, c.x, c.y, out_, turn);
    float in_ = holeIn(d, R, px), far;
    float ring = max(d - R, 0.0) / r;
    if (c.x < 0.5) {   // paper: grey from the bullet, white fibres at the very edge, creases between the tears
      float wipe = smoothstep(0.55, 0.1, ring) * (1.0 - out_), torn = smoothstep(0.22, 0.05, ring), crease = sin(turn * 5.0 + c.y * 2.0) * sin(turn * 9.0 + c.y) * smoothstep(3.0, 0.3, ring);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055), wipe * 0.55);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.70, 0.61), torn * 0.75);
      diffuseColor.rgb *= 1.0 + 0.16 * crease;
      holeBend += normalize(v + 1e-6) * smoothstep(2.4, 0.0, ring) * 0.75;
    } else if (c.x < 1.5) {
      diffuseColor.rgb *= 1.0 - 0.6 * smoothstep(0.8, 0.0, ring);
      holeBend += normalize(v + 1e-6) * smoothstep(1.6, 0.0, ring) * 0.4;
    } else if (c.x < 2.5) {   // wood: splinters go off along the grain, fresh wood is light
      vec3 g = length(grain) > 1e-9 ? normalize(grain) : vec3(1.0, 0.0, 0.0);
      float l = dot(v, g), w = length(v - g * l), hair = sin(w * 5200.0 * 0.0045 / r + c.y * 7.0) * 0.5 + 0.5;
      float chip = smoothstep(1.0, 0.75, (1.0 + 0.16 * sin(turn * 5.0 + c.y) + 0.1 * sin(turn * 9.0 + c.y * 3.0)) * length(vec2(l / (r * (1.7 + 1.5 * out_ + 0.8 * hair)), w / (r * (1.25 + 0.6 * out_)))));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.33, 0.17) * (0.65 + 0.5 * hair), chip * 0.9);
      diffuseColor.rgb *= 1.0 - 0.75 * smoothstep(0.3, 0.0, ring);
      holeRough = max(holeRough, chip);
    } else if (c.x < 3.5) {   // metal: the paint is off around it, bare and pressed in, or torn out behind
      float bare = smoothstep(0.55 + 0.13 * sin(turn * 3.0 + c.y) + 0.06 * sin(turn * 8.0 + c.y * 3.0), 0.2, ring), soot = smoothstep(1.9, 0.4, ring);
      diffuseColor.rgb *= 1.0 - 0.3 * soot;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.51, 0.49), bare);
      holeMetal = max(holeMetal, bare);
      holeBend += normalize(v + 1e-6) * smoothstep(1.7, 0.0, ring) * (out_ > 0.5 ? -0.6 : 0.6);
    } else diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.77, 0.7), smoothstep(0.9, 0.0, ring) * 0.6);
    if (in_ <= 0.0) continue;
    float wall = holeWall(v, d, R, r, b, eye, far);
    vec3 inner = (c.x < 2.5 ? vec3(0.17, 0.10, 0.05) : vec3(0.05)) * mix(1.0, 0.12, clamp(far / (r * 5.0), 0.0, 1.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, inner, in_ * wall);
    holeSolid *= 1.0 - in_ * (1.0 - wall);
  }
  if (holeSolid < 0.03) discard;
}
`;

const plain = (data, w, h, format) => { const t = new THREE.DataTexture(data, w, h, format, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
const cubeOf = (x, y, z) => { let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791); h = (h ^ h >> 13) & HEADS * HEADS - 1; return h; };

let flap = null;
// A torn piece: its root lies on the edge of the hole at zero, it is one wide along x and one long along y and bends to z
function flapShape() {
  if (flap) return flap;
  const at = [[-0.5, 0, 0], [0.5, 0, 0], [-0.36, 0.45, 0.14], [0.33, 0.45, 0.16], [0.05, 1, 0.5]], g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at.flat(), 3)); g.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 4]); g.computeVertexNormals();
  return flap = g;
}

// mesh = the one thing it is for, null = the world. most = the oldest one is closed when there are more
export function createHoles({ mesh = null, most = mesh ? 160 : 500 } = {}) {
  const heads = plain(new Float32Array(HEADS * HEADS), HEADS, HEADS, THREE.RedFormat), room = WIDE * (mesh ? 64 : 128), links = plain(new Float32Array(room * 2), WIDE, room / WIDE, THREE.RGFormat);
  const rows = Math.ceil(most * 3 / WIDE), list = plain(new Float32Array(WIDE * rows * 4), WIDE, rows, THREE.RGBAFormat);
  const uniforms = { holeHeads: { value: heads }, holeLinks: { value: links }, holeList: { value: list } }, holes = [], copies = new Map(), depths = new Map(), worn = new Map();
  const flaps = new THREE.InstancedMesh(flapShape(), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }), most * MOST_FLAPS);
  flaps.count = 0; flaps.frustumCulled = false; flaps.receiveShadow = true; flaps.raycast = () => {};
  flaps.setColorAt(0, new THREE.Color());   // from the start, it is a part of the program
  let next = 0, used = 0;

  // Which cubes a hole is in
  function link(i) {
    const { at, way, length, radius } = holes[i], far = radius * REACH, from = -AROUND, to = length + AROUND, seen = new Set(), n = Math.max(1, Math.ceil((to - from) / (CUBE * 0.5)));
    for (let k = 0; k <= n; k++) {
      const s = from + (to - from) * k / n, c = [0, 1, 2].map(a => at.getComponent(a) + way.getComponent(a) * s), pad = far + (to - from) / n / 2, lo = c.map(v => Math.floor((v - pad) / CUBE)), hi = c.map(v => Math.floor((v + pad) / CUBE));
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) seen.add(cubeOf(x, y, z));
    }
    for (const h of seen) {
      if (used >= room) return;
      links.image.data[used * 2] = i; links.image.data[used * 2 + 1] = heads.image.data[h];
      heads.image.data[h] = ++used;   // the newest one is asked about first
    }
  }
  function sent() { heads.needsUpdate = links.needsUpdate = list.needsUpdate = true; }
  function build() { heads.image.data.fill(0); used = 0; for (let i = 0; i < holes.length; i++) link((next + i) % holes.length); }

  const side = new THREE.Vector3(), up = new THREE.Vector3(), out = new THREE.Vector3(), o = new THREE.Matrix4(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), root = new THREE.Vector3(), tint = new THREE.Color();
  function tear(i, { at, way, length, radius, seed, tears }) {
    side.set(0, 1, 0); if (Math.abs(way.y) >= 0.9) side.set(1, 0, 0);
    side.crossVectors(way, side).normalize(); up.crossVectors(way, side);
    let n = i * MOST_FLAPS;
    const last = n + MOST_FLAPS;
    for (const [[count, wide, long, bent], to] of [[tears.back, 1], [tears.front, -1]]) for (let k = 0; k < count; k++) {
      const paper = tears.look === 0 && to === 1, a = paper ? ((k + 0.5) * Math.PI - seed) / 2.5 : k / count * 6.283 + Math.random() * 0.8, size = 0.75 + Math.random() * 0.5, edge = tears.look === 2 && to === 1 ? 1.25 : 0.95;
      out.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      // It is bent from the middle of the hole out of the wall, for thin splinters more than the edge itself
      y.copy(way).multiplyScalar(to * bent).addScaledVector(out, paper || tears.look === 3 ? 0.35 : 0.8 - bent * 0.6 * Math.random()).normalize();
      x.crossVectors(way, out); z.crossVectors(x, y);
      if (z.dot(out) < 0) z.negate();
      root.copy(at).addScaledVector(way, to === 1 ? length : 0).addScaledVector(out, radius * edge);
      o.makeBasis(x.multiplyScalar(radius * wide * size), y.multiplyScalar(radius * long * size), z.multiplyScalar(radius * long * size * 0.6)).setPosition(root);
      flaps.setMatrixAt(n, o); flaps.setColorAt(n, tint.set(tears.color).multiplyScalar(0.8 + Math.random() * 0.35)); n++;
    }
    for (o.makeScale(0, 0, 0); n < last; n++) flaps.setMatrixAt(n, o);
    flaps.count = holes.length * MOST_FLAPS;
    flaps.instanceMatrix.addUpdateRange(i * MOST_FLAPS * 16, MOST_FLAPS * 16); flaps.instanceColor.addUpdateRange(i * MOST_FLAPS * 3, MOST_FLAPS * 3);
    flaps.instanceMatrix.needsUpdate = flaps.instanceColor.needsUpdate = true;
  }

  const place = `vHole = ${mesh ? 'position' : '(modelMatrix * vec4(position, 1.0)).xyz'}; vHoleEye = ${mesh ? '(inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz' : 'cameraPosition'};`;
  function copyOf(material) {
    let copy = copies.get(material);
    if (copy) return copy;
    copy = material.clone();
    copy.defines = { ...material.defines };
    const { onBeforeCompile } = material, key = material.customProgramCacheKey();
    copy.alphaToCoverage = true;   // edges as smooth as all others
    // How far it is was already drawn by depthOf(). A shader that leaves pixels out and also writes the distance is run for everything hidden behind other things too, that cost several times more
    copy.depthWrite = false;
    copy.onBeforeCompile = (s, r) => {
      onBeforeCompile.call(copy, s, r);
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = 'varying vec3 vHole, vHoleEye, vHoleX, vHoleY, vHoleZ;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
${place} { mat3 turn_ = mat3(${mesh ? 'modelViewMatrix' : 'viewMatrix'}); vHoleX = turn_[0]; vHoleY = turn_[1]; vHoleZ = turn_[2]; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vHoleX, vHoleY, vHoleZ;\n${GLSL}\n${THROUGH}`)
        .replace('#include <alphatest_fragment>', `${MAIN}\n#include <alphatest_fragment>`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
roughnessFactor = mix(mix(roughnessFactor, 0.95, holeRough), 0.42, holeMetal);
metalnessFactor = mix(metalnessFactor, 0.85, holeMetal);
normal = normalize(normal - mat3(vHoleX, vHoleY, vHoleZ) * holeBend);`)
        .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = holeSolid;');
    };
    copy.customProgramCacheKey = () => key + (mesh ? ' own holes' : ' holes');
    copy.userData = { ...material.userData, holes: store };
    copies.set(material, copy);
    return copy;
  }

  const store = {
    holes, flaps, uniforms,
    get count() { return holes.length; },
    copyOf,
    // The first drawing, which only measures how far things are and leaves out the holes, see depth.js
    depthOf(face) {
      if (!depths.has(face)) depths.set(face, new THREE.ShaderMaterial({
        side: face, colorWrite: false, alphaToCoverage: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2, toneMapped: false, uniforms,
        vertexShader: `varying vec3 vHole, vHoleEye; void main() { ${place} gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `${GLSL}
${THROUGH}
        void main() {
          float px = max(length(dFdx(vHole)), length(dFdy(vHole))), solid = 1.0;
          int link = holeHead(vHole);
          vec3 eye = normalize(vHole - vHoleEye);
          for (int i = 0; i < 40 && link > 0; i++) {
            vec4 entry = texelFetch(holeLinks, ivec2((link - 1) % ${WIDE}, (link - 1) / ${WIDE}), 0);
            int hole = int(entry.r);
            link = int(entry.g);
            vec4 a = holeRow(hole, 0), b = holeRow(hole, 1), c = holeRow(hole, 2);
            vec3 v = vHole - a.xyz;
            float along = dot(v, b.xyz);
            if (along < -${AROUND} || along > b.w + ${AROUND}) continue;
            v -= b.xyz * along;
            float d = length(v), turn;
            if (d > a.w * ${REACH.toFixed(1)}) continue;
            float R = holeEdge(v, b.xyz, a.w, c.x, c.y, b.w > 0.004 && along > b.w * 0.5 ? 1.0 : 0.0, turn), in_ = holeIn(d, R, px), far;
            if (in_ > 0.0) solid *= 1.0 - in_ * (1.0 - holeWall(v, d, R, a.w, b, eye, far));
          }
          if (solid < 0.03) discard;
          gl_FragColor = vec4(solid);
        }`
      }));
      return depths.get(face);
    },
    // This mesh has holes from now on
    wear(o) { if (worn.has(o)) return; worn.set(o, o.material); o.material = copyOf(o.material); },
    // at = where the bullet came in, way = its direction, length = m to the other side, radius = of the bullet, surface = a name of matter.js
    add({ at, way, length = 0, radius, surface }) {
      const tears = TEARS[surface] ?? TEARS.plastic, i = next, seed = Math.random() * 6.283, hole = { at: at.clone(), way: way.clone(), length, radius: radius * tears.wide, surface, seed, tears }, old = holes.length === most;
      holes[i] = hole; next = (next + 1) % most;
      list.image.data.set([...hole.at.toArray(), hole.radius, ...hole.way.toArray(), length, tears.look, seed, 0, 0], i * 12);
      if (old || used > room * 0.9) build(); else link(i);
      tear(i, hole);
      sent();
      return hole;
    },
    // All of them are closed. whole = things get back the materials they had
    clear(whole = false) {
      if (whole) { for (const [o, material] of worn) if (o.material === copies.get(material)) o.material = material; worn.clear(); for (const c of copies.values()) c.dispose(); copies.clear(); }
      if (!holes.length) return;
      holes.length = next = used = flaps.count = 0; heads.image.data.fill(0); sent();
    },
    dispose() { store.clear(true); flaps.removeFromParent(); flaps.dispose(); flaps.material.dispose(); for (const d of depths.values()) d.dispose(); heads.dispose(); links.dispose(); list.dispose(); }
  };
  if (mesh) { mesh.add(flaps); store.wear(mesh); }
  return store;
}

const stores = new WeakMap(), can = m => m?.isMeshStandardMaterial && !m.transparent && !m.alphaTest && !m.alphaMap && m.visible && !(m.polygonOffset && m.polygonOffsetFactor < 0) && !m.userData.holes;
const SPEND = 0.5;   // ms of one picture for looking what is drawn where a bullet went
// Holes of everything that stands still in a scene, the same for all weapons. Bullets often meet plain boxes nobody sees, so it finds by itself what is drawn there
export function holesOf(scene, picture = null) {
  let all = stores.get(scene);
  if (all) return all;
  const store = createHoles(), queue = [], ready = new Set(), making = new Map(), box = new THREE.Box3(), around = new THREE.Box3(), to = new THREE.Matrix4(), end = new THREE.Vector3();
  let turn = 0, last = -1, found = null;
  scene.add(store.flaps);
  // Everything of one material is often one mesh, and a shader that looks for holes costs more. So only the triangles with a hole in them are drawn by it, as another mesh with the same corners,
  // and the thing itself is drawn without them: `whole` is swapped for `cut` only while the picture is drawn, see picture.cuts. For bullets and shadows it stays as it was
  const parts = new Map(), share = (geometry, index) => { const g = new THREE.BufferGeometry(); for (const k in geometry.attributes) g.setAttribute(k, geometry.attributes[k]); g.setIndex(index); if (!geometry.boundingSphere) geometry.computeBoundingSphere(); g.boundingSphere = geometry.boundingSphere; g.boundingBox = geometry.boundingBox; return g; };
  const drop = g => { for (const k in g.attributes) g.deleteAttribute(k); g.dispose(); };   // the corners belong to the thing
  function part(object, triangles) {
    const { geometry } = object, { index } = geometry, corner = index ? i => index.array[i] : i => i;
    let p = parts.get(object);
    if (!p) {
      const count = (index ?? geometry.attributes.position).count, left = index ? Uint32Array.from(index.array) : Uint32Array.from({ length: count }, (_, i) => i), mesh = new THREE.Mesh(share(geometry, new THREE.BufferAttribute(new Uint32Array(192), 1)), store.copyOf(object.material));
      mesh.matrixAutoUpdate = false; mesh.matrix.copy(object.matrixWorld); mesh.receiveShadow = object.receiveShadow; mesh.renderOrder = object.renderOrder; mesh.raycast = () => {};
      parts.set(object, p = { object, whole: geometry, cut: share(geometry, new THREE.BufferAttribute(left, 1)), mesh, has: new Set() });
      picture?.cuts.add(p);
      scene.add(mesh); mesh.updateMatrixWorld(true);
    }
    const fresh = triangles.filter(t => !p.has.has(t)), { geometry: mine } = p.mesh, from = p.has.size * 3;
    if (!fresh.length) return;
    if (from + fresh.length * 3 > mine.index.count) {
      const larger = new Uint32Array(Math.max(mine.index.count * 2, from + fresh.length * 3)); larger.set(mine.index.array.subarray(0, from));
      drop(mine); p.mesh.geometry = share(p.whole, new THREE.BufferAttribute(larger, 1));
    }
    const to = p.mesh.geometry, out = p.cut.index;
    fresh.forEach((t, i) => {
      p.has.add(t);
      for (let k = 0; k < 3; k++) to.index.array[from + i * 3 + k] = corner(t + k);
      out.array[t + 1] = out.array[t + 2] = out.array[t];   // a triangle without any size
      out.addUpdateRange(t, 3);
    });
    to.setDrawRange(0, p.has.size * 3);
    to.index.needsUpdate = out.needsUpdate = true;
  }
  // Which triangles have a corner of the hole on them? The work stops when the time is over and goes on in the next picture
  function* look({ object, hole }) {
    const list = [];
    space(hole);
    const { min, max } = around.clone().applyMatrix4(to.copy(object.matrixWorld).invert()), { index, attributes: { position: P } } = object.geometry, a = P.isInterleavedBufferAttribute ? null : P.array, b = index?.array, n = (index ?? P).count;
    if (!a) return list;
    const { x: x0, y: y0, z: z0 } = min, { x: x1, y: y1, z: z1 } = max;
    for (let i = 0; i < n; i += 3) {
      if (i % 24576 === 0 && i) yield;
      const p = (b ? b[i] : i) * 3, q = (b ? b[i + 1] : i + 1) * 3, r = (b ? b[i + 2] : i + 2) * 3;
      if (a[p] < x0 && a[q] < x0 && a[r] < x0 || a[p] > x1 && a[q] > x1 && a[r] > x1 || a[p + 1] < y0 && a[q + 1] < y0 && a[r + 1] < y0 || a[p + 1] > y1 && a[q + 1] > y1 && a[r + 1] > y1 || a[p + 2] < z0 && a[q + 2] < z0 && a[r + 2] < z0 || a[p + 2] > z1 && a[q + 2] > z1 && a[r + 2] > z1) continue;
      list.push(i);
    }
    return list;
  }
  const space = ({ at, way, length, radius }) => around.makeEmpty().expandByPoint(end.copy(at).addScaledVector(way, -AROUND)).expandByPoint(end.copy(at).addScaledVector(way, length + AROUND)).expandByScalar(radius * REACH);
  // Its material is made in the background, so the first hole of a kind is a few pictures late instead of stopping the game
  async function wear(object, triangles) {
    const { material } = object, now = turn;
    if (picture && scene.environment && !ready.has(material)) {
      if (!making.has(material)) making.set(material, picture.holed(object, store, scene).catch(console.error).then(() => { if (now === turn) ready.add(material); making.delete(material); }));
      await making.get(material);
    }
    if (object.material === material && now === turn) part(object, triangles);
  }
  all = {
    holes: store.holes, flaps: store.flaps, parts, get count() { return store.count; },
    // drawn = the mesh that was hit when it is seen itself, otherwise it is looked for
    add(hole, drawn = null) {
      const one = store.add(hole);
      if (drawn && can(drawn.material)) { queue.push({ object: drawn, hole: one }); return one; }
      space(one);
      scene.traverseVisible(o => {
        if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !(o.layers.mask & 1) || Array.isArray(o.material) || !can(o.material)) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        if (box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).intersectsBox(around)) queue.push({ object: o, hole: one });
      });
      return one;
    },
    // Every weapon calls it, the work is done once
    update() {
      if (!queue.length || performance.now() - last < 2) return;
      const from = last = performance.now();
      while (queue.length && performance.now() - from < SPEND) {
        found ??= look(queue[0]);
        const { done, value } = found.next();
        if (!done) continue;
        const { object } = queue.shift();
        found = null;
        if (value.length) wear(object, value);
      }
    },
    clear() {
      queue.length = 0; found = null; turn++; ready.clear();
      for (const p of parts.values()) { picture?.cuts.delete(p); p.mesh.removeFromParent(); drop(p.mesh.geometry); drop(p.cut); }
      parts.clear(); store.clear(true);
    }
  };
  stores.set(scene, all);
  return all;
}

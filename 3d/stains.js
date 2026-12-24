// Wet stains on the clothes of a skinned body: they soak in, grow and run down, and stay where they are however the body moves. Drawn in the materials of the body, so they cost no meshes.
//   const stains = createStains(body.root); const wound = stains.hit({ part: 'chest', at, way, size: 0.05 });   where a bullet went in and out, in the world. null = it missed the clothes
//   every frame: stains.update(dt); stains.clear();
// part = a name of puppet.js, the bones of it are those of figure.js. The materials must belong to this body alone
import * as THREE from 'three';

const MOST = 14, NEAR = 0.07, SOAK = 3.5;   // stains at once, the oldest makes room, m from the skin that still count as a hit, s in which one grows
const SIDE = { R: 'Right', L: 'Left' }, OF = { pelvis: ['Hips'], chest: ['Spine2', 'Spine1', 'Spine', 'RightShoulder', 'LeftShoulder'], head: ['Head', 'Neck'], arm: ['Arm'], fore: ['ForeArm', 'ForeArmRoll'], hand: ['Hand', 'ForeArmRoll'], thigh: ['UpLeg'], shin: ['Leg'], foot: ['Foot', 'ToeBase'] };
const bonesOf = part => { const [kind, side] = part.split('_'); return side ? OF[kind].map(b => SIDE[side] + b) : OF[kind]; };

const PARS = `
varying vec3 vStain;
uniform vec4 stainAt[${MOST}];    // place on the body as it was made, radius
uniform vec4 stainWay[${MOST}];   // where down was when it came, how far it ran, m
uniform float stainHole[${MOST}]; // radius of the hole
uniform int stains;
float stainDot(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float stainNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(stainDot(i), stainDot(i + vec3(1, 0, 0)), f.x), mix(stainDot(i + vec3(0, 1, 0)), stainDot(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(stainDot(i + vec3(0, 0, 1)), stainDot(i + vec3(1, 0, 1)), f.x), mix(stainDot(i + vec3(0, 1, 1)), stainDot(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
`;
const PAINT = `
float wet = 0.0;
if (stains > 0) {
  float n = stainNoise(vStain * 60.0) * 0.6 + stainNoise(vStain * 190.0) * 0.4, hole = 0.0;
  for (int i = 0; i < ${MOST}; i++) {
    if (i >= stains) break;
    vec3 d = vStain - stainAt[i].xyz;
    float r = stainAt[i].w, run = stainWay[i].w;
    if (dot(d, d) > (r * 1.5 + run) * (r * 1.5 + run)) continue;
    float down = dot(d, stainWay[i].xyz);
    vec3 aside = d - stainWay[i].xyz * down;
    // Under the wound it gets narrower and breaks into streams
    float k = clamp(down / max(run, 0.001), 0.0, 1.0), streams = stainNoise(vec3(aside.xz * 110.0, float(i) * 7.0));
    float q = min(length(d), length(vec2(length(aside) * (1.6 + k * 3.0 * streams), down > 0.0 ? down * r / (r + run) : down))) / max(r, 0.0001);
    wet = max(wet, smoothstep(1.0, 0.8, q * (0.45 + 1.1 * n)));
    hole = max(hole, smoothstep(stainHole[i] * 1.15, stainHole[i] * 0.8, length(d) * (0.8 + 0.4 * n)));
  }
  float weave = 0.75 + 0.5 * dot(diffuseColor.rgb, vec3(0.333)) / (dot(diffuseColor.rgb, vec3(0.333)) + 0.05);   // the cloth is still seen in it
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.0028, 0.0025) * weave * (0.65 + 0.5 * n), wet * 0.94);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006, 0.0008, 0.0008), hole);
}
`;

const lists = new WeakMap(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), v = new THREE.Vector3(), to = new THREE.Matrix4(), back = new THREE.Matrix4(), ray = new THREE.Ray(), far = new THREE.Vector3();
// Triangles of a mesh by the bone that moves them, once for every geometry: { bone index: [corners of vertices] }
function trianglesOf(geometry) {
  if (lists.has(geometry)) return lists.get(geometry);
  const { skinIndex: J, skinWeight: W } = geometry.attributes, index = geometry.index, n = index ? index.count : geometry.attributes.position.count, list = {};
  for (let i = 0; i < n; i += 3) {
    const seen = new Set(), t = [0, 1, 2].map(k => index ? index.getX(i + k) : i + k);
    for (const o of t) for (let k = 0; k < 4; k++) if (W.getComponent(o, k) > 0.25) seen.add(J.getComponent(o, k));
    for (const bone of seen) (list[bone] ??= []).push(...t);
  }
  lists.set(geometry, list);
  return list;
}

export function createStains(root) {
  const meshes = [], at = Array.from({ length: MOST }, () => new THREE.Vector4()), way = Array.from({ length: MOST }, () => new THREE.Vector4(0, -1, 0, 0)), hole = new Array(MOST).fill(0), count = { value: 0 };
  const uniforms = { stainAt: { value: at }, stainWay: { value: way }, stainHole: { value: hole }, stains: count }, list = [];
  let next = 0;
  root.traverse(o => {
    if (!o.isSkinnedMesh) return;
    meshes.push(o); trianglesOf(o.geometry);   // now, not at the first hit
    const before = o.material.onBeforeCompile, key = o.material.customProgramCacheKey();   // dye.js may draw in it too
    o.material.onBeforeCompile = (s, renderer) => {
      before.call(o.material, s, renderer);
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = 'varying vec3 vStain;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvStain = (bindMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = PARS + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + PAINT).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.3, wet * 0.85);');
    };
    o.material.customProgramCacheKey = () => 'stains ' + key;
    o.material.needsUpdate = true;
  });

  // Where a way through the world meets the clothes: the first and the last place, each with its bone
  function through(part, from, dir) {
    let first = null, last = null, nearest = null;
    for (const mesh of meshes) {
      const { bones, boneInverses } = mesh.skeleton, P = mesh.geometry.attributes.position, tris = trianglesOf(mesh.geometry);
      for (const name of bonesOf(part)) {
        const i = bones.findIndex(o => o.name === name), t = tris[i];
        if (!t) continue;
        to.multiplyMatrices(bones[i].matrixWorld, boneInverses[i]); back.copy(to).invert();
        ray.origin.copy(from).applyMatrix4(back); ray.direction.copy(dir).transformDirection(back);
        const keep = (d, point) => ({ d, bone: bones[i], inverse: boneInverses[i], point: point.clone(), normal: new THREE.Vector3().subVectors(b, a).cross(v.subVectors(c, a)).normalize() });
        for (let k = 0; k < t.length; k += 3) {
          a.fromBufferAttribute(P, t[k]).applyMatrix4(mesh.bindMatrix); b.fromBufferAttribute(P, t[k + 1]).applyMatrix4(mesh.bindMatrix); c.fromBufferAttribute(P, t[k + 2]).applyMatrix4(mesh.bindMatrix);
          if (ray.intersectTriangle(a, b, c, false, far)) {
            const d = far.distanceTo(ray.origin);
            if (!first || d < first.d) first = keep(d, far);
            if (!last || d > last.d) last = keep(d, far);
          } else if (!first) {   // it went by: the closest corner will do
            const d = ray.distanceSqToPoint(a);
            if (d < NEAR * NEAR && (!nearest || d < nearest.off)) nearest = Object.assign(keep(v.subVectors(a, ray.origin).dot(ray.direction), a), { off: d });
          }
        }
      }
    }
    return first ? { first, last: last.d - first.d > 0.02 ? last : null } : nearest && { first: nearest, last: null };
  }
  // A place on the clothes that goes with them
  const spot = (h, out) => ({
    gone: false,
    where: to => to.copy(h.point).applyMatrix4(h.inverse).applyMatrix4(h.bone.matrixWorld),
    normal: (() => { const n = h.normal.clone().transformDirection(h.inverse).transformDirection(h.bone.matrixWorld); return n.dot(out) < 0 ? n.negate() : n; })()
  });
  function stain(h, size, open) {
    const i = next++ % MOST, down = new THREE.Vector3(0, -1, 0).transformDirection(back.multiplyMatrices(h.bone.matrixWorld, h.inverse).invert());
    at[i].set(h.point.x, h.point.y, h.point.z, 0.004); way[i].set(down.x, down.y, down.z, 0); hole[i] = open;
    count.value = Math.min(next, MOST);
    list[i] = { age: 0, size, run: size * (1 + Math.random() * 1.6) * (1 - 0.6 * Math.min(1, Math.abs(h.normal.dot(down)))) };
  }
  const spots = new Set();
  return {
    // size = radius of the stain once it soaked in, m. out = how much larger it is where the bullet left, 0 = it stayed inside. Gives { entry, exit: { where(vector), normal, gone } }, gone = the clothes are clean again
    hit({ part, at: place, way: dir, size = 0.05, out = 1.4 }) {
      const h = through(part, v.copy(place).addScaledVector(dir, -0.4).clone(), dir);
      if (!h) return null;
      const wound = { entry: spot(h.first, a.copy(dir).negate()), exit: h.last && spot(h.last, dir) };
      stain(h.first, size, 0.0055);
      if (h.last && out) stain(h.last, size * out, 0.009);
      for (const s of [wound.entry, wound.exit]) if (s) spots.add(s);
      return wound;
    },
    update(dt) {
      for (let i = 0; i < count.value; i++) {
        const s = list[i];
        if (s.age > SOAK * 4) continue;
        s.age += dt;
        at[i].w = s.size * (0.28 + 0.72 * (1 - Math.exp(-s.age / SOAK * 2.2)));
        way[i].w = s.run * (1 - Math.exp(-s.age / SOAK));
      }
    },
    get count() { return count.value; },
    clear() { next = count.value = 0; for (const s of spots) s.gone = true; spots.clear(); }
  };
}

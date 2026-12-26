// Paint over a finished weapon and everything on it: one square picture that repeats, laid on from the side, from above and from the front, so it goes on over all parts and needs no unwrapped picture of its own for every model.
// The shape, scratches, engraved lines and worn edges of the model stay seen through it. Another finish changes only a picture and a few numbers, never a material, so it is seen in the next picture without a stop.
//   const coat = createCoat(root, { bare: /spring|barrel/ });           materials of the model become its own and can be painted from now on, `own: true` = they already are nobody else's, scale = how many times larger the pattern is, for a large thing
//   coat.add(object, { on: part, at: [x, y, z] });                       something fixed to it gets the same paint. on, at = the part of the weapon and the place on it in metres, so that the pattern goes on
//   await coat.put(finish, texture => picture.ready(texture));            null = as it was made. The old one stays until the new one is on the graphics card
//   await coat.put(finish, ready, 'barrel');                              only one area of it, coat.now.barrel = what is there
// Areas are painted each on its own: 'body' is everything that is not named, 'things' is whatever add() brought, others are named by the weapon: `areas: { barrel: /^(barrel|gas_tube)$/, body: /^handguard$/ }`.
// A part takes its children with it, except those that are named for another area. 'things' may be named too, for a scope that is a part of the model
// finish: {
//   map: address of the picture, its alpha: 1 = paint, 0 = special
//   tile: metres of the weapon one picture covers (0.2)
//   rough, metal: [paint, special] roughness and metalness (0.5, 0)
//   worn: 0 to 1, how much the metal looks out where the model is scratched (0.5)
//   glow: how strongly the special places shine by themselves (0)
//   pearl: 0 to 1, how much the colour changes with the angle it is seen from (0)
// }
// Only materials with a picture of colours are painted: glass, lights and writing stay. bare = names of meshes, or of their parents, that are not painted. gun.coat of firearm.js is one of these
// Parts of two areas that share a material get one each, which has the same pictures. copied(material, copy) = whoever changes the pictures of a material later has to change the copy too, see follow() in pieces.js
import * as THREE from 'three';
import { fileOf, pictureOf } from './pictures.js';

const PLAIN = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1), ROUND = /^(case|primer|bullet|case_fired|link)$/;
PLAIN.needsUpdate = true;
const VERTEX = `#include <common>
attribute vec3 coatAt;
uniform vec3 coatFrom;
varying vec3 vCoat, vCoatWay;`;
const HEAD = `#include <common>
uniform sampler2D coatMap;
uniform vec4 coatHow;    // roughness and metalness of the paint, then of the special places
uniform vec4 coatMore;   // pictures in a metre, wear, glow, pearl. No picture = 0 of them
varying vec3 vCoat, vCoatWay;`;
const PAINT = `#include <emissivemap_fragment>
if (coatMore.x > 0.0) {
  vec3 on = vCoat * coatMore.x, side = abs(normalize(vCoatWay));
  side = pow(side, vec3(7.0)); side /= side.x + side.y + side.z;
  // The gradients are taken before the branches, otherwise the edges between them would be seen
  vec4 coat = texture2D(coatMap, vec2(on.z, -on.y)) * side.x + texture2D(coatMap, vec2(on.z, on.x)) * side.y + texture2D(coatMap, vec2(on.x, -on.y)) * side.z;
  float special = 1.0 - coat.a;
  // What is lighter or darker than its surroundings on the bare model: scratches and worn edges, engraved lines and dirt
  const vec3 LIGHT = vec3(0.3, 0.5, 0.2);
  float here = dot(sampledDiffuseColor.rgb, LIGHT) + 0.004, around = dot(texture2D(map, vMapUv, 4.0).rgb, LIGHT) + 0.004, detail = here / around;
  vec3 paint = coat.rgb * clamp(mix(1.0, detail, 0.45), 0.45, 1.25);
  #ifdef USE_AOMAP
    paint *= mix(0.45, 1.0, texture2D(aoMap, vAoMapUv).r);
  #endif
  float facing = abs(dot(normal, normalize(vViewPosition)));
  vec3 shift = 0.5 + 0.5 * cos(6.2832 * (facing * 1.15 + vec3(0.02, 0.36, 0.70)));
  paint = mix(paint, paint * (0.35 + 1.9 * shift) + 0.02 * shift, coatMore.w);
  float bare = coatMore.y * smoothstep(1.5, 2.6, detail);
  diffuseColor.rgb = mix(paint, diffuseColor.rgb, bare);
  roughnessFactor = mix(clamp(mix(coatHow.x, coatHow.z, special) + 0.35 * (roughnessFactor - 0.5), 0.12, 1.0), roughnessFactor, bare);
  metalnessFactor = mix(mix(coatHow.y, coatHow.w, special), metalnessFactor, bare);
  totalEmissiveRadiance += coat.rgb * special * coatMore.z * (1.0 - bare);
}`;

// Where every point is on the weapon at rest, so that the slide takes its paint with it. The shape is shared by all copies of the model, so it is computed once
const inverse = new THREE.Matrix4(), way = new THREE.Matrix4(), v = new THREE.Vector3();
function place(mesh, root) {
  const { geometry } = mesh;
  if (geometry.attributes.coatAt) return;
  way.multiplyMatrices(inverse.copy(root.matrixWorld).invert(), mesh.matrixWorld);
  const { position } = geometry.attributes, at = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) v.fromBufferAttribute(position, i).applyMatrix4(way).toArray(at, i * 3);
  geometry.setAttribute('coatAt', new THREE.BufferAttribute(at, 3));
}

function painted(material, uniforms) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', VERTEX).replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoat = coatAt + coatFrom; vCoatWay = normal;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', HEAD).replace('#include <emissivemap_fragment>', PAINT);
  };
  material.customProgramCacheKey = () => 'coat ' + key;
  material.needsUpdate = true;
  return material;
}

export function createCoat(root, { bare = null, own = false, scale = 1, areas = {}, copied = null } = {}) {
  const known = new WeakSet(), named = Object.entries(areas), list = {};
  const rests = new WeakMap();   // where the parts are while the weapon rests, for what is fixed to them later
  // What one area is painted with. The numbers belong to all of its materials
  for (const id of new Set(['body', 'things', ...Object.keys(areas)])) list[id] = { map: { value: PLAIN }, how: { value: new THREE.Vector4(0.5, 0, 0.5, 0) }, more: { value: new THREE.Vector4() }, asked: 0, now: null, picture: null };
  function add(object, { at = [0, 0, 0], on = null, bare: not = null, own: mine = own, area: first = 'things' } = {}) {
    if (known.has(object)) return;
    known.add(object);
    const coatFrom = { value: new THREE.Vector3(...at).add(rests.get(on) ?? v.set(0, 0, 0)) }, copies = new Map(), { parent } = object;   // copies: material: { area: the one it has there }
    parent?.remove(object);   // its own space, wherever it hangs now
    object.updateMatrixWorld(true);
    if (object === root) root.traverse(o => rests.set(o, root.worldToLocal(o.getWorldPosition(new THREE.Vector3()))));
    function materialFor(from, area) {
      if (!copies.has(from)) copies.set(from, { before: from.onBeforeCompile, key: from.customProgramCacheKey, areas: {} });
      const { before, key, areas: made } = copies.get(from);
      if (made[area]) return made[area];
      let material = from;
      if (!mine || Object.keys(made).length) {
        material = from.clone();
        if (Object.hasOwn(from, 'onBeforeCompile')) Object.assign(material, { onBeforeCompile: before, customProgramCacheKey: key });
        copied?.(from, material);
      }
      const { map, how, more } = list[area];
      return made[area] = painted(material, { coatMap: map, coatHow: how, coatMore: more, coatFrom });
    }
    (function walk(o, area) {
      if (not?.test(o.name) || ROUND.test(o.name)) return;
      if (object === root) area = named.find(([, names]) => names.test(o.name))?.[0] ?? area;
      if (o.isMesh && o.material.map && !o.isInstancedMesh) { place(o, object); o.material = materialFor(o.material, area); }
      for (const child of o.children) walk(child, area);
    })(object, first);
    parent?.add(object);
  }
  add(root, { bare, area: 'body' });
  async function lay(it, finish, ready) {
    if (finish === it.now) { it.asked++; return; }
    const mine = ++it.asked, next = finish && pictureOf(fileOf(finish.map), true);
    if (next) {
      try { const texture = await next.take(); await ready?.(texture); } catch (e) { next.drop(); throw e; }
      if (mine !== it.asked) { next.drop(); return; }
    }
    it.picture?.drop(); it.picture = next; it.now = finish;
    const { tile = 0.2, rough = [0.5, 0.5], metal = [0, 0], worn = 0.5, glow = 0, pearl = 0 } = finish ?? {};
    it.map.value = next?.now ?? PLAIN;
    it.how.value.set(rough[0], metal[0], rough[1], metal[1]);
    it.more.value.set(finish ? 1 / (tile * scale) : 0, worn, glow, pearl);
  }
  return {
    add, areas: Object.keys(list),
    get now() { return Object.fromEntries(Object.entries(list).map(([id, it]) => [id, it.now])); },
    async put(finish, ready = null, area = null) { await Promise.all((area ? [list[area]] : Object.values(list)).map(it => it && lay(it, finish, ready))); },
    dispose() { for (const it of Object.values(list)) { it.asked++; it.picture?.drop(); it.picture = null; } }
  };
}
// Two steps ahead: warm only downloads the picture, prepare also unpacks it, for a finish that is about to be chosen
export async function warmFinish(finish) { await pictureOf(fileOf(finish.map), true).blob(); }
export async function prepareFinish(finish) { const p = pictureOf(fileOf(finish.map), true); try { await p.take(); } finally { p.drop(); } }

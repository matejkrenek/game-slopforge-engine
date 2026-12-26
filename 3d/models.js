// Finished models with textures (glTF), for example from Blender. Units are metres, forward is -Z, up is +Y.
// const pistol = await loadModel(new URL('./pistol.gltf.json', import.meta.url)); scene.add(pistol.root); pistol.part('slide').position.z = 0.03
import * as THREE from 'three';
import { fileOf, pictureOf } from './pictures.js';
import { bytes } from './read.js';
import { readModel } from './reading.js';

const files = new Map(), shapes = new Map();
// Pictures written into the model as text (tools/pack.mjs) are decoded away from the page like those beside it, without fetching their data: addresses
function within(loader) {
  const beside = loader.load;
  loader.load = function (url, done, progress, failed) {
    const [, type, data] = url.match(/^data:([^;]+);base64,([^]*)$/) ?? [];
    if (!data) return beside.call(this, url, done, progress, failed);
    this.manager.itemStart(url);
    createImageBitmap(new Blob([bytes(data)], { type }), { ...this.options, colorSpaceConversion: 'none' }).then(picture => { done(picture); this.manager.itemEnd(url); }, e => { failed?.(e); this.manager.itemError(url); this.manager.itemEnd(url); });
  };
}
async function open(from) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');   // only for games that need it
  const loader = new GLTFLoader();
  // Pictures beside a model are decoded away from the page, so it does not stand still. Those inside the geometry are read as ordinary pictures, not fetched: a published page may not fetch blob: addresses either
  loader.register(parser => {
    const { images } = parser.json;
    if (images?.some(i => i.bufferView !== undefined)) parser.textureLoader = new THREE.TextureLoader(parser.options.manager);
    else if (parser.textureLoader.isImageBitmapLoader && images?.some(i => i.uri?.startsWith('data:'))) within(parser.textureLoader);
    return { name: 'pictures' };
  });
  if (from instanceof ArrayBuffer) return loader.parseAsync(from, '');
  const url = new URL(from, document.baseURI), base = new URL('.', url).href;
  if (/\.gltf\.(json|png)$/.test(url.pathname)) {
    const { glb, sources } = await readModel(url.href);
    return { ...await loader.parseAsync(glb, base), sources };
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} HTTP ${r.status}`);
  return loader.parseAsync(await r.arrayBuffer(), base);
}
// A model without its pictures: { scene, animations, sources }, `sources` = the pictures by the name of the material and what they are for there, { <name>: { map, normalMap, ... } }, see read.js, {} = it has them on. Everybody shares it, clone it before a change. From an address or the data of a file
export async function loadShape(from) {
  const key = from instanceof ArrayBuffer ? from : String(from);
  if (!shapes.has(key)) { const file = open(from).then(({ scene, animations, sources = {} }) => ({ scene, animations, sources })); shapes.set(key, file); file.catch(() => shapes.delete(key)); }
  return shapes.get(key);
}
// A copy with materials of its own, `each(material, name)` changes them. Geometry is shared
export async function copyShape(scene, each) {
  let skinned = false;
  scene.traverse(o => { skinned ||= !!o.isSkinnedMesh; });
  const root = skinned ? (await import('three/addons/utils/SkeletonUtils.js')).clone(scene) : scene.clone(true), own = new Map();
  if (each) root.traverse(o => { if (!o.isMesh) return; if (!own.has(o.material)) { const m = o.material.clone(); own.set(o.material, m); each(m, m.name); } o.material = own.get(o.material); });
  return root;
}
// The model with its pictures, they stay for good
async function whole(from) {
  const { scene, animations, sources } = await loadShape(from), slots = {};
  if (!Object.keys(sources).length) return { scene, animations };
  await Promise.all(Object.entries(sources).flatMap(([name, list]) => (slots[name] = {}, Object.entries(list).map(async ([slot, source]) => { if (source) slots[name][slot] = await pictureOf(source, slot === 'map').take(); }))));
  return { scene: await copyShape(scene, (m, name) => Object.assign(m, slots[name])), animations };
}
// from = address or the data of a file (ArrayBuffer). Every call gives a copy of its own, geometry and textures are shared.
// Returns { root, part(name), parts: Map, clips }; an unknown part is an error, so a renamed one is found at once
export async function loadModel(from, { shadows = true, sharp = 8 } = {}) {
  const key = from instanceof ArrayBuffer ? from : String(from);
  let file = files.get(key);
  if (!file) { file = whole(from); files.set(key, file); file.catch(() => files.delete(key)); }
  const { scene, animations } = await file, root = await copyShape(scene);
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = shadows;
    for (const m of [o.material].flat()) for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.aoMap]) if (t && t.anisotropy !== sharp) { t.anisotropy = sharp; t.needsUpdate = true; }
  });
  return { root, clips: animations, ...partsOf(root) };
}
export function partsOf(root) {
  const parts = new Map();
  root.traverse(o => { if (o.name) parts.set(o.name, o); });
  return { parts, part(name) { const o = parts.get(name); if (!o) throw new Error(`The model has no part "${name}", it has: ${[...parts.keys()].join(', ')}`); return o; } };
}

// A picture of colours for a model, decoded away from the page. Shared by everybody who asks for it
const colours = new Map();
export function loadPicture(url) {
  const key = String(url);
  if (!colours.has(key)) { const texture = pictureOf(fileOf(key), true).take(); colours.set(key, texture); texture.catch(() => colours.delete(key)); }
  return colours.get(key);
}
// What somebody puts on: the address of a model, or { model, map } = the same shape with another picture of colours
export const pieceOf = piece => piece?.model ? piece : { model: piece };

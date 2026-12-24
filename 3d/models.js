// Finished models with textures (glTF), for example from Blender. Units are metres, forward is -Z, up is +Y.
// const pistol = await loadModel(new URL('./pistol.gltf.json', import.meta.url)); scene.add(pistol.root); pistol.part('slide').position.z = 0.03
import * as THREE from 'three';
import { fromSlim } from './slim.js';

const files = new Map();
// A published page gives .glb and .bin only to its owner and may not fetch data: addresses. So a model is best kept as <name>.gltf.json: ordinary glTF
// with the geometry inside in base64 and pictures as PNG beside it. Here it is put together into a GLB in memory
function bytes(base64) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(base64);
  const text = atob(base64), out = new Uint8Array(text.length);
  for (let i = 0; i < out.length; i++) out[i] = text.charCodeAt(i);
  return out;
}
function pack(gltf) {
  const pad = n => (n + 3) & ~3, bin = gltf.slim ? fromSlim(gltf, bytes(gltf.slim.data)) : bytes(gltf.buffers[0].uri.split(',')[1]);
  const text = new TextEncoder().encode(JSON.stringify({ ...gltf, slim: undefined, buffers: [{ ...gltf.buffers[0], uri: undefined }] })), start = 20 + pad(text.length);
  const glb = new Uint8Array(start + 8 + pad(bin.length)), view = new DataView(glb.buffer);
  glb.fill(32, 20, start);   // JSON is padded by spaces
  glb.set(text, 20);
  glb.set(bin, start + 8);
  [0x46546c67, 2, glb.length, pad(text.length), 0x4e4f534a].forEach((v, i) => view.setUint32(i * 4, v, true));   // glTF, version, length, JSON chunk
  view.setUint32(start, pad(bin.length), true);
  view.setUint32(start + 4, 0x004e4942, true);   // BIN chunk
  return glb.buffer;
}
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
// bare = without its pictures: only their list goes to `sources`, as { <name of a material>: { map, normalMap, ... } }, see pieces.js
async function open(from, sources = null) {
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
  const url = new URL(from, document.baseURI), r = await fetch(url);
  if (!r.ok) throw new Error(`${url} HTTP ${r.status}`);
  const base = new URL('.', url).href;
  if (!/\.json$/.test(url.pathname)) return loader.parseAsync(await r.arrayBuffer(), base);
  const gltf = await r.json();
  if (sources) strip(gltf, base, url, sources);
  return loader.parseAsync(gltf.slim || gltf.buffers?.length === 1 && gltf.buffers[0].uri?.startsWith('data:') ? pack(gltf) : JSON.stringify(gltf), base);
}
// Takes the pictures out of a model and says what each material had: { id, blob() }. id = where it is in a sheet of drafts: <file>-<name of the picture>
function strip(gltf, base, url, sources) {
  const { textures = [], images = [], materials = [] } = gltf, file = url.pathname.split('/').pop().replace(/\.gltf\.json$/, '');
  const source = at => {
    if (!at) return null;
    const t = textures[at.index], { uri, name } = images[t.extensions?.EXT_texture_webp?.source ?? t.source], [, type, data] = uri.match(/^data:([^;]+);base64,([^]*)$/) ?? [];
    return data ? { key: `${url} ${name}`, id: `${file}-${name}`, blob: async () => new Blob([bytes(data)], { type }) } : fileOf(new URL(uri, base));
  };
  for (const m of materials) {
    const p = m.pbrMetallicRoughness ?? {}, rough = source(p.metallicRoughnessTexture);
    sources[m.name] = { map: source(p.baseColorTexture), normalMap: source(m.normalTexture), roughnessMap: rough, metalnessMap: rough, aoMap: source(m.occlusionTexture) };
    delete p.baseColorTexture; delete p.metallicRoughnessTexture; delete m.normalTexture; delete m.occlusionTexture;
  }
  delete gltf.textures; delete gltf.images; delete gltf.samplers;
  gltf.extensionsUsed = gltf.extensionsUsed?.filter(name => name !== 'EXT_texture_webp');
}
// A picture that is a file of its own, for pieces.js
export const fileOf = at => {
  const url = String(at);
  return { key: url, id: url.split('/').pop().replace(/\.\w+$/, ''), blob: async () => { const r = await fetch(url); if (!r.ok) throw new Error(`${url} HTTP ${r.status}`); return r.blob(); } };
};
// A skinned model without its pictures: { scene, sources }, `sources` as in open(). Everybody shares it, clone it before a change
export async function loadShape(from) {
  const key = 'bare ' + from;
  if (!files.has(key)) { const sources = {}, file = open(from, sources).then(({ scene }) => ({ scene, sources })); files.set(key, file); file.catch(() => files.delete(key)); }
  return files.get(key);
}
// from = address or the data of a file (ArrayBuffer). Every call gives a copy of its own, geometry and textures are shared.
// Returns { root, part(name), parts: Map, clips }; an unknown part is an error, so a renamed one is found at once
export async function loadModel(from, { shadows = true, sharp = 8 } = {}) {
  const key = from instanceof ArrayBuffer ? from : String(from);
  let file = files.get(key);
  if (!file) { file = open(from); files.set(key, file); file.catch(() => files.delete(key)); }
  const gltf = await file;
  let skinned = false;
  gltf.scene.traverse(o => { skinned ||= !!o.isSkinnedMesh; });
  const root = skinned ? (await import('three/addons/utils/SkeletonUtils.js')).clone(gltf.scene) : gltf.scene.clone(true), parts = new Map();
  root.traverse(o => {
    if (o.name) parts.set(o.name, o);
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = shadows;
    for (const m of [o.material].flat()) for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.aoMap]) if (t && t.anisotropy !== sharp) { t.anisotropy = sharp; t.needsUpdate = true; }
  });
  return { root, parts, clips: gltf.animations, part(name) { const o = parts.get(name); if (!o) throw new Error(`The model has no part "${name}", it has: ${[...parts.keys()].join(', ')}`); return o; } };
}

// A picture of colours for a model, decoded away from the page. Shared by everybody who asks for it
const pictures = new Map();
export function loadPicture(url, { sharp = 8 } = {}) {
  const key = String(url);
  if (!pictures.has(key)) {
    const picture = new THREE.ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).loadAsync(key).then(image => {
      const t = new THREE.Texture(image);
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = sharp; t.needsUpdate = true;
      return t;
    });
    pictures.set(key, picture); picture.catch(() => pictures.delete(key));
  }
  return pictures.get(key);
}
// What somebody puts on: the address of a model, or { model, map } = the same shape with another picture of colours
export const pieceOf = piece => piece?.model ? piece : { model: piece };

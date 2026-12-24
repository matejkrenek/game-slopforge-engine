// Clothes that are changed often: their shapes and pictures are shared by everybody who wears them, and what nobody has worn for a while leaves the memory. figure.wear() and arms.dress() take them from here.
// A piece = the address of a model kept as .gltf.json, or { model, map } = with another picture of colours, so skins of one cut share the model.
// So that a change is seen at once, a game can get ready:
//   await loadDrafts(url, { size, cells })     one picture with a small copy of every picture of the pieces, cells = { 'mask-skull-colour': [x, y] }: the file without its ending, for one inside of a model <file of the model>-<name of the picture>.
//                                              From then on a new piece is worn at once from its draft, sharp pictures come a moment later
//   await warmPiece(piece)                     downloads it and reads its shape. Pictures stay packed, so all of the pieces of a game may be warm
//   await preparePiece(piece)                  also unpacks the pictures, for the one that is about to be chosen
import * as THREE from 'three';
import { fileOf, loadShape, pieceOf } from './models.js';

const KEEP = 18, SHARP = 8, all = new Map(), idle = new Set(), drafts = new Map();   // unpacked pictures that nobody wears, one has 9 to 16 MB
export const keyOf = piece => { const { model, map } = pieceOf(piece); return model ? `${model} ${map ?? ''}` : ''; };

function textureOf(image, colour) {
  const t = new THREE.Texture(image);
  t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = SHARP; t.needsUpdate = true;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const unpack = (blob, ...part) => createImageBitmap(blob, ...part, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

// One picture: packed once it was needed, unpacked while somebody wears it
function pictureOf(source, colour) {
  let it = all.get(source.key);
  if (it) return it;
  let packed = null, texture = null, users = 0;
  it = {
    now: null,   // the texture, once it is unpacked
    blob() { packed ??= source.blob().catch(e => { packed = null; throw e; }); return packed; },
    take() {
      users++; idle.delete(it);
      texture ??= it.blob().then(blob => unpack(blob)).then(image => it.now = textureOf(image, colour)).catch(e => { texture = null; throw e; });
      return texture;
    },
    drop() {
      if (--users) return;
      idle.add(it);
      for (const old of idle) { if (idle.size <= KEEP) break; idle.delete(old); old.forget(); }
    },
    forget() { const gone = texture; texture = it.now = null; gone?.then(t => { t.dispose(); t.image.close(); }, () => {}); }
  };
  all.set(source.key, it);
  return it;
}

// What wears a piece keeps it open until it has another one
export function openPiece(piece) {
  const { model, map } = pieceOf(piece);
  let slots = null, sources = null, taken = null;
  const one = {
    // Its mesh: { geometry, skeleton, material }, has to come before the rest
    async shape(name) {
      const file = await loadShape(model);
      let mesh = null;
      file.scene.traverse(o => { if (o.isSkinnedMesh && (!name || o.name === name)) mesh ??= o; });
      if (!mesh) throw new Error(`${model} has no "${name}"`);
      sources = { ...file.sources[mesh.material.name] };
      if (map) sources.map = fileOf(map);
      slots = Object.fromEntries(Object.entries(sources).map(([slot, source]) => [slot, source && pictureOf(source, slot === 'map')]));
      return mesh;
    },
    get whole() { return Object.values(slots).every(p => !p || p.now); },
    // The small copies of its pictures, null = there are not all of them
    draft() {
      const found = Object.fromEntries(Object.entries(sources).map(([slot, source]) => [slot, source && drafts.get(source.id)]));
      return Object.values(found).includes(undefined) ? null : found;
    },
    async pictures() {
      taken ??= Object.values(slots).filter(Boolean).map(p => { const t = p.take(); t.catch(() => {}); return [p, t]; });
      await Promise.all(taken.map(([, t]) => t));
      return Object.fromEntries(Object.entries(slots).map(([slot, p]) => [slot, p?.now ?? null]));
    },
    close() { for (const [p] of taken ?? []) p.drop(); taken = []; },
    async warm() { await one.shape(); await Promise.all(Object.values(slots).map(p => p?.blob())); }
  };
  return one;
}
export const warmPiece = piece => openPiece(piece).warm();
export async function preparePiece(piece) {
  const one = openPiece(piece);
  await one.shape();
  try { await one.pictures(); } finally { one.close(); }
}
export async function loadDrafts(url, { size, cells }) {
  const sheet = await unpack(await fileOf(url).blob());
  await Promise.all(Object.entries(cells).map(async ([id, [x, y]]) => drafts.set(id, textureOf(await unpack(sheet, x, y, size, size), id.endsWith('-colour')))));
  sheet.close();
}

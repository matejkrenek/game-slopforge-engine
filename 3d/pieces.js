// Clothes that are changed often: their shapes and pictures are shared by everybody who wears them, and what nobody has worn for a while leaves the memory. figure.wear() and arms.dress() take them from here.
// A piece = the address of a model kept as .gltf.json, or { model, map } = with another picture of colours, so skins of one cut share the model.
// So that a change is seen at once, a game can get ready:
//   await loadDrafts(url, { size, cells })     one picture with a small copy of every picture of the pieces, cells = { 'mask-skull-colour': [x, y] }: the file without its ending, for one inside of a model <file of the model>-<name of the picture>.
//                                              From then on a new piece is worn at once from its draft, sharp pictures come a moment later
//   await warmPiece(piece)                     downloads it and reads its shape. Pictures stay packed, so all of the pieces of a game may be warm
//   await preparePiece(piece)                  also unpacks the pictures, for the one that is about to be chosen
//   await warmModel(url), prepareModel(url)    the same for a whole model, such as a weapon or gloves. openLook(url) shows one, see below
import { breath } from '../lib/pace.js';
import { copyShape, loadShape, partsOf, pieceOf } from './models.js';
import { fileOf, pictureOf, textureOf, unpack } from './pictures.js';

const CUT = 24, drafts = new Map();   // CUT = small copies cut out of their sheet between two pictures of the page
export const keyOf = piece => { const { model, map } = pieceOf(piece); return model ? `${model} ${map ?? ''}` : ''; };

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
// A whole model that is only looked at and soon changed for another one, such as a weapon in a menu. show(ready) puts the pictures on: the small copies at once, then the sharp ones one by one, each after ready(texture).
// It resolves when the model may be seen, which without small copies is when all of it is sharp. close() gives the pictures back, then only the small copies are on it.
// follow(material, copy): the copy of one of its materials gets the same pictures from now on
export async function openLook(url) {
  const { scene, sources } = await loadShape(url), materials = [];
  const root = await copyShape(scene, (m, name) => { if (sources[name]) materials.push([m, sources[name]]); });
  root.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  const slots = materials.flatMap(([m, list]) => Object.entries(list).filter(([, source]) => source).map(([slot, source]) => ({ m, slot, source, picture: pictureOf(source, slot === 'map') })));
  const small = () => slots.every(({ source }) => drafts.has(source.id)), pictures = [...new Set([...slots].sort((a, b) => (b.slot === 'map') - (a.slot === 'map')).map(s => s.picture))];   // colours first
  const put = (which, textureFor) => { for (const s of slots) if (which(s)) { if (!s.m[s.slot]) s.m.needsUpdate = true; s.m[s.slot] = textureFor(s); } };
  const rough = () => { if (small()) put(() => true, s => drafts.get(s.source.id)); };
  let turn = 0, seen = null;
  async function sharpen(mine, quick, ready) {
    const coming = pictures.map(p => p.take());
    for (const t of coming) t.catch(() => {});
    for (const [i, p] of pictures.entries()) {
      const texture = await coming[i];
      if (mine === turn) await ready?.(texture);
      if (mine !== turn) return;
      if (quick) put(s => s.picture === p, () => texture);
    }
    if (!quick) put(() => true, s => s.picture.now);
  }
  const look = {
    root, ...partsOf(root),
    follow(material, copy) { for (const s of slots.filter(s => s.m === material)) { slots.push({ ...s, m: copy }); copy[s.slot] = material[s.slot]; } },
    show(ready) {
      if (seen) return seen;
      rough();
      const quick = small(), sharp = sharpen(++turn, quick, ready);
      sharp.catch(e => { if (quick) console.error(e); else look.close(); });   // it may be tried again
      return seen = quick ? Promise.resolve() : sharp;
    },
    close() {
      if (!seen) return;
      seen = null; turn++;
      rough();
      for (const p of pictures) p.drop();
    }
  };
  return look;
}
// The same two steps ahead for a whole model, also for one that comes by loadModel()
const picturesIn = async url => [...new Set(Object.values((await loadShape(url)).sources).flatMap(list => Object.entries(list).filter(([, s]) => s).map(([slot, s]) => pictureOf(s, slot === 'map'))))];
export async function warmModel(url) { await Promise.all((await picturesIn(url)).map(p => p.blob())); }
export async function prepareModel(url) { const list = await picturesIn(url); try { await Promise.all(list.map(p => p.take())); } finally { for (const p of list) p.drop(); } }

export const warmPiece = piece => openPiece(piece).warm();
export async function preparePiece(piece) {
  const one = openPiece(piece);
  await one.shape();
  try { await one.pictures(); } finally { one.close(); }
}
export async function loadDrafts(url, { size, cells }) {
  const sheet = await unpack(await fileOf(url).blob());
  // Hundreds of them at once would hold up the page
  for (const all = Object.entries(cells); all.length; await breath()) await Promise.all(all.splice(0, CUT).map(async ([id, [x, y]]) => drafts.set(id, textureOf(await unpack(sheet, x, y, size, size), /[-_]colour$/.test(id)))));
  sheet.close();
}

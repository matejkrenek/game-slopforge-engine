// Pictures of models, shared by everybody whose model has them: one is packed once it was needed, unpacked while somebody has it, and the last few that nobody has any more stay for a while.
//   const p = pictureOf(fileOf(url), true); const texture = await p.take(); ... p.drop();     loadModel() takes its pictures for good, pieces.js gives them back
import * as THREE from 'three';

const KEEP = 30, SHARP = 8, all = new Map(), idle = new Set();   // unpacked pictures that nobody has, one has 9 to 16 MB and a weapon has 12 of them

// Where a picture is: { key, id, blob() }, id = its name in a sheet of small copies
export const fileOf = at => {
  const url = String(at);
  return { key: url, id: url.split('/').pop().replace(/\.\w+$/, ''), blob: async () => { const r = await fetch(url); if (!r.ok) throw new Error(`${url} HTTP ${r.status}`); return r.blob(); } };
};
export function textureOf(image, colour) {
  const t = new THREE.Texture(image);
  t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = SHARP; t.needsUpdate = true;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// Away from the page, so it does not stand still
export const unpack = (blob, ...part) => createImageBitmap(blob, ...part, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

// colour = it has colours, the others have numbers
export function pictureOf(source, colour) {
  let it = all.get(source.key);
  if (it) return it;
  const load = source.blob ?? fileOf(source.url).blob;   // one from read.js is an address or the packed picture itself
  let packed = null, texture = null, users = 0;
  it = {
    now: null,   // the texture, once it is unpacked
    blob() { packed ??= (load instanceof Blob ? Promise.resolve(load) : load()).catch(e => { packed = null; throw e; }); return packed; },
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

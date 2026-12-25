// Reads a .gltf.json: geometry out of base64, with the numbers of slim.js put back, and its pictures apart. reading.js runs this file as a worker, so it imports nothing: tools/pack.mjs lays it next to the joined engine as it is
//   const { glb, sources } = await read(url);     glb = the model as a file for GLTFLoader, sources = its pictures, {} = they are still in it, see strip()
// A published page gives .glb and .bin only to its owner and may not fetch data: addresses. So a model is best kept as <name>.gltf.json: ordinary glTF
// with the geometry inside in base64 and pictures as PNG beside it. Here it is put together into a GLB in memory
export function bytes(base64) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(base64);
  const text = atob(base64), out = new Uint8Array(text.length);
  for (let i = 0; i < out.length; i++) out[i] = text.charCodeAt(i);
  return out;
}
// Raw deflate, as tools/pack.mjs leaves it
const inflate = async data => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
async function pack(gltf) {
  const pad = n => (n + 3) & ~3, { slim } = gltf, data = bytes(slim ? slim.data : gltf.buffers[0].uri.split(',')[1]), bin = slim ? fromSlim(gltf, slim.deflated ? await inflate(data) : data) : data;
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
// Takes the pictures out of a model and says what each material had, as { <name of a material>: { map, normalMap, ... } } of { key, id = <file>-<name of the picture>, url or blob }. Leaves the model as it is when a material has anything more than that
const only = (o, keys) => !o || Object.keys(o).every(k => keys.includes(k));
const besideIt = url => ({ key: url, id: url.split('/').pop().replace(/\.\w+$/, ''), url });
function strip(gltf, url) {
  const sources = {}, base = new URL('.', url), { textures = [], images = [], materials = [] } = gltf, file = new URL(url).pathname.split('/').pop().replace(/\.gltf\.json$/, '');
  const plain = t => only(t, ['index', 'texCoord']) && !t?.texCoord;
  if (!images.length || images.some(i => !i.uri) || new Set(materials.map(m => m.name)).size < materials.length) return {};
  if (!materials.every(m => plain(m.normalTexture) && plain(m.occlusionTexture) && !m.emissiveTexture && !m.extensions && plain(m.pbrMetallicRoughness?.baseColorTexture) && plain(m.pbrMetallicRoughness?.metallicRoughnessTexture))) return {};
  const source = at => {
    if (!at) return null;
    const t = textures[at.index], { uri, name } = images[t.extensions?.EXT_texture_webp?.source ?? t.source], [, type, data] = uri.match(/^data:([^;]+);base64,([^]*)$/) ?? [];
    return data ? { key: `${url} ${name}`, id: `${file}-${name}`, blob: new Blob([bytes(data)], { type }) } : besideIt(new URL(uri, base).href);
  };
  for (const m of materials) {
    const p = m.pbrMetallicRoughness ?? {}, rough = source(p.metallicRoughnessTexture);
    sources[m.name] = { map: source(p.baseColorTexture), normalMap: source(m.normalTexture), roughnessMap: rough, metalnessMap: rough, aoMap: source(m.occlusionTexture) };
    delete p.baseColorTexture; delete p.metallicRoughnessTexture; delete m.normalTexture; delete m.occlusionTexture;
  }
  delete gltf.textures; delete gltf.images; delete gltf.samplers;
  gltf.extensionsUsed = gltf.extensionsUsed?.filter(name => name !== 'EXT_texture_webp');
  gltf.extensionsRequired = gltf.extensionsRequired?.filter(name => name !== 'EXT_texture_webp');
  return sources;
}
// The buffer as it was. bytes = `data` out of base64
export function fromSlim({ slim: { size, parts } }, bytes) {
  const bin = new Uint8Array(size);
  let o = 0;
  for (const [from, count, width, lo, step] of parts) {
    if (!width) { bin.set(bytes.subarray(o, o += count), from); continue; }
    const out = new (lo ? Float32Array : Uint16Array)(count * width);
    for (let c = 0; c < width; c++, o += 2 * count) for (let j = 0, last = 0, k = c; j < count; j++, k += width) {
      const z = bytes[o + j] << 8 | bytes[o + count + j];
      last = last + (z >>> 1 ^ -(z & 1)) & 65535;
      out[k] = lo ? lo[c] + last * step[c] : last;
    }
    bin.set(new Uint8Array(out.buffer), from);
  }
  return bin;
}

export async function read(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} HTTP ${r.status}`);
  const gltf = await r.json(), sources = strip(gltf, url);
  return { glb: gltf.slim || gltf.buffers?.length === 1 && gltf.buffers[0].uri?.startsWith('data:') ? await pack(gltf) : JSON.stringify(gltf), sources };
}

if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) onmessage = async ({ data: url }) => {
  let model = null;
  try { model = await read(url); } catch {}   // the page tries it once more and says what is wrong
  postMessage({ url, model }, model?.glb instanceof ArrayBuffer ? [model.glb] : []);
};

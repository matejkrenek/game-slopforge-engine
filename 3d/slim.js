// Geometry of a .gltf.json made two or three times smaller to download. The page for players has its models like this (tools/site.mjs), loadModel opens both, nobody else has to know.
// Numbers are rounded to a grid much finer than a pixel, only differences between neighbours are kept, and high and low bytes lie apart, so that gzip of the server finds what repeats.
// In the file: slim: { size of the buffer, parts: [[offset, count, width, lo, step] | [offset, bytes]], data: base64 }. lo, step = lists for each of the `width` numbers, 0 instead of them = whole numbers of 16 bits
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }, BITS = { POSITION: 16, NORMAL: 12, TANGENT: 12, TEXCOORD_0: 15, WEIGHTS_0: 12 }, FLOAT = 5126, SHORT = 5123;

// bin = the buffer of the model as Uint8Array. Returns { size, parts, bytes }, null = nothing here can be made smaller
export function toSlim(gltf, bin) {
  const use = new Map(), parts = [], chunks = [], view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength), owners = new Map();
  for (const m of gltf.meshes ?? []) for (const p of m.primitives) { for (const [name, a] of Object.entries(p.attributes)) use.set(a, name); if (p.indices !== undefined) use.set(p.indices, 'index'); }
  gltf.accessors?.forEach((a, i) => owners.set(a.bufferView, [...owners.get(a.bufferView) ?? [], i]));
  gltf.bufferViews.forEach((v, n) => {
    const from = v.byteOffset ?? 0, [i, more] = owners.get(n) ?? [], a = gltf.accessors?.[i], width = WIDTH[a?.type], name = use.get(i), bits = BITS[name], real = a?.componentType === FLOAT && bits, whole = a?.componentType === SHORT && name === 'index';
    if (more !== undefined || !width || a.byteOffset || a.sparse || v.byteStride && v.byteStride !== width * (real ? 4 : 2) || !real && !whole) { parts.push([from, v.byteLength]); chunks.push(bin.subarray(from, from + v.byteLength)); return; }
    const { count } = a, lo = [], step = [], out = new Uint8Array(count * width * 2);
    for (let c = 0, o = 0; c < width; c++, o += 2 * count) {
      const at = j => real ? view.getFloat32(from + (j * width + c) * 4, true) : view.getUint16(from + j * 2, true);
      if (real) {
        let min = Infinity, max = -Infinity;
        for (let j = 0; j < count; j++) { const x = at(j); if (x < min) min = x; if (x > max) max = x; }
        lo.push(min); step.push((max - min) / (2 ** bits - 2));   // an even number of steps: the middle, 0 of a normal, is exact
      }
      for (let j = 0, last = 0; j < count; j++) {
        const q = real ? step[c] && Math.round((at(j) - lo[c]) / step[c]) : at(j), d = (q - last) << 16 >> 16, z = d << 1 ^ d >> 15;
        last = q; out[o + j] = z >> 8 & 255; out[o + count + j] = z & 255;
      }
    }
    parts.push(real ? [from, count, width, lo, step] : [from, count, width, 0, 0]);
    chunks.push(out);
  });
  if (parts.every(p => p.length === 2)) return null;
  const bytes = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) { bytes.set(c, o); o += c.length; }
  return { size: bin.length, parts, bytes };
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

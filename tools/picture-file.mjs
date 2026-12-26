// Any bytes as a .png file and nothing else: an artifact takes pictures, but .bin only for its owner, and base64 in a JSON is a third bigger. Compressed without loss, 3d/read.js opens it again
import { crc32, deflateSync } from 'node:zlib';

const WIDTH = 4096;
export function pictureFile(bytes) {
  const rows = Math.max(1, Math.ceil(bytes.length / WIDTH)), lines = Buffer.alloc(rows * (WIDTH + 1)), size = Buffer.alloc(13);   // every line begins with the number of its filter, 0 = none
  for (let i = 0; i < rows; i++) lines.set(bytes.subarray(i * WIDTH, (i + 1) * WIDTH), i * (WIDTH + 1) + 1);
  size.writeUInt32BE(WIDTH, 0); size.writeUInt32BE(rows, 4); size[8] = 8;   // eight bits of grey
  const chunk = (type, data) => {
    const out = Buffer.alloc(data.length + 12);
    out.writeUInt32BE(data.length, 0); out.write(type, 4, 'latin1'); out.set(data, 8); out.writeUInt32BE(crc32(out.subarray(4, data.length + 8)), data.length + 8);
    return out;
  };
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', size), chunk('IDAT', deflateSync(lines, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// A model in one such file: { length of the text, the text = glTF, its geometry, its pictures }. pictures = one for each of gltf.images, { type, data } or null = it stays beside the model
export function modelFile(gltf, geometry, pictures = []) {
  let end = geometry?.length ?? 0;
  const images = gltf.images?.map((i, n) => { const p = pictures[n]; return p ? { ...i, uri: undefined, mimeType: p.type, inside: [end, end += p.data.length] } : i; });
  const text = Buffer.from(JSON.stringify({ ...gltf, ...images && { images }, ...geometry && { buffers: [{ byteLength: gltf.buffers[0].byteLength }], inside: geometry.length } })), head = Buffer.alloc(4);
  head.writeUInt32LE(text.length);
  return pictureFile(Buffer.concat([head, text, ...geometry ? [geometry] : [], ...pictures.filter(Boolean).map(p => p.data)]));
}

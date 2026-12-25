// Geometry of a model gets two or three times smaller for publishing (3d/slim.js). gltf = the content of a .gltf.json, null = nothing to do. deflate: true = half of that again, for a place that counts files as they are and not as they are sent
import { deflateRawSync } from 'node:zlib';
import { toSlim } from '../3d/slim.js';

export function slim(gltf, { deflate = false } = {}) {
  const uri = gltf.buffers?.length === 1 && gltf.buffers[0].uri;
  if (gltf.slim || !uri || !uri.startsWith('data:')) return null;
  const made = toSlim(gltf, Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64'));
  if (!made) return null;
  const { size, parts, bytes } = made;
  return { ...gltf, buffers: [{ byteLength: gltf.buffers[0].byteLength }], slim: { size, parts, ...deflate && { deflated: true }, data: (deflate ? deflateRawSync(bytes, { level: 9 }) : Buffer.from(bytes)).toString('base64') } };
}

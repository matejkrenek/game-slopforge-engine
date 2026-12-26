// A model packed as a picture file (tools/picture-file.mjs) is the same after 3d/read.js opens it
import test from 'node:test';
import assert from 'node:assert/strict';
import { modelFile } from '../picture-file.mjs';
import { open, read } from '../../3d/read.js';

const noise = (n, seed) => Uint8Array.from({ length: n }, (_, i) => (i * 7919 + seed * i * i) >> 3 & 255);
const material = (name, index) => ({ name, pbrMetallicRoughness: { baseColorTexture: { index } } });
const model = more => ({ asset: { version: '2.0' }, buffers: [{ byteLength: 9000, uri: 'data:,' }], images: [{ name: 'inside', uri: 'a.webp' }, { name: 'beside', uri: 'b.webp' }], textures: [{ source: 0 }, { source: 1 }], materials: [material('one', 0), material('two', 1)], ...more });
const geometry = noise(9000, 3), picture = noise(5001, 5);
const answer = file => { globalThis.fetch = async () => new Response(file); return read('https://game.test/models/thing.gltf.png'); };

test('text, geometry and pictures come back byte by byte', async () => {
  const { gltf, data } = await open(new Uint8Array(modelFile(model(), geometry, [{ type: 'image/webp', data: picture }, null])));
  assert.equal(gltf.inside, geometry.length);
  assert.deepEqual(data.slice(0, gltf.inside), geometry);
  assert.deepEqual(data.slice(...gltf.images[0].inside), picture);
  assert.equal(gltf.images[1].uri, 'b.webp');
});
test('the game gets the geometry as a GLB and every picture with its kind', async () => {
  const { glb, sources } = await answer(modelFile(model(), geometry, [{ type: 'image/webp', data: picture }, null])), view = new DataView(glb), start = 20 + view.getUint32(12, true);
  assert.deepEqual(new Uint8Array(glb, start + 8, geometry.length), geometry);
  assert.equal(sources.one.map.id, 'thing-inside');
  assert.equal(sources.one.map.blob.type, 'image/webp');
  assert.deepEqual(new Uint8Array(await sources.one.map.blob.arrayBuffer()), picture);
  assert.equal(sources.two.map.url, 'https://game.test/models/b.webp');
});
test('a model that keeps its pictures has them as addresses that GLTFLoader reads', async () => {
  const { glb, sources } = await answer(modelFile(model({ materials: [{ name: 'lit', emissiveTexture: { index: 0 } }] }), geometry, [{ type: 'image/webp', data: picture }, null])), view = new DataView(glb);
  assert.deepEqual(sources, {});
  const { images } = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, view.getUint32(12, true))));
  assert.equal(images[0].uri, 'data:image/webp;base64,' + Buffer.from(picture).toString('base64'));
});

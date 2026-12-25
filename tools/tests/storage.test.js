import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openFiles } from '../../desktop/files.mjs';
import { FileStorage } from '../../storage/file.js';
import { LocalStorage } from '../../storage/local.js';
import { openSave } from '../../storage/save.js';
import { SaveStorage } from '../../storage/storage.js';

const box = (kept = {}) => ({ kept, getItem: k => kept[k] ?? null, setItem(k, v) { kept[k] = String(v); }, removeItem(k) { delete kept[k]; } });
const local = (b = box(), home = '') => new LocalStorage({ home, box: () => b });
const folder = () => join(mkdtempSync(join(tmpdir(), 'saves-')), 'saves');
const quiet = fn => { const was = console.error; console.error = () => {}; try { return fn(); } finally { console.error = was; } };

for (const [kind, make] of [['local', () => local()], ['file', () => new FileStorage(openFiles(folder()))]]) test(`${kind}: reads what was written, removes it, and refuses other names`, () => {
  const s = make();
  assert.equal(s.read('game'), null);
  s.write('game', '{"a":1}'); s.write('game', '{"a":2}');
  assert.equal(s.read('game'), '{"a":2}');
  s.remove('game'); s.remove('game');
  assert.equal(s.read('game'), null);
  for (const bad of ['', '../game', 'a b', 'a:b']) { assert.throws(() => s.read(bad)); assert.throws(() => s.write(bad, '1')); assert.throws(() => s.remove(bad)); }
});

test('a storage without its methods says so', () => assert.throws(() => new SaveStorage().read('game'), /no get\(\)/));

test('local: games on one address have their own names', () => {
  const b = box();
  local(b, 'one:').write('game', '1'); local(b, 'two:').write('game', '2');
  assert.deepEqual(b.kept, { 'one:game': '1', 'two:game': '2' });
});

test('file: a broken file is replaced by its backup, one that cannot be read is an error', () => {
  const at = folder(), files = openFiles(at);
  files.write('game', '1'); files.write('game', '2');
  assert.equal(readFileSync(join(at, 'game.json.bak'), 'utf8'), '1');
  writeFileSync(join(at, 'game.json'), '{"half');
  assert.equal(files.read('game'), '1');
  files.write('game', '3');   // the good backup is not replaced by the broken file
  assert.equal(readFileSync(join(at, 'game.json.bak'), 'utf8'), '1');
  mkdirSync(join(at, 'locked.json'));
  assert.throws(() => files.read('locked'));
});

test('save: first, write, read, clear', () => {
  const first = { coins: 0, own: [] }, save = openSave('progress', { first, storage: local(), box: () => box() });
  const now = save.read(); now.own.push('x');
  assert.deepEqual(save.read(), { coins: 0, own: [] });
  assert.equal(save.write({ coins: 5, own: ['x'] }), true);
  assert.deepEqual(save.read(), { coins: 5, own: ['x'] });
  save.clear();
  assert.deepEqual(save.read(), first);
});

test('save: an older shape is upgraded, a newer or broken one is put aside', () => {
  const storage = local(), v1 = openSave('p', { storage }), v2 = openSave('p', { storage, version: 2, first: { gold: 0 }, valid: d => Number.isFinite(d?.gold), upgrade: d => ({ gold: d.coins }) });
  v1.write({ coins: 7 });
  assert.deepEqual(v2.read(), { gold: 7 });
  v2.write({ gold: 8 });
  assert.equal(storage.read('p-aside'), null);
  assert.deepEqual(v1.read(), {});
  v1.write({ coins: 1 });
  assert.deepEqual(JSON.parse(storage.read('p-aside')), { version: 2, data: { gold: 8 } });
  storage.write('p', '{"half');
  assert.deepEqual(v2.read(), { gold: 0 });
  v2.write({ gold: 1 });
  assert.equal(storage.read('p-aside'), '{"half');
});

test('save: what the game kept in localStorage before moves to files and to a new name', () => {
  for (const storage of [local(box(), 'game:'), new FileStorage(openFiles(folder()))]) {
    const b = box({ collection: '{"brass":130}' }), save = openSave('collection', { storage, first: { brass: 0 }, valid: d => Number.isFinite(d?.brass), old: ['collection'], box: () => b });
    assert.deepEqual(save.read(), { brass: 130 });
    save.write({ brass: 30 });
    assert.deepEqual(save.read(), { brass: 30 });
    assert.equal(b.kept.collection, '{"brass":130}');
    save.clear();
    assert.deepEqual(save.read(), { brass: 0 });
  }
  const b = box({ collection: '{"brass":130}' });   // the same name in the same place
  assert.deepEqual(openSave('collection', { storage: local(b), old: ['collection'], box: () => b }).read(), { brass: 130 });
});

test('save: a storage that does not work loses nothing and stops nothing', () => quiet(() => {
  const full = openSave('p', { first: { a: 1 }, storage: local({ ...box(), setItem() { throw new Error('full'); } }), box: () => box() });
  assert.deepEqual(full.read(), { a: 1 }); assert.equal(full.write({ a: 2 }), false);
  let wrote = false;
  const locked = openSave('p', { first: { a: 1 }, storage: local({ getItem() { throw new Error('locked'); }, setItem() { wrote = true; } }) });
  assert.deepEqual(locked.read(), { a: 1 }); assert.equal(locked.write({ a: 2 }), false); assert.equal(wrote, false);
}));

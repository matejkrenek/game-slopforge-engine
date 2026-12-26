import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIST, addressOf, cleanList, planOf, sizesIn } from '../upload.mjs';

test('a server without a kind is FTP that has to be encrypted', () => {
  assert.deepEqual(addressOf(' ftp.example.com '), { url: 'ftp://ftp.example.com', open: false, secure: true });
  assert.deepEqual(addressOf('sftp://example.com:2222/'), { url: 'sftp://example.com:2222', open: false, secure: false });
  assert.equal(addressOf('ftp://example.com').open, true);
  for (const bad of ['', 'https://example.com', 'example.com/www', 'a b', 'user@example.com', 'x"; rm']) assert.throws(() => addressOf(bad));
});

test('only what changed is sent, the page last and apart', () => {
  const { batches, remove } = planOf({ 'index.html': 'a', 'code/old.js': 'b', 'same.png': 'c', 'half.png': '' }, { 'index.html': 'z', 'code/new.js': 'd', 'same.png': 'c', 'half.png': 'e' });
  assert.deepEqual(batches, [['code/new.js', 'half.png'], ['index.html']]);
  assert.deepEqual(remove, ['code/old.js']);
});

test('the list from the server cannot reach outside of the folder', () => {
  assert.deepEqual(cleanList({ 'a/b.js': 'x', '../c': 'x', '/etc/d': 'x', 'a//b': 'x', 'e\nrm f': 'x', './g': 'x', [LIST]: 'x', h: 1 }), { 'a/b.js': 'x' });
  assert.deepEqual(cleanList(null), {});
});

test('sizes come from the listing, folders have none', () => {
  assert.deepEqual([...sizesIn('   10840 menu/brass.webp\n         menu/loading/\n 7 a b.js\r\n')], [['menu/brass.webp', 10840], ['a b.js', 7]]);
});

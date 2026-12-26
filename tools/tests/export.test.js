// The commands that make the files for players: each of them can be loaded, and Windows gets a right icon
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { icoOf } from '../../desktop/build.mjs';
import { createTools } from '../../export/tools.mjs';

const at = path => fileURLToPath(new URL('../../' + path, import.meta.url));

test('every format can be loaded', async () => {
  for (const f of readdirSync(at('export/formats'))) assert.equal(typeof (await import(new URL('../../export/formats/' + f, import.meta.url))).default.make, 'function', f);
  createTools({ root: at('.'), game: {} }).clean();
});

test('icon for Windows', () => {
  const made = icoOf({ icon: at('export/icon.png') }), temp = mkdtempSync(join(tmpdir(), 'icon-')), ico = join(temp, 'icon.ico');
  try {
    writeFileSync(ico, made);
    assert.deepEqual(icoOf({ ico }), made);
    made[6] = 128;
    writeFileSync(ico, made);
    assert.throws(() => icoOf({ ico }), /256 x 256/);
  } finally { rmSync(temp, { recursive: true }); }
});

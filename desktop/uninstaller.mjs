#!/usr/bin/env node
// electron-builder makes the uninstaller for Windows by running a half made installer, on Linux in wine. This takes its place: the uninstaller is inside of that installer and can be only read out, the way electron-builder itself does it on a Mac
import { chmodSync, mkdirSync, mkdtempSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(import.meta.url);

// A folder that looks like wine to electron-builder, for ELECTRON_BUILDER_WINE_TOOLSET_DIR
export function insteadOfWine() {
  const dir = mkdtempSync(join(tmpdir(), 'no-wine-'));
  for (const name of ['bin', 'lib', 'wine-home']) mkdirSync(join(dir, name));
  chmodSync(HERE, 0o755);
  symlinkSync(HERE, join(dir, 'bin', 'wine'));
  return dir;
}

const installer = process.argv[2];
if (process.argv[1]?.endsWith('wine') && installer) {
  const { UninstallerReader } = createRequire(import.meta.url)('app-builder-lib/out/targets/nsis/nsisUtil.js');
  await UninstallerReader.exec(installer, installer.replace(/exe$/, '') + '__uninstaller.exe');
}

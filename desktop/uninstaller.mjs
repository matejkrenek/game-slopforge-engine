#!/usr/bin/env node
// On Linux electron-builder makes the uninstaller for Windows by running a half made installer in wine. This takes the place of wine: the uninstaller is already inside of that installer and is only read out, the way electron-builder does it on a Mac
import { chmodSync, mkdirSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Makes a folder that looks like wine to electron-builder, for ELECTRON_BUILDER_WINE_TOOLSET_DIR
export function insteadOfWine(folder) {
  const here = fileURLToPath(import.meta.url);
  for (const name of ['bin', 'lib', 'wine-home']) mkdirSync(join(folder, name), { recursive: true });
  chmodSync(here, 0o755);
  symlinkSync(here, join(folder, 'bin', 'wine'));
  return folder;
}

if (process.argv[1]?.endsWith('wine')) {
  const { UninstallerReader } = createRequire(import.meta.url)('app-builder-lib/out/targets/nsis/nsisUtil.js'), installer = process.argv[2];
  await UninstallerReader.exec(installer, installer.replace(/exe$/, '') + '__uninstaller.exe');
}

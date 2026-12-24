// What players download, made from the apps of build.mjs: for Windows an installer, for Linux one file that runs as it is. Used by export/formats/desktop.mjs
// Works on Windows and Linux, for both systems from either. The first time electron-builder downloads its tools from GitHub
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { ELECTRON, icoOf, idOf } from './build.mjs';
import { insteadOfWine } from './uninstaller.mjs';

const TARGETS = { win32: 'nsis', linux: 'AppImage' };

// game = settingsOf(…), apps = { win32, linux } folders, which stay as they are, files = where to put what is made, by platform too
export async function installers({ game, apps, files }) {
  const { build, Platform, Arch } = await import('electron-builder'), temp = mkdtempSync(join(tmpdir(), 'installer-'));
  try {
    if (process.platform !== 'win32') process.env.ELECTRON_BUILDER_WINE_TOOLSET_DIR = insteadOfWine(join(temp, 'wine'));
    process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL ??= '5';   // the highest one takes several times longer and saves 1 %
    const project = join(temp, 'project'), ico = join(temp, 'icon.ico');
    mkdirSync(project);
    writeFileSync(join(project, 'package.json'), JSON.stringify({ name: game.id, version: game.version, description: game.description || game.name, author: game.company, desktopName: game.program + '.desktop' }));
    writeFileSync(ico, icoOf(game.icon));
    for (const [platform, file] of Object.entries(files)) {
      const output = join(temp, platform);
      await build({
        projectDir: project, prepackaged: apps[platform], publish: 'never', targets: Platform.fromString(platform).createTarget(TARGETS[platform], Arch.x64),
        config: {
          appId: idOf(game), productName: game.name, copyright: game.copyright || null, publish: null, npmRebuild: false, electronVersion: ELECTRON, directories: { output }, artifactName: basename(file),
          toolsets: { appimage: '1.0.3' },   // the default one needs FUSE 2, which new systems no longer have
          win: { executableName: game.program, icon: ico },
          linux: { executableName: game.program, icon: game.icon, category: 'Game', syncDesktopName: true },
          nsis: {
            oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, differentialPackage: false,
            shortcutName: game.name, uninstallDisplayName: game.name, installerLanguages: ['en_US', 'cs_CZ'],
            deleteAppDataOnUninstall: false   // saved games stay
          }
        }
      });
      copyFileSync(join(output, basename(file)), file);
      rmSync(output, { recursive: true });
    }
  } finally { rmSync(temp, { recursive: true, force: true }); }
}

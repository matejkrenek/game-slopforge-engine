// Makes what players download from the apps of build.mjs: node engine/desktop/installer.mjs <folder of the game> [win32] [linux]
// Windows gets an installer, Linux one file that runs as it is. They are in node_modules/.desktop/installers, described in README.md
// Works on Windows and Linux, for both systems from either. The first time it downloads its tools from GitHub
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { idOf } from './id.mjs';
import { insteadOfWine } from './uninstaller.mjs';

const TARGETS = {
  win32: { key: 'win', target: 'nsis', file: (program, version) => `${program}-Setup-${version}.exe` },
  linux: { key: 'linux', target: 'AppImage', file: (program, version) => `${program}-${version}.AppImage` }
};

// Resolves to the files it has made, { win32: path, linux: path }
export async function installers(folder, platforms = Object.keys(TARGETS)) {
  const root = resolve(folder), out = join(root, 'node_modules', '.desktop'), to = join(out, 'installers'), made = {};
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')), game = JSON.parse(readFileSync(join(root, 'desktop', 'desktop.json'), 'utf8'));
  for (const platform of platforms) if (!existsSync(join(out, platform))) throw new Error(`There is no app for ${platform}, run build.mjs first`);
  if (process.platform !== 'win32') process.env.ELECTRON_BUILDER_WINE_TOOLSET_DIR ??= insteadOfWine();
  const { build, Platform, Arch } = await import('electron-builder');
  for (const platform of platforms) {
    const { key, target, file } = TARGETS[platform], name = file(game.program, version), work = join(out, 'packed', platform);
    rmSync(work, { recursive: true, force: true });
    await build({
      projectDir: join(out, 'app'), prepackaged: join(out, platform), publish: 'never', targets: Platform.fromString(platform).createTarget(target, Arch.x64),
      config: {
        appId: idOf(game), productName: game.name, copyright: game.copyright, electronVersion: '0.0.0', npmRebuild: false, publish: null, directories: { output: work }, artifactName: name,
        extraMetadata: { version, description: game.name, author: game.company },
        toolsets: { appimage: '1.0.3' },
        win: { executableName: game.program, icon: join(out, 'icon.ico') },
        linux: { executableName: game.program, icon: join(root, 'desktop', 'icon.png'), category: 'Game', syncDesktopName: true },
        nsis: {
          oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, runAfterFinish: true, differentialPackage: false,
          createDesktopShortcut: true, createStartMenuShortcut: true, shortcutName: game.name, uninstallDisplayName: game.name,
          deleteAppDataOnUninstall: false,   // saved games stay for the next time
          installerLanguages: ['en_US', 'cs_CZ']
        }
      }
    });
    made[platform] = join(to, name);
    mkdirSync(to, { recursive: true });
    rmSync(made[platform], { force: true });
    renameSync(join(work, name), made[platform]);
    rmSync(work, { recursive: true });
    console.log(`${platform}: ${made[platform]}`);
  }
  return made;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, ...asked] = process.argv.slice(2);
  if (!folder || asked.some(p => !TARGETS[p])) throw new Error('Usage: node engine/desktop/installer.mjs <folder of the game> [win32] [linux]');
  await installers(folder, asked.length ? asked : undefined);
}

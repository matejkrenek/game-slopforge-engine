// The program for Windows and Linux: an installer and a file that runs without installing
import { installers } from '../../desktop/installer.mjs';

export default {
  about: 'The program: an installer for Windows and an AppImage for Linux',
  options: { portable: 'also the unpacked programs in a .zip' },
  async make({ game, options, apps, zip, file }) {
    const made = await apps();
    await installers({ game, apps: made, files: { win32: file('windows-setup.exe'), linux: file('linux.AppImage') } });
    if (options.portable) for (const [platform, name] of [['win32', 'windows'], ['linux', 'linux']]) zip(made[platform], file(name + '.zip'));
  }
};

// A folder that uploads the game to Steam: files of the depots, scripts and STEAM.md with what to set in Steamworks
import { steam } from '../../desktop/steam.mjs';

export default {
  about: 'A folder that uploads the game to Steam, with STEAM.md that says how',
  options: { branch: 'the branch of Steam the build goes to, such as beta', preview: 'uploading only tries it out' },
  async make({ game, options, apps, out }) {
    const { missing } = steam({ game, version: game.version, apps: await apps(), out, branch: options.branch === true ? '' : options.branch, preview: !!options.preview, note: process.env.GITHUB_SHA?.slice(0, 7) });
    if (missing.length) console.log(`Made, but it can be uploaded only with ${missing.map(m => 'steam.' + m).join(', ')} in export/export.json`);
  }
};

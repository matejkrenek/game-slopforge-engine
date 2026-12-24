// Folders with programs, one for each depot of Steam
import { cpSync } from 'node:fs';
import { join } from 'node:path';

export default {
  about: 'Folders with programs for the depots of Steam',
  async make({ apps, out }) {
    for (const [platform, from] of Object.entries(await apps(['win32', 'linux']))) cpSync(from, join(out, platform), { recursive: true, verbatimSymlinks: true });
  }
};

// The package for itch.io (kind of project HTML)
import { join } from 'node:path';

export default {
  about: 'The package for itch.io, a game played on its page',
  make({ root, run, file }) { run(process.execPath, [join(import.meta.dirname, '..', '..', 'tools', 'itch.mjs'), root, file('itch.zip')]); }
};

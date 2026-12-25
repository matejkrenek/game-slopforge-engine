// Files with saved data of the app, one <name>.json for each name. Names are given by the engine (storage/)
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function openFiles(folder) {
  const fileOf = name => { if (!/^[\w-]+$/.test(name)) throw new Error('Not a name of saved data: ' + name); return join(folder, name + '.json'); };
  // null = there is none or it is broken. A file that is there and cannot be read is an error, otherwise the game would start from nothing and write over it
  function json(path) {
    let text;
    try { text = readFileSync(path, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
    try { JSON.parse(text); return text; } catch { return null; }
  }
  return {
    read(name) { const path = fileOf(name); return json(path) ?? json(path + '.bak'); },
    // The old file stays whole until the new one is, and then once more as a backup
    write(name, text) {
      const path = fileOf(name);
      mkdirSync(folder, { recursive: true });
      writeFileSync(path + '.new', String(text), { flush: true });
      if (json(path) !== null) renameSync(path, path + '.bak');
      renameSync(path + '.new', path);
    },
    // The backup first, so that it cannot come back when only one of them goes
    remove(name) { const path = fileOf(name); for (const end of ['.bak', '.new', '']) rmSync(path + end, { force: true }); }
  };
}

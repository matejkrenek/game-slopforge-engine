// Saved data in files of the app, <name>.json with a backup beside it. Steam Cloud can carry them to another computer. The files themselves are written by desktop/files.mjs
import { SaveStorage } from './storage.js';

export class FileStorage extends SaveStorage {
  constructor(program) { super(); this.program = program; }   // program = desktop of lib/desktop.js
  get(name) { return this.program.read(name); }
  set(name, text) { this.program.write(name, text); }
  delete(name) { this.program.remove(name); }
}

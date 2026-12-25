// What every storage of saved data can do, whatever is under it. It keeps texts by name and answers at once, so a game saved while the window closes is really saved.
// A new kind extends this class and has get, set and delete, see local.js and file.js. Which one is used is decided in index.js, a game never asks
const missing = what => { throw new Error('This storage has no ' + what + '()'); };

export class SaveStorage {
  // null = nothing is saved under that name. All three throw when the storage does not work, which is something else than being empty
  read(name) { return this.get(checked(name)) ?? null; }
  write(name, text) { this.set(checked(name), String(text)); }
  remove(name) { this.delete(checked(name)); }

  get(name) { missing('get'); }
  set(name, text) { missing('set'); }
  delete(name) { missing('delete'); }
}

// The same names everywhere, so what works in a browser is also a name of a file
function checked(name) {
  if (!/^[\w-]+$/.test(name)) throw new Error('Not a name of saved data: ' + name);
  return name;
}

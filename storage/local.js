// Saved data in this browser
import { SaveStorage } from './storage.js';

export class LocalStorage extends SaveStorage {
  // home = what the names start with, box = localStorage or anything like it. Asking for localStorage alone may throw, so it is asked every time
  constructor({ home = homeOf(), box = () => globalThis.localStorage } = {}) { super(); this.home = home; this.box = box; }
  get(name) { return this.box().getItem(this.home + name); }
  set(name, text) { this.box().setItem(this.home + name, text); }
  delete(name) { this.box().removeItem(this.home + name); }
}

// Pages of one user on github.io share the storage of the browser, so each has its own names there. A page can also say its own, <html data-home="name"> (export/formats/itch.mjs)
function homeOf() {
  const own = globalThis.document?.documentElement?.dataset?.home, at = globalThis.location;
  return own ? own + ':' : at?.hostname?.endsWith('.github.io') ? at.pathname.split('/')[1] + ':' : '';
}

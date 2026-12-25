// One saved thing of a game, such as its progress or settings:
//   const save = openSave('progress', { first: { coins: 0 }, valid: d => Number.isFinite(d?.coins) });
//   const now = save.read(); now.coins += 5; save.write(now);
// version, upgrade: when the shape of the data changes, version goes up and upgrade(data, from) makes the new shape out of the old one. Data without a version have 0
// old: names in localStorage where the game kept it before it used openSave. They are read until the first write and stay there untouched
import { storage as usual } from './index.js';

export function openSave(name, { version = 1, first = {}, valid = () => true, upgrade = data => data, old = [], storage = usual, box = () => globalThis.localStorage } = {}) {
  // { data } or { wrong: true } for what this version cannot use: broken, or saved by a newer version
  function open(text) {
    try {
      const kept = JSON.parse(text), marked = Number.isInteger(kept?.version) && 'data' in kept, from = marked ? kept.version : 0;
      if (from > version) return { wrong: true };
      const data = from < version ? upgrade(marked ? kept.data : kept, from) : kept.data;
      return valid(data) ? { data } : { wrong: true };
    } catch { return { wrong: true }; }
  }
  function before() {
    for (const key of old) {
      let text = null;
      try { text = box().getItem(key); } catch {}
      const found = text === null ? {} : open(text);
      if ('data' in found) return found.data;
    }
    return structuredClone(first);
  }
  return {
    // Always what is saved right now, the game may be open twice
    read() {
      let text = null;
      try { text = storage.read(name); } catch (e) { console.error(e); return structuredClone(first); }
      if (text === null) return before();
      const found = open(text);
      return 'data' in found ? found.data : structuredClone(first);
    },
    // false = it is not saved: the storage is full, forbidden or does not work
    write(data) {
      try {
        // Nothing the player had is lost: what this version cannot use is put aside first. When the storage cannot be read, nothing is written over it
        const text = storage.read(name);
        if (text !== null && open(text).wrong) storage.write(name + '-aside', text);
        storage.write(name, JSON.stringify({ version, data }));
        return true;
      } catch (e) { console.error(e); return false; }
    },
    // Back to the beginning. What the game kept before openSave goes too, otherwise it would come back
    clear() {
      try {
        storage.remove(name);
        for (const key of old) box().removeItem(key);
        return true;
      } catch (e) { console.error(e); return false; }
    }
  };
}

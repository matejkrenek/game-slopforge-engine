// Storage of custom animations: the artifact database, or this browser until that is available. An app keeps them in files of its own (desktop/), which Steam Cloud can carry to another computer
import { valid } from './clip.js';
import { desktop } from './desktop.js';

// Pages of one user on github.io share the storage of the browser, so each has its own names there. A page can also say its own, <html data-home="name"> (export/formats/itch.mjs)
const HOME = document.documentElement.dataset.home ? document.documentElement.dataset.home + ':' : location.hostname.endsWith('.github.io') ? location.pathname.split('/')[1] + ':' : '';
const readPending = KEY => { try { return JSON.parse(desktop ? desktop.read(KEY) : localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };
const writePending = (KEY, p) => { try { const text = JSON.stringify(p); if (desktop) desktop.write(KEY, text); else localStorage.setItem(KEY, text); } catch (e) { if (desktop) console.error(e); } };

// Edits a project brings along, by collection: extend({ edits }). They are used only where there is no database, such as on a public page
export const EDITS = {};

// name = collection in the database, ok = which data to accept
export function openStore(onList, onStatus, name = 'anims', ok = valid) {
  const KEY = desktop ? name : HOME + name + '-pending';
  const brought = Object.fromEntries((EDITS[name] ?? []).map(d => [d.id, d]));
  let db = null, remote = window.claude?.use ? {} : { ...brought }, queue = Promise.resolve(), loaded;
  const ready = new Promise(r => { loaded = r; });
  const emit = () => onList(Object.values({ ...remote, ...readPending(KEY) }).filter(d => d && ok(d)));
  const push = clip => queue = queue.then(async () => {
    try {
      await db.doc(name + '/' + clip.id).set(clip);
      remote[clip.id] = clip;
      const p = readPending(KEY);
      if (JSON.stringify(p[clip.id]) === JSON.stringify(clip)) { delete p[clip.id]; writePending(KEY, p); }
      onStatus('Saved');
    } catch (e) {
      console.error(e);
      onStatus('Only in this browser');
    }
  });
  emit();
  (async () => {
    db = await window.claude?.use?.('db').catch(() => null) ?? null;
    if (!db) {
      if (window.claude?.use) { remote = { ...brought }; emit(); }
      return loaded();
    }
    Object.values(readPending(KEY)).filter(Boolean).forEach(push);
    db.collection(name).onSnapshot(snap => {
      remote = {};
      for (const d of snap.docs) { const c = structuredClone(d.data()); if (c?.id) remote[c.id] = c; }
      emit();
      loaded();
    }, e => { console.error(e); loaded(); });
  })();
  return {
    ready,   // resolves once the saved edits are here, or are not going to be
    save(clip) {
      const copy = structuredClone(clip);
      writePending(KEY, { ...readPending(KEY), [copy.id]: copy });
      if (db) push(copy); else onStatus('Only in this browser');
      emit();
    },
    remove(id) {
      const p = readPending(KEY);
      if (!db && brought[id]) p[id] = null; else delete p[id];   // null = an edit of the project that was taken back here
      writePending(KEY, p);
      delete remote[id];
      if (db) queue = queue.then(() => db.doc(name + '/' + id).delete()).catch(e => console.error(e));
      emit();
    }
  };
}

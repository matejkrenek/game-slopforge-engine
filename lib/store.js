// Storage of custom animations: the artifact database, or this browser until that is available
import { valid } from './clip.js';

const readPending = KEY => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };
const writePending = (KEY, p) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {} };

// name = collection in the database, ok = which data to accept
export function openStore(onList, onStatus, name = 'anims', ok = valid) {
  const KEY = name + '-pending';
  let db = null, remote = {}, queue = Promise.resolve(), loaded;
  const ready = new Promise(r => { loaded = r; });
  const emit = () => onList(Object.values({ ...remote, ...readPending(KEY) }).filter(ok));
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
    if (!db) return loaded();
    Object.values(readPending(KEY)).forEach(push);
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
      delete p[id];
      writePending(KEY, p);
      delete remote[id];
      if (db) queue = queue.then(() => db.doc(name + '/' + id).delete()).catch(e => console.error(e));
      emit();
    }
  };
}

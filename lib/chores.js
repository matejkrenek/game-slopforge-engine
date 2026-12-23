// Work that can wait, done in small pieces in the time that is left of every picture, so that the game never stands still: pictures drawn ahead, space made before the player gets there.
// const chores = createChores(); chores.add(function* () { part(); yield; another(); }, { key: 'space' }); every picture chores.run(ms)
// A chore is a function, done at once, or a generator function that gives way at every `yield`. What cannot wait any longer is finished by finish(key)
const PATIENT = 3;   // after so many pictures without any time left one piece is done anyway

export function createChores() {
  let list = [], skipped = 0;
  const begin = work => { const it = work(); return typeof it?.next === 'function' ? it : null; };
  // One piece, true = the chore is done
  function piece(c) {
    try {
      if (c.steps === undefined) { c.steps = begin(c.work); return !c.steps; }
      return c.steps.next().done;
    } catch (e) { console.error(e); return true; }
  }
  const drop = c => { list = list.filter(o => o !== c); };
  return {
    get size() { return list.length; },
    has: key => list.some(c => c.key === key),
    // key: a chore with the same one is not added again. soon = before all the others
    add(work, { key = null, soon = false } = {}) {
      if (key !== null && list.some(c => c.key === key)) return;
      const c = { work, key, steps: undefined };
      if (soon) list.unshift(c); else list.push(c);
    },
    finish(key) { const c = list.find(c => c.key === key); if (!c) return; drop(c); while (!piece(c)); },
    remove(key) { list = list.filter(c => c.key !== key); },
    clear() { list = []; },
    // time = milliseconds that are left
    run(time) {
      if (!list.length) return;
      if (time <= 0 && ++skipped < PATIENT) return;
      skipped = 0;
      const end = performance.now() + time;
      do { const [c] = list; if (piece(c)) drop(c); } while (list.length && performance.now() < end);
    }
  };
}

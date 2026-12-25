// Achievements of a game: what is to be done, how far the player is and what they pay. The game only says what has happened. Runs in Node.
//   const all = createAchievements([{ id: 'boot', name: 'Get the boot', note: 'Kill somebody with a kick', pays: 50, on: 'kill', when: kill => kill.kick }]);
//   const now = all.tell('kill', { kick: true });   // the ones that were just finished
//   all.claim('boot')                               // 50, and 0 ever after
// Of a list: on = the event it listens to. goal = how much is needed, 1 without it, and one of
//   when(facts)  true = one more of the goal. Without any of the three every event counts
//   each(facts)  something of which `goal` different ones are needed, such as the id of a weapon. A text, a list of them, or nothing
//                still(what) = whether that one counts now, for a goal that may change, such as weapons of which some are hidden
//   best(facts)  a number that has to reach the goal at once, such as a wave
// The items stay those of the game, so `get pays()` or a change of it counts at once
// An id is what is saved, so it must not change. What is finished stays finished, also when the goal is changed later, and what another version of the game knows is kept.
// onDone(item) comes for each when it is finished: a platform such as Steam is told there, and on every start it gets all of `finished`
import { openSave } from '../storage/save.js';

const plain = o => !!o && typeof o === 'object' && !Array.isArray(o), whole = n => Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;

export function createAchievements(list, { save = openSave('achievements', { first: {}, valid: plain }), onDone = () => {} } = {}) {
  const items = new Map(list.map(item => [item.id, item])), heard = new Set();
  if (items.size !== list.length) throw new Error('Two achievements have the same id');
  let count = {}, seen = {}, done = {}, claimed = {}, kept = true;   // by id: how many, which different ones, when it was finished (ms), when it was paid. kept = saving works, otherwise all of it lasts until the page is closed
  function read() { if (!kept) return; const now = save.read(); [count, seen, done, claimed] = ['count', 'seen', 'done', 'claimed'].map(k => plain(now[k]) ? { ...now[k] } : {}); }
  function changed() { kept = save.write({ count, seen, done, claimed }); for (const f of heard) f(); }
  const many = id => Array.isArray(seen[id]) ? seen[id] : [], has = id => Object.hasOwn(done, id), paid = id => Object.hasOwn(claimed, id);
  const reached = ({ id, goal = 1, each, still = () => true }) => has(id) ? goal : Math.min(goal, each ? many(id).filter(still).length : whole(count[id]));
  // true = it is further than before
  function moves(item, facts) {
    const { id, when, each, best } = item;
    if (each) {
      const more = [each(facts) ?? []].flat().filter(what => what !== false && !many(id).includes(what));
      if (more.length) seen[id] = [...many(id), ...new Set(more)];
      return more.length > 0 || reached(item) >= (item.goal ?? 1);   // the goal may have become smaller meanwhile
    }
    if (best) { const now = whole(best(facts)); if (now <= whole(count[id])) return false; count[id] = now; return true; }
    if (when && !when(facts)) return false;
    count[id] = whole(count[id]) + 1;
    return true;
  }
  read();

  const all = {
    // [{ ...of the list, now: 0 to goal, done, claimed }], in the order of the list
    get list() { return [...items.values()].map(item => ({ goal: 1, pays: 0, ...item, now: reached(item), done: has(item.id), claimed: paid(item.id) })); },
    get finished() { return [...items.keys()].filter(has); },
    get waiting() { return [...items.keys()].filter(id => has(id) && !paid(id)); },   // finished, but nobody took what they pay
    // Something happened. Returns those that it finished
    tell(event, facts = {}) {
      if (![...items.values()].some(item => item.on === event && !has(item.id))) return [];
      read();   // the game may be open twice
      let any = false;
      const now = [];
      for (const item of items.values()) {
        if (item.on !== event || has(item.id) || !moves(item, facts)) continue;
        any = true;
        if (reached(item) >= (item.goal ?? 1)) { done[item.id] = Date.now(); now.push(item); }
      }
      if (any) changed();
      for (const item of now) onDone(item);
      return now;
    },
    // What it pays, only once. 0 = it is not finished or was paid already
    claim(id) {
      read();
      if (!items.has(id) || !has(id) || paid(id)) return 0;
      claimed[id] = Date.now();
      changed();
      return items.get(id).pays ?? 0;
    },
    // For tools: finish some without playing, or forget everything
    finish(ids) { read(); for (const id of ids) if (items.has(id) && !has(id)) done[id] = Date.now(); changed(); },
    forget() { count = {}; seen = {}; done = {}; claimed = {}; changed(); },
    on(f) { heard.add(f); return () => heard.delete(f); }
  };
  return all;
}

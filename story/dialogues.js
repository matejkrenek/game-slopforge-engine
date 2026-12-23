// What characters say, as one tree: allies, enemies, merchants… Added by extend({ dialogues }) and edited in the Story view. A game reads it with linesOf, lineOf and createConversation.
// Node: { id, name, note?, lines?: ['…'], asks?: [question], kids?: [node] }. lines = variants, one of them is said. kids = what is under it in the tree, as deep as needed
// Question: { id, ask: 'Where are you from?', lines?: answers, asks?: questions that follow, do?: id of an action from extend({ talkActions: { shop: 'Open the shop' } }) }
// Ids are unique in the whole tree and must not change, saved edits are found by them. Lines may contain {words} that the game fills in
import { openStore } from '../lib/store.js';

export const DIALOGUES = [], ACTIONS = {};
const TEXTS = ['name', 'note', 'ask', 'do'], FIELDS = [...TEXTS, 'lines'];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), empty = f => f === 'lines' ? [] : '';
const full = n => ({ id: n.id, ...Object.fromEntries(FIELDS.map(f => [f, structuredClone(n[f] ?? empty(f))])), asks: [], kids: [] });
export const blank = more => full({ id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...more });
export function walk(nodes, fn, parent = null, key = 'kids') { nodes.forEach((n, i) => { fn(n, parent, key, i); walk(n.asks ?? [], fn, n, 'asks'); walk(n.kids ?? [], fn, n, 'kids'); }); }

const base = new Map();   // id of a default node → { node (complete, without what is under it), parent, key, before (id of the one above it), root }
export function addDialogues(list) {
  DIALOGUES.push(...list);
  base.clear();
  for (const root of DIALOGUES) walk([root], (n, parent, key, i) => {
    if (base.has(n.id)) console.warn('Two dialogues have the id ' + n.id);
    base.set(n.id, { node: full(n), parent: parent?.id, key, before: i ? parent?.[key][i - 1].id : undefined, root: root.id });
  });
}
export const defaultOf = id => base.get(id)?.node;

// One record per root. It holds the shape of the tree and only those fields that differ from the default, so that changes made in the code still arrive in what nobody has edited
const edits = new Map(), listeners = new Set();
const pack = n => {
  const from = defaultOf(n.id), p = from ? { id: n.id } : { id: n.id, own: true };   // own = made in the editor
  for (const f of FIELDS) if (!same(n[f], from ? from[f] : empty(f))) p[f] = n[f];
  for (const k of ['asks', 'kids']) if (n[k].length) p[k] = n[k].map(pack);
  return p;
};
// seen = defaults that existed when it was saved: those that are missing were deleted, others are new
const record = root => ({ ...pack(root), seen: [...base].filter(([, b]) => b.root === root.id).map(([id]) => id) });

function merge() {
  const used = new Map(), made = new Map();
  const unpack = p => {
    if (used.has(p.id)) return [];
    const from = defaultOf(p.id);
    if (!from && !p.own && !FIELDS.some(f => f in p)) return [...p.asks ?? [], ...p.kids ?? []].flatMap(unpack);   // it is no longer in the code and nobody has edited it
    const n = full({ ...from, ...p });
    used.set(n.id, n);
    for (const k of ['asks', 'kids']) n[k] = (p[k] ?? []).flatMap(unpack);
    return [n];
  };
  for (const p of edits.values()) if (!p.gone) made.set(p.id, unpack(p)[0]);
  for (const [id, b] of base) {
    const mine = edits.get(b.root);
    if (used.has(id) || mine?.gone || mine?.seen?.includes(id)) continue;
    const n = full(b.node), parent = used.get(b.parent);
    if (!b.parent) made.set(id, n);
    else if (!parent) continue;
    else { const at = parent[b.key].findIndex(x => x.id === b.before); parent[b.key].splice(at < 0 ? parent[b.key].length : at + 1, 0, n); }
    used.set(id, n);
  }
  const first = DIALOGUES.map(d => d.id);
  return { all: used, roots: [...first, ...[...made.keys()].filter(id => !first.includes(id)).sort()].map(id => made.get(id)).filter(Boolean) };
}
let tree = null;
const now = () => tree ??= merge();
export const roots = () => now().roots;
export const dialogueOf = id => now().all.get(id);
export const onDialogues = fn => { listeners.add(fn); return () => listeners.delete(fn); };

// Every game with dialogues opens the edits once, the view does it too
let store = null, status = '';
export const dialogueStatus = () => status;
export function openDialogues() {
  const tell = () => { for (const fn of listeners) fn(); };
  store ??= openStore(list => { edits.clear(); for (const d of list) edits.set(d.id, d); tree = null; tell(); }, s => { status = s; tell(); }, 'dialogues', d => typeof d?.id === 'string');
  return { save: root => store.save(record(root)), remove: id => defaultOf(id) ? store.save({ id, gone: true }) : store.remove(id) };
}

// words = { where: 'text' or () => 'text' } for {where} in the lines
const fill = (text, words = {}) => text.replace(/\{(\w+)\}/g, (all, k) => (typeof words[k] === 'function' ? words[k]() : words[k]) ?? all);
const decks = new Map();
export const linesOf = id => (dialogueOf(id)?.lines ?? []).filter(l => l.trim());
// A line by chance, every one is heard before any is repeated. '' when there is none
export function lineOf(id, words) {
  const all = linesOf(id);
  let deck = (decks.get(id) ?? []).filter(l => all.includes(l));
  if (!deck.length) { deck = [...all]; for (let i = deck.length; i > 1;) { const j = Math.floor(Math.random() * i--); [deck[i], deck[j]] = [deck[j], deck[i]]; } }
  const line = deck.pop() ?? '';
  decks.set(id, deck);
  return fill(line, words);
}
// A talk with questions: { text (what was said last), choices: [{ id, text, asked }], choose(id) => id of an action or '', back(), deep (can it go back?) }
// Questions that follow are offered until all of them have been asked, then the previous ones come back
export function createConversation(id, words) {
  const path = [id], asked = new Set();
  const asks = () => (dialogueOf(path.at(-1))?.asks ?? []).filter(a => a.ask.trim());
  return {
    text: lineOf(id, words),
    get choices() { return asks().map(a => ({ id: a.id, text: fill(a.ask, words), asked: asked.has(a.id) })); },
    get deep() { return path.length > 1; },
    back() { if (path.length > 1) path.pop(); },
    choose(ask) {
      const a = asks().find(x => x.id === ask);
      if (!a) return '';
      asked.add(ask);
      this.text = lineOf(ask, words);
      if (a.asks.some(x => x.ask.trim())) path.push(ask);
      while (path.length > 1 && asks().every(x => asked.has(x.id))) path.pop();
      return a.do;
    }
  };
}

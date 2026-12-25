// Data of a game in tables (materials, enemies, weapons…), added by extend({ tables }) and edited in the Database view. A game reads them with rowsOf, rowOf and onTable.
// Table: { id, name, one: 'Material', fields, rows: [{ id, name, ... }], note? }
// With `folder` it is a table of generated sprites: it is in that folder of the Sprites view instead of the Database, look(row, seed) => sprite definition, looks = how many shapes to show.
// Its rows are sprites like any other, with the id <table>-<row> and the shape of seed 1. A game makes more of them with look and makeSprite
// With `view` (id of a view) it is edited in that view of the game instead of the Database, which makes it with createRowEditor (lib/row-editor.js), such as biomes
// With `fixed` its rows cannot be added, renamed or removed and only changed values are saved. With `apply(row)` it is told every row whenever something changes, before onTable: tuned() of tuning.js makes such tables out of numbers in the code
// about(row) = a line of text over the fields, such as what the numbers mean together
// Field: { k, label, type, ...}, types:
//   title { label } = a heading of the fields below it, without k | color | check | range { min, max, step }, min and max may be row => number | select { options: [[value, name]] } | mix { table, max } = { <row id>: weight }
//   sprite { folder } | effect | sound = ids, '' = none.  `hint` = more about it, seen over its name.  `when: row => bool` hides a field that has no meaning now
import { openStore } from './store.js';

export const TABLES = [];
export const inDatabase = t => !t.folder && !t.view;
export const tableOf = id => TABLES.find(t => t.id === id);
const edits = new Map(), listeners = new Set();
const key = (table, id) => table + '-' + id, isRow = d => typeof d?.table === 'string' && typeof d.row?.id === 'string' && typeof d.row.name === 'string';
// Rows as they are now, kept until something changes, because games ask for them thousands of times in a step: table => { rows (of the table itself), n, all, byId }
const kept = new Map();
function keep(table) {
  const t = tableOf(table), was = kept.get(table);
  if (was && was.rows === t?.rows && was.n === t?.rows.length) return was;
  const rows = t?.rows ?? [], defaults = new Map(), byId = new Map();
  for (const r of rows) if (!defaults.has(r.id)) defaults.set(r.id, r);
  for (const [id, r] of defaults) { const mine = edits.get(key(table, id))?.row; byId.set(id, mine ? { ...r, ...mine } : r); }
  const all = rows.map(r => byId.get(r.id));
  for (const d of edits.values()) if (d.table === table && !t?.fixed && !defaults.has(d.row.id)) { byId.set(d.row.id, d.row); all.push(d.row); }
  const now = { rows: t?.rows, n: t?.rows.length, all, byId, defaults };
  kept.set(table, now);
  return now;
}
export const defaultRow = (table, id) => keep(table).defaults.get(id);
// An edited row is laid over the default one, so that a field added later has a value in it too
export const rowOf = (table, id) => keep(table).byId.get(id);
export const isEdited = (table, id) => edits.has(key(table, id));
// The list and its rows are shared by all, nobody may change them
export const rowsOf = table => keep(table).all;
export const onTable = fn => { listeners.add(fn); return () => listeners.delete(fn); };

// Every game with tables opens the edits once, the view does it too
let store = null, status = '';
export const tableStatus = () => status;
export function openTables() {
  const tell = () => { for (const t of TABLES) if (t.apply) for (const row of rowsOf(t.id)) t.apply(row); for (const fn of listeners) fn(); };
  store ??= openStore(list => { edits.clear(); for (const d of list) edits.set(d.id, d); kept.clear(); tell(); }, s => { status = s; tell(); }, 'tables', isRow);
  // Of a fixed table only what differs from the code, nothing = there is no edit
  function save(table, row) {
    const usual = tableOf(table)?.fixed && defaultRow(table, row.id);
    if (!usual) return store.save({ id: key(table, row.id), table, row });
    const changed = Object.entries(row).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(usual[k]));
    if (changed.length) store.save({ id: key(table, row.id), table, row: { id: row.id, name: usual.name, ...Object.fromEntries(changed) } }); else store.remove(key(table, row.id));
  }
  return { save, remove: (table, id) => store.remove(key(table, id)) };
}

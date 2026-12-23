// Data of a game in tables (materials, enemies, weapons…), added by extend({ tables }) and edited in the Database view. A game reads them with rowsOf, rowOf and onTable.
// Table: { id, name, one: 'Material', fields, rows: [{ id, name, ... }], note? }
// With `folder` it is a table of generated sprites: it is in that folder of the Sprites view instead of the Database, look(row, seed) => sprite definition, looks = how many shapes to show.
// Its rows are sprites like any other, with the id <table>-<row> and the shape of seed 1. A game makes more of them with look and makeSprite
// With `view` (id of a view) it is edited in that view of the game instead of the Database, which makes it with createRowEditor (lib/row-editor.js), such as biomes
// Field: { k, label, type, ...}, types:
//   color | check | range { min, max, step } | select { options: [[value, name]] } | mix { table, max } = { <row id>: weight }
//   sprite { folder } | effect | sound = ids, '' = none.  `when: row => bool` hides a field that has no meaning now
import { openStore } from './store.js';

export const TABLES = [];
export const inDatabase = t => !t.folder && !t.view;
export const tableOf = id => TABLES.find(t => t.id === id);
const edits = new Map(), listeners = new Set();
const key = (table, id) => table + '-' + id, isRow = d => typeof d?.table === 'string' && typeof d.row?.id === 'string' && typeof d.row.name === 'string';
export const defaultRow = (table, id) => tableOf(table)?.rows.find(r => r.id === id);
// An edited row is laid over the default one, so that a field added later has a value in it too
export const rowOf = (table, id) => { const base = defaultRow(table, id), mine = edits.get(key(table, id))?.row; return mine ? { ...base, ...mine } : base; };
export const isEdited = (table, id) => edits.has(key(table, id));
export const rowsOf = table => [...(tableOf(table)?.rows ?? []).map(r => rowOf(table, r.id)), ...[...edits.values()].filter(d => d.table === table && !defaultRow(table, d.row.id)).map(d => d.row)];
export const onTable = fn => { listeners.add(fn); return () => listeners.delete(fn); };

// Every game with tables opens the edits once, the view does it too
let store = null, status = '';
export const tableStatus = () => status;
export function openTables() {
  const tell = () => { for (const fn of listeners) fn(); };
  store ??= openStore(list => { edits.clear(); for (const d of list) edits.set(d.id, d); tell(); }, s => { status = s; tell(); }, 'tables', isRow);
  return { save: (table, row) => store.save({ id: key(table, row.id), table, row }), remove: (table, id) => store.remove(key(table, id)) };
}

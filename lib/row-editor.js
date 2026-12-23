// One row of a table being edited: saving, a new one, a copy, back to the original. The Database view and generated sprites share it
import { defaultRow, isEdited, openTables, rowOf, rowsOf, tableOf } from './tables.js';
import { createFields } from './fields.js';

// box = place for the fields, redraw() = the row looks different now, open(table id, row id) = show another row
export function createRowEditor(box, { redraw, open }) {
  const store = openTables();
  let timer = null;
  const flush = () => { if (!timer) return; clearTimeout(timer); timer = null; store.save(api.table.id, api.row); };
  const change = () => { clearTimeout(timer); timer = setTimeout(flush, 400); redraw(); };
  const fields = createFields(box, { change, flush });
  const api = {
    table: null, row: null, flush, change,
    show(table, id) { flush(); api.table = tableOf(table); api.row = structuredClone(rowOf(table, id) ?? rowsOf(table)[0]); fields.draw(api.table, api.row); },
    // Edits from elsewhere. false = the row is gone
    refresh() { if (timer) return true; const now = rowOf(api.table.id, api.row.id); if (now && JSON.stringify(now) !== JSON.stringify(api.row)) { api.row = structuredClone(now); fields.draw(api.table, api.row); } return !!now; },
    // from = the row it is a copy of
    add(table, from = rowsOf(table)[0], name = 'New ' + tableOf(table).one.toLowerCase()) { flush(); const row = { ...structuredClone(from), id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name }; store.save(table, row); open(table, row.id); return row.id; },
    reset() { clearTimeout(timer); timer = null; const { table, row } = api; store.remove(table.id, row.id); open(table.id, defaultRow(table.id, row.id) && row.id); },
    get original() { return !!defaultRow(api.table.id, api.row.id); },
    get edited() { return !!timer || isEdited(api.table.id, api.row.id); }
  };
  return api;
}

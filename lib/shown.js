// The eye beside a map or a weapon in the lists of the Maps and Objects views: a click hides it from the player or brings it back. The editors always show everything.
// It belongs to things that have a row in a table of the game ('maps', 'weapons', or what an object of the Objects view says in `row`) and a field `{ k: 'shown', type: 'check' }` in it, so the Database view changes the same. What hidden means is up to the game, it asks the value the table writes into
import { icon } from './library.js';
import { openTables, rowOf } from './tables.js';

export const isHidden = (table, id) => rowOf(table, id)?.shown === false;
// The end of a line of row(): [button], or nothing where there is nothing to hide. pale() makes the line pale
export function hideButton(table, { id, name }) {
  const now = rowOf(table, id);
  if (typeof now?.shown !== 'boolean') return [];
  const b = document.createElement('button'), label = `${now.shown ? 'Hide from' : 'Show to'} the player: ${name}`;
  Object.assign(b, { type: 'button', title: label });
  b.setAttribute('aria-label', label); b.setAttribute('aria-pressed', !now.shown);
  b.append(icon('eye'));
  b.addEventListener('click', () => { const row = rowOf(table, id); openTables().save(table, { ...row, shown: !row.shown }); });
  return [b];
}
export function pale(line, table, id) { line.classList.toggle('off', isHidden(table, id)); return line; }

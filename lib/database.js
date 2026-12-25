// Database view: definitions of the game's data, format in tables.js. Tables and their rows on the left, fields of a row on the right.
// Tables with a `folder` are generated sprites and belong to the Sprites view, see 2d/generated.js
import { icon, row as line } from './library.js';
import { createRowEditor } from './row-editor.js';
import { TABLES, inDatabase, isEdited, onTable, rowOf, rowsOf, tableOf, tableStatus } from './tables.js';
import { onSprite } from '../2d/sprites.js';
import { openArt } from '../2d/art.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const button = (text, click, props) => { const b = el('button', { type: 'button', textContent: text, ...props }); b.addEventListener('click', click); return b; };

export function createDatabaseView(root, onHash) {
  root.classList.add('database');
  const tables = TABLES.filter(inDatabase), tabs = el('div', { className: 'stories' }), title = el('h1'), list = el('div', { className: 'stories rows' }), foot = el('div', { className: 'foot' });
  const name = el('input', { type: 'text', maxLength: 40 }), props = el('div'), end = el('div', { className: 'foot' }), state = el('span');
  root.append(el('nav', { className: 'lib' }, el('h1', { textContent: 'Tables' }), tabs, title, list, foot), el('main', {}, el('div', { className: 'head' }, name), props, end));
  name.setAttribute('aria-label', 'Name');
  openArt();
  let active = false;
  const editor = createRowEditor(props, { redraw: () => rows(), open });
  onSprite(() => { if (active) editor.show(editor.table.id, editor.row.id); });   // small pictures next to the fields
  onTable(() => { if (!active) return; if (!editor.refresh()) return open(editor.table.id); rows(); });

  function open(id, row) {
    const table = tables.includes(tableOf(id)) ? tableOf(id) : tables[0];
    editor.show(table.id, rowOf(table.id, row) ? row : undefined);
    name.value = editor.row.name;
    rows();
    if (active) onHash(table.id + '-' + editor.row.id);
  }
  function rows() {
    const { table, row: cur } = editor, color = table.fields.find(f => f.type === 'color');
    tabs.replaceChildren(...tables.map(t => line(t.name, t === table, () => open(t.id))));
    title.textContent = table.name;
    list.replaceChildren(...rowsOf(table.id).map(r => {
      const now = r.id === cur.id ? cur : r, l = line(now.name, now === cur, () => open(table.id, r.id));
      if (table.fixed && (now === cur ? editor.edited : isEdited(table.id, r.id))) { l.classList.add('edited'); l.title = 'Changed'; }
      if (color) { const dot = el('i'); dot.style.background = now[color.k]; l.firstChild.prepend(dot); }
      return l;
    }));
    const plus = button('', () => { editor.add(table.id, cur); name.select(); });
    plus.append(icon('plus'), 'New ' + table.one.toLowerCase());
    foot.replaceChildren(...table.fixed ? [] : [plus]);
    name.readOnly = !!table.fixed;
    if (document.activeElement !== name) name.value = cur.name;
    state.textContent = tableStatus();
    end.replaceChildren(button(editor.original ? 'Restore original' : 'Delete', editor.reset, { disabled: editor.original && !editor.edited }), state);
  }
  name.addEventListener('input', () => { if (name.value.trim()) { editor.row.name = name.value.trim(); editor.change(); } });
  addEventListener('pagehide', editor.flush);

  return {
    show(sub) {
      active = true;
      const at = sub?.indexOf('-') ?? -1;
      open(at > 0 ? sub.slice(0, at) : sub ?? editor.table?.id, at > 0 ? sub.slice(at + 1) : editor.row?.id);
    },
    hide() { editor.flush(); active = false; }
  };
}

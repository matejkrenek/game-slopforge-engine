// Fields of a table row as inputs, for the Database view and for generated sprites. Types are described in tables.js
import { rowsOf } from './tables.js';
import { allSprites, spriteIcon } from '../2d/sprites.js';
import { allEffects } from '../2d/particles.js';
import { createEffects } from '../sound/effects.js';
import { FOLDERS } from '../sound/sounds.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const button = (text, click, props) => { const b = el('button', { type: 'button', textContent: text, ...props }); b.addEventListener('click', click); return b; };
let sfx = null;

// box = where they are drawn, change() after every change of the row, flush() saves what waits. Returns draw(table, row): the row is changed in place
export function createFields(box, { change, flush }) {
  let table = null, cur = null;
  box.classList.add('fields');
  function set(k, v) { cur[k] = v; change(); }
  const labelled = (label, ...input) => el('label', { className: 'slot' }, label, ...input);
  function pick(f, groups) {   // groups: [[heading, [[value, name]]]]
    const s = el('select', { className: 'on' }, ...groups.flatMap(([g, items]) => g ? [el('optgroup', { label: g }, ...items.map(([v, t]) => new Option(t, v)))] : items.map(([v, t]) => new Option(t, v))));
    s.value = cur[f.k] ?? '';
    s.addEventListener('change', () => { set(f.k, s.value); fields(); });
    return s;
  }
  function slider(label, value, { min = 0, max = 1, step = 0.01 }, to) {
    const i = el('input', { type: 'range', min, max, step, value }), t = el('input', { type: 'text', value: +(+value).toFixed(3) });
    t.setAttribute('aria-label', label);
    i.addEventListener('input', () => { t.value = i.value; to(+i.value); });
    t.addEventListener('change', () => { const v = parseFloat(t.value.replace(',', '.')); if (Number.isFinite(v)) { i.value = v; to(+i.value); } t.value = i.value; });
    return el('div', { className: 'slider' }, el('label', {}, label, i), t);
  }
  const grouped = (all, folder) => { const by = Map.groupBy ? Map.groupBy(all, folder) : all.reduce((m, x) => m.set(folder(x), [...(m.get(folder(x)) ?? []), x]), new Map()); return [...by].map(([g, items]) => [g, items.map(x => [x.id, x.name ?? x.id])]); };
  const TYPES = {
    color(f) { const i = el('input', { type: 'color', value: cur[f.k] }); i.addEventListener('input', () => set(f.k, i.value)); return [labelled(f.label, i)]; },
    check(f) { const i = el('input', { type: 'checkbox', checked: !!cur[f.k] }); i.addEventListener('change', () => { set(f.k, i.checked); fields(); }); return [labelled(f.label, i)]; },
    range: f => [slider(f.label, cur[f.k] ?? f.min ?? 0, f, v => set(f.k, v))],
    select: f => [labelled(f.label, pick(f, [['', f.options]]))],
    sprite(f) {
      const all = allSprites().filter(s => !s.hidden), img = cur[f.k] && spriteIcon(cur[f.k], 40), edit = button('Edit', () => { flush(); location.hash = '#sprites-sprites-' + cur[f.k]; }, { disabled: !img }), c = el('canvas', { width: 40, height: 40 });
      if (img) c.getContext('2d').drawImage(img, 0, 0);
      return [labelled(f.label, pick(f, [['', [['', 'None']]], ...grouped(f.folder ? [...all.filter(s => s.folder === f.folder), ...all.filter(s => s.folder !== f.folder)] : all, s => s.folder ?? 'Other')])), el('div', { className: 'with' }, c, edit)];
    },
    effect: f => [labelled(f.label, pick(f, [['', [['', 'None'], ...allEffects().map(e => [e.id, e.name])]]]))],
    sound(f) { return [labelled(f.label, pick(f, [['', [['', 'None']]], ...Object.entries(FOLDERS).map(([g, l]) => [g, l.map(s => [s.id, s.name])])])), el('div', { className: 'with' }, button('Play', () => { sfx ??= createEffects(); sfx.play(cur[f.k]); }, { disabled: !cur[f.k] }))]; },
    mix: f => [el('h2', { textContent: f.label }), ...rowsOf(f.table).map(r => slider(r.name, cur[f.k]?.[r.id] ?? 0, { max: f.max ?? 1, step: 0.05 }, v => { const m = { ...cur[f.k], [r.id]: v }; if (!v) delete m[r.id]; set(f.k, m); }))]
  };
  function fields() { box.replaceChildren(...(table.note ? [el('p', { textContent: table.note })] : []), ...table.fields.filter(f => !f.when || f.when(cur)).flatMap(f => TYPES[f.type](f))); }
  return { draw(t, row) { table = t; cur = row; fields(); } };
}

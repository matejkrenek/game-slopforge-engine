// Database view: tables of the game's data, format in tables.js. Tables and their rows on the left, what the row looks like in the middle, its fields on the right
import { icon, row as line } from './library.js';
import { TABLES, defaultRow, isEdited, onTable, openTables, rowOf, rowsOf, tableOf, tableStatus } from './tables.js';
import { allSprites, frameCount, onSprite, picture, spriteIcon } from '../2d/sprites.js';
import { openArt } from '../2d/art.js';
import { allEffects } from '../2d/particles.js';
import { createEffects } from '../sound/effects.js';
import { FOLDERS } from '../sound/sounds.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const button = (text, click, props) => { const b = el('button', { type: 'button', textContent: text, ...props }); b.addEventListener('click', click); return b; };

export function createDatabaseView(root, onHash) {
  root.classList.add('database');
  const tabs = el('div', { className: 'stories' }), title = el('h1'), list = el('div', { className: 'stories rows' }), foot = el('div', { className: 'foot' });
  const canvas = el('canvas'), stage = el('main', {}, canvas), again = button('New shapes', () => { seed += 100; draw(); }, { className: 'again' }), ctx = canvas.getContext('2d');
  const name = el('input', { type: 'text', maxLength: 40 }), props = el('div', { className: 'fields' }), end = el('div', { className: 'foot' }), state = el('span');
  stage.append(again);
  root.append(el('nav', { className: 'lib' }, el('h1', { textContent: 'Tables' }), tabs, title, list, foot), stage, el('aside', { className: 'side' }, el('div', { className: 'head' }, name), props, end));
  name.setAttribute('aria-label', 'Name');
  canvas.setAttribute('aria-label', 'What it looks like');

  const store = openTables();
  openArt();
  let table = TABLES[0], cur = null, seed = 1, looks = [], active = false, raf = 0, timer = null, stale = 0, sfx = null;
  const later = () => { if (active && !stale) stale = requestAnimationFrame(() => { stale = 0; draw(); }); };
  onSprite(later);
  onTable(() => {
    if (!active) return;
    state.textContent = tableStatus();
    if (!timer) { const now = rowOf(table.id, cur.id); if (!now) return open(table.id); if (JSON.stringify(now) !== JSON.stringify(cur)) { cur = structuredClone(now); fields(); } }
    rows(); later();
  });

  const flush = () => { if (!timer) return; clearTimeout(timer); timer = null; store.save(table.id, cur); };
  function set(k, v) { cur[k] = v; clearTimeout(timer); timer = setTimeout(flush, 400); later(); }
  function open(id, rowId) {
    flush();
    table = tableOf(id) ?? TABLES[0];
    cur = structuredClone(rowOf(table.id, rowId) ?? rowsOf(table.id)[0]);
    rows(); fields(); draw();
    if (active) onHash(table.id + '-' + cur.id);
  }
  function add() {
    flush();
    const row = { ...structuredClone(cur), id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: 'New ' + table.one.toLowerCase() };
    store.save(table.id, row);
    open(table.id, row.id);
    name.select();
  }
  function reset() { clearTimeout(timer); timer = null; const { id } = cur; store.remove(table.id, id); open(table.id, defaultRow(table.id, id) && id); }

  // --- Lists
  function rows() {
    tabs.replaceChildren(...TABLES.map(t => line(t.name, t === table, () => open(t.id))));
    title.textContent = table.name;
    list.replaceChildren(...rowsOf(table.id).map(r => {
      const l = line(r.id === cur.id ? cur.name : r.name, r.id === cur.id, () => open(table.id, r.id)), color = table.fields.find(f => f.type === 'color');
      if (color) { const dot = el('i'); dot.style.background = (r.id === cur.id ? cur : r)[color.k]; l.firstChild.prepend(dot); }
      return l;
    }));
    const plus = button('', add);
    plus.append(icon('plus'), 'New ' + table.one.toLowerCase());
    foot.replaceChildren(plus);
    const base = defaultRow(table.id, cur.id);
    end.replaceChildren(button(base ? 'Restore original' : 'Delete', reset, { disabled: !!base && !isEdited(table.id, cur.id) && !timer }), state);
  }
  name.addEventListener('input', () => { if (name.value.trim()) { set('name', name.value.trim()); rows(); } });

  // --- Fields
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
    color(f) { const i = el('input', { type: 'color', value: cur[f.k] }); i.addEventListener('input', () => set(f.k, i.value)); i.addEventListener('change', rows); return [labelled(f.label, i)]; },
    check(f) { const i = el('input', { type: 'checkbox', checked: !!cur[f.k] }); i.addEventListener('change', () => { set(f.k, i.checked); fields(); }); return [labelled(f.label, i)]; },
    range: f => [slider(f.label, cur[f.k], f, v => set(f.k, v))],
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
  function fields() {
    if (document.activeElement !== name) name.value = cur.name;
    props.replaceChildren(...(table.note ? [el('p', { textContent: table.note })] : []), ...table.fields.filter(f => !f.when || f.when(cur)).flatMap(f => TYPES[f.type](f)));
  }

  // --- How the row looks: several pictures from different seeds side by side
  function draw() {
    if (!table.look) looks = [];
    else looks = Array.from({ length: table.looks ?? 1 }, (_, i) => table.look(cur, seed + i)).filter(Boolean).map(s => ({ s, frames: [], w: s.w, h: s.h }));
    again.hidden = !table.look || (table.looks ?? 1) < 2;
  }
  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(stage.clientWidth * dpr), h = Math.round(stage.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; canvas.style.width = w / dpr + 'px'; canvas.style.height = h / dpr + 'px'; }
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0a0d18'; ctx.fillRect(0, 0, w, h);
    if (!looks.length) return;
    const cw = Math.max(...looks.map(l => l.w)) + 6, ch = Math.max(...looks.map(l => l.h)) + 6, room = h - 50 * dpr;
    let cols = 1, k = 0;
    for (let c = 1; c <= looks.length; c++) { const z = Math.min(w / (c * cw), room / (Math.ceil(looks.length / c) * ch), 12 * dpr); if (z > k) { k = z; cols = c; } }
    if (k > 1) k = Math.floor(k);
    const lines = Math.ceil(looks.length / cols);
    looks.forEach((l, i) => {
      const f = Math.floor(now / 1000 * (l.s.fps ?? 8)) % frameCount(l.s), img = l.frames[f] ??= picture({ ...l.s, turns: 0 }, f), inLine = Math.min(cols, looks.length - Math.floor(i / cols) * cols);
      const x = w / 2 + (i % cols - (inLine - 1) / 2) * cw * k, y = room / 2 + (Math.floor(i / cols) - (lines - 1) / 2) * ch * k;
      ctx.drawImage(img, Math.round(x - img.width * k / 2), Math.round(y - img.height * k / 2), img.width * k, img.height * k);
    });
  }

  return {
    show(sub) {
      active = true;
      const at = sub?.indexOf('-') ?? -1;
      open(at > 0 ? sub.slice(0, at) : sub ?? table.id, at > 0 ? sub.slice(at + 1) : cur?.id);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    },
    hide() { flush(); active = false; cancelAnimationFrame(raf); }
  };
}

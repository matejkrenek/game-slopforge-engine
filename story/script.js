// The writing of the story: files with folders, in Markdown, saved while writing (collection `scripts`). The game does not read them
import { isFolders } from '../lib/clip.js';
import { createFolders } from '../lib/library.js';
import { openStore } from '../lib/store.js';
import { createFoot, button, el } from './parts.js';
import { createWriter } from './writer.js';

const TOOLS = [['heading', 'H', 'Heading: large, medium, small, none (# )'], ['bold', 'B', 'Bold (Ctrl+B)'], ['italic', 'I', 'Italic (Ctrl+I)'], ['list', '•', 'List (- )'], ['numbers', '1.', 'Numbered list (1. )'], ['quote', '”', 'Quote (> )']];

export function createScript(root, tabs, onHash) {
  let saved = [], list = [], cur = null, timer = 0, active = false, loaded = false, wanted = '', status = '';
  const rows = el('div', { className: 'stories' }), adding = el('div', { className: 'adding' }), name = el('input', { type: 'text', maxLength: 60 });
  const writer = createWriter({ label: 'Text', hint: 'Write…', onChange: text => { cur.text = text; change(); } });
  const tools = el('div', { className: 'format' }, ...TOOLS.map(([id, sign, title]) => {
    const b = button(sign, () => writer.run(id), '', { title, className: id });
    b.setAttribute('aria-label', title);
    b.addEventListener('mousedown', e => e.preventDefault());   // the chosen text stays chosen
    return b;
  }));
  const foot = createFoot(() => status), nav = el('nav', { className: 'lib' }), page = el('main', { className: 'script', inert: true }, el('div', { className: 'head' }, name, tools), writer.dom);
  nav.append(rows, foot.box);
  name.setAttribute('aria-label', 'Name');
  const store = openStore(all => {
    saved = all;
    list = all.filter(s => !isFolders(s)).sort((a, b) => a.made - b.made);
    if (cur && !timer) { const mine = list.find(s => s.id === cur.id); if (mine) { cur = structuredClone(mine); writer.update(cur.text); } }   // written elsewhere
    if (active) draw();
  }, s => { status = s; if (active) draw(); }, 'scripts', s => isFolders(s) || typeof s?.id === 'string' && typeof s.text === 'string');
  const folders = createFolders({ save: d => store.save(d), redraw: () => draw(), box: rows, foot: adding });
  const fresh = title => ({ id: 's' + Date.now().toString(36), name: title, text: '', made: Date.now() });
  const flush = () => { if (!timer) return; clearTimeout(timer); timer = 0; store.save(cur); };
  const change = () => { clearTimeout(timer); timer = setTimeout(flush, 500); };
  function open(s) { flush(); cur = structuredClone(s); writer.open(cur.text); draw(); if (active) onHash(cur.id); }
  function add(place) { flush(); const s = fresh('New file'); store.save(s); place?.(s.id); open(s); name.focus(); name.select(); }
  function remove(s) {
    if (s.id === cur.id) flush();
    const back = structuredClone(s.id === cur.id ? cur : s);
    foot.deleted(back.name, () => { store.save(back); open(back); }, draw);
    if (s.id === cur.id) cur = null;
    store.remove(s.id);
    if (!cur) open(list[0] ?? fresh('File'));
  }
  function draw() {
    if (!cur) return;
    const all = list.some(s => s.id === cur.id) ? list : [...list, cur];
    folders.draw({ id: 'scripts' }, 'script', saved, all.map(s => ({ key: s.id, name: s.id === cur.id ? cur.name : s.name, on: s.id === cur.id, open: () => { if (s.id !== cur.id) open(s); }, more: [['Delete', () => remove(s)]] })), { label: 'File', make: add });
    foot.draw(adding);
    if (name.value !== cur.name && document.activeElement !== name) name.value = cur.name;
  }
  name.addEventListener('input', () => { cur.name = name.value.trim() || 'File'; change(); draw(); });
  name.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); writer.focus(); } });
  addEventListener('pagehide', flush);
  store.ready.then(() => { loaded = true; page.inert = false; if (active) start(); });
  function start() { const s = list.find(x => x.id === wanted) ?? cur ?? list[0] ?? fresh('File'); if (s.id !== cur?.id) open(s); else { draw(); onHash(cur.id); } }
  return {
    show(sub) { active = true; if (sub) wanted = sub; nav.prepend(tabs); root.className = 'view story'; root.replaceChildren(nav, page); if (loaded) start(); },
    hide() { flush(); active = false; wanted = ''; }
  };
}

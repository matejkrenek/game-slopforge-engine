// The script of the story: plain texts to write in, saved while writing (collection `scripts`). The game does not read them
import { row, showMenu } from '../lib/library.js';
import { openStore } from '../lib/store.js';
import { button, createFoot, el, iconButton } from './parts.js';

export function createScript(root, tabs, onHash) {
  let list = [], cur = null, timer = 0, active = false, loaded = false, wanted = '', status = '';
  const rows = el('div', { className: 'stories' }), name = el('input', { type: 'text', maxLength: 60 }), text = el('textarea', { placeholder: 'Write…', spellcheck: false });
  const foot = createFoot(() => status), nav = el('nav', { className: 'lib' }), page = el('main', { className: 'script' }, el('div', { className: 'head' }, name), text);
  nav.append(rows, foot.box);
  name.setAttribute('aria-label', 'Name');
  text.setAttribute('aria-label', 'Text');
  const store = openStore(all => {
    list = all.sort((a, b) => a.made - b.made);
    if (cur && !timer) { const mine = list.find(s => s.id === cur.id); if (mine) cur = structuredClone(mine); }   // written elsewhere
    if (active) draw();
  }, s => { status = s; if (active) draw(); }, 'scripts', s => typeof s?.id === 'string' && typeof s.text === 'string');
  const fresh = title => ({ id: 's' + Date.now().toString(36), name: title, text: '', made: Date.now() });
  const flush = () => { if (!timer) return; clearTimeout(timer); timer = 0; store.save(cur); };
  const change = () => { clearTimeout(timer); timer = setTimeout(flush, 500); };
  function open(s) { flush(); cur = structuredClone(s); text.scrollTop = 0; draw(); if (active) onHash(cur.id); }
  function add() { const s = fresh('New script'); store.save(s); open(s); name.focus(); name.select(); }
  function remove(s) {
    if (s.id === cur.id) flush();
    const back = structuredClone(s.id === cur.id ? cur : s);
    foot.deleted(back.name, () => { store.save(back); open(back); }, draw);
    if (s.id === cur.id) cur = null;
    store.remove(s.id);
    if (!cur) open(list[0] ?? fresh('Script'));
  }
  function draw() {
    if (!cur) return;
    const all = list.some(s => s.id === cur.id) ? list : [...list, cur];
    rows.replaceChildren(...all.map(s => {
      const more = iconButton('more', 'Options: ' + s.name, () => showMenu(more, [['Delete', () => remove(s)]]));
      return row(s.id === cur.id ? cur.name : s.name, s.id === cur.id, () => open(s), more);
    }));
    foot.draw(button('Script', add, 'plus'));
    if (name.value !== cur.name && document.activeElement !== name) name.value = cur.name;
    if (text.value !== cur.text) text.value = cur.text;
  }
  name.addEventListener('input', () => { cur.name = name.value.trim() || 'Script'; change(); draw(); });
  text.addEventListener('input', () => { cur.text = text.value; change(); });
  addEventListener('pagehide', flush);
  text.disabled = name.disabled = true;
  store.ready.then(() => { loaded = true; text.disabled = name.disabled = false; if (active) start(); });
  function start() { const s = list.find(x => x.id === wanted) ?? cur ?? list[0] ?? fresh('Script'); if (s.id !== cur?.id) open(s); else { draw(); onHash(cur.id); } }
  return {
    show(sub) { active = true; if (sub) wanted = sub; nav.prepend(tabs); root.className = 'view story'; root.replaceChildren(nav, page); if (loaded) start(); },
    hide() { flush(); active = false; wanted = ''; }
  };
}

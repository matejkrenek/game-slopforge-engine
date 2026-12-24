// The editor of dialogues: the tree of characters and situations, what is said in the open one with the questions of the player, and a talk to try it. Format in dialogues.js
import { showMenu } from '../lib/library.js';
import { ACTIONS, blank, createConversation, defaultOf, dialogueStatus, onDialogues, openDialogues, roots, walk } from './dialogues.js';
import { button, createFoot, el, iconButton } from './parts.js';
import { speakerOf, voiceOf } from '../speech/characters.js';
import { rowsOf } from '../lib/tables.js';
import { createSayer, giveVoice } from './voices.js';

const SHUT = 'dialogues-shut', FOUND = 80;   // FOUND: how many search results are shown
const GROWS = CSS.supports('field-sizing', 'content');

// go(half, id) = open another half of the view
export function createDialogueEditor(root, tabs, onHash, go) {
  let forest = [], cur = null, active = false, timer = 0, saving = false, dragged = null, talk = null, log = [];
  const dirty = new Set();   // ids of roots to save
  let shut;
  try { shut = new Set(JSON.parse(localStorage.getItem(SHUT))); } catch { shut = new Set(); }
  const search = el('input', { type: 'search', placeholder: 'Search' }), rows = el('div', { className: 'stories tree' }), foot = createFoot(dialogueStatus), nav = el('nav', { className: 'lib' });
  const page = el('main'), trial = el('aside');
  search.setAttribute('aria-label', 'Search dialogues');
  nav.append(search, rows, foot.box);
  const store = openDialogues(), sayer = createSayer(), voiced = sayer.able && rowsOf('characters').length > 0;
  // Said by the voice of whoever is meant. Words that the game fills in are left out
  const say = text => { const top = line(cur.id)[0]; sayer.say(text.replace(/\{\w+\}/g, ''), voiceOf(speakerOf(cur.id)?.id ?? '', top.name)); };

  // Places in the tree
  const at = id => { let found = null; walk(forest, (node, parent, key) => { if (node.id === id) found = { node, parent, key, list: parent ? parent[key] : forest }; }); return found; };
  const line = id => { const up = []; for (let a = at(id); a; a = a.parent && at(a.parent.id)) up.unshift(a.node); return up; };   // from the root to it
  const placeOf = id => line(id).filter((n, i, all) => i === 0 || all[i - 1].kids.includes(n)).at(-1);   // the node of the left tree it belongs to

  const flush = () => { clearTimeout(timer); timer = 0; const ids = [...dirty]; dirty.clear(); saving = true; for (const id of ids) { const r = forest.find(n => n.id === id); if (r) store.save(r); } saving = false; };
  const change = id => { dirty.add(line(id)[0].id); clearTimeout(timer); timer = setTimeout(flush, 400); };
  const load = () => { forest = structuredClone(roots()); };
  onDialogues(() => {
    if (timer || saving) return;
    const next = JSON.stringify(roots());
    if (next !== JSON.stringify(forest)) { load(); if (active) open(cur?.id); } else if (active) footer();
  });

  function open(id, focus) {
    if (!forest.length) load();
    const before = cur?.id;
    cur = (id && placeOf(id)) || forest[0] || null;
    if (cur?.id !== before) { page.scrollTop = 0; talk = null; for (const n of line(cur?.id).slice(0, -1)) shut.delete(n.id); }
    draw(focus);
    if (active && cur) onHash(cur.id);
  }
  function draw(focus) { tree(); content(); tryOut(); if (focus) focusOn(focus); }
  // focus = { id, line } or { id } for its name or question
  function focusOn({ id, line: i }) { const f = page.querySelector(i === undefined ? `[data-name="${CSS.escape(id)}"]` : `[data-line="${CSS.escape(id)}/${i}"]`); f?.focus(); f?.scrollIntoView({ block: 'nearest' }); if (i === undefined) f?.select(); }

  // --- changes of the tree
  function add(parent, key, node, i) {
    const list = parent ? parent[key] : forest;
    list.splice(i ?? list.length, 0, node);
    change(node.id);
    if (parent) shut.delete(parent.id);
    open(key === 'kids' ? node.id : cur.id, { id: node.id });
  }
  function remove(id) {
    const { node, parent, key, list } = at(id), i = list.indexOf(node), top = line(id)[0].id, wasOpen = line(cur.id).includes(node);
    flush();
    list.splice(i, 1);
    if (parent) change(parent.id); else store.remove(id);
    foot.deleted(node.name || node.ask || 'question', () => {
      const p = parent && at(parent.id)?.node, to = parent ? p?.[key] : forest;
      if (!to) return;
      to.splice(Math.min(i, to.length), 0, node);
      change(node.id);
      open(node.id);
    }, () => { if (active) footer(); });
    open(wasOpen ? parent?.id : cur.id);
  }
  function shift(id, by) { const { node, parent, list } = at(id), i = list.indexOf(node); list.splice(i, 1); list.splice(i + by, 0, node); change((parent ?? node).id); draw(); }
  // into = its new parent
  function move(id, into) {
    const { node, parent, list } = at(id), to = at(into);
    if (!to || !parent || parent === to.node || line(into).includes(node)) return;
    change(id);   // where it was
    list.splice(list.indexOf(node), 1);
    to.node.kids.push(node);
    change(id);
    shut.delete(into);
    draw();
  }
  function restore(id) { const { node } = at(id), from = defaultOf(id); Object.assign(node, structuredClone({ ...from, asks: node.asks, kids: node.kids })); change(id); draw(); }
  const edited = n => { const from = defaultOf(n.id); return from && JSON.stringify({ ...n, asks: [], kids: [] }) !== JSON.stringify(from); };

  // --- left: the tree, or what was found
  function footer() { foot.draw(button('Character', () => { search.value = ''; add(null, 'kids', blank({ name: 'New character' })); }, 'plus')); }
  function tree() {
    footer();
    const what = search.value.trim().toLowerCase();
    if (what) return found(what);
    const branch = n => {
      const closed = shut.has(n.id), toggle = iconButton(closed ? 'shut' : 'open', (closed ? 'Open ' : 'Close ') + n.name, () => {
        if (closed) shut.delete(n.id); else shut.add(n.id);
        try { localStorage.setItem(SHUT, JSON.stringify([...shut])); } catch {}
        tree();
      });
      toggle.classList.toggle('none', !n.kids.length);
      const name = button('', () => open(n.id), '', { title: n.name });
      name.append(el('span', { textContent: n.name || 'Unnamed' }), el('i', { textContent: n.lines.length || '' }));
      name.setAttribute('aria-pressed', n === cur);
      const more = iconButton('more', 'Options: ' + n.name, () => {
        const { parent, list } = at(n.id), i = list.indexOf(n);
        showMenu(more, [
          parent && i > 0 && ['Move up', () => shift(n.id, -1)],
          parent && i < list.length - 1 && ['Move down', () => shift(n.id, 1)],
          edited(n) && ['Restore original texts', () => restore(n.id)],
          ['Delete', () => remove(n.id)]
        ]);
      });
      const r = el('div', { className: 'row', draggable: true }, toggle, name, iconButton('plus', 'Add inside ' + n.name, () => add(n, 'kids', blank({ name: 'New' }))), more);
      r.classList.toggle('on', n === cur);
      r.addEventListener('dragstart', e => { dragged = n.id; e.dataTransfer.setData('text/plain', n.name); e.dataTransfer.effectAllowed = 'move'; });
      r.addEventListener('dragend', () => { dragged = null; });
      r.addEventListener('dragover', e => { if (dragged && dragged !== n.id) { e.preventDefault(); r.classList.add('drop'); } });
      r.addEventListener('dragleave', () => r.classList.remove('drop'));
      r.addEventListener('drop', e => { e.preventDefault(); r.classList.remove('drop'); if (dragged) move(dragged, n.id); });
      return el('div', {}, r, ...(n.kids.length && !closed ? [el('div', { className: 'under' }, ...n.kids.map(branch))] : []));
    };
    rows.replaceChildren(...forest.map(branch));
  }
  function found(what) {
    const hits = [], has = t => t.toLowerCase().includes(what);
    walk(forest, n => {
      if (has(n.name) || has(n.ask)) hits.push([n.name || n.ask, n.id]);
      n.lines.forEach((l, i) => { if (has(l)) hits.push([l, n.id, i]); });
    });
    rows.replaceChildren(...hits.slice(0, FOUND).map(([text, id, i]) => { const b = button('', () => open(id, { id, line: i })); b.className = 'hit'; b.append(el('span', { textContent: text }), el('small', { textContent: line(placeOf(id).id).map(n => n.name).join(' / ') })); return b; }),
      ...(hits.length ? [] : [el('p', { textContent: 'Nothing found' })]), ...(hits.length > FOUND ? [el('p', { textContent: `${hits.length - FOUND} more` })] : []));
  }

  // --- middle: what is said
  const grow = t => { if (GROWS) return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };
  function lines(n, hint) {
    const box = el('div', { className: 'lines' });
    const redraw = i => { const next = lines(n, hint); box.replaceWith(next); if (!GROWS) next.querySelectorAll('textarea').forEach(grow); if (i !== undefined) focusOn({ id: n.id, line: i }); tree(); };
    const put = (i, count, ...texts) => { n.lines.splice(i, count, ...texts); change(n.id); };
    box.append(...n.lines.map((text, i) => {
      const t = el('textarea', { rows: 1, value: text, placeholder: hint });
      t.dataset.line = n.id + '/' + i;
      t.setAttribute('aria-label', `${hint} ${i + 1}`);
      t.addEventListener('input', () => { n.lines[i] = t.value; grow(t); change(n.id); });
      t.addEventListener('keydown', e => {
        if (e.isComposing) return;
        if (e.key === 'Enter') { e.preventDefault(); put(i + 1, 0, ''); redraw(i + 1); }
        if (e.key === 'Backspace' && !t.value) { e.preventDefault(); put(i, 1); redraw(n.lines.length ? Math.max(0, i - 1) : undefined); }
      });
      t.addEventListener('paste', e => {   // several rows = several lines
        const rows = e.clipboardData.getData('text/plain').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        if (rows.length < 2) return;
        e.preventDefault();
        const from = t.value.slice(0, t.selectionStart), to = t.value.slice(t.selectionEnd);
        rows[0] = from + rows[0]; rows[rows.length - 1] += to;
        put(i, 1, ...rows);
        redraw(i + rows.length - 1);
      });
      return el('div', { className: 'phrase' }, t, ...(voiced ? [iconButton('play', 'Say it', () => say(t.value))] : []), iconButton('trash', 'Delete', () => { put(i, 1); redraw(); }));
    }), button(hint, () => { put(n.lines.length, 0, ''); redraw(n.lines.length - 1); }, 'plus', { className: 'add' }));
    return box;
  }
  const input = (n, f, props) => { const i = el('input', { type: 'text', value: n[f], ...props }); i.addEventListener('input', () => { n[f] = i.value; change(n.id); if (f === 'name') tree(); }); return i; };
  function question(a, i, all) {
    const ask = input(a, 'ask', { placeholder: 'What the player asks', className: 'ask' });
    ask.dataset.name = a.id;
    const more = iconButton('more', 'Options of the question', () => showMenu(more, [
      i > 0 && ['Move up', () => shift(a.id, -1)], i < all.length - 1 && ['Move down', () => shift(a.id, 1)],
      edited(a) && ['Restore original texts', () => restore(a.id)],
      ['Delete', () => remove(a.id)]
    ]));
    const box = el('div', { className: 'question' }, el('div', { className: 'phrase' }, ask, more), lines(a, 'Answer'));
    if (Object.keys(ACTIONS).length) {
      const then = el('select', {}, new Option('Nothing happens then', ''), ...Object.entries(ACTIONS).map(([id, name]) => new Option(name, id)));
      then.value = a.do;
      then.classList.toggle('on', !!a.do);
      then.setAttribute('aria-label', 'What happens after the answer');
      then.addEventListener('change', () => { a.do = then.value; then.classList.toggle('on', !!a.do); change(a.id); });
      box.append(then);
    }
    box.append(...questions(a, 'Follow-up question'));
    return box;
  }
  const questions = (n, text) => [...n.asks.map(question), button(text, () => add(n, 'asks', blank()), 'plus', { className: 'add' })];
  function content() {
    if (!cur) return page.replaceChildren(el('p', { className: 'none', textContent: 'Add a character to begin.' }));
    const up = line(cur.id).slice(0, -1), name = input(cur, 'name', { maxLength: 60, className: 'title' }), top = page.scrollTop;
    name.dataset.name = cur.id;
    name.setAttribute('aria-label', 'Name');
    const note = input(cur, 'note', { placeholder: 'Note: when it is said', className: 'note' });
    note.setAttribute('aria-label', 'Note');
    const who = voiced && speakerOf(cur.id), voice = !voiced ? [] : [el('div', { className: 'voice' }, who ? button('Voice: ' + who.name, () => go('voices', who.id)) : button('Give it a voice', () => go('voices', giveVoice(cur)), 'plus'), sayer.state)];
    page.replaceChildren(el('div', { className: 'path' }, ...up.flatMap(n => [button(n.name, () => open(n.id)), '/'])), name, note, ...voice,
      el('h2', { textContent: 'Says one of these' }), lines(cur, 'Line'), el('h2', { textContent: 'The player can ask' }), ...questions(cur, 'Question'));
    if (!GROWS) page.querySelectorAll('textarea').forEach(grow);
    page.scrollTop = top;
  }

  // --- right: a talk
  function tryOut() {
    const start = () => { flush(); talk = createConversation(cur.id); log = [['', talk.text]]; if (voiced) say(talk.text); tryOut(); };
    const head = el('div', { className: 'head' }, el('h2', { textContent: 'Try it' }));
    if (!cur || !cur.lines.length && !cur.asks.length) { talk = null; return trial.replaceChildren(head, el('p', { textContent: 'Nothing is said here yet.' })); }
    if (!talk) return trial.replaceChildren(head, button('Start', start, 'play', { className: 'main' }));
    head.append(button('Again', start));
    const said = el('div', { className: 'said' }, ...log.map(([who, text]) => el('p', { className: who, textContent: text || '(no line)' })));
    const choices = talk.choices.map(c => button(c.text, () => { flush(); const act = talk.choose(c.id); log.push(['me', c.text], ['', talk.text]); if (act) log.push(['act', ACTIONS[act] ?? act]); if (voiced) say(talk.text); tryOut(); }, '', { className: c.asked ? 'asked' : '' }));
    if (talk.deep) choices.push(button('Back to other questions', () => { talk.back(); tryOut(); }));
    trial.replaceChildren(head, said, el('div', { className: 'choices' }, ...choices));
    said.scrollTop = said.scrollHeight;
  }

  search.addEventListener('input', tree);
  addEventListener('pagehide', flush);
  return {
    show(sub) { active = true; nav.prepend(tabs); root.className = 'view story talks'; root.replaceChildren(nav, page, trial); if (!timer) load(); open(sub ?? cur?.id); },
    hide() { flush(); sayer.stop(); active = false; }
  };
}

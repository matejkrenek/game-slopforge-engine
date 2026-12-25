// Left panel: models by type, animations and faces in folders
import { isFolders } from './clip.js';
import { setIcon } from './editor.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const NS = 'http://www.w3.org/2000/svg';
export function icon(name) {
  const s = document.createElementNS(NS, 'svg');
  s.append(document.createElementNS(NS, 'use'));
  setIcon(s, name);
  return s;
}
const iconButton = (name, label, click) => {
  const b = el('button', { type: 'button', title: label }, icon(name));
  b.setAttribute('aria-label', label);
  b.addEventListener('click', click);
  return b;
};
export function row(name, on, click, ...extra) {
  const b = el('button', { type: 'button', title: name }, el('span', { textContent: name }));
  b.setAttribute('aria-pressed', on);
  b.addEventListener('click', click);
  const r = el('div', { className: 'row' }, b, ...extra);
  r.classList.toggle('on', on);
  return r;
}

const shutKey = 'folders-shut';
let shut;
try { shut = new Set(JSON.parse(localStorage.getItem(shutKey))); } catch { shut = new Set(); }

// The page is inserted only after this file is loaded, so the menu is looked up when needed
const hideMenu = () => { $('menu').hidden = true; };
addEventListener('pointerdown', e => { if ($('menu') && !$('menu').contains(e.target)) hideMenu(); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape') hideMenu(); });
// Items: [name, function], plain text is a heading
export function showMenu(anchor, items) {
  const menu = $('menu');
  menu.replaceChildren(...items.filter(Boolean).map(i => {
    if (typeof i === 'string') return el('p', { textContent: i });
    const b = el('button', { type: 'button', textContent: i[0] });
    b.setAttribute('role', 'menuitem');
    b.addEventListener('click', () => { hideMenu(); i[1](); });
    return b;
  }));
  menu.hidden = false;
  const a = anchor.getBoundingClientRect();
  menu.style.left = Math.max(4, Math.min(a.left, innerWidth - menu.offsetWidth - 4)) + 'px';
  menu.style.top = Math.max(4, Math.min(a.bottom, innerHeight - menu.offsetHeight - 4)) + 'px';
  menu.querySelector('button').focus();
}

// A list with folders. items: [{ key, name, folder? (until it is moved), on, open, edit?, more?: [[name, function]] }]
// folderMore(name, keys) = more items in the menu of a folder
export function createFolders({ save, redraw, folderMore, box: listBox = $('stories'), foot = $('add') }) {
  let renaming = null, dragged = null, groups = [];
  function load(model, of, saved) {
    const id = `folders-${model.id}-${of}`, doc = saved.find(c => c.id === id && isFolders(c));
    const base = model.folders?.[of] ?? {};
    if (doc) {   // a folder the project added since then, nothing of it has been moved yet
      const mine = structuredClone(doc);
      for (const [f, names] of Object.entries(base)) if (!mine.list.includes(f) && !names.some(n => n in mine.place) && !mine.gone?.includes(f)) { mine.list.push(f); for (const n of names) mine.place[n] = f; }
      return mine;
    }
    return { id, model: model.id, kind: 'folders', of, list: Object.keys(base), place: Object.fromEntries(Object.entries(base).flatMap(([f, names]) => names.map(n => [n, f]))) };
  }
  const freeName = (doc, name) => { let n = name, i = 2; while (doc.list.includes(n)) n = `${name} ${i++}`; return n; };

  function draw(model, of, saved, items, create) {
    if (renaming?.input?.isConnected && renaming.id === `folders-${model.id}-${of}`) return;
    const doc = load(model, of, saved);
    const place = i => doc.place[i.key] ?? i.folder;
    groups = [...doc.list, null].map(f => ({ name: f, keys: items.filter(i => (doc.list.includes(place(i)) ? place(i) : null) === f).map(i => i.key) })).filter(g => g.keys.length);
    const put = (key, folder) => { doc.place[key] = folder ?? ''; save(doc); };
    const addFolder = key => {
      const name = freeName(doc, 'New folder');
      doc.list.push(name);
      if (key) doc.place[key] = name;
      renaming = { id: doc.id, name };
      save(doc);
      redraw();
    };
    const dropTo = (node, folder) => {
      node.addEventListener('dragover', e => { if (dragged) { e.preventDefault(); e.stopPropagation(); node.classList.add('drop'); } });
      node.addEventListener('dragleave', e => { if (!node.contains(e.relatedTarget)) node.classList.remove('drop'); });
      node.addEventListener('drop', e => { if (!dragged) return; e.preventDefault(); e.stopPropagation(); node.classList.remove('drop'); put(dragged, folder); });
      return node;
    };
    const item = i => {
      const at = doc.list.includes(place(i)) ? place(i) : null;
      const more = iconButton('more', 'Options: ' + i.name, () => showMenu(more, [
        i.edit && ['Edit', i.edit],
        ...(i.more ?? []),
        'Move to folder',
        ...doc.list.filter(f => f !== at).map(f => [f, () => put(i.key, f)]),
        at && ['Outside folders', () => put(i.key, null)],
        ['New folder…', () => addFolder(i.key)]
      ]));
      const r = row(i.name, i.on, i.open, ...(i.edit ? [iconButton('pen', 'Edit ' + i.name, i.edit)] : []), more);
      r.draggable = true;
      r.addEventListener('dragstart', e => { dragged = i.key; e.dataTransfer.setData('text/plain', i.name); e.dataTransfer.effectAllowed = 'move'; });
      r.addEventListener('dragend', () => { dragged = null; });
      return r;
    };
    const folder = f => {
      const mine = items.filter(i => place(i) === f), key = doc.id + '/' + f, closed = shut.has(key);
      const box = el('div', { className: 'inside', hidden: closed }, ...mine.map(item));
      let head;
      if (renaming?.id === doc.id && renaming.name === f) {
        head = el('input', { type: 'text', value: f, maxLength: 40 });
        head.setAttribute('aria-label', 'Folder name');
        renaming.input = head;
        let ended = false;
        const end = ok => {
          if (ended) return;
          ended = true;
          renaming = null;
          const name = head.value.trim();
          if (ok && name && name !== f) {
            const next = freeName(doc, name);
            doc.list[doc.list.indexOf(f)] = next;
            for (const i of mine) doc.place[i.key] = next;
            for (const k in doc.place) if (doc.place[k] === f) doc.place[k] = next;
            save(doc);
          }
          redraw();
        };
        head.addEventListener('keydown', e => { if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); });
        head.addEventListener('blur', () => end(true));
        queueMicrotask(() => { head.focus(); head.select(); });
      } else {
        const toggle = el('button', { type: 'button' }, icon(closed ? 'shut' : 'open'), icon('folder'), el('span', { textContent: f }), el('i', { textContent: mine.length }));
        toggle.setAttribute('aria-expanded', !closed);
        toggle.addEventListener('click', () => {
          if (closed) shut.delete(key); else shut.add(key);
          try { localStorage.setItem(shutKey, JSON.stringify([...shut])); } catch {}
          redraw();
        });
        const more = iconButton('more', 'Folder options ' + f, () => showMenu(more, [
          ...(mine.length ? folderMore?.(f, mine.map(i => i.key)) ?? [] : []),
          ['Rename', () => { renaming = { id: doc.id, name: f }; redraw(); }],
          ['Remove folder, keep its contents', () => { doc.list = doc.list.filter(x => x !== f); (doc.gone ??= []).push(f); for (const k in doc.place) if (doc.place[k] === f) delete doc.place[k]; save(doc); }]
        ]));
        head = el('div', { className: 'row folder' }, toggle, iconButton('plus', create.label + ' to folder ' + f, () => create.make(id => put(id, f))), more);
      }
      return dropTo(el('div', {}, head, box), f);
    };
    const loose = items.filter(i => !doc.list.includes(place(i)));
    const rest = dropTo(el('div', { className: 'loose' }, ...loose.map(item)), null);
    rest.style.minHeight = '40px';
    listBox.replaceChildren(...doc.list.map(folder), rest);
    const add = (name, text, click) => { const b = el('button', { type: 'button' }, icon(name), text); b.addEventListener('click', click); return b; };
    foot.replaceChildren(add('plus', create.label, () => create.make()), add('folder', 'Folder', () => addFolder()));
  }
  // groups() = what is in which folder now: [{ name (null = outside folders), keys }]
  return { draw, groups: () => groups };
}

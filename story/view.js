// Story view: Script = files to write in, Dialogues = the tree of what characters say, Voices = how they sound, only in projects with characters
import { createScript } from './script.js';
import { createDialogueEditor } from './editor.js';
import { createVoices } from './voices.js';
import { rowsOf } from '../lib/tables.js';
import { button, el } from './parts.js';

export function createStoryView(root, onHash) {
  root.classList.add('story');
  const tabs = el('div', { className: 'tabs' }), parts = {}, make = { script: ['Script', createScript], dialogues: ['Dialogues', createDialogueEditor], ...(rowsOf('characters').length && { voices: ['Voices', createVoices] }) };
  let now = null;
  function open(id, sub) {
    if (now && now !== id) parts[now].hide();
    now = id;
    parts[id] ??= make[id][1](root, tabs, s => { if (now === id) onHash(id + (s ? '-' + s : '')); }, open);
    tabs.replaceChildren(...Object.entries(make).map(([k, [name]]) => { const b = button(name, () => { if (k !== now) open(k); }); b.setAttribute('aria-pressed', k === now); return b; }));
    parts[id].show(sub);
  }
  return {
    show(sub = '') { const [, id, rest] = sub.match(/^([a-z]+)(?:-(.+))?$/) ?? []; open(id in make ? id : now ?? 'script', rest); },
    hide() { if (now) parts[now].hide(); }
  };
}

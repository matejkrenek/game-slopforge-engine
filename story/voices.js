// Voices of characters: a list, what the chosen voice is like, and a text to hear it. What a voice is: speech/voices.js, whose it is: speech/characters.js
import { createRowEditor } from '../lib/row-editor.js';
import { row as line } from '../lib/library.js';
import { onTable, openTables, rowOf, rowsOf, tableStatus } from '../lib/tables.js';
import { fresh, openSpeech, voiceOf } from '../speech/characters.js';
import { linesOf, openDialogues, dialogueOf, walk } from './dialogues.js';
import { button, createFoot, el } from './parts.js';

const NAMES = ['Adam', 'Beta', 'Cyril', 'Dana', 'Emil', 'Fany', 'Gustav', 'Hana'];   // to try a group with

// A button that says something, and what the model is doing meanwhile. text() and voice() are asked when it is pressed
export function createSayer() {
  const speech = openSpeech(), state = el('span', { className: 'saying', role: 'status' });
  let talk = null, timer = 0;
  function show() {
    clearTimeout(timer);
    const s = speech?.state;
    state.textContent = s === 'loading' ? `Downloading voices ${Math.round(speech.loaded * 100)} %` : s === 'failed' ? 'Voices cannot run in this browser' : talk?.state === 'waiting' ? 'Making it…' : '';
    if (talk && !['over', 'late'].includes(talk.state)) timer = setTimeout(show, 100);
  }
  speech?.onState(show);
  return {
    able: !!speech, state,
    say(text, voice) { if (!speech || !text.trim()) return; speech.load(); talk = speech.say(text, voice, { wait: 600 }); show(); },
    stop() { speech?.stop(); }
  };
}
// Gives a voice to what is under this node of the dialogues, returns the id of its row
export function giveVoice(node) { const r = fresh('v' + Date.now().toString(36), node.name || 'New voice', [node.id]); openTables().save('characters', r); return r.id; }

export function createVoices(root, tabs, onHash) {
  const list = el('div', { className: 'stories' }), foot = createFoot(tableStatus), nav = el('nav', { className: 'lib' }, list, foot.box), title = el('h1'), box = el('div'), test = el('textarea', { rows: 3, placeholder: 'Text to say' }), end = el('div', { className: 'row' });
  const sayer = createSayer(), page = el('main', {}, title, box, el('h2', { textContent: 'Listen' }), test, end);
  let active = false, guest = 0;
  test.setAttribute('aria-label', 'Text to say');
  openDialogues();
  const editor = createRowEditor(box, { redraw: () => draw(), open: (_, id) => open(id) });
  onTable(() => { if (!active) return; if (!editor.refresh()) return open(); draw(); });
  // Everything the character says, to try the voice on
  function lines() { const out = []; for (const id of editor.row.says ?? []) { const n = dialogueOf(id); if (n) walk([n], x => out.push(...linesOf(x.id))); } return out; }
  function other() { const all = lines(); if (all.length) test.value = all[Math.floor(Math.random() * all.length)].replace(/\{\w+\}/g, ''); }
  const say = () => { editor.flush(); const { row } = editor; sayer.say(test.value, voiceOf(row.id, row.group ? NAMES[guest % NAMES.length] : undefined)); };
  function open(id) {
    sayer.stop();
    editor.show('characters', rowOf('characters', id) ? id : undefined);
    other();
    draw();
    if (active) onHash(editor.row.id);
  }
  function draw() {
    const { row } = editor;
    list.replaceChildren(...rowsOf('characters').map(r => line(r.name, r.id === row.id, () => open(r.id))));
    foot.draw();
    title.textContent = row.name;
    const dice = row.group ? button('Another person', () => { guest++; say(); }, 'play') : button('Another voice', () => { row.color = Math.floor(Math.random() * 101); editor.change(); editor.flush(); editor.show('characters', row.id); draw(); say(); });
    end.replaceChildren(button('Say it', say, 'play', { className: 'main', disabled: !sayer.able }), dice, ...(lines().length ? [button('Another line', () => { other(); say(); })] : []), button(editor.original ? 'Restore original' : 'Delete', () => { sayer.stop(); editor.reset(); }, '', { disabled: editor.original && !editor.edited }), sayer.state);
  }
  box.addEventListener('change', say);   // a slider was let go
  addEventListener('pagehide', editor.flush);
  return {
    show(sub) { active = true; nav.prepend(tabs); root.className = 'view story voices'; root.replaceChildren(nav, page); open(sub ?? editor.row?.id); },
    hide() { editor.flush(); sayer.stop(); active = false; }
  };
}

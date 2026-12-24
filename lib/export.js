// The Export view: choose formats and get the game in files. A page cannot make them itself, that is work for export/export.mjs:
// started by `npm start` (tools/serve.mjs) the view runs it right there, anywhere else it leads to the workflow Export of the repository of the game (project.repo)
import { icon } from './library.js';
import { PROJECT } from '../project.js';

// One line for each file in export/formats/, that folder is never published. In the workflow of a game the checkbox has the same name
export const FORMATS = [
  { id: 'web', name: 'Web page', text: 'A .zip for any web server, the game runs in the browser' },
  { id: 'desktop', name: 'App for Windows and Linux', text: 'An installer for Windows and an AppImage for Linux, the game runs without the internet' },
  { id: 'steam', name: 'Steam', text: 'Files for the depots of Steam with the scripts that upload them' },
  { id: 'itch', name: 'itch.io', text: 'A .zip for a game played on its page at itch.io' }
];
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const KEY = 'export-formats';

export function createExportView(root) {
  let chosen = new Set(['web', 'desktop']), busy = false, asked = null;
  try { const kept = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(kept)) chosen = new Set(kept.filter(id => FORMATS.some(f => f.id === id))); } catch {}

  const boxes = FORMATS.map(f => {
    const box = el('input', { type: 'checkbox', checked: chosen.has(f.id) }), note = el('small');
    box.addEventListener('change', () => { if (box.checked) chosen.add(f.id); else chosen.delete(f.id); try { localStorage.setItem(KEY, JSON.stringify([...chosen])); } catch {} draw(); });
    return { ...f, box, note, row: el('label', {}, box, el('span', {}, el('b', { textContent: f.name }), f.text, note)) };
  });
  const list = el('div', { className: 'ex-list' }, ...boxes.map(b => b.row)), how = el('div', { className: 'ex-how' }), log = el('pre', { hidden: true }), made = el('div', { className: 'ex-made' });
  log.setAttribute('role', 'log');
  root.append(el('div', { className: 'ex-page' }, el('h2', { textContent: 'Export ' + document.title }), list, how, made, log));
  const names = () => boxes.filter(b => chosen.has(b.id)).map(b => b.name).join(', ');

  // What the local server can do, null anywhere else
  const server = () => asked ??= !['localhost', '127.0.0.1'].includes(location.hostname) ? Promise.resolve(null) : fetch('/export-api').then(r => r.ok ? r.json() : null).catch(() => null);
  async function draw() {
    const here = await server();
    for (const b of boxes) { const lacks = here?.lacks[b.id] ?? ''; b.note.textContent = lacks && 'Not ready: ' + lacks; b.box.disabled = busy || !!lacks; }
    const ready = boxes.some(b => chosen.has(b.id) && !b.box.disabled);
    if (here?.error && PROJECT.repo) how.replaceChildren(el('p', { textContent: 'Not ready: ' + here.error }));
    else if (here && !here.error) {
      const go = el('button', { type: 'button', className: 'main', disabled: busy || !ready }, icon('down'), busy ? 'Exporting…' : 'Export');
      go.addEventListener('click', run);
      how.replaceChildren(go);
    } else if (PROJECT.repo) {
      const url = `https://github.com/${PROJECT.repo}/actions/workflows/export.yml`;
      how.replaceChildren(
        el('a', { className: 'main', href: url, target: '_blank', rel: 'noopener' }, icon('down'), 'Export on GitHub'),
        el('ol', {},
          el('li', {}, 'Press ', el('b', { textContent: 'Run workflow' }), ' and tick: ', el('b', { textContent: names() || 'at least one format' })),
          el('li', {}, 'Wait a few minutes until the new run at the top of the list is green, then open it'),
          el('li', {}, 'The files are at the bottom of its page, under ', el('b', { textContent: 'Artifacts' }))));
    } else how.replaceChildren(el('p', { textContent: 'Games are exported from their own page, where this view is too. From a folder of a game it is done by the command:' }), el('code', { textContent: `node engine/export/export.mjs . ${[...chosen].join(' ')}` }));
  }
  async function run() {
    busy = true;
    draw();
    made.replaceChildren();
    log.textContent = '';
    log.hidden = false;
    try {
      const r = await fetch('/export-api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ formats: boxes.filter(b => chosen.has(b.id) && !b.box.disabled).map(b => b.id) }) });
      if (!r.ok) throw new Error(await r.text());
      const text = r.body.pipeThrough(new TextDecoderStream()).getReader();
      for (let part; !(part = await text.read()).done;) { log.textContent += part.value; log.scrollTop = log.scrollHeight; }
      const { files, failed } = await fetch('/export-api/result').then(r => r.json());
      made.replaceChildren(el('h2', { textContent: failed ? 'Something failed, see below' : 'Done' }),
        ...files.map(f => f.folder ? el('p', {}, icon('folder'), f.path) : el('a', { href: '/' + f.path.split('/').map(encodeURIComponent).join('/'), download: '' }, icon('down'), f.path.split('/').pop(), el('small', { textContent: ` ${(f.size / 2 ** 20).toFixed(1)} MB` }))));
    } catch (e) { console.error(e); made.replaceChildren(el('h2', { textContent: 'Not exported: ' + e.message })); }
    busy = false;
    draw();
  }
  return { show: draw, hide() {} };
}

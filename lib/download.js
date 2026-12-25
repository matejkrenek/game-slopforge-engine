// Files made in the page: a Download button with a menu, ZIP, names. Saving goes through the artifact capability `downloads`, or the browser itself when run locally
import { icon, showMenu } from './library.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
// What the artifact may save. Others, such as WAV, have to be in a ZIP
let saver = null;
const local = { async save({ filename, data }) { const a = el('a', { href: URL.createObjectURL(data), download: filename }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); } };
const open = () => saver ??= window.claude?.use ? window.claude.use('downloads').catch(() => null) : Promise.resolve(local);

// Saves a file at once, for a game with a menu of its own. Call it from a click or a key. canSave() = false: this page may not, 'declined' = the player said no
export const canSave = () => open().then(d => !!d);
export async function saveFile(filename, data) {
  try { await (await open()).save({ filename, data }); return 'saved'; } catch (e) { if (e?.code === 'declined') return 'declined'; throw e; }
}

export const project = () => document.title || 'Slopforge';
const plain = s => String(s).replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim() || 'Untitled';
export const fileName = (...words) => words.map(plain).join(' ').normalize('NFD').replace(/[^\w ]/g, '').trim().replace(/ +/g, '-').toLowerCase() || 'file';
// Lets the page redraw during long work. Not a timer: those nearly stop in a tab that is not in front
const { port1, port2 } = new MessageChannel(), waiting = [];
port1.onmessage = () => waiting.shift()?.();
export const breathe = () => new Promise(r => { waiting.push(r); port2.postMessage(0); });
export const pngOf = canvas => new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('The picture is too large')), 'image/png'));

// A row with the button at the end of `box`. items() returns the menu: headings and [name, job], see entry()
export function createDownload(box, items) {
  const b = el('button', { type: 'button' }, icon('down'), 'Download'), state = el('span'), foot = el('div', { className: 'foot download', hidden: true }, b, state);
  let ready = false, busy = false;
  state.setAttribute('role', 'status');
  box.append(foot);
  open().then(d => { ready = !!d; foot.hidden = !ready; });
  b.addEventListener('click', () => showMenu(b, items()));
  // job(say) resolves to [name of the file, Blob], say(text) reports progress
  async function run(job) {
    if (busy) return;
    busy = b.disabled = true;
    const say = t => { state.textContent = t; };
    say('Preparing…');
    try {
      const [filename, data] = await job(say);
      say('Saving…');
      await (await open()).save({ filename, data });
      say('');
    } catch (e) {
      if (e?.code === 'declined') say('');
      else { console.error(e); say('Not downloaded'); }
    }
    busy = b.disabled = false;
  }
  // An item for this menu or any other, nothing where files cannot be saved
  const entry = (name, job) => ready && [name, () => run(job)];
  return { entry, hide(on) { foot.hidden = on || !ready; } };
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? n >>> 1 ^ 0xedb88320 : n >>> 1; return n; });
function crc(bytes) { let c = -1; for (let i = 0; i < bytes.length; i++) c = c >>> 8 ^ TABLE[(c ^ bytes[i]) & 255]; return ~c >>> 0; }
// files: [[path, Blob]], paths are cleaned and made unique. Pictures and MP3 are compressed already, so they are only stored
export async function zip(files) {
  const parts = [], list = [], used = new Set(), now = new Date();
  const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, date = now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate();
  let at = 0;
  for (const [path, blob] of files) {
    const [, stem, ext] = path.split('/').map(plain).join('/').match(/^(.*?)(\.\w+)?$/);
    let name = stem + (ext ?? '');
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${stem} ${i}${ext ?? ''}`;
    used.add(name.toLowerCase());
    const title = new TextEncoder().encode(name), sum = crc(new Uint8Array(await blob.arrayBuffer()));
    // The same fields are in front of the file and in the list at the end. 0x800 = the name is UTF-8
    const head = (sign, n, more) => { const v = new DataView(new ArrayBuffer(n)), o = n === 46 ? 6 : 4; v.setUint32(0, sign, true); if (more) v.setUint16(4, 20, true); [20, 0x800, 0, time, date].forEach((x, i) => v.setUint16(o + i * 2, x, true)); [sum, blob.size, blob.size].forEach((x, i) => v.setUint32(o + 10 + i * 4, x, true)); v.setUint16(o + 22, title.length, true); if (more) v.setUint32(42, at, true); return v; };
    parts.push(head(0x04034b50, 30), title, blob);
    list.push(head(0x02014b50, 46, true), title);
    at += 30 + title.length + blob.size;
  }
  const end = new DataView(new ArrayBuffer(22)), n = list.length / 2;
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, n, true); end.setUint16(10, n, true); end.setUint32(12, list.reduce((s, x) => s + x.byteLength, 0), true); end.setUint32(16, at, true);
  return new Blob([...parts, ...list, end], { type: 'application/zip' });
}

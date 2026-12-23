// Sprites view: sprites and particle effects of a 2D game. List on the left, drawing board or a live effect in the middle, properties on the right
import { createDownload, fileName, pngOf, project, zip } from '../lib/download.js';
import { createFolders, showMenu } from '../lib/library.js';
import { TABLES, onTable, tableStatus } from '../lib/tables.js';
import { drawSheet, enlarged } from '../lib/sheet.js';
import { PROJECT } from '../project.js';
import { canvasOf } from '../ui/pixels.js';
import { artFolders, artStatus, openArt } from './art.js';
import { createEffects } from '../sound/effects.js';
import { createFx } from './fx.js';
import { createCamera } from './camera.js';
import { createGenerated } from './generated.js';
import { createGraphics } from './graphics.js';
import { BUILDING, cellsOf, isBlock } from './building.js';
import { KINDS, MARKS, middleOf } from './modular.js';
import { PART, SHAPES, allEffects, createParticles, defaultEffect, effectOf } from './particles.js';
import { mainOf, recolor } from './recolor.js';
import { CODE, allSprites, defaultSprite, drawFrame, frameCount, loadSprites, picture, spriteOf } from './sprites.js';

const HTML = `
<nav class="lib" id="p-lib" aria-label="Sprites and effects"><div class="tabs"><button id="p-tab-sprites" type="button">Sprites</button><button id="p-tab-effects" type="button">Effects</button></div><div id="p-list" class="stories"></div><div id="p-add" class="foot"></div></nav>
<main id="p-main"><div class="ik-tools" id="p-tools"></div>
  <div class="ik-board" id="p-board"><canvas aria-label="Drawing board"></canvas></div><div class="ik-colors" id="p-colors"></div>
  <div id="p-stage"></div><div id="p-made" hidden></div><div id="p-strip"></div></main>
<aside class="side" aria-label="Properties"><div class="head"><input id="p-name" type="text" maxlength="40" aria-label="Name"></div><canvas id="p-show" width="260" height="130"></canvas><div id="p-props"></div><div id="p-values" hidden></div><div id="p-foot" class="foot"></div></aside>`;
const TOOLS = [['pen', 'Pencil', 'B'], ['rub', 'Eraser', 'E'], ['fill', 'Fill', 'G'], ['pick', 'Eyedropper', 'I'], ['move', 'Move', 'M']], SPOT = ['spot', 'Points', 'P'], MAIN = ['#3fdc78', '#35c9d6', '#3f7ddc', '#8a5cf0', '#e05aa8', '#e04848', '#f08a35', '#f0cc3f'], MAX = 128, EMPTY = '.';
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const button = (text, click, props) => { const b = el('button', { type: 'button', textContent: text, ...props }); b.addEventListener('click', click); return b; };
const newId = k => k + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

// Any sprite as one that can be drawn by hand: frames as text, one character per pixel
function toEdit(s) {
  const n = frameCount(s), shots = Array.from({ length: n }, (_, f) => drawFrame(s, f)), w = shots[0].width, h = shots[0].height;
  const data = shots.map(c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data);
  for (let step = 1; ; step *= 2) {   // too many colours: similar ones are joined
    const colors = [], known = new Map(), near = v => Math.min(255, Math.round(v / step) * step).toString(16).padStart(2, '0');
    const frames = data.map(d => { let t = ''; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 100) { t += EMPTY; continue; } const c = '#' + near(d[i]) + near(d[i + 1]) + near(d[i + 2]); if (!known.has(c)) { known.set(c, colors.length); colors.push(c); } t += CODE[known.get(c)] ?? '?'; } return t; });
    if (colors.length <= 48) { const { turns, outline, points, once, icon, soft, folder, main, drawn, part, joint, sockets, marks, cells, ports, sound, vol } = s; return JSON.parse(JSON.stringify({ kind: 'sprite', id: s.id, name: s.name ?? s.id, w, h, fps: s.fps ?? 8, frames, colors, turns, outline, points, once, icon, soft, folder, main, drawn, part, joint, sockets, marks, cells, ports, sound, vol })); }
  }
}

export function createSpritesView(root, onHash) {
  root.innerHTML = HTML;
  const $ = id => root.querySelector('#p-' + id), board = $('board').firstChild, g = board.getContext('2d');
  let tab = 'sprites', cur = null, frame = 0, tool = 'pen', color = '#ffffff', undo = [], timer = null, active = false, drag = null, hover = null, mirror = false, clock = 0, last = 0, part = 0, live = null, wait = 0, steady = false, raf = 0, spot = 'joint', ear = null, loud = true;
  const hear = () => { if (!ear) { ear = createEffects({ gap: 0 }); ear.mute(!loud); } return ear; };
  const store = openArt(() => { if (!active) return; if (cur && !timer && !drag) { const now = source(cur.id); if (!now) return open(first()); if (tab === 'effects' && JSON.stringify(now) !== JSON.stringify(cur)) { cur = structuredClone(now); part = Math.min(part, cur.parts.length - 1); panel(); } else if (now.kind === 'sprite' && JSON.stringify(now) !== JSON.stringify(cur)) { cur = toEdit(now); frame = Math.min(frame, cur.frames.length - 1); panel(); paint(); } } list(); state(); });
  const source = id => tab === 'sprites' ? spriteOf(id) : effectOf(id), base = id => tab === 'sprites' ? defaultSprite(id) : defaultEffect(id);
  const all = () => tab === 'sprites' ? allSprites().filter(s => !s.hidden) : allEffects(), first = () => all()[0]?.id;

  // A generated sprite has values instead of a drawing. gen = the open one, then cur is empty
  let gen = null;
  const values = createGenerated($('made'), $('values'), { changed: () => { list(); state(); }, open: (table, row) => open(table + '-' + (row ?? '')) });
  onTable(() => { if (!active) return; if (gen && !values.refresh()) return open(first()); list(); state(); });
  const openId = () => cur?.id ?? gen;
  function copyRow() { values.add(values.table.id, values.row, values.row.name + ' 2'); $('name').select(); }

  // --- Saving
  const flush = () => { values.flush(); if (!timer) return; clearTimeout(timer); timer = null; store[tab].save(cur); };
  const later = () => { clearTimeout(timer); timer = setTimeout(flush, 400); };
  const mark = () => { undo.push(JSON.stringify(cur)); if (undo.length > 80) undo.shift(); };
  const change = fn => { mark(); fn(); later(); panel(); paint(); };
  function back() { if (!undo.length) return; cur = JSON.parse(undo.pop()); if (tab === 'sprites' && !placeOf(spot)) spot = 'joint'; if (tab === 'sprites') frame = Math.min(frame, cur.frames.length - 1); else part = Math.min(part, cur.parts.length - 1); later(); panel(); paint(); }
  function open(id) {
    flush();
    const s = source(id) ?? source(first());
    undo = []; frame = part = 0; hover = null; spot = 'joint';
    if (tool === 'spot') tool = 'pen';
    gen = tab === 'sprites' && s?.table ? s.id : null;
    if (gen) values.show(s.table, s.row);
    cur = !s || gen ? null : tab === 'sprites' ? toEdit(s) : structuredClone(s);
    if (cur && tab === 'sprites') color = cur.colors[0] ?? color;
    live?.particles.clear(); live?.fx.clear(); wait = 0; steady = tab === 'effects' && !!cur?.lasting;
    list(); tools(); panel(); paint();
    if (openId() && active) onHash(tab + '-' + openId());
  }
  function add(copy, place, kind) {
    flush();
    const id = newId(tab === 'sprites' ? 'sp' : 'ef'), as = kind && { part: kind, name: 'New ' + KINDS[kind].toLowerCase(), folder: all().find(s => s.part === kind)?.folder, w: 17, h: 17, frames: [EMPTY.repeat(289)], joint: [8, 8] }, blank = tab === 'sprites' ? { kind: 'sprite', name: 'New sprite', w: 16, h: 16, fps: 8, frames: [EMPTY.repeat(256)], colors: ['#ffffff'], turns: 0, outline: true, ...as } : { kind: 'effect', name: 'New effect', parts: [{ ...PART }] };
    store[tab].save({ ...(copy ? { ...structuredClone(copy), name: (copy.name ?? copy.id) + ' 2' } : blank), kind: tab === 'sprites' ? 'sprite' : 'effect', id });
    place?.(id);
    open(id);
    $('name').select();
  }
  function reset() { clearTimeout(timer); timer = null; const id = cur.id; store[tab].remove(id); open(base(id) ? id : first()); }

  // --- Lists and tools
  const folders = createFolders({ save: d => store[tab].save(d), redraw: () => list(), box: $('list'), foot: $('add'), folderMore: (f, keys) => tab === 'sprites' ? [asSheet('Download as one picture', f, () => [{ name: f, keys }]), asZip('Download PNG in a ZIP', f, () => [{ name: f, keys }])] : [] });
  // --- Files. The sprite being drawn is taken as it is on the board
  const shot = (id, f = 0) => picture({ ...(id === cur?.id ? cur : spriteOf(id)), turns: 0 }, f), nameOf = id => (id === cur?.id ? cur : spriteOf(id)).name ?? id;
  const asPng = (name, id) => downloads.entry(name, async () => {
    await loadSprites();
    const all = Array.from({ length: frameCount(id === cur?.id ? cur : spriteOf(id)) }, (_, f) => shot(id, f)), strip = canvasOf(all[0].width * all.length, all[0].height);   // frames side by side
    all.forEach((c, i) => strip.getContext('2d').drawImage(c, i * c.width, 0));
    return [fileName(nameOf(id)) + '.png', await pngOf(enlarged(strip))];
  });
  const made = async whole => (whole && await PROJECT.showcase?.()) || [];
  const asSheet = (name, title, groups, whole) => downloads.entry(name, async () => {
    await loadSprites();
    const list = groups().map(g => ({ name: g.name ?? 'Other', big: !whole, items: g.keys.map(id => ({ name: nameOf(id), canvas: shot(id) })) }));
    return [fileName(project(), title) + '.png', await pngOf(await drawSheet(project(), [...(await made(whole)).map(g => ({ ...g, big: true })), ...list]))];
  });
  const asZip = (name, title, groups, whole) => downloads.entry(name, async () => {
    await loadSprites();
    const files = [];
    for (const g of await made(whole)) for (const i of g.items) files.push([`${g.name}/${i.name}.png`, await pngOf(enlarged(i.canvas))]);
    for (const g of groups()) for (const id of g.keys) { const n = frameCount(id === cur?.id ? cur : spriteOf(id)); for (let f = 0; f < n; f++) files.push([`${g.name ?? 'Other'}/${nameOf(id)}${n > 1 ? ' ' + (f + 1) : ''}.png`, await pngOf(enlarged(shot(id, f)))]); }
    return [fileName(project(), title) + '.zip', await zip(files)];
  });
  const downloads = createDownload($('lib'), () => {
    const groups = folders.groups(), mine = groups.find(g => g.keys.includes(openId())), f = mine?.name;
    return [...(openId() ? ['This sprite', asPng(`${nameOf(openId())}, PNG`, openId())] : []), ...(f ? ['Folder ' + f, asSheet('One picture', f, () => [mine]), asZip('PNG in a ZIP', f, () => [mine])] : []), 'Everything', asSheet('One large picture', 'sprites', () => groups, true), asZip('All PNG in a ZIP', 'sprites', () => groups, true)];
  });
  function list() {
    for (const t of ['sprites', 'effects']) $('tab-' + t).setAttribute('aria-pressed', t === tab);
    downloads.hide(tab !== 'sprites');
    const base = {};
    for (const s of all()) if (s.folder) (base[s.folder] ??= []).push(s.id);
    folders.draw({ id: tab, folders: { [tab]: base } }, tab, artFolders[tab], all().map(s => ({ key: s.id, name: (s.id === cur?.id ? cur.name : s.id === gen ? values.row.name : s.name) ?? s.id, folder: s.folder, on: s.id === openId(), open: () => open(s.id), more: [s.table && ['Duplicate', () => { open(s.id); copyRow(); }], [s.table ? 'Copy as a drawing' : 'Duplicate', () => add(s.id === cur?.id ? cur : tab === 'sprites' ? toEdit(s) : s)], tab === 'sprites' && asPng('Download PNG', s.id)] })),
      { label: 'New', make: place => { const sprites = tab === 'sprites', kinds = sprites ? Object.entries(KINDS) : [], made = sprites ? TABLES.filter(t => t.folder) : []; if (kinds.length || made.length) showMenu($('add'), [['Picture', () => add(null, place)], ...(made.length ? ['Generated', ...made.map(t => [t.one, () => { const id = t.id + '-' + values.add(t.id); place?.(id); $('name').select(); }])] : []), ...(kinds.length ? ['Part', ...kinds.map(([k, name]) => [name, () => add(null, place, k)])] : [])]); else add(null, place); } });
  }
  function tools() {
    const sprites = tab === 'sprites', mk = (name, on, click, title = name) => { const b = button(name, click, { title }); b.setAttribute('aria-pressed', on); return b; };
    $('board').hidden = $('colors').hidden = $('strip').hidden = $('show').hidden = !sprites || !!gen;
    $('made').hidden = $('values').hidden = !gen;
    $('tools').hidden = $('props').hidden = !!gen;
    $('stage').hidden = sprites || !cur;
    $('tools').replaceChildren(...(sprites ? [...[...TOOLS, ...(cur?.part ? [SPOT] : [])].map(([id, name, key]) => mk(name, id === tool, () => { tool = id; tools(); }, `${name} (${key})`)), mk('Mirror', mirror, () => { mirror = !mirror; tools(); }, 'Draws on both halves')]
      : [mk('Burst', !steady, () => { steady = false; wait = 0; tools(); }), mk('Lasting', steady, () => { steady = true; tools(); }), mk('Sound', loud, () => { loud = !loud; hear().mute(!loud); tools(); }, 'Plays the sound with the effect')]), button('Undo', back, { title: 'Undo (Ctrl+Z)' }));
  }

  // --- Drawing board
  const charOf = c => { let i = cur.colors.indexOf(c); if (i < 0) { if (cur.colors.length >= CODE.length) return CODE[0]; i = cur.colors.push(c) - 1; } return CODE[i]; };
  function put(x, y, ch) {
    if (x < 0 || y < 0 || x >= cur.w || y >= cur.h) return;
    const i = y * cur.w + x, f = cur.frames[frame];
    if (f[i] !== ch) cur.frames[frame] = f.slice(0, i) + ch + f.slice(i + 1);
  }
  const dot = (x, y, ch) => { put(x, y, ch); if (mirror) { if (cur.part) put(cur.w - 1 - x, y, ch); else put(x, cur.h - 1 - y, ch); } };   // parts are drawn nose up
  function flood(x, y, ch) {
    const from = cur.frames[frame][y * cur.w + x], a = [...cur.frames[frame]], stack = [[x, y]];
    if (from === ch) return;
    while (stack.length) { const [u, v] = stack.pop(); if (u < 0 || v < 0 || u >= cur.w || v >= cur.h || a[v * cur.w + u] !== from) continue; a[v * cur.w + u] = ch; stack.push([u + 1, v], [u - 1, v], [u, v + 1], [u, v - 1]); }
    cur.frames[frame] = a.join('');
  }
  const shifted = (f, dx, dy) => Array.from({ length: cur.h }, (_, y) => Array.from({ length: cur.w }, (_, x) => f[(y - dy) * cur.w + x - dx] !== undefined && x - dx >= 0 && x - dx < cur.w && y - dy >= 0 ? f[(y - dy) * cur.w + x - dx] : EMPTY).join('')).join('');
  function paint() {
    if (tab !== 'sprites' || !cur || root.hidden) return;
    const box = $('board'), dpr = Math.min(devicePixelRatio || 1, 2), k = Math.max(2, Math.floor(Math.min((box.clientWidth - 24) / cur.w, (box.clientHeight - 24) / cur.h) * dpr)), w = cur.w * k, h = cur.h * k;
    if (board.width !== w || board.height !== h) { board.width = w; board.height = h; board.style.width = w / dpr + 'px'; board.style.height = h / dpr + 'px'; }
    const f = cur.frames[frame], was = frame && cur.frames[frame - 1];
    for (let y = 0; y < cur.h; y++) for (let x = 0; x < cur.w; x++) {
      const i = y * cur.w + x, c = cur.colors[CODE.indexOf(f[i])];
      g.fillStyle = c ?? ((x + y) % 2 ? '#4b4b4b' : '#545454');
      g.fillRect(x * k, y * k, k, k);
      if (!c && was && was[i] !== EMPTY) { g.fillStyle = '#ffffff1c'; g.fillRect(x * k, y * k, k, k); }   // the previous frame shines through
    }
    if (cur.part) spots(k);
    if (hover && tool !== 'move' && tool !== 'spot') { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(hover[0] * k + 1, hover[1] * k + 1, k - 2, k - 2); }
    colors(); strip();
  }
  // --- Places on a part: its joint, sockets for other parts and marks
  const placeOf = key => key === 'joint' ? cur.joint ??= middleOf(cur) : (key[0] === 's' ? cur.sockets : cur.marks)?.[+key.slice(1)]?.at;
  const places = () => [...(isBlock(cur) ? [] : ['joint']), ...(cur.sockets ?? []).map((_, i) => 's' + i), ...(cur.marks ?? []).map((_, i) => 'm' + i)];
  function spots(k) {
    const put = ([x, y], key, ghost) => {
      const u = (x + 0.5) * k, v = (y + 0.5) * k, r = Math.max(5, k * 0.6);
      g.globalAlpha = ghost ? 0.45 : 1;
      for (const [color, width] of [['#000', 5], [key === spot ? '#fff' : key === 'joint' ? '#ffd24a' : key[0] === 's' ? '#6ad4ff' : '#ff8a4a', 2]]) {
        g.strokeStyle = color; g.lineWidth = width; g.beginPath();
        if (key === 'joint') { g.moveTo(u - r, v); g.lineTo(u + r, v); g.moveTo(u, v - r); g.lineTo(u, v + r); }
        else if (key[0] === 's') g.arc(u, v, r, 0, 7);
        else { g.moveTo(u, v - r); g.lineTo(u + r, v + r); g.lineTo(u - r, v + r); g.closePath(); }
        g.stroke();
      }
      g.globalAlpha = 1;
    };
    for (const key of places()) { const at = placeOf(key); if (cur.sockets?.[key.slice(1)]?.both && key[0] === 's') put([cur.w - 1 - at[0], at[1]], key, true); put(at, key); }
  }
  function colors() {
    const sign = cur.id + cur.colors + color, box = $('colors');
    if (box.sign === sign) return;
    box.sign = sign;
    const own = el('input', { type: 'color', value: color, title: 'New colour' }), swap = el('input', { type: 'color', value: color, title: 'Change this colour everywhere' });
    own.setAttribute('aria-label', 'New colour');
    swap.setAttribute('aria-label', 'Change this colour everywhere');
    own.addEventListener('change', () => { color = own.value; if (tool !== 'fill') tool = 'pen'; tools(); colors(); });
    swap.addEventListener('change', () => { const i = cur.colors.indexOf(color); if (i >= 0) change(() => { cur.colors[i] = color = swap.value; }); });
    box.replaceChildren(own, ...cur.colors.map(c => { const b = button('', () => { color = c; if (tool !== 'fill') tool = 'pen'; tools(); colors(); }, { title: c }); b.style.background = c; b.setAttribute('aria-label', 'Colour ' + c); b.setAttribute('aria-pressed', c === color); return b; }), el('label', { className: 'p-swap' }, 'Recolour ', swap));
  }
  function strip() {
    const n = cur.frames.length;
    $('strip').replaceChildren(...cur.frames.map((_, f) => {
      const c = canvasOf(cur.w, cur.h), b = button('', () => { frame = f; paint(); }, { title: 'Frame ' + (f + 1) });
      c.getContext('2d').drawImage(drawFrame(cur, f), 0, 0);
      const k = Math.max(1, Math.floor(40 / Math.max(cur.w, cur.h)));
      c.style.width = Math.min(48, cur.w * k) + 'px';
      b.append(c, String(f + 1));
      b.setAttribute('aria-pressed', f === frame);
      return b;
    }), button('Add frame', () => change(() => { cur.frames.splice(frame + 1, 0, cur.frames[frame]); frame++; }), { disabled: n >= 24 }), button('Delete frame', () => change(() => { cur.frames.splice(frame, 1); frame = Math.max(0, frame - 1); }), { disabled: n < 2 }));
  }
  const cellAt = e => { const b = board.getBoundingClientRect(); return [Math.floor((e.clientX - b.left) / b.width * cur.w), Math.floor((e.clientY - b.top) / b.height * cur.h)]; };
  board.addEventListener('pointerdown', e => {
    if (e.button || !cur) return;
    e.preventDefault();
    const [x, y] = cellAt(e), c = cur.colors[CODE.indexOf(cur.frames[frame][y * cur.w + x])];
    if (tool === 'pick') { if (c) { color = c; tool = 'pen'; tools(); colors(); } return; }
    mark();
    board.setPointerCapture(e.pointerId);
    if (tool === 'spot') {   // takes the nearest one, or moves the chosen one here
      const near = places().map(key => [key, Math.hypot(placeOf(key)[0] - x, placeOf(key)[1] - y)]).sort((a, b) => a[1] - b[1])[0];
      if (!near) return;
      if (near[1] < 1.6) spot = near[0]; else placeOf(spot).splice(0, 2, Math.max(0, Math.min(cur.w - 1, x)), Math.max(0, Math.min(cur.h - 1, y)));
      drag = { spot };
      panel(); return paint();
    }
    drag = { x, y, frame: cur.frames[frame] };
    if (tool === 'fill') flood(x, y, charOf(color)); else if (tool !== 'move') dot(x, y, tool === 'rub' ? EMPTY : charOf(color));
    paint();
  });
  board.addEventListener('pointermove', e => {
    if (!cur) return;
    const [x, y] = hover = cellAt(e);
    if (drag?.spot) placeOf(spot).splice(0, 2, Math.max(0, Math.min(cur.w - 1, x)), Math.max(0, Math.min(cur.h - 1, y)));
    else if (drag && tool === 'move') cur.frames[frame] = shifted(drag.frame, x - drag.x, y - drag.y);
    else if (drag && tool !== 'fill') {   // a stroke without gaps even when moving fast
      const n = Math.max(Math.abs(x - drag.x), Math.abs(y - drag.y), 1), ch = tool === 'rub' ? EMPTY : charOf(color);
      for (let i = 0; i <= n; i++) dot(Math.round(drag.x + (x - drag.x) * i / n), Math.round(drag.y + (y - drag.y) * i / n), ch);
      drag.x = x; drag.y = y;
    }
    paint();
  });
  for (const t of ['pointerup', 'pointercancel']) board.addEventListener(t, () => { if (drag) { drag = null; later(); panel(); } });
  board.addEventListener('pointerleave', () => { if (!drag) { hover = null; paint(); } });

  // --- Properties
  function slider(name, value, min, max, step, set) {
    const i = el('input', { type: 'range', min, max, step, value }), t = el('input', { type: 'text', value: +(+value).toFixed(3) });
    t.setAttribute('aria-label', name);
    let held = false;
    const go = v => { if (!held) { mark(); held = true; } set(v); t.value = +v.toFixed(3); later(); paint(); };
    i.addEventListener('input', () => go(+i.value));
    i.addEventListener('change', () => { held = false; });
    t.addEventListener('change', () => { const v = parseFloat(t.value.replace(',', '.')); if (Number.isFinite(v)) { go(v); i.value = v; held = false; } else t.value = i.value; });
    return el('div', { className: 'slider' }, el('label', {}, name, i), t);
  }
  const select = (name, options, value, set) => { const s = el('select', { className: 'on' }, ...options.map(([v, t]) => new Option(t, v))); s.value = value; s.addEventListener('change', () => change(() => set(s.value))); return el('label', { className: 'slot' }, name, s); };
  function sized(w, h) {   // the drawing stays in the middle
    const dx = Math.floor((w - cur.w) / 2), dy = Math.floor((h - cur.h) / 2);
    cur.frames = cur.frames.map(f => Array.from({ length: w * h }, (_, i) => { const x = i % w - dx, y = Math.floor(i / w) - dy; return x >= 0 && y >= 0 && x < cur.w && y < cur.h ? f[y * cur.w + x] : EMPTY; }).join(''));
    if (cur.part) for (const key of places()) { const at = placeOf(key); at[0] = Math.max(0, Math.min(w - 1, at[0] + dx)); at[1] = Math.max(0, Math.min(h - 1, at[1] + dy)); }
    cur.w = w; cur.h = h;
  }
  // The sound that belongs to an effect or an animation
  function soundPart() {
    const all = hear().folders(), pick = el('select', { className: 'on' }, new Option('None', ''), ...all.map(([name, list]) => el('optgroup', { label: name }, ...list.map(([id, n]) => new Option(n, id)))));
    if (cur.sound && !all.some(([, list]) => list.some(([id]) => id === cur.sound))) pick.append(new Option(cur.sound, cur.sound));
    pick.value = cur.sound ?? '';
    pick.addEventListener('change', () => { change(() => { cur.sound = pick.value; }); if (tab === 'sprites') listen(); });
    const listen = () => { if (cur.sound) hear().play(cur.sound, { vol: cur.vol ?? 1 }); };
    return [el('h2', { textContent: 'Sound' }), el('label', { className: 'slot' }, 'Plays', pick), ...(cur.sound ? [slider('Volume', cur.vol ?? 1, 0, 1.5, 0.05, v => { cur.vol = v; }), el('div', { className: 'presets' }, ...(tab === 'sprites' ? [button('Play', listen)] : []), button('Edit sound', () => { location.hash = '#sounds-' + cur.sound; }))] : [])];
  }
  // The whole drawing follows its main colour
  function mainColor() {
    const text = cur.frames.join(''), weights = cur.colors.map((_, i) => text.split(CODE[i]).length), main = mainOf(cur.colors, weights, cur.main);
    if (!main) return [];
    const set = to => { if (to !== main) change(() => {
      const i = cur.colors.indexOf(color), was = cur.drawn, same = was && String(recolor(was.colors, was.main, main).colors) === String(cur.colors);   // always from the colours it was drawn in, so that trying them out loses nothing
      if (!same) cur.drawn = { colors: [...cur.colors], main };
      Object.assign(cur, to === cur.drawn.main ? structuredClone(cur.drawn) : recolor(cur.drawn.colors, cur.drawn.main, to));
      if (i >= 0) color = cur.colors[i];
    }); };
    const own = el('input', { type: 'color', value: main, title: 'Any colour' });
    own.setAttribute('aria-label', 'Main colour');
    own.addEventListener('change', () => set(own.value));
    return [el('h2', { textContent: 'Main colour' }), el('div', { className: 'presets p-hues' }, own, ...MAIN.map(c => { const b = button('', () => set(c), { title: c }); b.style.background = c; b.setAttribute('aria-label', 'Main colour ' + c); b.setAttribute('aria-pressed', c === main); return b; }))];
  }
  const state = () => { const s = $('foot').querySelector('span'); if (!s) return; if (gen) { s.textContent = tableStatus(); s.previousSibling.disabled = values.original && !values.edited; return; } s.textContent = artStatus(); s.previousSibling.disabled = !!base(cur.id) && !timer && source(cur.id) === base(cur.id); };
  function panel() {
    $('name').disabled = !cur && !gen;
    if (gen) { if (document.activeElement !== $('name')) $('name').value = values.row.name; $('foot').replaceChildren(button(values.original ? 'Restore original' : 'Delete', values.reset), el('span')); return state(); }
    if (!cur) { $('name').value = ''; $('props').replaceChildren(); return $('foot').replaceChildren(); }
    if (document.activeElement !== $('name')) $('name').value = cur.name ?? cur.id;
    $('foot').replaceChildren(button(base(cur.id) ? 'Restore original' : 'Delete', reset), el('span'));
    state();
    if (tab === 'sprites') {
      const size = (name, k) => { const i = el('input', { type: 'number', min: 1, max: MAX, value: cur[k] }); i.addEventListener('change', () => { const v = Math.max(1, Math.min(MAX, Math.round(+i.value) || cur[k])); change(() => k === 'w' ? sized(v, cur.h) : sized(cur.w, v)); }); return el('label', { className: 'slot' }, name, i); };
      $('props').replaceChildren(size('Width', 'w'), size('Height', 'h'),
        ...(cur.part ? [] : [select('Turning', [[0, 'By the graphics card'], [8, '8 pictures'], [16, '16 pictures'], [24, '24 pictures'], [32, '32 pictures'], [64, '64 pictures']], cur.turns ?? 0, v => { cur.turns = +v; })]),
        select('Outline', [['', 'None'], ['1', 'Dark']], cur.outline ? '1' : '', v => { cur.outline = v ? (cur.outline || true) : false; }),
        ...(cur.frames.length > 1 ? [slider('Frames per second', cur.fps, 1, 30, 1, v => { cur.fps = v; }), select('Animation', [['', 'Repeats'], ['1', 'Stops at the end']], cur.once ? '1' : '', v => { cur.once = !!v; }), ...soundPart()] : []), ...mainColor(), ...(Object.keys(KINDS).length ? asPart() : []));
      return;
    }
    const p = { ...PART, ...cur.parts[part] }, set = (k, v) => { cur.parts[part] = { ...cur.parts[part], [k]: v }; }, pair = (name, k, max, step) => ['from', 'to'].map((w, i) => slider(`${name} ${k === 'size' || k === 'alpha' ? ['at start', 'at end'][i] : w}`, p[k][i], 0, max, step, v => { const a = [...({ ...PART, ...cur.parts[part] })[k]]; a[i] = v; set(k, a); }));
    const parts = el('div', { className: 'presets' }, ...cur.parts.map((x, i) => { const b = button(`${i + 1} ${SHAPES[x.shape ?? 'dot']}`, () => { part = i; panel(); }); b.setAttribute('aria-pressed', i === part); return b; }),
      button('Add', () => change(() => { cur.parts.push({ ...p }); part = cur.parts.length - 1; }), { disabled: cur.parts.length > 11 }), button('Remove', () => change(() => { cur.parts.splice(part, 1); part = Math.max(0, part - 1); }), { disabled: cur.parts.length < 2 }));
    const tints = el('div', { className: 'presets' }, ...p.colors.map((c, i) => { const x = el('input', { type: 'color', value: c }); x.setAttribute('aria-label', 'Colour ' + (i + 1)); x.addEventListener('change', () => change(() => set('colors', p.colors.map((o, j) => j === i ? x.value : o)))); return x; }),
      button('+', () => change(() => set('colors', [...p.colors, p.colors.at(-1)])), { disabled: p.colors.length > 7, title: 'Add a colour' }), button('−', () => change(() => set('colors', p.colors.slice(0, -1))), { disabled: p.colors.length < 2, title: 'Remove the last colour' }));
    const one = (name, k, min, max, step) => slider(name, p[k], min, max, step, v => set(k, v)), sprites = allSprites().filter(s => !s.hidden);
    $('props').replaceChildren(...soundPart(), el('h2', { textContent: 'Parts' }), parts,
      select('Shape', Object.entries(SHAPES), p.shape, v => { set('shape', v); if (v === 'sprite' && !p.sprite) set('sprite', sprites[0]?.id ?? ''); }),
      ...(p.shape === 'sprite' ? [select('Sprite', sprites.map(s => [s.id, s.name ?? s.id]), p.sprite, v => set('sprite', v))] : []),
      el('h2', { textContent: 'Colours over its life' }), tints, one('Light', 'add', 0, 1, 0.05), ...pair('Opacity', 'alpha', 1, 0.05),
      el('h2', { textContent: 'Amount' }), one('In a burst', 'n', 0, 100, 1), one('Per second', 'rate', 0, 200, 1), one('Delay', 'at', 0, 2, 0.01), ...pair('Life', 'life', 3, 0.01), ...pair('Size', 'size', 200, 0.5), ...(p.shape === 'ring' || p.shape === 'line' ? [one('Thickness', 'width', 1, 12, 0.5)] : []),
      el('h2', { textContent: 'Movement' }), ...pair('Speed', 'speed', 500, 5), one('Direction', 'dir', -180, 180, 1), one('Spread', 'spread', 0, 360, 1), one('Slowing down', 'drag', 0, 10, 0.1), one('Gravity', 'gravity', -400, 400, 5), one('Area', 'area', 0, 100, 1), one('Speed of the source', 'inherit', 0, 1, 0.05), one('Turns per second', 'spin', -5, 5, 0.1));
  }

  // What the sprite is in a thing put together from parts
  function asPart() {
    const kind = select('Part', [['', 'No'], ...Object.entries(KINDS)], cur.part ?? '', v => { if (v) { cur.part = v; cur.joint ??= middleOf(cur); } else { delete cur.part; if (tool === 'spot') tool = 'pen'; } tools(); });
    if (!cur.part) return [kind];
    const check = (name, on, set) => { const i = el('input', { type: 'checkbox', checked: on }); i.addEventListener('change', () => change(() => set(i.checked))); return el('label', { className: 'p-check' }, i, name); };
    const line = (key, name) => { const b = button(name, () => { spot = key; tool = 'spot'; tools(); panel(); paint(); }); b.setAttribute('aria-pressed', key === spot); return b; };
    const remove = (list, i) => button('Delete', () => change(() => { list.splice(i, 1); spot = 'joint'; }), { className: 'p-drop' });
    const more = (list, item, key) => button('Add', () => { change(() => { (cur[list] ??= []).push(item()); spot = key + (cur[list].length - 1); tool = 'spot'; }); tools(); });
    const s = spot[0] === 's' && cur.sockets?.[+spot.slice(1)], m = spot[0] === 'm' && cur.marks?.[+spot.slice(1)], title = el('input', { type: 'text', value: s?.name ?? '', maxLength: 30 });
    title.addEventListener('change', () => { if (title.value.trim()) change(() => { s.name = title.value.trim(); }); });
    const block = isBlock(cur), hung = Object.entries(KINDS).filter(([k]) => !(k in BUILDING.kinds));
    return [kind, ...(block ? asBlock(check) : [el('div', { className: 'p-spots' }, line('joint', 'Joint, attached here')),
      el('h2', { textContent: 'Sockets' }), el('div', { className: 'p-spots' }, ...(cur.sockets ?? []).map((x, i) => line('s' + i, x.name ?? x.id)), more('sockets', () => ({ id: newId('k'), name: 'Socket', kinds: [hung[0]?.[0]], at: middleOf(cur), under: false, both: false }), 's')),
      ...(s ? [el('div', { className: 'p-spot' }, el('label', { className: 'slot' }, 'Name', title), ...hung.map(([k, name]) => check(name, s.kinds.includes(k), on => { s.kinds = Object.keys(KINDS).filter(x => x === k ? on : s.kinds.includes(x)); })), el('hr'), check('On both sides', s.both, on => { s.both = on; }), check('Below this part', s.under, on => { s.under = on; }), remove(cur.sockets, +spot.slice(1)))] : [])]),
      ...(Object.keys(MARKS).length ? [el('h2', { textContent: 'Marks' }), el('div', { className: 'p-spots' }, ...(cur.marks ?? []).map((x, i) => line('m' + i, MARKS[x.name] ?? x.name)), more('marks', () => ({ name: Object.keys(MARKS)[0], at: middleOf(cur) }), 'm'))] : []),
      ...(m ? [el('div', { className: 'p-spot' }, select('Mark', Object.entries(MARKS), m.name, v => { m.name = v; }), select('Effect', [['', 'Default'], ...allEffects().map(e => [e.id, e.name ?? e.id])], m.effect ?? '', v => { if (v) m.effect = v; else delete m.effect; }), remove(cur.marks, +spot.slice(1)))] : [])];
  }

  // A block of a building: how many squares it takes and which sides connect
  function asBlock(check) {
    const count = (name, i) => { const n = el('input', { type: 'number', min: 1, max: 16, value: cellsOf(cur)[i] }); n.addEventListener('change', () => change(() => { const c = [...cellsOf(cur)]; c[i] = Math.max(1, Math.min(16, Math.round(+n.value) || 1)); cur.cells = c; })); return el('label', { className: 'slot' }, name, n); };
    return [count('Squares across', 0), count('Squares down', 1), el('h2', { textContent: 'Connects' }), el('div', { className: 'p-spot' }, ...[['n', 'Up'], ['e', 'Right'], ['s', 'Down'], ['w', 'Left']].map(([k, name]) => check(name, (cur.ports ?? 'nesw').includes(k), on => { cur.ports = [...'nesw'].filter(x => x === k ? on : (cur.ports ?? 'nesw').includes(x)).join(''); })))];
  }

  // --- Live pictures: the sprite turning and moving, the effect playing
  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000 || 0));
    last = now; clock += dt;
    if (gen) return values.tick(now);
    if (!cur) return;
    if (tab === 'sprites') {
      const c = $('show'), q = c.getContext('2d'), f = Math.floor(clock * (cur.fps || 8)) % cur.frames.length, n = cur.turns || 64, k = Math.max(1, Math.floor(110 / (Math.hypot(cur.w, cur.h) + 2) / 1.0)), sign = f + '/' + Math.floor(clock * 6);
      if (c.sign === sign && !drag) return;
      c.sign = sign;
      q.imageSmoothingEnabled = false;
      q.clearRect(0, 0, c.width, c.height);
      const still = picture({ ...cur, turns: 0 }, f), turned = picture({ ...cur, turns: n }, f, Math.floor(clock * 6) % n);
      [[still, 65], [turned, 195]].forEach(([img, x]) => q.drawImage(img, Math.round(x - img.width * k / 2), Math.round(65 - img.height * k / 2), img.width * k, img.height * k));
      return;
    }
    if (!live) {
      const canvas = el('canvas'), camera = createCamera();
      $('stage').append(canvas);
      const particles = createParticles();
      live = { gfx: createGraphics(canvas, camera, { background: '#15131c', bloom: 0.5 }), particles, fx: createFx(particles, hear()) };
      const size = () => { const w = $('stage').clientWidth, h = $('stage').clientHeight, k = Math.max(2, Math.round(h * (devicePixelRatio || 1) / 270)) / (devicePixelRatio || 1); if (w && h) { live.gfx.resize(Math.ceil(w / k), Math.ceil(h / k)); canvas.style.width = Math.ceil(w / k) * k + 'px'; } };
      new ResizeObserver(size).observe($('stage'));
      size();
    }
    const { gfx, particles, fx } = live, r = steady ? 60 : 0, x = Math.cos(clock * 1.5) * r, y = Math.sin(clock * 1.5) * r, o = { angle: steady ? clock * 1.5 + Math.PI / 2 : 0, vx: -Math.sin(clock * 1.5) * r * 1.5, vy: Math.cos(clock * 1.5) * r * 1.5 };
    if (steady) fx.stream(cur, x, y, dt, o);
    else if ((wait -= dt) <= 0) { wait = 0.7 + Math.max(...cur.parts.map(p => (p.at ?? 0) + (p.life ?? PART.life)[1])); fx.play(cur, 0, 0); }
    fx.step(dt);
    particles.update(dt);
    gfx.begin(); gfx.layer('effect'); particles.draw(gfx); gfx.end();
  }

  $('tab-sprites').addEventListener('click', () => { flush(); tab = 'sprites'; open(first()); });
  $('tab-effects').addEventListener('click', () => { flush(); tab = 'effects'; open(first()); });
  $('name').addEventListener('change', () => { const v = $('name').value.trim(); if (!v) return; if (gen) { values.row.name = v; values.change(); } else change(() => { cur.name = v; }); });
  addEventListener('keydown', e => {
    if (!active || e.target.matches?.('input[type=text],input[type=number]')) return;
    const k = e.key.toLowerCase(), t = [...TOOLS, ...(cur?.part ? [SPOT] : [])].find(x => x[2].toLowerCase() === k), mod = e.ctrlKey || e.metaKey;
    if (gen) return; if (mod && k === 'z') back(); else if (!mod && t && tab === 'sprites') { tool = t[0]; tools(); } else if (tab === 'sprites' && cur && (k === ',' || k === '.')) { frame = (frame + (k === ',' ? -1 : 1) + cur.frames.length) % cur.frames.length; paint(); } else return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  addEventListener('pagehide', flush);
  new ResizeObserver(() => paint()).observe($('board'));
  return {
    show(sub) {
      active = true;
      const [, t, id] = sub?.match(/^(sprites|effects)-(.+)$/) ?? [];
      if (t) { if (t !== tab) { flush(); tab = t; cur = null; } }
      if (!openId() || gen || id && id !== openId()) open(id ?? openId() ?? first()); else { list(); panel(); paint(); }
      last = performance.now();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    },
    hide() { active = false; flush(); cancelAnimationFrame(raf); live?.fx.clear(); ear?.stop(); }
  };
}

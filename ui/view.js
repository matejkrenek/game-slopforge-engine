// UI view: screens and layers on the left, canvas in the middle, properties on the right
import models from '../models/index.js';
import { PROJECT } from '../project.js';
import { openArt } from '../2d/art.js';
import { allSprites } from '../2d/sprites.js';
import { typeOf, GROUPS } from '../lib/types.js';
import { openStore } from '../lib/store.js';
import { showMenu, row, icon } from '../lib/library.js';
import { setIcon } from '../lib/editor.js';
import { ELEMENTS, create } from './elements.js';
import { SCREENS, VERSION } from './screens.js';
import { createUI, place, unplace, inside, HEIGHT, ENTER, IDLE } from './runtime.js';
import { VALUES, NUMBERS, ITEMS, TEXTS, CONDITIONS, COMMANDS, sampleData, createFight, useSlot } from './data.js';
import { TRIALS } from './trials.js';
import { createUiSounds, COMMON } from './sounds.js';
import { SKINS, SKIN, glyph, iconNames, loadFonts } from './pixels.js';
import { createIcons } from './icons.js';
import { createBackdrop } from './render3d.js';
import { createHero, createPortrait } from './hero.js';
import { WEAR } from './dressing.js';
import { createMusic, SITUATIONS } from '../sound/music.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const HTML = `
<nav class="lib" aria-label="Screens and layers">
  <div class="head"><h2>Screens</h2><button id="u-screen-add" type="button" title="New screen" aria-label="New screen"><svg><use href="#i-plus"/></svg></button></div>
  <div id="u-screens"></div>
  <div class="head"><h2>Layers</h2></div>
  <div id="u-layers" class="stories"></div>
  <div class="foot"><button id="u-add" type="button"><svg><use href="#i-plus"/></svg>Add element</button></div>
</nav>
<main>
  <div id="u-stage"><div id="u-board"><canvas id="u-back"></canvas><canvas id="u-ui"></canvas></div><canvas id="u-over" tabindex="0" aria-label="Canvas"></canvas></div>
  <div class="bar">
    <span class="group"><button id="u-play" class="main" type="button"></button><button id="u-mute" type="button"><svg><use href="#i-sound"/></svg></button></span>
    <span class="group">
      <button id="u-undo" type="button" title="Undo (Ctrl+Z)" aria-label="Undo"><svg><use href="#i-undo"/></svg></button>
      <button id="u-redo" type="button" title="Redo (Ctrl+Y)" aria-label="Redo"><svg style="transform:scaleX(-1)"><use href="#i-undo"/></svg></button>
    </span>
    <span class="group" id="u-chest" hidden></span>
    <label>Look <select id="u-skin"></select></label>
    <label>Display <select id="u-format"></select></label>
    <label>Background <select id="u-ground"></select></label>
    <span id="u-state" role="status"></span>
  </div>
</main>
<aside class="side" aria-label="Properties"><div class="tabs" id="u-tabs"></div><div class="head" id="u-title"></div><div id="u-props"></div></aside>
<div id="u-picker" role="dialog" aria-label="Choose an image" hidden></div>
<svg hidden>
  <symbol id="i-eye" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M8 3c3.500 0 6 2.500 7.500 5C14 10.500 11.500 13 8 13S2 10.500.5 8C2 5.500 4.500 3 8 3zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm0 1.700a1.300 1.300 0 1 1 0 2.600 1.300 1.300 0 0 1 0-2.600z"/></symbol>
  <symbol id="i-lock" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M4 7V5a4 4 0 0 1 8 0v2h1.500v7.500h-11V7zm2 0h4V5a2 2 0 0 0-4 0z"/></symbol>
  <symbol id="i-al" viewBox="0 0 16 16"><path d="M1 1h1.500v14H1zM4 3h10v4H4zM4 9h6v4H4z"/></symbol>
  <symbol id="i-ac" viewBox="0 0 16 16"><path d="M7.200 1h1.600v2H13v4H8.800v2H11v4H8.800v2H7.200v-2H5V9h2.200V7H3V3h4.200z"/></symbol>
</svg>`;
const FORMATS = { '16:9': 640, '21:9': 840, '4:3': 480, 'Phone': 780 };
const GROUNDS = { game: 'Game', '#1b1b1f': 'Dark', '#b9bcc2': 'Light' };
const HANDLES = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];
const CURSORS = ['nwse', 'ns', 'nesw', 'ew', 'nwse', 'ns', 'nesw', 'ew'];
const valid = d => d?.id === 'theme' ? !!SKINS[d.skin] : typeof d?.name === 'string' && Array.isArray(d.els) && d.els.every(e => ELEMENTS[e?.type] && /^[lcr][tcb]$/.test(e.a) && [e.x, e.y, e.w, e.h].every(Number.isFinite));
const fresh = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const recall = (k, d) => { try { return localStorage.getItem('ui-' + k) ?? d; } catch { return d; } };
const remember = (k, v) => { try { localStorage.setItem('ui-' + k, v); } catch {} };

export function createUiView(root, onHash) {
  root.innerHTML = HTML;
  const $ = id => root.querySelector('#u-' + id), stage = $('stage'), over = $('over'), gUi = $('ui').getContext('2d'), gOver = over.getContext('2d');
  const icons = createIcons(models), nameOf = id => (models.find(m => m.id === id) ?? allSprites().find(s => s.id === id))?.name, reset = () => sampleData(models);
  let saved = [], screen = null, picked = new Set(), tab = 'el', undo = [], redo = [], lastEdit = 0, lastKey = '', timer = null, active = false, testing = false, sure = false;
  let format = FORMATS[recall('format')] ? recall('format') : '16:9', ground = GROUNDS[recall('ground')] ? recall('ground') : 'game', scale = 2, sharp = 2, ox = 0, oy = 0, drag = null, guides = [], hover = null, clip = null, backdrop = null, fight = null;
  const W = () => FORMATS[format], H = HEIGHT;

  // --- Data and saving ---
  const host = { screens: [], theme: { skin: SKIN }, data: reset(), render: icons.render, nameOf, models, hero: createHero(models), portrait: createPortrait(() => backdrop?.hero) };
  const ui = createUI(host), sfx = createUiSounds(() => { if (active && tab === 'sound' && !timer) drawProps(); });
  host.onSound = sfx.on;
  host.onWear = sfx.wear;
  host.sound = { play: sfx.play, stop: sfx.stop, prepare: sfx.prepareIds, volume: sfx.volume };
  ui.live = false;
  const base = id => SCREENS.find(s => s.id === id), own = id => saved.find(d => d.id === id && d.els && (!base(id) || (d.v ?? 1) >= VERSION));
  openArt();
  const store = openStore(list => { saved = list; refresh(); }, s => { if (!timer) $('state').textContent = s; }, 'ui', valid);
  const plain = s => ({ id: s.id, name: s.name, under: s.under ?? '', pan: s.pan ?? 0, music: s.music ?? base(s.id)?.music ?? '', v: VERSION, els: s.els });
  function collect() {
    host.theme = saved.find(d => d.id === 'theme') ?? { skin: SKIN };
    host.screens = [...SCREENS.map(s => own(s.id) ?? s), ...saved.filter(d => d.els && !base(d.id)).sort((a, b) => a.id < b.id ? -1 : 1)].map(s => s.id === screen?.id ? screen : s);
    if (screen && !host.screens.length) host.screens = [screen];   // a project without screens starts with an empty one
  }
  function refresh() {
    const fromDb = screen && (own(screen.id) ?? base(screen.id));
    if (screen && !timer && !drag) {
      if (!fromDb) screen = null;
      else if (JSON.stringify(plain(fromDb)) !== JSON.stringify(plain(screen))) { screen = structuredClone(plain(fromDb)); picked = new Set([...picked].filter(id => screen.els.some(e => e.id === id))); }
    }
    collect();
    if (active) { if (!screen) open('hud'); else draw(); }
  }
  function flush() {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    store.save(plain(screen));
  }
  // All edits go through here; quick ones in a row with the same key are one undo step
  function change(fn, key = '') {
    const now = Date.now();
    if (!key || key !== lastKey || now - lastEdit > 800) { undo.push(JSON.stringify(plain(screen))); if (undo.length > 100) undo.shift(); }
    lastKey = key; lastEdit = now; redo = [];
    fn();
    later();
  }
  function later() {
    $('state').textContent = 'Saving…';
    clearTimeout(timer);
    timer = setTimeout(flush, 500);
    drawBar();
  }
  function step(from, to) {
    if (!from.length || testing) return;
    to.push(JSON.stringify(plain(screen)));
    screen = JSON.parse(from.pop());
    picked = new Set([...picked].filter(id => screen.els.some(e => e.id === id)));
    lastKey = '';
    collect();
    later();
    draw();
  }
  function open(id) {
    flush();
    screen = structuredClone(plain(own(id) ?? base(id) ?? SCREENS[0] ?? saved.find(d => d.els) ?? { id: 'hud', name: 'Screen 1', els: [] }));
    picked.clear(); undo = []; redo = []; sure = false;
    collect();
    ui.show(screen.id);
    draw();
    if (active) onHash(screen.id);
  }
  function addScreen(from) {
    flush();
    const s = { id: fresh('s'), name: from ? from.name + ' 2' : 'Screen ' + (host.screens.length + 1), under: from?.under ?? '', pan: from?.pan ?? 0, music: from?.music ?? '', els: from ? structuredClone(from.els) : [] };
    store.save(s);
    open(s.id);
    tab = 'screen';
    drawProps();
    $('props').querySelector('input')?.select();
  }

  // --- Selection and edits ---
  const chosen = () => screen.els.filter(e => picked.has(e.id));
  const withGroup = e => e.g ? screen.els.filter(o => o.g === e.g && !o.lock).map(o => o.id) : [e.id];
  function select(ids, add) {
    if (!add) picked.clear();
    for (const id of ids) if (add && ids.every(i => picked.has(i))) { ids.forEach(i => picked.delete(i)); break; } else picked.add(id);
    tab = 'el';
    draw();
  }
  const set = (patch, key) => { change(() => chosen().forEach(e => Object.assign(e, patch)), key); };
  function insert(list, dx = 0) {
    const groups = {}, copies = list.map(e => ({ ...structuredClone(e), id: fresh('e'), x: e.x + dx, y: e.y + dx, ...(e.g ? { g: groups[e.g] ??= fresh('g') } : {}) }));
    change(() => screen.els.push(...copies));
    picked = new Set(copies.map(e => e.id));
    tab = 'el';
    draw();
  }
  const duplicate = () => { if (picked.size) insert(chosen(), 8); };
  const removePicked = () => { if (!picked.size) return; change(() => { screen.els = screen.els.filter(e => !picked.has(e.id)); }); picked.clear(); draw(); };
  const toFront = front => { change(() => { const a = chosen(), b = screen.els.filter(e => !picked.has(e.id)); screen.els = front ? [...b, ...a] : [...a, ...b]; }); draw(); };
  const group = on => { const g = on ? fresh('g') : undefined; change(() => chosen().forEach(e => { if (g) e.g = g; else delete e.g; })); draw(); };
  const bounds = list => { const b = list.map(e => place(e, W(), H)), x = Math.min(...b.map(b => b.x)), y = Math.min(...b.map(b => b.y)); return { x, y, w: Math.max(...b.map(b => b.x + b.w)) - x, h: Math.max(...b.map(b => b.y + b.h)) - y }; };
  // Alignment: one element or a group to the screen, several elements to each other
  function align(axis, k) {
    const list = chosen(), one = list.length === 1 || list[0].g && list.every(e => e.g === list[0].g), size = axis === 'x' ? 'w' : 'h', box = bounds(list);
    const to = one ? { x: 8, y: 8, w: W() - 16, h: H - 16 } : box;
    change(() => list.forEach(e => {
      const b = place(e, W(), H);
      e[axis] += Math.round(one ? to[axis] + (to[size] - box[size]) * k - box[axis] : to[axis] + (to[size] - b[size]) * k - b[axis]);
    }));
    drawProps();
  }
  const addMenu = () => showMenu($('add'), Object.entries(ELEMENTS).map(([type, t]) => [t.name, () => {
    const n = screen.els.filter(e => e.type === type).length;
    insert([create(type, { name: t.name + (n ? ' ' + (n + 1) : '') })]);
  }]));
  const context = (x, y) => showMenu({ getBoundingClientRect: () => ({ left: x, bottom: y }) }, [
    ['Duplicate', duplicate], ['Forward', () => toFront(true)], ['To the back', () => toFront(false)],
    picked.size > 1 && !chosen().every(e => e.g && e.g === chosen()[0].g) && ['Group', () => group(true)], chosen().some(e => e.g) && ['Ungroup', () => group(false)],
    ['Delete', removePicked]
  ]);

  // --- Trying out: the UI runs as in a game ---
  function act(e) {
    const [kind, id] = (e.action ?? '').split(':'), c = kind === 'do' && COMMANDS[id], ok = c?.run?.(host.data, reset, models) !== false && (!e.cd || useSlot(host.data, e));
    if (ok && c?.sound) sfx.play(c.sound); else sfx.use(e, ok);
    if (kind === 'go' && host.screens.some(s => s.id === id)) go(id);
    if (ok && c?.go) go(c.go);
  }
  host.onUse = act;
  function go(id) { screen = structuredClone(plain(own(id) ?? base(id))); undo = []; redo = []; picked.clear(); collect(); ui.show(id); tune(); draw(); onHash(id); }
  // A screen's music plays only while trying out. User edits of situations are in the sounds
  let music = null, mixes = {};
  openStore(list => { mixes = Object.fromEntries(list.map(d => [d.situation, d.mix])); if (music) tune(); }, () => {}, 'sounds', c => c?.kind === 'music' && typeof c.situation === 'string' && !!c.mix);
  function tune() {
    const s = testing && !sfx.muted && SITUATIONS.find(s => s.id === screen?.music);
    if (!s) { music?.stop(); return; }
    music ??= createMusic();
    music.set({ ...s.mix, ...mixes[s.id] });
    music.play().catch(e => console.error(e));
  }
  function test(on) {
    if (on === testing) return;
    flush();
    testing = ui.live = on;
    picked.clear(); hover = null; guides = [];
    fight = on ? createFight() : null;
    if (on) sfx.prepare(host.screens); else sfx.stop();
    if (!on) { host.data = reset(); ui.move(null); }
    ui.show(screen.id);
    tune();
    root.classList.toggle('testing', on);
    over.style.cursor = '';
    fit();
    draw();
    over.focus({ preventScroll: true });
  }

  // --- Canvas ---
  function fit() {
    const dpr = Math.min(devicePixelRatio || 1, 3), w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    const pad = testing ? 0 : 14, most = Math.min((w - pad * 2) / W(), (h - pad * 2) / H) * dpr, whole = Math.floor(most);
    scale = (whole >= 1 && most - whole < 0.3 || whole >= 3 ? whole : most) / dpr;
    ox = Math.round((w - W() * scale) / 2); oy = Math.round((h - H * scale) / 2);
    Object.assign($('board').style, { left: ox + 'px', top: oy + 'px', width: W() * scale + 'px', height: H * scale + 'px', background: ground === 'game' ? PROJECT.ground : ground });
    sharp = PROJECT.ui === 'smooth' ? scale * dpr : Math.max(1, Math.min(6, Math.ceil(scale * dpr - 0.01)));   // whole multiples, so pixels are equal
    $('ui').width = W() * sharp; $('ui').height = H * sharp;
    for (const c of [$('ui'), $('back')]) c.style.imageRendering = Math.abs(scale * dpr - Math.round(scale * dpr)) < 0.01 ? 'pixelated' : 'auto';
    over.width = Math.round(w * dpr); over.height = Math.round(h * dpr);
    gOver.setTransform(dpr, 0, 0, dpr, 0, 0);
    backdrop?.size(W(), H, 2);
  }
  const toBoard = e => { const r = over.getBoundingClientRect(); return [(e.clientX - r.left - ox) / scale, (e.clientY - r.top - oy) / scale]; };
  const onScreen = b => [ox + b.x * scale, oy + b.y * scale, b.w * scale, b.h * scale];
  const under = p => screen.els.filter(e => !e.hide && !e.lock && !ELEMENTS[e.type].full && inside(place(e, W(), H), p)).at(-1);
  function handleAt(e) {
    const list = chosen();
    if (list.length !== 1 || list[0].lock || ELEMENTS[list[0].type].full) return -1;
    const r = over.getBoundingClientRect(), [x, y, w, h] = onScreen(place(list[0], W(), H)), reach = e.pointerType === 'touch' ? 20 : 8;
    let best = reach, found = -1;
    HANDLES.forEach(([u, v], i) => { const d = Math.hypot(x + w * u - (e.clientX - r.left), y + h * v - (e.clientY - r.top)); if (d < best) { best = d; found = i; } });
    return found;
  }
  // Snapping to edges, the middle and other elements
  function snap(axis, points, skip) {
    const size = axis === 'x' ? 'w' : 'h', total = axis === 'x' ? W() : H, lines = [0, 8, total / 2, total - 8, total];
    for (const e of screen.els) if (!skip.has(e.id) && !e.hide && !ELEMENTS[e.type].full) { const b = place(e, W(), H); lines.push(b[axis], b[axis] + b[size] / 2, b[axis] + b[size]); }
    let best = 6 / scale, move = 0, line = null;
    for (const p of points) for (const l of lines) if (Math.abs(l - p) < best) { best = Math.abs(l - p); move = l - p; line = l; }
    if (line !== null) guides.push([axis, line]);
    return Math.round(move);
  }
  over.addEventListener('pointerdown', e => {
    hidePicker();
    over.focus({ preventScroll: true });
    const p = toBoard(e);
    if (testing) { over.setPointerCapture(e.pointerId); ui.down(p); return; }
    if (e.button) return;
    over.setPointerCapture(e.pointerId);
    const handle = handleAt(e);
    if (handle < 0) {
      const hit = under(p), inPicked = chosen().find(o => !o.lock && !ELEMENTS[o.type].full && inside(place(o, W(), H), p));
      const add = e.shiftKey || e.ctrlKey || e.metaKey;
      if (!hit) { if (!add && picked.size) select([]); drag = { kind: 'box', from: p, to: p, was: new Set(picked) }; return; }
      if (add) return select(withGroup(hit), true);
      if (!inPicked || !picked.has(hit.id) && !inPicked.g) select(withGroup(hit));
    }
    drag = { kind: handle < 0 ? 'move' : 'size', handle, from: p, start: chosen().map(o => ({ o, b: place(o, W(), H) })), box: bounds(chosen()), moved: false };
  });
  over.addEventListener('pointermove', e => {
    const p = toBoard(e);
    if (testing) { host.cursor = e.pointerType !== 'touch'; over.style.cursor = PROJECT.ui === 'smooth' ? 'default' : 'none'; ui.move(p); return; }
    if (!drag) {
      const h = handleAt(e);
      hover = h < 0 ? under(p) : null;
      over.style.cursor = h >= 0 ? CURSORS[h] + '-resize' : hover ? 'move' : '';
      return;
    }
    if (drag.kind === 'box') {
      drag.to = p;
      const b = { x: Math.min(p[0], drag.from[0]), y: Math.min(p[1], drag.from[1]), r: Math.max(p[0], drag.from[0]), b: Math.max(p[1], drag.from[1]) };
      picked = new Set([...drag.was, ...screen.els.filter(o => { const q = place(o, W(), H); return !o.hide && !o.lock && !ELEMENTS[o.type].full && q.x < b.r && q.y < b.b && q.x + q.w > b.x && q.y + q.h > b.y; }).flatMap(withGroup)]);
      return;
    }
    let dx = Math.round(p[0] - drag.from[0]), dy = Math.round(p[1] - drag.from[1]);
    if (!drag.moved) { if (Math.hypot(p[0] - drag.from[0], p[1] - drag.from[1]) * scale < 4) return; drag.moved = true; change(() => {}); }
    guides = [];
    const free = e.ctrlKey || e.metaKey, b = drag.box;
    if (drag.kind === 'move') {
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      if (!free) {
        dx += snap('x', [b.x + dx, b.x + dx + b.w / 2, b.x + dx + b.w], picked);
        dy += snap('y', [b.y + dy, b.y + dy + b.h / 2, b.y + dy + b.h], picked);
      }
      for (const { o, b } of drag.start) Object.assign(o, unplace(o.a, { ...b, x: b.x + dx, y: b.y + dy }, W(), H));
    } else {
      const [u, v] = HANDLES[drag.handle], { o } = drag.start[0], n = { ...b };
      if (u !== 0.5) { const edge = u ? b.x + b.w : b.x, at = edge + dx + (free ? 0 : snap('x', [edge + dx], picked)); if (u) n.w = Math.max(6, at - b.x); else { n.x = Math.min(at, b.x + b.w - 6); n.w = b.x + b.w - n.x; } }
      if (v !== 0.5) { const edge = v ? b.y + b.h : b.y, at = edge + dy + (free ? 0 : snap('y', [edge + dy], picked)); if (v) n.h = Math.max(6, at - b.y); else { n.y = Math.min(at, b.y + b.h - 6); n.h = b.y + b.h - n.y; } }
      n.w = Math.round(n.w); n.h = Math.round(n.h);
      o.w = n.w; o.h = n.h;
      Object.assign(o, unplace(o.a, n, W(), H));
    }
    sync();
  });
  const release = e => {
    if (testing) { ui.up(e.type === 'pointerup' ? toBoard(e) : null); return; }
    const d = drag;
    drag = null; guides = [];
    if (!d) return;
    if (d.moved) later();
    draw();
  };
  over.addEventListener('pointerup', release);
  over.addEventListener('pointercancel', release);
  over.addEventListener('pointerleave', () => { hover = null; if (testing) ui.move(null); });
  over.addEventListener('dblclick', e => {
    if (testing) return;
    const hit = under(toBoard(e));
    if (!hit) return;
    select([hit.id]);
    $('props').querySelector('[data-k=text],[data-k=icon]')?.focus();
  });
  over.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (testing) return;
    const hit = under(toBoard(e));
    if (hit && !picked.has(hit.id)) select(withGroup(hit));
    if (picked.size) context(e.clientX, e.clientY);
  });

  function drawOver() {
    gOver.clearRect(0, 0, stage.clientWidth, stage.clientHeight);
    if (testing) return;
    const line = (b, color, wide = 1) => { const [x, y, w, h] = onScreen(b); gOver.strokeStyle = color; gOver.lineWidth = wide; gOver.strokeRect(Math.round(x) - 0.5, Math.round(y) - 0.5, Math.round(w) + 1, Math.round(h) + 1); };
    if (hover && !picked.has(hover.id) && !drag) line(place(hover, W(), H), 'rgba(78,161,255,.7)');
    const list = chosen();
    for (const e of list) line(place(e, W(), H), '#4ea1ff', 1.5);
    gOver.fillStyle = '#ff64c8';
    for (const [axis, at] of guides) if (axis === 'x') gOver.fillRect(Math.round(ox + at * scale), oy, 1, H * scale); else gOver.fillRect(ox, Math.round(oy + at * scale), W() * scale, 1);
    if (drag?.kind === 'box') { const [a, b] = [drag.from, drag.to], r = { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) }; line(r, '#4ea1ff'); gOver.fillStyle = 'rgba(78,161,255,.15)'; gOver.fillRect(...onScreen(r)); }
    if (list.length !== 1 || ELEMENTS[list[0].type].full) return;
    const b = place(list[0], W(), H), [x, y, w, h] = onScreen(b), pin = [ox + W() * scale * { l: 0, c: 0.5, r: 1 }[list[0].a[0]], oy + H * scale * { t: 0, c: 0.5, b: 1 }[list[0].a[1]]];
    // Anchor: where an element is held from
    gOver.strokeStyle = 'rgba(78,161,255,.6)'; gOver.lineWidth = 1; gOver.setLineDash([4, 4]);
    gOver.beginPath(); gOver.moveTo(...pin); gOver.lineTo(x + w / 2, y + h / 2); gOver.stroke(); gOver.setLineDash([]);
    gOver.fillStyle = '#4ea1ff'; gOver.beginPath(); gOver.arc(...pin, 5, 0, 7); gOver.fill();
    if (list[0].lock) return;
    for (const [u, v] of HANDLES) { gOver.fillStyle = '#fff'; gOver.fillRect(x + w * u - 4, y + h * v - 4, 8, 8); gOver.strokeStyle = '#1d5fb3'; gOver.lineWidth = 1; gOver.strokeRect(x + w * u - 3.5, y + h * v - 3.5, 7, 7); }
  }

  // --- Panels ---
  const button = (text, click, title) => { const b = el('button', { type: 'button', title: title ?? '' }, text); if (title) b.setAttribute('aria-label', title); b.addEventListener('click', click); return b; };
  function drawLists() {
    $('screens').replaceChildren(...host.screens.map(s => {
      const more = button(icon('more'), () => showMenu(more, [
        ['Duplicate', () => addScreen(s)],
        base(s.id) ? own(s.id) && ['Restore original', () => { drop(s.id); }] : ['Delete', () => { drop(s.id); }]
      ]), 'Options: ' + s.name);
      return row(s.name, s.id === screen.id, () => { if (testing) go(s.id); else if (s.id === screen.id) { picked.clear(); tab = 'screen'; draw(); } else open(s.id); }, more);
    }));
    let dragged = null;
    $('layers').replaceChildren(...[...screen.els].reverse().map(e => {
      const eye = button(icon('eye'), () => { change(() => { if (e.hide) delete e.hide; else e.hide = true; }); draw(); }, e.hide ? 'Show' : 'Hide'), lock = button(icon('lock'), () => { change(() => { if (e.lock) delete e.lock; else e.lock = true; }); draw(); }, e.lock ? 'Unlock' : 'Lock');
      const r = row(e.name || ELEMENTS[e.type].name, picked.has(e.id), () => select([e.id], ctrl), lock, eye);
      let ctrl = false;
      r.firstChild.addEventListener('pointerdown', x => { ctrl = x.ctrlKey || x.metaKey || x.shiftKey; });
      r.classList.toggle('off', !!e.hide);
      lock.classList.toggle('lit', !!e.lock); eye.classList.toggle('lit', !!e.hide);
      r.draggable = true;
      r.addEventListener('dragstart', x => { dragged = e; x.dataTransfer.setData('text/plain', e.name ?? ''); });
      r.addEventListener('dragover', x => { if (dragged) { x.preventDefault(); r.classList.add('drop'); } });
      r.addEventListener('dragleave', () => r.classList.remove('drop'));
      r.addEventListener('drop', x => { x.preventDefault(); if (!dragged || dragged === e) return r.classList.remove('drop'); const d = dragged; change(() => { const to = screen.els.indexOf(e); screen.els = screen.els.filter(o => o !== d); screen.els.splice(to, 0, d); }); draw(); });
      return r;
    }));
  }
  function drop(id) {
    if (screen.id === id) { clearTimeout(timer); timer = null; screen = null; }
    store.remove(id);
    if (!screen) open(base(id) ? id : 'hud');
    draw();
  }
  function drawBar() {
    for (const [b, type] of trials) b.hidden = !screen.els.some(e => e.type === type);
    $('chest').hidden = trials.every(([b]) => b.hidden);
    $('play').textContent = testing ? 'Back to editing' : 'Try out';
    $('undo').disabled = !undo.length || testing; $('redo').disabled = !redo.length || testing;
    $('skin').value = host.theme.skin;
  }

  let syncs = [];
  // Trials of the game's elements, for example opening a crate of the selected tier
  const trials = TRIALS.map(x => {
    const b = button(x.name, () => { x.run(host.data, models); if (testing) ui.show(screen.id); else test(true); }, 'Play: ' + x.name);
    Object.assign(b.style, { boxShadow: `inset 0 -3px ${x.color}`, width: 'auto', padding: '0 10px' });
    return [b, x.type];
  });
  const sync = () => syncs.forEach(f => f());
  const line = (label, control, wide) => { const id = 'u-f' + syncs.length + label; if (control.matches('input,select')) control.id = id; return el('div', { className: wide ? 'field wide' : 'field' }, el('label', { htmlFor: id, textContent: label }), control); };
  const choice = (options, get, put) => {
    const s = el('select', { className: 'on' });
    s.append(...options.map(([v, t]) => new Option(t, v)));
    syncs.push(() => { s.value = get() ?? ''; });
    s.addEventListener('change', () => { put(options.find(([v]) => String(v) === s.value)[0]); drawProps(); });
    return s;
  };
  const typed = (get, put, max = 200) => {
    const i = el('input', { type: 'text', maxLength: max });
    syncs.push(() => { if (document.activeElement !== i) i.value = get() ?? ''; });
    i.addEventListener('input', () => put(i.value));
    i.addEventListener('keydown', e => { if (e.key === 'Enter') i.blur(); });
    return i;
  };
  // The number can be dragged sideways like in Premiere
  function number(get, put, min = -999, max = 999) {
    const i = el('input', { type: 'text', inputMode: 'numeric', className: 'num' }), to = v => put(Math.max(min, Math.min(max, Math.round(v))));
    syncs.push(() => { if (document.activeElement !== i) i.value = Math.round(get()); });
    i.addEventListener('focus', () => i.select());
    i.addEventListener('keydown', e => { const d = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (e.key === 'Enter') i.blur(); else if (d) { e.preventDefault(); to(get() + d * (e.shiftKey ? 10 : 1)); i.value = Math.round(get()); } });
    i.addEventListener('blur', () => { const v = parseInt(i.value.replace('−', '-'), 10); if (Number.isFinite(v) && v !== Math.round(get())) to(v); sync(); });
    i.addEventListener('pointerdown', e => {
      if (e.button || document.activeElement === i) return;
      e.preventDefault();
      const x0 = e.clientX, v0 = get();
      let moved = false;
      i.setPointerCapture(e.pointerId);
      i.onpointermove = m => { if (!moved && Math.abs(m.clientX - x0) < 3) return; moved = true; to(v0 + (m.clientX - x0) / 2 * Math.max(1, (max - min) / 2000)); sync(); };
      i.onpointerup = i.onpointercancel = () => { i.onpointermove = i.onpointerup = i.onpointercancel = null; if (!moved) i.focus(); };
    });
    return i;
  }
  const slide = (get, put, max, step) => { const i = el('input', { type: 'range', min: 0, max, step }); syncs.push(() => { i.value = get(); }); i.addEventListener('input', () => put(+i.value)); return i; };
  const check = (label, get, put) => { const i = el('input', { type: 'checkbox' }); syncs.push(() => { i.checked = !!get(); }); i.addEventListener('change', () => put(i.checked)); return el('label', { className: 'check' }, i, label); };
  const colour = (get, put, empty) => {
    const i = el('input', { type: 'color' }), auto = empty && button('By the skin', () => { put(''); drawProps(); });
    i.setAttribute('aria-label', 'Colour');
    syncs.push(() => { i.value = get() || '#888888'; auto && (auto.disabled = !get()); });
    i.addEventListener('input', () => { put(i.value); sync(); });
    return el('span', { className: 'colour' }, i, ...(auto ? [auto] : []));
  };
  const labelOf = ref => {
    if (!ref) return 'None';
    const [kind, id] = ref.split(':');
    return kind === 'icon' ? iconNames[id] ?? id : kind === 'data' ? ITEMS[id]?.[0] ?? id : (nameOf(id) ?? id) + (kind === 'face' ? ' (face)' : kind === 'live' ? ' (live portrait)' : kind === 'hero' ? ' (with gear)' : '');
  };
  const actions = () => [['', 'None'], ...host.screens.map(s => ['go:' + s.id, 'Open: ' + s.name]), ...Object.entries(COMMANDS).map(([k, c]) => ['do:' + k, c.name])];

  function drawProps() {
    const list = chosen();
    syncs = [];
    $('tabs').replaceChildren(...[['el', 'Element'], ['screen', 'Screen'], ['data', 'Data'], ['sound', 'Sounds']].map(([id, name]) => { const b = button(name, () => { tab = id; drawProps(); }); b.setAttribute('aria-pressed', id === tab); return b; }));
    const title = tab === 'el' ? list.length > 1 ? 'Selected: ' + list.length : list[0]?.name ?? '' : tab === 'screen' ? screen.name : tab === 'sound' ? 'Shared sounds' : 'Test values';
    $('title').hidden = !title;
    $('title').replaceChildren(el('h2', { textContent: title }));
    const out = tab === 'el' ? elementProps(list) : tab === 'screen' ? screenProps() : tab === 'sound' ? soundProps() : dataProps();
    if (tab === 'el' && list.length) $('title').append(button('Delete', removePicked));
    $('props').replaceChildren(...out.filter(Boolean));
    sync();
  }
  // Choosing a sound with playback. auto = text and sound for "not set", without it only None and sounds can be chosen
  function soundPick(label, get, put, auto) {
    const s = el('select', { className: 'on' }), AUTO = '-', real = () => get() ?? auto?.() ?? '';
    if (auto) s.append(new Option(auto() ? 'Shared: ' + sfx.nameOf(auto()) : 'None', AUTO));
    if (!auto || auto()) s.append(new Option('None', ''));
    s.append(...sfx.options().map(([name, list]) => Object.assign(el('optgroup', {}, ...list.map(([id, text]) => new Option(text, id))), { label: name })));
    syncs.push(() => { s.value = get() ?? (auto ? AUTO : ''); });
    s.addEventListener('change', () => { put(s.value === AUTO ? undefined : s.value); sfx.preview(real()); });
    const f = line(label, s);
    f.classList.add('sound');
    f.append(button(icon('play'), () => sfx.preview(real()), 'Play: ' + label));
    return f;
  }
  function elementSounds(list) {
    const e = list[0], usable = list.every(o => o.type === 'button' || o.cd || o.action);
    const pick = (label, k) => soundPick(label, () => e.snd?.[k], v => change(() => list.forEach(o => { const snd = { ...o.snd }; if (v === undefined) delete snd[k]; else snd[k] = v; if (Object.keys(snd).length) o.snd = snd; else delete o.snd; })), () => sfx.inherited(e, k));
    return [el('h2', { textContent: 'Sounds' }), usable && pick('Press', 'press'), usable && pick('Hover', 'hover'), pick('Entrance', 'enter')];
  }
  function soundProps() {
    const common = (label, key) => soundPick(label, () => sfx.common(key), v => sfx.set(key, v));
    return [
      ...Object.entries(COMMON).flatMap(([title, group]) => [el('h2', { textContent: title }), ...Object.entries(group).map(([k, [name]]) => common(name, k))]),
      el('h2', { textContent: 'Screen opening' }), ...host.screens.map(s => common(s.name, 'open:' + s.id))
    ];
  }
  function elementProps(list) {
    if (!list.length) return [el('p', { className: 'hint', textContent: testing ? 'Click the buttons, slots also work with keys.' : 'Click an element on the canvas.' })];
    const e = list[0], same = list.every(o => o.type === e.type), full = list.some(o => ELEMENTS[o.type].full), get = k => () => e[k], put = (k, key = k) => v => set({ [k]: v }, key + [...picked]);
    const aligns = [['x', 0, 'Left', 'al', 0], ['x', 0.5, 'Centre horizontally', 'ac', 0], ['x', 1, 'Right', 'al', 180], ['y', 0, 'Up', 'al', 90], ['y', 0.5, 'Centre vertically', 'ac', 90], ['y', 1, 'Down', 'al', 270]].map(([ax, k, name, ic, turn]) => { const b = button(icon(ic), () => align(ax, k), name); b.firstChild.style.transform = `rotate(${turn}deg)`; return b; });
    const pins = el('div', { className: 'pins' }, ...['lt', 'ct', 'rt', 'lc', 'cc', 'rc', 'lb', 'cb', 'rb'].map(a => {
      const b = button('', () => { change(() => list.forEach(o => { const b = place(o, W(), H); o.a = a; Object.assign(o, unplace(a, b, W(), H)); })); drawProps(); }, 'Anchor ' + { l: 'left', c: 'centre', r: 'right' }[a[0]] + ' ' + { t: 'top', c: 'centre', b: 'bottom' }[a[1]]);
      b.setAttribute('aria-pressed', e.a === a);
      return b;
    }));
    const move = k => v => { const d = v - e[k]; change(() => list.forEach(o => { o[k] += d; }), k + [...picked]); };
    const props = same ? ELEMENTS[e.type].props.filter(p => !p.when || p.when(e)).map(p => {
      const g = get(p.k), s = put(p.k);
      if (p.type === 'bool') return check(p.label, g, s);
      if (p.type === 'icon') { const b = button(labelOf(e[p.k]), () => openPicker(b, e[p.k], v => { s(v); drawProps(); })); b.className = 'pick'; b.dataset.k = 'icon'; b.prepend(thumb(e[p.k])); return line(p.label, b); }
      const c = p.type === 'text' ? typed(g, s, p.max) : p.type === 'select' ? choice(p.options, g, s) : p.type === 'action' ? choice(actions(), g, s) : p.type === 'num' ? number(g, s, p.min, p.max) : p.type === 'range' ? slide(g, s, p.max, 0.05) : colour(g, s, p.empty);
      if (p.type === 'text') c.dataset.k = p.k;
      return line(p.label, c);
    }) : [];
    const textual = same && ELEMENTS[e.type].props.find(p => p.k === 'text' || p.k === 'label' && e.type === 'bar' && e.shape !== 'icons');
    const values = textual && button('Insert a value from the game', () => showMenu(values, [...Object.entries(VALUES).filter(([k]) => !k.startsWith('cd')), ...Object.entries(NUMBERS), ...Object.entries(ITEMS), ...Object.entries(TEXTS)].map(([k, v]) => [v.name ?? v[0], () => { set({ [textual.k]: (e[textual.k] ? e[textual.k] + ' ' : '') + `{${k}}` }); drawProps(); }])));
    if (values) values.className = 'soft';
    return [
      list.length === 1 && line('Name', typed(get('name'), v => { set({ name: v }, 'name' + e.id); drawLists(); }, 40)),
      ...props, values,
      !full && el('h2', { textContent: 'Position' }),
      !full && el('div', { className: 'spot' }, pins, el('div', { className: 'nums' }, ...[['X', 'x', move('x')], ['Y', 'y', move('y')], ['W', 'w', put('w')], ['V', 'h', put('h')]].map(([n, k, p]) => { const i = number(get(k), p, k === 'x' || k === 'y' ? -999 : 6); i.setAttribute('aria-label', { x: 'X', y: 'Y', w: 'Width', h: 'Height' }[k]); return el('label', {}, n, i); }))),
      !full && el('div', { className: 'aligns' }, ...aligns),
      el('h2', { textContent: 'Behaviour' }),
      line('Visible', choice(Object.entries(CONDITIONS).map(([k, c]) => [k, c[0]]), get('show'), put('show'))),
      line('Entrance', choice(Object.entries(ENTER), get('enter'), v => { put('enter')(v); })),
      line('Motion', choice(Object.entries(IDLE), get('idle'), put('idle'))),
      ...elementSounds(list),
      !full && line('Look', choice([['', 'Shared'], ...Object.entries(SKINS).map(([k, s]) => [k, s.name])], get('skin'), put('skin')))
    ];
  }
  const openSound = () => soundPick('Sound', () => sfx.common('open:' + screen.id), v => sfx.set('open:' + screen.id, v));
  function screenProps() {
    const mine = !base(screen.id), others = host.screens.filter(s => s.id !== screen.id);
    const kill = (mine || own(screen.id) || timer) && button(sure ? 'Really?' : mine ? 'Delete screen' : 'Restore original', () => { if (!sure) { sure = true; drawProps(); setTimeout(() => { if (sure) { sure = false; if (tab === 'screen') drawProps(); } }, 3000); } else drop(screen.id); });
    if (kill) kill.className = 'danger';
    return [
      line('Name', typed(() => screen.name, v => { change(() => { screen.name = v || 'Untitled'; }, 'screen-name'); drawLists(); }, 40)),
      line('Below it is', choice([['', 'Game only'], ...others.map(s => [s.id, s.name])], () => screen.under, v => change(() => { screen.under = v; }))),
      openSound(),
      line('Music', choice([['', 'None'], ...SITUATIONS.map(s => [s.id, s.name])], () => screen.music, v => change(() => { screen.music = v; }))),
      kill
    ];
  }
  function dataProps() {
    const d = () => host.data;
    return [
      ...Object.entries(VALUES).map(([k, v]) => line(v.name, slide(() => d()[k], x => { d()[k] = x; }, v.max, v.max / 100))),
      ...Object.entries(NUMBERS).map(([k, [name, , max]]) => line(name, number(() => d()[k], x => { d()[k] = x; sync(); }, 0, max))),
      line(TEXTS.boss_name[0], typed(() => d().boss_name, v => { d().boss_name = v; }, 40)),
      button('Restore values', () => { host.data = reset(); sync(); })
    ];
  }

  // --- Choosing a picture ---
  let waiting = [];
  function thumb(ref) {
    const c = el('canvas', { width: 24, height: 24 });
    waiting.push({ c, ref });
    return c;
  }
  function paintThumbs() {
    waiting = waiting.filter(({ c, ref }) => {
      if (!ref) return false;
      if (!c.isConnected) return c.age === undefined ? (c.age = 1, true) : c.age++ < 10;
      if (c.offsetParent === null) return true;
      const box = c.getBoundingClientRect();
      if (box.bottom < 0 || box.top > innerHeight) return true;
      const [kind, id] = ref.split(':'), model = kind === 'data' ? host.data[id] : id, img = kind === 'icon' ? glyph(id) : icons.render(model, 24, kind === 'face' || kind === 'live');
      if (!img) return true;
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(img, 0, 0, 24, 24);
      return false;
    });
  }
  function openPicker(anchor, now, put) {
    const box = $('picker'), search = el('input', { type: 'search', placeholder: 'Search' }), body = el('div');
    search.setAttribute('aria-label', 'Search images');
    const beings = models.filter(m => typeOf(m).group === 'beings');
    const flat = PROJECT.hide.includes('model');   // a 2D game has no use for the engine's 3D models
    const sections = [
      ['', [['', 'None']]],
      ['Icons', Object.entries(iconNames).map(([k, n]) => ['icon:' + k, n])],
      ['By what they are wearing', Object.entries(ITEMS).map(([k, [n]]) => ['data:' + k, n])],
      ['Sprites', allSprites().filter(s => !s.hidden).map(s => ['model:' + s.id, s.name ?? s.id])],
      ['Faces', flat ? [] : [['live:' + PROJECT.hero, nameOf(PROJECT.hero) + ', live portrait']].concat(beings.filter(m => m.closeup).map(m => ['face:' + m.id, m.name]))],
      ['Actors', flat ? [] : [['hero:' + PROJECT.hero, nameOf(PROJECT.hero) + ' with gear'], ...beings.map(m => ['model:' + m.id, m.name])]],
      ...['weapons', 'armor'].map(g => [GROUPS[g], models.filter(m => typeOf(m).group === g).map(m => ['model:' + m.id, m.name])])
    ];
    const fillIn = () => {
      const q = search.value.trim().toLowerCase();
      body.replaceChildren(...sections.flatMap(([title, list]) => {
        const shown = list.filter(([, n]) => n.toLowerCase().includes(q));
        return shown.length ? [title && el('h2', { textContent: title }), el('div', { className: 'thumbs' }, ...shown.map(([ref, n]) => { const b = button(ref ? thumb(ref) : 'None', () => { hidePicker(); put(ref); }, n); b.setAttribute('aria-pressed', ref === (now ?? '')); return b; }))].filter(Boolean) : [];
      }));
    };
    search.addEventListener('input', fillIn);
    box.replaceChildren(search, body);
    box.hidden = false;
    fillIn();
    search.focus();
  }
  const hidePicker = () => { $('picker').hidden = true; };
  root.addEventListener('pointerdown', e => { if (!$('picker').contains(e.target)) hidePicker(); });

  function draw() {
    if (!screen) return;
    drawLists();
    drawBar();
    drawProps();
  }

  // --- Controls ---
  $('screen-add').addEventListener('click', () => addScreen());
  $('add').addEventListener('click', addMenu);
  $('play').addEventListener('click', () => test(!testing));
  $('chest').append(...trials.map(([b]) => b));
  const quietly = on => { sfx.mute(on); tune(); remember('mute', on ? '1' : ''); setIcon($('mute'), on ? 'mute' : 'sound'); $('mute').title = on ? 'Unmute sound' : 'Mute sound'; $('mute').setAttribute('aria-label', $('mute').title); };
  $('mute').addEventListener('click', () => quietly(!sfx.muted));
  quietly(!!recall('mute', ''));
  $('undo').addEventListener('click', () => step(undo, redo));
  $('redo').addEventListener('click', () => step(redo, undo));
  $('skin').append(...Object.entries(SKINS).map(([k, s]) => new Option(s.name, k)));
  $('skin').addEventListener('change', e => { host.theme = { id: 'theme', skin: e.target.value }; store.save(host.theme); });
  $('format').append(...Object.keys(FORMATS).map(k => new Option(k, k)));
  $('format').value = format;
  $('format').addEventListener('change', e => { format = e.target.value; remember('format', format); fit(); });
  $('ground').append(...Object.entries(GROUNDS).map(([k, n]) => new Option(n, k)));
  $('ground').value = ground;
  $('ground').addEventListener('change', e => { ground = e.target.value; remember('ground', ground); fit(); });
  for (const s of root.querySelectorAll('.bar select')) s.className = 'on';

  // In this view keys belong only to it, the 3D editor below does not get them
  addEventListener('keydown', e => {
    if (!active || e.key === 'Tab') return;
    const menu = document.getElementById('menu');
    if (e.key === 'Escape') { if (!menu.hidden) return; if (!$('picker').hidden) hidePicker(); else if (testing) { if (ui.key('Escape')) { e.preventDefault(); e.stopPropagation(); } else test(false); } else if (picked.size) { picked.clear(); draw(); } return; }
    if (e.target.matches?.('input:not([type=range],[type=checkbox],[type=color])')) return;
    if (!menu.contains(e.target)) e.stopPropagation();
    if (e.target.closest?.('#menu')) return;
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (testing) { if (!mod && ui.key(e.key)) e.preventDefault(); return; }
    if (mod) {
      const run = { z: () => e.shiftKey ? step(redo, undo) : step(undo, redo), y: () => step(redo, undo), d: duplicate, c: () => { if (picked.size) clip = structuredClone(chosen()); }, v: () => { if (clip) insert(clip, 8); }, a: () => select(screen.els.filter(o => !o.lock && !o.hide && !ELEMENTS[o.type].full).map(o => o.id)), g: () => { if (picked.size) group(!e.shiftKey); } }[k];
      if (run) { e.preventDefault(); run(); }
      return;
    }
    if (e.target.matches?.('select, input[type=range]')) return;
    const way = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
    if (way && picked.size) { e.preventDefault(); const n = e.shiftKey ? 10 : 1; change(() => chosen().forEach(o => { o.x += way[0] * n; o.y += way[1] * n; }), 'nudge' + [...picked]); sync(); }
    else if (k === 'delete' || k === 'backspace') { e.preventDefault(); removePicked(); }
  }, true);
  addEventListener('pagehide', flush);
  new ResizeObserver(() => { if (active) fit(); }).observe(stage);

  // Full-screen effects with a condition would be in the way while editing, they show once selected
  const quiet = e => !testing && ELEMENTS[e.type].full && e.show && !picked.has(e.id) && !CONDITIONS[e.show][1](host.data);
  let last = 0, idle = 0;
  function frame(now) {
    if (!active) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    if (testing && !host.screens.find(s => s.id === ui.screen)?.under && ui.screen === 'hud') { fight(host.data, dt); if (tab === 'data') sync(); }
    if (testing) sfx.watch(host.data);
    icons.step();
    paintThumbs();
    idle += dt;
    if (backdrop && idle > 0.03) { backdrop.step(ui.screen === 'hud' || !testing ? idle : idle * 0.3, Object.values(WEAR).map(k => host.data[k]).filter(Boolean)); if (ground === 'game') backdrop.draw(screen.pan); idle = 0; }
    $('back').hidden = ground !== 'game' || !backdrop;
    gUi.setTransform(sharp, 0, 0, sharp, 0, 0);
    gUi.clearRect(0, 0, W(), H);
    ui.draw(gUi, W(), H, dt, quiet);
    drawOver();
  }
  loadFonts();
  return {
    show(which) {
      const first = !active;
      active = true;
      if (!screen || which && which !== screen.id) open(which ?? 'hud'); else { draw(); onHash(screen.id); }
      if (first) {
        if (!backdrop && !PROJECT.hide.includes('model')) try { backdrop = createBackdrop($('back'), models); } catch (e) { console.error(e); }
        fit();
        requestAnimationFrame(frame);
      }
    },
    hide() { active = false; if (testing) test(false); flush(); hidePicker(); }
  };
}

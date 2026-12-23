// Sounds view: library on the left, wave and tracks in the middle, properties on the right
import { WAVES, LAYER, layerOf, masterOf, renderLayer, render, dryLength, RATE } from './synth.js';
import { sounds, places, PARTS } from './sounds.js';
import { createPlayer } from './player.js';
import { el, track, drawWave, drawSpectrum, drawRuler } from './tracks.js';
import { createFolders, showMenu } from '../lib/library.js';
import { openStore } from '../lib/store.js';
import { isFolders } from '../lib/clip.js';
import { setIcon } from '../lib/editor.js';
import { createMusicView } from './music-view.js';
import { SONGS } from './music.js';
import { createAdaptiveView } from './adaptive-view.js';
import { CUES } from './adaptive.js';
import { canFilm, film, toMp3 } from './files.js';
import { breathe, createDownload, fileName, project, zip } from '../lib/download.js';

const HTML = `
<nav class="lib" id="z-lib" aria-label="Sounds"><div id="z-kind" class="tabs"></div><div id="z-list" class="stories"></div><div id="z-songs" class="stories" hidden></div><div id="z-cues" class="stories" hidden></div><div id="z-add" class="foot"></div></nav>
<main id="z-editor" class="waves">
  <div class="line"><span class="gutter"></span><canvas id="z-ruler"></canvas></div>
  <div class="line big"><span class="gutter">Wave</span><canvas id="z-wave"></canvas></div>
  <div class="line mid"><span class="gutter">Spectrum</span><canvas id="z-spec"></canvas></div>
  <div class="bar">
    <span class="group">
      <button id="z-play" class="round" type="button" title="Play (space)" aria-label="Play"><svg><use href="#i-play"/></svg></button>
      <button id="z-loop" type="button" title="Loop" aria-label="Loop" aria-pressed="false"><svg><use href="#i-loop"/></svg></button>
      <button id="z-dice" type="button" title="Vary randomly" aria-label="Vary randomly"><svg><use href="#i-dice"/></svg></button>
      <button id="z-undo" type="button" title="Undo (Ctrl+Z)" aria-label="Undo"><svg><use href="#i-undo"/></svg></button>
    </span>
    <span class="group clip">
      <input id="z-name" type="text" maxlength="40" aria-label="Sound name">
      <span id="z-state" role="status"></span>
      <button id="z-reset" type="button"></button>
    </span>
  </div>
  <div id="z-tracks"></div>
  <div class="foot"><button id="z-more" type="button"><svg><use href="#i-plus"/></svg>Layer</button></div>
  <i id="z-head" hidden></i>
</main>
<aside id="z-side" class="side" aria-label="Sound properties"><div class="tabs" id="z-tabs"></div><div class="head" id="z-title"></div><div id="z-props"></div></aside>
<main id="z-music" class="waves" hidden></main>
<aside id="z-mix" class="side" aria-label="Situation properties" hidden></aside>
<main id="z-adaptive" class="waves" hidden></main>
<aside id="z-follow" class="side" aria-label="Layer properties" hidden></aside>
<svg hidden>
  <symbol id="i-loop" viewBox="0 0 16 16"><path d="M11 1l3.500 3L11 7V5H5a2 2 0 0 0-2 2v1H1V7a4 4 0 0 1 4-4h6zM5 15l-3.500-3L5 9v2h6a2 2 0 0 0 2-2V8h2v1a4 4 0 0 1-4 4H5z"/></symbol>
  <symbol id="i-dice" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M3 1.500h10A1.500 1.500 0 0 1 14.500 3v10a1.500 1.500 0 0 1-1.500 1.500H3A1.500 1.500 0 0 1 1.500 13V3A1.500 1.500 0 0 1 3 1.500zM5 4a1.300 1.300 0 1 0 0 2.600A1.300 1.300 0 0 0 5 4zm6 5.400a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600zM8 6.700a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600z"/></symbol>
</svg>`;

// Properties: [key, name, min, max, step, unit, logarithmic, when to show]
const pitched = l => l.wave !== 'noise', singing = l => l.wave === 'voice', tonal = l => !['noise', 'crackle'].includes(l.wave);
const LAYER_PROPS = {
  'Volume': [['vol', 'Strength', 0, 1, 0.01], ['attack', 'Rise', 0.001, 1.5, 0.001, ' s', true], ['fade', 'Decay', 0, 8, 0.1], ['len', 'Length', 0.02, 4, 0.01, ' s', true], ['at', 'Start', 0, 4, 0.01, ' s']],
  'Height': [['from', 'From', 20, 4000, 1, ' Hz', true, pitched], ['to', 'To', 20, 4000, 1, ' Hz', true, pitched], ['speed', 'Speed of change', 1, 8, 0.1, '', false, pitched], ['vib', 'Vibrato', 0, 12, 0.1, '', false, tonal], ['vibRate', 'Vibrato speed', 0.5, 30, 0.5, ' Hz', false, l => tonal(l) && l.vib > 0], ['rough', 'Roughness', 0, 1, 0.01, '', false, tonal]],
  'Voice': [['mouth', 'Mouth at the start', 0, 1, 0.01, '', false, singing], ['mouthTo', 'Mouth at the end', 0, 1, 0.01, '', false, singing], ['size', 'Size of the character', 0.5, 2, 0.01, '', false, singing]],
  'Filter': [['lp', 'Treble at the start', 60, 18000, 1, ' Hz', true], ['lpTo', 'Treble at the end', 60, 18000, 1, ' Hz', true], ['res', 'Resonance', 0, 1, 0.01], ['hp', 'Cut bass', 20, 8000, 1, ' Hz', true]],
  'Extra': [['drive', 'Distortion', 0, 1, 0.01], ['times', 'Repeats', 1, 12, 1, '×'], ['every', 'Spacing', 0.02, 1, 0.01, ' s', true, l => l.times > 1]]
};
const MASTER_PROPS = {
  'Full shot': [['vol', 'Volume', 0, 1, 0.01], ['pitch', 'Pitch shift', -24, 24, 0.5], ['vary', 'Random pitch', 0, 6, 0.1]],
  'Effects': [['crush', 'Pixelation', 0, 1, 0.01], ['echo', 'Echo', 0, 0.9, 0.01], ['echoTime', 'Echo spacing', 0.03, 0.8, 0.01, ' s', false, m => m.echo > 0], ['room', 'Room', 0, 1, 0.01], ['roomSize', 'Room size', 0, 1, 0.01, '', false, m => m.room > 0]]
};

export function createSoundView(root, onHash) {
  root.innerHTML = HTML;
  const $ = id => root.querySelector('#z-' + id), player = createPlayer();
  let saved = [], id, sound = null, pick = 0, tab = 'layer', loop = false, undo = [], lastEdit = 0, timer = null, data = new Float32Array(1), span = 1, active = false, sliders = [], cache = new Map(), queued = false, sure = false;

  const store = openStore(list => { saved = list; refresh(); }, s => { if (!timer) $('state').textContent = s; }, 'sounds', c => isFolders(c) || typeof c?.name === 'string' && Array.isArray(c.layers) && c.layers.length > 0 && c.layers.every(l => WAVES[l?.wave]));
  const own = i => saved.find(c => c.id === i && c.layers), base = i => sounds.find(s => s.id === i), get = i => own(i) ?? base(i);
  const all = () => [...sounds.map(s => get(s.id)), ...saved.filter(c => c.layers && !base(c.id)).sort((a, b) => a.name.localeCompare(b.name, 'en'))];

  // Only the changed layer is recomputed
  function layerWave(l, seed) {
    const { name, at, mute, ...rest } = l, key = seed + JSON.stringify(rest);
    if (!cache.has(key)) { if (cache.size > 80) cache.clear(); cache.set(key, renderLayer(l, seed)); }
    return cache.get(key);
  }
  function compute() { data = render(sound, { layerWave }); }
  const fit = () => { span = Math.ceil(Math.max(data.length / RATE, dryLength(sound), 0.1) * 1.08 * 20) / 20; };

  function play() { player.play(sound, { data, loop, onEnd: showPlay }); showPlay(); }
  const showPlay = () => { const on = player.at() !== null; setIcon($('play'), on ? 'pause' : 'play'); $('play').setAttribute('aria-label', on ? 'Stop' : 'Play'); };
  const toggle = () => { if (player.at() !== null) { player.stop(); showPlay(); } else play(); };

  function flush() {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    store.save({ id, kind: 'sound', name: sound.name, layers: sound.layers, master: sound.master ?? {} });
  }
  function change(fn, first = Date.now() - lastEdit > 500) {
    if (first) { undo.push(JSON.stringify(sound)); if (undo.length > 80) undo.shift(); }
    lastEdit = Date.now();
    fn();
    $('state').textContent = 'Saving…';
    clearTimeout(timer);
    timer = setTimeout(flush, 500);
    $('undo').disabled = !undo.length;
    if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; compute(); paint(); if (loop && player.at() !== null) play(); }); }
  }
  // After an edit is finished the sound plays by itself
  const settle = () => requestAnimationFrame(() => { compute(); fit(); draw(); play(); });

  function open(next, sing = true) {
    flush();
    id = next;
    sound = structuredClone(get(id) ?? sounds[0]);
    id = sound.id;
    sound.master ??= {};
    pick = 0;
    undo = [];
    sure = false;
    $('state').textContent = '';
    compute();
    fit();
    draw();
    if (sing) play(); else { player.stop(); showPlay(); }
    if (active) onHash(id);
  }
  // A change from the database (another window) is applied when nobody is editing here
  function refresh() {
    if (!sound) return;
    const now = get(id);
    if (!now) return open(sounds[0].id, false);
    if (!timer && JSON.stringify([now.name, now.layers, now.master ?? {}]) !== JSON.stringify([sound.name, sound.layers, sound.master])) {
      sound = structuredClone({ ...now, master: now.master ?? {} });
      pick = Math.min(pick, sound.layers.length - 1);
      compute();
      fit();
      return draw();
    }
    drawList();
    drawBar();
  }
  const fresh = () => 'z' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function add(from, place) {
    flush();
    const c = { ...structuredClone(from), id: fresh(), kind: 'sound' };
    store.save(c);
    place?.(c.id);
    open(c.id);
    $('name').focus();
    $('name').select();
  }

  const folders = createFolders({ save: c => store.save(c), redraw: () => drawList(), box: $('list'), foot: $('add'), folderMore: (f, keys) => [asZip(`Download ${keys.length} MP3 in a ZIP`, f, [{ name: f, keys }])] });
  // --- Files
  const live = i => i === id ? sound : get(i), wave = i => i === id ? data : render(live(i));
  const asMp3 = (name, i) => downloads.entry(name, async () => [fileName(live(i).name) + '.mp3', await toMp3([wave(i)])]);
  const asZip = (name, title, groups) => downloads.entry(name, async say => {
    const files = [], n = groups.reduce((s, g) => s + g.keys.length, 0);
    for (const g of groups) for (const i of g.keys) { say(`${files.length + 1} of ${n}`); await breathe(); files.push([`${g.name ?? 'Other'}/${live(i).name}.mp3`, await toMp3([wave(i)])]); }
    return [fileName(project(), title) + '.zip', await zip(files)];
  });
  const asVideo = (name, title, groups) => canFilm && downloads.entry(name, async say => {
    const list = [];
    for (const g of groups) { const items = []; for (const i of g.keys) { await breathe(); items.push({ name: live(i).name, data: wave(i) }); } list.push({ name: g.name ?? 'Other', items }); }
    return [fileName(project(), title) + '.mp4', await film(`${project()} / ${title}`, list, say)];
  });
  const downloads = createDownload($('lib'), () => {
    if (music.open) return music.downloads(downloads.entry);
    if (adaptive?.open) return adaptive.downloads(downloads.entry);
    const groups = folders.groups(), mine = groups.find(g => g.keys.includes(id)), f = mine?.name;
    return ['This sound', asMp3(`${sound.name}, MP3`, id), ...(f ? ['Folder ' + f, asZip('MP3 in a ZIP', f, [mine]), asVideo('Video with names', f, [mine])] : []), 'Everything', asZip('All sounds, MP3 in a ZIP', 'sounds', groups), asVideo('Video of all sounds', 'Sounds', groups)];
  });
  function drawList() {
    folders.draw({ id: 'sounds', folders: { sound: places } }, 'sound', saved, all().map(s => ({
      key: s.id, name: s.id === id ? sound.name : s.name, on: s.id === id, open: () => s.id === id ? play() : open(s.id),
      more: [['Duplicate', () => add({ ...(s.id === id ? sound : s), name: s.name + ' 2' })], asMp3('Download MP3', s.id)]
    })), { label: 'New sound', make: place => add({ name: 'Sound ' + (all().length - sounds.length + 1), layers: [PARTS['Blow']], master: {} }, place) });
  }
  function drawBar() {
    if (document.activeElement !== $('name')) $('name').value = sound.name;
    const builtin = !!base(id);
    $('reset').hidden = builtin && !own(id) && !timer;
    $('reset').textContent = sure ? 'Really?' : builtin ? 'Restore original' : 'Delete';
    $('reset').className = builtin ? '' : 'danger';
    $('undo').disabled = !undo.length;
  }
  function paint() {
    drawRuler($('ruler'), span);
    drawWave($('wave'), data, span, '#4ea1ff', true);
    drawSpectrum($('spec'), data, span);
  }
  function drawTracks() {
    const rows = sound.layers.map((l, i) => track(l, {
      span, wave: layerWave(l, 1 + i * 977), on: i === pick && tab === 'layer',
      pick: () => { pick = i; tab = 'layer'; drawTracks(); drawProps(); },
      mute: () => { change(() => { l.mute = !l.mute; }, true); settle(); },
      change: (v, first) => change(() => Object.assign(l, v), first),
      done: () => { pick = i; tab = 'layer'; settle(); }
    }));
    $('tracks').replaceChildren(...rows.map(r => r.row));
    rows.forEach(r => r.paint());
  }

  function slider(target, full, [key, name, min, max, step, unit = '', log]) {
    const sid = 'z-s' + sliders.length, digits = (String(step).split('.')[1] ?? '').length, value = () => full()[key];
    const to = v => log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min), from = x => log ? min * Math.pow(max / min, x) : min + x * (max - min);
    const range = el('input', { type: 'range', id: sid, min: 0, max: 1, step: 0.001 }), num = el('input', { type: 'text', inputMode: 'decimal' });
    num.setAttribute('aria-label', name);
    const put = v => { change(() => { target()[key] = +Math.min(max, Math.max(min, Math.round(v / step) * step)).toFixed(digits); }); sync(); };
    const done = () => { settle(); };
    range.addEventListener('input', () => put(from(+range.value)));
    range.addEventListener('change', done);
    const typed = () => { const v = parseFloat(num.value.replace(',', '.').replace('−', '-')); if (Number.isFinite(v) && Math.abs(v - value()) > step / 2) { put(v); done(); } };
    num.addEventListener('keydown', e => {
      const dir = { ArrowUp: 1, ArrowDown: -1 }[e.key];
      if (e.key === 'Enter') num.blur();
      else if (dir) { e.preventDefault(); put(value() + dir * (log ? Math.max(step, value() * 0.03) : step) * (e.shiftKey ? 10 : 1)); num.value = value().toFixed(digits); }
    });
    num.addEventListener('focus', () => { num.value = value().toFixed(digits); num.select(); });
    num.addEventListener('blur', () => { typed(); sync(); });
    // The number can be dragged sideways like in Premiere
    num.addEventListener('pointerdown', e => {
      if (e.button || document.activeElement === num) return;
      e.preventDefault();
      const x0 = e.clientX, v0 = to(value());
      let moved = false;
      num.setPointerCapture(e.pointerId);
      num.onpointermove = m => { const d = m.clientX - x0; if (!moved && Math.abs(d) < 3) return; moved = true; put(from(Math.min(1, Math.max(0, v0 + d / 250)))); };
      num.onpointerup = num.onpointercancel = () => { num.onpointermove = num.onpointerup = num.onpointercancel = null; if (moved) done(); else num.focus(); };
    });
    sliders.push(() => { const v = value(); range.value = to(v); if (document.activeElement !== num) num.value = v.toFixed(digits) + unit; });
    return el('div', { className: 'slider' }, el('label', { htmlFor: sid, textContent: name }), num, range);
  }
  const sync = () => sliders.forEach(f => f());
  const button = (text, on, click) => { const b = el('button', { type: 'button', textContent: text }); if (on !== null) b.setAttribute('aria-pressed', on); b.addEventListener('click', click); return b; };
  function groups(props, target, full) {
    return Object.entries(props).flatMap(([title, list]) => {
      const shown = list.filter(p => !p[7] || p[7](full()));
      return shown.length ? [el('h2', { textContent: title }), ...shown.map(p => slider(target, full, p))] : [];
    });
  }
  function drawProps() {
    sliders = [];
    $('tabs').replaceChildren(...[['layer', 'Layer'], ['master', 'Whole sound']].map(([t, n]) => button(n, t === tab, () => { tab = t; drawTracks(); drawProps(); })));
    if (tab === 'master') {
      $('title').replaceChildren(el('h2', { textContent: sound.name }));
      $('props').replaceChildren(...groups(MASTER_PROPS, () => sound.master, () => masterOf(sound)));
      return sync();
    }
    const l = () => sound.layers[pick], name = el('input', { type: 'text', value: layerOf(l()).name ?? WAVES[l().wave], maxLength: 30 });
    name.setAttribute('aria-label', 'Layer name');
    name.addEventListener('change', () => { change(() => { l().name = name.value.trim() || WAVES[l().wave]; }, true); drawTracks(); });
    const copy = button('Copy', null, () => { change(() => { sound.layers.splice(++pick, 0, structuredClone(sound.layers[pick - 1])); }, true); settle(); });
    const drop = button('Delete', null, removeLayer);
    drop.disabled = sound.layers.length < 2;
    $('title').replaceChildren(name, copy, drop);
    const wave = el('div', { className: 'presets' }, ...Object.entries(WAVES).map(([w, n]) => button(n, w === l().wave, () => { change(() => { l().wave = w; }, true); settle(); })));
    const body = groups(LAYER_PROPS, l, () => layerOf(l())), follow = el('input', { type: 'checkbox', checked: !!l().follow });
    follow.addEventListener('change', () => { change(() => { l().follow = follow.checked; }, true); settle(); });
    $('props').replaceChildren(wave, ...body);
    [...$('props').querySelectorAll('h2')].find(h => h.textContent === 'Filter').after(el('label', { className: 'check' }, follow, 'By loudness (swings)'));
    sync();
  }
  function removeLayer() {
    if (sound.layers.length < 2) return;
    change(() => { sound.layers.splice(pick, 1); pick = Math.min(pick, sound.layers.length - 1); }, true);
    settle();
  }
  function draw() { drawList(); drawBar(); paint(); drawTracks(); drawProps(); }

  function back() {
    if (!undo.length) return;
    const old = JSON.parse(undo.pop());
    change(() => { sound = old; }, false);
    lastEdit = 0;
    pick = Math.min(pick, sound.layers.length - 1);
    settle();
  }
  // The dice changes the colour of the sound, layer timing stays
  function dice() {
    const by = (v, k) => v * Math.pow(2, (Math.random() * 2 - 1) * k), lim = (v, a, b) => Math.min(b, Math.max(a, v)), r = v => Math.round(v * 1000) / 1000;
    change(() => sound.layers.forEach(l => {
      const f = layerOf(l), k = by(1, 0.4);
      if (pitched(f)) { l.from = Math.round(lim(f.from * k, 20, 4000)); l.to = Math.round(lim(by(f.to * k, 0.25), 20, 4000)); }
      if (f.lp < LAYER.lp) l.lp = Math.round(lim(by(f.lp, 0.6), 60, 18000));
      if (f.lpTo < LAYER.lpTo) l.lpTo = Math.round(lim(by(f.lpTo, 0.6), 60, 18000));
      l.len = r(lim(by(f.len, 0.25), 0.02, 4));
      l.vol = r(lim(by(f.vol, 0.3), 0.05, 1));
      l.fade = r(lim(by(f.fade, 0.4), 0, 8));
      if (singing(f)) { l.mouth = r(lim(f.mouth + Math.random() * 0.4 - 0.2, 0, 1)); l.mouthTo = r(lim(f.mouthTo + Math.random() * 0.4 - 0.2, 0, 1)); }
    }), true);
    settle();
  }

  $('play').addEventListener('click', toggle);
  $('loop').addEventListener('click', () => { loop = !loop; $('loop').setAttribute('aria-pressed', loop); if (player.at() !== null || loop) play(); });
  $('dice').addEventListener('click', dice);
  $('undo').addEventListener('click', back);
  $('name').addEventListener('input', e => { change(() => { sound.name = e.target.value.trim() || 'Untitled'; }); drawList(); });
  $('name').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
  $('more').addEventListener('click', () => showMenu($('more'), Object.entries(PARTS).map(([n, p]) => [n, () => { change(() => { sound.layers.push(structuredClone(p)); pick = sound.layers.length - 1; tab = 'layer'; }, true); settle(); }])));
  $('reset').addEventListener('click', () => {
    if (!sure) { sure = true; drawBar(); setTimeout(() => { sure = false; if (sound) drawBar(); }, 3000); return; }
    sure = false;
    clearTimeout(timer);
    timer = null;
    const gone = id, next = base(id) ? id : sounds[0].id;
    sound = null;
    store.remove(gone);
    open(next, false);
  });
  // In this view keys belong only to it, the 3D editor below does not get them
  addEventListener('keydown', e => {
    if (!active || e.key === 'Escape' || e.key === 'Tab') return;
    const typing = e.target.matches?.('input:not([type=range],[type=checkbox])');
    if (typing) return;
    if (!document.getElementById('menu').contains(e.target)) e.stopPropagation();
    const mod = e.ctrlKey || e.metaKey;
    const other = music.open ? music : adaptive?.open ? adaptive : null;
    if (other) {
      if (mod || e.altKey) return;
      if (e.key === ' ') { e.preventDefault(); if (!e.repeat) other.toggle(); }
      else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.type !== 'range') { e.preventDefault(); other.step(e.key === 'ArrowDown' ? 1 : -1); }
      return;
    }
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); return back(); }
    if (mod || e.altKey || e.target.closest?.('#menu')) return;
    if (e.key === ' ') { e.preventDefault(); if (!e.repeat) toggle(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (tab === 'layer') removeLayer(); }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.type !== 'range') {
      const rows = [...$('list').querySelectorAll('.row:not(.folder)')].filter(r => r.offsetParent), i = rows.findIndex(r => r.classList.contains('on'));
      e.preventDefault();
      rows[i + (e.key === 'ArrowDown' ? 1 : -1)]?.firstChild.click();
      $('list').querySelector('.row.on')?.scrollIntoView({ block: 'nearest' });
    }
  }, true);
  addEventListener('keyup', e => { if (active && e.key === ' ' && e.target.matches?.('button')) e.preventDefault(); }, true);
  addEventListener('pagehide', flush);
  new ResizeObserver(() => { if (active && sound) { paint(); drawTracks(); } }).observe(root);

  // Sounds | Music | Adaptive tabs, the last two only in projects that have some. Music keeps playing on the Sounds tab so a sound can be heard over it.
  const music = createMusicView({ list: $('songs'), main: $('music'), side: $('mix') });
  const adaptive = CUES.length ? createAdaptiveView({ list: $('cues'), main: $('adaptive'), side: $('follow') }) : null;
  const known = which => which === 'music' && SONGS.length > 0 || which === 'adaptive' && !!adaptive ? which : '';
  function showKind(kind) {   // '' = sounds
    const on = kind === 'music';
    for (const k of ['list', 'add', 'editor', 'side']) $(k).hidden = !!kind;
    for (const k of ['songs', 'music', 'mix']) $(k).hidden = !on;
    for (const k of ['cues', 'adaptive', 'follow']) $(k).hidden = kind !== 'adaptive';
    $('kind').replaceChildren(button('Sounds', !kind, () => { showKind(''); if (!sound) open(sounds[0].id, false); else draw(); onHash(id); }), ...(SONGS.length ? [button('Music', on, () => { showKind('music'); onHash('music'); })] : []), ...(adaptive ? [button('Adaptive', kind === 'adaptive', () => { showKind('adaptive'); onHash('adaptive'); })] : []));
    if (kind) { player.stop(); showPlay(); }
    if (on) music.show(); else music.hide();
    if (kind === 'adaptive') adaptive.show(); else adaptive?.hide();
  }

  function frame() {
    if (!active) return;
    const t = player.at(), lane = $('wave');
    $('head').hidden = t === null;
    if (t !== null) $('head').style.left = lane.offsetLeft + Math.min(1, t / span) * lane.clientWidth + 'px';
    requestAnimationFrame(frame);
  }
  return {
    show(which) {
      const first = !active;
      active = true;
      const kind = known(which);
      if (which === 'music' || which === 'adaptive') which = undefined;
      showKind(kind);
      if (kind) onHash(kind);
      else if (!sound || which && which !== id) open(which ?? id, false); else { draw(); onHash(id); }
      if (first) { frame(); $('list').querySelector('.row.on')?.scrollIntoView({ block: 'nearest' }); }
    },
    hide() { active = false; flush(); player.stop(); showPlay(); music.hide(); music.stop(); adaptive?.hide(); }
  };
}

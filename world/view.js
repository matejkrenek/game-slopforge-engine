// World view: worlds and layers on the left, 3D in the middle, seeds at the bottom, properties of the selected layer on the right
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import models from '../models/index.js';
import { icon, row, showMenu } from '../lib/library.js';
import { openStore } from '../lib/store.js';
import { generate } from './generator.js';
import { buildWorld } from './builder.js';
import { createImage } from './image.js';
import { drawMap, hex } from './map.js';
import { BIOMES, CHESTS, LAYERS, LIQUIDS, complete, worlds } from './rules.js';

const HTML = `
<nav class="lib" aria-label="Worlds"><div class="head"><h2>Worlds</h2></div><div id="v-worlds"></div><div id="v-add" class="foot"></div><div class="head"><h2>Layers</h2></div><div id="v-layers" class="stories"></div></nav>
<main id="v-stage">
  <div class="v-tools">
    <button id="v-all" type="button" title="Whole world (F)" aria-label="Whole world"><svg><use href="#i-v-all"/></svg></button>
    <button id="v-start" type="button" title="View from the start (S)" aria-label="View from the start"><svg><use href="#i-v-start"/></svg></button>
    <button id="v-top" type="button" title="From above (T)" aria-label="From above"><svg><use href="#i-v-top"/></svg></button>
    <button id="v-reach" type="button" title="Unreachable places" aria-label="Unreachable places" aria-pressed="false"><svg><use href="#i-v-reach"/></svg></button>
    <button id="v-pixel" type="button" title="Pixels" aria-label="Pixels" aria-pressed="true"><svg><use href="#i-pixel"/></svg></button>
  </div>
  <p id="v-msg">Building the world…</p>
</main>
<aside class="side" aria-label="Layer properties"><div class="head"><h2 id="v-title"></h2><button id="v-default" type="button">Defaults</button></div><div id="v-props"></div></aside>
<section id="v-seeds" aria-label="Seeds">
  <div class="bar">
    <span class="group"><button id="v-dice" class="round" type="button" title="New seeds (space)" aria-label="New seeds"><svg><use href="#i-v-dice"/></svg></button>
    <button id="v-undo" type="button" title="Undo (Ctrl+Z)" aria-label="Undo"><svg><use href="#i-undo"/></svg></button></span>
    <label class="v-seed">Seed <input id="v-seed" type="text" maxlength="24" spellcheck="false"></label>
    <span id="v-stats"></span>
    <span class="group clip"><input id="v-name" type="text" maxlength="40" aria-label="World name"><span id="v-state" role="status"></span></span>
  </div>
  <div id="v-strip"></div>
</section>
<svg hidden>
  <symbol id="i-v-all" viewBox="0 0 16 16"><path d="M1 1h5v2H3v3H1zM10 1h5v5h-2V3h-3zM1 10h2v3h3v2H1zM13 10h2v5h-5v-2h3zM5.500 5.500h5v5h-5z"/></symbol>
  <symbol id="i-v-start" viewBox="0 0 16 16"><path d="M3 1h2v1h8l-2.500 3.500L13 9H5v6H3z"/></symbol>
  <symbol id="i-v-top" viewBox="0 0 16 16"><path d="M8 1l4 4H9.200v3H6.800V5H4zM2 9.500h12v5H2zm1.700 1.700v1.600h8.600v-1.600z" fill-rule="evenodd"/></symbol>
  <symbol id="i-v-reach" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M8 1a7 7 0 1 1 0 14A7 7 0 0 1 8 1zm0 2a5 5 0 0 0-4 8l7-7a5 5 0 0 0-3-1zm4 2-7 7a5 5 0 0 0 7-7z"/></symbol>
  <symbol id="i-v-dice" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M3 1.500h10A1.500 1.500 0 0 1 14.500 3v10a1.500 1.500 0 0 1-1.500 1.500H3A1.500 1.500 0 0 1 1.500 13V3A1.500 1.500 0 0 1 3 1.500zM5 4a1.300 1.300 0 1 0 0 2.600A1.300 1.300 0 0 0 5 4zm6 5.400a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600zM8 6.700a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600z"/></symbol>
  <symbol id="i-v-eye" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M8 3c3.500 0 6 2.500 7.500 5-1.500 2.500-4 5-7.500 5S2 10.500.5 8C2 5.500 4.500 3 8 3zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm0 1.700a1.300 1.300 0 1 1 0 2.600 1.300 1.300 0 0 1 0-2.600z"/></symbol>
</svg>`;
const SHOWN = ['terrain', 'water', 'objects', 'buildings', 'crates', 'enemies'], STRIP = 8;   // layers that can be hidden
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const dice = () => String(1 + Math.floor(Math.random() * 99999));


export function createWorldView(root, onHash) {
  root.innerHTML = HTML;
  const $ = id => root.querySelector('#v-' + id), stage = $('stage'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let saved = [], cur = null, layer = 'terrain', undo = [], lastEdit = 0, timer = null, active = false, sliders = [], hidden = new Set(), seeds = [], built = null, data = null, queued = false, showReach = false, clock = 0, turn = 0, stripTimer;

  // --- Stored worlds; an edited default world keeps its id and wins
  const store = openStore(list => { saved = list; refresh(); }, s => { if (!timer) $('state').textContent = s; }, 'worlds', c => typeof c?.name === 'string' && c.rules && typeof c.rules === 'object');
  const base = id => worlds.find(w => w.id === id), own = id => saved.find(w => w.id === id), get = id => own(id) ?? base(id);
  const all = () => [...worlds.map(w => get(w.id)), ...saved.filter(w => !base(w.id)).sort((a, b) => a.name.localeCompare(b.name, 'en'))];
  const copy = w => ({ id: w.id, name: w.name, seed: String(w.seed ?? 1), rules: complete(w.rules) }), text = w => JSON.stringify(copy(w));
  const flush = () => { if (!timer) return; clearTimeout(timer); timer = null; store.save({ kind: 'world', ...structuredClone(cur) }); };
  function change(fn, first = Date.now() - lastEdit > 500, scene = true) {
    if (first) { undo.push(JSON.stringify(cur)); if (undo.length > 80) undo.shift(); }
    lastEdit = Date.now();
    fn();
    $('state').textContent = 'Saving…';
    clearTimeout(timer);
    timer = setTimeout(flush, 600);
    $('undo').disabled = !undo.length;
    if (scene) rebuild();
  }
  function back() {
    if (!undo.length) return;
    const was = JSON.parse(undo.pop()), n = undo.length;
    change(() => { cur = was; }, false);
    undo.length = n;
    lastEdit = 0;
    if (!seeds.includes(cur.seed)) seeds = [cur.seed, ...seeds.slice(1)];
    draw();
  }
  function open(id) {
    flush();
    cur = copy(get(id) ?? worlds[0]);
    undo = [];
    seeds = [cur.seed, ...Array.from({ length: STRIP - 1 }, dice)];
    $('state').textContent = '';
    draw();
    rebuild(true);
    if (active) onHash(cur.id);
  }
  function refresh() {
    if (!cur) return;
    const now = get(cur.id);
    if (!now) return open(worlds[0].id);
    if (!timer && text(now) !== text(cur)) { cur = copy(now); if (!seeds.includes(cur.seed)) seeds[0] = cur.seed; draw(); return rebuild(); }
    drawWorlds();
  }
  function add() {
    flush();
    const c = { ...copy(cur), id: 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: cur.name + ' ' + cur.seed };
    store.save({ kind: 'world', ...c });
    open(c.id);
    $('name').focus();
    $('name').select();
  }
  function remove(w) { const mine = cur.id === w.id; if (mine) { clearTimeout(timer); timer = null; } store.remove(w.id); if (mine) open(get(w.id) ? w.id : worlds[0].id); }

  // --- 3D
  let gl, scene, over, camera, controls, image, marks;
  function setup() {
    gl = new THREE.WebGLRenderer({ antialias: true });
    gl.setPixelRatio(Math.min(devicePixelRatio, 2));
    gl.shadowMap.enabled = true;
    stage.prepend(gl.domElement);
    scene = new THREE.Scene();
    over = new THREE.Scene();
    const c = el('canvas', { width: 2, height: 256 }), g = c.getContext('2d'), fill = g.createLinearGradient(0, 0, 0, 256);
    fill.addColorStop(0, '#4c4c4c');
    fill.addColorStop(1, '#858585');
    g.fillStyle = fill;
    g.fillRect(0, 0, 2, 256);
    scene.background = new THREE.CanvasTexture(c);
    scene.background.colorSpace = THREE.SRGBColorSpace;
    camera = new THREE.PerspectiveCamera(36, 1, 1, 900);
    controls = new OrbitControls(camera, gl.domElement);
    Object.assign(controls, { enableDamping: true, minDistance: 8, maxDistance: 480, maxPolarAngle: Math.PI / 2 - 0.06, screenSpacePanning: false });
    controls.addEventListener('start', () => { flight = null; });
    image = createImage(gl, scene, camera);
    new ResizeObserver(resize).observe(stage);
    resize();
    // A click on a thing selects its layer
    let down;
    gl.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    gl.domElement.addEventListener('pointerup', e => {
      if (!built || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
      const box = gl.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2), camera);
      const hit = ray.intersectObjects(Object.values(built.layers).filter(l => l.visible), true)[0], found = Object.keys(built.layers).find(k => built.layers[k] === hit?.object.parent);
      if (LAYERS[found]) { layer = found; draw(); }
    });
  }
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    gl.setSize(w, h);
    image.resize();
    paint();
  }
  const paint = () => { if (built) image.render(over); };
  let flight = null;
  function fly(where, jump) {
    const s = data.size * data.tile, y = data.heightAt(data.start.x, data.start.z), k = Math.max(1, 1.35 / camera.aspect) * 1.2;
    flight = where === 'start' ? { cam: [data.start.x, y + 21, data.start.z + 19], target: [data.start.x, y + 1, data.start.z] }
      : where === 'top' ? { cam: [0, s * 1.65 * k, 0.01], target: [0, 0, 0] } : { cam: [s * 0.42 * k, s * 0.86 * k, s * 0.92 * k], target: [s * 0.02, 0, s * 0.07] };
    if (jump) { camera.position.set(...flight.cam); controls.target.set(...flight.target); flight = null; }
  }
  function rebuild(fit) {
    if (fit) lastSize = 0;
    if (queued || !active) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; if (active) construct(); });
  }
  let lastSize = 0;
  function construct() {
    data = generate(cur.rules, cur.seed);
    const next = buildWorld(data, models, { sky: '#686868' });
    built?.dispose();
    built = next;
    scene.add(built.root, built.lights);
    if (data.size !== lastSize) fly('all', true);
    lastSize = data.size;
    aim = '';
    applyHidden();
    drawReach();
    $('msg').hidden = true;
    $('stats').textContent = `Reachable ${Math.floor(data.stats.reach * 100)}%, crates ${data.stats.chests}, enemies ${data.stats.enemies}`;
    drawStrip();
  }
  const applyHidden = () => { for (const [k, g] of Object.entries(built?.layers ?? {})) g.visible = !hidden.has(k); };
  // Land that cannot be reached is red
  function drawReach() {
    marks?.geometry.dispose();
    marks?.removeFromParent();
    marks = null;
    $('reach').setAttribute('aria-pressed', showReach);
    if (!showReach) return;
    const { size: n, tile, corners } = data, pos = [];
    for (let i = 0; i < n * n; i++) {
      if (data.reach[i] || !data.land(i)) continue;
      const p = k => pos.push((i % n + (k & 1) - n / 2) * tile, corners[i * 4 + k] + 0.1, (Math.floor(i / n) + (k >> 1) - n / 2) * tile);
      [0, 2, 1, 1, 2, 3].forEach(p);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    marks = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ff4040', transparent: true, opacity: 0.45, depthTest: false }));
    over.add(marks);
  }
  let aim = '', last = 0;
  function frame(now) {
    if (!active) return;
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!built) return;
    if (!calm) clock += dt;
    built.update(clock);
    if (flight) {
      const k = 1 - Math.exp(-dt * 7), to = new THREE.Vector3(...flight.cam);
      camera.position.lerp(to, k);
      controls.target.lerp(new THREE.Vector3(...flight.target), k);
      if (camera.position.distanceTo(to) < 0.05) flight = null;
    }
    controls.update();
    const d = camera.position.distanceTo(controls.target), reach = Math.min(data.size * data.tile * 0.72, Math.max(18, Math.round(d * 0.8 / 8) * 8)), t = controls.target, key = [reach, Math.round(t.x / 4), Math.round(t.z / 4)].join();
    if (key !== aim) { aim = key; built.light.aim(new THREE.Vector3(Math.round(t.x / 4) * 4, 0, Math.round(t.z / 4) * 4), reach); }
    paint();
  }

  // --- Panels
  function drawWorlds() {
    $('worlds').replaceChildren(...all().map(w => {
      const more = el('button', { type: 'button', title: 'Options: ' + w.name }, icon('more')), std = base(w.id), items = [std ? own(w.id) && ['Restore defaults', () => remove(w)] : ['Delete', () => remove(w)]].filter(Boolean);
      more.setAttribute('aria-label', 'Options: ' + w.name);
      more.addEventListener('click', () => showMenu(more, items));
      return row(w.id === cur.id ? cur.name : w.name, w.id === cur.id, () => { if (w.id !== cur.id) open(w.id); }, ...(items.length ? [more] : []));
    }));
    const plus = el('button', { type: 'button', title: 'Saves the current rules and seed as another world' }, icon('plus'), 'Save as new');
    plus.addEventListener('click', add);
    $('add').replaceChildren(plus);
  }
  function drawLayers() {
    $('layers').replaceChildren(...Object.entries(LAYERS).map(([id, l]) => {
      const extra = [];
      if (SHOWN.includes(id)) {
        const eye = el('button', { type: 'button', title: hidden.has(id) ? 'Show' : 'Hide' }, icon('v-eye'));
        eye.setAttribute('aria-label', (hidden.has(id) ? 'Show ' : 'Hide ') + l.name);
        eye.addEventListener('click', () => { if (!hidden.delete(id)) hidden.add(id); applyHidden(); drawLayers(); });
        extra.push(eye);
      }
      const r = row(l.name, id === layer, () => { layer = id; draw(); }, ...extra);
      r.classList.toggle('v-off', hidden.has(id));
      return r;
    }));
  }
  function slider([key, name, min, max, step, unit = ''], target, color) {
    const id = 'v-s' + sliders.length, digits = (String(step).split('.')[1] ?? '').length, value = () => target()[key] ?? 0;
    const range = el('input', { type: 'range', id, min, max, step }), num = el('input', { type: 'text', inputMode: 'decimal' }), label = el('label', { htmlFor: id });
    if (color) { const dot = el('i', { className: 'v-dot' }); dot.style.background = color; label.append(dot); }
    label.append(name);
    num.setAttribute('aria-label', name);
    const put = v => { v = +Math.min(max, Math.max(min, Math.round(v / step) * step)).toFixed(digits); if (v !== value()) change(() => { target()[key] = v; }); sync(); };
    range.addEventListener('input', () => put(+range.value));
    num.addEventListener('focus', () => { num.value = value().toFixed(digits); num.select(); });
    num.addEventListener('blur', () => { const v = parseFloat(num.value.replace(',', '.')); if (Number.isFinite(v)) put(v); sync(); });
    num.addEventListener('keydown', e => { const dir = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (e.key === 'Enter') num.blur(); else if (dir) { e.preventDefault(); put(value() + dir * step * (e.shiftKey ? 10 : 1)); num.value = value().toFixed(digits); } });
    // The number can be dragged sideways like in Premiere
    num.addEventListener('pointerdown', e => {
      if (e.button || document.activeElement === num) return;
      e.preventDefault();
      const x0 = e.clientX, v0 = value();
      let moved = false;
      num.setPointerCapture(e.pointerId);
      num.onpointermove = m => { const d = m.clientX - x0; if (!moved && Math.abs(d) < 3) return; moved = true; put(v0 + d / 220 * (max - min)); };
      num.onpointerup = num.onpointercancel = () => { num.onpointermove = num.onpointerup = num.onpointercancel = null; if (!moved) num.focus(); };
    });
    sliders.push(() => { range.value = value(); if (document.activeElement !== num) num.value = value().toFixed(digits) + unit; });
    return el('div', { className: 'slider' }, label, num, range);
  }
  const sync = () => sliders.forEach(f => f());
  function drawProps() {
    const l = LAYERS[layer], mine = () => cur.rules[layer], s = l.shares;
    sliders = [];
    $('title').textContent = l.name;
    $('props').replaceChildren(...l.props.map(p => {
      if (typeof p[2] === 'number') return slider(p, mine);
      const pick = el('select', { className: 'on' }, ...Object.entries(p[2]).map(([id, name]) => new Option(Array.isArray(name) ? name[0] : name, id)));
      sliders.push(() => { pick.value = mine()[p[0]]; });
      pick.addEventListener('change', () => change(() => { mine()[p[0]] = pick.value; }, true));
      return el('label', { className: 'slot' }, p[1], pick);
    }), ...(s ? [el('h2', { textContent: s.title }), ...s.of.map(([id, name, color]) => slider([id, name, 0, 100, 1], () => mine()[s.key], color))] : []));
    sync();
  }
  function drawBar() {
    if (document.activeElement !== $('seed')) $('seed').value = cur.seed;
    if (document.activeElement !== $('name')) $('name').value = cur.name;
    $('undo').disabled = !undo.length;
  }
  function draw() { drawWorlds(); drawLayers(); drawProps(); drawBar(); markStrip(); }

  // --- Seeds: the current one and a few more to choose from, their maps are drawn gradually
  const tiles = [];
  const markStrip = () => tiles.forEach((b, i) => { b.setAttribute('aria-pressed', seeds[i] === cur.seed); b.lastChild.textContent = seeds[i]; b.setAttribute('aria-label', 'Seed ' + seeds[i]); });
  for (let i = 0; i < STRIP; i++) {
    const b = el('button', { type: 'button' }, el('canvas'), el('span'));
    b.addEventListener('click', () => choose(seeds[i]));
    tiles.push(b);
  }
  $('strip').append(...tiles);
  function drawStrip() {
    const mine = ++turn;
    clearTimeout(stripTimer);
    markStrip();
    const step = i => { if (mine !== turn || i >= STRIP || !active) return; drawMap(tiles[i].firstChild, generate(cur.rules, seeds[i], { map: true })); stripTimer = setTimeout(step, 0, i + 1); };
    stripTimer = setTimeout(step, 160, 0);
  }
  function choose(seed) { if (seed !== cur.seed) change(() => { cur.seed = seed; }, true); drawBar(); markStrip(); }
  function roll() { seeds = Array.from({ length: STRIP }, dice); choose(seeds[0]); }

  $('dice').addEventListener('click', roll);
  $('undo').addEventListener('click', back);
  $('seed').addEventListener('change', () => { const s = $('seed').value.trim(); if (!s) return drawBar(); if (!seeds.includes(s)) seeds = [s, ...seeds.slice(0, -1)]; choose(s); });
  $('name').addEventListener('change', () => { change(() => { cur.name = $('name').value.trim() || cur.name; }, true, false); drawWorlds(); });
  for (const k of ['seed', 'name']) $(k).addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
  $('default').addEventListener('click', () => { change(() => { cur.rules[layer] = structuredClone(complete(base(cur.id)?.rules)[layer]); }, true); draw(); });
  $('all').addEventListener('click', () => fly('all'));
  $('start').addEventListener('click', () => fly('start'));
  $('top').addEventListener('click', () => fly('top'));
  $('reach').addEventListener('click', () => { showReach = !showReach; drawReach(); });
  let pixel = true;
  $('pixel').addEventListener('click', () => { pixel = !pixel; image.setOn(pixel); $('pixel').setAttribute('aria-pressed', pixel); });
  root.addEventListener('keydown', e => e.stopPropagation());
  addEventListener('keydown', e => {
    if (!active) return;
    if (e.target.matches?.('input[type=text], select')) return;   // the root below does not pass them on to the 3D editor
    e.stopImmediatePropagation();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return back(); }
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('#menu')) return;
    const fast = { f: 'all', s: 'start', t: 'top' }[e.key.toLowerCase()];
    if (fast) fly(fast);
    else if (e.key === ' ') { e.preventDefault(); if (!e.repeat) roll(); }
    else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && e.target.type !== 'range') { e.preventDefault(); const i = seeds.indexOf(cur.seed) + (e.key === 'ArrowRight' ? 1 : -1); if (seeds[i]) choose(seeds[i]); }
  }, true);
  addEventListener('keyup', e => { if (active && e.key === ' ' && e.target.matches?.('button')) e.preventDefault(); }, true);
  addEventListener('pagehide', flush);

  return {
    show(which) {
      const first = !active;
      active = true;
      if (!gl) setup();
      if (!cur || which && which !== cur.id) open(which ?? worlds[0].id); else { draw(); onHash(cur.id); if (!built) rebuild(); }
      if (first) requestAnimationFrame(frame);
    },
    hide() { active = false; flush(); }
  };
}

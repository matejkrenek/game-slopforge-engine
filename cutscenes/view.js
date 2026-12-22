// Cutscenes view: cutscenes and the library of things to add on the left, picture in the middle, properties on the right, timeline at the bottom
import * as THREE from 'three';
import models from '../models/index.js';
import { openStore } from '../lib/store.js';
import { setIcon } from '../lib/editor.js';
import { row, showMenu } from '../lib/library.js';
import { SETS, SLOTS, typeOf } from '../lib/types.js';
import { FOLDERS } from '../sound/sounds.js';
import { voicesOf } from '../sound/pairing.js';
import { SITUATIONS } from '../sound/music.js';
import { HIDDEN, uid, valid, empty, clamp, placeOf, cameraAt, shotAt, endAt, land } from './timing.js';
import { createCutscenePlayer } from './player.js';
import { soundPlan } from './sounds.js';
import { createTimeline, overwrite, listOf, el, button } from './timeline.js';
import { EFFECTS } from './particles.js';
import { PLACES } from './places.js';
import { SHOTS, makeShot } from './shots.js';
import samples from './demo.js';

const HTML = `
<nav class="lib" aria-label="Cutscenes"><div id="cs-tabs" class="tabs"></div><input id="cs-search" class="cs-search" type="search" placeholder="Search" aria-label="Search the library" hidden><div id="cs-list" class="cs-scroll"></div><div id="cs-foot" class="foot"></div></nav>
<main class="cs-stage"><div id="cs-host"></div><p class="cs-flag" id="cs-flag"></p>
  <div class="cs-modes"><button id="cs-cam" type="button" title="Camera view (C)">Camera</button><button id="cs-free" type="button" title="Free view (C)">Free view</button></div></main>
<aside class="side" aria-label="Properties"><div class="head" id="cs-title"></div><div id="cs-props" class="cs-props"></div></aside>
<section class="time" aria-label="Timeline">
  <div class="bar">
    <span id="cs-clock"></span>
    <span class="group">
      <button id="cs-start" type="button" title="To the start (Home)" aria-label="To the start"><svg><use href="#i-start"/></svg></button>
      <button id="cs-play" class="round" type="button" title="Play (space)" aria-label="Play"><svg><use href="#i-play"/></svg></button>
      <button id="cs-full" type="button" title="Play everything in full screen (F)" aria-label="Play everything in full screen"><svg><use href="#i-full"/></svg></button>
    </span>
    <span class="group">
      <button id="cs-rec" class="wide" type="button" aria-pressed="false" title="On: a moved actor arrives at the new place at the playhead time. Off: its whole path moves (R)"><svg><use href="#i-rec"/></svg>Record movement</button>
      <button id="cs-cut" type="button" title="Cut at the playhead (S)" aria-label="Cut"><svg><use href="#i-cut"/></svg></button>
      <button id="cs-copy" type="button" title="Duplicate (Ctrl+D)" aria-label="Duplicate"><svg><use href="#i-copy"/></svg></button>
      <button id="cs-del" type="button" title="Delete (Delete)" aria-label="Delete"><svg><use href="#i-trash"/></svg></button>
      <button id="cs-undo" type="button" title="Undo (Ctrl+Z)" aria-label="Undo"><svg><use href="#i-undo"/></svg></button>
    </span>
    <span class="group clip">
      <span id="cs-state" role="status"></span>
      <button id="cs-fit" class="wide" type="button" title="Fit the whole cutscene to the timeline">Fit</button>
      <button id="cs-less" type="button" title="Zoom the timeline out (Ctrl+wheel)" aria-label="Zoom the timeline out"><svg><use href="#i-minus"/></svg></button>
      <button id="cs-more" type="button" title="Zoom the timeline in (Ctrl+wheel)" aria-label="Zoom the timeline in"><svg><use href="#i-plus"/></svg></button>
    </span>
  </div>
  <div id="cs-time" class="cs-time"></div>
</section>
<svg hidden>
  <symbol id="i-rec" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5"/></symbol>
  <symbol id="i-minus" viewBox="0 0 16 16"><path d="M2 7h12v2H2z"/></symbol>
  <symbol id="i-full" viewBox="0 0 16 16"><path d="M1.500 2.500h5v1.800H3.300v3.200H1.500zM9.500 2.500h5v5h-1.800V4.300H9.500zM1.500 8.500h1.800v3.200h3.200v1.800h-5zM12.700 8.500h1.800v5h-5v-1.800h3.200z"/></symbol>
  <symbol id="i-cut" viewBox="0 0 16 16"><path d="M7.200 1h1.600v14H7.200zM1 4h4.700v8H1zM10.300 4H15v8h-4.700z"/></symbol>
</svg>`;

const byId = id => models.find(m => m.id === id), beings = models.filter(m => !m.parts), clone = v => JSON.parse(JSON.stringify(v));
const gearOf = slot => models.filter(m => m.parts && typeOf(m).slot === slot);
const VOICES = { '': 'Silent', mumble: 'Mumbling', ask: 'Asks', laugh: 'Laughter', swear: 'Swears', growl: 'Growl', roar: 'Roar', pain: 'Pain', hop: 'Grunt' };
const FACELESS = { [HIDDEN]: 'Not on stage' };

export function createCutsceneView(root, onHash) {
  root.innerHTML = HTML;
  const $ = id => root.querySelector('#cs-' + id), stageBox = root.querySelector('.cs-stage'), host = $('host');
  let saved = [], cut = null, pick = null, t = 0, tab = 'list', open = 'Actors', query = '', undo = [], timer = null, lastEdit = 0, active = false;
  let mode = 'cam', shoot = null, rec = false, cinema = false, dragged = null, queued = false;   // shoot = 'a' | 'b': the start or the end of the shot is being recorded
  const free = { cam: [6, 4.5, 9], target: [0, 1.2, 0] };

  // --- Data ---
  const mine = id => saved.find(c => c.id === id), sample = id => samples.find(c => c.id === id);
  const all = () => [...samples.map(s => mine(s.id) ?? s), ...saved.filter(c => !sample(c.id)).sort((a, b) => a.name.localeCompare(b.name, 'en'))];
  const store = openStore(list => { saved = list; refresh(); }, s => { if (!timer) $('state').textContent = s; }, 'cutscenes', valid);
  const flush = () => { if (!timer) return; clearTimeout(timer); timer = null; store.save(clone(cut)); };
  function normal(c) { c = clone(c); for (const a of c.actors) for (const k of a.path) k.id ??= uid('p'); return c; }
  function refresh() {
    if (!cut) return;
    const now = all().find(c => c.id === cut.id);
    if (!now) return show(all()[0].id);
    if (!timer && JSON.stringify(normal2(now)) !== JSON.stringify(normal2(cut))) { cut = normal(now); if (!picked()) pick = null; update(); }
    if (tab === 'list') drawLib();
  }
  // Comparison that ignores key order and generated ids
  const normal2 = c => { const s = v => Array.isArray(v) ? v.map(s) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, s(v[k])])) : v; const o = s(clone(c)); for (const a of o.actors) for (const k of a.path) delete k.id; return o; };
  function change(fn, first = Date.now() - lastEdit > 600) {
    if (first) { undo.push(JSON.stringify(cut)); if (undo.length > 80) undo.shift(); }
    lastEdit = Date.now();
    const out = fn();
    clearTimeout(timer);
    timer = setTimeout(flush, 500);
    $('state').textContent = 'Saving…';
    if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; update(true); }); }
    return out;
  }
  function back() {
    if (!undo.length) return;
    flush();
    cut = JSON.parse(undo.pop());
    if (!picked()) pick = null;
    endShoot();
    clearTimeout(timer);
    timer = setTimeout(flush, 300);
    update();
  }
  // What is selected: { sel, item, actor }
  function picked() {
    if (!pick) return null;
    const item = listOf(cut, pick).find(c => c.id === pick.id);
    return item && { item, list: listOf(cut, pick), actor: cut.actors.find(a => a.id === (pick.kind === 'actor' ? pick.id : pick.actor)) };
  }
  const nowActor = () => picked()?.actor ?? cut.actors[0];
  const select = sel => { if (sel?.kind === 'actor' && pick?.kind === 'path' && pick.actor === sel.id && player.playing) return; pick = sel; if (sel?.kind !== 'camera') endShoot(); draw(); };

  // --- Picture ---
  const player = createCutscenePlayer(host, models, {
    manual: () => mode === 'free' || !!shoot,
    onTick: now => { t = now; clock(); timeline.move(t, true); },
    onEnd: () => { if (cinema) setCinema(false); drawBar(); },
    onContent: () => { if (active) draw(); }
  });
  const { stage } = player, { camera } = stage;
  let controls = null;
  import('three/addons/controls/OrbitControls.js').then(({ OrbitControls }) => {
    controls = new OrbitControls(camera, stage.canvas);
    controls.enableDamping = false;
    controls.minDistance = 0.6;
    controls.maxDistance = 45;
    controls.maxPolarAngle = Math.PI / 2 + 0.25;
    controls.addEventListener('start', () => { orbit = true; });
    controls.addEventListener('end', () => { orbit = false; if (shoot) draw(); });
    controls.addEventListener('change', () => {
      if (camera.position.y < 0.12) camera.position.y = 0.12;
      if (orbit) keepView();
      player.touch();
    });
    look();
  });
  let orbit = false, orbitEdit = 0;
  function keepView() {
    const cam = camera.position.toArray().map(v => +v.toFixed(3)), target = controls.target.toArray().map(v => +v.toFixed(3));
    if (!shoot) return Object.assign(free, { cam, target });
    const p = picked();
    if (!p) return;
    // The position relative to the start of the shot is stored, even when the camera rides with an actor
    const e = endAt(cut, p.item, shoot, t), move = e.cam.map((v, i) => v - p.item[shoot].cam[i]), low = e.target[1] - p.item[shoot].target[1], first = Date.now() - orbitEdit > 700;
    orbitEdit = Date.now();
    change(() => { p.item[shoot] = { ...p.item[shoot], cam: cam.map((v, i) => +(v - move[i]).toFixed(3)), target: [target[0], +(target[1] - low).toFixed(3), target[2]] }; }, first);
  }
  // Sets the camera by mode
  function look() {
    const manual = mode === 'free' || shoot;
    if (controls) controls.enabled = !!manual;
    if (manual && !orbit) {
      const v = shoot && picked() ? endAt(cut, picked().item, shoot, t) : { ...free, fov: 40 };
      camera.position.set(...v.cam);
      camera.fov = v.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(...v.target);
      controls?.target.set(...v.target);
      controls?.update();
    }
    guides();
    player.touch();
  }
  function startShoot(key) {
    const s = picked()?.item;
    if (!s) return;
    if (shoot === key) { endShoot(); return draw(); }
    pause();
    shoot = key;
    seek(key === 'a' ? s.t : s.t + s.len - 0.01);
    draw();
  }
  function endShoot() { shoot = null; }
  const setMode = m => { mode = m; endShoot(); look(); draw(); };

  // Helpers in the scene: a ring with a handle under the selected actor, its path and the camera track
  const aid = new THREE.Group(), flat = (geo, color) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; return m; };
  const ring = flat(new THREE.RingGeometry(0.86, 0.93, 48), '#4ea1ff'), knob = flat(new THREE.CircleGeometry(0.15, 20), '#ffffff'), aim = new THREE.Group().add(ring, knob);
  knob.position.set(0, 0, 1.05);
  const lineOf = color => { const l = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true })); l.frustumCulled = false; return l; };
  const trail = lineOf('#4ea1ff'), rail = lineOf('#ff6464'), eye = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 4), new THREE.MeshBasicMaterial({ color: '#ff6464', wireframe: true, depthTest: false }));
  eye.geometry.rotateX(-Math.PI / 2);
  aid.add(aim, trail, rail, eye);
  stage.over.add(aid);
  const shape = (line, points) => { line.geometry.dispose(); line.geometry = new THREE.BufferGeometry().setFromPoints(points); };
  function guides() {
    const quiet = !cut || player.playing || cinema, a = !quiet && (pick?.kind === 'actor' || pick?.kind === 'path') && picked()?.actor;
    aim.visible = trail.visible = !!a && !shoot;
    if (a) {
      const p = placeOf(a, t);
      aim.position.set(p.x, p.y + 0.03, p.z);
      aim.rotation.y = p.yaw;
      aim.scale.setScalar(a.scale ?? 1);
      shape(trail, a.path.map(k => new THREE.Vector3(k.x, land.at(k.x, k.z) + 0.03, k.z)));
    }
    const s = !quiet && mode === 'free' && !shoot && shotAt(cut, t);
    rail.visible = eye.visible = !!s;
    if (s) {
      const pts = Array.from({ length: 25 }, (_, i) => new THREE.Vector3(...cameraAt(cut, s.t + s.len * Math.min(i / 24, 0.999)).cam)), c = cameraAt(cut, t);
      shape(rail, pts);
      eye.position.set(...c.cam);
      eye.lookAt(...c.target);
    }
  }

  // Dragging actors right in the picture
  const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), spot = new THREE.Vector3(), mouse = new THREE.Vector2();
  const point = e => { const b = stage.canvas.getBoundingClientRect(); mouse.set((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2); ray.setFromCamera(mouse, camera); return ray.ray.intersectPlane(ground, spot) && spot.distanceTo(camera.position) < 60 ? spot.clone() : null; };
  function touched(e) {
    point(e);
    if (aim.visible && ray.intersectObject(knob).length) return { knob: true, id: picked().actor.id };
    let best = null;
    for (const [id, a] of stage.actors) if (a.root.visible) { const h = ray.intersectObject(a.root, true)[0]; if (h && (!best || h.distance < best.d)) best = { id, d: h.distance }; }
    return best;
  }
  // The path keyframe that a change at the current time is written to
  function keyFor(a, only = rec) {
    let k = a.path.find(k => Math.abs(k.t - t) < 0.06);
    if (!k && only) { k = { id: uid('p'), t: Math.round(t * 20) / 20, ...placeOf(a, t) }; a.path.push(k); a.path.sort((x, y) => x.t - y.t); }
    return k;
  }
  const addKey = (id, at) => change(() => { const a = cut.actors.find(x => x.id === id), k = { id: uid('p'), t: at, ...placeOf(a, at) }; a.path.push(k); a.path.sort((x, y) => x.t - y.t); pick = { kind: 'path', id: k.id, actor: id }; }, true);
  const moveActor = (a, dx, dz) => { const k = keyFor(a); if (rec && k) { k.x += dx; k.z += dz; } else for (const q of a.path) { q.x += dx; q.z += dz; } };
  const turnActor = (a, yaw) => { const now = placeOf(a, t).yaw, d = Math.atan2(Math.sin(yaw - now), Math.cos(yaw - now)), k = keyFor(a); if (rec && k) k.yaw += d; else for (const q of a.path) q.yaw += d; };
  // A recorded path without an animation gets a walk, so the actor does not slide
  function walkFor(a) {
    const i = a.path.findIndex(k => Math.abs(k.t - t) < 0.06), k = a.path[i], p = a.path[i - 1], model = byId(a.model);
    if (!p || Math.hypot(k.x - p.x, k.z - p.z) < 0.6 || a.anims.some(c => c.t < k.t && c.t + c.len > p.t)) return;
    const speed = Math.hypot(k.x - p.x, k.z - p.z) / (k.t - p.t), anim = speed > 3.2 && model.anims['Run'] ? 'Run' : model.anims['Walk'] ? 'Walk' : null;
    if (anim) { a.anims.push({ id: uid('k'), t: p.t, len: k.t - p.t, anim, speed: +clamp(speed / (anim === 'Run' ? 4.5 : 1.6), 0.6, 1.8).toFixed(2) }); a.anims.sort((x, y) => x.t - y.t); }
  }
  host.addEventListener('pointerdown', e => {
    if (e.button || cinema) return;
    if (player.playing) return pause();
    if (shoot) return;
    const hit = touched(e);
    if (!hit) { if (mode === 'cam' && pick) select(null); return; }
    e.stopPropagation();
    e.preventDefault();
    stage.canvas.setPointerCapture?.(e.pointerId);
    if (picked()?.actor?.id !== hit.id || pick.kind !== 'actor') select({ kind: 'actor', id: hit.id });
    ground.constant = -placeOf(cut.actors.find(a => a.id === hit.id), t).y;
    let from = point(e), moved = false;
    const x0 = e.clientX, y0 = e.clientY;
    const move = m => {
      if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return;
      const p = point(m), a = cut.actors.find(x => x.id === hit.id), first = !moved;
      if (!p || !from) return;
      moved = true;
      change(() => {
        if (hit.knob) { const c = placeOf(a, t); turnActor(a, Math.atan2(p.x - c.x, p.z - c.z)); }
        else moveActor(a, p.x - from.x, p.z - from.z);
      }, first);
      from = p;
      look();
    };
    const end = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      if (moved) change(() => { const a = cut.actors.find(x => x.id === hit.id); for (const k of a.path) { k.x = +k.x.toFixed(2); k.z = +k.z.toFixed(2); k.yaw = +k.yaw.toFixed(3); } if (rec && !hit.knob) walkFor(a); }, false);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }, true);
  host.addEventListener('pointermove', e => { if (!e.buttons && !player.playing && !shoot && !cinema && cut) stage.canvas.classList.toggle('hot', !!touched(e)); });
  stageBox.addEventListener('dragover', e => { if (dragged) e.preventDefault(); });
  stageBox.addEventListener('drop', e => { if (!dragged) return; e.preventDefault(); const p = point(e), id = touched(e)?.id; put(dragged, { at: t, actor: id, point: p }); dragged = null; });

  // --- Playback ---
  const seek = v => { t = clamp(v, 0, 600); player.seek(t); clock(); timeline.move(t); look(); };
  const pause = () => { player.pause(); drawBar(); guides(); };
  const play = () => { endShoot(); if (t >= player.length - 0.02) { t = 0; timeline.move(0); } player.seek(t); player.play(); drawBar(); guides(); };
  function setCinema(on) {
    cinema = on;
    root.classList.toggle('cinema', on);
    if (on) { setMode('cam'); select(null); seek(0); root.requestFullscreen?.().catch(() => {}); play(); }
    else { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); pause(); requestAnimationFrame(() => { size(); timeline.draw(); }); }
    size();
  }
  document.addEventListener('fullscreenchange', () => { if (cinema && !document.fullscreenElement) setCinema(false); });
  const clock = () => { const f = v => v.toFixed(2).padStart(5, '0'); $('clock').innerHTML = `${f(t)}<small>/ ${f(player.length)}</small>`; };

  // --- Adding ---
  // what = { kind, value }, where = { at, actor, point }
  function put(what, { at = t, actor, point: spotAt } = {}) {
    if (player.playing) pause();
    at = Math.round(at * 20) / 20;
    const { kind, value } = what, who = cut.actors.find(a => a.id === actor) ?? nowActor();
    change(() => {
      const add = (sel, c) => { c = { id: uid('k'), t: at, ...c }; listOf(cut, sel).push(c); overwrite(cut, sel, c); pick = { ...sel, id: c.id }; };
      if (kind === 'actor') {
        const m = byId(value), n = cut.actors.filter(a => a.model === value).length, p = spotAt ?? { x: cut.actors.length * 1.8 - 1.8, z: 0 };
        const a = { id: uid('a'), model: value, name: m.name + (n ? ' ' + (n + 1) : ''), gear: {}, path: [{ id: uid('p'), t: 0, x: +p.x.toFixed(2), z: +p.z.toFixed(2), yaw: 0.3 }], anims: [], faces: [] };
        cut.actors.push(a);
        pick = { kind: 'actor', id: a.id };
      } else if (kind === 'anim' && who) {
        const m = byId(who.model), len = value === HIDDEN ? 2 : clamp(soundPlan(player.content, m, value).length, 0.5, 4);
        add({ kind, actor: who.id }, { len: Math.round(len * 20) / 20, anim: value });
      } else if (kind === 'face' && who) add({ kind, actor: who.id }, { len: 2, face: value });
      else if (kind === 'shot') {
        const m = who && byId(who.model), base = value === 'view' || !m ? { a: { cam: [...free.cam], target: [...free.target], fov: 40 }, look: '', ride: false } : makeShot(value, who, m, at);
        add({ kind: 'camera' }, { len: 3, ...base, b: base.b ?? clone(base.a), hand: 0.2 });
      } else if (kind === 'text') add({ kind }, { len: 2.5, text: value === 'big' ? 'Heading' : 'Text…', ...(value === 'big' ? { big: true } : { who: who?.id ?? '', voice: who && voicesOf(byId(who.model)).length ? 'mumble' : '' }) });
      else if (kind === 'effect') { const f = EFFECTS[value]; add({ kind }, { len: f.len, fx: value, ...(f.force && { force: 1 }), ...(f.run && { at: who?.id ?? '' }) }); }
      else if (kind === 'sound') add({ kind }, { sound: value, vol: 1 });
      else if (kind === 'music') add({ kind }, { len: 6, mood: value, vol: 0.8, fade: 0.8 });
    }, true);
    if (kind === 'sound') player.sound.wake().then(() => player.sound.play(value));
  }
  function remove() {
    const p = picked();
    if (!p) return;
    if (pick.kind === 'path' && p.list.length === 1) return;
    change(() => {
      p.list.splice(p.list.indexOf(p.item), 1);
      if (pick.kind === 'actor') { for (const s of cut.camera) if (s.look === p.item.id) s.look = ''; for (const c of cut.texts) if (c.who === p.item.id) c.who = ''; for (const c of cut.effects) if (c.at === p.item.id) c.at = ''; }
      pick = p.actor && pick.kind !== 'actor' ? { kind: 'actor', id: p.actor.id } : null;
      endShoot();
    }, true);
  }
  function double() {
    const p = picked();
    if (!p) return;
    change(() => {
      const c = clone(p.item);
      if (pick.kind === 'actor') { c.id = uid('a'); c.name += ' 2'; for (const k of [...c.path, ...c.anims, ...c.faces]) k.id = uid('k'); for (const k of c.path) k.x += 1.5; p.list.push(c); }
      else { c.id = uid('k'); c.t += c.len ?? (pick.kind === 'path' ? 0.5 : player.sound.length(c.sound)); p.list.push(c); overwrite(cut, pick, c); }
      pick = { ...pick, id: c.id };
    }, true);
  }
  // With nothing selected the camera shot is cut
  function split() {
    const inside = c => c?.len && t > c.t + 0.05 && t < c.t + c.len - 0.05;
    let sel = pick, item = picked()?.item;
    if (!inside(item)) { item = cut.camera.find(inside); sel = item && { kind: 'camera', id: item.id }; }
    if (!item) return;
    change(() => {
      const list = listOf(cut, sel), next = { ...clone(item), id: uid('k'), t, len: item.t + item.len - t };
      if (sel.kind === 'camera') { const { cam, target, fov } = cameraAt({ ...cut, camera: [{ ...item, hand: 0, ride: false }] }, t), mid = { cam: cam.map(v => +v.toFixed(3)), target: target.map(v => +v.toFixed(3)), fov }; item.b = mid; next.a = clone(mid); }
      if (sel.kind === 'anim') next.off = (item.off ?? 0) + (t - item.t) * (item.speed ?? 1);
      item.len = t - item.t;
      list.push(next);
      list.sort((a, b) => a.t - b.t);
      pick = { ...sel, id: next.id };
    }, true);
  }

  // --- Left panel ---
  function groups() {
    const a = nowActor(), m = a && byId(a.model), clips = player.content.clips.filter(c => c.model === m?.id), it = (kind, value, name) => ({ kind, value, name });
    const anims = m ? { ...Object.fromEntries(Object.entries(foldersOf(m)).map(([f, l]) => [f, l.map(n => it('anim', n, n))])), 'Custom': clips.filter(c => c.kind !== 'face').map(c => it('anim', c.id, c.name)), 'Other': [it('anim', HIDDEN, FACELESS[HIDDEN])] } : {};
    return {
      'Actors': { '': beings.filter(x => x.type !== 'crate' && x.type !== 'prop').map(x => it('actor', x.id, x.name)), 'Items': beings.filter(x => x.type === 'crate' || x.type === 'prop').map(x => it('actor', x.id, x.name)) },
      'Shots': { '': [...(a ? Object.entries(SHOTS).map(([id, s]) => it('shot', id, s.name)) : []), it('shot', 'view', 'From the free view')] },
      ...(a && { ['Animations: ' + a.name]: anims, ...(m.faces && { ['Faces: ' + a.name]: { '': [...Object.keys(m.faces).map(n => it('face', n, n)), ...clips.filter(c => c.kind === 'face').map(c => it('face', c.id, c.name))] } }) }),
      'Texts': { '': [it('text', 'line', 'Subtitle'), it('text', 'big', 'Heading over the picture')] },
      'Effects': Object.fromEntries(['Picture', 'On stage'].map(g => [g, Object.entries(EFFECTS).filter(([, f]) => f.group === g).map(([id, f]) => it('effect', id, f.name))])),
      'Sounds': { 'Custom': player.content.customSounds().map(s => it('sound', s.id, s.name)), ...Object.fromEntries(Object.entries(FOLDERS).map(([f, l]) => [f, l.map(s => it('sound', s.id, player.content.sound(s.id)?.name ?? s.name))])) },
      'Music': { '': SITUATIONS.map(s => it('music', s.id, s.name)) }
    };
  }
  function foldersOf(m) {
    const f = m.folders?.anim ?? {}, inside = new Set(Object.values(f).flat());
    return { '': Object.keys(m.anims).filter(n => !inside.has(n)), ...Object.fromEntries(Object.entries(f).map(([k, l]) => [k, l.filter(n => m.anims[n])])) };
  }
  function drawLib() {
    $('tabs').replaceChildren(...[['list', 'Cutscenes'], ['add', 'Add']].map(([id, name]) => { const b = button({ text: name }, null, name, () => { tab = id; drawLib(); }); b.setAttribute('aria-pressed', tab === id); return b; }));
    $('search').hidden = tab === 'list';
    $('foot').hidden = tab !== 'list';
    const list = $('list'), top = list.scrollTop;
    if (tab === 'list') {
      list.replaceChildren(...all().map(c => {
        const base = sample(c.id), changed = base && mine(c.id), more = button({}, 'more', 'Options: ' + c.name, () => showMenu(more, [
          ['Duplicate', () => { flush(); const n = { ...clone(all().find(x => x.id === c.id)), id: uid('c'), name: c.name + ' 2' }; store.save(n); show(n.id); }],
          changed && ['Restore original', () => { clearTimeout(timer); timer = null; store.remove(c.id); show(c.id); }],
          !base && ['Delete', () => { if (c.id === cut.id) { clearTimeout(timer); timer = null; } store.remove(c.id); }]
        ]));
        return row(c.name, c.id === cut.id, () => show(c.id), more);
      }));
      $('foot').replaceChildren(button({ text: 'New cutscene' }, 'plus', 'New cutscene', () => { const c = empty('Cutscene ' + (saved.length + 1)); store.save(c); show(c.id); tab = 'add'; open = 'Actors'; mode = 'free'; drawLib(); look(); drawBar(); }));
    } else {
      const q = query.trim().toLowerCase();
      if (/^(Animations|Faces):/.test(open ?? '')) open = Object.keys(groups()).find(g => g.startsWith(open.split(':')[0])) ?? open;
      list.replaceChildren(...Object.entries(groups()).map(([name, parts]) => {
        parts = Object.entries(parts).map(([p, items]) => [p, items.filter(i => !q || (i.name + ' ' + p).toLowerCase().includes(q))]).filter(([, items]) => items.length);
        const n = parts.reduce((s, [, i]) => s + i.length, 0), on = q ? n > 0 : open === name;
        if (q && !n) return '';
        const head = el('button', { type: 'button' }), arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        arrow.append(document.createElementNS('http://www.w3.org/2000/svg', 'use'));
        setIcon(arrow, on ? 'open' : 'shut');
        head.append(arrow, el('span', { textContent: name }), el('i', { textContent: n }));
        head.setAttribute('aria-expanded', on);
        head.addEventListener('click', () => { open = open === name ? null : name; drawLib(); });
        const box = el('div', { className: 'cs-group' }, head);
        if (on) box.append(el('div', {}, ...parts.flatMap(([p, items]) => [...(p ? [el('h3', { textContent: p })] : []), ...items.map(item)])));
        return box;
      }));
    }
    list.scrollTop = top;
  }
  function item(i) {
    const b = button({ className: 'cs-item', text: i.name }, null, 'Add at the playhead, or drag: ' + i.name, () => put(i));
    b.draggable = true;
    b.addEventListener('dragstart', e => { dragged = i; e.dataTransfer.setData('text/plain', i.name); e.dataTransfer.effectAllowed = 'copy'; });
    b.addEventListener('dragend', () => { dragged = null; });
    return b;
  }
  $('search').addEventListener('input', e => { query = e.target.value; drawLib(); });
  // The plus on a track opens the right part of the library
  function addFrom(kinds, anchor, actor) {
    if (actor) pick = { kind: 'actor', id: actor };
    const go = name => () => { tab = 'add'; query = $('search').value = ''; open = Object.keys(groups()).find(g => g.startsWith(name)); draw(); };
    if (kinds[0] === 'anim') return showMenu(anchor, [['Animation', go('Animation')], byId(cut.actors.find(a => a.id === actor).model).faces && ['Face', go('Faces')], ['Path point at the playhead', () => addKey(actor, Math.round(t * 20) / 20)], ['Another actor', go('Actors')]]);
    go({ shot: 'Shots', text: 'Texts', effect: 'Effects', sound: 'Sounds', music: 'Music' }[kinds[0]])();
  }

  // --- Properties ---
  const field = (name, input) => { input.setAttribute('aria-label', name); return el('label', { className: 'cs-field' }, el('span', { textContent: name }), input); };
  const edit = fn => change(fn);
  function choose(name, value, options, set) {
    const s = el('select');
    for (const o of options) if (Array.isArray(o)) s.append(new Option(o[1], o[0])); else if (o.items.length) s.append(Object.assign(el('optgroup', {}, ...o.items.map(([v, n]) => new Option(n, v))), { label: o.name }));
    s.value = value ?? '';
    s.addEventListener('change', () => { change(() => set(s.value), true); s.blur(); });
    return field(name, s);
  }
  function write(name, value, set) { const i = el('input', { type: 'text', maxLength: 60, value }); i.addEventListener('input', () => edit(() => set(i.value))); return field(name, i); }
  let sliders = 0;
  function slide(name, value, min, max, step, unit, set) {
    const id = 'cs-s' + sliders++, digits = step < 0.1 ? 2 : step < 1 ? 1 : 0, range = el('input', { type: 'range', id, min, max, step, value }), num = el('input', { type: 'text', inputMode: 'decimal' });
    const say = v => { num.value = v.toFixed(digits) + unit; };
    say(value);
    num.setAttribute('aria-label', name);
    range.addEventListener('input', () => { say(+range.value); edit(() => set(+range.value)); });
    num.addEventListener('focus', () => num.select());
    num.addEventListener('keydown', e => { if (e.key === 'Enter') num.blur(); });
    num.addEventListener('change', () => { const v = parseFloat(num.value.replace(',', '.').replace('−', '-')); if (Number.isFinite(v)) { const w = clamp(v, min, max); range.value = w; say(w); edit(() => set(w)); } else say(+range.value); });
    return el('div', { className: 'slider' }, el('label', { htmlFor: id, textContent: name }), num, range);
  }
  const tick = (name, on, set) => { const i = el('input', { type: 'checkbox', checked: on }); i.addEventListener('change', () => change(() => set(i.checked), true)); return el('label', { className: 'check' }, i, name); };
  const press = (name, on, click, title = name) => { const b = button({ text: name }, null, title, click); if (on !== null) b.setAttribute('aria-pressed', on); return b; };
  const h2 = textContent => el('h2', { textContent }), note = textContent => el('p', { className: 'note', textContent });
  const people = none => [['', none], ...cut.actors.map(a => [a.id, a.name])];
  const deg = r => Math.round(Math.atan2(Math.sin(r), Math.cos(r)) * 180 / Math.PI);

  const PANELS = {
    camera(s) {
      const who = cut.actors.find(a => a.id === s.look) ?? cut.actors[0], still = JSON.stringify(s.a) === JSON.stringify(s.b);
      return [
        h2('Shoot with the camera'),
        el('div', { className: 'cs-two' }, press('Start', shoot === 'a', () => startShoot('a')), press('End', shoot === 'b', () => startShoot('b'))),
        note(shoot ? 'Turn and zoom the picture, the shot saves itself.' : still ? 'The camera stands still.' : 'The camera moves from the start to the end.'),
        el('div', { className: 'cs-two' }, press('No movement', null, () => change(() => { s.b = clone(s.a); }, true), 'End same as start'), press('Swap', null, () => change(() => { [s.a, s.b] = [s.b, s.a]; }, true), 'Swap start and end')),
        slide('Field of view at the start', s.a.fov, 12, 80, 1, '°', v => { s.a.fov = v; if (still) s.b.fov = v; }), slide('Field of view at the end', s.b.fov, 12, 80, 1, '°', v => { s.b.fov = v; }),
        slide('Handheld camera', s.hand ?? 0, 0, 1, 0.05, '', v => { s.hand = v; }),
        choose('Follows', s.look, people('Nobody'), v => { s.look = v; }),
        choose('Easing', s.ease ?? '', [['', 'Smooth start'], ['line', 'Constant speed']], v => { s.ease = v; }),
        ...(s.look ? [tick('Rides with the actor', !!s.ride, v => { s.ride = v; })] : []),
        ...(who ? [h2('Ready-made shot: ' + who.name), el('div', { className: 'cs-grid' }, ...Object.entries(SHOTS).map(([id, x]) => press(x.name, null, () => change(() => { Object.assign(s, makeShot(id, who, byId(who.model), s.t)); endShoot(); }, true))))] : [])
      ];
    },
    anim(c, a) {
      const m = byId(a.model), own = player.content.clips.filter(x => x.model === m.id && x.kind !== 'face');
      return [
        choose('Animation', c.anim, [...Object.entries(foldersOf(m)).map(([f, l]) => ({ name: f || 'Basic', items: l.map(n => [n, n]) })), { name: 'Custom', items: own.map(x => [x.id, x.name]) }, { name: 'Other', items: [[HIDDEN, FACELESS[HIDDEN]]] }], v => { c.anim = v; }),
        slide('Speed', c.speed ?? 1, 0.1, 3, 0.05, '×', v => { c.speed = v; }), slide('Start from', c.off ?? 0, 0, 8, 0.05, ' s', v => { c.off = v; }), slide('Length', c.len, 0.1, 20, 0.05, ' s', v => { c.len = v; }),
        tick('Animation sounds', !c.quiet, v => { c.quiet = !v; })
      ];
    },
    face(c, a) { const m = byId(a.model), own = player.content.clips.filter(x => x.model === m.id && x.kind === 'face'); return [choose('Face', c.face, [...Object.keys(m.faces ?? {}).map(n => [n, n]), { name: 'Custom', items: own.map(x => [x.id, x.name]) }], v => { c.face = v; }), slide('Length', c.len, 0.1, 20, 0.05, ' s', v => { c.len = v; })]; },
    path(k, a) { return [slide('Sideways', k.x, -20, 20, 0.05, '', v => { k.x = v; }), slide('Forward', k.z, -20, 20, 0.05, '', v => { k.z = v; }), slide('Rotation', deg(k.yaw), -180, 180, 1, '°', v => { k.yaw = v * Math.PI / 180; }), tick('Faces the walking direction', a.turn !== false, v => { a.turn = v; })]; },
    actor(a) {
      const m = byId(a.model), slots = m.slots ?? typeOf(m).slots ?? [], g = a.gear ??= {}, wear = (slot, v) => { if (v) g[slot] = v; else delete g[slot]; if (byId(g.weapon)?.hands === 2 && g.shield) delete g[slot === 'shield' ? 'weapon' : 'shield']; };
      const set = Object.keys(SETS).find(s => Object.keys(g).length && Object.values(g).every(id => byId(id)?.set === s)) ?? '';
      return [
        write('Name', a.name, v => { a.name = v; }),
        choose('Actor', a.model, beings.map(x => [x.id, x.name]), v => { a.model = v; a.gear = {}; }),
        slide('Rotation', deg(placeOf(a, t).yaw), -180, 180, 1, '°', v => turnActor(a, v * Math.PI / 180)), slide('Size', a.scale ?? 1, 0.3, 3, 0.05, '×', v => { a.scale = v; }), tick('Hero chosen in the game', !!a.hero, v => { a.hero = v; }),
        tick('Faces the walking direction', a.turn !== false, v => { a.turn = v; }),
        ...(slots.length ? [h2('Gear'), choose('Set', set, [['', Object.keys(g).length ? 'Custom' : 'None'], ...Object.entries(SETS)], v => { a.gear = {}; if (v) for (const s of slots) { const i = gearOf(s).find(x => x.set === v); if (i) a.gear[s] = i.id; } if (byId(a.gear.weapon)?.hands === 2) delete a.gear.shield; }),
          ...slots.map(s => choose(SLOTS[s], g[s], [['', 'None'], ...gearOf(s).map(x => [x.id, x.name])], v => wear(s, v)))] : [])
      ];
    },
    text(c) {
      const area = el('textarea', { value: c.text, maxLength: 200 });
      area.setAttribute('aria-label', 'Text');
      area.addEventListener('input', () => edit(() => { c.text = area.value; }));
      return [area, choose('Look', c.big ? 'big' : '', [['', 'Subtitle at the bottom'], ['big', 'Heading over the picture']], v => { c.big = !!v; }), ...(c.big ? [] : [choose('Speaks', c.who, people('Nobody'), v => { c.who = v; }), ...(c.who ? [choose('Voice', c.voice, Object.entries(VOICES), v => { c.voice = v; })] : [])]), slide('Length', c.len, 0.3, 15, 0.05, ' s', v => { c.len = v; })];
    },
    effect(c) { const f = EFFECTS[c.fx]; return [choose('Effect', c.fx, ['Picture', 'On stage'].map(g => ({ name: g, items: Object.entries(EFFECTS).filter(([, x]) => x.group === g).map(([id, x]) => [id, x.name]) })), v => { c.fx = v; c.len = EFFECTS[v].len; }), ...(f.force ? [slide('Strength', c.force ?? 1, 0.1, 2, 0.05, '', v => { c.force = v; })] : []), slide('Length', c.len, 0.1, 30, 0.05, ' s', v => { c.len = v; }), ...(f.run ? [choose('Where', c.at, people('On the spot'), v => { c.at = v; }), ...(c.at ? [] : [slide('Sideways', c.x ?? 0, -20, 20, 0.05, '', v => { c.x = v; }), slide('Forward', c.z ?? 0, -20, 20, 0.05, '', v => { c.z = v; })])] : [])]; },
    sound(c) { return [choose('Sound', c.sound, [{ name: 'Custom', items: player.content.customSounds().map(s => [s.id, s.name]) }, ...Object.entries(FOLDERS).map(([f, l]) => ({ name: f, items: l.map(s => [s.id, player.content.sound(s.id)?.name ?? s.name]) }))], v => { c.sound = v; player.sound.wake().then(() => player.sound.play(v, c.vol ?? 1)); }), slide('Volume', c.vol ?? 1, 0, 1.5, 0.05, '', v => { c.vol = v; }), button({ text: 'Play' }, 'play', 'Play the sound', () => player.sound.wake().then(() => player.sound.play(c.sound, c.vol ?? 1)))]; },
    music(c) { return [choose('Mood', c.mood, SITUATIONS.map(s => [s.id, s.name]), v => { c.mood = v; }), slide('Volume', c.vol ?? 0.8, 0, 1, 0.05, '', v => { c.vol = v; }), slide('Fade in and out', c.fade ?? 0.8, 0, 4, 0.1, ' s', v => { c.fade = v; }), slide('Length', c.len, 0.5, 60, 0.5, ' s', v => { c.len = v; })]; }
  };
  const TITLES = { camera: 'Shot', anim: 'Animation', face: 'Face', path: 'Path point', actor: 'Actor', text: 'Text', effect: 'Effect', sound: 'Sound', music: 'Music' };
  function drawProps() {
    const p = picked(), box = $('props'), busy = document.activeElement;
    // The panel is not redrawn under the hand: the slider or text being changed stays
    if (box.contains(busy) && busy.matches('input:not([type=checkbox]), textarea') && box.sel === JSON.stringify(pick)) return;
    const key = JSON.stringify(pick), top = box.sel === key ? box.scrollTop : 0;
    box.sel = key;
    $('title').replaceChildren(el('h2', { textContent: p ? [p.actor && pick.kind !== 'actor' ? p.actor.name : '', TITLES[pick.kind]].filter(Boolean).join(': ') : 'Cutscene' }));
    if (p) box.replaceChildren(...PANELS[pick.kind](p.item, p.actor));
    else box.replaceChildren(write('Name', cut.name, v => { cut.name = v; }), h2('Place'), el('div', { className: 'cs-grid' }, ...Object.entries(PLACES).map(([id, x]) => press(x.name, cut.place === id, () => change(() => { cut.place = id; }, true)))),
      h2('Worlds'), el('div', { className: 'cs-grid' }, ...player.content.worlds().map(w => press(w.name, cut.place === 'world:' + w.id, () => change(() => { cut.place = 'world:' + w.id; }, true)))),
      ...(cut.place.startsWith('world:') ? [tick('Map intro in the game', !!cut.intro, v => { cut.intro = v; }), note('Intros of one map take turns when Play is pressed.')] : []),
      ...(cut.actors.length ? [] : [note('Start with an actor: Add on the left, then Actors.')]));
    box.scrollTop = top;
  }

  // --- Drawing ---
  const nameOf = (c, { kind }) => ({ camera: () => (JSON.stringify(c.a) === JSON.stringify(c.b) ? 'Shot' : 'Ride') + (c.look ? ': ' + (cut.actors.find(a => a.id === c.look)?.name ?? '') : ''), anim: () => FACELESS[c.anim] ?? player.content.clips.find(x => x.id === c.anim)?.name ?? c.anim, face: () => player.content.clips.find(x => x.id === c.face)?.name ?? c.face,
    text: () => c.text, effect: () => EFFECTS[c.fx]?.name ?? c.fx, sound: () => player.content.sound(c.sound)?.name ?? c.sound, music: () => SITUATIONS.find(s => s.id === c.mood)?.name ?? c.mood })[kind]?.() ?? '';
  const timeline = createTimeline($('time'), {
    cut: () => cut, picked: () => pick, length: () => player.length, soundLength: id => player.sound.length(id), wave: id => player.sound.ready(id), name: nameOf,
    seek: v => { if (player.playing) pause(); if (shoot) { endShoot(); draw(); } seek(v); }, pick: select, change, add: addFrom, addKey,
    canDrop: () => !!dragged, drop(at, actor) { if (dragged) put(dragged, { at, actor }); dragged = null; }
  });
  function drawBar() {
    setIcon($('play'), player.playing ? 'pause' : 'play');
    $('play').setAttribute('aria-label', player.playing ? 'Stop' : 'Play');
    $('rec').setAttribute('aria-pressed', rec);
    $('undo').disabled = !undo.length;
    $('del').disabled = $('copy').disabled = !pick;
    $('cam').setAttribute('aria-pressed', mode === 'cam');
    $('free').setAttribute('aria-pressed', mode === 'free');
    stageBox.classList.toggle('shoot', !!shoot);
    stageBox.classList.toggle('free', mode === 'free' || !!shoot);
    root.classList.toggle('picked', !!pick);
    $('flag').hidden = !shoot && cut.camera.length > 0;
    $('flag').textContent = shoot ? 'Recording the ' + (shoot === 'a' ? 'start' : 'end') + ' of the shot' : 'No camera shot yet';
    clock();
  }
  function draw() { if (!active || !cut) return; timeline.draw(); drawProps(); drawBar(); if (tab === 'add') drawLib(); guides(); player.touch(); }
  // After a data change; light = the library on the left does not change
  function update(light) {
    if (!cut) return;
    player.load(cut, () => { if (active) { timeline.draw(); clock(); } });
    if (!active) return;
    look();
    timeline.draw(); drawProps(); drawBar();
    if (!light || tab === 'list') drawLib();
  }
  function show(id) {
    flush();
    if (player.playing) player.pause();
    cut = normal(all().find(c => c.id === id) ?? all()[0]);
    pick = null; undo = []; endShoot(); mode = cut.camera.length ? 'cam' : 'free';
    t = 0;
    $('state').textContent = '';
    player.load(cut, () => { if (active) { timeline.draw(); clock(); } });
    player.seek(0);
    update();
    timeline.fit();
    if (active) onHash(cut.id);
  }
  function size() {
    const w = stageBox.clientWidth, h = stageBox.clientHeight, k = Math.min(w / 16, h / 9);
    host.style.width = Math.floor(k * 16) + 'px';
    host.style.height = Math.floor(k * 9) + 'px';
  }
  new ResizeObserver(size).observe(stageBox);

  // --- Controls ---
  const toggle = () => { if (player.playing) pause(); else play(); }, click = { start: () => seek(0), play: toggle, full: () => setCinema(true), rec: () => { rec = !rec; drawBar(); }, cut: split, copy: double, del: remove, undo: back, fit: () => timeline.fit(), less: () => timeline.zoom(1 / 1.4), more: () => timeline.zoom(1.4), cam: () => setMode('cam'), free: () => setMode('free') };
  for (const [id, fn] of Object.entries(click)) $(id).addEventListener('click', () => { fn(); if (id !== 'full') $(id).blur(); });
  addEventListener('keydown', e => {
    if (!active) return;
    if (cinema) { if (e.key === 'Escape' || e.key === 'f') { e.preventDefault(); setCinema(false); } if (e.key === ' ') { e.preventDefault(); toggle(); } return; }
    if (e.target.matches('input:not([type=range], [type=checkbox]), textarea, select')) { if (e.key === 'Escape') e.target.blur(); return; }
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), step = e.shiftKey ? 1 : 0.05;
    const fn = mod ? { z: back, d: double }[k] : e.altKey ? null : { ' ': toggle, home: () => seek(0), end: () => seek(player.length), arrowleft: () => seek(t - step), arrowright: () => seek(t + step), delete: remove, backspace: remove, s: split, r: click.rec, f: click.full, c: () => setMode(mode === 'cam' ? 'free' : 'cam'), escape: () => { if (shoot) { endShoot(); draw(); look(); } else select(null); } }[k];
    if (!fn || k.startsWith('arrow') && e.target.type === 'range') return;
    if (k === ' ' && e.target.matches('button:focus-visible')) return;
    e.preventDefault();
    fn();
  });
  addEventListener('pagehide', flush);

  return {
    show(id) { active = true; size(); player.show(true); if (!cut || id && id !== cut.id) show(id ?? all()[0].id); else { onHash(cut.id); requestAnimationFrame(() => { timeline.draw(); draw(); drawLib(); look(); }); } },
    hide() { flush(); if (cinema) setCinema(false); active = false; player.show(false); }
  };
}

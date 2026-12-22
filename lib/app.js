// The app: picking a model, animation and face, playback
import models from '../models/index.js';
import { createViewer } from './viewer.js';
import { createEditor, setIcon } from './editor.js';
import { createFolders, row } from './library.js';
import { GROUPS, SETS, SLOTS, typeOf } from './types.js';
import { openGear } from './gear.js';
import { openStore } from './store.js';
import { SPELLS } from './impact.js';
import { sample, toKey, isFolders } from './clip.js';
import { createSoundPanel } from '../sound/panel.js';
import { createIconEditor } from '../ui/icon-editor.js';

const $ = id => document.getElementById(id);
const viewer = createViewer($('stage'));
const sound = createSoundPanel($('cues'), { seek(s) { t = s; playing = false; viewer.apply(current(), t, 1); viewer.effects(0); draw(); } });
// anim/face are built-in names, mineId/faceId custom ones. Without a face (face null) the custom animation plays its own.
let model, group, anim, face, mineId = null, faceId = null, mine = [], rig = false, close = false, pixel = true, wire = false, t = 0, tab = 'anim';
let openKind = null;   // the unfolded kind of gear, null = by the selected model
let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;

const gear = openGear(models);
const dress = () => { viewer.equip(gear.of(model)); draw(); };
const store = openStore(list => { mine = list; if (model) draw(); }, s => { $('state').textContent = s; });
const find = id => mine.find(c => c.id === id && c.model === model.id);
const at = c => sample(c, t % c.length, model.neutral);
const builtin = (name, t) => { const p = model.anims[name](t); return model.hold?.(p, gear.of(model), name, t) ?? p; };
const current = () => {
  const a = find(mineId), f = find(faceId);
  return {
    pose: a ? at(a).pose : builtin(anim, t),
    face: f ? at(f).face : face || !a ? { ...model.neutral, ...model.faces?.[face]?.(t) } : at(a).face
  };
};
const iconEditor = createIconEditor($('icon-editor'));
let iconOpen = false;   // the icon editor is shown instead of the 3D
const isFace = c => c.kind === 'face';
const zoom = on => { close = on && !!model.closeup; viewer.goTo(close ? model.closeup : model.view); };

const editor = createEditor(viewer, {
  onSave: c => store.save(c),
  onDelete: id => { if (mineId === id) { mineId = null; face ??= firstFace(); } if (faceId === id) { faceId = null; face = firstFace(); } store.remove(id); },
  onClose: () => { t = 0; if (close) zoom(false); viewer.setRig(rig, false); draw(); }
});
const firstFace = () => Object.keys(model.faces ?? {})[0];
const edit = (c, from) => {
  if (isFace(c)) { faceId = c.id; zoom(true); } else { mineId = c.id; faceId = face = null; }
  viewer.setRig(rig, !isFace(c));
  editor.open(model, structuredClone(c), from);
  draw();
};

function openModel(m) {
  editor.close();
  model = m;
  anim = Object.keys(m.anims)[0];
  face = firstFace();
  mineId = faceId = null;
  close = false;
  t = 0;
  group = typeOf(m).group;
  viewer.setModel(m);
  viewer.equip(gear.of(m));
  viewer.apply(current(), 0, 1);
  viewer.goTo(m.view, true);
  draw();
}

const folders = createFolders({ save: c => store.save(c), redraw: () => draw() });

const tabButton = (name, on, click) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = name;
  b.setAttribute('aria-pressed', on);
  b.addEventListener('click', click);
  return b;
};
const kindOf = m => m.kind ?? SLOTS[typeOf(m).slot];   // section in the left panel
function drawModels() {
  $('groups').replaceChildren(...Object.entries(GROUPS).map(([id, name]) => tabButton(name, id === group, () => { group = id; draw(); })));
  const item = m => row(m.name, m === model, () => {
    if (m === model) return;
    openModel(m);
    history.replaceState(null, '', '#' + m.id);
  });
  const list = models.filter(m => typeOf(m).group === group), kinds = [...new Set(list.map(kindOf))];
  if (kinds.length < 2) return $('models').replaceChildren(...list.map(item));
  // Armor and weapons are grouped by kind, only the selected one stays unfolded
  $('models').replaceChildren(...kinds.map(kind => {
    const box = document.createElement('details'), head = document.createElement('summary'), mine = list.filter(m => kindOf(m) === kind), count = document.createElement('i');
    count.textContent = mine.length;
    head.append(kind, count);
    box.open = kind === (openKind ?? kindOf(model));
    head.addEventListener('click', e => { e.preventDefault(); openKind = box.open ? '' : kind; draw(); });
    box.append(head, ...mine.map(item));
    return box;
  }));
}
function drawTabs() {
  const tabs = [['anim', 'Animation'], ...(model.faces ? [['face', 'Faces']] : []), ...(gear.slots(model).length ? [['gear', 'Gear']] : [])];
  if (!tabs.some(([id]) => id === tab)) tab = 'anim';
  $('tabs').replaceChildren(...tabs.map(([id, name]) => tabButton(name, id === tab, () => { tab = id; draw(); })));
}
// Gear: a whole set and below it one list per slot
function drawOutfit() {
  const on = gear.of(model), any = Object.keys(on).length > 0, slots = gear.slots(model);
  const pick = (name, empty, options, value, change) => {
    const label = document.createElement('label'), select = document.createElement('select');
    label.className = 'slot';
    select.append(new Option(empty, ''), ...options.map(([id, text]) => new Option(text, id)));
    select.value = value;
    select.classList.toggle('on', !!value);
    select.addEventListener('change', () => { change(select.value); dress(); });
    label.append(name, select);
    return label;
  };
  const sets = Object.entries(SETS).filter(([id]) => slots.some(s => s.items.some(m => m.set === id)));
  $('stories').replaceChildren(
    pick('Set', any ? 'custom' : 'select', sets, gear.setOf(model), id => { if (id) gear.wearSet(model, id); }),
    ...slots.map(({ id, name, items }) => pick(name, 'none', items.map(m => [m.id, m.name]), on[id]?.id ?? '', v => gear.wear(model, id, items.find(m => m.id === v)))));
  const add = (name, off, click) => { const b = tabButton(name, false, click); b.removeAttribute('aria-pressed'); b.disabled = off; return b; };
  $('add').replaceChildren(
    add('Put everything on', false, () => { gear.wearAll(model); dress(); }),
    add('Take everything off', !any, () => { gear.strip(model); dress(); }));
}
function drawStories() {
  const isF = tab === 'face', ownId = isF ? faceId : mineId;
  const own = mine.filter(c => !isFolders(c) && c.model === model.id && isFace(c) === isF).sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const ready = Object.keys(isF ? model.faces : model.anims).map(n => ({
    key: n, name: n, on: !find(ownId) && n === (isF ? face : anim),
    open() {
      editor.close();
      if (isF) { face = n; faceId = null; } else {
        anim = n;
        mineId = null;
        t = 0;
        if (model.animFace?.[n]) { face = model.animFace[n]; faceId = null; }
        if (!find(faceId)) face ??= firstFace();
      }
      playing = true;
      draw();
    }
  }));
  const saved = own.map(c => ({
    key: c.id, name: c.name, on: c.id === ownId, edit: () => edit(c),
    open() {
      if (editor.clip) return edit(c);
      if (isF) { faceId = c.id; face = null; } else { mineId = c.id; faceId = face = null; }
      t = 0;
      playing = true;
      draw();
    }
  }));
  folders.draw(model, tab, mine, [...ready, ...saved], {
    label: isF ? 'New face' : 'New animation',
    make(place) {
      const c = {
        id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), model: model.id, kind: tab,
        name: (isF ? 'Face ' : 'Animation ') + (own.length + 1), length: 2, keys: [toKey(0, current())]
      };
      store.save(c);
      place?.(c.id);
      edit(c);
    }
  });
}
function draw() {
  drawModels();
  drawTabs();
  if (tab === 'gear') drawOutfit(); else drawStories();
  const a = find(mineId), f = find(faceId);
  $('now-anim').textContent = a?.name ?? anim;
  $('now-face').textContent = f?.name ?? face ?? '';
  const editable = tab === 'face' ? f : a;
  $('now-edit').hidden = !editable;
  $('now-edit').textContent = tab === 'face' ? 'Edit face' : 'Edit animation';
  $('now-edit').onclick = () => edit(editable);
  setIcon($('view-play'), playing ? 'pause' : 'play');
  $('view-play').setAttribute('aria-label', playing ? 'Stop' : 'Play');
  $('rig').setAttribute('aria-pressed', rig);
  if (editor.clip) iconOpen = false;
  if (iconOpen) iconEditor.show(model); else iconEditor.hide();
  $('now-icon').hidden = !iconOpen;
  $('zoom').hidden = !model.closeup;
  $('zoom').setAttribute('aria-pressed', close);
  sound.show({ model, key: a?.id ?? anim, name: a?.name ?? anim, custom: a?.length, gear: gear.of(model) });
}

const togglePlay = () => { playing = !playing; if (!playing) sound.hush(); draw(); };
$('view-play').addEventListener('click', togglePlay);
addEventListener('keydown', e => {
  if (e.key !== ' ' || editor.clip || e.target.matches('input, button:focus-visible')) return;
  e.preventDefault();
  document.activeElement?.blur();
  togglePlay();
});
$('rig').addEventListener('click', () => { rig = !rig; const c = editor.clip, bones = !!c && !isFace(c); viewer.setRig(rig, bones); if (bones) viewer.select(editor.bone); draw(); });
// Wireframe wins over pixels, the original look comes back when it is turned off
const setLook = (p, w) => {
  pixel = p;
  wire = w;
  viewer.setPixel(p);
  viewer.setWire(w);
  $('pixel').setAttribute('aria-pressed', p && !w);
  $('wire').setAttribute('aria-pressed', w);
};
$('pixel').addEventListener('click', () => setLook(wire || !pixel, false));
$('wire').addEventListener('click', () => setLook(pixel, !wire));
// Hits: click the model with the selected weapon or spell
const { impact } = viewer;
const armory = models.filter(m => typeOf(m).slot === 'weapon');
const options = (name, list) => { const g = document.createElement('optgroup'); g.label = name; g.append(...list.map(([id, text]) => new Option(text, id))); return g; };
$('hit-with').append(options('Weapons', armory.map(m => [m.id, m.name])), options('Spells', Object.entries(SPELLS).map(([id, name]) => ['spell:' + id, name])));
const load = () => { const v = $('hit-with').value; impact.weapon = v.startsWith('spell:') ? { spell: v.slice(6) } : { item: armory.find(m => m.id === v) }; };
$('hit-with').addEventListener('change', load);
$('hit-power').addEventListener('input', e => { impact.power = +e.target.value; });
$('hit-heal').addEventListener('click', () => impact.heal());
$('hit').addEventListener('click', () => {
  impact.on = !impact.on;
  $('hit').setAttribute('aria-pressed', impact.on);
  $('hits').hidden = !impact.on;
  $('stage').classList.toggle('aim', impact.on);
});
load();
$('icon').addEventListener('click', () => { iconOpen = true; draw(); });
$('now-icon').addEventListener('click', () => { iconOpen = false; draw(); });
$('zoom').addEventListener('click', () => { zoom(!close); draw(); });
const fromHash = () => models.find(m => '#' + m.id === location.hash);
addEventListener('hashchange', () => { const m = fromHash(); if (m && m !== model) openModel(m); });

openModel(fromHash() ?? models[0]);

// Work in progress stays open after a new version of the page
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ model: model.id, anim, face, mineId, faceId, rig, close, pixel, wire, tab, view: viewer.getView(), edit: editor.state() }));
hot?.ready?.(d => {
  const m = models.find(x => x.id === d?.model);
  if (!m) return;
  if (m !== model) openModel(m);
  if (m.anims[d.anim]) anim = d.anim;
  face = m.faces?.[d.face] ? d.face : d.mineId || d.faceId ? null : face;
  faceId = d.faceId ?? null;
  mineId = d.mineId ?? null;
  tab = d.tab ?? tab;
  rig = !!d.rig;
  close = !!d.close;
  setLook(d.pixel ?? true, !!d.wire);
  if (d.view) viewer.goTo(d.view, true);
  viewer.setRig(rig, false);
  if (d.edit?.clip) { store.save(d.edit.clip); edit(d.edit.clip, d.edit.t); }
  draw();
});

viewer.start(dt => {
  const c = editor.clip;
  if (c) {
    const target = editor.tick(dt);
    if (isFace(c)) target.pose = builtin(Object.keys(model.anims)[0], 0);   // the body stands still while a face is being tuned
    viewer.apply(target, 0, 1);
    if (editor.playing && !isFace(c)) sound.tick(editor.state().t, dt);
    return viewer.effects(editor.playing && !isFace(c) ? dt : 0);
  }
  if (!playing) return;
  t += dt;
  const now = current(), voice = sound.mouth(), open = model.morphs?.open;
  if (voice && open) now.face = { ...now.face, open: Math.max(now.face.open ?? 0, voice * open[2]) };   // mouth driven by the voice
  viewer.apply(now, t, 1 - Math.exp(-dt * 14));
  sound.tick(t, dt);
  viewer.effects(dt, find(mineId) ? null : anim, t);
});

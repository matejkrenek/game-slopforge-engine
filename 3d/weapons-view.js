// The Objects view: turn a weapon or another object around, spread it apart, cut it open, look at every part and play how it works. What it shows is in weapons.js
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { icon, row } from '../lib/library.js';
import { hideButton, pale } from '../lib/shown.js';
import { onTable } from '../lib/tables.js';
import { applyPose } from '../weapon/pose.js';
import { createWeaponPanel } from '../weapon/panel.js';
import { soundName } from '../weapon/sound.js';
import { createGripsView } from './grips-view.js';
import { createGround } from './ground.js';
import { paletteOf, showBody } from './hitboxes.js';
import { loadModel } from './models.js';
import { createCoat } from './coat.js';
import { createPicture } from './picture.js';
import { createShots } from './shots.js';
import { createMuzzleDevice } from './muzzle-device.js';
import { createSampler } from '../sound/sampler.js';
import { lightFromScene } from './surroundings.js';
import { WEAPONS } from './weapons.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const SIDES = { Left: [-1, 0.05, 0], Right: [1, 0.05, 0], Top: [0.001, 1, 0.02], Front: [0.25, 0.12, -1], Back: [0.12, 0.3, 1] };

// Folders of the list, what is open in them stays in the browser. The first one is open until it is closed by hand
const openKey = 'objects-open';
let unfolded = {};
try { unfolded = JSON.parse(localStorage.getItem(openKey)) ?? {}; } catch {}
const FOLDERS = [...new Set(WEAPONS.map(w => w.folder).filter(Boolean))];
const isOpen = f => unfolded[f] ?? f === FOLDERS[0];
function unfold(f, on) {
  unfolded[f] = on;
  try { localStorage.setItem(openKey, JSON.stringify(unfolded)); } catch {}
}

const FOV = 26, HELD_FOV = 46;   // degrees: an object from far away, and hands as person.js shows them

// A dark studio with large soft lamps, only for reflections
function studio() {
  const scene = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1);
  const add = (size, at, color, power) => {
    const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.scale.set(...size); m.position.set(...at); scene.add(m);
  };
  add([12, 7, 12], [0, 1, 0], '#989ba0', 0.26);
  add([5, 0.1, 1.6], [0, 4, -1.2], '#ffffff', 9);
  add([3, 0.1, 1], [-1.5, 4, 2.6], '#ffffff', 5);
  add([0.1, 2.6, 3.4], [-5, 1.6, 0.6], '#f2f6ff', 5);
  add([0.1, 3, 1.2], [5, 1.4, -1.6], '#fff7ee', 7);
  add([0.1, 3, 0.7], [5, 1.4, 2], '#fff7ee', 4);
  add([2.6, 0.7, 0.1], [0.4, 1.2, 5], '#ffffff', 3);
  add([9, 0.1, 9], [0, -2, 0], '#b8b8b8', 0.3);
  return scene;
}

export function createWeaponsView(root, setSub) {
  const list = el('div', { className: 'lib' }), stage = el('div', { className: 'w-stage' }), side = el('div', { className: 'w-side' }), foot = el('div', { className: 'w-foot' });
  const canvas = el('canvas'), marks = el('div', { className: 'w-marks' }), tools = el('div', { className: 'w-tools' }), message = el('p', { className: 'w-message', textContent: 'Loading…' }), note = el('p', { className: 'w-note', hidden: true });
  stage.append(canvas, marks, tools, message, note);
  root.append(list, stage, side, foot);

  const picture = createPicture(canvas, { exposure: 1, bloom: 0.03, aoReach: [0.012, 0.012], vignette: 0.12, grain: 0.01 });
  picture.renderer.localClippingEnabled = true;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 6), controls = new OrbitControls(camera, canvas);
  scene.background = new THREE.Color('#53565b');
  scene.environmentIntensity = 1;
  Object.assign(controls, { minDistance: 0.07, maxDistance: 2, enableDamping: true, dampingFactor: 0.12, zoomToCursor: true });
  const sun = new THREE.DirectionalLight('#fff4e4', 1.9);
  sun.position.set(0.5, 0.9, 0.35);
  sun.castShadow = true;
  sun.userData.detail = 0.5;
  Object.assign(sun.shadow.camera, { left: -0.3, right: 0.3, top: 0.3, bottom: -0.3, near: 0.1, far: 2.4 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.0006; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  scene.environment = lightFromScene(picture.renderer, studio(), [0, 0, 0], { bounces: 1 });

  const plane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);   // keeps what is left of it
  const inside = new THREE.MeshBasicMaterial({ color: '#8c4a43', side: THREE.BackSide, clippingPlanes: [plane] });   // the inner side of a cut wall seen through the cut looks like the cut itself
  let weapon = null, nodes = {}, rests = new Map(), away = new Map(), skins = [], rounds = [], panel = null, pose = null, hands = null, shots = null, moment = null, sfx = null;
  let hitboxes = false, body = null;   // parts that bullets meet, shown over something alive that has `targets`
  let coat = null, area = null;   // paint of a weapon that has `finishes`, and which area of it is painted, null = all of it
  let fitted = {}, hidden = [];   // chosen attachments: { slot: { option, object } }, names of parts they hide
  let spread = 0, filled = 0, cut = null, names = false, writing = true, picked = null, alone = false, move = null, fallen = [], live = null, ground = null, speed = 1, went = 0, shown = false, dirty = true, frame = 0, turn = 0, fly = null;
  const draw = () => { dirty = true; };
  controls.addEventListener('change', draw);
  controls.addEventListener('start', () => { fly = null; });

  // --- Model
  async function open(id) {
    const next = WEAPONS.find(w => w.id === id) ?? WEAPONS[0], mine = ++turn;
    if (next === weapon) return;
    if (next.folder && !isOpen(next.folder)) unfold(next.folder, true);   // it may come from the address
    message.hidden = false;
    message.textContent = 'Loading…';
    if (next.live) return openLive(next, mine);
    const files = await Promise.all([next.model ? loadModel(next.model) : built(next), next.round && loadModel(next.round)]);
    if (mine !== turn) return;
    clear();
    weapon = next;
    const [file, round] = files, model = next.only ? alonePart(file, next.only) : file;
    for (const n of next.without ?? []) { model.parts.get(n)?.removeFromParent(); model.parts.delete(n); }
    scene.add(model.root);
    nodes = Object.fromEntries(model.parts);
    if (!next.parts) spread = 0;
    if (round) {
      const put = (name, parent) => { const g = parent ?? new THREE.Group(), copy = round.root.clone(true); if (!parent) { g.name = name; model.root.add(g); nodes[name] = g; copy.getObjectByName('link')?.removeFromParent(); } g.add(copy); rounds.push(g); g.visible = false; };
      for (const name of model.parts.keys()) if (/^mag_round_/.test(name)) put(name, nodes[name]);
      put('round_chamber'); put('round_feed');
      if (next.mechanics?.magazine.tube) { put('round_load'); model.root.add(nodes.load_hand = new THREE.Object3D()); }
    }
    for (const o of Object.values(nodes)) rests.set(o, { position: o.position.clone(), quaternion: o.quaternion.clone(), scale: o.scale.clone() });
    for (const p of partsOf()) if (p.away && nodes[p.id]) away.set(nodes[p.id], new THREE.Vector3(...p.away));
    prepare(model.root);
    if (weapon.finishes) coat = createCoat(model.root, { ...weapon.coat, own: true });
    message.hidden = true;
    if (weapon.hands) hands = createGripsView({ weapon, nodes, root: model.root, scene, changed: () => place(), panel: () => { if (weapon === next) drawSide(); } });
    if (weapon.shooting && weapon.mechanics && round) {
      shots = createShots({ scene, root: model.root, nodes, round, mechanics: weapon.mechanics, shooting: weapon.shooting, onLand: force => { if (panel.loud) sfx.play(soundName(weapon.mechanics, 'case-hit'), { surface: 'concrete', force, distance: 1.4 }); } });
      sfx ??= createSampler();
      sfx.prepare();
    }
    if (weapon.mechanics) {
      foot.hidden = false;
      panel = createWeaponPanel(foot, {
        spec: weapon.mechanics, ...shots ? { sound: Object.create(sfx, { play: { value: playShot } }), speed: 1, tail: 2.5 } : {},
        ...weapon.moves && hands ? { moves: { list: weapon.moves.list, play: async id => (await Promise.all([weapon.moves.play(id, Object.fromEntries(Object.entries(fitted).map(([slot, f]) => [slot, f.option]))), hands.load()]))[0] }, onOpen: opened } : {},
        show(p, now) { pose = p; moment = now; hands?.follow(now.run.wear ? now.run : null, now.time); hands?.live(now.state); place(); shots?.burn(now.run, now.time, now); keepInView(); }
      });
    }
    else foot.hidden = true;
    filled = weapon.fill?.start ?? 0;
    if (weapon.fill && !panel) pose = weapon.fill.pose(filled);
    place();
    fit();
    look(weapon.side ?? 'Left', true);
    drawList(); drawSide(); setSub(weapon.id);
  }
  // Something that moves by itself: no parts, the same list of moves
  const kept = new Map();
  async function openLive(next, mine) {
    if (!kept.has(next)) kept.set(next, next.live().catch(e => { kept.delete(next); throw e; }));
    const one = await kept.get(next);
    if (mine !== turn) return;
    clear();
    weapon = next; live = one; foot.hidden = true; message.hidden = true;
    ground = createGround(live.size[1] * 1.6);
    scene.add(live.root, ground.mesh);
    move = live.moves[0].id;
    live.play(move);
    went = 0; stay.copy(live.at);
    bare();
    fit();
    look(weapon.side ?? 'Front', true);
    drawList(); drawSide(); say(); setSub(weapon.id);
  }
  // Kinds of its parts, left and right are one: { name, note, color }
  function kinds() {
    const found = new Map();
    for (const o of live?.targets ?? []) { const { part } = o.userData, { name = part, note = '' } = live.partOf?.(part) ?? {}; if (!found.has(name)) found.set(name, { name, note, color: paletteOf(found.size), parts: new Set() }); found.get(name).parts.add(part); }
    return [...found.values()];
  }
  function bare() {
    body?.dispose(); body = null;
    if (!hitboxes || !live?.targets) return;
    const all = kinds();
    body = showBody(live.targets, part => all.find(k => k.parts.has(part)).color);
    scene.add(body.root);
  }
  const stay = new THREE.Vector3();   // where it was in the last picture
  function goOn(now) {
    const dt = went ? Math.min(0.05, (now - went) / 1000) * speed : 0;
    went = now;
    live.update(dt, camera);
    body?.follow();
    say();
    // A jump back to the start takes the camera along too
    step.subVectors(live.at, stay).setY(0);
    for (const v of [camera.position, controls.target, ...fly ? [fly.position, fly.target] : []]) v.add(step);
    stay.copy(live.at);
    follow();
    dirty = true;
  }
  // What the object itself says about what happens to it
  function say() { const text = live?.note ?? ''; if (note.textContent !== text) note.textContent = text; note.hidden = !text; canvas.classList.toggle('shoots', !!live?.shoot); }
  function follow() {
    const { x, z } = live.at, l = Math.hypot(...live.size);
    ground.under(x, z);
    sun.target.position.set(x, 0, z); sun.position.set(0.45, 0.82, 0.32).multiplyScalar(l * 4).add(sun.target.position);
  }
  // What hands do with it was chosen, null = the weapon alone again. The first one is seen as the player sees it, then the camera stays where it is
  function opened(id) {
    const was = move;
    move = id;
    for (const o of fallen) o.removeFromParent();
    fallen = id ? panel.run.loose : [];
    for (const o of fallen) scene.add(o);
    if (!id && was) look(weapon.side ?? 'Left', true);
    eyes.hidden = !id;
    drawSide();
    if (id && !was) lookOut();
  }
  // Every mesh gets a material of its own, so that it can be cut and lit up
  function prepare(root) {
    const info = new Map(partsOf().map(p => [p.id, p])), meshes = [];
    root.traverse(o => { if (o.isMesh) meshes.push(o); });
    for (const o of meshes) {
      let part = o;
      while (part && !info.has(part.name)) part = part.parent;
      const p = info.get(part?.name), whole = !p || p.whole || rounds.some(g => inPart(o, g.name));
      o.userData.part = p?.id;
      o.userData.whole = whole;
      o.material = o.material.clone();
      if (p?.layer) Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      skins.push(o);
      if (!whole && !p.layer) { o.material.side = THREE.FrontSide; const f = new THREE.Mesh(o.geometry, inside); f.visible = false; f.userData.fill = true; o.add(f); }
    }
  }
  // Puts a thing from `attachments` on the weapon, null = as it is made
  async function attach(slot, option) {
    const mine = turn, object = await option?.build();
    if (mine !== turn) return;
    const old = fitted[slot];
    if (old) { old.object.removeFromParent(); skins = skins.filter(o => { if (!inPart(o, old.object.name)) return true; o.material.dispose(); return false; }); }
    delete fitted[slot];
    if (option) {
      object.name = 'attached_' + slot;
      object.position.set(...(option.at ?? [0, 0, 0]));
      (option.parent ? nodes[option.parent] : Object.values(nodes)[0]).add(object);
      fitted[slot] = { option, object };
      prepare(object);
      coat?.add(object, { on: option.parent && nodes[option.parent], at: option.at });
    }
    hidden = Object.values(fitted).flatMap(f => f.option.hide ?? []);
    hands?.replace(Object.values(fitted).flatMap(f => f.option.grips ?? []));
    muffle();
    place(); drawSide();
    if (camera.fov === FOV) { fit(); look(); }   // what sticks out is in the picture too, not when looking out of the eyes
  }
  async function paint(finish) {
    const mine = coat;
    await mine.put(finish, texture => picture.ready(texture), area);
    if (mine === coat) { drawSide(); draw(); }
  }
  // A thing on the muzzle changes the shots of every demo and what they sound like
  let muffled = null;
  function muffle() {
    const f = Object.values(fitted).find(f => f.option.device);
    if (f === muffled || !shots) return;
    muffled = f;
    const can = f && createMuzzleDevice(f.option.device, { body: weapon.shooting.body, speed: weapon.mechanics.bullet.speed / 1000 });
    can?.shot();   // shown as it is after the first one
    shots.fit(can ?? null, f?.object.getObjectByName(f.option.muzzle) ?? null);
  }
  function playShot(id, values, options) {
    const { sound, also } = (id === soundName(weapon.mechanics, 'fire') && muffled?.option) || {};
    if (also) sfx.play(also, values, options);
    return sfx.play(sound ? soundName(weapon.mechanics, 'fire', { sound }) : id, values, options);
  }
  const partsOf = () => weapon.parts ?? [];
  const named = root => { const parts = new Map(); root.traverse(o => { if (o.name) parts.set(o.name, o); }); return { root, parts }; };
  const built = async next => { const g = new THREE.Group(); g.add(await next.build()); return named(g); };
  function alonePart(file, name) {
    const root = new THREE.Group(), o = file.part(name);
    o.position.set(0, 0, 0); o.quaternion.identity();
    root.add(o);
    return named(root);
  }
  // Camera, shadow and shaded corners by the size of the object
  function fit() {
    const l = bounds().getSize(size).length();
    Object.assign(controls, { minDistance: l * 0.25, maxDistance: l * 8 });
    Object.assign(camera, { near: l * 0.04, far: l * 16 });
    camera.updateProjectionMatrix();
    sun.position.set(0.45, 0.82, 0.32).multiplyScalar(l * 4);
    Object.assign(sun.shadow.camera, { left: -l * 1.2, right: l * 1.2, top: l * 1.2, bottom: -l * 1.2, near: l * 0.5, far: l * 9 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = l * 0.0025;
    picture.look.aoReach = [l * 0.05, l * 0.05];
  }
  function clear() {
    panel?.dispose(); hands?.dispose(); shots?.dispose(); panel = null; pose = null; hands = null; shots = null; moment = null; laid = 0; picked = null; alone = false; move = null; fallen = []; eyes.hidden = true;
    ground?.dispose(); body?.dispose(); live = ground = body = null; sun.target.position.set(0, 0, 0);
    foot.replaceChildren(); say();
    for (const o of skins) o.material.dispose();
    if (weapon) scene.children.filter(o => o !== sun && o !== sun.target).forEach(o => scene.remove(o));
    coat?.dispose(); coat = area = null;
    nodes = {}; fitted = {}; muffled = null; hidden = []; rests = new Map(); away = new Map(); skins = []; rounds = [];
  }

  // Everything goes back to rest, then to the pose of the mechanism and then apart
  function place() {
    if (!weapon || live) return;
    for (const [o, r] of rests) { o.position.copy(r.position); o.quaternion.copy(r.quaternion); o.scale.copy(r.scale); }
    const only = hands?.show, wanted = hands?.pose() ?? pose;   // a grip may want its part alone and at rest
    if (wanted) {
      applyPose(nodes, wanted);
      moment?.run.dress?.(nodes, moment.time);
      for (const g of rounds) { const kind = only ? 'live' : wanted[g.name]?.kind; if (only) g.visible = true; g.traverse(o => { if (/^(case|primer|bullet|case_fired)$/.test(o.name)) o.visible = (o.name === 'case_fired') === (kind === 'case'); }); }
    }
    for (const [o, v] of away) {
      const off = wanted?.[o.name]?.off;   // a unit taken off lies aside
      if (off) o.visible = true;
      if (off || spread) o.position.addScaledVector(away.get(nodes[wanted?.[o.name]?.with]) ?? v, off ? Math.max(spread, 1) : spread);
    }
    if (shots && moment) shots.move(moment.run, moment.time);
    moment?.run.scatter?.(moment.time);
    for (const o of skins) {
      const p = o.userData.part, mark = o.name.startsWith('markings');
      const show = !(mark && !writing) && !(alone && picked && !inPart(o, picked)) && !hidden.some(id => inPart(o, id)) && !(only && !only.some(id => inPart(o, id)));
      o.layers.mask = show ? 1 : 0;
      const f = o.children.find(c => c.userData.fill);
      if (f) { f.visible = cut !== null; f.layers.mask = o.layers.mask; }
      o.material.clippingPlanes = cut !== null && !o.userData.whole ? [plane] : null;
      o.material.clipShadows = true;
      const on = picked && !alone && p && inPart(o, picked);
      const { emissive } = o.material;   // a mark in a pane of glass has none, a part that shines by itself keeps its light
      if (emissive) { const own = o.userData.shine ??= [emissive.clone(), o.material.emissiveIntensity]; if (on) emissive.set('#2b66b1'); else emissive.copy(own[0]); o.material.emissiveIntensity = on ? 0.35 : own[1]; }
    }
    if (cut !== null) plane.constant = cut;
    hands?.place();
    draw();
  }
  // Parts laid aside while taking apart would be out of the picture, so the camera steps back when one goes off or on
  let laid = 0;
  function keepInView() {
    const now = Object.values(pose).filter(p => p.off && !p.with).length;
    if (now === laid) return;
    laid = now;
    look(null);
  }
  const inPart = (o, id) => { for (; o; o = o.parent) if (o.name === id) return true; return false; };

  // --- Camera
  const box = new THREE.Box3(), size = new THREE.Vector3(), middle = new THREE.Vector3(), one = new THREE.Box3();
  function bounds(id) {
    box.makeEmpty();
    scene.updateMatrixWorld();
    for (const o of skins) if (o.layers.mask && (!id || inPart(o, id))) {
      let seen = true;
      for (let p = o; p; p = p.parent) seen &&= p.visible;
      if (seen) { o.geometry.boundingBox ?? o.geometry.computeBoundingBox(); box.union(one.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); }
    }
    if (live) { const [w, h, d] = live.size, { x, z } = live.at; box.min.set(x - w / 2, 0, z - d / 2); box.max.set(x + w / 2, h, z + d / 2); }
    if (!id) for (const p of hands?.points() ?? []) box.expandByPoint(p);
    return box;
  }
  function look(name, now, id) {
    if (name && camera.fov !== FOV) { camera.fov = FOV; camera.updateProjectionMatrix(); }
    const b = bounds(id);
    if (b.isEmpty()) return;
    b.getCenter(middle); b.getSize(size);
    const to = name ? new THREE.Vector3(...SIDES[name]).normalize() : camera.position.clone().sub(controls.target).normalize();
    const tall = Math.tan(camera.fov * Math.PI / 360), across = name === 'Front' || name === 'Back' ? Math.max(size.x, size.z * 0.35) : Math.max(size.z, size.x);
    const far = Math.max(size.y / tall, across / tall / camera.aspect, 0.005) * 0.56 + (name === 'Left' || name === 'Right' ? size.x / 2 : size.length() * 0.12 + (across === size.x ? 0 : size.z * 0.45));
    fly = { target: middle.clone(), position: middle.clone().addScaledVector(to, far) };
    if (now) { controls.target.copy(fly.target); camera.position.copy(fly.position); fly = null; }
    draw();
  }

  // Out of the eyes of the one who holds it, with the angle at which the game shows hands
  function lookOut() {
    camera.fov = HELD_FOV; camera.updateProjectionMatrix();
    camera.position.copy(panel.run.eyes); controls.target.copy(panel.run.eyes).add(step.set(0, 0, -0.45));
    fly = null;
    draw();
  }
  // The eye behind the sight
  const eyeOf = () => Object.values(fitted).find(f => f.option.eye)?.option.eye ?? weapon.eye;
  function lookThrough() {
    const { at, far } = eyeOf(), target = new THREE.Vector3(...at);
    fly = { target, position: target.clone().add(step.set(0, 0, far)) };
    draw();
  }

  // --- Picking
  const ray = new THREE.Raycaster(), spot = new THREE.Vector2();
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => {
    if (e.button || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(spot.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera);
    if (live) { live.shoot?.(ray.ray.origin.clone(), ray.ray.direction.clone()); return; }
    const hit = ray.intersectObjects(skins.filter(o => o.layers.mask && !o.name.startsWith('markings')), false).find(h => {
      for (let p = h.object; p; p = p.parent) if (!p.visible) return false;
      return !h.object.material.clippingPlanes || plane.distanceToPoint(h.point) > 0;
    });
    pick(hit?.object.userData.part ?? null);
  });
  canvas.addEventListener('dblclick', () => { if (picked) look(null, false, picked); });
  function pick(id) { picked = id; if (!id) alone = false; place(); drawList(); drawSide(); }

  // --- Panels
  onTable(() => drawList());   // the eyes
  function drawList() {
    if (!weapon) return;
    const box = el('div', { className: 'w-list' });
    const things = f => WEAPONS.filter(w => w.folder === f).map(w => { const { table, id } = w.row ?? { table: 'weapons', id: w.id }; return pale(row(w.name, w === weapon, () => open(w.id), ...hideButton(table, { id, name: w.name })), table, id); });
    if (WEAPONS.length > 1) {
      box.append(...FOLDERS.map(folder), ...things(undefined), el('hr'));
      if (weapon.groups) box.append(el('h2', { className: 'w-of', textContent: 'Parts: ' + weapon.name }));
    }
    function folder(f) {
      const on = isOpen(f), inside = things(f);
      const head = el('button', { type: 'button' }, icon(on ? 'open' : 'shut'), icon('folder'), el('span', { textContent: f }), el('i', { textContent: inside.length }));
      head.setAttribute('aria-expanded', on);
      head.addEventListener('click', () => { unfold(f, !on); drawList(); });
      return el('div', {}, el('div', { className: 'row folder' }, head), el('div', { className: 'inside', hidden: !on }, ...inside));
    }
    for (const [id, name] of Object.entries(weapon.groups ?? {})) {
      box.append(el('h2', { textContent: name }), ...partsOf().filter(p => p.group === id && !p.layer).map(p => row(p.name, p.id === picked, () => pick(p.id === picked ? null : p.id))));
    }
    const top = list.querySelector('.w-list')?.scrollTop ?? 0;
    list.replaceChildren(el('h1', { textContent: 'Objects' }), box);
    box.scrollTop = top;
  }
  function range(label, min, max, step, value, fn) {
    const i = el('input', { type: 'range', min, max, step, value });
    i.addEventListener('input', () => fn(+i.value));
    return el('label', { className: 'w-range' }, label, i);
  }
  function check(label, on, fn) {
    const i = el('input', { type: 'checkbox', checked: on });
    i.addEventListener('change', () => fn(i.checked));
    return el('label', { className: 'w-check' }, i, label);
  }
  function button(label, on, fn) {
    const b = el('button', { type: 'button', textContent: label });
    if (on !== null) b.setAttribute('aria-pressed', on);
    b.addEventListener('click', fn);
    return b;
  }
  function drawSide() {
    if (!weapon) return;
    const all = partsOf(), p = all.find(x => x.id === picked), wide = weapon.width ?? 0.016, writes = all.some(x => x.layer);
    const cutRange = range('Place of the cut', -wide, wide, 0.0002, cut ?? 0, v => { cut = v; place(); });
    cutRange.hidden = cut === null;
    const list = live ? live.moves.length > 1 ? live.moves : [] : panel && hands && weapon.moves?.list || [], play = id => { if (!live) return panel.perform(id); live.play(move = id); drawSide(); };
    const choices = first => (live?.choices ?? []).filter(c => !!c.first === first).flatMap(({ name, options, get, pick }) => [el('h2', { textContent: name }), el('div', { className: 'w-buttons' }, ...options.map(o => button(o.name, get() === o.id, () => { pick(o.id); drawSide(); })))]);
    side.replaceChildren(
      ...choices(true),
      ...list.length ? [el('h2', { textContent: 'Animations' })] : [],
      ...[...new Set(list.map(m => m.group))].flatMap(g => [el('h3', { textContent: g }), el('div', { className: 'w-buttons' }, ...list.filter(m => m.group === g).map(m => button(m.name, m.id === move, () => play(m.id))))]),
      ...live && list.length ? [range('Speed', 0, 1, 0.05, speed, v => { speed = v; })] : [],
      ...choices(false),
      ...live?.targets ? [check('Hitboxes', hitboxes, on => { hitboxes = on; bare(); drawSide(); }), ...hitboxes ? [el('dl', { className: 'w-kinds' }, ...kinds().flatMap(k => { const dot = el('i'); dot.style.background = k.color; return [el('dt', {}, dot, k.name), el('dd', { textContent: k.note })]; }))] : []] : [],
      ...weapon.fill && !panel ? [range(weapon.fill.name, 0, weapon.fill.max, 1, filled, v => { filled = v; pose = weapon.fill.pose(v); place(); })] : [],
      ...(weapon.attachments ?? []).flatMap(({ id, name, options }) => [el('h2', { textContent: name }), el('div', { className: 'w-buttons' },
        ...[{ name: 'Own' }, ...options].map(o => button(o.name, (fitted[id]?.option.id ?? undefined) === o.id, () => attach(id, o.id ? o : null).catch(console.error))))]),
      ...weapon.finishes && coat ? [el('h2', { textContent: 'Skin' }), el('div', { className: 'w-buttons' }, ...[null, ...coat.areas].map(a => button(a ? a[0].toUpperCase() + a.slice(1) : 'All of it', area === a, () => { area = a; drawSide(); }))),
        el('div', { className: 'w-buttons' }, ...[null, ...weapon.finishes].map(f => button(f?.name ?? 'Own', (area ? [coat.now[area]] : Object.values(coat.now)).every(now => now === f), () => paint(f).catch(console.error))))] : [],
      ...eyeOf() ? [el('div', { className: 'w-buttons' }, button('Look through the sight', null, lookThrough))] : [],
      ...all.length ? [range('Spread apart', 0, 1, 0.005, spread, v => { spread = v; place(); }),
      check('Cut open', cut !== null, on => { cut = on ? 0 : null; place(); drawSide(); if (on) look('Right'); }), cutRange,
      check('Names of parts', names, on => { names = on; draw(); }),
      ...writes ? [check('Writing on the metal', writing, on => { writing = on; place(); })] : []] : [],
      ...p ? [el('h2', { textContent: p.name }), el('p', { textContent: p.note ?? '' }), el('div', { className: 'w-buttons' }, button('Only this part', alone, () => { alone = !alone; place(); drawSide(); look(null, false, alone ? picked : null); }), button('Come closer', null, () => look(null, false, picked)))]
        : !all.length ? [] : [el('p', { className: 'w-hint', textContent: 'Click a part to see what it does.' })],
      ...hands ? [hands.draw()] : []);
  }
  const eyes = button('Eyes', null, lookOut);
  eyes.hidden = true;
  tools.append(eyes, ...Object.keys(SIDES).map(n => button(n, null, () => look(n))));

  // --- Names over the picture, those that would lie over another one are left out
  const tags = new Map(), at = new THREE.Vector3();
  function drawNames() {
    const show = [], w = stage.clientWidth, h = stage.clientHeight, taken = [];
    if (weapon && (names || picked)) for (const p of partsOf()) if (!p.layer && nodes[p.id] && (names && !alone || p.id === picked)) show.push(p);
    show.sort((a, b) => (b.id === picked) - (a.id === picked));
    const used = new Set();
    for (const p of show) {
      if (bounds(p.id).isEmpty()) continue;
      box.getCenter(at).project(camera);
      if (at.z > 1) continue;
      let tag = tags.get(p.id);
      if (!tag) { tag = el('span', { textContent: p.name }); tags.set(p.id, tag); marks.append(tag); }
      tag.hidden = false;
      const x = (at.x + 1) / 2 * w, y = (1 - at.y) / 2 * h, a = tag.offsetWidth / 2 + 3, b = 13;
      if (p.id !== picked && taken.some(t => Math.abs(t[0] - x) < t[2] + a && Math.abs(t[1] - y) < t[3] + b)) { tag.hidden = true; continue; }
      taken.push([x, y, a, b]);
      tag.classList.toggle('on', p.id === picked);
      tag.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
      used.add(p.id);
    }
    for (const [id, t] of tags) if (!used.has(id)) t.hidden = true;
  }

  const orbit = new THREE.Spherical(), goal = new THREE.Spherical(), step = new THREE.Vector3();
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    picture.resize(w, h, Math.min(devicePixelRatio, 2));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    draw();
  }
  new ResizeObserver(resize).observe(stage);
  // Draws only when something has changed
  function tick() {
    frame = requestAnimationFrame(tick);
    if (live) goOn(performance.now());
    if (fly) {
      // Around the weapon, not through it
      orbit.setFromVector3(step.copy(camera.position).sub(controls.target)); goal.setFromVector3(step.copy(fly.position).sub(fly.target));
      let way = goal.theta - orbit.theta;
      way -= Math.round(way / (2 * Math.PI)) * 2 * Math.PI;
      orbit.theta += way * 0.16; orbit.phi += (goal.phi - orbit.phi) * 0.16; orbit.radius += (goal.radius - orbit.radius) * 0.16;
      controls.target.lerp(fly.target, 0.16);
      camera.position.setFromSpherical(orbit).add(controls.target);
      if (camera.position.distanceTo(fly.position) < fly.position.distanceTo(fly.target) * 0.002) fly = null;
      dirty = true;
    }
    controls.update();
    if (!dirty || !weapon) return;
    dirty = false;
    drawNames();
    picture.render(scene, camera);
  }

  return {
    get weapon() { return weapon; }, get nodes() { return nodes; }, get hands() { return hands; }, get panel() { return panel; }, get live() { return live; }, camera, controls, open, look, pick, attach, paint, lookThrough,
    set({ spread: s = spread, cut: c = cut, names: n = names, hitboxes: h = hitboxes }) { spread = s; cut = c; names = n; hitboxes = h; bare(); place(); drawSide(); },
    render() { fly && (camera.position.copy(fly.position), controls.target.copy(fly.target), fly = null); controls.update(); drawNames(); picture.render(scene, camera); },
    show(sub) {
      if (!shown) { shown = true; went = 0; resize(); frame = requestAnimationFrame(tick); }
      open(sub).catch(e => { console.error(e); message.hidden = false; message.textContent = 'The model did not load: ' + e.message; });
    },
    hide() { shown = false; cancelAnimationFrame(frame); panel?.stop(); sfx?.stop(); }
  };
}

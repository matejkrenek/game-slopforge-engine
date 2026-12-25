// The Maps view: fly or walk through a map of the project, see its hitboxes, shoot at it, try its materials. What it shows is in maps.js
import * as THREE from 'three';
import { row } from '../lib/library.js';
import { hideButton, pale } from '../lib/shown.js';
import { onTable } from '../lib/tables.js';
import { createBallistics } from './ballistics.js';
import { compare, seenIn } from './compare.js';
import { createGunfire } from './gunfire.js';
import { colorOf, createOverlay } from './hitboxes.js';
import { holesOf } from './holes.js';
import { MAPS } from './maps.js';
import { MARKS3D, RADIUS, marksOf, wipeMarks } from './marks.js';
import { MATTER } from './matter.js';
import { createPerson } from './person.js';
import { createPicture } from './picture.js';
import { QUALITY, graphics } from './quality.js';
import { scatter } from './scatter.js';
import { breath, pace } from './surfaces.js';
import { darkness, lightGradually, readyForLight } from './surroundings.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const { max, min, sin, cos, tan, PI, hypot } = Math, clamp = (v, a, b) => max(a, min(b, v));
const FOV = 62, PLAN_FOV = 9, BODY = { radius: 0.28, high: 1.8 };   // degrees, m
const LAYERS = [
  // id, name, colour, what it is, shown at first
  ['walls', 'Stops people', '#4ea1ff', 'Boxes nobody walks through'],
  ['stairs', 'Stairs', '#8be04e', 'Boxes one runs up'],
  ['clear', 'Glass', '#7ee0e8', 'Stops people, but one sees through it'],
  ['cases', 'Stops cases', '#c08bff', 'What cases fall on'],
  ['veils', 'Hides', '#ff9c3f', 'Boxes that hide but do not stop'],
  ['floors', 'Ground', '#e6cf7a', 'What steps sound like'],
  ['area', 'Area', '#ffffff', 'Where the computer may go'],
  ['starts', 'Starts', '#ff5d8f', 'A body at every place where a round begins'],
  ['spots', 'Reached places', '#5fe39b', 'Where the computer goes'],
  ['lines', 'Lines', '#ffe14d', 'Ways to chain moves']
];
const LOOKS = { finished: 'Finished', clay: 'Clay', colours: 'Colours', wire: 'Wireframe', hidden: 'Hidden' };
const WAYS = { fly: 'Fly', walk: 'Walk', plan: 'Plan' }, TOOLS = { pick: 'Pick', shoot: 'Shoot' };
const HINTS = { fly: 'Drag to look, WASD to move, E and Q up and down, Shift faster', walk: 'Click to walk. WASD, Shift runs, Space jumps, C crouches, Z lies down, Esc ends', plan: 'Drag to move, wheel to zoom' };
// What can be changed on a material: name, [from, to], how it is read and written
const VALUES = [
  ['roughness', 'Roughness', 0, 1], ['metalness', 'Metalness', 0, 1], ['envMapIntensity', 'Reflections', 0, 3], ['emissiveIntensity', 'Glow', 0, 5], ['opacity', 'Opacity', 0, 1]
];
const metres = v => v >= 1 ? v.toFixed(2) + ' m' : v >= 0.01 ? (v * 100).toFixed(1) + ' cm' : (v * 1000).toFixed(1) + ' mm';

export function createMapsView(root, setSub) {
  const list = el('div', { className: 'lib' }), stage = el('div', { className: 'w-stage' }), side = el('div', { className: 'w-side' });
  const canvas = el('canvas'), tools = el('div', { className: 'w-tools' }), note = el('p', { className: 'w-note' }), message = el('p', { className: 'w-message' }), cross = el('i', { className: 'p-cross', hidden: true }), stats = el('p', { className: 'p-stats' });
  stage.append(canvas, tools, stats, cross, note, message);
  root.append(list, stage, side);

  const quality = () => QUALITY[graphics.quality] || graphics.quality === 'custom' ? graphics.quality : 'high';
  const picture = createPicture(canvas, { quality: quality(), details: graphics.details() }), first = { ...picture.look };
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 400), plan = new THREE.PerspectiveCamera(PLAN_FOV, 1, 1, 900), overlay = createOverlay(), kept = new Map(), keys = new Set();
  camera.rotation.order = 'YXZ';
  plan.rotation.set(-PI / 2, 0, 0);
  let map = null, now = null, turn = 0, shown = false, frame = 0, went = 0, way = 'fly', tool = 'pick', look = 'finished', exposure = 1, cut = 2.6, bullet = null, picked = null, chosen = null, alone = false, lit = false, person = null, drag = null, fly = null, findings = null, checking = 0, trouble = null, fps = 0;
  const layers = { surfaces: {} }, middle = { x: 0, z: 0, wide: 30 };   // what is shown, the middle of the plan and m that are seen across

  // --- Maps
  async function open(id) {
    const next = MAPS.find(m => m.id === id) ?? MAPS[0], mine = ++turn;
    if (next === map && now) return;
    message.hidden = false; message.textContent = 'Loading…';
    if (!kept.has(next)) { const work = next.load().then(made => read(next, made)); kept.set(next, work); work.catch(() => kept.delete(next)); }
    const one = await kept.get(next);
    if (mine !== turn) return;
    leave();
    const { place } = one, { scene } = place;
    await readyForLight(picture);
    if (mine !== turn) return;
    scene.environment = place.surroundings?.texture ?? darkness(picture.renderer);
    if (!place.surroundings) {
      await picture.compile(scene, camera, scene);
      await lightGradually(picture.renderer, scene, place.light);
      place.surroundings = scene.userData.surroundings;
    }
    if (mine !== turn) return;
    map = next; now = one;
    if (one.fresh) { one.fresh = false; one.from(); }
    ({ exposure } = Object.assign(picture.look, first, map.look, place.look));
    scene.add(overlay.root);
    bullet = one.bullets[0] ?? null;
    build(); dress(); go(way);
    message.hidden = true;
    drawList(); drawSide(); setSub(map.id);
  }
  // What was changed here belongs to the view only: materials are often shared with the game
  function leave() {
    if (!now) return;
    stopCheck(); go(way === 'walk' ? 'fly' : way);
    clean();
    for (const m of now.materials) reset(m);
    for (const s of now.skins) put(s, s.own);
    overlay.root.removeFromParent(); overlay.clear();
    findings = trouble = picked = chosen = null; alone = lit = false; look = 'finished';
    sky(false);
    const { place } = now;
    picture.release(place.scene, []);
    now = map = null;
  }
  // Everything the view wants to know about a map, once
  function read(spec, made) {
    const { place } = made, targets = [], cases = [], info = new Map(), names = new Map(Object.entries(made.materials ?? {}).map(([name, m]) => [m, name])), bySurface = new Map();
    made.surround({
      target(o, surface, options = {}) { targets.push([o, surface, options]); info.set(o, { surface, ...options }); return o; },
      solid(o, surface) { cases.push(o.isObject3D ? new THREE.Box3().setFromObject(o) : o); return o; }
    });
    place.scene.updateMatrixWorld(true);
    for (const [o, surface] of targets) { o.updateWorldMatrix(true, false); if (!bySurface.has(surface)) bySurface.set(surface, []); bySurface.get(surface).push(o); }
    // Meshes that are seen, each with its own material
    const skins = [], materials = new Map();
    place.scene.traverse(o => {
      if (!o.isMesh || !o.material || Array.isArray(o.material) || !o.material.visible || o.userData.of) return;
      skins.push({ mesh: o, own: o.material, now: o.material });
      const m = o.material;
      if (!materials.has(m)) materials.set(m, { material: m, name: names.get(m) || m.name || '', meshes: 0, surface: '', was: null, instead: null });
      const one = materials.get(m);
      one.meshes++; one.surface ||= info.get(o)?.surface ?? '';
    });
    let n = 0;
    for (const m of materials.values()) m.name ||= `${m.surface || (m.material.isMeshStandardMaterial ? 'material' : 'light')} ${++n}`;
    const from = () => { const { from = [place.light[0], 6, place.light[2] + 12], to = place.light } = made.view ?? {}; aim(from, to); const { area } = made; if (area) Object.assign(middle, { x: (area.min[0] + area.max[0]) / 2, z: (area.min[1] + area.max[1]) / 2, wide: max(area.max[0] - area.min[0], area.max[1] - area.min[1]) * 1.15 }); };
    return { ...made, place, targets, info, cases, bySurface: new Map([...bySurface].sort((a, b) => b[1].length - a[1].length)), skins, materials: [...materials.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })), bullets: made.bullets ?? [], from, fresh: true, guns: new Map(), ground: made.ground ?? 'concrete', land: null, askLand: made.land, start: made.start ?? [place.light[0], place.light[2]] };
  }
  const landOf = () => now.land ??= now.askLand?.() ?? null;

  // --- Hitboxes
  function build() {
    const walls = now.place.walls, plain = walls.filter(b => !b.stair && !b.clear), at = (x, z, y = 0) => [x, y, z];
    overlay.boxes('walls', plain, LAYERS[0][2]);
    const some = (id, boxes) => { if (boxes?.length) overlay.boxes(id, boxes, LAYERS.find(l => l[0] === id)[2]); };
    some('stairs', walls.filter(b => b.stair)); some('clear', walls.filter(b => b.clear)); some('cases', now.cases); some('veils', now.veils);
    if (now.area) { const { min: [a, b], max: [c, d] } = now.area; overlay.paths('area', [0.03, 1, 2].map(y => [at(a, b, y), at(c, b, y), at(c, d, y), at(a, d, y), at(a, b, y)]), '#ffffff'); }
    const starts = now.spawns ?? [now.start];
    overlay.marks('starts', starts.map(([x, z]) => at(x, z, BODY.high / 2)), new THREE.CylinderGeometry(BODY.radius, BODY.radius, BODY.high, 20), '#ff5d8f');
    if (now.lines?.length) overlay.paths('lines', now.lines.map(l => l.map(([x, z]) => at(x, z, 0.08))), '#ffe14d');
    now.floors?.forEach((f, i) => {
      const [rx, rz] = [f.r ?? 1].flat().length > 1 ? f.r : [f.r ?? 1, f.r ?? 1], round = !!f.at, g = round ? new THREE.CircleGeometry(1, 32) : new THREE.PlaneGeometry(1, 1);
      g.rotateX(-PI / 2);
      if (round) g.scale(rx, 1, rz).translate(f.at[0], 0, f.at[1]); else g.scale(f.max[0] - f.min[0], 1, f.max[1] - f.min[1]).translate((f.min[0] + f.max[0]) / 2, 0, (f.min[1] + f.max[1]) / 2);
      g.translate(0, 0.05 + i * 0.002, 0);
      overlay.put('floors', new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: colorOf(f.ground), transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false })), 1.6);
    });
    for (const id in layers) if (id !== 'surfaces') showLayer(id, layers[id]);
    for (const s in layers.surfaces) showSurface(s, layers.surfaces[s]);
  }
  function showLayer(id, on) {
    layers[id] = on;
    if (id === 'spots' && on && !overlay.has('spots') && landOf()) overlay.marks('spots', landOf().spots.map(([x, z]) => [x, 0.06, z]), new THREE.CylinderGeometry(0.16, 0.16, 0.04, 12), '#5fe39b');
    overlay.show(id, on);
  }
  // Shapes for bullets are only made for surfaces somebody wants to see
  function showSurface(s, on) {
    layers.surfaces[s] = on;
    if (on && !overlay.has('hit ' + s) && now.bySurface.has(s)) overlay.shapes('hit ' + s, now.bySurface.get(s), colorOf(s));
    overlay.show('hit ' + s, on);
  }
  const has = () => ({ stairs: () => now.place.walls.some(b => b.stair), clear: () => now.place.walls.some(b => b.clear), cases: () => now.cases.length, veils: () => now.veils?.length, floors: () => now.floors?.length, area: () => now.area, spots: () => now.askLand, lines: () => now.lines?.length }),
    offered = id => !has()[id] || !!has()[id]();

  // --- How things look
  const clay = new THREE.MeshStandardMaterial({ color: '#8f8b83', roughness: 0.95 }), wire = new THREE.MeshBasicMaterial({ color: '#8fb7d8', wireframe: true, fog: false }), none = new THREE.MeshBasicMaterial({ visible: false }), dyes = new Map();
  const dye = m => { if (!dyes.has(m)) { const d = new THREE.MeshStandardMaterial({ roughness: 0.9 }); d.color.setHSL(dyes.size * 0.618 % 1, 0.6, 0.35 + dyes.size % 3 * 0.12); dyes.set(m, d); } return dyes.get(m); };
  // A hole gives a mesh another material of its own, that one counts then. Not when it was made out of clay
  const ownOf = s => s.now === s.own && s.mesh.material !== s.now ? s.mesh.material : s.own;
  function put(skin, m) { skin.own = ownOf(skin); skin.mesh.material = skin.now = m; }
  function dress() {
    const by = new Map(now.materials.map(m => [m.material, m]));
    for (const s of now.skins) {
      const mine = ownOf(s), one = by.get(mine), base = one?.instead?.material ?? mine, flat = base.transparent && base.polygonOffset;
      let m = base;
      if (look === 'hidden') m = none;
      else if (look !== 'finished' && flat) m = none;
      else if (look === 'wire') m = wire;
      else if (look !== 'finished' && base.isMeshStandardMaterial && !base.transparent && !base.alphaTest) m = look === 'clay' ? clay : dye(mine);
      if (alone && chosen && one !== chosen) m = none;
      put(s, m);
    }
  }
  const was = m => ({ color: m.color?.clone(), emissive: m.emissive?.clone(), bump: m.normalScale?.x, transparent: m.transparent, ...Object.fromEntries(VALUES.map(([k]) => [k, m[k]])) });
  function change(one, fn) { one.was ??= was(one.material); fn(one.material, one.was); one.material.needsUpdate = true; }
  function reset(one) {
    const { material: m, was: w } = one;
    light(one, false);
    one.instead = null; one.was = null;
    if (!w) return;
    for (const [k] of VALUES) if (w[k] !== undefined) m[k] = w[k];
    m.transparent = w.transparent; m.color?.copy(w.color);
    if (m.emissive) m.emissive.copy(w.emissive);
    if (w.bump !== undefined) { m.normalScale.multiplyScalar(m.normalScale.x ? w.bump / m.normalScale.x : 1); if (!m.normalScale.x) m.normalScale.setScalar(w.bump); }
    m.needsUpdate = true;
  }
  function light(one, on) {
    const m = one.material;
    if (!m.emissive || !!one.lit === on) return;
    if (on) { one.lit = [m.emissive.clone(), m.emissiveIntensity, m.emissiveMap]; m.emissive.set('#2f7dff'); m.emissiveIntensity = 0.7; m.emissiveMap = null; } else { m.emissive.copy(one.lit[0]); m.emissiveIntensity = one.lit[1]; m.emissiveMap = one.lit[2]; one.lit = null; }
    m.needsUpdate = true;
  }
  function choose(one) { if (chosen) light(chosen, false); chosen = one; if (!one) alone = false; if (one && lit) light(one, true); dress(); drawSide(); }
  // Fog, air and the sky are in the way of an eye far above
  let away = null;
  function sky(off) {
    const { scene } = now.place;
    if (off && !away) { away = { fog: scene.fog, background: scene.background, air: picture.look.air }; scene.fog = null; scene.background = new THREE.Color('#1b1d20'); picture.look.air = null; }
    if (!off && away) { Object.assign(scene, { fog: away.fog, background: away.background }); picture.look.air = away.air; away = null; }
  }

  // --- Eyes
  const p = new THREE.Vector3(), q = new THREE.Vector3(), to = new THREE.Vector3();
  function aim(from, at) {
    camera.position.set(...from);
    to.set(...at).sub(camera.position).normalize();
    camera.rotation.set(Math.asin(clamp(to.y, -1, 1)), Math.atan2(-to.x, -to.z), 0);
  }
  function go(next) {
    if (way === 'walk' && next !== 'walk') { if (document.pointerLockElement === canvas) document.exitPointerLock(); if (person) { camera.position.copy(person.camera.position); camera.rotation.set(person.pitch, person.yaw, 0); } }
    if (next === 'walk' && !(way === 'walk' && person?.map === map)) {
      person?.hand.removeFromParent();
      person = Object.assign(createPerson(now.person), { map });
      person.walls.splice(0, Infinity, ...now.place.walls);
      const near = way === 'plan' ? [middle.x, middle.z] : [camera.position.x, camera.position.z], places = landOf()?.spots ?? [];
      const [x, z] = way === 'walk' ? now.start : places.reduce((a, b) => hypot(b[0] - near[0], b[1] - near[1]) < hypot(a[0] - near[0], a[1] - near[1]) ? b : a, now.start);   // the nearest place where one can stand
      person.position.set(x, 0, z); person.yaw = camera.rotation.y; person.pitch = clamp(camera.rotation.x, -1, 1);
      resize();
    }
    way = next; fly = null; keys.clear();
    cross.hidden = way !== 'walk'; note.textContent = HINTS[way]; canvas.classList.toggle('shoots', tool === 'shoot');
    sky(way === 'plan');
    drawTools();
  }
  const eyes = () => way === 'plan' ? plan : way === 'walk' ? person.camera : camera;
  function visit(from, at) { if (way !== 'fly') { go('fly'); drawSide(); } const back = [camera.position.clone(), camera.quaternion.clone()]; aim(from, at); fly = { t: 0, back, to: [camera.position.clone(), camera.quaternion.clone()] }; }

  function move(dt) {
    const on = (...codes) => codes.some(c => keys.has(c)) ? 1 : 0, x = on('KeyD') - on('KeyA'), z = on('KeyS') - on('KeyW');
    if (way === 'walk') { person.update(dt, { x, y: z }, false, !!on('ShiftLeft', 'ShiftRight')); return; }
    if (way === 'plan') {
      middle.x += x * middle.wide * 0.5 * dt; middle.z += z * middle.wide * 0.5 * dt;
      const far = middle.wide / 2 / tan(PLAN_FOV * PI / 360) / min(1, plan.aspect);
      plan.position.set(middle.x, far, middle.z);
      plan.near = max(0.5, far - cut); plan.far = far + 10; plan.updateProjectionMatrix();
      return;
    }
    if (fly) {
      fly.t = min(1, fly.t + dt * 2.2);
      const k = fly.t * fly.t * (3 - 2 * fly.t);
      camera.position.lerpVectors(fly.back[0], fly.to[0], k); camera.quaternion.slerpQuaternions(fly.back[1], fly.to[1], k);
      if (fly.t === 1) fly = null;
      return;
    }
    const speed = (on('ShiftLeft', 'ShiftRight') ? 14 : 4.5) * dt;
    camera.position.add(p.set(x, 0, z).applyQuaternion(camera.quaternion).multiplyScalar(speed));
    camera.position.y += (on('KeyE') - on('KeyQ')) * speed;
  }

  // --- Mouse and keys
  const ray = new THREE.Raycaster(), spot = new THREE.Vector2();
  canvas.addEventListener('pointerdown', e => {
    if (!now) return;
    if (document.activeElement !== document.body) document.activeElement?.blur?.();
    if (way === 'walk') { if (document.pointerLockElement !== canvas) canvas.requestPointerLock()?.catch?.(() => {}); else if (!e.button) act(0, 0); return; }
    fly = null;
    drag = { x: e.clientX, y: e.clientY, far: 0, button: e.button };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (way === 'walk') { if (document.pointerLockElement === canvas) person.look(e.movementX, e.movementY); return; }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.far += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
    if (drag.far < 5) return;
    if (way === 'plan') { const k = middle.wide / min(stage.clientHeight, stage.clientWidth); middle.x -= dx * k; middle.z -= dy * k; return; }
    camera.rotation.y -= dx * 0.004; camera.rotation.x = clamp(camera.rotation.x - dy * 0.004, -1.55, 1.55);
  });
  canvas.addEventListener('pointerup', e => {
    const click = drag && drag.far < 5 && !drag.button;
    drag = null;
    if (!click) return;
    const r = canvas.getBoundingClientRect();
    act((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
  });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    if (way === 'plan') middle.wide = clamp(middle.wide * 1.0012 ** e.deltaY, 2, 200);
    else if (way === 'fly') camera.position.add(p.set(0, 0, 1).applyQuaternion(camera.quaternion).multiplyScalar(e.deltaY * 0.008));
  }, { passive: false });
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== canvas) keys.clear(); });
  const typing = e => e.target.matches?.('input:not([type=range]):not([type=checkbox]),select,textarea') || e.ctrlKey || e.metaKey || e.altKey;
  addEventListener('keydown', e => {
    if (!shown || !now || typing(e)) return;
    if (/^(Key[WASDQE]|Shift|Space)/.test(e.code)) e.preventDefault();
    if (way === 'walk' && !e.repeat) { if (e.code === 'Space') person.jump(); if (e.code === 'KeyC') person.duck(); if (e.code === 'KeyZ') person.lie(); }
    keys.add(e.code);
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  // --- Pick and shoot
  let seen = null;   // everything that can be seen in this map now, but not marks of bullets
  const own = new Map();
  function eyesOn() {
    own.clear();
    for (const s of now.skins) own.set(s.mesh, ownOf(s));
    seen = seenIn(now.place.scene, { without: o => !own.has(o), materialOf: o => own.get(o) ?? o.material });
    return seen;
  }
  // A bullet that really flies, one kind of them for each weapon
  let answer = null;   // the first thing it meets goes here when it is only asked
  function gunOf(b) {
    if (!now.guns.has(b.id)) {
      const bullets = createBallistics({ drag: b.drag ?? 0, bullet: b, onHit: hit => { if (answer) answer.push(hit); else struck(hit, b); } });
      for (const t of now.targets) bullets.target(...t);
      now.guns.set(b.id, bullets);
    }
    return now.guns.get(b.id);
  }
  function ask(b, from, dir) { answer = []; const gun = gunOf(b); gun.fire(from, dir, b.speed, { late: 0.5 }); gun.clear(); const got = answer; answer = null; return got; }
  function act(x, y) {
    const eye = eyes();
    eye.updateMatrixWorld();
    ray.setFromCamera(spot.set(x, y), eye);
    const from = ray.ray.origin.clone(), dir = ray.ray.direction.clone();
    if (way === 'plan') from.addScaledVector(dir, (from.y - cut) / -dir.y);
    if (tool === 'shoot' && bullet) shoot(from, dir); else pick(from, dir);
  }
  const PELLET = [[0, 0]];
  function shoot(from, dir) {
    const right = q.set(0, 1, 0).cross(dir).negate(), up = new THREE.Vector3();
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize(); up.copy(right).cross(dir);
    for (const [x, y] of bullet.pellets ? scatter(bullet.pellets.count, bullet.pellets.spread) : PELLET) gunOf(bullet).fire(from, dir.clone().addScaledVector(right, x).addScaledVector(up, y).normalize(), bullet.speed);
  }
  // The same as in firearm.js for things that stand still
  function struck(hit, b) {
    const { place } = now, { object, surface, point, normal, way: line, out } = hit, options = now.info.get(object) ?? {};
    now.dust ??= createGunfire(place.scene, { held: false });
    now.dust.hit(hit);
    if (options.mark?.(hit, { radius: b.radius, bullet: b, outside: line })) return;
    if (hit.hole) holesOf(place.scene, picture).add({ at: point, way: line, length: out.thick, radius: b.radius, surface }, object);
    else marksOf(place.scene, MARKS3D[surface] ? surface : 'concrete').add(point, normal, { size: b.radius * 0.92 / RADIUS });
    if (out && out.thick > 0.004) now.dust.hit({ ...hit, point: out.point, normal: out.normal, speed: out.speed });
  }
  function clean() {
    for (const g of now.guns.values()) g.clear();
    now.dust?.clear();
    wipeMarks(now.place.scene); holesOf(now.place.scene, picture).clear();
    now.clear?.();
    overlay.refit();
  }
  function pick(from, dir) {
    const eye = eyesOn().first(from, dir), shots = now.bullets.map(b => [b, ask(b, from, dir)]);
    ray.set(from, dir); ray.near = 0; ray.far = 200;
    const [hit] = ray.intersectObjects(now.targets.map(t => t[0]), false), box = new THREE.Box3();
    let wall = null;
    for (const b of now.place.walls) { box.min.copy(b.min); box.max.copy(b.max); const at = ray.ray.intersectBox(box, new THREE.Vector3()), far = at?.distanceTo(from); if (at && !(far >= wall?.far)) wall = { box: b, far, at }; }
    const one = eye && now.materials.find(m => m.material === eye.object.material);
    picked = eye || hit ? { eye, hit, wall, shots, from, dir, one, thick: shots.find(([, s]) => s[0]?.out)?.[1][0].out.thick ?? null } : null;
    const paths = [], point = (eye ?? hit)?.point;
    overlay.remove('picked');
    if (point) {
      for (const v of [[0.06, 0, 0], [0, 0.06, 0], [0, 0, 0.06]]) paths.push([[point.x - v[0], point.y - v[1], point.z - v[2]], [point.x + v[0], point.y + v[1], point.z + v[2]]]);
      if (eye && hit && Math.abs(eye.distance - hit.distance) > 0.005) paths.push([eye.point.toArray(), hit.point.toArray()]);
      overlay.paths('picked', paths, '#ffffff'); overlay.show('picked', true);
    }
    choose(one ?? null);
  }

  // --- The check: what is seen against what bullets hit
  function stopCheck() { checking++; }
  async function check() {
    const mine = ++checking, land = landOf(), one = now;
    findings = { list: [], done: 0 }; drawSide();
    trouble = land?.problems?.() ?? null;
    const work = compare({ seen: eyesOn(), targets: now.targets.map(t => t[0]), spots: land?.spots ?? now.spawns ?? [now.start], area: now.area }), rest = pace(24), bar = () => side.querySelector('progress');
    for (;;) {
      const { done, value } = work.next();
      if (done) { findings = { list: value, done: 1 }; break; }
      if (bar()) bar().value = value;
      await rest();
      if (mine !== checking || one !== now) return;
    }
    for (const [kind, color] of [['open', '#ff3b3b'], ['air', '#ffd23b']]) {
      const some = findings.list.filter(f => f.kind === kind);
      if (some.length) { overlay.marks(kind, some.map(f => f.point.toArray()), new THREE.SphereGeometry(0.07, 12, 8), color, 3); overlay.show(kind, true); } else overlay.remove(kind);
    }
    drawSide();
  }

  // --- Panels
  onTable(() => { if (shown) drawList(); });   // the eyes
  function drawList() {
    const folders = [...new Set(MAPS.map(m => m.folder))], line = m => { const r = pale(row(m.name, m === map, () => open(m.id).catch(failed), ...hideButton('maps', m)), 'maps', m.id); if (m.picture) r.querySelector('button')?.prepend(el('img', { src: m.picture, alt: '', loading: 'lazy' })); return r; };
    list.replaceChildren(el('h1', { textContent: 'Maps' }), el('div', { className: 'w-list p-list' }, ...folders.flatMap(f => [...f ? [el('h2', { textContent: f })] : [], ...MAPS.filter(m => m.folder === f).map(line)])));
  }
  function button(label, on, fn) { const b = el('button', { type: 'button', textContent: label }); if (on !== null) b.setAttribute('aria-pressed', on); b.addEventListener('click', fn); return b; }
  const buttons = (names, get, fn) => el('div', { className: 'w-buttons' }, ...Object.entries(names).map(([id, name]) => button(name, get === id, () => fn(id))));
  function range(label, from, till, step, value, fn, words = v => v.toFixed(2)) {
    const i = el('input', { type: 'range', min: from, max: till, step, value }), out = el('output', { textContent: words(+value) });
    i.addEventListener('input', () => { out.textContent = words(+i.value); fn(+i.value); });
    return el('label', { className: 'w-range' }, el('span', {}, label, out), i);
  }
  function checkbox(label, on, fn, { color, title = '', count } = {}) {
    const i = el('input', { type: 'checkbox', checked: on });
    i.addEventListener('change', () => fn(i.checked));
    const l = el('label', { className: 'w-check', title }, i);
    if (color) { const s = el('i', { className: 'p-dot' }); s.style.background = color; l.append(s); }
    l.append(el('span', { textContent: label }));
    if (count !== undefined) l.append(el('small', { textContent: count }));
    return l;
  }
  function part(name, open, ...kids) { const d = el('details', { open: opened[name] ?? open }, el('summary', { textContent: name }), ...kids); d.addEventListener('toggle', () => { opened[name] = d.open; }); return d; }
  const opened = {}, text = words => el('p', { textContent: words });
  function facts(pairs) { return el('dl', { className: 'p-facts' }, ...pairs.filter(([, v]) => v !== null && v !== undefined).flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })])); }

  function drawPicked() {
    if (!picked) return [];
    const { eye, hit, wall, shots, one, thick } = picked, point = (eye ?? hit).point, t = hit && now.info.get(hit.object), gap = eye && hit ? hit.distance - eye.distance : null;
    const near = wall && Math.abs(wall.far - (eye ?? hit).distance) < 0.6 ? wall.box : null, high = near && near.max.y - near.min.y;
    return [
      el('h2', { textContent: 'Picked' }),
      facts([
        ['Material', one?.name ?? null], ['Place', [point.x, point.y, point.z].map(v => v.toFixed(2)).join(', ')],
        ['Bullets hit', t ? t.surface : 'nothing'],
        ['Hitbox', gap === null ? null : Math.abs(gap) < 0.005 ? 'just there' : `${metres(Math.abs(gap))} ${gap > 0 ? 'behind' : 'in front'}`],
        ['Thickness', thick ? metres(thick) : null], ['Hollow', t?.hollow ? 'walls ' + metres(t.hollow) : null],
        ['Stops people', near ? `${metres(high)} high, top at ${metres(near.max.y)}${near.stair ? ', stair' : ''}` : 'no'], ['Steps', near?.surface ?? null]
      ]),
      ...t ? [el('table', { className: 'p-shots' }, ...shots.map(([b, all]) => { const out = all[0]?.out; return el('tr', {}, el('td', { textContent: b.name }), el('td', { textContent: !all.length ? '' : out ? `through, ${Math.round(out.speed / b.speed * 100)} %` : 'stops', className: out ? 'on' : '' })); }))] : []
    ];
  }
  // A small picture of a material: its texture under its colour
  const small = new Map();
  function sample({ material: m }) {
    const dot = el('i', { className: 'p-dot' }), color = m.color ? '#' + m.color.getHexString() : '#888', image = m.map?.image ?? m.emissiveMap?.image;
    dot.style.backgroundColor = color;
    if (!image?.width) return dot;
    if (!small.has(image)) {
      const c = el('canvas', { width: 32, height: 32 }), g = c.getContext('2d');
      try {
        if (image.data) { const { data, width, height } = image, some = g.createImageData(32, 32); for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const i = (Math.floor(y / 32 * height) * width + Math.floor(x / 32 * width)) * 4; for (let k = 0; k < 4; k++) some.data[(y * 32 + x) * 4 + k] = k === 3 ? 255 : data[i + k]; } g.putImageData(some, 0, 0); } else g.drawImage(image, 0, 0, 32, 32);
        small.set(image, `url(${c.toDataURL()})`);
      } catch { small.set(image, 'none'); }   // a picture for the graphics card only
    }
    Object.assign(dot.style, { backgroundImage: small.get(image), backgroundBlendMode: 'multiply' });
    return dot;
  }
  function drawMaterial() {
    if (!chosen) return [];
    const m = chosen.material, values = VALUES.filter(([k]) => typeof m[k] === 'number' && (k !== 'emissiveIntensity' || m.emissive));
    const color = m.color && el('input', { type: 'color', value: '#' + m.color.getHexString() });
    color?.addEventListener('input', () => change(chosen, m => m.color.set(color.value)));
    const other = el('select', {}, el('option', { value: '', textContent: 'Own' }), ...now.materials.filter(o => o !== chosen).map(o => el('option', { value: o.name, textContent: o.name, selected: chosen.instead === o })));
    other.addEventListener('change', () => { chosen.instead = now.materials.find(o => o.name === other.value) ?? null; dress(); });
    return [el('div', { className: 'p-material' },
      el('h3', { textContent: `${chosen.name}, ${chosen.meshes} ${chosen.meshes === 1 ? 'mesh' : 'meshes'}` }),
      checkbox('Light it up', lit, on => { lit = on; light(chosen, on); drawSide(); }), checkbox('Only this one', alone, on => { alone = on; dress(); }),
      ...color ? [el('label', { className: 'p-line' }, 'Colour', color)] : [],
      ...lit ? [] : values.map(([k, name, a, b]) => range(name, a, b, 0.01, m[k], v => change(chosen, (m, w) => { m[k] = v; if (k === 'opacity') m.transparent = w.transparent || v < 1; if (k === 'emissiveIntensity' && !m.emissive.getHex()) m.emissive.set('#ffffff'); }))),
      ...m.normalMap ? [range('Relief', 0, 3, 0.01, Math.abs(m.normalScale.x), v => change(chosen, m => m.normalScale.set(v * (Math.sign(m.normalScale.x) || 1), v * (Math.sign(m.normalScale.y) || 1))))] : [],
      el('label', { className: 'w-pick' }, 'Replace by', other),
      el('div', { className: 'w-buttons' }, button('Reset', null, () => { const o = chosen; reset(o); dress(); if (lit) light(o, true); drawSide(); }), button('Copy values', null, e => { navigator.clipboard?.writeText(JSON.stringify({ name: chosen.name, color: '#' + m.color?.getHexString(), ...Object.fromEntries(values.map(([k]) => [k, +m[k].toFixed(3)])), ...m.normalScale ? { relief: +m.normalScale.x.toFixed(3) } : {} })).then(() => { e.target.textContent = 'Copied'; }, () => {}); })))];
  }
  function drawSide() {
    if (!now) return;
    const top = side.scrollTop, inner = side.querySelector('.p-materials')?.scrollTop ?? 0, surfaces = [...now.bySurface], all = surfaces.length > 0 && surfaces.every(([s]) => layers.surfaces[s]);
    const bullets = el('select', {}, ...now.bullets.map(b => el('option', { value: b.id, textContent: b.name, selected: b === bullet })));
    bullets.addEventListener('change', () => { bullet = now.bullets.find(b => b.id === bullets.value); });
    const finds = findings?.list ?? [];
    side.replaceChildren(
      ...now.bullets.length ? [el('h2', { textContent: 'Click' }), buttons(TOOLS, tool, id => { tool = id; canvas.classList.toggle('shoots', id === 'shoot'); drawSide(); }), ...tool === 'shoot' ? [el('label', { className: 'w-pick' }, 'Bullet', bullets), el('div', { className: 'w-buttons' }, button('Clean up', null, clean))] : []] : [],
      ...tool === 'pick' ? drawPicked() : [],
      part('Hitboxes', true,
        ...LAYERS.filter(([id]) => offered(id)).map(([id, name, color, title]) => checkbox(name, !!layers[id], on => showLayer(id, on), { color, title, count: id === 'walls' ? now.place.walls.length : undefined })),
        el('h3', { textContent: 'Bullets hit' }),
        checkbox('All surfaces', all, on => { for (const [s] of surfaces) showSurface(s, on); drawSide(); }),
        ...surfaces.map(([s, meshes]) => checkbox(s, !!layers.surfaces[s], on => { showSurface(s, on); }, { color: colorOf(s), count: meshes.length, title: MATTER[s] ? `Thinner than ${metres(MATTER[s].most)} lets bullets through` : 'Stops every bullet' })),
        checkbox('Through walls', overlay.through, on => { overlay.through = on; }),
        range('Strength', 0.05, 1, 0.01, overlay.opacity, v => { overlay.opacity = v; })),
      part('Look', true, buttons(LOOKS, look, id => { look = id; dress(); drawSide(); }), ...way === 'plan' ? [range('Cut at', 0.3, 12, 0.05, cut, v => { cut = v; }, metres)] : [], range('Exposure', 0.1, 4, 0.01, exposure, v => { exposure = v; picture.look.exposure = v; }),
        el('div', { className: 'w-buttons' }, ...Object.keys(QUALITY).map(id => button(QUALITY[id].name ?? id[0].toUpperCase() + id.slice(1), picture.quality === id, () => { picture.setQuality(id); drawSide(); })))),
      part(`Materials (${now.materials.length})`, true, ...drawMaterial(), el('div', { className: 'p-materials' }, ...now.materials.map(m => { const b = button(m.name, m === chosen, () => choose(m === chosen ? null : m)); b.prepend(sample(m)); return b; }))),
      part('Test', true, el('div', { className: 'w-buttons' }, button('Check the map', null, () => check().catch(failed))),
        ...findings && !findings.done ? [el('progress', { max: 1, value: 0 })] : [],
        ...findings?.done ? [
          ...trouble ? trouble.length ? trouble.map(t => el('p', { className: 'p-bad', textContent: t })) : [text('Everything can be reached and the map is closed.')] : [],
          text(finds.length ? `${finds.filter(f => f.kind === 'open').length} places where a bullet flies through what is seen, ${finds.filter(f => f.kind === 'air').length} where it stops in the air.` : 'Bullets stop just where something is seen.'),
          el('div', { className: 'p-finds' }, ...finds.slice(0, 60).map(f => {
            const m = own.get(f.object) ?? f.object.material, name = f.kind === 'air' ? `Stops in the air, ${now.info.get(f.object)?.surface ?? ''}` : `Flies through, ${now.materials.find(o => o.material === m)?.name ?? ''}`;
            const b = button(`${name}, ${metres(f.gap)}`, null, () => { const from = f.from.clone().sub(f.point), far = from.length(); visit(f.point.clone().addScaledVector(from.normalize(), min(far, 2.4)).toArray(), f.point.toArray()); }), s = el('i', { className: 'p-dot' });
            s.style.background = f.kind === 'open' ? '#ff3b3b' : '#ffd23b'; b.prepend(s); return b;
          }))] : []));
    side.scrollTop = top;
    if (side.querySelector('.p-materials')) side.querySelector('.p-materials').scrollTop = inner;
  }
  function drawTools() { tools.replaceChildren(...Object.entries(WAYS).map(([id, name]) => button(name, way === id, () => { if (now) { go(id); drawSide(); } }))); }
  function failed(e) { console.error(e); message.hidden = false; message.textContent = 'The map did not load: ' + e.message; }

  // --- Every picture
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    picture.resize(w, h, min(devicePixelRatio, 2));
    for (const c of [camera, plan]) { c.aspect = w / h; c.updateProjectionMatrix(); }
    person?.resize(w / h);
  }
  new ResizeObserver(resize).observe(stage);
  let told = 0;
  function step(dt) {
    move(dt);
    now.update?.(dt, { person: way === 'walk' ? person : null });
    now.dust?.update(dt); now.dust?.draw();
    for (const g of now.guns.values()) g.update(dt);
    holesOf(now.place.scene, picture).update();
    if (way === 'walk') now.place.scene.add(person.hand);
  }
  function render() { picture.render(now.place.scene, eyes()); }
  function tick(time) {
    frame = requestAnimationFrame(tick);
    const dt = went ? min(0.05, (time - went) / 1000) : 0;
    if (went) fps += (1000 / max(1, time - went) - fps) * 0.05;
    went = time;
    if (!now) return;
    step(dt); render();
    if (time - told > 500) {
      told = time;
      const { calls, triangles } = picture.renderer.info.render, on = way === 'walk' ? person.on : null, at = way === 'walk' ? person.position : way === 'fly' ? camera.position : null;
      stats.textContent = [`${Math.round(fps)} fps`, `${calls} draws`, `${(triangles / 1e6).toFixed(2)} M triangles`, at && [at.x, at.y, at.z].map(v => v.toFixed(1)).join(', '), way === 'walk' && `on ${on ? on.surface ?? 'a box' : now.ground}`].filter(Boolean).join('  ·  ');
    }
  }
  drawTools();

  return {
    camera, plan, picture, overlay, open, visit, act, check, choose, showLayer, showSurface, step, render,
    get map() { return map; }, get now() { return now; }, get person() { return person; }, get picked() { return picked; }, get findings() { return findings; },
    set({ way: w, tool: t, look: l, cut: c }) { if (t) tool = t; if (l) { look = l; dress(); } if (c) cut = c; if (w) go(w); drawSide(); },
    show(sub) {
      if (!shown) { shown = true; went = 0; resize(); drawList(); frame = requestAnimationFrame(tick); }
      open(sub).catch(failed);
    },
    hide() { shown = false; cancelAnimationFrame(frame); turn++; leave(); picture.rest(); }
  };
}

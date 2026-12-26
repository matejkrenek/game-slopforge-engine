// A weapon in the hand that really shoots. The state of the weapon says when, everything else listens to its events: parts, recoil, fire and smoke, bullets, cases.
//   const gun = await createFirearm(stage, { model, round, mechanics, shooting });
// coat: options of createCoat(), see coat.js: the weapon and whatever is on it can be painted, gun.coat.put(finish, texture => stage.picture.ready(texture))
// inside: { part: [mm², mm²] } how much of what is inside of it can be seen, from tools/within.mjs: what cannot is not drawn, see within.js
//   gun.target(paper, 'paper', { through: 0.98, onHit }); gun.solid(table, 'wood');
//   gun.trigger(input.down('fire')); gun.update(dt);          in frame() of the stage, dt already slowed by loop.speed
// hands: { model: arms, see arms.js, skins: other gloves, see skins.js, gives gun.skin, grips: [...] see grips.js, right, left: ids of the grips at the start, shoulder, elbow } adds gun.hands, null = the weapon hangs in the air
// shooting: {
//   pose: how it is held, see hold() in person.js     recoil: see recoil.js
//   muzzle, port: names of empty nodes at the end of the barrel and at the opening for cases
//   zero: distance in m where the sights are right, spread: radians of chance, loose: more of it at the hip, none while aiming, bloom: more of it after many quick shots, climb: how the aim itself goes up and aside, see afterkick.js, drag: of the air, see ballistics.js
//   bullet: { mass, radius } in kg and m, it says what the bullet flies through and how much a wall loses, see matter.js and crumble.js. For pellets it is one of them. Without it 8 g and the size of the round
//   pellets: { count, radius, spread, mark } instead of one bullet: how many, m, radians from the middle to the edge of the pattern, radius of the holes when they should be seen better than real ones. One bullet-hit then says how many `pellets` hit one surface at once
//   finger: { slack, press } speeds of the trigger finger in mm/s before the wall and through it
//   fire: how strong the flash and smoke are, about 1
//   felt: { event: what the player feels on the whole screen and in the ears, see senses.js }
//   body: { mass, bullet, powder, wrist, hands, arms } what weighs how much, needed only for things on the muzzle, see muzzle-device.js
//   case: { radius, length, mass, away: [right, up, back] m/s, spin: [x, y, z] rad/s, vary: share of chance }
//   link: { from, length, away, spin } a round whose model has the part `link` comes in a belt: its link stays on it until the bolt takes it and flies out with the next case, from the empty node `from`
// }
// gun.attach('sight', option, object) puts a sight or another thing on the weapon, option is described at `attachments` in weapons.js, null takes it off. With option.device the shot changes too: gun.device. option.stats = { rise, side, shove, spread, hip }: shares of recoil and spread that are left with it, those of several things are multiplied: gun.help
// gun.beam = the laser or the light that is on it, see beams.js: gun.beam.on = false switches it off, it stays so for the next one
// More weapons: createFirearm(stage, {...}, { held: false }) for those that wait, then gun.take() swaps the one in the hand. update() is called for all of them, what a waiting one has shot goes on
// stage.outside = true: somebody else holds it and it is seen in the world, see figure.js
// Sends case-hit, case-rest and bullet-hit to weapon.bus, so sound hears everything in one place
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applyPose, createWeapon, faceOf, magazinePose, openness, poseOf, valuesOf, watchOpen } from '../weapon/index.js';
import { createArms } from './arms.js';
import { createHands } from './grips.js';
import { HELD } from './picture.js';
import { loadModel } from './models.js';
import { createAfterkick, helpOf, holdOf } from './afterkick.js';
import { createCoat } from './coat.js';
import { aimed, createBallistics } from './ballistics.js';
import { createBeams } from './beams.js';
import { scatter } from './scatter.js';
import { createBodies } from './bodies.js';
import { createGunfire, flashOf } from './gunfire.js';
import { createHoles, holesOf } from './holes.js';
import { lighter } from './lighten.js';
import { RADIUS, createMarks, marksOf, wipeMarks } from './marks.js';
import { createRecoil } from './recoil.js';
import { glide } from './spring.js';
import { openSkin } from './skins.js';
import { createMuzzleDevice } from './muzzle-device.js';
import { keepWithin } from './within.js';

const AT_ONCE = 1e4;   // mm/s, a finger that needs no time
const SELF = 3, NEAR = 0.05, EYES = 0.2;   // m from the eyes where a part of the own body can be, m in front of the muzzle from which a bullet begins there, m from the eyes where clothes only brush the picture and nobody aims at them

const LYING = 0.0012;   // m, corners of cases on the ground that are closer than this become one
const ROUND = /^(live|case|primer|bullet|case_fired)$/, MM = 0.001, HELD_TIME = 0.06, BLEND = 0.35;
const rnd = k => 1 + (Math.random() * 2 - 1) * k;

// Springs, rounds and everything else that is inside of a larger part: their shadows would not be told from that of the larger one, so the world does without them, see shadows.js
function hide(root) {
  const boxes = [], to = new THREE.Matrix4();
  root.updateMatrixWorld(true);
  const back = root.matrixWorld.clone().invert();
  root.traverse(o => { if (!o.isMesh || !o.castShadow) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const box = o.geometry.boundingBox.clone().applyMatrix4(to.multiplyMatrices(back, o.matrixWorld)); boxes.push([o, box, box.getSize(new THREE.Vector3())]); });
  const large = ({ x, y, z }) => x * y * z;
  for (const [o, box, size] of boxes) if (boxes.some(([p, around, its]) => p !== o && large(its) > 2 * large(size) && around.containsBox(box))) o.userData.inner = true;
}

// A round that stands in the weapon is one thing to draw, not three. root = its model, all parts stay in it when they cannot be joined. linked = with its link of the belt
function whole(root, linked = false) {
  const copy = root.clone(true), link = copy.getObjectByName('link');
  if (link && !linked) link.removeFromParent();
  const list = ['case', 'primer', 'bullet', ...link && linked ? ['link'] : []].map(n => copy.getObjectByName(n)), [first] = list;
  if (list.some(o => !o?.isMesh || o.children.length || o.material !== first.material || o.parent !== first.parent)) return copy;
  const joined = mergeGeometries(list.map(o => { o.updateMatrix(); return o.geometry.clone().applyMatrix4(o.matrix); }));
  if (!joined) return copy;
  const live = new THREE.Mesh(joined, first.material);
  live.name = 'live'; live.receiveShadow = first.receiveShadow;
  first.parent.add(live); list.forEach(o => o.removeFromParent());
  return copy;
}

export async function createFirearm(stage, { model, round, mechanics, shooting, hands: worn = null, coat: painted = null, inside = null }, { most = 400, fire = {}, held = true } = {}) {
  const { scene, person, picture = null, outside = false } = stage, C = shooting.case, weapon = createWeapon(mechanics);
  const [gun, one, arms] = await Promise.all([loadModel(model), loadModel(round), worn && createArms(worn.model, { ...worn, outside, picture, seen: () => stage.loop?.running ?? true, ready: async meshes => { if (scene.environment) await picture?.compile(meshes, person.camera, scene); } })]), nodes = Object.fromEntries(gun.parts), rounds = [], filled = whole(one.root), linked = one.root.getObjectByName('link') ? whole(one.root, true) : filled;
  const coat = painted && createCoat(gun.root, painted);   // before there are rounds in it
  const put = (name, into) => { const g = into ?? new THREE.Group(); if (!into) { g.name = name; gun.root.add(g); nodes[name] = g; } const copy = (into ? linked : filled).clone(true); copy.traverse(o => { o.castShadow = false; }); g.add(copy); rounds.push([name, copy]); };
  for (const name of gun.parts.keys()) if (/^(mag|load)_round_/.test(name)) put(name, nodes[name]);
  if (!mechanics.cylinder) { put('round_chamber'); put('round_feed'); }
  if (mechanics.magazine.tube) { put('round_load'); gun.root.add(nodes.load_hand = new THREE.Object3D()); }   // the hand stays outside when the shell goes in
  const hands = arms && createHands(arms, worn.grips, name => firearm.instead[name] ?? nodes[name] ?? gun.root);
  const isHeld = () => gun.root.parent === person.hand;
  const skin = arms && worn.skins ? openSkin(worn.skins, one => arms.wear(one.model && one).then(on => { if (on && isHeld()) stage.wear(arms.root); }).catch(console.error)) : null;
  if (skin?.now.model) await arms.wear(skin.now).catch(console.error);
  if (arms) arms.onDress = () => { if (isHeld()) stage.wear(arms.root); };
  if (hands) { for (const side of ['right', 'left']) hands.hold(side, worn[side] ?? null, { time: 0 }); }

  const recoil = createRecoil(shooting.recoil), climb = createAfterkick(() => shooting), both = () => !hands || hands.gripOf('left') === worn.left, gunfire = createGunfire(scene, { held: !outside, lamp: flashOf(person, scene, outside), ...fire }), marks = new Map(), queue = [];
  const clean = new Set(), limits = new Map(), marking = new Map(), known = new Set(), still = new Set();   // object: the most marks on it, who marks it instead, surfaces with marks ready, things that never move
  const holes = holesOf(scene, picture), own = scene.userData.ownHoles ??= new Map(), pierced = new Map();   // holes in everything that stands, in single things that move, and what this weapon shot through: object: [{ x, y, z, distance }]
  const bullet = { mass: shooting.body?.bullet ?? 0.008, radius: shooting.pellets?.radius ?? C.radius * 0.92, ...shooting.bullet }, bullets = createBallistics({ drag: shooting.drag, bullet, parent: scene, onHit: struck });
  bullets.look = pick(['bullet']);
  const bodies = createBodies({
    most,
    onHit(b, { surface, speed, late }) { if (b.kind === 'link') return; send('case-hit', b.position, late, { surface, speed: speed * 1000, force: Math.min(1, speed / 4), n: b.hits }); },
    onRest(b) { if (b.kind !== 'link') send('case-rest', b.position, 0, { surface: b.surface }); }
  });
  // Cases and whole rounds, each kind drawn at once: those that fly or roll, those that still fly past the weapon, and those that lie there. There can be hundreds of the last ones, so their shape is a rougher one.
  // Nothing is done for them any more, and their shadow would be less than a pixel of a shadow map
  const piles = Object.fromEntries([['case', ['case_fired']], ['live', ['case', 'primer', 'bullet']], ...linked === filled ? [] : [['link', ['link']]]].map(([kind, names]) => [kind, [[0], [HELD], [0, true]].map(([layer, lies]) => names.map(n => {
    const src = one.part(n), found = src.isMesh ? src : src.getObjectByProperty('isMesh', true), m = new THREE.InstancedMesh(lies ? lighter(found.geometry, LYING) : found.geometry, found.material.clone(), most);
    m.count = 0; m.frustumCulled = false; m.castShadow = !lies; m.receiveShadow = true; m.raycast = () => {};
    m.layers.set(layer);
    scene.add(m);
    return m;
  }))]));
  const bring = objects => picture?.bring(objects, scene, person.camera).catch(console.error);   // no picture = it is only looked at, see take.js
  function pick(names) { const g = new THREE.Group(); for (const n of names) g.add(one.part(n).clone(true)); g.traverse(o => { o.visible = true; }); return g; }

  hide(gun.root);
  if (inside) { const moved = watchOpen(mechanics, nodes); keepWithin(scene, gun.root, inside, { nodes, open: () => firearm.carried ? 2 : Math.max(openness(mechanics, weapon.state), moved()), far: outside }); }
  const beam = createBeams(scene, (from, way, far) => bullets.along(from, way, far));
  const attached = new Map();   // slot: { option, object }
  let can = null, fitted = null, shot = null, front = null;   // the suppressor, compensator or brake, what is attached because of it, what it did to the last shot, the node where it ends
  // First of all listeners: what it makes of a shot belongs to the event, so everybody who hears or records it knows
  weapon.on(e => { if (e.name !== 'fire') return; shot = can?.shot() ?? null; if (shot) Object.assign(e, { sound: fitted.option.sound, also: fitted.option.also, first: shot.first, crack: shot.crack, quiet: shot.quiet, heard: can.heard(shot.first) }); });
  let wide = 0;   // radians of chance of the bullet that is in the barrel
  let pulling = false, quick = false, end = 0, sight = null, hot = null, posed = {};
  const v = new THREE.Vector3(), w = new THREE.Vector3(), m4 = new THREE.Matrix4(), size = new THREE.Vector3(), q = new THREE.Quaternion(), tilt = new THREE.Quaternion(), angles = new THREE.Euler();
  const at = name => nodes[name].getWorldPosition(new THREE.Vector3()), turned = list => new THREE.Vector3(...list).applyQuaternion(q);
  const exit = () => front ? front.getWorldPosition(new THREE.Vector3()) : at(shooting.muzzle);
  weapon.on(e => { if (HANDLED[e.name] || shooting.felt?.[e.name]) queue.push(e); });

  // An event of the surroundings, heard from its place. late = how long before the end of this frame it happened
  function send(name, point, late, data) {
    v.copy(point).applyMatrix4(person.camera.matrixWorldInverse);
    const distance = v.length();
    weapon.bus.emit(name, { t: end - late, at: point.toArray(), distance, pan: distance ? 0.8 * v.x / distance : 0, ...data });
  }
  const groups = new Map();   // surface: what pellets did to it since the last frame
  function tell() {
    for (const [surface, { point, late, speed, pellets }] of groups) send('bullet-hit', point, late, { surface, pellets, speed: speed * 1000, force: Math.min(1, 0.4 + 0.6 * pellets / shooting.pellets.count) });
    groups.clear();
  }
  const inScene = o => { while (o.parent) o = o.parent; return o === scene; };
  function struck(hit) {
    const { object, surface, point, normal } = hit;
    firearm.onStruck?.(hit);
    if (clean.has(object)) return;
    gunfire.hit(hit);
    if (!marking.get(object)?.(hit, firearm)) {
      if (hit.hole) pierce(hit);
      else if (still.has(object)) marksOf(scene, surface).add(point, normal, { size: firearm.radius * 0.92 / RADIUS });
      else {
        if (!marks.has(object)) {
          const m = createMarks(surface, { radius: firearm.radius * 0.92, most: limits.get(object) });
          // On the thing itself, so that the mark moves with it. A shape that only bullets meet and nobody sees may not be in the scene, then right into it
          if (inScene(object)) object.add(m.mesh); else { m.mesh.matrixAutoUpdate = false; m.mesh.matrix.copy(object.matrixWorld); scene.add(m.mesh); }
          marks.set(object, m);
        }
        marks.get(object).add(object.worldToLocal(point.clone()), normal.clone().transformDirection(object.matrixWorld.clone().invert()), { distance: hit.distance });
      }
    }
    if (shooting.pellets) {   // told together at the end of this frame
      const g = groups.get(surface);
      if (g) { g.pellets++; if (hit.distance < g.gone) Object.assign(g, { point, gone: hit.distance }); } else groups.set(surface, { point, gone: hit.distance, late: hit.late, speed: hit.speed, pellets: 1 });
      return;
    }
    send('bullet-hit', point, hit.late, { surface, speed: hit.speed * 1000, force: Math.min(1, hit.speed / 332) });
  }

  // Who has a part of the own body under the sights shoots it: the bullet goes just there, from the eyes when the muzzle is already past it. Nobody hits themselves in any other way,
  // whatever the legs do under the weapon, and not in a fall, a flip, a vault, on the way to the ground or over onto the back, when legs fly through the picture. null = there is nothing of it
  const rolls = lying => !!lying && (lying.k < 1 || lying.spin !== 0 || lying.side === 'back' && Math.abs(Math.sin(lying.roll)) > 0.3);
  function underSights(sight, muzzle) {
    if (!firearm.itself || person.tumble || person.stunting || person.vault || person.thrown || rolls(person.lying)) return null;
    const eye = v.copy(sight.from).addScaledVector(sight.way, EYES - w.copy(sight.from).sub(person.camera.position).dot(sight.way)).clone(), hit = firearm.itself.find(eye, sight.way, SELF);
    return hit && { eye, point: hit.point, past: w.copy(hit.point).sub(muzzle).dot(sight.way) < NEAR };
  }

  // Right through: a real hole instead of a mark, and crumbs out of the other side
  function pierce(hit) {
    const { object, surface, point, way, out } = hit, single = own.get(object), radius = firearm.radius * 0.92, at = object.worldToLocal(point.clone());
    if (out.thick > 0.004) gunfire.hit({ ...hit, point: out.point, normal: out.normal, speed: out.speed });
    if (!pierced.has(object)) pierced.set(object, []);
    pierced.get(object).push({ x: at.x, y: at.y, z: at.z, distance: hit.distance });
    if (single) single.add({ at, way: way.clone().transformDirection(object.matrixWorld.clone().invert()), length: out.thick, radius, surface });
    else holes.add({ at: point, way, length: out.thick, radius, surface }, object);
  }

  const HANDLED = {
    fire(e, late) { sight = person.sightLine(); const much = holdOf(person, both()).kick, help = firearm.help; recoil.kick('fire', much, late, help); wide = climb.spread(person, both(), help); climb.kick(much, help); },
    'bullet-exit'(e, late) {
      const muzzle = person.seen(exit()), speed = e.speed * MM * (can?.speed ?? 1);
      sight ??= person.sightLine();
      const own = underSights(sight, muzzle), itself = own && { far: SELF, ...firearm.itself };
      const way = !own ? aimed(muzzle, sight, { speed, zero: shooting.zero, drag: shooting.drag }) : own.past ? sight.way.clone() : own.point.clone().sub(muzzle).normalize();
      if (can?.sag && !own) way.applyAxisAngle(v.set(1, 0, 0).applyQuaternion(person.camera.quaternion), -can.sag);
      // Something so close that the muzzle is already in it is hit too: the bullet starts at the eye
      const eye = muzzle.clone().addScaledVector(way, -way.dot(v.copy(muzzle).sub(person.camera.position)));
      const from = own?.past ? own.eye : bullets.between(eye, muzzle) ? eye : muzzle, pellets = shooting.pellets, narrow = firearm.help.spread, aside = pellets ? wide * Math.sqrt(-2 * Math.log(1 - Math.random())) : 0, around = Math.random() * Math.PI * 2;
      if (pellets) for (const [right, up] of scatter(pellets.count, pellets.spread * narrow)) gunfire.streak(muzzle, bullets.fire(from, way, speed * rnd(0.03), { off: [right * (can?.wide ?? 1) + aside * Math.cos(around), up * (can?.flat ?? 1) + aside * Math.sin(around)], late, itself }).way);   // all of them go aside together
      else bullets.fire(from, way, speed, { spread: wide, late, itself });
      gunfire.shot(muzzle, sight.way, shooting.fire ?? 1, shot ?? undefined);
      hot = 1;
    },
    eject(e, late) {
      const position = new THREE.Vector3(0, 0, faceOf(mechanics, mechanics.slide.eject) * MM - C.length / 2).applyMatrix4(gun.root.matrixWorld), k = 0.45 + 0.55 * Math.min(1, e.force * 1.1);
      const velocity = turned(C.away.map(x => x * k * rnd(C.vary))), spin = turned(C.spin.map(x => x * k * rnd(C.vary * 1.6)));
      bodies.add({ position, quaternion: q, velocity, spin, radius: C.radius, length: C.length, mass: e.live ? C.mass * 3 : C.mass, bounce: e.live ? 0.6 : 1, kind: e.live ? 'live' : 'case', late });
      if (piles.link) {
        const { from, length, away, spin } = shooting.link, thrown = list => turned(list.map(x => x * k * rnd(C.vary)));
        bodies.add({ position: at(from), quaternion: q, velocity: thrown(away), spin: thrown(spin), radius: C.radius, length, mass: C.mass * 0.3, bounce: 0.7, kind: 'link', late });
      }
      if (hot) { gunfire.chamber(at(shooting.port), turned([0.8, 0.6, 0.1]).normalize(), (shooting.fire ?? 1) * (shot?.port ?? 1)); hot = null; }
    },
    // All at once out of the cylinder, each from its chamber
    'rounds-out'(e, late) {
      const k = 0.7 + 0.3 * e.force;
      for (const { round, i } of e.out) {
        const node = nodes[mechanics.magazine.round(i + 1)], live = round.kind === 'live', away = C.away.map((x, n) => x * k * rnd(C.vary) + (n === 2 ? 0 : (Math.random() - 0.5) * 0.4));
        node.updateWorldMatrix(true, false);
        bodies.add({
          position: node.localToWorld(new THREE.Vector3(0, 0, -C.length / 2)), quaternion: node.getWorldQuaternion(new THREE.Quaternion()), velocity: turned(away), spin: turned(C.spin.map(x => x * k * (Math.random() * 2 - 1))),
          radius: C.radius, length: C.length, mass: live ? C.mass * 3 : C.mass, bounce: live ? 0.6 : 1, kind: live ? 'live' : 'case', late
        });
      }
      hot = null;
    }
  };
  for (const name of Object.keys(shooting.recoil.kicks)) HANDLED[name] ??= (e, late) => recoil.kick(name, e.force, late);

  function pose() {
    const p = poseOf(mechanics, weapon.state), { carried } = firearm;
    if (carried && !weapon.state.magazine) { Object.assign(p, magazinePose(mechanics, carried.magazine.state)); p[mechanics.magazine.part].visible = true; }
    posed = p;
    applyPose(nodes, p);
    if (carried) {
      const node = nodes[mechanics.magazine.part];
      node.position.add(v.set(...carried.at));
      if (carried.turn) node.quaternion.multiply(tilt.setFromEuler(angles.set(...carried.turn, 'YXZ')));
    }
    for (const [name, copy] of rounds) if (p[name]?.visible) copy.traverse(o => { if (ROUND.test(o.name)) o.visible = (o.name === 'case_fired') === (p[name].kind === 'case'); });
  }
  function pile() {
    const n = Object.fromEntries(Object.keys(piles).map(kind => [kind, [0, 0, 0]])), larger = person.larger;
    for (const b of bodies.list) {
      if (b.asleep && b.age > HELD_TIME + BLEND) {
        const i = n[b.kind][2]++, there = lying[b.kind];
        if (there[i] === b && b.lies) continue;
        there[i] = b; b.lies = true;
        m4.compose(b.position, b.quaternion, size.setScalar(1)).multiply(SHIFT);
        for (const m of piles[b.kind][2]) { m.setMatrixAt(i, m4); m.instanceMatrix.addUpdateRange(i * 16, 16); m.instanceMatrix.needsUpdate = true; }
        continue;
      }
      b.lies = false;
      // It leaves the picture of the hand for the picture of the world, which has another angle, without a jump
      const held = !outside && b.age < HELD_TIME ? 1 : 0, k = held ? 0 : Math.max(0, 1 - (b.age - HELD_TIME) / BLEND), soft = k * k * (3 - 2 * k);
      v.copy(b.position);
      if (soft) v.lerp(person.seen(w.copy(b.position)), soft);
      m4.compose(v, b.quaternion, size.setScalar(larger ** soft));
      m4.multiply(SHIFT);
      const i = n[b.kind][held]++;
      // Those that lie there are not sent to the graphics card again, and their shadow is drawn only once
      for (const m of piles[b.kind][held]) { const { array } = m.instanceMatrix, at = i * 16; for (let k = 0; k < 16; k++) if (array[at + k] !== Math.fround(m4.elements[k])) { m.setMatrixAt(i, m4); m.instanceMatrix.needsUpdate = true; break; } }
    }
    for (const kind in piles) { lying[kind].length = n[kind][2]; piles[kind].forEach((set, i) => { for (const m of set) m.count = n[kind][i]; }); }
  }
  // Where the laser or the light goes now: as bullets do, so that the dot lies where the shot goes. In a replay the eyes are elsewhere, and who is seen from the outside needs no other place for it
  const within = (o, root) => { for (; o; o = o.parent) if (o === root) return true; return false; };
  function shine() {
    if (!beam.spec || !beam.on || !isHeld() || !gun.root.visible) { beam.update(null); return; }
    const { eyes = null } = stage, away = !!eyes && !eyes.held, { from, way } = person.sightLine(), out = beam.node.getWorldPosition(v);
    if (!away && !outside) person.seen(out);
    if (!outside && person.scoped >= 0.5) out.copy(from).addScaledVector(way, 0.4);   // through a scope nothing of the weapon is seen
    from.addScaledVector(way, beam.spec.zero ?? 25).sub(out).normalize();
    beam.update({ at: out, way: from, own: !outside && !away });
  }
  const lying = Object.fromEntries(Object.keys(piles).map(kind => [kind, []]));   // bodies that lie, in the order they are drawn
  const SHIFT = new THREE.Matrix4().makeTranslation(0, 0, C.length / 2);

  const eased = {}, values = () => ({ ...valuesOf(mechanics, weapon.state), ...firearm.extra });
  const deviceOf = spec => createMuzzleDevice(spec, { body: shooting.body, speed: mechanics.bullet.speed * MM, air: stage.air });
  const firearm = {
    weapon, nodes, hands, skin, coat, beam,
    get device() { return can; },
    // What everything on it does to recoil and spread together: `stats` of the options and the device on the muzzle, see helpOf() in afterkick.js. Read at every shot, so the numbers may change
    get help() { return helpOf([can && { rise: can.rise, shove: can.shove, spread: can.spread }, ...[...attached.values()].filter(a => a.option.on !== false).map(a => a.option.stats), firearm.boost]); },
    boost: null,   // the same stats for something that is not on the weapon, such as a skill of the player, null = nothing
    get radius() { return shooting.pellets?.mark ?? shooting.pellets?.radius ?? C.radius; }, bullet, outside, root: gun.root,   // radius = of a hole it makes, m, bullet = { mass, radius }, outside = somebody else holds it
    recoil, climb, gunfire, bullets, bodies, marks, holes,
    // A magazine on its way to the weapon: { magazine: from weapon.magazine(), at: [x, y, z] metres from the place where it goes in, turn: [x, y, z] radians }, null = none.
    // The hand that holds it goes with it. Once it is in the weapon `at` still moves it, so end at zero
    carried: null,
    // The body of the one who shoots, null = nobody can hit themselves: { find: figure.meet of the own body, through = share of the speed left behind it, onHit({ part, point, normal, way, speed }) }. Only what is right under the sights is hit
    itself: null,
    // (hit) every bullet that met any target, also one where nothing is seen or heard, after its own onHit. For impacts.js
    onStruck: null,
    instead: {},   // { part: node }: hands hold this node by the grips of that part, for example another magazine that lies on the table
    extra: {},     // more numbers that fingers can follow, see `by` in grips.js
    // One of them goes to a value in `time` s, from wherever it is and at whatever speed
    ease(name, to, time = 0.2) { const g = eased[name] ??= glide(time); if (g.x === null) g.set(firearm.extra[name] ?? 0); g.time = time; g.to = to; },
    // What bullets hit: object = a mesh, surface = name from marks.js and gunfire.js, onHit(hit), marks = the most marks that stay on it (300), 0 = nothing is seen or heard there, only onHit is called,
    // still = true: it never moves, so its marks are drawn with those of everything else that stands, see marksOf() in marks.js. marks, marksOn() and mend() do not know about them
    // mark(hit, gun) = marks it in another way and returns true, false = an ordinary mark after all. Dust and sound come in both cases
    // They go through what is thin enough for them, see matter.js. through = share of the speed left behind it instead, hollow = m, thickness of the walls of an empty box, both see ballistics.js. moves = true: a single mesh that is not still, such as a hanging paper, its holes go with it
    target(object, surface, { marks: n, mark, moves = false, still: stands = false, ...options } = {}) {
      if (stands && !moves && !n) still.add(object); else still.delete(object);
      if (mark) marking.set(object, mark); else marking.delete(object);
      if (moves && !own.has(object)) own.set(object, createHoles({ mesh: object }));
      if (n) limits.set(object, n);
      if (n === 0) { clean.add(object); return bullets.target(object, surface, options); }
      if (!known.has(surface)) { known.add(surface); const { mesh } = createMarks(surface, { most: 1 }); scene.add(mesh); bring([mesh]); }   // its picture is computed now, not at the first hit
      return bullets.target(object, surface, options);
    },
    // What cases fall on, see bodies.js
    solid: bodies.solid,
    // The surroundings change: these things are no targets any more, their marks, everything cases fall on and what lies there are gone
    forget(objects) {
      bullets.forget(objects); bullets.clear(); holes.clear(); bodies.clear(); bodies.solids.length = 0; wipeMarks(scene);
      if (can) can = deviceOf(can.spec);   // the air may be colder there
      for (const o of objects) { pierced.delete(o); own.get(o)?.dispose(); own.delete(o); clean.delete(o); still.delete(o); limits.delete(o); marking.delete(o); const m = marks.get(o); if (m) { m.mesh.removeFromParent(); m.mesh.geometry.dispose(); m.mesh.material.dispose(); m.mesh.dispose(); marks.delete(o); } }
    },
    // As if nobody had ever shot here: marks and holes in everything are gone, also those of others in this scene, and the cases of this weapon
    tidy() { for (const m of marks.values()) m.clear(); wipeMarks(scene); holes.clear(); for (const one of own.values()) one.clear(); pierced.clear(); bodies.clear(); pile(); },
    marksOn: object => [...marks.get(object)?.list ?? [], ...pierced.get(object) ?? []],
    // A thing is whole again. Holes are only closed in what `moves`
    mend(object) { marks.get(object)?.clear(); pierced.delete(object); own.get(object)?.clear(); },
    // Finger on the trigger or off it. The shot comes when the weapon says so. now = without the way of the finger, for a shot that somebody has already fired elsewhere
    trigger(on, now = false) {
      const T = mechanics.trigger, F = shooting.finger;
      quick = now;
      if (on) weapon.pull(T.travel, now ? AT_ONCE : weapon.state.trigger.x < T.wall ? F.slack : F.press);
      else if (pulling) weapon.free();
      pulling = on;
    },
    // slot = name of the place, only one thing is in it. object = the thing, usually await option.build(). The last one with `pose` decides how the weapon is aimed
    attach(slot, option, object) {
      const old = attached.get(slot);
      if (old) { old.object.removeFromParent(); for (const n of old.option.hide ?? []) nodes[n].visible = true; attached.delete(slot); }
      if (option && object) {
        for (const n of option.hide ?? []) nodes[n].visible = false;
        object.position.set(...(option.at ?? [0, 0, 0]));
        coat?.add(object, { on: option.parent && nodes[option.parent], at: option.at });
        (option.parent ? nodes[option.parent] : gun.root).add(object);
        attached.set(slot, { option, object });
      }
      hands?.replace([...attached.values()].flatMap(a => a.option.grips ?? []));
      // The end of the device is the new muzzle. `on: false` = it is only in the hand yet
      const s = fitted = [...attached.values()].find(a => a.option.device && a.option.on !== false) ?? null;
      if (s?.option.device !== can?.spec) can = s ? deviceOf(s.option.device) : null;   // the same one stays warm
      recoil.pace = can?.pace ?? 1;
      const lit = [...attached.values()].find(a => a.option.beam && a.option.on !== false) ?? null;
      if ((lit?.option.beam ?? null) !== beam.spec || lit && !within(beam.node, lit.object)) beam.fit(lit?.option.beam, lit?.object);
      front = s ? s.object.getObjectByName(s.option.muzzle) ?? null : null; shot = null;
      if (isHeld()) firearm.take();
    },
    get held() { return isHeld(); },
    get posed() { return posed; },   // where its parts are now, as from poseOf()
    // Into the hand, instead of what is there
    take() {
      stage.hold(gun.root, Object.assign({}, shooting.pose, ...[...attached.values()].map(a => a.option.pose), can && { heavy: can.heavy * (shooting.pose.heavy ?? 1), steady: can.steady }));
      stage.wear(arms?.root ?? null);
      person.kick = recoil;
      firearm.place();
    },
    // Before the first picture and after a jump to another state
    place() { pose(); person.place(); hands?.update(0, values()); },
    // Only what already left the weapon goes on: fire, smoke and cases, while a replay moves the weapon itself, see replay.js. pace = how fast its time runs
    drift(dt, pace = 1) { gunfire.pace = pace; gunfire.update(dt); bullets.update(dt); bodies.update(dt); gunfire.draw(); pile(); shine(); },
    // dt = time of the world in s. Call it after the player moved
    update(dt) {
      end = weapon.state.t + dt;
      for (const name in eased) firearm.extra[name] = eased[name].step(eased[name].to, dt);
      gunfire.pace = (stage.loop?.speed ?? 1) * (stage.pace ?? 1);
      can?.update(dt); gunfire.update(dt); recoil.update(dt); bullets.update(dt); holes.update(); bodies.update(dt);
      if (!isHeld()) { climb.stop(); tell(); queue.length = 0; gunfire.draw(); pile(); beam.update(null); return; }
      // In steps, so that the finger slows down at the wall whatever the frame rate
      for (let left = dt; left > 1e-9; left -= 0.002) { if (pulling) firearm.trigger(true, quick); weapon.update(Math.min(left, 0.002)); }
      pose();
      gun.root.updateWorldMatrix(true, true);
      gun.root.getWorldQuaternion(q);
      for (const e of queue.splice(0)) {
        const late = Math.max(0, end - e.t);
        HANDLED[e.name]?.(e, late);
        const felt = shooting.felt?.[e.name];
        // A suppressor spares the ears and the hands feel less, a brake is worse for the ears
        stage.senses?.feel(felt && e.name === 'fire' && shot ? { ...felt, punch: (felt.punch ?? 0) * can.shove * (shot.quiet ? 0.6 : 1), daze: (felt.daze ?? 0) * shot.ears, strain: (felt.strain ?? 0) * shot.ears } : felt, e.name === 'fire' ? can?.shove ?? 1 : e.force ?? 1, late);
      }
      tell();
      climb.step(dt, person);
      person.place();
      gun.root.updateWorldMatrix(true, true);
      hands?.update(dt, values());
      gunfire.smoke(dt, person.seen(exit()), weapon.state.stop.held || weapon.state.slide?.held ? at(shooting.port) : null);
      gunfire.draw();
      pile();
      shine();
    }
  };
  // Everything of it goes to the graphics card now, not when it is drawn for the first time. In a scene that is not lit yet all is prepared at once later
  const roots = [gun.root, arms?.root].filter(Boolean);
  if (picture) { if (scene.environment) await bring([...roots, ...beam.root.children, holes.flaps, ...gunfire.particles.meshes, ...Object.values(piles).flat(2)]); picture.waiting.add(gun.root); if (arms) picture.waiting.add(arms.root); }
  if (held) firearm.take(); else pose();
  return firearm;
}

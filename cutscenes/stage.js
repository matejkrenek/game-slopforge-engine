// Cutscene stage: several actors, a place, camera, particles, screen effects and subtitles
import * as THREE from 'three';
import { createKit } from '../lib/kit.js';
import { bake } from '../lib/bake.js';
import { reach } from '../lib/ik.js';
import { createFx } from '../lib/fx.js';
import { createPixelRenderer, pixelate } from '../lib/pixel.js';
import { typeOf } from '../lib/types.js';
import { actorAt, cameraAt, screenAt, active, placeOf, land } from './timing.js';
import { createImage } from '../world/image.js';
import { veil } from '../world/builder.js';
import { buildPlace, buildLand } from './places.js';
import { EFFECTS } from './particles.js';

const ZERO = [0, 0, 0], q = new THREE.Quaternion(), e = new THREE.Euler();
const dispose = root => root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
const el = (cls, tag = 'div') => Object.assign(document.createElement(tag), { className: cls });
const spare = [];   // the actors' particles are reused elsewhere and listen to window events

export function createActor(def) {
  const kit = createKit(), inst = def.build(kit), root = kit.root, home = kit.bones[inst.rootBone].position.clone(), base = root.scale.clone();
  let gear = {}, worn = '';
  pixelate(root);
  const fx = spare.pop() ?? createFx();
  fx.setModel(def, kit);
  const actor = {
    def, root, fx, head: kit.bones.head ?? kit.bones.head ?? kit.bones[inst.rootBone],
    items: {},
    wear(ids, find) {
      const key = JSON.stringify(ids ?? {});
      if (key === worn) return;
      worn = key;
      for (const g of Object.values(gear)) for (const o of Object.values(g)) { o.removeFromParent(); dispose(o); }
      gear = {};
      actor.items = {};
      for (const [slot, id] of Object.entries(ids ?? {})) {
        const item = find(id);
        if (!item?.parts || typeOf(item).slot !== slot) continue;
        const groups = gear[slot] = {};
        actor.items[slot] = item;
        item.parts(createKit(), name => {
          if (groups[name]) return groups[name];
          const { bone = name, pos = ZERO, rot = ZERO, scale = 1 } = def.mounts?.[name] ?? {}, o = groups[name] = new THREE.Group();
          o.position.set(...pos); o.rotation.set(...rot); o.scale.setScalar(scale);
          kit.bones[bone]?.add(o);
          return o;
        });
        Object.values(groups).forEach(o => { bake(o); pixelate(o); });
      }
      fx.setWeapon(gear.weapon?.weapon);
    },
    apply(s, scale, t, talk) {
      root.visible = !s.hidden;
      root.position.set(s.x, s.y, s.z);
      root.rotation.y = s.yaw;
      root.scale.copy(base).multiplyScalar(scale);
      const second = actor.items.weapon?.hands === 2 && def.mounts?.weapon2, close = {};
      for (const slot in actor.items) Object.assign(close, def.mounts?.[slot]?.close);
      if (second) Object.assign(close, second.close);
      const to = { ...s.pose, ...close }, from = s.from && { ...s.from, ...close };
      for (const [n, b] of Object.entries(kit.bones)) {
        b.quaternion.setFromEuler(e.set(...(to[n] ?? ZERO)));
        if (from) b.quaternion.copy(q.setFromEuler(e.set(...(from[n] ?? ZERO))).slerp(b.quaternion, s.k));
      }
      const a = from?.move ?? ZERO, m = (to.move ?? ZERO).map((v, i) => from ? a[i] + (v - a[i]) * s.k : v);
      kit.bones[inst.rootBone].position.set(home.x + m[0], home.y + m[1], home.z + m[2]);
      const open = def.morphs?.open;
      inst.update?.(talk && open ? { ...s.face, open: Math.max(s.face.open ?? 0, talk * open[2]) } : s.face, t);
      if (second) reach(second.arm.map(n => kit.bones[n]), second.pos, gear.weapon.weapon, actor.items.weapon.grip2 ?? -0.5);
    },
    remove() { root.removeFromParent(); fx.clear(); fx.scene.removeFromParent(); dispose(root); spare.push(fx); }
  };
  return actor;
}

// host = the page element the stage draws into (it decides the aspect ratio)
// worldOf(id) = a world from the World view for the place 'world:<id>'
export function createStage(host, models, worldOf = () => null) {
  const renderer = new THREE.WebGLRenderer({ antialias: true }), canvas = renderer.domElement;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100), cast = new THREE.Group(), decor = new THREE.Group(), ground = [];
  const hemi = new THREE.HemisphereLight(), sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, far: 40 });
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  cast.add(decor);
  scene.add(hemi, sun, sun.target, cast);
  const pixel = createPixelRenderer(renderer, scene, camera, ground);

  const actors = new Map();
  // Particles: every actor has its own, effects from the timeline share one set
  const sparks = new THREE.Scene(), free = createFx(), root = new THREE.Group();
  let cues = [], started = new Set();
  free.setModel({ fx: { timeline: { run(api) {
    for (const c of cues) { const first = !started.has(c.id); started.add(c.id); EFFECTS[c.fx].run(api, c.point.clone(), c.force ?? 1, first); }
  } } } }, { root, bones: {} });
  const useFx = fx => { pixel.setFx(fx); sparks.add(fx.scene); };
  useFx(free);
  let open = null, place = null, placeId = null;
  const wire = () => { pixel.setFx({ scene: sparks, uniforms: free.uniforms }); if (place?.world) blank(); };
  wire();
  // In a world everything is drawn in a single pass (world/image.js), ordinary depth hides the particles
  const image = createImage(renderer, scene, camera), size = new THREE.Vector2();
  function blank() {
    renderer.getDrawingBufferSize(size);
    const w = Math.ceil(size.x / 2) || 1, h = Math.ceil(size.y / 2) || 1;
    if (open?.image.width !== w || open.image.height !== h) { open?.dispose(); open = new THREE.DataTexture(new Uint8Array(w * h).fill(255), w, h, THREE.RedFormat); open.needsUpdate = true; }
    for (const fx of [free, ...[...actors.values()].map(a => a.fx)]) fx.uniforms.modelDepth.value = open;
  }

  const hud = el('cs-hud'), red = el('cs-red'), white = el('cs-white'), black = el('cs-black'), top = el('cs-bar'), bottom = el('cs-bar low'), title = el('cs-title'), sub = el('cs-sub', 'p'), who = el('', 'b'), said = el('', 'span'), rest = el('', 'i');
  sub.append(who, said, rest);
  hud.append(red, white, black, top, bottom, title, sub);
  host.classList.add('cs-host');
  host.prepend(canvas, hud);

  const find = id => models.find(m => m.id === id), up = new THREE.Vector3();
  const api = {
    renderer, scene, camera, canvas, over: pixel.over, actors, cast, hud,
    acting: null,   // whose steps and swings are being reported
    sync(cut) {
      const world = cut.place.startsWith('world:') && worldOf(cut.place.slice('world:'.length)), key = world ? cut.place + JSON.stringify(world) + (cut.intro ? cut.id : '') : cut.place;
      if (key !== placeId) {
        if (place) { ground.forEach(o => scene.remove(o)); decor.clear(); place.dispose(); }
        placeId = key;
        place = world ? buildLand(world, models, cut) : buildPlace(cut.place);
        land.at = place.at ?? (() => 0);
        ground.splice(0, ground.length, ...place.sharp);
        if (place.sharp.length) scene.add(...place.sharp);
        decor.add(place.decor);
        scene.background = place.sky;
        scene.fog = place.fog;
        hemi.visible = sun.visible = !world;
        camera.far = world ? 220 : 100;
        if (world) { scene.add(place.world.lights); scene.add(sparks); image.resize(); blank(); }
        else { sparks.removeFromParent(); for (const a of actors.values()) pixel.setFx(a.fx); pixel.setFx(free); wire(); }
        if (!world) {
          hemi.color.set(place.hemi[0]); hemi.groundColor.set(place.hemi[1]); hemi.intensity = place.hemi[2];
          sun.color.set(place.sun[0]); sun.intensity = place.sun[1];
        }
      }
      for (const [id, a] of actors) if (cut.actors.find(x => x.id === id)?.model !== a.def.id) { a.remove(); actors.delete(id); }
      for (const x of cut.actors) {
        const def = find(x.model);
        if (!def) continue;
        let a = actors.get(x.id);
        if (!a) { a = createActor(def); actors.set(x.id, a); cast.add(a.root); useFx(a.fx); wire(); }
        a.wear(x.gear, find);
      }
    },
    // dt 0 = time stands still. manual = a person moves the camera. talk(id) = how far the mouth is open
    draw(cut, t, dt, { manual = false, peek = false, customs = [], talk = () => 0 } = {}) {
      const look = cameraAt(cut, t), fx = screenAt(cut, t);
      if (!manual) {
        camera.position.set(...look.cam);
        if (place.world) camera.position.y = Math.max(camera.position.y, land.at(look.cam[0], look.cam[2]) + 0.45);   // a hill does not swallow the camera
        if (place.world && cut.intro) {   // and on a foreign seed nothing stands in its view
          const from = camera.position.toArray();
          let lift = 0;
          for (let u = 0.1; u < 0.75; u += 0.08) { const [x, y, z] = from.map((v, i) => v + (look.target[i] - v) * u); lift = Math.max(lift, (land.at(x, z) + 0.4 - y) / (1 - u)); }
          camera.position.y += Math.min(lift, 9);
        }
        camera.fov = look.fov;
        camera.lookAt(up.set(...look.target));
        if (fx.shake) { const s = fx.shake * 0.12; camera.position.x += Math.sin(t * 71) * s; camera.position.y += Math.sin(t * 89 + 1) * s; camera.rotation.z += Math.sin(t * 63) * s * 0.25; }
        camera.updateProjectionMatrix();
      }
      const c = manual ? [0, 0, 0] : look.target;
      if (place.world) { place.world.light.aim(up.set(c[0], land.at(c[0], c[2]), c[2]), 16); place.world.update(t); }
      else sun.target.position.set(c[0], 0, c[2]), sun.position.set(c[0] + place.sun[2][0] * 1.6, place.sun[2][1] * 1.6, c[2] + place.sun[2][2] * 1.6);
      for (const x of cut.actors) {
        const a = actors.get(x.id);
        if (!a) continue;
        const s = actorAt(x, a.def, a.items, customs, t);
        a.apply(s, x.scale ?? 1, t, talk(x.id));
        api.acting = x.id;
        a.fx.update(s.hidden ? 0 : dt, s.anim, s.local);
        api.acting = null;
      }
      cues = cut.effects.filter(f => EFFECTS[f.fx]?.run && t >= f.t && t < f.t + f.len).map(f => {
        const x = cut.actors.find(a => a.id === f.at), p = x ? placeOf(x, t) : { x: f.x ?? 0, z: f.z ?? 0 };
        return { ...f, point: new THREE.Vector3(p.x, land.at(p.x, p.z) + 0.05, p.z) };
      });
      if (!dt) started = new Set();
      free.update(dt, 'timeline', t);
      // Picture
      red.style.opacity = manual ? 0 : fx.red; white.style.opacity = manual ? 0 : fx.white; black.style.opacity = manual || peek ? 0 : fx.black;
      top.style.height = bottom.style.height = fx.bars * 11 + '%';
      const line = active(cut.texts.filter(x => !x.big), t), head = active(cut.texts.filter(x => x.big), t);
      sub.hidden = !line;
      if (line) {
        const n = Math.floor((t - line.t) * 40), name = cut.actors.find(a => a.id === line.who)?.name ?? '';
        who.textContent = name; who.hidden = !name;
        said.textContent = line.text.slice(0, n); rest.textContent = line.text.slice(n);
      }
      title.hidden = !head;
      if (head) { title.textContent = head.text; title.style.opacity = Math.min(1, (t - head.t) / 0.4, (head.t + head.len - t) / 0.4); title.style.letterSpacing = 0.02 + (t - head.t) * 0.008 + 'em'; }
      if (place.world) { veil.value.w = 0; image.render(pixel.over); } else pixel.render(cast);
    },
    resize() {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return false;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      pixel.resize();
      image.resize();
      if (place?.world) blank();
      return true;
    },
    clear() { started = new Set(); free.clear(); for (const a of actors.values()) a.fx.clear(); }
  };
  return api;
}

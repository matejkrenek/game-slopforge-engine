// A live 3D character in the UI: an Image element with `hero:<model>`. It turns, wears the gear from the data and reacts to a new item
import * as THREE from 'three';
import { createKit } from '../lib/kit.js';
import { bake } from '../lib/bake.js';
import { reach } from '../lib/ik.js';
import { createPixelRenderer, pixelate } from '../lib/pixel.js';
import { WEAR } from './dressing.js';
import { disc } from './pixels.js';

const ZERO = [0, 0, 0], SPIN = 0.7, WIDE = 1.7, TALL = 1.3;   // the canvas is larger than the element so a turning weapon is not cropped
const dispose = root => root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });

function createActor(def) {
  const kit = createKit(), inst = def.build(kit), root = kit.root, home = kit.bones[inst.rootBone].position.clone(), pivot = new THREE.Group();
  const turn = new THREE.Quaternion(), euler = new THREE.Euler();
  let gear = {}, face = { ...def.neutral }, time = 0, joy = 0, act = '', first = true;
  pixelate(root);
  root.rotation.y = 0;
  pivot.add(root);
  const actor = {
    pivot, yaw: 0.35, speed: SPIN, held: false, need: null, jump: 0,
    // items = { slot: item }
    wear(items) {
      let fresh = null;
      for (const [slot, g] of Object.entries(gear)) if (items[slot] !== g.item) {
        for (const o of Object.values(g.groups)) { o.removeFromParent(); dispose(o); }
        delete gear[slot];
      }
      for (const [slot, item] of Object.entries(items)) {
        if (gear[slot]) continue;
        const groups = {};
        item.parts(createKit(), name => {
          if (groups[name]) return groups[name];
          const { bone = name, pos = ZERO, rot = ZERO, scale = 1 } = def.mounts?.[name] ?? {}, o = groups[name] = new THREE.Group();
          o.position.set(...pos); o.rotation.set(...rot); o.scale.setScalar(scale);
          kit.bones[bone]?.add(o);
          return o;
        });
        Object.values(groups).forEach(o => { bake(o); pixelate(o); });
        gear[slot] = { item, groups };
        fresh = slot;
      }
      if (fresh && !first) { joy = 1.1; act = fresh === 'weapon' && def.anims['Attack'] ? 'Attack' : ''; actor.speed = 13; actor.jump = 1; time = act ? 0 : time; }
      first = false;
    },
    cheer() { joy = 1.1; act = ''; actor.speed = 13; actor.jump = 1; },
    step(dt) {
      time += dt;
      joy = Math.max(0, joy - dt);
      actor.jump = Math.max(0, actor.jump - dt * 2.6);
      if (!actor.held) { actor.speed += (SPIN - actor.speed) * Math.min(1, dt * 3.5); actor.yaw += actor.speed * dt; }
      const anim = joy && act || (def.anims['Idle'] ? 'Idle' : Object.keys(def.anims)[0]), on = Object.fromEntries(Object.entries(gear).map(([k, g]) => [k, g.item]));
      let p = def.anims[anim]?.(time) ?? {};
      p = def.hold?.(p, on, anim, time) ?? p;
      for (const slot in gear) p = { ...p, ...def.mounts?.[slot]?.close };
      const second = on.weapon?.hands === 2 && def.mounts?.weapon2, k = Math.min(1, dt * 16) || 1;
      if (second) p = { ...p, ...second.close };
      for (const [n, b] of Object.entries(kit.bones)) b.quaternion.slerp(turn.setFromEuler(euler.set(...(p[n] ?? ZERO))), k);
      const m = p.move ?? ZERO, at = kit.bones[inst.rootBone].position;
      at.set(at.x + (home.x + m[0] - at.x) * k, at.y + (home.y + m[1] - at.y) * k, at.z + (home.z + m[2] - at.z) * k);
      const want = joy ? def.faces?.['Happy']?.(time) : null;
      for (const n in face) face[n] += ((want?.[n] ?? def.neutral[n]) - face[n]) * k;
      inst.update?.(face, time);
      pivot.rotation.y = actor.yaw;
      pivot.position.y = Math.sin(actor.jump * Math.PI) * 0.22;
      if (second) reach(second.arm.map(n => kit.bones[n]), second.pos, gear.weapon.groups.weapon, gear.weapon.item.grip2 ?? -0.5);
    }
  };
  return actor;
}

export function createHero(models) {
  const actors = new Map();
  let gl, scene, camera, pixel, dead = false, size = '';
  function setup() {
    gl = new THREE.WebGLRenderer({ alpha: true, preserveDrawingBuffer: true });
    gl.setPixelRatio(1);
    scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#dfe8ff', '#5a5266', 1.6));
    const sun = new THREE.DirectionalLight('#fff1dc', 2.7), rim = new THREE.DirectionalLight('#8fb4ff', 1.1);
    sun.position.set(3, 6, 5); rim.position.set(-4, 3, -4);
    scene.add(sun, rim);
    camera = new THREE.PerspectiveCamera(24, 1, 0.1, 60);
    pixel = createPixelRenderer(gl, scene, camera, [], 2);
  }
  function actorOf(id) {
    if (!actors.has(id)) { const def = models.find(m => m.id === id); actors.set(id, def?.build && !def.parts ? createActor(def) : null); }
    return actors.get(id);
  }
  return {
    // Draws the character into the element; false = not possible, an ordinary picture is used
    draw(g, b, id, c) {
      if (dead) return false;
      try {
        if (!gl) setup();
        const a = actorOf(id);
        if (!a) return false;
        const items = {};
        for (const [slot, key] of Object.entries(WEAR)) { const item = c.data[key] && models.find(m => m.id === c.data[key]); if (item) items[slot] = item; }
        a.wear(items);
        a.step(c.dt);
        scene.add(a.pivot);
        const w = Math.round(b.w * WIDE), h = Math.round(b.h * TALL);
        if (!a.need) {
          a.pivot.updateMatrixWorld(true);
          const s = new THREE.Box3().setFromObject(a.pivot, true).getSize(new THREE.Vector3());
          a.need = { w: Math.min(s.x, 2.7), h: Math.min(s.y, 2.9) };
        }
        if (size !== w + 'x' + h) { size = w + 'x' + h; gl.setSize(w * 2, h * 2, false); camera.aspect = w / h; camera.updateProjectionMatrix(); pixel.resize(); }
        // Height of the crop in 3D units so that the character fits the element
        const see = Math.max(a.need.h * 1.06, a.need.w * 0.85 * b.h / b.w) * TALL, far = see / 2 / Math.tan(camera.fov * Math.PI / 360), mid = see * (0.5 - (TALL - 1) / 2 / TALL) * 0.97;
        camera.position.set(0, mid + far * 0.16, far);
        camera.lookAt(0, mid, 0);
        pixel.render(a.pivot);
        scene.remove(a.pivot);
        const cx = b.x + b.w / 2, foot = b.y + b.h * 0.95, r = b.w * 0.4 * (1 - Math.sin(a.jump * Math.PI) * 0.2);
        g.save();
        g.imageSmoothingEnabled = false;
        const ring = (k, fill) => disc(g, cx, foot, r * k, r * k * 0.24, fill);
        if (c.drop) ring(1.25, c.drop === 'over' ? 'rgba(130,215,255,.75)' : 'rgba(130,190,255,.35)');
        ring(1, 'rgba(0,0,0,.38)');
        g.drawImage(gl.domElement, Math.round(cx - w / 2), Math.round(b.y + b.h / 2 - h / 2), w, h);
        // Sparks after putting something on
        if (a.jump > 0) for (let i = 0; i < 14; i++) {
          const q = 1 - a.jump, u = i * 2.4, d = b.w * (0.2 + q * 0.42);
          g.globalAlpha = Math.min(1, a.jump * 2);
          g.fillStyle = i % 3 ? '#bfe6ff' : '#ffffff';
          const s = i % 2 ? 2 : 3;
          g.fillRect(Math.round(cx + Math.cos(u) * d), Math.round(b.y + b.h * 0.55 + Math.sin(u) * d * 1.1), s, s);
        }
        g.restore();
        return true;
      } catch (e) { console.error(e); dead = true; return false; }
    },
    // Joy, for example after a purchase
    cheer() { for (const a of actors.values()) a?.cheer(); },
    hold(id, on) { const a = actors.get(id); if (a) { a.held = on; if (on) a.speed = 0; } },
    turn(id, dx, dt) { const a = actors.get(id); if (a) { a.yaw += dx * 0.03; a.speed = Math.max(-14, Math.min(14, dx * 0.03 / Math.max(dt, 0.008))); } }
  };
}

// Portrait for the HUD: films the head of the real character in the game, so it does exactly what they do. subject() returns { root, def, yaw }: the character built from the kit, its model and rotation
export function createPortrait(subject) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(20, 1, 0.1, 60), eye = new THREE.Vector3(), aim = new THREE.Vector3(), at = new THREE.Vector3(), rest = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let gl = null, pixel = null, last = null, size = 0, dead = false;
  return (want, dt) => {
    const who = dead ? null : subject();
    if (!who?.def.closeup) return null;
    try {
      if (!gl) {
        gl = new THREE.WebGLRenderer({ alpha: true, preserveDrawingBuffer: true });
        gl.setPixelRatio(1);
        const sun = new THREE.DirectionalLight('#fff1dc', 2.7), rim = new THREE.DirectionalLight('#ffb27a', 1.4);
        sun.position.set(3, 5, 6); rim.position.set(-4, 3, -3);
        scene.add(new THREE.HemisphereLight('#dfe8ff', '#5a5266', 1.7), sun, rim);
        pixel = createPixelRenderer(gl, scene, camera, [], 1);
      }
      if (size !== want) { size = want; gl.setSize(size, size, false); pixel.resize(); }
      const { root, def, head } = who, parent = root.parent, { cam, target } = def.closeup;
      if (last !== root) { last = root; aim.set(0, 0, 0); rest.set(0, 0, 0); }
      root.updateWorldMatrix(true, true);
      head.getWorldPosition(at);
      if (!rest.lengthSq()) { rest.copy(at); aim.copy(at); }
      // The camera follows the head with a delay: dodges, wind-ups and landings show, but the head does not leave the picture
      aim.lerp(at, Math.min(1, dt * 7));
      const slack = aim.clone().sub(at).clampLength(0, 0.2);
      aim.copy(at).add(slack);
      eye.set(cam[0] - target[0], cam[1] - target[1], cam[2] - target[2]).applyAxisAngle(up, root.rotation.y - (def.yaw ?? 0)).multiplyScalar(1.5);
      camera.position.copy(aim).add(eye); camera.position.y += 0.12;
      camera.lookAt(aim.x, aim.y + 0.12, aim.z);
      scene.add(root);
      pixel.render(root);
      parent.add(root);
      return gl.domElement;
    } catch (e) { console.error(e); dead = true; return null; }
  };
}

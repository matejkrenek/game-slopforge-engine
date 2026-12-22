// 3D in the UI: pictures of items and characters from the library and a live background behind the screen
import { PROJECT } from '../project.js';
import * as THREE from 'three';
import { createKit } from '../lib/kit.js';
import { bake } from '../lib/bake.js';
import { createPixelRenderer, pixelate } from '../lib/pixel.js';
import { canvasOf } from './pixels.js';

export const dispose = root => root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
export function lights(scene) {
  scene.add(new THREE.HemisphereLight('#dfe8ff', '#5a5266', 1.5));
  const sun = new THREE.DirectionalLight('#fff1dc', 2.6);
  sun.position.set(3, 7, 5);
  scene.add(sun);
  return sun;
}
export function build(def, items = []) {
  const kit = createKit(), inst = def.build(kit), root = kit.root, home = kit.bones[inst.rootBone].position.clone();
  for (const item of items) {
    const groups = {};
    item.parts(createKit(), name => {
      if (groups[name]) return groups[name];
      const { bone = name, pos = [0, 0, 0], rot = [0, 0, 0], scale = 1 } = def.mounts?.[name] ?? {}, o = groups[name] = new THREE.Group();
      o.position.set(...pos); o.rotation.set(...rot); o.scale.setScalar(scale);
      kit.bones[bone]?.add(o);
      return o;
    });
    Object.values(groups).forEach(bake);
  }
  pixelate(root);
  const gear = Object.fromEntries(items.map(i => [i.type, i]));
  return {
    root, def, head: kit.bones.head ?? kit.bones.head ?? kit.bones[inst.rootBone],
    pose(anim, t, mood) {
      let p = def.anims[anim]?.(t) ?? {};
      p = def.hold?.(p, gear, anim, t) ?? p;
      for (const i of items) p = { ...p, ...def.mounts?.[i.type]?.close };
      for (const [n, b] of Object.entries(kit.bones)) b.rotation.set(...(p[n] ?? [0, 0, 0]));
      const m = p.move ?? [0, 0, 0];
      kit.bones[inst.rootBone].position.set(home.x + m[0], home.y + m[1], home.z + m[2]);
      inst.update?.({ ...def.neutral, ...def.faces?.[mood ?? def.animFace?.[anim]]?.(t) }, t);
    }
  };
}

// UI background: the project's hero in what they are wearing right now, with PROJECT.extras
export function createBackdrop(canvas, models) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: false });
  gl.shadowMap.enabled = true;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  scene.background = new THREE.Color('#6d7378');
  scene.fog = new THREE.Fog('#6d7378', 11, 26);
  const sun = lights(scene);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7 });
  sun.shadow.normalBias = 0.04;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 40), new THREE.MeshLambertMaterial({ color: '#7f7a70' })), grid = new THREE.GridHelper(60, 40, '#5f5b54', '#6b675f');
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  grid.position.y = 0.01;
  scene.add(floor, grid);
  const pixel = createPixelRenderer(gl, scene, camera, [floor, grid], 2), actors = new THREE.Group();
  scene.add(actors);
  const find = id => models.find(m => m.id === id), hero = find(PROJECT.hero) ?? models[0];
  const enter = (m, x, z, yaw, anim, off) => { m.root.position.set(x, 0, z); m.root.rotation.y = yaw; actors.add(m.root); return { m, anim, off }; };
  const spots = [[2.1, -0.5, -1.3, 'Walk', 0.7], [3.9, -3, -0.9, 'Idle', 1.4]];
  const cast = [null, ...PROJECT.extras.map(find).filter(Boolean).slice(0, spots.length).map((m, i) => enter(build(m), ...spots[i]))];
  const does = name => hero.anims[name] ? name : Object.keys(hero.anims)[0];
  let t = 0, worn = null;
  function wear(ids) {
    const key = ids.join();
    if (key === worn) return;
    worn = key;
    if (cast[0]) { actors.remove(cast[0].m.root); dispose(cast[0].m.root); }
    cast[0] = enter(build(hero, ids.map(find).filter(Boolean)), -1.2, 0.3, 1.25, does('Attack'), 0);
  }
  wear([]);
  const act = () => { const loop = t % 9; cast[0].anim = does(loop < 4.5 ? 'Attack' : loop < 7 ? 'Run' : 'Idle'); for (const a of cast) a.m.pose(a.anim, t + a.off); };
  return {
    get hero() { return cast[0].m; },
    size(w, h, scale) { gl.setPixelRatio(1); gl.setSize(Math.round(w * scale), Math.round(h * scale), false); camera.aspect = w / h; camera.updateProjectionMatrix(); pixel.resize(); },
    // ids = what the hero is wearing
    step(dt, ids = []) { t += dt; wear(ids); act(); },
    draw(pan = 0) {
      camera.position.set(0.6 + pan, 3.6, 10.5);
      camera.lookAt(0.9 + pan, 1.35, 0);
      pixel.render(actors);
    }
  };
}

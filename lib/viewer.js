// 3D canvas: lights, camera, drawing the model and its skeleton
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { createKit } from './kit.js';
import { reach } from './ik.js';
import { bake } from './bake.js';
import { createFx } from './fx.js';
import { createImpact } from './impact.js';
import { createPixelRenderer, pixelate } from './pixel.js';

const ZERO = [0, 0, 0], turn = new THREE.Quaternion(), euler = new THREE.Euler();

// Grey gradient like in 3D programs
function backdrop() {
  const c = document.createElement('canvas');
  c.width = 2; c.height = 512;
  const g = c.getContext('2d'), fill = g.createLinearGradient(0, 0, 0, 512);
  fill.addColorStop(0, '#5c5c5c');
  fill.addColorStop(1, '#8c8c8c');
  g.fillStyle = fill;
  g.fillRect(0, 0, 2, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createViewer(stage) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  stage.prepend(canvas);

  const scene = new THREE.Scene();
  scene.background = backdrop();
  scene.add(new THREE.HemisphereLight('#dfe8ff', '#5a5266', 1.3));

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.minDistance = 1.5;
  controls.maxDistance = 18;
  controls.maxPolarAngle = Math.PI / 2 - 0.03;

  const sun = new THREE.DirectionalLight('#fff1dc', 2.5);
  sun.position.set(4, 8, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
  sun.shadow.radius = 6;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.35 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const grid = new THREE.GridHelper(20, 40, '#2b2b2b', '#6a6a6a');
  grid.material.depthWrite = false;
  scene.add(grid);
  const pixel = createPixelRenderer(renderer, scene, camera, [floor, grid]);
  const fx = createFx();
  pixel.setFx(fx);
  const impact = createImpact({ camera, canvas, compile: pixel.compile });

  // --- Model ---
  let def, kit, inst, home, helper, joints = {}, face = {};
  const jointGeo = new THREE.SphereGeometry(0.05, 16, 12);
  const white = new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true });
  const picked = new THREE.MeshBasicMaterial({ color: '#111111', depthTest: false, transparent: true });

  const dispose = root => root.traverse(o => { if (o.isMesh && o.geometry !== jointGeo) { o.geometry.dispose(); o.material.dispose(); } });

  // --- Gear: item parts are attached to the model's mounts ---
  let gear = {};   // slot: { item, groups: { mount: group } }
  function equip(items) {
    for (const [slot, g] of Object.entries(gear)) {
      if (items[slot] === g.item) continue;
      for (const o of Object.values(g.groups)) { o.removeFromParent(); dispose(o); }
      delete gear[slot];
    }
    for (const [slot, item] of Object.entries(items)) {
      if (!item || gear[slot]) continue;
      const groups = {};
      item.parts(createKit(), name => {
        if (groups[name]) return groups[name];
        const { bone = name, pos = ZERO, rot = ZERO, scale = 1 } = def.mounts?.[name] ?? {};
        const o = groups[name] = new THREE.Group();
        o.position.set(...pos);
        o.rotation.set(...rot);
        o.scale.setScalar(scale);
        kit.bones[bone]?.add(o);
        return o;
      });
      Object.values(groups).forEach(g => { bake(g); pixelate(g); g.userData.item = item; });
      gear[slot] = { item, groups };
    }
    fx.setWeapon(gear.weapon?.groups.weapon);
    impact.refresh();
    setRig(rig, editing);
  }
  const twoHanded = () => gear.weapon?.item.hands === 2 && def.mounts?.weapon2;

  function setModel(next) {
    gizmo.detach();
    if (kit) {
      impact.setModel();
      scene.remove(kit.root);
      pixel.over.remove(helper);
      helper.dispose();
      dispose(kit.root);
    }
    gear = {};
    def = next;
    kit = createKit();
    inst = def.build(kit);
    kit.root.rotation.y = def.yaw ?? 0;
    pixelate(kit.root);
    fx.setModel(def, kit);
    impact.setModel(def, kit);
    scene.add(kit.root);
    home = kit.bones[inst.rootBone].position.clone();
    face = { ...def.neutral };
    helper = new THREE.SkeletonHelper(kit.root);
    pixel.over.add(helper);
    joints = {};
    for (const [n, b] of Object.entries(kit.bones)) {
      const j = joints[n] = new THREE.Mesh(jointGeo, white);
      j.renderOrder = 10;
      j.layers.set(1);
      b.add(j);
    }
    setRig(rig, editing);
  }

  // k = 1 sets the pose at once, a smaller number eases into it
  function apply({ pose, face: f }, t, k) {
    impact.before();
    f = impact.face(f);
    const second = twoHanded();
    for (const slot in gear) pose = { ...pose, ...def.mounts?.[slot]?.close };
    if (second) pose = { ...pose, ...second.close };
    for (const [n, b] of Object.entries(kit.bones)) {
      const angles = pose[n] ?? ZERO;
      if (k === 1) b.rotation.set(...angles);
      else b.quaternion.slerp(turn.setFromEuler(euler.set(...angles)), k);   // the shortest way, so joints do not spin around
    }
    const p = kit.bones[inst.rootBone].position, [mx, my, mz] = pose.move ?? ZERO;
    p.set(p.x + (home.x + mx - p.x) * k, p.y + (home.y + my - p.y) * k, p.z + (home.z + mz - p.z) * k);
    for (const n in face) face[n] += ((f?.[n] ?? def.neutral[n]) - face[n]) * k;
    inst.update?.(face, t);
    impact.skin();
    if (second) reach(second.arm.map(n => kit.bones[n]), second.pos, gear.weapon.groups.weapon, gear.weapon.item.grip2 ?? -0.5);
  }

  // --- Skeleton and joint selection ---
  let rig = false, editing = false;
  function setRig(on, edit) {
    rig = on;
    editing = edit;
    helper.visible = on || edit;
    for (const j of Object.values(joints)) j.visible = on || edit;
    kit.root.traverse(o => {
      if (!o.isMesh || o.geometry === jointGeo) return;
      o.material.transparent = on;
      o.material.opacity = on ? 0.35 : 1;
      o.material.needsUpdate = true;
    });
    if (!edit) select(null);
  }
  const gizmo = new TransformControls(camera, canvas);
  gizmo.setMode('rotate');
  gizmo.setSpace('local');
  gizmo.size = 0.75;
  pixel.over.add(gizmo.getHelper());
  gizmo.addEventListener('dragging-changed', e => { controls.enabled = !e.value; });

  function select(name) {
    for (const [n, j] of Object.entries(joints)) j.material = n === name ? picked : white;
    if (name && kit.bones[name]) gizmo.attach(kit.bones[name]); else gizmo.detach();
  }

  const api = {
    onPick: null, onRotate: null,
    get bones() { return Object.keys(kit.bones); },
    get rootBone() { return inst.rootBone; },
    parentOf: n => kit.bones[n]?.parent?.isBone ? kit.bones[n].parent.name : null
  };
  gizmo.addEventListener('objectChange', () => {
    const { x, y, z } = gizmo.object.rotation;
    api.onRotate?.(gizmo.object.name, [x, y, z]);
  });
  let down = null;
  const v = new THREE.Vector3();
  canvas.addEventListener('pointerdown', e => { down = gizmo.dragging ? null : [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => {
    if (!editing || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const box = canvas.getBoundingClientRect();
    let best = 26, hit = null;
    for (const [n, b] of Object.entries(kit.bones)) {
      b.getWorldPosition(v).project(camera);
      const d = Math.hypot(box.left + (v.x + 1) / 2 * box.width - e.clientX, box.top + (1 - v.y) / 2 * box.height - e.clientY);
      if (d < best) { best = d; hit = n; }
    }
    if (hit) api.onPick?.(hit);
  });

  // --- Camera ---
  let flight = null;
  controls.addEventListener('start', () => { flight = null; });
  const goTo = ({ cam, target }, jump) => {
    flight = { cam: new THREE.Vector3(...cam), target: new THREE.Vector3(...target) };
    if (jump) { camera.position.copy(flight.cam); controls.target.copy(flight.target); flight = null; }
  };
  new ResizeObserver(() => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.fov = camera.aspect < 0.9 ? 55 : 40;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    pixel.resize();
    if (kit) pixel.render(kit.root);
  }).observe(stage);

  function start(tick) {
    const clock = new THREE.Clock();
    renderer.setAnimationLoop(() => {
      const dt = Math.min(clock.getDelta(), 0.05);
      if (document.body.classList.contains('covered')) return;   // another view covers the 3D
      tick(dt * impact.speed);
      impact.update(dt);
      if (flight) {
        const k = 1 - Math.exp(-dt * 6);
        camera.position.lerp(flight.cam, k);
        controls.target.lerp(flight.target, k);
        if (camera.position.distanceTo(flight.cam) < 0.01) flight = null;
      }
      controls.update();
      pixel.render(kit.root);
    });
  }
  return Object.assign(api, {
    impact, setModel, equip, apply, effects: fx.update, setRig, select, goTo, start, setPixel: pixel.setOn, setWire: pixel.setWire,
    getView: () => ({ cam: camera.position.toArray(), target: controls.target.toArray() })
  });
}

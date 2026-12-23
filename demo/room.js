// The smallest first person scene on the engine: a room, a table and a piece of steel in the hand. Walks with WASD, hurries with Shift, leans with Q and E, looks with the mouse, the right button aims
import * as THREE from 'three';
import { box, createElement as E, createStage3d, makeSurface, rough, tiled, turned, VERSION } from '../engine.js';

const text = (id, name, y, h, font, text) => ({ id, ...E('text', { name, a: 'cc', x: 0, y, w: 420, h, text, font, align: 0.5, edge: 'outline' }) });
export const screens3d = () => [
  { id: 'room', name: '3D demo', under: '', pan: 0, music: '', v: VERSION, els: [{ id: 'room-0', ...E('text', { name: 'Speed', a: 'rt', x: -8, y: 6, w: 160, h: 14, text: '{fps} fps', font: 'small', align: 1, edge: 'outline' }) }] },
  { id: 'room-away', name: '3D demo, paused', under: '', pan: 0, music: '', v: VERSION, els: [text('room-1', 'Start', -20, 24, 'big', 'Click to walk'), text('room-2', 'Controls', 4, 14, 'small', 'WASD to walk, Shift to hurry'), text('room-3', 'Controls 2', 18, 14, 'small', 'Q and E to lean, right button to aim')] }
];

function build(stage) {
  const { scene, person } = stage, cloud = rough('cloud', 3, 3, 5), grit = rough('grit', 48), hair = tiled('hair', 14, 420);
  const plaster = makeSurface({ metres: 2, paint(p, x, y) { const c = cloud(x, y), g = grit(x, y); p.color = [0.5, 0.49, 0.47].map(v => v + c * 0.12); p.height = c * 0.003 + g * 0.001; p.rough = 0.85; } });
  const wood = makeSurface({ metres: 1.2, paint(p, x, y) { const h = hair(x, y), c = cloud(x, y); p.color = [0.34, 0.24, 0.16].map(v => v + h * 0.08 + c * 0.06); p.height = h * 0.0003; p.rough = 0.45 + h * 0.2; } });
  const steel = makeSurface({ metres: 0.08, paint(p, x, y) { const h = hair(x, y); p.color = [0.77, 0.765, 0.75]; p.height = h * 0.000004; p.rough = 0.24 + h * 0.16; p.metal = 1; } });
  const brass = new THREE.MeshPhysicalMaterial({ color: '#d9b25f', metalness: 1, roughness: 0.3 });
  const add = (geo, mat, x, y, z, solid) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); if (solid) { o.updateMatrixWorld(); person.solid(o); } return o; };
  add(box(6, 0.2, 6, 0), plaster, 0, -0.1, 0);
  add(box(6, 0.2, 6, 0), plaster, 0, 2.9, 0);
  for (const s of [-1, 1]) { add(box(0.2, 3, 6, 0), plaster, s * 3.1, 1.4, 0, true); add(box(6, 3, 0.2, 0), plaster, 0, 1.4, s * 3.1, true); }
  add(box(1.6, 0.05, 0.8), wood, 0, 0.9, -1.2);
  for (const x of [-0.74, 0.74]) for (const z of [-1.54, -0.86]) add(box(0.06, 0.88, 0.06), wood, x, 0.44, z);
  person.solid({ min: [-0.8, 0, -1.6], max: [0.8, 0.93, -0.8] });
  add(turned([[0, 0], [0, 0.03], [0.1, 0.03], [0.1, 0]], { bevel: 0.003 }), steel, -0.3, 0.925, -1.2).rotation.x = -Math.PI / 2;
  add(new THREE.SphereGeometry(0.05, 48, 32), brass, 0.25, 0.975, -1.25);
  const lamp = new THREE.SpotLight('#ffeedd', 70, 0, 1.2, 1, 2);
  lamp.position.set(0.2, 2.7, -0.4); lamp.target.position.set(0, 0, -0.8);
  lamp.castShadow = true; lamp.userData.detail = 1;   // the largest shadow map of the chosen quality
  lamp.shadow.radius = 3.5; lamp.shadow.bias = -0.0002; lamp.shadow.normalBias = 0.012;
  scene.add(lamp, lamp.target);
  add(box(1.2, 0.03, 0.2), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#fff0dc', emissiveIntensity: 18 }), 0.2, 2.77, -0.4).castShadow = false;
  // A rod to hold, with a ring at its end to look over
  const rod = new THREE.Group(), part = (geo, mat, z = 0) => { const o = new THREE.Mesh(geo, mat); o.position.z = z; o.castShadow = true; rod.add(o); };
  part(turned([[-0.2, 0], [-0.2, 0.012], [0.05, 0.012], [0.05, 0]]), steel);
  part(turned([[0, 0.012], [0, 0.017], [0.012, 0.017], [0.012, 0.012]]), brass, -0.17);
  part(turned([[0, 0.012], [0, 0.017], [0.1, 0.017], [0.1, 0.012]]), steel, -0.05);
  stage.hold(rod, { sight: [0, 0.019, 0], relief: 0.36, length: 0.22 });
}
export function createRoomView(root) {
  let stage = null;
  return {
    show() {
      stage ??= createStage3d(root, {
        live: ['room'], away: 'room-away', person: { z: 0.4 }, data: { fps: 0 }, build,
        update(dt, s) { s.data.fps = s.loop.fps; }
      });
      stage.person.onStep = (foot, speed) => stage.play('step-stone', { vol: 0.2 + speed * 0.1, rate: foot ? 1 : 0.94 });
      stage.start().catch(console.error);
    },
    hide() { stage?.stop(); }
  };
}

// The hall where the logo of the studio is forged: a wall with a giant fan in front of a furnace, gears, pipes, lamps and a wet floor that mirrors it all
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { solid } from './letters.js';

const TAU = Math.PI * 2, FAN = [0, 4.9], HOLE = 5;
export const LAMPS = [0.3, 0.75, 1.2];   // when they switch on
function gear(radius, teeth, depth) {
  const s = new THREE.Shape(), step = TAU / teeth;
  for (let i = 0; i < teeth; i++) for (const [k, r] of [[0, radius], [0.28, radius], [0.38, radius * 0.86], [0.9, radius * 0.86]]) { const a = (i + k) * step, p = [Math.cos(a) * r, Math.sin(a) * r]; if (i || k) s.lineTo(...p); else s.moveTo(...p); }
  s.closePath();
  for (let i = 0; i < 5; i++) { const h = new THREE.Path(), a = i / 5 * TAU; h.absarc(Math.cos(a) * radius * 0.5, Math.sin(a) * radius * 0.5, radius * 0.19, 0, TAU, true); s.holes.push(h); }
  return solid(s, depth, 0.08);
}
const FLOOR = {
  name: 'WetFloor',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
  vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 at; void main() { vUv = textureMatrix * vec4(position, 1.0); at = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  // Tread plate: raised lozenges bend the mirror, and it blurs with the distance from what stands on it
  fragmentShader: `uniform vec3 color; uniform sampler2D tDiffuse; varying vec4 vUv; varying vec3 at;
    float lozenge(vec2 p) { vec2 c = floor(p); p = fract(p) - 0.5; if (mod(c.x + c.y, 2.0) > 0.5) p = p.yx; return 1.0 - smoothstep(0.04, 0.11, length(p * vec2(0.28, 1.0))); }
    void main() {
      vec2 p = at.xz * 2.4; float e = 0.05, h = lozenge(p), near = 1.0 - smoothstep(9.0, 22.0, length(at.xz));
      vec2 bend = vec2(lozenge(p + vec2(e, 0.0)) - h, lozenge(p + vec2(0.0, e)) - h) * 0.03 * near;
      vec2 uv = vUv.xy / vUv.w + bend; vec3 sum = vec3(0.0);
      for (int i = -3; i <= 3; i++) sum += texture2D(tDiffuse, uv + vec2(float(i) * 0.0012, float(i) * 0.0045)).rgb;
      float wet = 0.5 + 0.3 * sin(at.x * 0.7 + sin(at.z * 0.9) * 2.0);
      gl_FragColor = vec4(sum / 7.0 * wet * (0.35 + 0.65 * near) + vec3(0.012, 0.013, 0.015) * (1.0 + h * near), 1.0);
    }`
};
const glowing = (color, power) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });

// Returns { update(t) }
export function buildHall(scene, metal) {
  const add = (geometry, material, x = 0, y = 0, z = 0, to = scene) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.receiveShadow = true; to.add(m); return m; };
  const floor = new Reflector(new THREE.PlaneGeometry(70, 50), { textureWidth: 1024, textureHeight: 576, shader: FLOOR, multisample: 0 });
  floor.rotation.x = -Math.PI / 2; floor.position.z = 8; scene.add(floor);
  const wall = new THREE.Shape([[-30, 0], [30, 0], [30, 20], [-30, 20]].map(p => new THREE.Vector2(...p))), hole = new THREE.Path();
  hole.absarc(...FAN, HOLE, 0, TAU, true); wall.holes.push(hole);
  add(new THREE.ExtrudeGeometry(wall, { depth: 1.5, bevelEnabled: false, curveSegments: 48 }), metal.wall, 0, 0, -5.5);
  add(new THREE.TorusGeometry(HOLE + 0.15, 0.38, 12, 72), metal.iron, ...FAN, -3.9);
  const bolts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.17, 0.3, 6).rotateX(Math.PI / 2), metal.chrome, 24), m = new THREE.Matrix4();
  for (let i = 0; i < 24; i++) bolts.setMatrixAt(i, m.makeTranslation(Math.cos(i / 24 * TAU) * (HOLE + 0.85), FAN[1] + Math.sin(i / 24 * TAU) * (HOLE + 0.85), -3.95));
  scene.add(bolts);
  // The furnace behind the fan
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), fire = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, color] of [[0, '#ffe2a8'], [0.25, '#ff9a3c'], [0.6, '#d23c08'], [1, '#2a0800']]) fire.addColorStop(at, color);
  g.fillStyle = fire; g.fillRect(0, 0, 256, 256);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const furnace = add(new THREE.CircleGeometry(HOLE + 2.5, 48), new THREE.MeshBasicMaterial({ map, fog: false }), ...FAN, -9);
  const fan = new THREE.Group(); fan.position.set(...FAN, -6.4); scene.add(fan);
  add(new THREE.CylinderGeometry(0.95, 1.1, 0.9, 24).rotateX(Math.PI / 2), metal.iron, 0, 0, 0, fan);
  const blade = new THREE.Shape([[0.3, 0.6], [0.75, 2.4], [1.5, 4.75], [-0.5, 4.9], [-0.75, 2.4], [-0.35, 0.6]].map(p => new THREE.Vector2(...p))), blades = new THREE.ExtrudeGeometry(blade, { depth: 0.12, bevelEnabled: false }).rotateY(0.35);
  // Light between the blades, wider towards the camera
  const ray = new THREE.BufferGeometry(); ray.setAttribute('position', new THREE.Float32BufferAttribute([0.8, 1, 0, 2.6, 4, 0, 6, 9, 11, 1.8, 2.4, 11], 3)); ray.setAttribute('color', new THREE.Float32BufferAttribute([1, 0.45, 0.15, 1, 0.45, 0.15, 0, 0, 0, 0, 0, 0], 3)); ray.setIndex([0, 1, 2, 0, 2, 3]);
  const light = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  for (let i = 0; i < 6; i++) { add(blades, metal.iron, 0, 0, 0, fan).rotation.z = i / 6 * TAU; const r = add(ray, light, 0, 0, 0.5, fan); r.rotation.z = i / 6 * TAU; r.receiveShadow = false; }
  // Gears mesh with each other: their speeds go by their teeth
  const gears = [[-8.4, 3.1, 2.7, 18, 1, 0], [-11.9, 5.6, 1.8, 12, -1.5, 0.1], [8.6, 2.6, 2.3, 16, -1.1, 0], [10.7, 6.1, 2.4, 16, 1.1, 0.2], [-8.9, 7.8, 1.6, 11, -1.6, 0.1]].map(([x, y, r, teeth, speed, from]) => { const gearing = add(gear(r, teeth, 0.7), speed > 0 ? metal.iron : metal.copper, x, y, -3.7); gearing.castShadow = true; add(new THREE.CylinderGeometry(r * 0.17, r * 0.17, 1.1, 6).rotateX(Math.PI / 2), metal.chrome, 0, 0, 0.4, gearing); return { gearing, speed, from }; });
  for (const [x, r, material] of [[-6.9, 0.28, metal.copper], [-6.2, 0.18, metal.iron], [6.6, 0.34, metal.iron], [13.4, 0.5, metal.copper], [-14, 0.6, metal.iron]]) { add(new THREE.CylinderGeometry(r, r, 20, 16), material, x, 10, -3.3); for (const y of [1.6, 5.4, 9.2]) add(new THREE.CylinderGeometry(r * 1.35, r * 1.35, 0.35, 16), metal.chrome, x, y, -3.3); }
  // Lamps under a beam
  add(new THREE.BoxGeometry(34, 0.7, 0.9), metal.iron, 0, 11.6, -1);
  const lamps = [-7, 0, 7].map(x => { add(new THREE.CylinderGeometry(0.5, 0.95, 0.6, 20, 1, true), metal.iron, x, 11, -1); return add(new THREE.CylinderGeometry(0.75, 0.75, 0.1, 20), glowing('#fff0d0', 1), x, 10.75, -1); });
  // The frame that carries the logo
  for (const x of [-4.1, 4.1]) add(new THREE.BoxGeometry(0.4, 9, 0.4), metal.dark, x, 4.4, -0.5).castShadow = true;
  return {
    // Lamps flicker for a moment when they are switched on. Returns how light it is, 0 to 1
    update(t) {
      const on = LAMPS.map(at => t < at ? 0 : t < at + 0.16 ? (Math.floor(t * 40) % 2 ? 0.15 : 0.8) : 1);
      lamps.forEach((l, i) => l.material.color.set('#fff0d0').multiplyScalar(0.03 + on[[1, 0, 2][i]] * 7));
      const spin = t < 1.7 ? t * t * 0.35 + t * 0.4 : 1.69 + (t - 1.7) * 1.6;
      fan.rotation.z = -spin; furnace.material.color.setScalar(1.7 + Math.sin(t * 21) * 0.12 + Math.sin(t * 13) * 0.12);
      for (const { gearing, speed, from } of gears) gearing.rotation.z = from + speed * spin * 0.7;
      return on.reduce((s, v) => s + v, 0) / 3;
    }
  };
}

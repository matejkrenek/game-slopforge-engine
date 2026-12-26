// The intro of RATOS Games: a mouse, a cheese that falls on it, one bite too many. In the end it is the logo of the studio with the mouse on top.
// Everything is counted from the time alone, so any moment can be drawn. The sound `studio-mouse` (sounds.js) begins at 0 and is written to the same times
import * as THREE from 'three';
import { random } from '../../world/helpers.js';
import { CHEESE, COLORS, LETTERS, middleOf, shapeOf, thick } from './brand.js';
import { createMouse } from './mouse.js';
import { FIRE, FLIGHT, LANDS, LONG, T } from './times.js';

const WIDE = 1920, VIEW = 28, FRONT = 1.1, APEX = 3.5, HINGE = [0.14, 1.86], BITE = new THREE.Vector3(4.62, 3.02, 1.22), MIDDLE = 6.59;
const { sin, cos, exp, PI, max, min, abs } = Math;
const clamp = v => max(0, min(1, v)), ease = v => v * v * (3 - 2 * v), mix = (a, b, k) => a + (b - a) * k;
const EASES = { s: ease, in: v => v * v, out: v => 1 - (1 - v) ** 2, l: v => v, back: v => 1 + 2.7 * (v - 1) ** 3 + 1.7 * (v - 1) ** 2 };
// Values in time: [when, value, how it gets there]
function key(t, ...keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) { const [a, from] = keys[i - 1], [b, to, how = 's'] = keys[i], k = EASES[how]((t - a) / (b - a)); return Array.isArray(from) ? from.map((v, n) => mix(v, to[n], k)) : mix(from, to, k); }
  return keys.at(-1)[1];
}
// A spring hit at `at`: swings and calms down
const spring = (t, at, fast = 26, calm = 7) => t < at ? 0 : exp(-(t - at) * calm) * sin((t - at) * fast);
const during = (t, a, b, edge = 0.08) => ease(clamp((t - a) / edge)) * ease(clamp((b - t) / edge));

// --- The mouse. Where it is and what it does at t
function act(t) {
  const p = {}, run = 1 - ease(clamp((t - T.stop + 0.12) / 0.12));
  p.tail = sin(t * 5) * 0.6; p.nose = t * 34 * during(t, T.stop + 0.2, T.whistle + 0.1) + t * 40 * during(t, 4, T.hop);
  const blink = at => during(t, at, at + 0.15, 0.06);
  if (t < T.lift - 0.1) {
    // Runs in, stops, smells something, looks up
    p.x = key(t, [0, 8.6], [T.stop, 2.5, 'l'], [T.stop + 0.18, 2.3, 'out']); p.z = 0.35;
    p.yaw = key(t, [0, -1.25], [T.stop, -1.1], [T.stop + 0.28, 0.05, 'back']);
    const step = t * 34; p.y = run * abs(sin(step)) * 0.14; p.pitch = run * 0.22 - spring(t, T.stop, 20, 9) * 0.3;
    if (run > 0) { p.fl = [-0.2, run * max(0, sin(step)) * 0.3, 0.12 + run * cos(step) * 0.42]; p.fr = [0.2, run * max(0, -sin(step)) * 0.3, 0.12 - run * cos(step) * 0.42]; p.flp = -run * cos(step) * 0.5; p.frp = run * cos(step) * 0.5; }
    p.hl = [-0.46, 0.62 + run * 0.1, 0.3 - run * cos(step) * 0.3]; p.hrt = [0.46, 0.62 + run * 0.1, 0.3 + run * cos(step) * 0.3];
    const up = key(t, [T.up, 0], [T.up + 0.2, 1, 'back']), fear = key(t, [T.up + 0.2, 0], [T.up + 0.3, 1]);
    p.hp = key(t, [T.stop, 0], [T.stop + 0.3, -0.12], [T.whistle, -0.08], [T.up, 0]) - up * 0.42 + sin(t * 30) * 0.03 * during(t, T.stop + 0.25, T.whistle);
    p.hy = key(t, [T.stop + 0.25, 0], [T.stop + 0.4, -0.35], [T.stop + 0.55, 0.3], [T.whistle, 0]); p.lx = p.hy * 0.8; p.ly = up * 0.5 - fear * 0.1;
    p.smile = mix(0.8, -0.9, fear); p.open = key(t, [T.up, 0.02], [T.up + 0.15, 0.2], [T.up + 0.3, 0.16]); p.wide = mix(1, 0.8, fear);
    p.ear = fear * 0.9; p.eye = 1 + up * 0.1 + fear * 0.08; p.pupil = mix(1, 0.45, fear); p.lid = mix(0.1, -0.1, up) + blink(1.2) * 0.9; p.tilt = fear * 0.3;
    p.tall = 1 - spring(t, T.stop, 20, 9) * 0.12 + up * 0.05 - key(t, [T.up + 0.3, 0], [T.crash - 0.05, 0.16]);
    p.hl = p.hl.map((v, i) => mix(v, [-0.2, 1.02, 0.55][i], fear)); p.hrt = p.hrt.map((v, i) => mix(v, [0.2, 1.02, 0.55][i], fear)); p.x += fear * sin(t * 90) * 0.012;
    p.hidden = t > T.crash + 0.02;
  } else if (t < T.hop + 0.02) {
    // Looks out between both halves
    const out = key(t, [T.lift, 0], [T.lift + 0.2, 1, 'back']), dizzy = 1 - ease(clamp((t - T.aha + 0.35) / 0.25)), aha = key(t, [T.aha, 0], [T.aha + 0.14, 1, 'back']);
    p.x = 3.55; p.z = 0.32; p.y = mix(-0.55, 0.86, out); p.inside = true;
    p.hr = dizzy * sin(t * 9) * 0.13; p.hy = key(t, [4.0, 0], [4.12, -0.35], [T.aha - 0.02, -0.35], [T.aha + 0.12, 0]); p.hp = key(t, [4.0, -0.02], [4.12, 0.14], [T.aha, 0.14], [T.aha + 0.1, -0.05], [T.hop - 0.08, 0.12]);
    p.lx = dizzy * cos(t * 17) * 0.5 - during(t, 4.0, T.aha + 0.02) * 0.3; p.ly = dizzy * sin(t * 17) * 0.4 - during(t, 4.0, T.aha + 0.02) * 0.45;
    p.cross = dizzy; p.lid = mix(0.1, 0.38, dizzy) - aha * 0.2 + blink(4.0) * 0.8; p.lidR = -dizzy * 0.2; p.pupil = mix(mix(1, 0.7, dizzy), 1.25, aha); p.eye = 1 + aha * 0.1;
    p.smile = mix(-0.3, 1.1, aha); p.open = mix(0.04, 0.42, aha); p.wide = mix(0.8, 1.25, aha); p.ear = mix(1.12, 0.95, aha); p.earX = -0.3;
    p.tailUp = -1.2; p.fl = [-0.2, 0.1, -0.2]; p.fr = [0.2, 0.1, -0.2]; p.hl = [-0.62, 0.86, 0.86]; p.hrt = [0.62, 0.86, 0.86];
  } else if (t < T.jump + 0.05) {
    // Out and down beside the cheese, looks up at it
    const k = clamp((t - T.hop) / (T.down - T.hop)), low = key(t, [T.down + 0.12, 0], [T.jump - 0.05, 1], [T.jump + 0.05, -0.6]);
    p.x = mix(3.55, 6.15, k); p.y = mix(0.86, 0, k) + 4 * 2.1 * k * (1 - k); p.z = key(t, [T.hop, 0.32], [T.hop + 0.14, 1.75], [T.down, 1.0]); p.py = 0.9; p.y += 0.9; p.roll = -ease(k) * PI * 2;
    p.yaw = key(t, [T.down, 0], [T.down + 0.18, -0.85, 'back']); p.hp = key(t, [T.down, 0], [T.down + 0.2, -0.35]); p.hy = key(t, [T.down, 0], [T.down + 0.2, -0.25]); p.lx = -0.25; p.ly = 0.35;
    p.tall = 1 - spring(t, T.down, 22, 9) * 0.3 - low * 0.2; p.smile = 1; p.open = 0.3; p.pupil = 1.25; p.lid = -0.05; p.eye = 1.05;
    const air = during(t, T.hop, T.down); p.hl = [-0.55 - air * 0.15, 0.6 + air * 0.6 - low * 0.15, 0.3 - low * 0.4]; p.hrt = [0.55 + air * 0.15, 0.6 + air * 0.6 - low * 0.15, 0.3 - low * 0.4]; p.fl = [-0.24, air * 0.12, 0.14]; p.fr = [0.24, air * 0.12, 0.14];
  } else if (t < T.pop) {
    // Jumps, bites and hangs by its teeth
    const k = clamp((t - T.jump - 0.05) / (T.bite - T.jump - 0.05)), hang = t - T.bite, swing = hang > 0 ? spring(t, T.bite, 13, 1.6) * 0.3 : 0, tug = during(t, T.bite + 0.35, T.pop) * sin(t * 38) * 0.05;
    p.py = 1.5; p.pz = 0.8; const from = [5.4, 1.6, 1.6];
    p.x = mix(from[0], BITE.x, EASES.out(k)); p.y = mix(from[1], BITE.y, EASES.out(k)); p.z = mix(from[2], BITE.z, EASES.out(k)); p.yaw = mix(-0.85, -1.0, k);
    p.pitch = -0.12 * k - swing - tug; p.roll = key(t, [T.bite, 0.1], [T.bite + 0.3, -0.1]) + tug * 0.6;
    p.hp = -0.15 * k; p.open = mix(0.8, 0.12, clamp((t - T.bite + 0.05) / 0.06)); p.smile = 0.2; p.tall = 1 + 0.16 * during(t, T.jump, T.bite + 0.05) + clamp(hang / 0.4) * 0.07;
    const kick = clamp(hang * 5) * sin(t * 24); p.fl = [-0.2, -0.12 + max(0, kick) * 0.22, 0.12 + kick * 0.3]; p.fr = [0.2, -0.12 + max(0, -kick) * 0.22, 0.12 - kick * 0.3]; p.flp = p.frp = 0.5;
    p.hl = [-0.55, 0.75 + sin(t * 26) * 0.18, 0.35]; p.hrt = [0.55, 0.75 - sin(t * 26) * 0.18, 0.35];
    p.lid = key(t, [T.bite, 0], [T.bite + 0.05, 0.95], [T.bite + 0.25, 0.95], [T.bite + 0.35, -0.05]); p.lx = key(t, [T.bite + 0.35, 0], [T.bite + 0.5, 0.75]); p.ly = key(t, [T.bite + 0.35, 0], [T.bite + 0.5, -0.1], [T.bite + 0.7, -0.45]); p.pupil = hang > 0.3 ? 0.65 : 1; p.eye = 1.06; p.tailUp = 0.3;
  } else if (t < T.burp) {
    // Sits on the floor with a full mouth, chews, swallows, something moves in it
    const k = clamp((t - T.pop) / (T.sit - T.pop)), chew = during(t, T.sit + 0.12, T.gulp - 0.08, 0.1), c = sin((t - T.sit) * 21), gulp = during(t, T.gulp, T.gulp + 0.22, 0.09), full = key(t, [T.gulp + 0.12, 0], [T.gulp + 0.3, 0.5, 'back'], [T.full, 0.5], [T.burp - 0.08, 1.15]), inhale = key(t, [T.full + 0.1, 0], [T.burp - 0.06, 1]);
    p.x = mix(5.0, 6.35, k); p.y = mix(1.9, -0.1, k * k) + 0.4 * sin(k * PI); p.z = mix(1.05, 1.5, k); p.yaw = key(t, [T.pop, -1.0], [T.sit, 0.08], [T.full, 0.05], [T.burp - 0.05, 0.3]);
    p.pitch = key(t, [T.pop, -0.1], [T.sit, -0.1]); p.tall = 1 - spring(t, T.sit, 24, 8) * 0.28 + gulp * 0.1 + inhale * 0.08;
    p.fl = [-0.34, 0.1, 0.55]; p.fr = [0.34, 0.1, 0.55]; p.flp = p.frp = -1.1 - spring(t, T.sit, 24, 6) * 0.3;
    const stuffed = key(t, [T.pop, 0], [T.pop + 0.06, 1.1], [T.gulp, 0.95], [T.gulp + 0.1, 0]); p.cheek = stuffed + chew * c * 0.14 + inhale * 0.75; p.cheekR = -chew * c * 0.28;
    p.hy = chew * c * 0.05; p.hr = chew * c * 0.05 + key(t, [T.full, 0], [T.full + 0.15, 0.1], [T.burp - 0.15, 0]); p.hup = gulp * 0.06 + chew * abs(c) * 0.025; p.hp = key(t, [T.sit, 0.05], [T.gulp - 0.05, 0], [T.gulp + 0.08, -0.22], [T.gulp + 0.3, 0.12], [T.full + 0.12, 0.12], [T.burp - 0.1, -0.4]);
    p.open = chew * 0.035 * (1 + c); p.smile = key(t, [T.sit, 0.5], [T.gulp, 0.7], [T.full, 0.7], [T.full + 0.08, -0.7]); p.wide = mix(0.75, 0.5, inhale);
    p.lid = mix(0.05, 0.56, chew) + gulp * 0.9 - key(t, [T.full, 0], [T.full + 0.07, 0.25]) + inhale * 0.3; p.low = chew * 0.55; p.pupil = key(t, [T.full, 1.1], [T.full + 0.07, 0.5]); p.eye = 1 + key(t, [T.full, 0], [T.full + 0.07, 0.12]);
    p.lx = key(t, [T.gulp + 0.25, 0], [T.gulp + 0.35, 0]); p.ly = key(t, [T.full + 0.02, 0], [T.full + 0.1, -0.5], [T.burp - 0.2, -0.3], [T.burp - 0.1, 0.1]); p.tilt = key(t, [T.full, 0], [T.full + 0.1, 0.35]); p.ear = key(t, [T.full, 0], [T.full + 0.1, 0.55]);
    p.belly = full + during(t, T.gulp + 0.3, T.burp) * sin(t * 45) * 0.07; const b = during(t, T.full - 0.05, T.burp + 0.1, 0.12); p.hl = [mix(-0.5, -0.34, b), mix(0.42, 0.55, b), mix(0.3, 0.72, b)]; p.hrt = [mix(0.5, 0.34, b), mix(0.42, 0.55, b), mix(0.3, 0.72, b)];
  } else if (t < T.top) {
    // The burp throws it through the air like a balloon
    const k = clamp((t - T.away) / (T.top - T.away)), loud = during(t, T.burp, T.top - 0.2, 0.06), air = during(t, T.away, T.top, 0.1); [p.x, p.y, p.z] = balloon(k); p.py = 0.8; p.y += 0.8;
    p.yaw = key(k, [0, 0.3], [0.35, 0.9], [0.75, 0.3], [1, 0]); p.roll = key(k, [0, 0], [0.25, 0.75], [1, PI * 4, 'out']); p.hp = -0.3 * loud;
    p.belly = key(t, [T.burp, 1.15], [T.top - 0.1, 0]) + sin(t * 70) * 0.06 * loud; p.tall = 1 + 0.12 * loud - spring(t, T.burp, 30, 9) * 0.15; p.open = loud * (1.2 + sin(t * 95) * 0.08); p.wide = 1.9; p.cheek = (1 - air) * 0.4; p.smile = 0; p.lid = key(t, [T.burp, 0.35], [T.burp + 0.06, 1], [T.top - 0.3, 1], [T.top - 0.2, -0.05]); p.ear = 0.5; p.earX = -air * 0.4;
    const flap = sin(t * 60) * 0.12 * air; p.hl = [-0.72, 0.8 + flap, 0.1]; p.hrt = [0.72, 0.8 - flap, 0.1]; p.fl = [-0.33, 0.08, 0.45 + flap]; p.fr = [0.33, 0.08, 0.45 - flap]; p.flp = p.frp = -0.4;
  } else {
    // On top of the logo. Oops
    const oops = key(t, [T.oops, 0], [T.oops + 0.13, 1, 'back'], [T.oops + 0.95, 1], [T.oops + 1.12, 0]), hic = during(t, T.oops - 0.04, T.oops + 0.14, 0.05), glad = key(t, [T.oops + 0.95, 0], [T.oops + 1.12, 1]);
    p.x = APEX; p.y = 3.62; p.z = 0.6; p.tall = 1 - spring(t, T.top, 22, 7) * 0.26 + hic * 0.12; p.hup = hic * 0.07;
    const legs = sin(t * 5.5) * 0.14 * clamp((t - T.oops - 0.9) * 4); p.fl = [-0.27, -0.12, 0.62 + legs]; p.fr = [0.27, -0.12, 0.62 - legs]; p.flp = -0.35 - legs; p.frp = -0.35 + legs;
    p.hl = [-0.46, 0.2, 0.42]; p.hrt = [mix(0.46, 0.05, oops), mix(0.2, 1.06, oops), mix(0.42, 0.84, oops)];
    p.lid = key(t, [T.top, 0.62], [T.oops - 0.1, 0.05]) - oops * 0.12 + blink(T.oops + 0.35) * 0.95 + blink(T.oops + 0.6) * 0.95; p.lidR = during(t, T.oops + 1.25, T.oops + 1.55, 0.07) * 0.9; p.low = p.lidR * 0.6; p.eye = 1 + oops * 0.1; p.pupil = mix(1.05, 0.75, oops); p.tilt = oops * 0.3;
    p.lx = key(t, [T.oops + 0.4, 0], [T.oops + 0.5, 0.45], [T.oops + 0.8, 0.45], [T.oops + 0.95, 0]); p.hy = p.lx * 0.4; p.hr = glad * 0.13; p.ear = oops * 0.8; p.cheek = glad * 0.25;
    p.smile = mix(0.1, 1.1, glad); p.open = hic * 0.25 + glad * 0.28; p.wide = mix(0.6, 1.2, glad); p.tailUp = 0.25;
  }
  return p;
}
const WAY = new THREE.CatmullRomCurve3([[6.35, -0.1, 1.5], [7.3, 1.1, 2.2], [8.6, 2.9, 2.2], [6.8, 4.1, 2.4], [3.6, 3.6, 2.6], [2.4, 4.6, 1.6], [APEX, 3.62, 0.6]].map(p => new THREE.Vector3(...p))), at3 = new THREE.Vector3();
const balloon = k => WAY.getPoint(clamp(k), at3).toArray();

// When, where the camera is, what it looks at
const CAMERA = [
  [0, 3.6, 1.7, 9.5, 3.2, 1.25, 0], [T.stop, 2.7, 1.5, 8, 2.5, 1.25, 0], [T.whistle, 2.6, 1.4, 7, 2.4, 1.35, 0], [T.up + 0.1, 2.5, 1.1, 7.4, 2.4, 1.7, 0], [T.crash, 2.6, 1.8, 11.5, 2.6, 2, 0], [T.knock[0], 2.8, 2, 11, 2.7, 2, 0],
  [T.lift + 0.1, 3.4, 2.4, 8.4, 3.2, 2.2, 0], [T.aha + 0.1, 3.5, 2.5, 7.4, 3.4, 2.3, 0], [T.down, 5.2, 2.2, 11, 4.9, 1.9, 0], [T.bite, 5.3, 2.5, 10, 4.8, 2.3, 0], [T.pop - 0.1, 5.3, 2.4, 9, 4.9, 2.2, 0], [T.sit, 6, 1.6, 9, 5.9, 1.4, 0], [T.gulp, 6.1, 1.5, 7.4, 6.1, 1.25, 0], [T.burp - 0.1, 6.2, 1.4, 6.9, 6.3, 1.3, 0],
  [T.away - 0.02, 6.4, 1.4, 7.2, 6.5, 1.4, 0], [T.away + 0.35, MIDDLE, 2.4, 17.5, MIDDLE, 2.8, 0], [T.top, MIDDLE, 2.7, 18.2, MIDDLE, 2.8, 0], [LONG, MIDDLE, 2.8, 17, MIDDLE, 2.8, 0]
];
const NEAR = t => 1 - ease(clamp((t - T.away) / 0.35));   // 1 = a scene around the mouse, 0 = the whole logo, which must fit also a narrow picture

export function createScene() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(VIEW, 16 / 9, 0.5, 120);
  renderer.debug.checkShaderErrors = false;   // asking about them makes the whole page wait for the graphics card
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;

  // A studio with soft lamps, only for reflections and the light from all sides
  { const room = new THREE.Scene(), box = new THREE.BoxGeometry(), wall = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.MeshBasicMaterial({ color: '#2b8f9c', side: THREE.BackSide })); room.add(wall);
    for (const [x, y, z, w, h, d, color, power] of [[0, 13, 2, 12, 0.5, 9, '#fff4e4', 7], [-13, 6, 6, 0.5, 9, 7, '#ffe9cc', 6], [13, 5, 3, 0.5, 8, 5, '#cdeeff', 3.5], [0, 3, 17, 10, 4, 0.5, '#ffffff', 1.6]]) { const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) })); m.position.set(x, y, z); m.scale.set(w, h, d); room.add(m); }
    const maker = new THREE.PMREMGenerator(renderer); scene.environment = maker.fromScene(room, 0.03).texture; maker.dispose(); room.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); }
  scene.environmentIntensity = 0.6;

  const add = (geometry, material, to = scene, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
  // The floor turns into the wall without an edge
  { const line = [[140, 0], [0, 0], [-7, 0]]; for (let i = 1; i <= 16; i++) { const a = i / 16 * PI / 2; line.push([-7 - sin(a) * 9, 9 - cos(a) * 9]); } line.push([-16, 60]);
    const g = new THREE.PlaneGeometry(1, 1, 1, line.length - 1), p = g.attributes.position; line.forEach(([z, y], i) => { p.setXYZ(i * 2, 90, y, z); p.setXYZ(i * 2 + 1, -76, y, z); }); g.computeVertexNormals();
    add(g, new THREE.MeshStandardMaterial({ color: '#137c8b', roughness: 0.82, envMapIntensity: 0.55 })).castShadow = false; }
  const sun = new THREE.DirectionalLight('#fff0da', 2.2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 9, bottom: -5, near: 1, far: 50 });
  sun.position.set(MIDDLE - 7, 14, 13); sun.target.position.set(MIDDLE - 0.6, 1, 0);
  const rim = new THREE.DirectionalLight('#a8ecff', 2.2); rim.position.set(MIDDLE + 8, 7, -9); rim.target.position.set(MIDDLE, 1, 0);
  const pool = new THREE.SpotLight('#ffe2b8', 260, 40, 0.5, 1, 1.5); pool.position.set(2.5, 15, 7); scene.add(sun, sun.target, rim, rim.target, pool, pool.target);

  // --- The cheese: its bottom, the top half on a hinge, before and after the bite
  const rnd = random('mouse'), pores = (() => { const c = document.createElement('canvas'), n = 512; c.width = c.height = n; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, n, n); for (let i = 0; i < 260; i++) { const x = rnd() * n, y = rnd() * n, r = 1.2 + rnd() ** 4 * 7; for (const [dx, dy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]]) { const q = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r); q.addColorStop(0, '#000a'); q.addColorStop(1, '#0000'); g.fillStyle = q; g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2); } } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.3, 0.3); return t; })();
  const cheeseSkin = new THREE.MeshPhysicalMaterial({ color: '#f8a300', roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.4, bumpMap: pores, bumpScale: 1.2, emissive: '#ff7a00', emissiveIntensity: 0.1 }), deep = new THREE.MeshStandardMaterial({ color: '#b86a00', roughness: 0.7, emissive: '#ff6a00', emissiveIntensity: 0.05 });
  const cheese = new THREE.Group(), lid = new THREE.Group(), depth = FRONT * 2; scene.add(cheese); cheese.add(lid); lid.position.set(...HINGE, 0);
  add(thick(shapeOf([CHEESE.base, ...CHEESE.buttons]), depth, 0.05), cheeseSkin, cheese);
  add(new THREE.BoxGeometry(4.7, 1.4, 1.6), deep, cheese, 2.5, 0.85, -0.12);
  const wedge = outline => add(thick(shapeOf([outline, CHEESE.hole], ...HINGE), depth, 0.06), cheeseSkin, lid), whole = wedge(CHEESE.whole), bitten = wedge(CHEESE.bitten);
  const plug = middleOf(CHEESE.hole); add(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 32).rotateX(PI / 2), deep, lid, plug.x - HINGE[0], plug.y - HINGE[1], -0.12);

  const solid = []; cheese.traverse(o => { if (o.isMesh) solid.push(o); });

  // --- Letters
  const letterSkin = new THREE.MeshPhysicalMaterial({ color: COLORS.white, roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.15 });
  const letters = LETTERS.map(([, ...paths], i) => { const { x, y, h } = middleOf(paths[0]), m = add(thick(shapeOf(paths, x, y - h / 2), 0.75, 0.09), letterSkin); return { m, x, y: y - h / 2, h, z: 0.65, i }; });

  const mouse = createMouse(); scene.add(mouse.root);
  // What is left of it under the cheese
  const pink = new THREE.MeshPhysicalMaterial({ color: '#f0929a', roughness: 0.5 }), rest = new THREE.Group(); scene.add(rest);
  const tailAt = [0, 1, 2, 3].map(() => new THREE.Vector3()); let tail = null;
  const toes = [-1, 1].map(side => { const foot = new THREE.Group(); foot.position.set(2.45 + side * 0.36, 0.1, FRONT - 0.05); rest.add(foot); add(new THREE.SphereGeometry(1, 24, 18), pink, foot, 0, 0.02, 0.12).scale.set(0.14, 0.09, 0.26); for (const i of [-1, 0, 1]) add(new THREE.SphereGeometry(0.065, 16, 12), pink, foot, i * 0.085, 0.01, 0.36 - abs(i) * 0.03); return { foot, side }; });

  // --- Soft shadows that touch, dust, crumbs, stars, what comes out of the mouth
  const puff = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (let i = 0; i <= 10; i++) r.addColorStop(i / 10, `rgba(255,255,255,${(cos(i / 10 * PI) + 1) / 2})`); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const blot = order => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: puff, color: '#03262e', transparent: true, depthWrite: false, toneMapped: false })); m.renderOrder = order; m.position.y = 0.012 * order; scene.add(m); return m; };
  const under = blot(1), below = blot(2), row = blot(3);
  const dusty = new THREE.MeshStandardMaterial({ color: '#e9f6f4', roughness: 1 }), ballGeometry = new THREE.SphereGeometry(1, 18, 14);
  const swarm = (list, geometry, material) => { const m = new THREE.InstancedMesh(geometry, material, list.length); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; scene.add(m); return { m, list }; };
  const dust = swarm([
    ...Array.from({ length: 54 }, (_, i) => { const side = i % 2 ? 1 : -1, w = rnd(); return { at: T.crash, x: 2.5 + side * 2.3, z: rnd() * 2 - 0.9, vx: side * (0.3 + w * 2), vz: rnd() - 0.3, vy: (1 - w) * rnd() * 0.9, size: 0.2 + (1 - w) * 0.3, long: 0.32 + rnd() * 0.25 }; }),
    ...Array.from({ length: 9 }, () => ({ at: T.sit, x: 6.35 + rnd() - 0.5, z: 1.6, vx: (rnd() - 0.5) * 3, vz: rnd(), size: 0.12 + rnd() * 0.1, long: 0.4 })),
    ...Array.from({ length: 12 }, (_, i) => ({ at: 0.08 + i * 0.065, x: 8 - i * 0.5, z: 0.3, vx: 0.6, vz: 0.1, size: 0.09 + rnd() * 0.07, long: 0.35 })),
    ...LETTERS.flatMap((_, i) => i < 5 ? [] : [-1, 1].map(side => ({ at: LANDS[i], x: letters[i].x + side * 0.5, z: 1, vx: side, vz: 0.5, size: 0.13, long: 0.35 })))
  ], ballGeometry, dusty);
  const crumb = (at, x, y, z, n, power) => Array.from({ length: n }, () => ({ at, x, y, z, vx: (rnd() - 0.3) * power, vy: 1 + rnd() * power, vz: (rnd() - 0.2) * power, size: 0.03 + rnd() * 0.06, spin: rnd() * 9 }));
  const crumbs = swarm([...crumb(T.bite, 4.4, 3.1, 0.6, 10, 2.4), ...crumb(T.pop, 4.4, 3.1, 0.6, 16, 3.2), ...[0, 1, 2, 3].flatMap(i => crumb(T.sit + 0.2 + i * 0.19, 6.35, 0.9, 2.2, 3, 1.6))], new THREE.IcosahedronGeometry(1, 1), cheeseSkin);
  const starShape = new THREE.Shape(Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 0.5 : 1, a = i * PI / 5 + PI / 2; return new THREE.Vector2(cos(a) * r, sin(a) * r); })), starGeometry = new THREE.ExtrudeGeometry(starShape, { depth: 0.3, bevelSize: 0.16, bevelThickness: 0.16, bevelSegments: 4 }).translate(0, 0, -0.15);
  const stars = Array.from({ length: 4 }, (_, i) => ({ m: add(starGeometry, new THREE.MeshPhysicalMaterial({ color: '#ffd93b', roughness: 0.3, clearcoat: 1, emissive: '#ffb000', emissiveIntensity: 0.35 })), i }));
  const breath = Array.from({ length: 18 }, (_, i) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: '#c9e88a', transparent: true, depthWrite: false })); scene.add(m); const at = T.burp + 0.03 + i * 0.038; return { m, at, dx: rnd() - 0.2, dy: rnd() - 0.4, size: 0.7 + rnd() * 0.8 }; });

  // Where its mouth is while it burps
  const mouthAt = (t, out) => { const k = clamp((t - T.away) / (T.top - T.away)); out.set(...balloon(k)); out.x += 0.55; out.y += 1.25; out.z += 0.6; return out; };
  const it = new THREE.Object3D(), start = new THREE.Vector3(), ahead = new THREE.Vector3(), mouthFrom = letters.map(l => mouthAt(LANDS[l.i] - FLIGHT, new THREE.Vector3()));
  const place = t => { const p = act(t); return [p.x, p.y, p.z]; };

  function pose(t) {
    // The mouse. Its ears are late when it moves, unless it has just been cut to another place
    const p = act(t), a = place(t - 0.035), b = place(t - 0.085), jump = abs(p.x - b[0]) + abs(p.y - b[1]) > 1.6 && t < T.burp, vx = jump ? 0 : (a[0] - b[0]) / 0.05, vy = jump ? 0 : (a[1] - b[1]) / 0.05, face = p.yaw ?? 0;
    p.earX = (p.earX ?? 0) + max(-0.6, min(0.6, vy * 0.05 - vx * sin(face) * 0.045)); p.earY = max(-0.5, min(0.5, vy * 0.03));
    mouse.root.visible = !p.hidden;
    mouse.pose(p); mouse.eyes(p.cross ?? 0, t);

    // The cheese falls, squashes, its lid jumps
    const fall = clamp((t - T.whistle) / (T.crash - T.whistle)), drop = (1 - fall ** 2.6) * 26, hit = spring(t, T.crash, 24, 7), knock = T.knock.reduce((s, at) => s + spring(t, at, 40, 14), 0), sat = spring(t, T.top, 24, 7), tug = during(t, T.bite, T.pop) * sin(t * 38), torn = spring(t, T.pop, 26, 7);
    cheese.visible = t > T.whistle; for (const m of solid) m.castShadow = drop < 1.5; cheese.position.y = drop; const tall = 1 + (t < T.crash ? min(0.14, fall * 0.14) : -hit * 0.22 - sat * 0.07); cheese.scale.set(1 / Math.sqrt(tall), tall, 1 / Math.sqrt(tall)); cheese.position.x = 2.5 * (1 - 1 / Math.sqrt(tall)) + tug * 0.012;
    cheese.rotation.z = -torn * 0.02 + knock * 0.012;
    lid.rotation.z = max(0, spring(t, T.crash + 0.04, 20, 6) * 0.2) + abs(knock) * 0.09 + key(t, [T.lift, 0], [T.lift + 0.2, 0.36, 'back'], [T.aha, 0.35], [T.aha + 0.12, 0.38], [T.hop + 0.1, 0.4], [T.hop + 0.3, 0, 'in']) + max(0, spring(t, T.hop + 0.3, 30, 9)) * 0.08 + max(0, -torn) * 0.05 + max(0, spring(t, T.top + 0.03, 22, 7)) * 0.04;
    whole.visible = t < T.pop; bitten.visible = !whole.visible;

    // Toes and the tail look out from below
    rest.visible = t > T.crash && t < T.lift; if (tail) { rest.remove(tail); tail.geometry.dispose(); tail = null; }
    if (rest.visible) {
      const twitch = spring(t, T.crash + 0.32, 30, 7) + T.knock.reduce((s, at) => s + spring(t, at - 0.06, 34, 10), 0);
      for (const { foot, side } of toes) foot.rotation.set(-0.25 - max(0, twitch * side) * 0.7 - abs(hit) * 0.5, side * 0.35, 0);
      [[4.7, 0.06, 0.8], [5.4, 0.07, 1.25], [6, 0.07 + abs(twitch) * 0.2, 1.05], [6.6, 0.07 + max(0, twitch) * 0.7, 1.5]].forEach((v, i) => tailAt[i].set(...v));
      tail = add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tailAt), 24, 0.05, 10), pink, rest);
    }

    // Letters fly out of the mouth, first at the viewer, then home
    letters.forEach(l => {
      const k = (t - LANDS[l.i] + FLIGHT) / FLIGHT, { m } = l; m.visible = k > 0; if (!m.visible) return;
      const from = mouthFrom[l.i], u = clamp(k), lands = LANDS[l.i], bounce = spring(t, lands, 25, 8), wave = spring(t, T.top + 0.04 + l.x * 0.012, 24, 8);
      const midX = (from.x + l.x) / 2 + 0.6, midY = max(from.y, l.y) + 1.8, midZ = 5.2, q = 1 - u;
      m.position.set(q * q * from.x + 2 * q * u * midX + u * u * l.x, q * q * from.y + 2 * q * u * midY + u * u * l.y + max(0, wave) * 0.14, q * q * from.z + 2 * q * u * midZ + u * u * l.z);
      const size = mix(0.12, 1, EASES.out(u)), high = 1 - bounce * 0.24; m.scale.set(size / Math.sqrt(high), size * high, size);
      m.rotation.set((1 - EASES.out(u)) * -4, (1 - u) ** 2 * 5, (1 - u) * 3 * (l.i % 2 ? 1 : -1) + bounce * 0.05);
    });

    // Shadows where things touch
    const g = under.material, high = p.y - (p.py ?? 0); under.position.x = 2.5; under.scale.set(mix(3, 7.4, fall), 1, mix(1.6, 4.6, fall)); g.opacity = t < T.whistle ? 0 : t < T.crash ? fall * 0.75 : 0.85;
    below.position.set(p.x, below.position.y, p.z + 0.1); below.scale.set(1.9, 1, 1.6); below.material.opacity = p.hidden || p.inside || t > T.top ? 0 : 0.75 * clamp(1 - high / 2.2);
    row.position.set(9.35, row.position.y, 0.6); row.scale.set(10.5, 1, 2.6); row.material.opacity = 0.7 * ease(clamp((t - LANDS[9]) / 0.7));

    dust.list.forEach((d, i) => { const u = (t - d.at) / d.long, on = u > 0 && u < 1, far = 1 - (1 - clamp(u)) ** 3; it.position.set(d.x + d.vx * far, 0.08 + d.size * 0.5 + far * (0.2 + (d.vy ?? 0)), d.z + d.vz * far); it.rotation.set(0, 0, 0); it.scale.setScalar(on ? d.size * sin(PI * clamp(u) ** 0.45) : 0); it.updateMatrix(); dust.m.setMatrixAt(i, it.matrix); });
    crumbs.list.forEach((c, i) => { const u = t - c.at, hitAt = (c.vy + Math.sqrt(c.vy * c.vy + 26 * c.y)) / 13, w = min(u, hitAt); it.position.set(c.x + c.vx * w, max(c.size * 0.6, c.y + c.vy * w - 6.5 * w * w), c.z + c.vz * w); it.rotation.set(c.spin * w, c.spin, 0); it.scale.setScalar(u > 0 ? c.size * clamp((T.burp + 0.5 - t) * 4) : 0); it.updateMatrix(); crumbs.m.setMatrixAt(i, it.matrix); });
    dust.m.instanceMatrix.needsUpdate = crumbs.m.instanceMatrix.needsUpdate = true;
    const seen = during(t, T.lift + 0.12, T.aha - 0.1, 0.15); for (const s of stars) { const c = t * 5 + s.i * PI / 2; s.m.visible = seen > 0; s.m.position.set(3.4 + cos(c) * 1.05, 4.35 + sin(c * 2) * 0.08, 0.5 + sin(c) * 0.7); s.m.scale.setScalar(0.15 * seen); s.m.rotation.set(0, t * 6, 0.2); }
    for (const s of breath) { const u = (t - s.at) / 0.6; s.m.visible = u > 0 && u < 1; if (!s.m.visible) continue; mouthAt(s.at, start); s.m.position.set(start.x + (0.9 + s.dx) * u * 1.6, start.y + s.dy * u, start.z + 0.4 + u); s.m.scale.setScalar(s.size * (0.4 + u * 1.8)); s.m.material.opacity = 0.42 * (1 - u); }

    // The camera
    const aspect = camera.aspect, near = NEAR(t), farther = mix(max(1, 1.72 / aspect), max(1, 1.15 / aspect), near), v = [1, 2, 3, 4, 5, 6].map(i => along(CAMERA, t, i));
    const shake = (t > T.crash ? 0.3 * exp(-(t - T.crash) * 7) : 0) + during(t, T.burp, T.burp + 0.85) * 0.05 + (t > T.top ? 0.06 * exp(-(t - T.top) * 8) : 0);
    camera.position.set(v[0] + sin(t * 97) * shake, v[1] + cos(t * 83) * shake, v[2] * farther); ahead.set(v[3], v[4] + sin(t * 71) * shake * 0.5, v[5]); camera.lookAt(ahead);
    pool.position.x = pool.target.position.x = mix(v[3], MIDDLE, 1 - near); pool.intensity = mix(200, 260, near);
  }
  let drawn = '', closed = false;
  const render = (t, w, h) => {
    const k = min(1, WIDE / w), cw = max(2, Math.round(w * k)), ch = max(2, Math.round(h * k)), { domElement } = renderer;
    if (domElement.width !== cw || domElement.height !== ch) { renderer.setPixelRatio(1); renderer.setSize(cw, ch, false); camera.aspect = cw / ch; camera.updateProjectionMatrix(); }
    const now = [t, cw, ch].join();
    if (now !== drawn) { drawn = now; pose(t); renderer.render(scene, camera); }
    return domElement;
  };
  // Shaders are compiled while the page goes on, then the busiest moments are drawn once, so that nothing is late when it starts
  async function warmUp() {
    pose(T.burp + 0.4);
    await renderer.compileAsync(scene, camera);
    for (const t of [1, T.crash + 0.1, T.pop + 0.05, T.burp + 0.4]) { await new Promise(done => setTimeout(done, 30)); if (closed) return; render(t, 64, 36); }
  }
  return {
    ready: warmUp().catch(e => console.error('Logo', e)),
    // Draws the moment t in the size of w x h and returns the canvas
    render,
    close() {
      closed = true;
      scene.traverse(o => { o.geometry?.dispose(); o.dispose?.(); for (const m of [o.material].flat()) { if (!m) continue; for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); } });
      renderer.dispose(); renderer.forceContextLoss();
    }
  };
}
// A smooth way through the points, without going past them
function along(keys, t, i) {
  let n = 0; while (n < keys.length - 2 && t > keys[n + 1][0]) n++;
  const step = k => (keys[k + 1][i] - keys[k][i]) / (keys[k + 1][0] - keys[k][0]), slope = k => { if (k <= 0 || k >= keys.length - 1) return 0; const a = step(k - 1), b = step(k); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const [a, b] = [keys[n], keys[n + 1]], d = b[0] - a[0], u = clamp((t - a[0]) / d), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a[i] + (u3 - 2 * u2 + u) * d * slope(n) + (3 * u2 - 2 * u3) * b[i] + (u3 - u2) * d * slope(n + 1);
}

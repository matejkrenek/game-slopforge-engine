// Metals of the logo of the studio: worn surfaces painted by a program, and the room that is reflected in them
import * as THREE from 'three';
import { random } from '../world/helpers.js';

const HOT = '#ff4b12', EMBER = '#ff3606';   // paint, glowing steel
const SIZE = 512;
function paint(draw, { color = false, repeat = 1 } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = SIZE;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const fill = (g, c) => { g.fillStyle = c; g.fillRect(0, 0, SIZE, SIZE); };
function spots(g, rnd, n, r, color) { for (let i = 0; i < n; i++) { const x = rnd() * SIZE, y = rnd() * SIZE, s = r * (0.3 + rnd()), c = g.createRadialGradient(x, y, 0, x, y, s); c.addColorStop(0, color); c.addColorStop(1, 'transparent'); g.fillStyle = c; g.fillRect(x - s, y - s, s * 2, s * 2); } }
function scratches(g, rnd, n, long, color) { g.strokeStyle = color; for (let i = 0; i < n; i++) { const x = rnd() * SIZE, y = rnd() * SIZE, a = (rnd() - 0.5) * 0.7 + (rnd() < 0.25 ? 1.2 : 0), l = long * rnd(); g.lineWidth = 0.4 + rnd() * 1.1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } }

export function metals() {
  const color = paint(g => { const rnd = random('steel colour'); fill(g, '#c9ced2'); spots(g, rnd, 26, 90, '#7d848a55'); spots(g, rnd, 14, 34, '#8a4a2455'); scratches(g, rnd, 130, 120, '#f4f7f955'); scratches(g, rnd, 50, 60, '#3a404455'); }, { color: true, repeat: 0.22 });
  const rough = paint(g => { const rnd = random('steel rough'); fill(g, '#4a4a4a'); spots(g, rnd, 40, 80, '#8c8c8c66'); spots(g, rnd, 14, 34, '#e0e0e088'); scratches(g, rnd, 220, 140, '#a8a8a866'); }, { repeat: 0.22 });
  const bump = paint(g => { const rnd = random('steel bump'); fill(g, '#808080'); spots(g, rnd, 26, 44, '#5a5a5a77'); scratches(g, rnd, 70, 130, '#40404088'); }, { repeat: 0.22 });
  const PANEL = 128, wall = (line, bolt, back) => g => {
    fill(g, back); const rnd = random('wall');
    for (let y = 0; y < SIZE; y += PANEL) for (let x = 0; x < SIZE; x += PANEL * 2) {
      const at = x + (y / PANEL % 2) * PANEL;
      for (const from of [at, at - SIZE]) { g.strokeStyle = line; g.lineWidth = 5; g.strokeRect(from, y, PANEL * 2, PANEL); g.fillStyle = bolt; for (const [p, q] of [[14, 14], [PANEL * 2 - 14, 14], [14, PANEL - 14], [PANEL * 2 - 14, PANEL - 14]]) { g.beginPath(); g.arc(from + p, y + q, 5, 0, 7); g.fill(); } }
    }
    return rnd;
  };
  const wallColor = paint(g => { const rnd = wall('#15171a', '#7a7d80', '#4a4f54')(g); spots(g, rnd, 40, 80, '#6b341877'); g.fillStyle = '#5c2c1433'; for (let i = 0; i < 40; i++) g.fillRect(rnd() * SIZE, rnd() * SIZE, 2 + rnd() * 6, 30 + rnd() * 120); scratches(g, rnd, 60, 90, '#9aa0a544'); }, { color: true, repeat: 0.12 });
  const wallBump = paint(wall('#000000', '#ffffff', '#808080'), { repeat: 0.12 });
  const stripes = paint(g => { fill(g, '#ff6a14'); g.fillStyle = '#121315'; for (let x = -SIZE; x < SIZE * 2; x += SIZE / 2) { g.beginPath(); g.moveTo(x, SIZE); g.lineTo(x + SIZE / 4, SIZE); g.lineTo(x + SIZE * 0.75, 0); g.lineTo(x + SIZE / 2, 0); g.fill(); } const rnd = random('stripes'); scratches(g, rnd, 90, 90, '#c9ced288'); spots(g, rnd, 20, 60, '#00000055'); }, { color: true, repeat: 0.8 });
  const make = o => new THREE.MeshStandardMaterial({ metalness: 1, ...o });
  return {
    // The faces of letters are made for each row, because each glows by itself
    face: () => make({ map: color, roughnessMap: rough, roughness: 0.55, bumpMap: bump, bumpScale: 1, emissive: EMBER, emissiveIntensity: 0 }),
    edge: () => make({ color: '#eef3f6', roughness: 0.1, emissive: EMBER, emissiveIntensity: 0 }),
    chrome: make({ color: '#e8edf0', roughness: 0.14 }),
    iron: make({ envMapIntensity: 0.55, color: '#5a6066', map: color, roughnessMap: rough, roughness: 1.3, bumpMap: bump, bumpScale: 3 }),
    copper: make({ envMapIntensity: 0.6, color: '#c0683a', roughnessMap: rough, roughness: 0.9 }),
    wall: make({ map: wallColor, bumpMap: wallBump, bumpScale: 6, roughness: 0.62, metalness: 0.85, envMapIntensity: 0.3 }),
    paint: make({ color: HOT, metalness: 0.55, roughnessMap: rough, roughness: 0.8, bumpMap: bump, bumpScale: 2 }),
    stripes: make({ map: stripes, metalness: 0.55, roughness: 0.4 }),
    dark: make({ color: '#15181b', roughness: 0.3 })
  };
}
// Chrome as it was drawn on old boxes: a bright sky, a dark line of the horizon, hot ground under it, and lamps that run over the edges
export function reflections(renderer) {
  const room = new THREE.Scene(), c = document.createElement('canvas'); c.width = 16; c.height = 256;
  const g = c.getContext('2d'), sky = g.createLinearGradient(0, 0, 0, 256);
  for (const [at, color] of [[0, '#141d26'], [0.22, '#3f5a6b'], [0.4, '#a9c4d2'], [0.5, '#ffffff'], [0.525, '#ffffff'], [0.535, '#0a0705'], [0.57, '#3a1608'], [0.66, '#c2551c'], [0.8, '#ff9a4a'], [1, '#5a200a']]) sky.addColorStop(at, color);
  g.fillStyle = sky; g.fillRect(0, 0, 16, 256);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 32), new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, color: new THREE.Color(0.75, 0.75, 0.75) })));
  const lamp = (color, power, x, y, z, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  for (const x of [-9, -3, 3, 9]) lamp('#fff3e0', 9, x, 11, 7, 1.6, 7);
  lamp('#9fdcff', 7, -14, 3, 5, 1.5, 12); lamp('#ff7a2a', 9, 14, 2, 4, 2, 12); lamp('#ffffff', 5, 5, 4, 15, 1, 9); lamp('#ff5a1a', 6, 0, -9, 8, 16, 2);
  const pmrem = new THREE.PMREMGenerator(renderer), target = pmrem.fromScene(room, 0.01);
  pmrem.dispose(); map.dispose();
  return target.texture;
}

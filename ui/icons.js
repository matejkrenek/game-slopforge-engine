// Pixel icons of models: 3D model -> a small picture with a limited palette and an outline. Settings and hand drawing are in the database, collection `icons`
import * as THREE from 'three';
import { openStore } from '../lib/store.js';
import { typeOf } from '../lib/types.js';
import { build, lights, dispose } from './render3d.js';
import { canvasOf } from './pixels.js';
import { spriteIcon } from '../2d/sprites.js';

// ry/rx/rz rotation in radians, zoom, x/y shift in fractions of the picture, res = pixels across, colors = colours, light and sat = multipliers, edge = outline ('' = none)
const LOOK = { rx: 0.22, ry: 0.35, rz: 0, zoom: 1, x: 0, y: 0, res: 24, colors: 12, light: 1.1, sat: 1.15, edge: '#17111a', anim: '', t: 0, face: '' };
export const SIZES = [16, 20, 24, 32, 48, 64];
export const iconId = (id, face) => face ? id + '-face' : id;
const kindId = def => 'kind-' + (typeOf(def).slot ? def.type : 'character');
const standard = (def, face) => ({
  ...LOOK,
  ...(def.parts ? { ry: -0.35, anim: 'Idle' } : face ? { ry: 0.3, rx: 0.05, res: 32, colors: 16 } : { res: 48, colors: 20 }),
  ...(def.type === 'weapon' ? { rz: -0.7 } : {})
});

// --- Stored settings: own icon > whole kind > default ---
let saved = {}, store = null, status = '';
const listeners = new Set(), version = {};
const valid = d => typeof d?.id === 'string' && !!d.look && typeof d.look === 'object';
function opened() {
  return store ??= openStore(list => {
    const next = Object.fromEntries(list.map(d => [d.id, d]));
    for (const id of new Set([...Object.keys(saved), ...Object.keys(next)])) if (JSON.stringify(saved[id]) !== JSON.stringify(next[id])) version[id] = (version[id] ?? 0) + 1;
    saved = next;
    listeners.forEach(f => f());
  }, s => { status = s; listeners.forEach(f => f()); }, 'icons', valid);
}
export const iconStore = {
  onChange(f) { listeners.add(f); opened(); return () => listeners.delete(f); },
  get status() { return status; },
  own: id => saved[id],
  // Final settings of an icon; paint = { pixel number: colour, '' = transparent }
  of(def, face) {
    opened();
    const own = saved[iconId(def.id, face)], kind = face ? saved['kind-face'] : saved[kindId(def)];
    return { ...standard(def, face), ...kind?.look, ...own?.look, paint: own?.paint ?? null };
  },
  // Stores only what differs from the settings of the kind
  save(def, face, { paint, ...look }) {
    const base = { ...standard(def, face), ...(face ? saved['kind-face'] : saved[kindId(def)])?.look }, id = iconId(def.id, face);
    const diff = Object.fromEntries(Object.entries(look).filter(([k, v]) => v !== base[k])), drawn = paint && Object.keys(paint).length;
    if (drawn) diff.res = look.res;   // a drawing is valid only for its own resolution
    if (drawn || Object.keys(diff).length) opened().save({ id, look: diff, ...(drawn ? { paint } : {}) });
    else if (saved[id]) opened().remove(id);
  },
  saveKind(def, face, { paint, anim, t, face: mood, ...look }) { opened().save({ id: face ? 'kind-face' : kindId(def), look }); },
  reset(def, face) { opened().remove(iconId(def.id, face)); },
  key: (def, face) => `${version[iconId(def.id, face)] ?? 0}.${version[face ? 'kind-face' : kindId(def)] ?? 0}`
};

// --- Reducing to pixels ---
const FINE = 6;   // how many points of the 3D picture make one pixel
const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
export const toRgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
function palette(cells, count) {
  if (cells.length <= count) return cells.map(c => c.rgb);
  const lum = c => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, sorted = cells.map(c => c.rgb).sort((a, b) => lum(a) - lum(b));
  let mids = Array.from({ length: count }, (_, i) => [...sorted[Math.floor((i + 0.5) * sorted.length / count)]]);
  for (let turn = 0; turn < 7; turn++) {
    const sum = mids.map(() => [0, 0, 0, 0]);
    for (const c of sorted) { const s = sum[nearest(mids, c)]; s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; s[3]++; }
    mids = mids.map((m, i) => sum[i][3] ? sum[i].slice(0, 3).map(v => v / sum[i][3]) : m);
  }
  return mids;
}
function nearest(list, c) {
  let best = 0, least = Infinity;
  for (let i = 0; i < list.length; i++) { const m = list[i], d = (m[0] - c[0]) ** 2 * 2 + (m[1] - c[1]) ** 2 * 4 + (m[2] - c[2]) ** 2 * 3; if (d < least) { least = d; best = i; } }
  return best;
}
// Returns an array of n*n colours ('' = transparent)
function pixels(data, n, look) {
  const wide = n * FINE, cells = [], at = Array(n * n).fill(null);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let r = 0, g = 0, b = 0, hit = 0;
    for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) {
      const p = ((n * FINE - 1 - (y * FINE + j)) * wide + x * FINE + i) * 4;   // WebGL reads from the bottom
      if (data[p + 3] < 128) continue;
      r += data[p]; g += data[p + 1]; b += data[p + 2]; hit++;
    }
    if (hit < FINE * FINE * 0.36) continue;
    const mid = (r + g + b) / 3 / hit, rgb = [r, g, b].map(v => Math.max(0, Math.min(255, (mid + (v / hit - mid) * look.sat) * look.light)));
    cells.push(at[y * n + x] = { rgb });
  }
  const mids = palette(cells, look.colors), names = mids.map(hex), out = at.map(c => c ? names[nearest(mids, c.rgb)] : '');
  if (!look.edge) return out;
  return out.map((c, i) => {
    if (c) return c;
    const x = i % n, y = Math.floor(i / n);
    return x && out[i - 1] || x < n - 1 && out[i + 1] || y && out[i - n] || y < n - 1 && out[i + n] ? look.edge : '';
  });
}
export function toCanvas(list, n) {
  const c = canvasOf(n, n), g = c.getContext('2d'), d = g.createImageData(n, n);
  list.forEach((v, i) => { if (v) d.data.set([...toRgb(v), 255], i * 4); });
  g.putImageData(d, 0, 0);
  return c;
}

// --- Photographing the model ---
export function createPainter() {
  const gl = new THREE.WebGLRenderer({ antialias: false, alpha: true });
  gl.setPixelRatio(1);
  const scene = new THREE.Scene(), pivot = new THREE.Group(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100), targets = new Map(), v = new THREE.Vector3();
  lights(scene);
  scene.add(pivot);
  camera.position.z = 50;
  pivot.rotation.order = 'ZXY';   // turn around the vertical axis, tilt, roll the picture
  let def = null, made = null, posed = '';
  const targetOf = size => targets.get(size) ?? targets.set(size, Object.assign(new THREE.WebGLRenderTarget(size, size), {})).get(size);
  function clear() { if (made) { pivot.remove(made.root); dispose(made.root); } made = def = null; posed = ''; }
  function load(next, items = []) {
    clear();
    def = next;
    made = build(def, items);
    pivot.add(made.root);
  }
  function frame(look, face) {
    pivot.rotation.set(look.rx, look.ry, look.rz);
    pivot.updateMatrixWorld(true);
    if (face && def.closeup) {
      const [tx, ty, tz] = def.closeup.target, [cx, cy, cz] = def.closeup.cam;
      v.set(tx, ty, tz).applyAxisAngle(new THREE.Vector3(0, 1, 0), -(def.yaw ?? 0)).applyMatrix4(pivot.matrixWorld);
      return [v.x, v.y, Math.hypot(cx - tx, cy - ty, cz - tz) * 0.27];
    }
    let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity;
    const add = () => { l = Math.min(l, v.x); r = Math.max(r, v.x); b = Math.min(b, v.y); t = Math.max(t, v.y); };
    made.root.traverseVisible(o => {
      const p = o.isMesh && o.geometry.attributes.position;
      if (!p) return;
      if (o.isInstancedMesh) {
        const m = new THREE.Matrix4();
        o.geometry.computeBoundingSphere();
        for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); v.copy(o.geometry.boundingSphere.center).applyMatrix4(m).applyMatrix4(o.matrixWorld); add(); }
      } else for (let i = 0; i < p.count; i += 2) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); add(); }
    });
    return [(l + r) / 2, (b + t) / 2, Math.max(r - l, t - b, 0.01) / 2];
  }
  // Colours of n*n pixels without the hand drawing
  function shot(look, n, face) {
    const pose = [look.anim, look.t, look.face].join('|');
    if (pose !== posed) { made.pose(def.anims[look.anim] ? look.anim : Object.keys(def.anims)[0], look.t, def.faces?.[look.face] ? look.face : undefined); posed = pose; }
    const [x, y, half] = frame(look, face), h = half / look.zoom * (face ? 1 : n / (n - 2.2)), ox = x - look.x * h * 2, oy = y + look.y * h * 2;
    Object.assign(camera, { left: ox - h, right: ox + h, top: oy + h, bottom: oy - h });
    camera.updateProjectionMatrix();
    const size = n * FINE, target = targetOf(size), data = new Uint8Array(size * size * 4);
    gl.setRenderTarget(target);
    gl.setClearColor(0, 0);
    gl.clear();
    gl.render(scene, camera);
    gl.readRenderTargetPixels(target, 0, 0, size, size, data);
    gl.setRenderTarget(null);
    for (let i = 0; i < data.length; i += 4) if (data[i + 3]) for (let k = 0; k < 3; k++) data[i + k] = GAMMA[data[i + k]];
    return pixels(data, n, look);
  }
  return { load, shot, clear, get def() { return def; } };
}
const GAMMA = Uint8Array.from({ length: 256 }, (_, i) => Math.round((i / 255) ** (1 / 2.2) * 255));
export const withPaint = (list, paint) => paint ? list.map((c, i) => paint[i] ?? c) : list;

// An icon onto a size*size canvas: pixels are always equally large, nothing gets blurred
function fitTo(list, n, size) {
  const src = toCanvas(list, n), c = canvasOf(size, size), g = c.getContext('2d'), k = Math.floor(size / n);
  if (k >= 1) { g.imageSmoothingEnabled = false; const w = n * k, o = Math.floor((size - w) / 2); g.drawImage(src, o, o, w, w); return c; }
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, size, size);
  const d = g.getImageData(0, 0, size, size);
  for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 100 ? 255 : 0;
  g.putImageData(d, 0, 0);
  return c;
}

// render(id, size, face, gear, fine) returns; fine = draw right in the target size, 1 picture pixel = 1 game pixel.
// Returns the finished picture, or null while it is being computed (one per frame)
export function createIcons(models) {
  const done = new Map(), queue = [], byId = new Map(models.map(m => [m.id, m]));
  let painter = null, dead = false;
  function make({ key, id, size, face, items, fine }) {
    const def = byId.get(id), entry = done.get(key), look = iconStore.of(def, face), paint = items.length ? null : look.paint;
    painter ??= createPainter();
    painter.load(def, items.map(i => byId.get(i)).filter(Boolean));
    const n = paint ? look.res : fine ? size : Math.max(8, Math.floor(size / Math.max(1, Math.round(size / look.res))));
    entry.img = fitTo(withPaint(painter.shot(look, n, face), paint), n, size);
    painter.clear();
  }
  return {
    get waiting() { return queue.length; },
    render(id, size, face = false, items = [], fine = false) {
      const def = byId.get(id);
      if (!def) return spriteIcon(id, Math.max(8, Math.round(size)));   // a 2D sprite, if there is one
      face = !!(face && def.closeup);
      size = Math.max(8, Math.round(size));
      const key = `${id}|${size}|${face}|${items}|${fine}`, now = iconStore.key(def, face);
      let entry = done.get(key);
      if (!entry) done.set(key, entry = { img: null });
      if (entry.version !== now) { entry.version = now; queue.push({ key, id, size, face, items: [...items], fine }); }   // after an icon changes the old one stays until redrawn
      return entry.img;
    },
    step() { if (!queue.length || dead) return; try { make(queue.shift()); } catch (e) { console.error(e); dead = !painter; } }
  };
}

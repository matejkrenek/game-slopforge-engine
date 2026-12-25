// Surfaces computed in code: colour, bumps and roughness of concrete, wood, rubber and anything else, repeating without a seam. No files are needed.
// const wall = makeSurface({ metres: 2, seed: 'wall', paint(p) { p.color = ...; p.height = ...; p.rough = ...; } })
import * as THREE from 'three';
import { hash } from '../world/helpers.js';
import { closeUp, makeGrain } from './close.js';

// Soft noise 0 to 1 that repeats after `cells` in both directions. x, y are 0 to 1 over the picture
export function tiled(seed, cells, rows = cells) {
  const s = hash(seed), grid = new Float64Array(cells * rows);   // asked about a million times, so its corners are ready
  for (let j = 0, k = 0; j < rows; j++) for (let i = 0; i < cells; i++, k++) { let h = s ^ Math.imul(i, 374761393) ^ Math.imul(j, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); grid[k] = ((h ^ h >>> 16) >>> 0) / 4294967296; }
  return (x, y) => {
    x *= cells; y *= rows;
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    const i0 = (i % cells + cells) % cells, i1 = i0 + 1 === cells ? 0 : i0 + 1, j0 = (j % rows + rows) % rows, up = j0 * cells, down = j0 + 1 === rows ? 0 : up + cells;
    const top = grid[up + i0] * (1 - a) + grid[up + i1] * a;
    return top + (grid[down + i0] * (1 - a) + grid[down + i1] * a - top) * b;
  };
}
// The same with finer and finer detail in it
export function rough(seed, cells, rows = cells, octaves = 4, gain = 0.5) {
  const list = Array.from({ length: octaves }, (_, i) => tiled(seed + i, cells * 2 ** i, rows * 2 ** i)), all = list.reduce((s, _, i) => s + gain ** i, 0);
  return (x, y) => { let s = 0, w = 1; for (let i = 0; i < octaves; i++) { s += list[i](x, y) * w; w *= gain; } return s / all; };
}

// Lets the page draw a picture and take clicks before the work goes on. A hidden page draws nothing, so it does not wait for that long
export const breath = () => new Promise(done => { const late = setTimeout(done, 100); requestAnimationFrame(() => { clearTimeout(late); setTimeout(done); }); });
// The same for long work in many steps: const rest = pace(); for (...) { ...; await rest(); }   it waits only when `spend` ms are over
export function pace(spend = 7) { let from = performance.now(); return async () => { if (performance.now() - from < spend) return; await breath(); from = performance.now(); }; }

// Work in many steps that nobody waits for: a function* that yields where a picture of the page may come. Without a page it is done at once
let line = Promise.resolve();
export function later(work) {
  if (typeof requestAnimationFrame === 'undefined') { for (const _ of work); return; }
  // One after another, so that they do not add up
  line = line.then(async () => { await breath(); const rest = pace(2); while (!work.next().done) await rest(); }).catch(console.error);
}

let waiting = null;
// Surfaces take seconds to compute. All that makeSurface makes inside of make() is computed a few rows at a time, so nothing on the page stands still: const m = await gradually(() => createMaterials());
// make() is an ordinary function. Its materials exist at once, but they are for use only after the wait. Do not clone a metal one in it. spend = ms of work between two pictures of the page, more where they are slow anyway, calm = what to wait for between two pieces
export async function gradually(make, { spend = 7, calm = breath } = {}) {
  const jobs = waiting = [];
  let made;
  try { made = make(); } finally { waiting = null; }
  let end = performance.now() + spend;
  for (const job of jobs) while (!job.next().done) {
    const now = performance.now();
    if (now < end) continue;
    await calm();
    const next = performance.now();
    end = next + Math.max(spend, Math.min(4 * spend, (next - now) / 3));
  }
  return made;
}

// metres = size of the picture in the world, geometry then has its uv in metres (see box). size = pixels.
// paint(p, x, y) fills p for each pixel: color [r, g, b] 0 to 1 as seen on the screen, height in metres, rough 0 to 1, metal 0 to 1.
// close = how much fine grain is seen from near (see close.js), things smaller than a metre have none unless asked, along = way of it, [0.12, 1] = fibres of wood along u. The rest goes to MeshPhysicalMaterial
export function makeSurface({ metres = 1, size = 512, paint, sharp = 8, close = metres >= 1 ? 1 : 0, along, ...more }) {
  const n = size * size, color = new Uint8ClampedArray(n * 4), mix = new Uint8ClampedArray(n * 4), bump = new Uint8ClampedArray(n * 4);
  const texture = (data, srgb) => {
    const t = new THREE.DataTexture(new Uint8Array(data.buffer), size, size);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / metres, 1 / metres);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = sharp;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const map = texture(color, true), normalMap = texture(bump), roughnessMap = texture(mix), material = new THREE.MeshPhysicalMaterial({ map, normalMap, roughnessMap, roughness: 1, metalness: 0, ...more });
  if (close) { closeUp(material, metres, close, along); const grain = makeGrain((seed, cells, octaves, gain) => rough(seed, cells, cells, octaves, gain)); if (waiting) waiting.push(grain); else for (const _ of grain); }
  // Stops after every row, so that it can be done in pieces
  function* work() {
    const height = new Float32Array(n), p = {};
    let metal = false;
    for (let j = 0, k = 0; j < size; j++) {
      for (let i = 0; i < size; i++, k++) {
        p.color = [0.5, 0.5, 0.5]; p.height = 0; p.rough = 0.8; p.metal = 0;
        paint(p, (i + 0.5) / size, (j + 0.5) / size);
        const o = k * 4;
        for (let c = 0; c < 3; c++) color[o + c] = p.color[c] * 255;
        color[o + 3] = bump[o + 3] = mix[o + 3] = 255;
        mix[o + 1] = p.rough * 255; mix[o + 2] = p.metal * 255;
        metal ||= p.metal > 0;
        height[k] = p.height;
      }
      yield;
    }
    const pixel = metres / size;
    for (let j = 0, o = 0; j < size; j++) {
      const row = j * size, before = (j ? j - 1 : size - 1) * size, after = (j + 1 === size ? 0 : j + 1) * size;
      for (let i = 0; i < size; i++, o += 4) {
        const x = (height[row + (i ? i - 1 : size - 1)] - height[row + (i + 1 === size ? 0 : i + 1)]) / (2 * pixel), y = (height[before + i] - height[after + i]) / (2 * pixel), l = Math.sqrt(x * x + y * y + 1);
        bump[o] = (x / l * 0.5 + 0.5) * 255; bump[o + 1] = (y / l * 0.5 + 0.5) * 255; bump[o + 2] = (0.5 / l + 0.5) * 255;
      }
      yield;
    }
    if (metal) { material.metalnessMap = roughnessMap; material.metalness = more.metalness ?? 1; }
    for (const t of [map, normalMap, roughnessMap]) t.needsUpdate = true;
  }
  if (waiting) waiting.push(work()); else for (const _ of work());
  return material;
}

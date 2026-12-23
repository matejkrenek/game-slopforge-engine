// Surfaces computed in code: colour, bumps and roughness of concrete, wood, rubber and anything else, repeating without a seam. No files are needed.
// const wall = makeSurface({ metres: 2, seed: 'wall', paint(p) { p.color = ...; p.height = ...; p.rough = ...; } })
import * as THREE from 'three';
import { hash } from '../world/helpers.js';

// Soft noise 0 to 1 that repeats after `cells` in both directions. x, y are 0 to 1 over the picture
export function tiled(seed, cells, rows = cells) {
  const s = hash(seed), at = (i, j) => { let h = s ^ Math.imul((i % cells + cells) % cells, 374761393) ^ Math.imul((j % rows + rows) % rows, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  return (x, y) => {
    x *= cells; y *= rows;
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), top = at(i, j) * (1 - a) + at(i + 1, j) * a;
    return top + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a - top) * b;
  };
}
// The same with finer and finer detail in it
export function rough(seed, cells, rows = cells, octaves = 4, gain = 0.5) {
  const list = Array.from({ length: octaves }, (_, i) => tiled(seed + i, cells * 2 ** i, rows * 2 ** i)), all = list.reduce((s, _, i) => s + gain ** i, 0);
  return (x, y) => { let s = 0, w = 1; for (const f of list) { s += f(x, y) * w; w *= gain; } return s / all; };
}

// metres = size of the picture in the world, geometry then has its uv in metres (see box). size = pixels.
// paint(p, x, y) fills p for each pixel: color [r, g, b] 0 to 1 as seen on the screen, height in metres, rough 0 to 1, metal 0 to 1.
// The rest goes to MeshPhysicalMaterial
export function makeSurface({ metres = 1, size = 512, paint, sharp = 8, ...more }) {
  const n = size * size, color = new Uint8ClampedArray(n * 4), mix = new Uint8ClampedArray(n * 4), bump = new Uint8ClampedArray(n * 4), height = new Float32Array(n), p = {};
  let metal = false;
  for (let j = 0, k = 0; j < size; j++) for (let i = 0; i < size; i++, k++) {
    p.color = [0.5, 0.5, 0.5]; p.height = 0; p.rough = 0.8; p.metal = 0;
    paint(p, (i + 0.5) / size, (j + 0.5) / size);
    const o = k * 4;
    for (let c = 0; c < 3; c++) color[o + c] = p.color[c] * 255;
    color[o + 3] = bump[o + 3] = mix[o + 3] = 255;
    mix[o + 1] = p.rough * 255; mix[o + 2] = p.metal * 255;
    metal ||= p.metal > 0;
    height[k] = p.height;
  }
  const pixel = metres / size, h = (i, j) => height[(j + size) % size * size + (i + size) % size];
  for (let j = 0, o = 0; j < size; j++) for (let i = 0; i < size; i++, o += 4) {
    const x = (h(i - 1, j) - h(i + 1, j)) / (2 * pixel), y = (h(i, j - 1) - h(i, j + 1)) / (2 * pixel), l = Math.hypot(x, y, 1);
    bump[o] = (x / l * 0.5 + 0.5) * 255; bump[o + 1] = (y / l * 0.5 + 0.5) * 255; bump[o + 2] = (0.5 / l + 0.5) * 255;
  }
  const texture = (data, srgb) => {
    const t = new THREE.DataTexture(new Uint8Array(data.buffer), size, size);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / metres, 1 / metres);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = sharp;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const roughnessMap = texture(mix);
  return new THREE.MeshPhysicalMaterial({ map: texture(color, true), normalMap: texture(bump), roughnessMap, roughness: 1, metalness: metal ? 1 : 0, ...(metal && { metalnessMap: roughnessMap }), ...more });
}

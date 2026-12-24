// Letters of the logo of the studio: heavy blocks cut out of steel plate, swollen and a little crooked like titles of old platformers. Units: the name is W wide and the logo stands on y = 0
import * as THREE from 'three';

export const W = 10, DEPTH = 1.7;
// A row: its width, y of its bottom, height, how much its edges are cut off, the gap between letters, how thick they are, the size of bolts, how much the top rises in the middle, how much wider the top or the bottom is, how letters lean (degrees)
export const ROWS = {
  RATOS: { w: W, y: 5.15, h: 2.75, bevel: 0.13, gap: 0.2, depth: DEPTH, bolt: 1, arch: 0.75, top: 0.1, bottom: 0, lean: [3.5, -2, 1, 2, -3.5] },
  PRESENTS: { w: 12.4, y: 0.05, h: 2.9, bevel: 0.09, gap: 0.32, depth: 1, bolt: 0.65, arch: 0, top: 0, bottom: 0.08, lean: [-1, 0.8, -0.8, 0.8, -0.8, 0.8, -0.8, 1] }
};
// On a grid of 100 x 100, y down: the outline first, then what is cut out of it
const LETTERS = {
  S: [[16, 0, 100, 0, 100, 27, 37, 27, 37, 37, 100, 37, 100, 84, 84, 100, 0, 100, 0, 73, 63, 73, 63, 63, 0, 63, 0, 16]],
  O: [[16, 0, 84, 0, 100, 16, 100, 84, 84, 100, 16, 100, 0, 84, 0, 16], [36, 26, 36, 74, 64, 74, 64, 26]],
  E: [[0, 0, 100, 0, 100, 27, 37, 27, 37, 37, 84, 37, 84, 63, 37, 63, 37, 73, 100, 73, 100, 100, 0, 100]],
  A: [[16, 0, 84, 0, 100, 16, 100, 100, 63, 100, 63, 68, 37, 68, 37, 100, 0, 100, 0, 16], [37, 27, 37, 41, 63, 41, 63, 27]],
  R: [[0, 0, 84, 0, 100, 16, 100, 48, 88, 58, 100, 72, 100, 100, 63, 100, 63, 78, 54, 68, 37, 68, 37, 100, 0, 100], [37, 27, 37, 41, 63, 41, 63, 27]],
  T: [[0, 0, 100, 0, 100, 32, 68, 32, 68, 100, 32, 100, 32, 32, 0, 32]],
  P: [[0, 0, 84, 0, 100, 16, 100, 52, 84, 68, 37, 68, 37, 100, 0, 100], [37, 27, 37, 41, 63, 41, 63, 27]],
  N: [[0, 0, 34, 0, 64, 52, 64, 0, 100, 0, 100, 100, 66, 100, 36, 48, 36, 100, 0, 100]]
};
const BOLTS = { P: [18, 13, 18, 88, 82, 34], N: [16, 12, 16, 88, 84, 12, 84, 88], S: [84, 13, 17, 87, 82, 60], O: [18, 22, 82, 22, 18, 78, 82, 78], E: [18, 13, 82, 13, 18, 87, 82, 87], T: [16, 16, 84, 16, 50, 88], A: [18, 88, 82, 88, 19, 22, 81, 22], R: [18, 12, 18, 88, 82, 88, 81, 24] };

const pairs = list => Array.from({ length: list.length / 2 }, (_, i) => [list[i * 2], list[i * 2 + 1]]);
// More points on straight lines, so that they can bend
const dense = ring => ring.flatMap(([x, y], i) => { const [p, q] = ring[(i + 1) % ring.length], n = Math.max(1, Math.round(Math.abs(p - x) / 12)); return Array.from({ length: n }, (_, k) => [x + (p - x) * k / n, y + (q - y) * k / n]); });
function shapeOf(rings, place) {
  const [outline, ...holes] = rings.map(r => dense(pairs(r)).map(([x, y]) => new THREE.Vector2(...place(x, y)))), shape = new THREE.Shape(outline);
  shape.holes = holes.map(h => new THREE.Path(h));
  return shape;
}
// bevel eats into the shape, so that letters stay as large as they are drawn
export function solid(shape, depth, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 40 });
  return g.translate(0, 0, bevel);
}
// The letters of a row, each around its own middle: { ch, x, y, geometry, bolts: [[x, y]] }
export function rowOfLetters(word) {
  const { w, y: base, h, bevel, gap, depth, arch, top, bottom, lean } = ROWS[word], one = (w - gap * (word.length - 1)) / word.length;
  return [...word].map((ch, i) => {
    const left = -w / 2 + i * (one + gap), cx = left + one / 2, cy = base + h / 2, a = lean[i] * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
    const place = (gx, gy) => {
      const v = 1 - gy / 100; let x = left + gx / 100 * one;
      const y = v * (h + arch * (1 - (x / (w / 2)) ** 2)) - h / 2;
      x = x * (1 + top * v + bottom * (1 - v)) - cx;
      return [x * cos - y * sin, x * sin + y * cos];
    };
    return { ch, x: cx, y: cy, geometry: solid(shapeOf(LETTERS[ch], place), depth, bevel), bolts: pairs(BOLTS[ch]).map(p => place(...p)) };
  });
}

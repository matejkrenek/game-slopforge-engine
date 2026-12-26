// Pieces of broken glass: they fill the pane, none of them is odd, and cracks stay inside of it
import test from 'node:test';
import assert from 'node:assert/strict';
import { CORNERS, MOST_PIECES, areaOf, cracked, shatter, split } from '../../3d/shards.js';

const dice = s => () => (s = (s * 16807) % 2147483647) / 2147483647;

test('Pieces fill the pane wherever it is hit', () => {
  for (const [w, h, ...hits] of [[2.8, 2.5, [0.2, 0.4]], [0.93, 1.5, [-0.46, 0.7]], [1.5, 0.95, [0, 0], [0.3, 0.1]], [0.4, 0.3, [0.19, -0.14]]]) for (let s = 1; s < 20; s++) {
    const random = dice(s * 77), list = shatter(w, h, hits, random), all = list.reduce((n, l) => n + areaOf(l), 0);
    assert.ok(list.length > 5 && list.length <= MOST_PIECES, String(list.length));
    assert.ok(Math.abs(all / (w * h) - 1) < 0.03, `${w} x ${h}: ${all / (w * h)}`);
    for (const l of list) { assert.ok(l.length <= CORNERS && l.length > 2); for (const [u, v] of l) assert.ok(Math.abs(u) <= w / 2 + 1e-9 && Math.abs(v) <= h / 2 + 1e-9); for (const p of split(l, random)) assert.ok(areaOf(p) > 0 && areaOf(p) < areaOf(l)); }
  }
});

test('Cracks end at the edge of the pane', () => {
  for (let s = 1; s < 40; s++) for (const { points } of cracked(1.2, 0.9, [0.55, -0.4], dice(s * 31))) for (const [u, v] of points) assert.ok(Math.abs(u) <= 0.6001 && Math.abs(v) <= 0.4501, `${u} ${v}`);
});

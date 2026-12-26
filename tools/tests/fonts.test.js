// Fonts of a page as its link asks Google for them, laid next to it by offline.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { fontOf } from '../offline.mjs';

test('weights and italics of a font', () => {
  assert.deepEqual(fontOf('Inter'), { name: 'Inter', files: ['400'] });
  assert.deepEqual(fontOf('Barlow Condensed:wght@500;600'), { name: 'Barlow Condensed', files: ['500', '600'] });
  assert.deepEqual(fontOf('Jost:ital,wght@0,500;1,800'), { name: 'Jost', files: ['500', '800-italic'] });
  for (const wrong of ['Inter:opsz@14', 'Inter:wght@400..700', 'Jost:ital,wght@500']) assert.throws(() => fontOf(wrong), /cannot be laid/);
});

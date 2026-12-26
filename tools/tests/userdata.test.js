// What a module leaves in scene.userData is its own: two that take one name read each other's things, as spare lamps of gunfire.js and small lamps of lamps.js once did
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const SHARED = ['surroundings'];   // the light around a place, put in by surroundings.js and changed by the stage on purpose

test('every name in scene.userData is written by one module', () => {
  const dir = new URL('../../3d/', import.meta.url), owners = {};
  for (const file of readdirSync(dir).filter(f => f.endsWith('.js'))) for (const [, name] of readFileSync(new URL(file, dir), 'utf8').matchAll(/\bscene\.userData\.(\w+)\s*(?:\?\?|\|\|)?=(?!=)/g)) (owners[name] ??= new Set()).add(file);
  assert.ok(owners.flashLamps && owners.lamps);
  assert.deepEqual(Object.entries(owners).filter(([name, files]) => files.size > 1 && !SHARED.includes(name)).map(([name, files]) => `${name}: ${[...files]}`), []);
});

// tuned(): numbers and switches go where the code has them, and back
import assert from 'node:assert/strict';
import test from 'node:test';
import { tuned } from '../../lib/tuning.js';

test('a switch is written as true or false, everything else brings the original back', () => {
  const a = { of: { shown: true } }, b = { of: {} };
  const t = tuned({ id: 't', things: [{ id: 'a', name: 'A', of: a }, { id: 'b', name: 'B', of: b }], fields: [{ k: 'shown', at: 'of.shown', type: 'check', or: false }] });
  assert.deepEqual(t.rows.map(r => r.shown), [true, false]);
  t.apply({ id: 'a', shown: false }); t.apply({ id: 'b', shown: true });
  assert.equal(a.of.shown, false); assert.equal(b.of.shown, true);
  t.apply({ id: 'a', shown: 'x' }); t.apply({ id: 'b' });
  assert.equal(a.of.shown, true); assert.ok(!('shown' in b.of));
});
test('what has no switch has no field', () => {
  const t = tuned({ id: 't', things: [{ id: 'a', name: 'A', of: {} }], fields: [{ k: 'shown', at: 'of.shown', type: 'check' }] });
  assert.equal(t.fields[0].when(t.rows[0]), false);
});

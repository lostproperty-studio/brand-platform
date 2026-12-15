import { test } from 'node:test'; import assert from 'node:assert/strict';
import { unreleased } from '../lib/labs.ts';
const nested = { id: 'b', kind: 'grid', items: [{ id: 'i', els: [{ id: 'f', kind: 'frame', look: { auto: 'col' } }, { id: 't', kind: 'text', text: 'x', parent: 'f' }] }] } as never;
test('a chapter with frames inside frames warns until released', () => {
  assert.deepEqual(unreleased([nested], { frames: 'studio', textGroups: 'studio' }), ['frames']);
  assert.deepEqual(unreleased([nested], { frames: 'live', textGroups: 'studio' }), []);
  assert.deepEqual(unreleased([{ id: 'p', kind: 'text', body: 'x' } as never], { frames: 'studio', textGroups: 'studio' }), []);
});

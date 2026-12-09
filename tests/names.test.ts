import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ownName } from '../lib/figma/blocks.ts';

test("Figma's automatic layer names are dropped; names someone gave are kept", () => {
  for (const n of ['Frame 1197139959', 'Group 4634', 'Rectangle 12', 'Ellipse', 'Auto layout', 'frame 2 3', '  ', undefined]) assert.equal(ownName(n), undefined, String(n));
  for (const n of ['Principles', 'Text headline', 'Frame for hero', 'Group shot']) assert.equal(ownName(n), n);
});

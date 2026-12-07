import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPlaceholder } from '../lib/placeholder.ts';

test('the editor’s stand-in sentences count as unwritten', () => {
  for (const t of ['Write something…', 'A sentence or two about this point.', 'New section', 'Lorem ipsum dolor sit amet', '[Add the rule]', 'TBC','Headline goes here','A sentence or two goes here.']) assert.equal(isPlaceholder(t), true, t);
});
test('real words that happen to match a field name are guidance, not gaps', () => {
  for (const t of ['Headline', 'Label', 'Text', 'Title', 'Logo', 'D Heavy, 120pt']) assert.equal(isPlaceholder(t), false, t);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fontKeys } from '../lib/fonts.ts';

test('standard roles keep their names; added typefaces are named after their label or family', () => {
  const k = fontKeys([
    { role: 'display', label: 'Headlines', name: 'D Heavy' },
    { role: 'body', label: 'Body copy', name: 'Inter' },
    { role: 'font-mwc7vivq', label: 'Typeface 4', name: 'D Black' },
    { role: 'font-mwc96f6a', label: 'Numerals', name: 'D Mono' },
    { role: 'font-mwc7w9d0', label: 'Typeface 6', name: 'D Black' }
  ]);
  assert.deepEqual(k, { display: 'display', body: 'body', 'font-mwc7vivq': 'd-black', 'font-mwc96f6a': 'numerals', 'font-mwc7w9d0': 'd-black-2' });
});

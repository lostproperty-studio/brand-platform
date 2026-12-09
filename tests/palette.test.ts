import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paletteFromAssets, paletteOf } from '../lib/portal/palette.ts';

const c = (name: string, hex: string) => ({ name, hex, role: '' });
const core = [c('Ink', '#111111'), c('Paper', '#f4f0e8')];
const swatches = [c('Wrong red', '#E3001B')];
const named = [c('Don’t use', '#00FF00')];

test('once the Assets page is imported, only its palette counts', () => {
  assert.deepEqual(paletteOf({ core, swatches, named, read: [], fromAssets: true }).map((x) => x.hex), ['#111111', '#F4F0E8']);
});

test('before that, guideline swatches and named colours still stand in', () => {
  assert.equal(paletteOf({ core, swatches, named, read: [], fromAssets: false }).length, 4);
  assert.equal(paletteOf({ core: [], swatches: [], named: [], read: [c('#ABCDEF', '#ABCDEF')], fromAssets: false }).length, 1);
});

test('an import of the assets is recognised', () => {
  assert.equal(paletteFromAssets({ assetsReport: { at: 'x' } }), true);
  assert.equal(paletteFromAssets({ sources: { assets: { importedAt: 'x' } } }), true);
  assert.equal(paletteFromAssets({ sources: { guidelines: { importedAt: 'x' } } }), false);
  assert.equal(paletteFromAssets(null), false);
});

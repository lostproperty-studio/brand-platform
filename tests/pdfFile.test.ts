import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { pdfFromJpegs } from '../lib/pdfFile.ts';

test('every slide becomes a page, and the table of contents points at each object', async () => {
  const jpeg = new Uint8Array(await sharp({ create: { width: 32, height: 18, channels: 3, background: '#e4007c' } }).jpeg().toBuffer());
  const pdf = pdfFromJpegs([{ jpeg, width: 32, height: 18 }, { jpeg, width: 32, height: 18 }, { jpeg, width: 32, height: 18 }], undefined, 'Cole & Son — brand guidelines');
  const s = Buffer.from(pdf).toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4'));
  assert.ok(s.trimEnd().endsWith('%%EOF'));
  assert.match(s, /\/Count 3 /);
  assert.equal((s.match(/\/Type \/Page /g) || []).length, 3);
  const xref = Number(/startxref\n(\d+)/.exec(s)![1]);
  assert.ok(s.slice(xref).startsWith('xref'));
  const rows = s.slice(xref).split('\n').slice(3).filter((l) => / n $/.test(l));
  assert.equal(rows.length, 3 + 9);
  rows.forEach((r, i) => assert.ok(s.slice(Number(r.slice(0, 10))).startsWith(`${i + 1} 0 obj`)));
  // The picture's bytes are in the file as they are
  assert.ok(Buffer.from(pdf).includes(Buffer.from(jpeg)));
});

import { mergeBlock, ownChanges, diffBlock } from '../lib/pdf.ts';
test('with overrides, a slide keeps its own words and pictures over the guide’s', () => {
  const master = { id: 'b', kind: 'columns', heading: 'Colour', body: 'Our palette', media: [{ path: 'a.jpg', w: 1, h: 1 }],
    items: [{ id: 'i1', heading: 'Pink', body: 'Bright' }, { id: 'i2', els: [{ id: 'e1', kind: 'text', text: 'Hello' }, { id: 'e2', kind: 'image', media: { path: 'b.jpg', w: 1, h: 1 } }] }] } as never;
  const now = mergeBlock(master);
  const next = { ...now, heading: 'Our colours', media: [{ path: 'c.jpg', w: 1, h: 1 }],
    items: [{ id: 'i1', heading: 'Pink', body: 'Very bright' }, { id: 'i2', els: [{ id: 'e1', kind: 'text', text: 'Hi' }, { id: 'e2', kind: 'image', media: { path: 'd.jpg', w: 1, h: 1 } }] }] } as never;
  const own = ownChanges(master, now, next);
  assert.deepEqual(own.words, { heading: 'Our colours', 'i1.body': 'Very bright', 'i2.e1': 'Hi' });
  assert.deepEqual(own.swaps, { 'a.jpg': 'c.jpg', 'b.jpg': 'd.jpg' });
  const shown = mergeBlock(master, own) as any;
  assert.equal(shown.heading, 'Our colours'); assert.equal(shown.body, 'Our palette');
  assert.equal(shown.items[0].body, 'Very bright'); assert.equal(shown.items[1].els[0].text, 'Hi');
  assert.equal(shown.media[0].path, 'c.jpg'); assert.equal(shown.items[1].els[1].media.path, 'd.jpg');
  // A formatting change afterwards keeps them, and putting the words back to the guide's drops them
  assert.deepEqual(diffBlock(master, { ...shown, align: 'center' }, own)?.words, own.words);
  assert.deepEqual(ownChanges(master, shown, { ...shown, heading: 'Colour' }, own).words, { 'i1.body': 'Very bright', 'i2.e1': 'Hi' });
});

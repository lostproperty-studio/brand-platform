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

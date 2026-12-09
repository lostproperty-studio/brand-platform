import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { frameToLayout } from '../lib/figma/faithful.ts';

const page = (f: string) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'));

test('a column made with vertical auto layout comes in whole: chip, caption, then picture, on one row', () => {
  const b = frameToLayout(page('figma-colour-columns.json'), { grid12: true })!.block;
  const cols = b.items!.filter((it) => it.els!.some((e) => e.look?.fill?.type === 'image'));
  assert.equal(cols.length, 3);
  assert.equal(new Set(cols.map((c) => c.row)).size, 1);
  for (const c of cols) {
    const top = c.els!.filter((e) => !e.parent && e.kind !== 'spacer');
    assert.equal(top[0].kind, 'frame'); assert.equal(top[0].look?.sw, 'hug'); // the lozenge hugs its name
    assert.equal(top[top.length - 1].look?.fill?.type, 'image'); // the picture comes last
  }
});

test('a mockup laid out by hand comes in as one picture, keeping its width and place in its card', () => {
  const b = frameToLayout(page('figma-mockup-card.json'), { grid12: true })!.block;
  const pics = b.items!.flatMap((it) => it.els!).filter((e) => e.look?.fill?.type === 'image');
  const narrow = pics.find((e) => e.look?.swPct);
  assert.ok(narrow); assert.equal(narrow!.look!.self, 'center');
  // nothing from inside the mockup (its words, its logo) is rebuilt as separate pieces
  assert.ok(!b.items!.some((it) => it.els!.some((e) => /Lottie/.test(e.text || ''))));
});

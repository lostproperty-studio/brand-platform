import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { frameToLayout } from '../lib/figma/faithful.ts';

const page = (f: string) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'));

test('columns made with vertical auto layout come in whole, side by side: chip and caption, then the picture at the foot', () => {
  const b = frameToLayout(page('figma-colour-columns.json'), { grid12: true })!.block;
  // Their pictures line up in Figma under captions of different lengths: one row frame holds the three columns
  const it = b.items!.find((x) => x.els!.some((e) => e.name === 'Row'))!;
  assert.ok(it); assert.equal(it.w, 12);
  const row = it.els!.find((e) => e.name === 'Row')!;
  const cols = it.els!.filter((e) => e.parent === row.id);
  assert.equal(cols.length, 3);
  for (const c of cols) {
    assert.equal(c.look?.align?.y, 'between'); // words at the top, picture at the foot
    const kids = it.els!.filter((e) => e.parent === c.id);
    assert.equal(kids[kids.length - 1].look?.fill?.type, 'image'); // the picture comes last
    const words = it.els!.filter((e) => e.parent === kids[0].id && e.kind !== 'spacer');
    assert.equal(words[0].kind, 'frame'); assert.equal(words[0].look?.sw, 'hug'); // the lozenge hugs its name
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

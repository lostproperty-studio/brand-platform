import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGridSection, placeOnGrid } from '../lib/grid12.ts';
import type { Block } from '../lib/figma/blocks.ts';

const media = (path: string, caption?: string) => ({ path, w: 4, h: 3, kind: 'photo' as const, ...(caption ? { caption } : {}) });

test('a new section on the grid has the layout library places, with stand-ins', () => {
  const b = newGridSection('caps3');
  assert.equal(b.g12, true);
  assert.deepEqual(b.items!.map((it) => [it.slot, it.col, it.w, it.row, it.h]), [['head', 1, 12, 1, 1], ['image', 1, 4, 2, 5], ['image', 5, 4, 2, 5], ['image', 9, 4, 2, 5], ['caption', 1, 4, 7, 1], ['caption', 5, 4, 7, 1], ['caption', 9, 4, 7, 1]]);
});

test('applying a layout moves the words and pictures into its places and keeps the rest below', () => {
  const b: Block = { id: 'b', kind: 'media', heading: 'Our patterns', media: [media('a.jpg', 'One'), media('b.jpg', 'Two'), media('c.jpg', 'Three')] };
  const r = placeOnGrid(b, 'caps2');
  const items = r.items!;
  assert.equal(items[0].els![0].text, 'Our patterns');
  assert.deepEqual(items.filter((it) => it.slot === 'image').map((it) => it.els![0].media?.path), ['a.jpg', 'b.jpg', 'c.jpg']);
  assert.deepEqual(items.filter((it) => it.slot === 'caption').map((it) => it.els![0].text), ['One', 'Two', 'Three']);
  // the third picture and caption have no place in a two-up layout: kept under it
  const extra = items.filter((it) => (it.row || 0) > 7);
  assert.equal(extra.length, 2);
  assert.equal(r.heading, undefined);
});

test('re-applying a layout on the grid keeps ids and styles', () => {
  const first = { id: 'b', kind: 'grid', ...newGridSection('cols3') } as Block;
  const card = first.items!.find((it) => it.slot === 'card')!;
  first.styles = { ...first.styles, [card.id + '.label']: { size: 20 } };
  const again = placeOnGrid(first, 'cols2');
  assert.ok(again.items!.some((it) => it.id === card.id && it.w === 6));
  assert.deepEqual(again.styles![card.id + '.label'], { size: 20 });
});

test('drawing on the grid snaps to the cells under the pointer', async () => {
  const { gridCells, spanOf } = await import('../lib/grid12.ts');
  // 12 columns of 75px with 10px gutters; the first row grew to 120px, the rest are square
  const g = gridCells({ left: 0, top: 0, width: 12 * 75 + 11 * 10 }, 10, [120]);
  assert.equal(g.colAt(5), 0); assert.equal(g.colAt(90), 1); assert.equal(g.colAt(9999), 11);
  assert.equal(g.rowAt(100), 0); assert.equal(g.rowAt(140), 1); assert.equal(g.rowAt(140 + 85), 2);
  assert.deepEqual(spanOf({ c: g.colAt(90), r: g.rowAt(140) }, { c: g.colAt(400), r: g.rowAt(10) }), { col: 2, w: 4, row: 1, h: 2 });
});

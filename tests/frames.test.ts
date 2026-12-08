import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kidsOf, moveEl, removeEls, unwrapEl, unwrapItem, withoutFrames, wrapEls, wrapItems } from '../lib/frames.ts';
import type { Block, ItemEl } from '../lib/figma/blocks.ts';

const els: ItemEl[] = [{ id: 'a', kind: 'label', text: 'A' }, { id: 'b', kind: 'text', text: 'B' }, { id: 'c', kind: 'text', text: 'C' }];

test('wraps elements in a new frame where the first was, and takes it apart again', () => {
  const r = wrapEls(els, ['b', 'c'], { look: { auto: true } })!;
  assert.deepEqual(r.els.map((e) => e.id), ['a', r.id, 'b', 'c']);
  assert.deepEqual(kidsOf(r.els).map((e) => e.id), ['a', r.id]);
  assert.deepEqual(kidsOf(r.els, r.id).map((e) => e.id), ['b', 'c']);
  const back = unwrapEl(r.els, r.id);
  assert.deepEqual(back.map((e) => [e.id, e.parent]), els.map((e) => [e.id, undefined]));
});

test('only wraps elements that share a frame', () => {
  const r = wrapEls(els, ['b'])!;
  assert.equal(wrapEls(r.els, ['a', 'b']), null);
});

test('moves an element into a frame and deletes frames with what is in them', () => {
  const r = wrapEls(els, ['b'])!;
  const moved = moveEl(r.els, 'a', r.id, 'inside');
  assert.deepEqual(kidsOf(moved, r.id).map((e) => e.id), ['b', 'a']);
  assert.deepEqual(removeEls(moved, [r.id]).map((e) => e.id), ['c']);
});

test('wraps frames of a section in one, keeping their text styles, and splits them back', () => {
  const b: Block = { id: 's', kind: 'columns', items: [{ id: 'i1', label: 'One' }, { id: 'i2', els: [{ id: 'x', kind: 'text', text: 'Two' }] }], styles: { 'i2.x': { size: 30 } } } as Block;
  const w = wrapItems(b, [0, 1], true)!;
  const it = w.patch.items![0];
  assert.equal(w.patch.items!.length, 1);
  const two = it.els!.find((e) => e.text === 'Two')!;
  assert.deepEqual(w.patch.styles![`${it.id}.${two.id}`], { size: 30 });
  const u = unwrapItem({ ...b, ...w.patch }, 0)!;
  assert.equal(u.patch.items!.length, 2);
  const it2 = u.patch.items![1];
  assert.deepEqual(u.patch.styles![`${it2.id}.${it2.els![0].id}`], { size: 30 });
});

test('clients without the release stage see nested content flat', () => {
  const r = wrapEls(els, ['b', 'c'], { look: { auto: true, flow: 'grid' } })!;
  const b = withoutFrames({ id: 's', kind: 'columns', items: [{ id: 'i', els: r.els }] } as Block);
  assert.deepEqual(b.items![0].els!.map((e) => e.id), ['a', 'b', 'c']);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameToLayout } from '../lib/figma/faithful.ts';

// Small hand-made Figma pages, each showing one layout the importer has to read
let n = 0;
const box = (x: number, y: number, w: number, h: number) => ({ absoluteBoundingBox: { x, y, width: w, height: h } });
const text = (s: string, x: number, y: number, w: number, h: number, more: object = {}) => ({ id: `t:${++n}`, name: s.slice(0, 18), type: 'TEXT', characters: s, fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 } }], style: { fontFamily: 'Inter', fontWeight: 400, fontSize: 16, lineHeightPx: 19 }, ...box(x, y, w, h), ...more });
const pic = (x: number, y: number, w: number, h: number) => ({ id: `p:${++n}`, name: 'photo', type: 'RECTANGLE', fills: [{ type: 'IMAGE', scaleMode: 'FILL' }], ...box(x, y, w, h) });
const frame = (kids: object[], x: number, y: number, w: number, h: number, more: object = {}) => ({ id: `f:${++n}`, name: 'Frame 1', type: 'FRAME', fills: [], children: kids, ...box(x, y, w, h), ...more });
const slide = (kids: object[]) => frame([text('Title', 89, 100, 600, 20), ...kids], 0, 0, 1920, 1080) as never;
const els = (b: ReturnType<typeof frameToLayout>) => b!.block.items!.flatMap((it) => it.els!);

test('five equal columns, which twelve columns cannot split evenly, come in as one row of five', () => {
  const cols = [0, 1, 2, 3, 4].map((i) => frame([text(`Mood ${i}`, 89 + i * 349, 300, 343, 20), pic(89 + i * 349, 340, 343, 405)], 89 + i * 349, 300, 343, 445, { layoutMode: 'VERTICAL', itemSpacing: 20 }));
  const all = els(frameToLayout(slide(cols), { grid12: true }));
  const row = all.find((e) => e.name === 'Row');
  assert.ok(row); assert.equal(row!.look?.flow, 'row');
  assert.equal(all.filter((e) => e.parent === row!.id).length, 5);
});

test('a row of words where one keeps a set width reads as a table row, each word in its own column', () => {
  const r = frame([text('Name', 89, 300, 100, 15, { layoutSizingHorizontal: 'FIXED' }), text('→', 207, 300, 22, 15, { layoutSizingHorizontal: 'HUG' }), text('Bryony', 247, 300, 71, 15, { layoutSizingHorizontal: 'HUG' })], 89, 300, 231, 15, { layoutMode: 'HORIZONTAL', itemSpacing: 18 });
  const all = els(frameToLayout(slide([frame([text('Framework', 89, 270, 300, 12), r], 89, 270, 400, 60, { layoutMode: 'VERTICAL', itemSpacing: 15 })]), { grid12: true }));
  const fr = all.find((e) => e.kind === 'frame' && e.look?.flow === 'row')!;
  assert.ok(fr);
  assert.deepEqual(all.filter((e) => e.parent === fr.id).map((e) => e.text), ['Name', '→', 'Bryony']);
});

test('a thin line between things is a divider; a guide running past its frame is left out', () => {
  const line = (x: number, w: number) => ({ id: `l:${++n}`, name: 'Line', type: 'LINE', strokes: [{ type: 'SOLID', color: { r: 0.4, g: 0.6, b: 0.5 } }], strokeWeight: 1, ...box(x, 340, w, 0) });
  const card = (ln: object) => frame([text('Above', 120, 300, 300, 20), ln, text('Below', 120, 360, 300, 20)], 100, 280, 400, 120, { fills: [{ type: 'SOLID', color: { r: 0.9, g: 0.9, b: 0.9, a: 1 } }] });
  const inside = els(frameToLayout(slide([card(line(120, 300))]), { grid12: true }));
  assert.ok(inside.some((e) => e.name === 'Line' && e.look?.sh === 1));
  const past = els(frameToLayout(slide([card(line(40, 600))]), { grid12: true }));
  assert.ok(!past.some((e) => e.name === 'Line'));
});

test('soft line breaks are kept in short lines, and dropped where Figma only wrapped a long sentence', () => {
  const short = 'Bryony & the Blissful Bungalow';
  const long = 'This is a long sentence that someone broke by hand to fit the box and it carries on here';
  const all = els(frameToLayout(slide([text(short, 89, 300, 300, 40), text(long, 89, 400, 900, 40)]), { grid12: true }));
  assert.ok(all.some((e) => e.text === short));
  assert.ok(all.some((e) => e.text === long.replace(' ', ' ')));
});

test('display type set line by line and staggered comes in as one picture, as Figma draws it', () => {
  const big = { style: { fontFamily: 'Edita', fontWeight: 400, fontSize: 32, lineHeightPx: 32 } };
  const lockup = { id: `g:${++n}`, name: 'Group', type: 'GROUP', children: [text('Bryony & the', 400, 300, 244, 30, big), text('Blissful', 537, 340, 138, 30, big), text('Bungalow', 400, 377, 186, 30, big)], ...box(400, 300, 275, 107) };
  const out = frameToLayout(slide([frame([text('Centre aligned', 230, 230, 300, 11), lockup], 200, 200, 670, 600, { fills: [{ type: 'SOLID', color: { r: 0.96, g: 0.97, b: 0.96, a: 1 } }] })]), { grid12: true })!;
  assert.ok(!els(out).some((e) => /Blissful/.test(e.text || '')));
  assert.ok(out.visuals.some((v) => v.nodeId === lockup.id));
});

test('a construction drawing (guide lines crossing over a logo) comes in whole, as one picture', () => {
  const line = (x: number, y: number, w: number, h: number) => ({ id: `l:${++n}`, name: 'Line', type: 'LINE', strokes: [{ type: 'SOLID', color: { r: 0.8, g: 0.9, b: 0.85 } }], strokeWeight: 1, ...box(x, y, w, h) });
  const d = frame([line(300, 300, 800, 0), line(300, 450, 800, 0), line(400, 250, 0, 500), pic(500, 300, 300, 100), text('BY APPOINTMENT', 550, 600, 200, 20)], 250, 250, 900, 500, { fills: [{ type: 'SOLID', color: { r: 0.95, g: 0.96, b: 0.95, a: 1 } }] });
  const out = frameToLayout(slide([d]), { grid12: true })!;
  assert.ok(out.visuals.some((v) => v.nodeId === d.id));
  assert.ok(!els(out).some((e) => /APPOINTMENT/.test(e.text || '')));
});

test('a line of words just under a logo, less than a grid row apart, stays under it rather than on top of it', () => {
  const logo = { id: `v:${++n}`, name: 'Logo', type: 'VECTOR', fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 } }], ...box(800, 700, 278, 55) };
  const b = frameToLayout(slide([text('Crafting atmosphere since 1875', 790, 787, 300, 26), logo]), { grid12: true })!.block;
  const words = b.items!.find((it) => it.els!.some((e) => /Crafting/.test(e.text || '')))!;
  const mark = b.items!.find((it) => it.els!.some((e) => e.look?.fill?.media?.nodeId === logo.id))!;
  assert.ok(words.row! >= mark.row! + mark.h!);
});

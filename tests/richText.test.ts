import { test } from 'node:test'; import assert from 'node:assert/strict';
import { segments, fromSegs, paragraphs, lineHtml, plainText } from '../lib/richText.ts';

test('bold and italic runs', () => assert.deepEqual(segments('a <b>bold <i>both</i></b> <i>it</i>'), [{ t: 'a ' }, { t: 'bold ', b: true }, { t: 'both', b: true, i: true }, { t: ' ' }, { t: 'it', i: true }]));
test('unknown tags are words', () => assert.deepEqual(segments('<p>x</p> 3 < 4'), [{ t: '<p>x</p> 3 < 4' }]));
test('runs back to markup, spaces outside tags', () => assert.equal(fromSegs([{ t: 'a ' }, { t: 'bold ', b: true }, { t: 'both', b: true, i: true }, { t: ' end' }]), 'a <b>bold <i>both</i></b> end'));
test('round trip', () => { const t = 'One <b>two</b> <i>three <b>four</b></i>'; assert.equal(fromSegs(segments(t)), 'One <b>two</b> <i>three</i> <b><i>four</i></b>'); assert.equal(plainText(t), 'One two three four'); });
test('soft returns as line breaks', () => assert.equal(lineHtml('a <b>b</b> & c'), 'a<br><b>b</b> &amp; c'));
test('blank lines kept only with Figma spacing', () => { assert.deepEqual(paragraphs('\nA\n\nB\n\n', true), ['A', '', 'B']); assert.deepEqual(paragraphs('A\n\nB', false), ['A', 'B']); });

import { textProps, LP_PICK, LP_FONT } from '../lib/textStyle.ts';
import { systemCss, defaultSystem } from '../lib/guideSystem.ts';
test("the import's stand-in typeface gives way to the text style", () => { assert.equal(textProps({ font: 'lp', size: 16 }).style?.fontFamily, undefined); assert.equal(textProps({ font: LP_PICK }).style?.fontFamily, LP_FONT); assert.equal(textProps({ font: 'body' }).style?.fontFamily, 'var(--font-body, var(--font))'); });
test('Labs platform type only until the styles are set', () => { const s = defaultSystem({ fonts: [{ role: 'body', name: 'Picolo' }] }); assert.match(systemCss(s), /\.lp-type/); assert.doesNotMatch(systemCss({ ...s, edited: true }), /\.lp-type/); });

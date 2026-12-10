import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { slidesPlugin } from '../lib/figmaDeck.ts';

// The Figma plug-in run against a stand-in for Figma's API, with a deck read off two test slides in a browser
type N = Record<string, any>;
function run(editorType: 'figma' | 'slides') {
  const files = unzipSync(slidesPlugin());
  const code = strFromU8(files['Slides from Lost Property/code.js']);
  const manifest = JSON.parse(strFromU8(files['Slides from Lost Property/manifest.json']));
  const sent: N[] = [];
  const made: N[] = [];
  const mk = (type: string): N => {
    const n: N = { type, children: [], x: 0, y: 0, width: 100, height: 100, name: '', ranges: [],
      resize(w: number, h: number) { assert.ok(w > 0 && h > 0, `size ${w} × ${h}`); this.width = w; this.height = h; },
      rescale(s: number) { assert.ok(s > 0); this.width *= s; this.height *= s; },
      appendChild(c: N) { this.children.push(c); },
      setRangeFontName(a: number, b: number, f: N) { this.ranges.push(['font', a, b, f.style]); }, setRangeFontSize() {}, setRangeFills(a: number, b: number) { this.ranges.push(['fill', a, b]); }, setRangeLetterSpacing() {}, setRangeTextDecoration() {} };
    made.push(n);
    return new Proxy(n, { set(t, k, v) {
      if (k === 'characters') assert.ok(t.fontName, 'the font is set before the words');
      if (k === 'layoutGrids') for (const g of v) assert.ok(g.sectionSize > 0 && g.count > 0);
      t[k as string] = v; return true;
    } });
  };
  let onmessage: (m: N) => Promise<void> = async () => {};
  const figma: N = { editorType, currentPage: mk('PAGE'), showUI() {},
    ui: { postMessage(m: N) { sent.push(m); }, set onmessage(f: typeof onmessage) { onmessage = f; } },
    listAvailableFontsAsync: async () => ['Regular', 'Bold', 'Italic'].map((style) => ({ fontName: { family: 'Inter', style } })).concat(['Regular', 'Bold'].map((style) => ({ fontName: { family: 'Georgia', style } }))),
    loadFontAsync: async () => {}, createPage: () => mk('PAGE'), setCurrentPageAsync: async (p: N) => { figma.currentPage = p; },
    createFrame: () => mk('FRAME'), createSlide: () => mk('SLIDE'), createRectangle: () => mk('RECTANGLE'), createText: () => mk('TEXT'),
    createImage: () => ({ hash: 'h' }), createNodeFromSvg: (s: string) => { assert.match(s, /<svg/); return mk('FRAME'); },
    group: (ns: N[]) => { const g = mk('GROUP'); g.children = ns; return g; }, notify() {}, viewport: { scrollAndZoomIntoView() {} } };
  new Function('figma', '__html__', code)(figma, '');
  const deck = JSON.parse(readFileSync(new URL('./fixtures/deck.json', import.meta.url), 'utf8'));
  const images: N = {};
  for (const [k, v] of Object.entries<N>(deck.images)) images[k] = v.type === 'svg' ? v.svg : Buffer.from(v.data, 'base64');
  delete deck.images;
  return { manifest, sent, made, go: () => onmessage({ op: 'build', deck, images }) };
}

test('in a design file, each slide is a 16:9 frame with the grid, its texts editable', async () => {
  const r = run('figma');
  await r.go();
  assert.deepEqual(r.sent.at(-1), { op: 'done', n: 2 });
  const frames = r.made.filter((n) => n.type === 'FRAME' && n.layoutGrids);
  assert.equal(frames.length, 2);
  assert.equal(frames[0].width, 1920); assert.equal(frames[0].height, 1080);
  assert.deepEqual(frames[0].layoutGrids.map((g: N) => [g.pattern, g.count]), [['COLUMNS', 22], ['ROWS', 11]]);
  assert.equal(frames[0].fills[0].type, 'GRADIENT_LINEAR');
  const texts = r.made.filter((n) => n.type === 'TEXT');
  assert.equal(texts[0].characters, 'Our brand\nguidelines');
  assert.equal(texts[0].fontName.style, 'Bold');
  assert.equal(texts[0].textCase, 'UPPER');
  assert.equal(texts[0].fontSize, 80);
  // The bold word in the paragraph keeps its weight and colour
  const para = texts.find((t) => t.characters.startsWith('The colour palette'))!;
  assert.deepEqual(para.ranges.map((x: unknown[]) => x[0]), ['font', 'fill']);
  // The cropped picture keeps its crop, the logo comes in as a vector
  const pic = r.made.find((n) => n.type === 'RECTANGLE' && n.fills?.[0]?.type === 'IMAGE')!;
  assert.equal(pic.fills[0].scaleMode, 'CROP');
  assert.ok(r.made.some((n) => n.type === 'GROUP' && n.name === 'Content'));
});

test('in Figma Slides, each slide is a slide', async () => {
  const r = run('slides');
  assert.deepEqual(r.manifest.editorType, ['figma', 'slides']);
  await r.go();
  assert.equal(r.made.filter((n) => n.type === 'SLIDE').length, 2);
  assert.equal(r.made.filter((n) => n.type === 'PAGE').length, 1);
});

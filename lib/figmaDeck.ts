// The PDF editor's slides for Figma: the deck file (Export → For Figma) holds every slide's frames, texts and
// pictures, read off the slides as the editor draws them. Claude builds it in a Figma file through Figma's connector,
// as 16:9 frames with the grid and editable text and pictures. Figma's own files (.fig, Figma Slides) can only be
// written by Figma. The plug-in below does the same build inside Figma; it's kept, but no longer offered in the editor.
import { zipSync, strToU8 } from 'fflate';

export type RGBA = { r: number; g: number; b: number; a: number };
export type Paint = { color: RGBA } | { gradient: { angle: number; stops: { pos: number; color: RGBA }[] } };
type Base = { x: number; y: number; w: number; h: number; opacity?: number; group?: string; name?: string };
/** A text's run in its own style, where it differs from the text's */
export type Run = { start: number; end: number; fonts?: string[]; weight?: number; italic?: boolean; size?: number; color?: RGBA; tracking?: number; underline?: boolean };
export type DeckNode =
  | (Base & { t: 'rect'; fill?: Paint; radius?: [number, number, number, number]; stroke?: { color: RGBA; weight: number } })
  | (Base & { t: 'image'; image: string; crop?: [number, number, number, number]; radius?: [number, number, number, number] })
  | (Base & { t: 'svg'; image: string })
  | (Base & { t: 'text'; text: string; fonts: string[]; weight: number; italic: boolean; size: number; lineHeight?: number; tracking: number; color: RGBA;
      align: 'LEFT' | 'CENTER' | 'RIGHT' | 'JUSTIFIED'; textCase?: 'UPPER' | 'LOWER' | 'TITLE' | 'SMALL_CAPS_FORCED'; underline?: boolean; runs?: Run[] });
export type DeckSlide = { name: string; fill?: Paint; nodes: DeckNode[] };
export type DeckImage = { type: 'png' | 'jpeg'; data: string } | { type: 'svg'; svg: string };
export type Deck = {
  lp: 'deck'; v: 1; name: string; width: number; height: number;
  grid: { cols: number; gutter: number; rows?: number; margins: { top: number; right: number; bottom: number; left: number } };
  images: Record<string, DeckImage>; slides: DeckSlide[];
};

// The plug-in. Kept free of backticks and template placeholders: it is written into the download as it is.
const CODE = String.raw`// Slides from Lost Property: builds a deck exported from the platform's PDF editor.
// In Figma (design files) each slide is a 1920 x 1080 frame with the PDF's grid; in Figma Slides, a slide.

figma.showUI(__html__, { width: 320, height: 188, title: 'Slides from Lost Property' });

var fontList = null;
var loaded = {};
var WEIGHTS = { thin: 100, hairline: 100, extralight: 200, ultralight: 200, light: 300, book: 400, regular: 400, normal: 400, roman: 400, '': 400, medium: 500, semibold: 600, demibold: 600, bold: 700, extrabold: 800, ultrabold: 800, heavy: 900, black: 900 };

function styleOf(style) {
  var s = style.toLowerCase();
  var italic = /italic|oblique/.test(s);
  var k = s.replace(/italic|oblique/g, '').replace(/[\s_-]/g, '');
  var w = WEIGHTS[k];
  return { w: w === undefined ? 400 : w, italic: italic };
}

async function fontFor(families, weight, italic) {
  if (!fontList) fontList = await figma.listAvailableFontsAsync();
  var tries = (families || []).concat(['Inter']);
  for (var i = 0; i < tries.length; i++) {
    var fam = String(tries[i]).toLowerCase();
    var mine = fontList.filter(function (f) { return f.fontName.family.toLowerCase() === fam; });
    if (!mine.length) continue;
    var best = null, score = Infinity;
    mine.forEach(function (f) {
      var st = styleOf(f.fontName.style);
      var sc = Math.abs(st.w - weight) + (st.italic === !!italic ? 0 : 1000);
      if (sc < score) { score = sc; best = f.fontName; }
    });
    var key = best.family + '|' + best.style;
    if (!loaded[key]) { await figma.loadFontAsync(best); loaded[key] = true; }
    return best;
  }
  var inter = { family: 'Inter', style: 'Regular' };
  await figma.loadFontAsync(inter);
  return inter;
}

function solid(c) { return { type: 'SOLID', color: { r: c.r, g: c.g, b: c.b }, opacity: c.a }; }
function paint(p) {
  if (p.color) return solid(p.color);
  var a = p.gradient.angle * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a);
  return {
    type: 'GRADIENT_LINEAR',
    gradientTransform: [[dx, dy, 0.5 - (dx * 0.5 + dy * 0.5)], [-dy, dx, 0.5 + dy * 0.5 - dx * 0.5]],
    gradientStops: p.gradient.stops.map(function (s) { return { position: s.pos, color: s.color }; })
  };
}

function place(node, n) {
  node.x = n.x; node.y = n.y;
  if (n.opacity !== undefined && n.opacity < 1) node.opacity = n.opacity;
  if (n.name) node.name = n.name;
}

async function build(n, images, hashes) {
  if (n.t === 'rect') {
    var r = figma.createRectangle();
    r.resize(Math.max(0.01, n.w), Math.max(0.01, n.h));
    r.fills = n.fill ? [paint(n.fill)] : [];
    if (n.stroke) { r.strokes = [solid(n.stroke.color)]; r.strokeWeight = n.stroke.weight; r.strokeAlign = 'INSIDE'; }
    if (n.radius) { r.topLeftRadius = n.radius[0]; r.topRightRadius = n.radius[1]; r.bottomRightRadius = n.radius[2]; r.bottomLeftRadius = n.radius[3]; }
    place(r, n);
    return r;
  }
  if (n.t === 'image') {
    var img = images[n.image];
    if (!img) return null;
    if (!hashes[n.image]) hashes[n.image] = figma.createImage(img).hash;
    var p = figma.createRectangle();
    p.resize(Math.max(0.01, n.w), Math.max(0.01, n.h));
    var c = n.crop;
    var whole = !c || (c[0] < 0.001 && c[1] < 0.001 && c[2] > 0.999 && c[3] > 0.999);
    p.fills = [whole ? { type: 'IMAGE', imageHash: hashes[n.image], scaleMode: 'FILL' }
      : { type: 'IMAGE', imageHash: hashes[n.image], scaleMode: 'CROP', imageTransform: [[c[2], 0, c[0]], [0, c[3], c[1]]] }];
    if (n.radius) { p.topLeftRadius = n.radius[0]; p.topRightRadius = n.radius[1]; p.bottomRightRadius = n.radius[2]; p.bottomLeftRadius = n.radius[3]; }
    p.name = n.name || 'Image';
    place(p, n);
    return p;
  }
  if (n.t === 'svg') {
    var svg = images[n.image];
    if (typeof svg !== 'string') return null;
    var v = figma.createNodeFromSvg(svg);
    if (v.width > 0 && v.height > 0) v.rescale(Math.min(n.w / v.width, n.h / v.height));
    v.name = n.name || 'Logo';
    place(v, n);
    return v;
  }
  if (n.t === 'text') {
    var t = figma.createText();
    var font = await fontFor(n.fonts, n.weight, n.italic);
    t.fontName = font;
    t.characters = n.text;
    t.fontSize = Math.max(1, n.size);
    t.lineHeight = n.lineHeight ? { unit: 'PIXELS', value: n.lineHeight } : { unit: 'AUTO' };
    t.letterSpacing = { unit: 'PIXELS', value: n.tracking || 0 };
    t.fills = [solid(n.color)];
    t.textAlignHorizontal = n.align;
    if (n.textCase) t.textCase = n.textCase;
    if (n.underline) t.textDecoration = 'UNDERLINE';
    var runs = n.runs || [];
    for (var i = 0; i < runs.length; i++) {
      var u = runs[i];
      if (u.end <= u.start) continue;
      if (u.fonts || u.weight !== undefined || u.italic !== undefined) t.setRangeFontName(u.start, u.end, await fontFor(u.fonts || n.fonts, u.weight !== undefined ? u.weight : n.weight, u.italic !== undefined ? u.italic : n.italic));
      if (u.size) t.setRangeFontSize(u.start, u.end, u.size);
      if (u.color) t.setRangeFills(u.start, u.end, [solid(u.color)]);
      if (u.tracking !== undefined) t.setRangeLetterSpacing(u.start, u.end, { unit: 'PIXELS', value: u.tracking });
      if (u.underline) t.setRangeTextDecoration(u.start, u.end, 'UNDERLINE');
    }
    t.textAutoResize = 'HEIGHT';
    t.resize(Math.max(1, n.w), Math.max(1, n.h));
    t.textAutoResize = 'HEIGHT';
    place(t, n);
    return t;
  }
  return null;
}

function grids(deck) {
  var g = deck.grid, m = g.margins, out = [];
  var colW = (deck.width - m.left - m.right - g.gutter * (g.cols - 1)) / g.cols;
  out.push({ pattern: 'COLUMNS', alignment: 'MIN', gutterSize: g.gutter, count: g.cols, sectionSize: colW, offset: m.left, visible: true, color: { r: 0.894, g: 0, b: 0.486, a: 0.08 } });
  if (g.rows) {
    var rowH = (deck.height - m.top - m.bottom - g.gutter * (g.rows - 1)) / g.rows;
    out.push({ pattern: 'ROWS', alignment: 'MIN', gutterSize: g.gutter, count: g.rows, sectionSize: rowH, offset: m.top, visible: true, color: { r: 0.894, g: 0, b: 0.486, a: 0.05 } });
  }
  return out;
}

async function buildDeck(deck, images) {
  var slides = figma.editorType === 'slides';
  var page = null;
  if (!slides) {
    page = figma.createPage();
    page.name = deck.name;
    await figma.setCurrentPageAsync(page);
  }
  var hashes = {}, made = [], gap = 160, perRow = 5;
  for (var i = 0; i < deck.slides.length; i++) {
    var s = deck.slides[i];
    figma.ui.postMessage({ op: 'progress', n: i + 1, of: deck.slides.length });
    var box;
    if (slides) box = figma.createSlide();
    else {
      box = figma.createFrame();
      box.resize(deck.width, deck.height);
      box.x = (i % perRow) * (deck.width + gap);
      box.y = Math.floor(i / perRow) * (deck.height + gap);
      box.clipsContent = true;
      page.appendChild(box);
    }
    box.name = s.name;
    box.fills = s.fill ? [paint(s.fill)] : [solid({ r: 1, g: 1, b: 1, a: 1 })];
    try { box.layoutGrids = grids(deck); } catch (e) { /* a slide without layout grids */ }
    // Each zone of the slide (its header, its content, the logo) is a group of its own
    var groups = {};
    for (var j = 0; j < s.nodes.length; j++) {
      var n = s.nodes[j];
      var node = null;
      try { node = await build(n, images, hashes); } catch (e) { node = null; }
      if (!node) continue;
      box.appendChild(node);
      if (n.group) (groups[n.group] = groups[n.group] || []).push(node);
    }
    Object.keys(groups).forEach(function (k) {
      if (groups[k].length < 2) { groups[k][0].name = groups[k][0].name || k; return; }
      var g = figma.group(groups[k], box);
      g.name = k;
    });
    made.push(box);
  }
  if (!slides) { figma.currentPage.selection = made; figma.viewport.scrollAndZoomIntoView(made); }
  return made.length;
}

figma.ui.onmessage = async function (m) {
  if (!m || m.op !== 'build') return;
  try {
    var n = await buildDeck(m.deck, m.images);
    figma.ui.postMessage({ op: 'done', n: n });
    figma.notify(n + ' slides from ' + m.deck.name);
  } catch (e) {
    figma.ui.postMessage({ op: 'error', error: (e && e.message) || String(e) });
  }
};
`;

const UI = String.raw`<!doctype html>
<html><head><meta charset="utf-8"><style>
  body { font: 12px/1.4 Inter, system-ui, sans-serif; margin: 0; padding: 16px; color: #111; }
  button { font: inherit; font-weight: 600; width: 100%; padding: 10px 12px; border-radius: 8px; border: 0; background: #111; color: #fff; cursor: pointer; }
  button:disabled { opacity: .5; cursor: default; }
  p { margin: 12px 0 0; color: #666; }
  input { display: none; }
</style></head><body>
  <button id="pick">Choose a deck file</button>
  <input id="file" type="file" accept=".json,application/json">
  <p id="msg">Export it from the PDF editor: Export, Figma.</p>
<script>
  var pick = document.getElementById('pick'), file = document.getElementById('file'), msg = document.getElementById('msg');
  pick.onclick = function () { file.click(); };
  function bytes(b64) { var s = atob(b64), out = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }
  file.onchange = async function () {
    var f = file.files && file.files[0]; if (!f) return;
    pick.disabled = true; msg.textContent = 'Reading ' + f.name + '…';
    try {
      var deck = JSON.parse(await f.text());
      if (!deck || deck.lp !== 'deck') throw new Error('That isn’t a deck from the PDF editor.');
      var images = {};
      Object.keys(deck.images || {}).forEach(function (k) { var im = deck.images[k]; images[k] = im.type === 'svg' ? im.svg : bytes(im.data); });
      delete deck.images;
      parent.postMessage({ pluginMessage: { op: 'build', deck: deck, images: images } }, '*');
    } catch (e) { msg.textContent = (e && e.message) || String(e); pick.disabled = false; }
    file.value = '';
  };
  onmessage = function (e) {
    var m = e.data && e.data.pluginMessage; if (!m) return;
    if (m.op === 'progress') msg.textContent = 'Slide ' + m.n + ' of ' + m.of + '…';
    if (m.op === 'done') { msg.textContent = m.n + ' slides made.'; pick.disabled = false; }
    if (m.op === 'error') { msg.textContent = m.error; pick.disabled = false; }
  };
</script></body></html>`;

/** The plug-in as a zip, ready to unzip and import into Figma's desktop app */
export function slidesPlugin(): Uint8Array {
  const manifest = {
    name: 'Slides from Lost Property',
    id: 'lost-property-slides',
    api: '1.0.0',
    main: 'code.js',
    ui: 'ui.html',
    editorType: ['figma', 'slides'],
    documentAccess: 'dynamic-page',
    networkAccess: { allowedDomains: ['none'] }
  };
  const readme = [
    'Slides from Lost Property',
    '',
    'To add it (once, in Figma’s desktop app):',
    '1. Unzip this folder somewhere you’ll keep it.',
    '2. In any Figma file: Menu → Plugins → Development → Import plugin from manifest…, and choose manifest.json in this folder.',
    '',
    'To bring in a deck:',
    '1. In the PDF editor: Export → Figma. A deck file downloads.',
    '2. In a Figma design file or a Figma Slides file: Plugins → Development → Slides from Lost Property, and choose the deck file.',
    '',
    'In a design file each slide is a 1920 × 1080 frame with the grid, on a new page. In Figma Slides each is a slide.',
    'Texts are editable in the brand’s typeface if it’s installed on this computer (Inter otherwise). Save it as a .fig with File → Save local copy.',
    ''
  ].join('\n');
  const dir = 'Slides from Lost Property/';
  return zipSync({ [dir + 'manifest.json']: strToU8(JSON.stringify(manifest, null, 2)), [dir + 'code.js']: strToU8(CODE), [dir + 'ui.html']: strToU8(UI), [dir + 'README.txt']: strToU8(readme) }, { level: 6 });
}

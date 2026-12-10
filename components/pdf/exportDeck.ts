'use client';
// The PDF editor's exports, made in the browser from the slides as the editor draws them (a full-size copy of each
// slide, kept off screen while exporting):
// - the PDF: each slide drawn as a picture at 1.5× and put on a 16 × 9 inch page, downloaded as one file;
// - the deck for Figma: each slide read off as its frames, texts and pictures, in slide pixels, for the Figma plug-in.
import { SLIDE_H, SLIDE_W, type PdfSettings } from '@/lib/pdf';
import { pdfFromJpegs, type PdfPage } from '@/lib/pdfFile';
import type { Deck, DeckImage, DeckNode, DeckSlide, Paint, RGBA, Run } from '@/lib/figmaDeck';

type Box = { x: number; y: number; w: number; h: number };
type Step = (n: number, of: number) => void;

export function download(data: Uint8Array | string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** File names keep to letters, numbers, spaces and a few marks */
export const fileName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Slides';

// ---------- PDF

const webkit = () => typeof navigator !== 'undefined' && /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);

export async function slidesPdf(slides: HTMLElement[], title: string, step: Step): Promise<Uint8Array> {
  const { toCanvas, getFontEmbedCSS } = await import('html-to-image');
  const host = slides[0]?.parentElement?.parentElement || document.body;
  const fontEmbedCSS = await getFontEmbedCSS(host).catch(() => '');
  const pages: PdfPage[] = [];
  const opts = { width: SLIDE_W, height: SLIDE_H, pixelRatio: 1.5, fontEmbedCSS, backgroundColor: '#ffffff', cacheBust: false };
  for (let i = 0; i < slides.length; i++) {
    step(i + 1, slides.length);
    // Safari draws a slide's pictures only once they've been drawn before, so it draws each slide twice
    if (webkit()) await toCanvas(slides[i], opts).catch(() => null);
    const canvas = await toCanvas(slides[i], opts);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.92));
    if (!blob) throw new Error('A slide couldn’t be drawn.');
    pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height });
    canvas.width = canvas.height = 0;
  }
  return pdfFromJpegs(pages, { w: 1152, h: 648 }, title);
}

// ---------- Deck for Figma

function rgba(s: string | null | undefined): RGBA | null {
  if (!s || s === 'transparent') return null;
  let m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(s);
  if (m) {
    const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { r: +m[1] / 255, g: +m[2] / 255, b: +m[3] / 255, a };
  }
  m = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(s);
  if (m) {
    const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { r: +m[1], g: +m[2], b: +m[3], a };
  }
  return null;
}

/** A background: its colour, or its linear gradient (as the PDF's gradients are written) */
function background(cs: CSSStyleDeclaration): Paint | null {
  const bi = cs.backgroundImage;
  if (bi && bi.startsWith('linear-gradient(')) {
    const inner = bi.slice(16, -1);
    const parts = inner.split(/,(?![^(]*\))/).map((x) => x.trim());
    let angle = 180;
    if (/^-?[\d.]+deg$/.test(parts[0])) angle = parseFloat(parts.shift()!);
    else if (parts[0].startsWith('to ')) {
      const d = parts.shift()!;
      angle = d.includes('right') ? (d.includes('top') ? 45 : d.includes('bottom') ? 135 : 90) : d.includes('left') ? (d.includes('top') ? 315 : d.includes('bottom') ? 225 : 270) : d.includes('top') ? 0 : 180;
    }
    const stops = parts.map((p, i) => {
      const at = /\s([\d.]+)%$/.exec(p);
      const color = rgba(at ? p.slice(0, at.index).trim() : p);
      return color ? { pos: at ? parseFloat(at[1]) / 100 : parts.length > 1 ? i / (parts.length - 1) : 0, color } : null;
    }).filter((x): x is { pos: number; color: RGBA } => !!x);
    if (stops.length >= 2) return { gradient: { angle, stops } };
    if (stops.length === 1) return { color: stops[0].color };
  }
  const c = rgba(cs.backgroundColor);
  return c && c.a > 0 ? { color: c } : null;
}

/** How much an element is zoomed (the guide's sections are drawn at web scale and zoomed up to the slide) */
function zoomOf(el: Element): number {
  const z = (el as Element & { currentCSSZoom?: number }).currentCSSZoom;
  if (typeof z === 'number' && z > 0) return z;
  const h = el as HTMLElement;
  if (h.offsetWidth > 0) return h.getBoundingClientRect().width / h.offsetWidth;
  return 1;
}

const meet = (a: Box, b: Box): Box | null => {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), r = Math.min(a.x + a.w, b.x + b.w), btm = Math.min(a.y + a.h, b.y + b.h);
  return r - x > 0.5 && btm - y > 0.5 ? { x, y, w: r - x, h: btm - y } : null;
};
const px = (v: string) => parseFloat(v) || 0;
const r2 = (n: number) => Math.round(n * 100) / 100;

const INLINE = new Set(['inline', 'inline-block', 'contents']);
/** An element whose contents are all words (and inline styling of them): it becomes one text */
function wordsOnly(el: Element): boolean {
  let any = false;
  for (const n of Array.from(el.childNodes)) {
    if (n.nodeType === Node.TEXT_NODE) { if (n.textContent?.trim()) any = true; continue; }
    if (n.nodeType !== Node.ELEMENT_NODE) continue;
    const c = n as Element;
    if (c.tagName === 'BR') continue;
    if (['IMG', 'SVG', 'VIDEO', 'CANVAS', 'svg'].includes(c.tagName)) return false;
    const d = getComputedStyle(c).display;
    if (d === 'none') continue;
    if (!INLINE.has(d) || !wordsOnly(c)) return false;
    if (c.textContent?.trim()) any = true;
  }
  return any;
}

type TextStyle = { fonts: string[]; weight: number; italic: boolean; size: number; color: RGBA; tracking: number; underline: boolean };
function textStyle(cs: CSSStyleDeclaration, z: number): TextStyle {
  // The family list without the platform's own names for the brand's files (brand-display and so on): Figma knows
  // the typeface by its real name
  const fonts = cs.fontFamily.split(',').map((f) => f.trim().replace(/^["']|["']$/g, '')).filter((f) => f && !/^brand-/.test(f) && !/^(serif|sans-serif|monospace|system-ui|cursive|fantasy|-apple-system|BlinkMacSystemFont)$/i.test(f));
  return {
    fonts, weight: parseInt(cs.fontWeight) || 400, italic: cs.fontStyle === 'italic' || cs.fontStyle.startsWith('oblique'),
    size: r2(px(cs.fontSize) * z), color: rgba(cs.color) || { r: 0, g: 0, b: 0, a: 1 },
    tracking: cs.letterSpacing === 'normal' ? 0 : r2(px(cs.letterSpacing) * z), underline: cs.textDecorationLine.includes('underline')
  };
}
const sameColour = (a: RGBA, b: RGBA) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) + Math.abs(a.a - b.a) < 0.01;

/** The words of an element as one text, with runs where inline styling changes them */
function wordsOf(el: Element, base: TextStyle, z: number, sentence: boolean): { text: string; runs: Run[] } {
  let text = '';
  const runs: Run[] = [];
  const walk = (node: Node, st: TextStyle) => {
    for (const n of Array.from(node.childNodes)) {
      if (n.nodeType === Node.TEXT_NODE) {
        let s = (n.textContent || '').replace(/\s+/g, ' ');
        if (!text || text.endsWith('\n') || text.endsWith(' ')) s = s.replace(/^ /, '');
        if (!s) continue;
        const start = text.length; text += s;
        const run: Run = { start, end: text.length };
        if (st.fonts.join() !== base.fonts.join()) run.fonts = st.fonts;
        if (st.weight !== base.weight) run.weight = st.weight;
        if (st.italic !== base.italic) run.italic = st.italic;
        if (Math.abs(st.size - base.size) > 0.1) run.size = st.size;
        if (!sameColour(st.color, base.color)) run.color = st.color;
        if (Math.abs(st.tracking - base.tracking) > 0.01) run.tracking = st.tracking;
        if (st.underline && !base.underline) run.underline = true;
        if (Object.keys(run).length > 2) runs.push(run);
      } else if (n.nodeType === Node.ELEMENT_NODE) {
        const c = n as Element;
        if (c.tagName === 'BR') { text = text.replace(/ $/, '') + '\n'; continue; }
        const cs = getComputedStyle(c);
        if (cs.display === 'none') continue;
        walk(c, textStyle(cs, z * zoomOf(c) / zoomOf(el)));
      }
    }
  };
  walk(el, base);
  text = text.replace(/ +$/, '');
  if (sentence) text = text.toLowerCase().replace(/^\s*\S/, (c) => c.toUpperCase());
  return { text, runs: runs.filter((r) => r.start < text.length).map((r) => ({ ...r, end: Math.min(r.end, text.length) })) };
}

const ALIGN: Record<string, 'LEFT' | 'CENTER' | 'RIGHT' | 'JUSTIFIED'> = { left: 'LEFT', start: 'LEFT', center: 'CENTER', right: 'RIGHT', end: 'RIGHT', justify: 'JUSTIFIED' };
const CASE: Record<string, 'UPPER' | 'LOWER' | 'TITLE'> = { uppercase: 'UPPER', lowercase: 'LOWER', capitalize: 'TITLE' };

/** Where a picture is drawn in its box: its own size and position by object-fit and object-position */
function drawn(img: HTMLImageElement, r: Box, cs: CSSStyleDeclaration): Box {
  const nw = img.naturalWidth, nh = img.naturalHeight;
  if (!nw || !nh) return r;
  const fit = cs.objectFit;
  let s = 1;
  if (fit === 'fill') return r;
  if (fit === 'cover') s = Math.max(r.w / nw, r.h / nh);
  else if (fit === 'contain') s = Math.min(r.w / nw, r.h / nh);
  else if (fit === 'scale-down') s = Math.min(1, Math.min(r.w / nw, r.h / nh)) * zoomOf(img);
  else s = zoomOf(img);
  const w = nw * s, h = nh * s;
  const [ax, ay] = (cs.objectPosition || '50% 50%').split(/\s+/).map((v, i) => (v.endsWith('%') ? parseFloat(v) / 100 : v === 'left' || v === 'top' ? 0 : v === 'right' || v === 'bottom' ? 1 : v === 'center' ? 0.5 : (px(v) * zoomOf(img)) / ((i ? r.h - h : r.w - w) || 1)));
  return { x: r.x + (r.w - w) * (ax ?? 0.5), y: r.y + (r.h - h) * (ay ?? 0.5), w, h };
}

/** Reads one slide (the full-size copy) into the deck's frames, texts and pictures */
function readSlide(root: HTMLElement, name: string, want: (src: string) => string): DeckSlide {
  const o = root.getBoundingClientRect();
  const k = SLIDE_W / (o.width || SLIDE_W);
  const rel = (b: DOMRect | Box): Box => ('left' in b ? { x: (b.left - o.left) * k, y: (b.top - o.top) * k, w: b.width * k, h: b.height * k } : b);
  const nodes: DeckNode[] = [];
  const full: Box = { x: 0, y: 0, w: SLIDE_W, h: SLIDE_H };
  const rootCs = getComputedStyle(root);
  const slide: DeckSlide = { name, fill: background(rootCs) || undefined, nodes };
  const zoneOf = (el: Element) => {
    const z = el.closest('[data-zone],[data-fix],[data-add]') as HTMLElement | null;
    if (!z || !root.contains(z)) return undefined;
    if (z.dataset.zone) return z.dataset.zone === 'head' ? 'Header' : 'Content';
    if (z.dataset.add) return 'Added ' + z.dataset.add.slice(0, 4);
    return ({ logo: 'Logo', header: 'Chapter', page: 'Page number' } as Record<string, string>)[z.dataset.fix || ''] || 'Words';
  };

  const visit = (el: Element, clip: Box, op: number) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || (cs.visibility === 'hidden' && !el.children.length)) return;
    const o2 = op * (parseFloat(cs.opacity) || (cs.opacity === '0' ? 0 : 1));
    if (o2 < 0.005) return;
    const r = rel(el.getBoundingClientRect());
    const z = zoomOf(el);
    const group = zoneOf(el);
    const seen = meet(r, clip);
    const hidden = cs.visibility === 'hidden';
    const extra = { ...(o2 < 0.999 ? { opacity: r2(o2) } : {}), ...(group ? { group } : {}) };
    const radius = (): [number, number, number, number] | undefined => {
      const v = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map((x) => r2(Math.min(px(x) * z, Math.min(r.w, r.h) / 2)));
      return v.some((x) => x > 0) ? v as [number, number, number, number] : undefined;
    };

    if (el.tagName === 'IMG') {
      const img = el as HTMLImageElement; const src = img.currentSrc || img.src;
      if (!src || !seen || hidden) return;
      const d = drawn(img, r, cs);
      const v = meet(d, meet(r, clip) || r);
      if (!v) return;
      const id = want(src);
      const svg = /\.svg(\?|$)/i.test(src) || src.startsWith('data:image/svg');
      if (svg) { nodes.push({ t: 'svg', image: id, x: r2(d.x), y: r2(d.y), w: r2(d.w), h: r2(d.h), name: img.alt || undefined, ...extra }); return; }
      nodes.push({ t: 'image', image: id, x: r2(v.x), y: r2(v.y), w: r2(v.w), h: r2(v.h), crop: [(v.x - d.x) / d.w, (v.y - d.y) / d.h, v.w / d.w, v.h / d.h].map((x) => Math.round(x * 10000) / 10000) as [number, number, number, number], radius: radius(), name: img.alt || undefined, ...extra });
      return;
    }
    if (el.tagName === 'VIDEO' || el.tagName === 'IFRAME') {
      if (seen && !hidden) nodes.push({ t: 'rect', x: r2(seen.x), y: r2(seen.y), w: r2(seen.w), h: r2(seen.h), fill: { color: { r: 0.9, g: 0.9, b: 0.9, a: 1 } }, name: 'Video', ...extra });
      return;
    }
    if (el.tagName.toLowerCase() === 'svg') {
      if (!seen || hidden) return;
      const copy = el.cloneNode(true) as SVGElement;
      copy.setAttribute('width', String(r.w)); copy.setAttribute('height', String(r.h));
      if (!copy.getAttribute('xmlns')) copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      const html = copy.outerHTML.replace(/currentColor/g, cs.color);
      nodes.push({ t: 'svg', image: want('svg:' + html), x: r2(r.x), y: r2(r.y), w: r2(r.w), h: r2(r.h), ...extra });
      return;
    }

    // The element's own fill and border
    if (el !== root && seen && !hidden) {
      const fill = background(cs);
      const bw = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map((x) => px(x) * z);
      const bc = [cs.borderTopColor, cs.borderRightColor, cs.borderBottomColor, cs.borderLeftColor].map(rgba);
      const bs = [cs.borderTopStyle, cs.borderRightStyle, cs.borderBottomStyle, cs.borderLeftStyle];
      const on = bw.map((w, i) => w > 0 && bs[i] !== 'none' && bs[i] !== 'hidden' && !!bc[i] && bc[i]!.a > 0);
      const allSame = on.every(Boolean) && bw.every((w) => Math.abs(w - bw[0]) < 0.01) && bc.every((c) => sameColour(c!, bc[0]!));
      if (fill || allSame) nodes.push({ t: 'rect', x: r2(seen.x), y: r2(seen.y), w: r2(seen.w), h: r2(seen.h), ...(fill ? { fill } : {}), ...(allSame ? { stroke: { color: bc[0]!, weight: r2(bw[0]) } } : {}), radius: radius(), name: fill ? 'Fill' : 'Frame', ...extra });
      if (!allSame) on.forEach((yes, i) => {
        if (!yes) return;
        const w = bw[i], line = i === 0 ? { x: r.x, y: r.y, w: r.w, h: w } : i === 1 ? { x: r.x + r.w - w, y: r.y, w, h: r.h } : i === 2 ? { x: r.x, y: r.y + r.h - w, w: r.w, h: w } : { x: r.x, y: r.y, w, h: r.h };
        const v = meet(line, clip);
        if (v) nodes.push({ t: 'rect', x: r2(v.x), y: r2(v.y), w: r2(v.w), h: r2(v.h), fill: { color: bc[i]! }, name: 'Line', ...extra });
      });
    }
    const inner = cs.overflowX !== 'visible' || cs.overflowY !== 'visible' ? (meet(clip, r) || { ...r, w: 0, h: 0 }) : clip;
    if (inner.w <= 0) return;

    const text = (node: Node, box: Box, from: Element) => {
      const fcs = getComputedStyle(from);
      if (fcs.visibility === 'hidden') return;
      const st = textStyle(fcs, zoomOf(from));
      const sentence = !!from.closest('[class*="pd2-t-"]') && getComputedStyle(from, '::first-letter').textTransform === 'uppercase' && fcs.textTransform === 'lowercase';
      const { text: words, runs } = node === from ? wordsOf(from, st, zoomOf(from), sentence) : { text: (node.textContent || '').replace(/\s+/g, ' ').trim(), runs: [] };
      if (!words || !meet(box, clip)) return;
      const lh = fcs.lineHeight === 'normal' ? undefined : r2(px(fcs.lineHeight) * zoomOf(from));
      const caps = fcs.fontVariantCaps === 'all-small-caps' ? 'SMALL_CAPS_FORCED' as const : sentence ? undefined : CASE[fcs.textTransform];
      nodes.push({ t: 'text', text: words, x: r2(box.x), y: r2(box.y), w: r2(box.w + 2), h: r2(box.h), fonts: st.fonts, weight: st.weight, italic: st.italic, size: st.size, lineHeight: lh, tracking: st.tracking,
        color: st.color, align: ALIGN[fcs.textAlign] || 'LEFT', ...(caps ? { textCase: caps } : {}), ...(st.underline ? { underline: true } : {}), ...(runs.length ? { runs } : {}), ...extra, ...(zoneOf(from) ? { group: zoneOf(from) } : {}) });
    };

    if (wordsOnly(el)) {
      // The text's box: the element's content box across, the words' own lines down
      const range = document.createRange(); range.selectNodeContents(el);
      const lines = rel(range.getBoundingClientRect());
      const left = (px(cs.paddingLeft) + px(cs.borderLeftWidth)) * z, right = (px(cs.paddingRight) + px(cs.borderRightWidth)) * z;
      const top = (px(cs.paddingTop) + px(cs.borderTopWidth)) * z, bottom = (px(cs.paddingBottom) + px(cs.borderBottomWidth)) * z;
      // A block's lines start at its content box (Figma spaces the first line by the line height as the browser does)
      const box = cs.display.startsWith('inline') ? lines : { x: r.x + left, y: r.y + top, w: Math.max(lines.w, r.w - left - right), h: Math.max(lines.h, r.h - top - bottom) };
      text(el, box, el);
      return;
    }
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) {
        const range = document.createRange(); range.selectNodeContents(n);
        text(n, rel(range.getBoundingClientRect()), el);
      } else if (n.nodeType === Node.ELEMENT_NODE) visit(n as Element, inner, o2);
    }
  };
  visit(root, full, 1);
  return slide;
}

/** A picture for Figma: SVG as its code (so it stays a vector), anything else as PNG or JPEG no larger than Figma takes */
async function imageFor(src: string): Promise<DeckImage | null> {
  if (src.startsWith('svg:')) return { type: 'svg', svg: src.slice(4) };
  const res = await fetch(src).catch(() => null);
  if (!res?.ok) return null;
  const blob = await res.blob();
  if (blob.type.includes('svg') || /\.svg(\?|$)/i.test(src)) return { type: 'svg', svg: await blob.text() };
  const bmp = await createImageBitmap(blob).catch(() => null);
  if (!bmp) return null;
  const s = Math.min(1, 4096 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s));
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  const png = /png|gif|webp/.test(blob.type);
  const out = await new Promise<Blob | null>((ok) => c.toBlob(ok, png ? 'image/png' : 'image/jpeg', 0.9));
  c.width = c.height = 0;
  if (!out) return null;
  const bytes = new Uint8Array(await out.arrayBuffer());
  let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { type: png ? 'png' : 'jpeg', data: btoa(bin) };
}

export async function slidesDeck(slides: { el: HTMLElement; name: string }[], cfg: PdfSettings, name: string, step: Step): Promise<Deck> {
  const ids = new Map<string, string>();
  const want = (src: string) => { let id = ids.get(src); if (!id) { id = 'i' + ids.size; ids.set(src, id); } return id; };
  const out: DeckSlide[] = slides.map((s) => readSlide(s.el, s.name, want));
  const images: Record<string, DeckImage> = {};
  let n = 0;
  for (const [src, id] of ids) {
    step(++n, ids.size);
    const im = await imageFor(src).catch(() => null);
    if (im) images[id] = im;
  }
  // A picture that couldn't be fetched is left as a grey box in its place
  for (const s of out) s.nodes = s.nodes.map((x) => ((x.t === 'image' || x.t === 'svg') && !images[x.image] ? { t: 'rect', x: x.x, y: x.y, w: x.w, h: x.h, fill: { color: { r: 0.9, g: 0.9, b: 0.9, a: 1 } }, name: 'Missing picture', group: x.group } : x));
  return { lp: 'deck', v: 1, name, width: SLIDE_W, height: SLIDE_H, grid: { cols: cfg.grid.cols, gutter: cfg.grid.gutter, ...(cfg.grid.rows ? { rows: cfg.grid.rows } : {}), margins: { ...cfg.margins } }, images, slides: out };
}

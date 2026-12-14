// Rebuilds a freely designed Figma page as it looks in Figma: every text box, frame and picture keeps its place on
// the page (as a grid with columns fitted to the page's own edges), every text keeps its exact style (typeface, size,
// weight, colour, opacity, line height, tracking, width), cards keep their fill, stroke and padding, and anything put
// together as a picture (a collage, type set over a photo, a mockup, a cropped image, an example with a cross through
// it) comes in as one locked image rather than being taken apart. Pure function over the REST node tree.

import { fromSegs, type Seg } from '@/lib/richText';
import { FIGMA_GRID } from '../grid12';
import { ownName, ratioOf, type Block, type BlockItem, type FNode, type FrameLook, type ItemEl, type TextStyle, type TextCase, type Visual, type SectionLayout } from './blocks';

type RN = FNode & {
  layoutMode?: 'NONE' | 'HORIZONTAL' | 'VERTICAL'; itemSpacing?: number; clipsContent?: boolean; layoutWrap?: 'NO_WRAP' | 'WRAP'; counterAxisSpacing?: number;
  paddingTop?: number; paddingRight?: number; paddingBottom?: number; paddingLeft?: number;
  cornerRadius?: number; strokeWeight?: number;
  layoutSizingHorizontal?: 'FIXED' | 'HUG' | 'FILL'; layoutSizingVertical?: 'FIXED' | 'HUG' | 'FILL'; counterAxisAlignItems?: string; primaryAxisAlignItems?: string;
  fills?: { type: string; visible?: boolean; opacity?: number; color?: { r: number; g: number; b: number; a?: number } }[];
  style?: { fontFamily?: string; fontWeight?: number; fontSize?: number; lineHeightPx?: number; letterSpacing?: number; textCase?: string;
    textAlignHorizontal?: string; textDecoration?: string; textAutoResize?: string; paragraphSpacing?: number; leadingTrim?: string; italic?: boolean };
  /** Mixed styles in a text: for each character, an id in the table of styles that differ from the text's own (0: none) */
  characterStyleOverrides?: number[]; styleOverrideTable?: Record<string, { fontWeight?: number; italic?: boolean }>;
};
type Box = { x: number; y: number; w: number; h: number };
type Kind = 'text' | 'stack' | 'card' | 'image' | 'graphic' | 'wrapper' | 'empty';

export type FaithfulOpts = {
  /** Repeating page furniture (page numbers, running heads), never content */ furniture?: Set<string>;
  /** Place the page on the 12-column grid with square rows (Labs: the 'grid12' stage), instead of the page's own columns */ grid12?: boolean;
  /** The project typeface role for a Figma font family; unknown families fall back to the platform's own typeface */
  fontRole?: (family: string) => string | undefined;
};

const IMG = new Set(['IMAGE', 'VIDEO']);
const DRAWN = new Set(['VECTOR', 'LINE', 'ELLIPSE', 'STAR', 'POLYGON', 'REGULAR_POLYGON', 'BOOLEAN_OPERATION']);
const visible = (n: RN) => n.visible !== false && n.opacity !== 0;
const kids = (n: RN) => ((n.children || []) as RN[]).filter(visible);
const boxOf = (n: RN): Box | null => { const b = n.absoluteBoundingBox; return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
const area = (b: Box) => Math.max(0, b.w) * Math.max(0, b.h);
const clip = (b: Box, f: Box): Box | null => { const x = Math.max(b.x, f.x), y = Math.max(b.y, f.y), r = Math.min(b.x + b.w, f.x + f.w), bt = Math.min(b.y + b.h, f.y + f.h); return r > x && bt > y ? { x, y, w: r - x, h: bt - y } : (b.h === 0 || b.w === 0) && r >= x && bt >= y ? { x, y, w: r - x, h: bt - y } : null; };
const overlap = (a: Box, b: Box) => { const c = clip(a, b); return c ? area(c) : 0; };
const hexOf = (c: { r: number; g: number; b: number }) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
const paint = (n: RN) => (n.fills || []).filter((f) => f.visible !== false && (f.opacity ?? 1) > 0);
const hasImage = (n: RN) => paint(n).some((f) => IMG.has(f.type));
const solidOf = (n: RN) => paint(n).find((f) => f.type === 'SOLID' && f.color);
const stroked = (n: RN) => (n.strokes || []).some((s) => s.visible !== false) && (n.strokeWeight ?? 1) > 0;
// Icon characters from a private font (SF Symbols, icon fonts) only draw in that font: they're left out
const PRIVATE = /[\uE000-\uF8FF]|[\uDB80-\uDBFF][\uDC00-\uDFFF]/g;
const isText = (n: RN) => n.type === 'TEXT' && !!(n.characters || '').replace(PRIVATE, '').trim();
// Figma's shift-return (U+2028) is a line break inside a paragraph. In short lines (labels, headlines, sign-offs) it's
// part of the design and kept; in running text it only set the rag for Figma's typeface, so the words flow on
const softBreaks = (t: string) => t.split('\n').map((p) => (p.split('\u2028').some((l) => l.trim().length > 55) ? p.replace(/\s*\u2028\s*/g, ' ') : p)).join('\n');
const words = (n: RN) => softBreaks((n.characters || '').replace(PRIVATE, '')).trim();
/** A text's words with the bold and italic set on parts of it in Figma, as <b> and <i> */
function richWords(n: RN): string {
  const raw = n.characters || '', ov = n.characterStyleOverrides || [], tbl = n.styleOverrideTable || {};
  const bw = n.style?.fontWeight || 400, bi = !!n.style?.italic;
  if (!bi && !ov.some((x) => x && tbl[x] && (tbl[x].fontWeight !== undefined || tbl[x].italic !== undefined))) return words(n);
  const lines: Seg[][] = [[]], seps: string[] = [];
  for (let k = 0; k < raw.length; k++) {
    const ch = raw[k];
    if (ch === '\n' || ch === '\u2028') { seps.push(ch); lines.push([]); continue; }
    const o = ov[k] ? tbl[ov[k]] : undefined, w = o?.fontWeight ?? bw;
    lines[lines.length - 1].push({ t: ch, b: w >= 600 && w > bw, i: o?.italic ?? bi });
  }
  const text = lines.map((l, k) => (k ? seps[k - 1] : '') + fromSegs(l)).join('');
  return softBreaks(text.replace(PRIVATE, '')).trim();
}
const uid = (s: string) => s.replace(/[^a-z0-9]/gi, '').slice(-12);

/** The visible things inside a node, as the eye sees them: texts, pictures, drawn shapes, filled shapes */
function leaves(n: RN, within: Box, out: { n: RN; b: Box; kind: 'text' | 'image' | 'drawn' | 'shape' }[] = []) {
  for (const c of kids(n)) {
    const b0 = boxOf(c); if (!b0) continue;
    const b = clip(b0, within); if (!b) continue;
    if (c.type === 'TEXT') { if (isText(c)) out.push({ n: c, b, kind: 'text' }); continue; }
    if (hasImage(c)) out.push({ n: c, b, kind: 'image' });
    else if (DRAWN.has(c.type)) out.push({ n: c, b, kind: 'drawn' });
    else if ((c.type === 'RECTANGLE' || ((c.type === 'FRAME' || c.type === 'INSTANCE') && !kids(c).length)) && (solidOf(c) || stroked(c))) out.push({ n: c, b, kind: 'shape' });
    if (c.children?.length && !DRAWN.has(c.type)) leaves(c, c.clipsContent ? clip(b, within) || b : within, out);
  }
  return out;
}

/** What a top-level piece of the page is */
/** A construction drawing (clear space, proportions): guide lines crossing over what they measure, shown as drawn */
function diagram(n: RN): boolean {
  if (autoOf(n) || !['FRAME', 'GROUP'].includes(n.type)) return false;
  const ls = kids(n).filter((k) => k.type === 'LINE' || (k.type === 'VECTOR' && ((boxOf(k)?.h ?? 9) < 1 || (boxOf(k)?.w ?? 9) < 1)));
  const tall = ls.filter((k) => { const b = boxOf(k); return b && b.h > b.w; }).length;
  return ls.length >= 3 && tall >= 1 && tall < ls.length;
}

function classify(n: RN, page: Box): Kind {
  if (n.type === 'TEXT') return isText(n) ? 'text' : 'empty';
  if (diagram(n)) return 'image';
  const b0 = boxOf(n); if (!b0) return 'empty';
  const b = clip(b0, page); if (!b) return 'empty';
  const own = hasImage(n);
  const ls = leaves(n, n.clipsContent || n.type !== 'GROUP' ? b : page);
  const texts = ls.filter((l) => l.kind === 'text');
  const imgs = ls.filter((l) => l.kind === 'image');
  // Shapes that fill the container are its background; anything else drawn is part of a picture
  const bg = (l: { b: Box }) => area(l.b) >= area(b) * 0.85;
  const drawn = ls.filter((l) => l.kind === 'drawn' || (l.kind === 'shape' && !bg(l)));
  if (!texts.length) return own || imgs.length ? 'image' : drawn.length ? 'graphic' : stroked(n) || solidOf(n) ? 'graphic' : 'empty';
  if (own) return 'image';
  const ks = kids(n).filter(hasContent);
  // A frame with its own fill or outline is a card, even when it only holds words
  const styled = !!solidOf(n) || stroked(n) || ls.some((l) => l.kind === 'shape' && bg(l));
  if (ks.length && ks.every((k) => k.type === 'TEXT' || classifyStack(k))) return styled ? 'card' : 'stack';
  // A column made with vertical auto layout (a chip, a caption, a picture under it) stays together, in its order
  if (!styled && n.layoutMode === 'VERTICAL' && ks.length > 1 && (imgs.length || drawn.length) && ks.every((k) => k.type === 'TEXT' || wordsOnly(k) || classify(k, page) !== 'wrapper')) return 'stack';
  // An auto layout of words with chips among them (a lozenge, a tag) stays together, the chips as frames inside it
  if (autoOf(n) && ks.some((k) => k.type === 'TEXT') && ks.every(wordsOnly)) return styled ? 'card' : 'stack';
  // The same placed by hand (a chip above a headline in a group), one under the other
  if (!styled && ks.length > 1 && ks.some(classifyStack) && ks.every(wordsOnly)) {
    const bs = (ks.map(boxOf).filter(Boolean) as Box[]).sort((a, c) => a.y - c.y);
    if (bs.every((a, i) => !i || a.y >= bs[i - 1].y + bs[i - 1].h - 2)) return 'stack';
  }
  // A frame that only places things side by side (no fill or stroke of its own, nothing overlapping) is opened up
  if (!styled && ks.length > 1) {
    const bs = ks.map(boxOf).filter(Boolean) as Box[];
    if (bs.every((a, i) => bs.every((c, j) => j <= i || overlap(a, c) < Math.min(area(a), area(c)) * 0.05))) return 'wrapper';
  }
  // Type set over a picture, or a picture drawn over type, is one picture (a title on a photo, a mockup, a "don't")
  const pics = [...imgs, ...drawn];
  if (texts.some((t) => pics.some((p) => overlap(t.b, p.b) >= area(t.b) * 0.3 || (p.n.type === 'LINE' && overlap(t.b, p.b) > 0)))) return 'image';
  // Several pictures layered on each other: a collage
  if (imgs.some((a, i) => imgs.some((c, j) => j > i && overlap(a.b, c.b) >= Math.min(area(a.b), area(c.b)) * 0.2))) return 'image';
  // A component with pictures in it is artwork (a phone screen, a social post)
  if ((n.type === 'INSTANCE' || n.type === 'COMPONENT') && imgs.length) return 'image';
  return styled ? 'card' : 'wrapper';
}
/** Whether a node shows anything at all */
function hasContent(n: RN): boolean {
  if (n.type === 'TEXT') return isText(n);
  if (hasImage(n) || DRAWN.has(n.type) || solidOf(n) || stroked(n)) return true;
  return kids(n).some(hasContent);
}
/** A frame holding only text (in rows or stacks), with nothing drawn */
function classifyStack(n: RN): boolean {
  if (n.type === 'TEXT') return true;
  if (hasImage(n) || solidOf(n) || stroked(n) || DRAWN.has(n.type)) return false;
  const ks = kids(n).filter(hasContent); return ks.length > 0 && ks.every(classifyStack);
}

/** Words, or a frame of words with its own fill or outline (a chip), at any depth: nothing pictured */
function wordsOnly(n: RN): boolean {
  if (n.type === 'TEXT') return true;
  if (hasImage(n) || DRAWN.has(n.type) || n.type === 'RECTANGLE') return false;
  const ks = kids(n).filter(hasContent); return ks.length > 0 && ks.every(wordsOnly);
}
const autoOf = (n: RN) => !!n.layoutMode && n.layoutMode !== 'NONE';
/** A frame's fill, stroke and corners, from itself or a shape filling it */
function lookOf(n: RN, b: Box): FrameLook {
  const bgShape = leaves(n, b).find((l) => l.kind === 'shape' && area(l.b) >= area(b) * 0.85)?.n;
  const fill = solidOf(n) || (bgShape && solidOf(bgShape));
  const stroke = stroked(n) ? n : bgShape && stroked(bgShape) ? bgShape : undefined;
  const sc = stroke && (stroke.strokes || []).find((s) => s.visible !== false && s.color) as { color?: { r: number; g: number; b: number }; opacity?: number } | undefined;
  const fa = fill ? Math.round((fill.opacity ?? 1) * 100) : 100;
  return {
    ...(fill?.color ? { fill: { type: 'colour' as const, colour: hexOf(fill.color) }, ...(fa < 100 ? { fillAlpha: fa } : {}) } : {}),
    ...(sc?.color ? { stroke: { colour: hexOf(sc.color), width: stroke!.strokeWeight ?? 1 }, ...(sc.opacity !== undefined && sc.opacity < 1 ? { strokeAlpha: Math.round(sc.opacity * 100) } : {}) } : {}),
    ...(typeof n.cornerRadius === 'number' && n.cornerRadius ? { radius: n.cornerRadius } : {})
  };
}
const ALIGN_AX: Record<string, 'start' | 'center' | 'end' | 'between'> = { MIN: 'start', CENTER: 'center', MAX: 'end', SPACE_BETWEEN: 'between' };
/** A frame inside a frame, as Figma has it: its look, auto layout (direction, gap, padding, alignment) and whether it
 *  hugs its content or fills the space */
function nestedFrame(n: RN, b: Box, id: string, parent?: string): ItemEl {
  // A frame drawn by hand around an auto layout filling it (a panel with a list in it): the list's spacing is the frame's
  const inner = autoOf(n) ? undefined : kids(n).find((k) => autoOf(k) && area(boxOf(k) || { x: 0, y: 0, w: 0, h: 0 }) >= area(b) * 0.6);
  const a = inner || n;
  const row = a.layoutMode === 'HORIZONTAL';
  const main = a.primaryAxisAlignItems && ALIGN_AX[a.primaryAxisAlignItems], cross = a.counterAxisAlignItems && ALIGN_AX[a.counterAxisAlignItems];
  const ts = autoOf(a) ? [] : leaves(n, b).filter((l) => l.kind === 'text');
  const inset = ts.length ? Math.max(0, Math.round(Math.min(...ts.map((t) => Math.min(t.b.x - b.x, t.b.y - b.y))))) : 0;
  const ib = inner && boxOf(inner);
  const hugW = n.layoutSizingHorizontal ? n.layoutSizingHorizontal === 'HUG' : row && autoOf(n);
  const wrap = row && a.layoutWrap === 'WRAP';
  const look: FrameLook = { ...lookOf(n, b), auto: true, flow: wrap ? 'wrap' : row ? 'row' : 'col', gap: Math.round(a.itemSpacing || 0), ...(wrap ? { gapY: Math.round(a.counterAxisSpacing ?? a.itemSpacing ?? 0) } : {}),
    padX: autoOf(a) ? Math.round((a.paddingLeft ?? 0) + (ib ? ib.x - b.x : 0)) : inset, padY: autoOf(a) ? Math.round((a.paddingTop ?? 0) + (ib ? ib.y - b.y : 0)) : inset,
    sw: hugW ? 'hug' : 'fill', sh: n.layoutSizingVertical === 'FILL' ? 'fill' : 'hug',
    ...(main || cross ? { align: row ? { x: main || 'start', y: cross || 'start' } : { x: cross || 'start', y: main || 'start' } } : {}) };
  return { id, kind: 'frame', look, name: ownName(n.name), ...(parent ? { parent } : {}) };
}

/** The pieces of the page: wrappers (frames that only position other things) are opened up */
function pieces(nodes: RN[], page: Box, opts: FaithfulOpts, out: { n: RN; kind: Kind; b: Box }[] = [], depth = 0) {
  for (const n of nodes) {
    if (n.name.trim().startsWith('_')) continue;
    if (n.type === 'TEXT' && opts.furniture?.has(words(n))) continue;
    const kind = classify(n, page);
    if (kind === 'empty') continue;
    const b0 = boxOf(n)!; const b = clip(b0, page)!;
    if (kind === 'wrapper' && depth < 6) { pieces(kids(n), page, opts, out, depth + 1); continue; }
    // Tiny marks (dots, page furniture) aren't content
    if ((kind === 'graphic' || kind === 'image') && area(b) < area(page) * 0.0015) continue;
    out.push({ n, kind: kind === 'wrapper' ? 'card' : kind, b });
  }
  return out;
}

const CASES: Record<string, TextCase> = { UPPER: 'upper', LOWER: 'lower', TITLE: 'title', SMALL_CAPS: 'smallcaps', SMALL_CAPS_FORCED: 'smallcaps' };
const ALIGNS: Record<string, TextStyle['align']> = { CENTER: 'center', RIGHT: 'right', JUSTIFIED: 'justify' };
const r2 = (v: number) => Math.round(v * 100) / 100;

/** A text's look, exactly as set in Figma (sizes in Figma pixels; the section scales them with its width) */
function textStyle(n: RN, opts: FaithfulOpts, w?: number): TextStyle {
  const s = n.style || {}; const f = solidOf(n);
  const size = s.fontSize || 16;
  const alpha = f ? Math.round((f.opacity ?? 1) * (f.color?.a ?? 1) * 100) : 100;
  // A typeface not uploaded to the project isn't set on the text: it follows its text style's typeface
  const role = s.fontFamily ? opts.fontRole?.(s.fontFamily) : undefined;
  const out: TextStyle = { size: r2(size), ...(role ? { font: role } : {}) };
  if (s.fontWeight) out.weight = s.fontWeight;
  if (f?.color) out.color = hexOf(f.color);
  if (alpha < 100) out.alpha = alpha;
  if (n.opacity !== undefined && n.opacity < 1) out.opacity = Math.round(n.opacity * 100);
  if (s.lineHeightPx) out.leading = r2(s.lineHeightPx / size);
  if (s.letterSpacing) out.tracking = Math.round((s.letterSpacing / size) * 1000) / 1000;
  if (s.textCase && CASES[s.textCase]) out.case = CASES[s.textCase];
  if (s.textAlignHorizontal && ALIGNS[s.textAlignHorizontal]) out.align = ALIGNS[s.textAlignHorizontal];
  if (s.textDecoration === 'UNDERLINE') out.decoration = 'underline'; else if (s.textDecoration === 'STRIKETHROUGH') out.decoration = 'strike';
  // Figma trims text boxes to the cap height and baseline: so does the web, where browsers can
  const b = boxOf(n);
  if (s.leadingTrim === 'CAP_HEIGHT' || (b && s.lineHeightPx && !/\n/.test(words(n)) && b.h < Math.min(s.lineHeightPx, size) * 0.9)) out.trim = true;
  if (/\n/.test(words(n))) out.paraGap = Math.round(s.paragraphSpacing || 0);
  // The width it wraps at (texts that hug their words keep no width, and wrap only where Figma breaks them)
  if (w && s.textAutoResize !== 'WIDTH_AND_HEIGHT') out.w = Math.round(w);
  return out;
}

type Part = { el: ItemEl; style?: TextStyle; gap: number; size?: number; visual?: Visual };
/** A horizontal line (a divider) */
const rule = (k: RN, n?: RN) => {
  const b = boxOf(k), nb = n && boxOf(n);
  if (k.type !== 'LINE' || !visible(k) || !stroked(k) || !b || b.h >= 2 || b.w <= 20) return false;
  // A guide running past the edges of its frame is a drawing aid, not a divider
  return !nb || (b.x >= nb.x - 2 && b.x + b.w <= nb.x + nb.w + 2);
};

/** Display type set by hand, line by line, each line placed on its own (a staggered headline): an example of the
 *  typography, shown as Figma draws it */
function lockup(k: RN): boolean {
  if (autoOf(k) || !['FRAME', 'GROUP'].includes(k.type)) return false;
  const ks = kids(k);
  if (ks.length < 2 || !ks.every((x) => x.type === 'TEXT' && (x.style?.fontSize || 0) >= 20)) return false;
  const xs = ks.map((x) => boxOf(x)?.x ?? 0);
  return Math.max(...xs) - Math.min(...xs) > 20;
}

/** A frame laid out by hand (no auto layout) with pictures or drawn marks in it, big enough to be an example of the
 *  brand in use (a poster, a page, a product card): it's shown as Figma draws it, as one picture */
function mockup(k: RN, page: Box): boolean {
  if (lockup(k)) return true;
  if (autoOf(k) || !['FRAME', 'GROUP', 'INSTANCE', 'COMPONENT'].includes(k.type)) return false;
  const b = boxOf(k); if (!b || area(b) < area(page) * 0.02) return false;
  const ls = leaves(k, b);
  return ls.some((l) => l.kind === 'text') && ls.some((l) => l.kind === 'image' || l.kind === 'drawn');
}

/** The elements of a text stack or card, in order, with the space before each */
function partsOf(n: RN, page: Box, opts: FaithfulOpts, itemId: string, gap0 = 0, out: Part[] = [], parent?: string, depth = 0, hug = false): Part[] {
  const push = (p: Part) => out.push(parent ? { ...p, el: { ...p.el, parent } } : p);
  if (n.type === 'TEXT') {
    if (!isText(n) || opts.furniture?.has(words(n))) return out;
    const b = boxOf(n)!;
    // In a frame that hugs its content, text hugs its words too, rather than keeping Figma's width
    push({ el: { id: 'e' + uid(n.id), kind: 'text', text: richWords(n) }, style: textStyle(n, opts, hug ? undefined : b.w), gap: gap0, size: n.style?.fontSize });
    return out;
  }
  const ks = kids(n).filter((k) => hasContent(k) && !(k.type === 'RECTANGLE' && !hasImage(k)) && (k.type !== 'LINE' || rule(k, n)));
  // A row of texts reads as one line ("Betty & the blissful boudoir")
  if (n.layoutMode === 'HORIZONTAL' && ks.length > 1 && ks.every((k) => k.type === 'TEXT')) {
    // ...unless one of them keeps a set width: a table row ("Name → Bryony"), each text in its own column
    if (ks.some((k) => k.layoutSizingHorizontal === 'FIXED' || k.layoutSizingHorizontal === 'FILL')) {
      const rid = 'e' + uid(n.id), fr = nestedFrame(n, boxOf(n)!, rid);
      push({ el: { ...fr, look: { ...fr.look, sw: 'fill' } }, gap: gap0 });
      for (const k of ks.filter(isText)) {
        const kb = boxOf(k)!, set = k.layoutSizingHorizontal !== 'HUG' || kb.h > (k.style?.lineHeightPx || (k.style?.fontSize || 16) * 1.3) * 1.5;
        out.push({ el: { id: 'e' + uid(k.id), kind: 'text', text: richWords(k), parent: rid }, style: set ? textStyle(k, opts, kb.w) : { ...textStyle(k, opts), sw: 'hug' }, gap: 0, size: k.style?.fontSize });
      }
      return out;
    }
    const first = [...ks].filter(isText).sort((a, b) => words(b).length - words(a).length)[0]; if (!first) return out;
    const b = boxOf(n)!;
    push({ el: { id: 'e' + uid(n.id), kind: 'text', text: ks.map(words).filter(Boolean).join(' ') }, style: textStyle(first, opts, hug ? undefined : b.w), gap: gap0, size: first.style?.fontSize });
    return out;
  }
  const auto = autoOf(n);
  const order = auto ? ks : [...ks].sort((a, b) => (boxOf(a)?.y || 0) - (boxOf(b)?.y || 0) || (boxOf(a)?.x || 0) - (boxOf(b)?.x || 0));
  let prevBottom: number | null = null;
  order.forEach((k, i) => {
    const b = boxOf(k); if (!b) return;
    const g = i === 0 ? gap0 : auto ? n.itemSpacing || 0 : Math.max(0, b.y - (prevBottom ?? b.y));
    prevBottom = b.y + b.h;
    // A horizontal line between things (a divider): a thin frame in the line's colour, as wide as Figma has it
    if (k.type === 'LINE') {
      const sc = (k.strokes || []).find((x) => x.visible !== false && x.color) as { color?: { r: number; g: number; b: number }; opacity?: number } | undefined;
      const nb = boxOf(n); const share = nb && nb.w > 0 ? b.w / nb.w : 1;
      push({ el: { id: 'e' + uid(k.id), kind: 'frame', name: 'Line', look: { fill: { type: 'colour', colour: sc?.color ? hexOf(sc.color) : '#000000' }, ...(sc?.opacity !== undefined && sc.opacity < 1 ? { fillAlpha: Math.round(sc.opacity * 100) } : {}), sh: Math.max(1, Math.round(k.strokeWeight ?? 1)), ...(share < 0.95 ? { swPct: Math.round(share * 1000) / 10 } : {}) } }, gap: g });
      return;
    }
    const kind = k.type === 'TEXT' ? 'text' : mockup(k, page) ? 'image' : classify(k, page);
    // A frame with its own look (a chip, a panel), or a row of mixed things, stays a frame, with what's in it inside
    const row = k.layoutMode === 'HORIZONTAL' && kids(k).filter(hasContent).length > 1 && !kids(k).filter(hasContent).every((x) => x.type === 'TEXT');
    if ((kind === 'card' || row) && depth < 8) { const fid = 'e' + uid(k.id); const fe = nestedFrame(k, b, fid); push({ el: fe, gap: g }); partsOf(k, page, opts, itemId, 0, out, fid, depth + 1, fe.look?.sw === 'hug'); return; }
    if (kind === 'text' || kind === 'stack' || kind === 'wrapper' || kind === 'card') { partsOf(k, page, opts, itemId, g, out, parent, depth + 1, hug); return; }
    if (kind === 'image' || kind === 'graphic') {
      const id = 'e' + uid(k.id);
      const graphic = kind === 'graphic';
      // Narrower than the frame it's in: it keeps its share of the width, placed where Figma has it
      const nb = boxOf(n), pl = autoOf(n) ? n.paddingLeft || 0 : 0, pr = autoOf(n) ? n.paddingRight || 0 : 0;
      const inner = nb ? { x: nb.x + pl, w: nb.w - pl - pr } : null;
      const share = inner && inner.w > 0 ? b.w / inner.w : 1;
      const lo = inner ? b.x - inner.x : 0, ro = inner ? inner.x + inner.w - (b.x + b.w) : 0;
      const narrow = share < 0.95 && lo > -2 && ro > -2 ? { swPct: Math.round(share * 1000) / 10, self: Math.abs(lo - ro) < inner!.w * 0.04 ? 'center' as const : lo < ro ? 'start' as const : 'end' as const } : {};
      push({ el: { id, kind: 'frame', look: { fill: { type: 'image', media: { path: '', w: Math.round(b.w), h: Math.round(b.h), kind: graphic ? 'graphic' : 'photo', nodeId: k.id } }, fit: graphic ? 'fit' : 'fill', ratio: ratioOf(b.w, b.h), ...narrow } }, gap: g,
        visual: { nodeId: k.id, kind: graphic ? 'graphic' : 'photo', w: Math.round(b.w), h: Math.round(b.h), share: area(b) / area(page), item: itemId } });
    }
  });
  return out;
}

/** Grid columns fitted to the page's own edges: the fewest columns that put every picture's edges and every text's
 *  left edge on a column line */
function fitColumns(ps: { kind: Kind; b: Box }[], left: number, A: number) {
  const rigid = (k: Kind) => k === 'image' || k === 'graphic' || k === 'card';
  // The gutter: the narrowest gap between two pieces side by side, where the left one has a fixed right edge
  let g = Infinity;
  for (const a of ps) for (const c of ps) {
    if (a === c || !rigid(a.kind)) continue;
    const gap = c.b.x - (a.b.x + a.b.w);
    const vOver = Math.min(a.b.y + a.b.h, c.b.y + c.b.h) - Math.max(a.b.y, c.b.y);
    if (gap >= 0 && vOver > 0) g = Math.min(g, gap);
  }
  if (!Number.isFinite(g) || g > A * 0.06) g = Math.round(A * 0.012);
  const tol = A * 0.015;
  let best: { n: number; err: number; place: { s: number; e: number }[] } | null = null;
  for (let n = 1; n <= 24; n++) {
    const step = (A + g) / n;
    let err = 0, worst = 0;
    const place = ps.map((p) => {
      const l = p.b.x - left, r = p.b.x + p.b.w - left;
      const s = Math.max(0, Math.min(n - 1, Math.round(l / step)));
      let e = Math.round((r + g) / step);
      if (!rigid(p.kind)) e = Math.max(s + 1, Math.ceil((r + g) / step - 0.15)); // text may stop short of its column's edge
      e = Math.max(s + 1, Math.min(n, e));
      const el = Math.abs(s * step - l), er = rigid(p.kind) ? Math.abs(e * step - g - r) : Math.max(0, r - (e * step - g));
      err += el + er; worst = Math.max(worst, el, er);
      return { s, e };
    });
    if (worst <= tol) return { n, g, place };
    if (!best || err < best.err) best = { n, err, place };
  }
  return { n: best!.n, g, place: best!.place };
}

/** The page on the 12-column grid: each piece's edges snapped to the columns of its content area (gutters in the
 *  layout library's proportion), and its top and height counted in square rows, each as tall as a column is wide */
type Piece = { n: RN; kind: Kind; b: Box; band?: Piece[] };
/** Where a column's last picture ends, when it ends with one under its words */
const lastPic = (q: Piece) => { if (!autoOf(q.n)) return null; const ks = kids(q.n); const l = ks[ks.length - 1]; const lb = l && boxOf(l); return ks.length > 1 && l && lb && l.type !== 'TEXT' && (hasImage(l) || leaves(l, lb).some((x) => x.kind === 'image' || x.kind === 'drawn')) ? lb.y + lb.h : null; };
/** Columns whose pictures all end on one line in Figma, with words of different lengths above them */
const picsOnALine = (qs: Piece[]) => { const ends = qs.map(lastPic); return ends.every((e) => e !== null && Math.abs(e - ends[0]!) <= 4); };
/** A row of equal pieces the grid can't give equal columns (five atmospheres side by side, two panels of four and a
 *  half columns) can't sit on the grid piece for piece: they come in as one row frame holding them, kept equal and edge to edge */
function bands(ps: Piece[], left: number, A: number) {
  const used = new Set<Piece>();
  for (const p of [...ps]) {
    if (used.has(p) || p.kind === 'text') continue;
    const row = ps.filter((q) => !used.has(q) && q.kind !== 'text' && Math.abs(q.b.y - p.b.y) <= 12 && Math.abs(q.b.w - p.b.w) <= p.b.w * 0.04).sort((a, c) => a.b.x - c.b.x);
    // Pieces stacked straight under one of them, as wide as it, make a column with it
    const cols = row.map((q) => {
      const st: Piece[] = [q];
      for (;;) {
        const last = st[st.length - 1], bot = last.b.y + last.b.h;
        const nx = ps.find((o) => !used.has(o) && !row.includes(o) && !st.includes(o) && o.kind !== 'text' && Math.abs(o.b.x - q.b.x) <= 4 && Math.abs(o.b.w - q.b.w) <= 4 && o.b.y >= bot - 2 && o.b.y - bot <= 24);
        if (!nx) break; st.push(nx);
      }
      return st;
    });
    const n = row.length;
    if (n < 2) continue;
    const hs = cols.map((st) => st[st.length - 1].b.y + st[st.length - 1].b.h - st[0].b.y);
    if (Math.max(...hs) > Math.min(...hs) * 1.06) continue;
    // Only when the grid can't give them equal columns
    const ws = new Set(onTwelve(row, left, A).map((x) => x.w));
    // ...or when their pictures line up under words that run to different lengths
    const uneven = picsOnALine(row) && row.every((q) => kids(q.n).some((k) => k.type === 'TEXT' || wordsOnly(k)));
    if (ws.size < 2 && (n < 4 || 12 % n === 0) && !uneven) continue;
    const gaps = row.slice(1).map((q, i) => q.b.x - (row[i].b.x + row[i].b.w));
    if (gaps.some((g) => g < -2 || Math.abs(g - gaps[0]) > 8)) continue;
    const x = row[0].b.x, y = Math.min(...row.map((q) => q.b.y)), r = row[n - 1].b.x + row[n - 1].b.w, bot = Math.max(...cols.map((st) => st[st.length - 1].b.y + st[st.length - 1].b.h));
    const b = { x, y, w: r - x, h: bot - y };
    const n0: RN = { id: row[0].n.id + 'row', name: 'Row', type: 'FRAME', layoutMode: 'HORIZONTAL', itemSpacing: Math.max(0, Math.round(gaps[0])), counterAxisAlignItems: 'MIN', layoutSizingHorizontal: 'FIXED', layoutSizingVertical: 'HUG', children: row.map((q) => q.n), absoluteBoundingBox: { x, y, width: b.w, height: b.h } } as RN;
    const members: Piece[] = cols.map((st) => {
      if (st.length === 1) return st[0];
      const cb = { x: st[0].b.x, y: st[0].b.y, w: st[0].b.w, h: st[st.length - 1].b.y + st[st.length - 1].b.h - st[0].b.y };
      const gap = Math.max(0, Math.round(st[1].b.y - (st[0].b.y + st[0].b.h)));
      return { n: { id: st[0].n.id + 'col', name: 'Column', type: 'FRAME', layoutMode: 'VERTICAL', itemSpacing: gap, layoutSizingHorizontal: 'FIXED', layoutSizingVertical: 'HUG', children: st.map((x) => x.n), absoluteBoundingBox: { x: cb.x, y: cb.y, width: cb.w, height: cb.h } } as RN, kind: 'stack', b: cb };
    });
    const all = cols.flat();
    all.forEach((q) => used.add(q));
    ps.splice(ps.indexOf(row[0]), 1, { n: { ...n0, children: members.map((m) => m.n) } as RN, kind: 'card', b, band: members });
    for (const q of all) if (q !== row[0] && ps.includes(q)) ps.splice(ps.indexOf(q), 1);
  }
}

function onTwelve(ps: { kind: Kind; b: Box }[], left: number, A: number) {
  const g = (A * FIGMA_GRID.gutter) / (FIGMA_GRID.frame - 2 * FIGMA_GRID.margin), step = (A + g) / 12;
  const top = Math.min(...ps.map((p) => p.b.y));
  const rigid = (k: Kind) => k === 'image' || k === 'graphic' || k === 'card';
  // Pieces that start within a few pixels of each other start on the same row
  const tops: number[] = [];
  for (const y of ps.map((p) => p.b.y).sort((a, b) => a - b)) if (!tops.length || y - tops[tops.length - 1] > 12) tops.push(y);
  const rowTop = (y: number) => tops.reduce((t, x) => (y >= x - 12 ? x : t), tops[0]);
  return ps.map((p) => {
    const l = p.b.x - left, r = p.b.x + p.b.w - left;
    const s = Math.max(0, Math.min(11, Math.round(l / step)));
    const e = Math.max(s + 1, Math.min(12, rigid(p.kind) ? Math.round((r + g) / step) : Math.ceil((r + g) / step - 0.15)));
    // Rounded a little towards the top, so a gap just over half a row doesn't push content a whole row down
    const row = Math.max(1, Math.round((rowTop(p.b.y) - top) / step - 0.1) + 1);
    const h = Math.max(1, Math.round((p.b.h + g) / step));
    return { col: s + 1, w: e - s, row, h };
  });
}

/** Rows: pieces that start at the same height share a row; the space between rows is kept */
function fitRows(ps: { b: Box }[]) {
  const tops: number[] = [];
  for (const p of [...ps].sort((a, b) => a.b.y - b.b.y)) if (!tops.length || p.b.y - tops[tops.length - 1] > 12) tops.push(p.b.y);
  const startOf = (p: { b: Box }) => tops.reduce((k, t, i) => (p.b.y >= t - 12 ? i : k), 0);
  const span = (p: { b: Box }) => { const s = startOf(p); let e = s; for (let i = s + 1; i < tops.length; i++) if (tops[i] < p.b.y + p.b.h - 12) e = i; return e - s + 1; };
  const gaps = tops.map((t, k) => {
    if (!k) return 0;
    const ending = ps.filter((p) => startOf(p) + span(p) - 1 === k - 1);
    return ending.length ? Math.max(0, Math.round(t - Math.max(...ending.map((p) => p.b.y + p.b.h)))) : 0;
  });
  return { startOf, span, gaps };
}

/** A band's parts: the row, then each column as a frame in it with its own content. When every column ends with a
 *  picture on the same line in Figma, the pictures sit on that line whatever the words above them run to. */
function bandParts(p: Piece & { band: Piece[] }, page: Box, opts: FaithfulOpts, id: string, cid: string): Part[] {
  const low = picsOnALine(p.band);
  const out: Part[] = [{ el: { ...nestedFrame(p.n, p.b, cid), look: { ...nestedFrame(p.n, p.b, cid).look, sw: 'fill', align: { x: 'start', y: 'start' } } }, gap: 0 }];
  for (const q of p.band) {
    const kid = 'e' + uid(q.n.id);
    if (q.kind !== 'image' && q.kind !== 'graphic' && (autoOf(q.n) || q.kind === 'card' || q.kind === 'stack')) {
      const fr = nestedFrame(q.n, q.b, kid, cid);
      // A panel drawn to a set size keeps its shape
      const set = !autoOf(q.n) || q.n.layoutSizingVertical === 'FIXED';
      out.push({ el: { ...fr, look: { ...fr.look, sw: 'fill', ...(low ? { sh: 'fill', align: { x: 'start', y: 'between' } } : set ? { ratio: ratioOf(q.b.w, q.b.h) } : {}) } }, gap: 0 });
      const at = out.length;
      partsOf(q.n, page, opts, id, 0, out, kid, 1);
      // Words grouped at the top, the picture at the foot
      const direct = out.slice(at).filter((x) => x.el.parent === kid);
      if (low && direct.length > 2) {
        const head = kids(q.n)[0], tid = kid + 't';
        out.splice(at, 0, { el: { id: tid, kind: 'frame', parent: kid, look: { auto: true, flow: 'col', gap: Math.round(autoOf(head) ? head.itemSpacing || 0 : 0), padX: 0, padY: 0, sw: 'fill', sh: 'hug' } }, gap: 0 });
        for (const x of direct.slice(0, -1)) x.el = { ...x.el, parent: tid };
      }
    } else partsOf({ id: q.n.id + 'in', name: '', type: 'FRAME', children: [q.n], absoluteBoundingBox: { x: q.b.x, y: q.b.y, width: q.b.w, height: q.b.h } } as RN, page, opts, id, 0, out, cid, 1);
  }
  return out;
}

export function frameToLayout(frame: FNode, opts: FaithfulOpts = {}): { block: Omit<Block, 'original'>; visuals: Visual[] } | null {
  const f = frame as RN;
  const page = boxOf(f); if (!page) return null;
  const ps: Piece[] = pieces(kids(f), page, opts);
  if (!ps.length) return null;

  // A picture filling the page with type over it is a cover: left to the cover reader
  if (ps.some((p) => (p.kind === 'image' || p.kind === 'graphic') && area(p.b) >= area(page) * 0.55)) return null;

  // The content area: the page's margins, kept even on both sides
  const minX = Math.min(...ps.map((p) => p.b.x)), maxX = Math.max(...ps.map((p) => p.b.x + p.b.w));
  const margin = Math.max(0, Math.min(minX - page.x, page.x + page.w - maxX));
  const left = page.x + margin, A = page.w - margin * 2;
  if (opts.grid12) bands(ps, left, A);
  const cols = fitColumns(ps, left, A);
  const rows = fitRows(ps);
  const g12 = opts.grid12 ? onTwelve(ps, left, A) : null;
  // Two pieces that land in the same cells (a logo with a line under it, closer than a row apart): the lower one
  // moves down past the other, so neither covers the other
  if (g12) {
    const order = ps.map((p, i) => i).sort((a, c) => ps[a].b.y - ps[c].b.y || ps[a].b.x - ps[c].b.x);
    const hit = (a: typeof g12[number], c: typeof g12[number]) => a.col < c.col + c.w && c.col < a.col + a.w && a.row < c.row + c.h && c.row < a.row + a.h;
    order.forEach((i, k) => { for (const j of order.slice(0, k)) if (hit(g12[i], g12[j])) g12[i].row = g12[j].row + g12[j].h; });
  }

  const visuals: Visual[] = [];
  const styles: Record<string, TextStyle> = {};
  const sizes = ps.flatMap((p) => (p.n.type === 'TEXT' ? [p.n.style?.fontSize || 16] : leaves(p.n, p.b).filter((l) => l.kind === 'text').map((l) => l.n.style?.fontSize || 16))).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)] || 16;
  const items: BlockItem[] = ps.map((p, i) => {
    const id = 'f' + uid(p.n.id);
    const place = cols.place[i];
    const at = g12 ? g12[i] : { col: place.s + 1, w: place.e - place.s, row: rows.startOf(p) + 1, h: rows.span(p) };
    if (p.kind === 'image' || p.kind === 'graphic') {
      const graphic = p.kind === 'graphic';
      visuals.push({ nodeId: p.n.id, kind: graphic ? 'graphic' : 'photo', w: Math.round(p.b.w), h: Math.round(p.b.h), share: area(p.b) / area(page), item: id });
      return { id, ...at, gap: 0, align: { y: 'start' }, name: ownName(p.n.name),
        els: [{ id: 'e' + uid(p.n.id), kind: 'frame', look: { fill: { type: 'image', media: { path: '', w: Math.round(p.b.w), h: Math.round(p.b.h), kind: graphic ? 'graphic' : 'photo', nodeId: p.n.id } }, fit: graphic || mockup(p.n, page) || leaves(p.n, p.b).some((l) => l.kind === 'text') ? 'fit' : 'fill', ratio: ratioOf(p.b.w, p.b.h), ...(typeof p.n.cornerRadius === 'number' && p.n.cornerRadius ? { radius: p.n.cornerRadius } : {}) } }] };
    }
    // A chip on its own (an auto layout hugging its words, with a fill or outline): a frame that keeps its size
    const chip = p.kind === 'card' && autoOf(p.n) && p.n.layoutSizingHorizontal === 'HUG' && p.n.layoutSizingVertical !== 'FILL' && area(p.b) < area(page) * 0.01;
    const cid = 'e' + uid(p.n.id);
    const parts = p.band ? bandParts(p as Piece & { band: Piece[] }, page, opts, id, cid)
      : chip ? [{ el: nestedFrame(p.n, p.b, cid), gap: 0 } as Part, ...partsOf(p.n, page, opts, id, 0, [], cid, 1, true)] : partsOf(p.n, page, opts, id);
    for (const v of parts) if (v.visual) visuals.push(v.visual);
    // The space between elements: the most common gap, with spacers where Figma's spacing differs
    const top = parts.filter((x) => !x.el.parent);
    const gs = top.slice(1).map((x) => Math.round(x.gap));
    const common = gs.length ? [...gs].sort((a, b) => gs.filter((x) => x === b).length - gs.filter((x) => x === a).length || a - b)[0] : 0;
    const els: ItemEl[] = [];
    const frameGap = new Map(parts.filter((x) => x.el.kind === 'frame' && x.el.look?.auto).map((x) => [x.el.id, x.el.look?.gap ?? 0] as const));
    parts.forEach((x, k) => {
      if (!x.el.parent && top.indexOf(x) > 0 && Math.round(x.gap) - common > 2) els.push({ id: `s${uid(x.el.id)}`, kind: 'spacer', size: Math.round(x.gap) - common });
      // Inside a frame, the same: where Figma leaves more room than the frame's own spacing
      else if (x.el.parent) { const pg = frameGap.get(x.el.parent); if (pg !== undefined && Math.round(x.gap) - pg > 2) els.push({ id: `s${uid(x.el.id)}`, kind: 'spacer', size: Math.round(x.gap) - pg, parent: x.el.parent }); }
      // Labels, headlines and text, for search and the brand chat; the look comes from the style either way
      const big = (x.size || 0) >= median * 1.5;
      const next = parts[k + 1];
      const el: ItemEl = x.el.kind === 'text' ? { ...x.el, kind: big ? 'heading' : next?.el.kind === 'text' && (x.el.text || '').length <= 60 && parts.length > 1 && k === 0 ? 'label' : 'text' } : x.el;
      els.push(el);
      if (x.style) styles[`${id}.${el.id}`] = x.style;
    });
    const item: BlockItem = { id, ...at, els, gap: common, align: { y: 'start' }, name: ownName(p.n.name) };
    if (p.kind === 'card' && !chip && !p.band) {
      const n = p.n;
      item.look = lookOf(n, p.b);
      // Padding: auto layout's own, or how far in the content starts
      const inner = (n.layoutMode && n.layoutMode !== 'NONE') ? n : kids(n).find((k) => k.layoutMode && k.layoutMode !== 'NONE' && area(boxOf(k) || { x: 0, y: 0, w: 0, h: 0 }) >= area(p.b) * 0.6);
      const ib = inner && boxOf(inner);
      const pad = inner && ib ? (inner.paddingTop ?? 0) + (ib.y - p.b.y) : (() => { const ts = leaves(n, p.b).filter((l) => l.kind === 'text'); return ts.length ? Math.min(...ts.map((t) => Math.min(t.b.x - p.b.x, t.b.y - p.b.y))) : 0; })();
      item.pad = Math.max(0, Math.round(pad));
      // A card keeps its height when its words don't fill it
      item.look.ratio = ratioOf(p.b.w, p.b.h);
    }
    return item;
  });
  if (!items.some((it) => it.els?.length)) return null;
  if (g12) {
    // On the grid, pictures and frames fill the cells they're given, rather than keeping their own shape
    items.forEach((it, i) => {
      const k = ps[i].kind;
      it.slot = k === 'image' || k === 'graphic' ? 'image' : k === 'card' && it.look ? 'card' : 'text';
      if (it.slot === 'image') it.els = it.els!.map((e) => ({ ...e, look: { ...e.look, ratio: 'auto', sh: 'fill' } }));
      if (it.slot === 'card' && it.look) it.look = { ...it.look, ratio: undefined };
    });
    const top = items.filter((it) => it.slot === 'text' && it.row === 1 && it.els?.some((e) => e.kind === 'heading'));
    if (top.length === 1) top[0].slot = 'head';
    // Figma pixels scale with the section: the page's content width is the section's width
    const block: Omit<Block, 'original'> = { id: frame.id, source: frame.id, kind: 'grid', g12: true, layout: closestLayout(items), box: 'none', media: [], gridCols: 12, dw: Math.round(A), items, styles };
    return { block, visuals };
  }

  const block: Omit<Block, 'original'> = {
    id: frame.id, source: frame.id, kind: 'grid', layout: closestLayout(items), box: 'none', media: [],
    gridCols: cols.n, gapX: Math.round(cols.g), gapY: 0, rowGaps: rows.gaps, dw: Math.round(A),
    items, styles
  };
  return { block, visuals };
}

/** The layout in the library a page is closest to, so the editor names it and can switch it like any other. The page
 *  itself is still placed exactly as in Figma. */
// A row of 2–3 same-width pictures or panels, each with words in the row
// directly above or below it, lined up column by column. An intro
// spanning the section may sit above. Captions above, or single short
// captions below, read as "captioned"; a label and a line below as "described".
function captionedCols(all: { it: BlockItem; k: string }[], rows: number[]): SectionLayout | null {
  const at = (r: number) => all.filter((x) => (x.it.row || 1) === r);
  const near = (a: BlockItem, b: BlockItem) => Math.abs((a.col || 1) - (b.col || 1)) <= 1;
  for (let i = 0; i < rows.length; i++) {
    const body = at(rows[i]);
    if (body.length < 2 || body.length > 3 || !body.some((x) => x.k !== 'text')) continue;
    if (!body.every((x) => Math.abs((x.it.w || 1) - (body[0].it.w || 1)) <= 1)) continue;
    for (const j of [i - 1, i + 1]) {
      if (j < 0 || j >= rows.length) continue;
      const caps = at(rows[j]);
      if (caps.length !== body.length || !caps.every((c) => c.k === 'text')) continue;
      if (!body.every((b) => caps.some((c) => near(b.it, c.it)))) continue;
      const rest = all.filter((x) => !body.includes(x) && !caps.includes(x));
      if (rest.some((x) => x.k !== 'text' || (x.it.row || 1) > Math.min(rows[i], rows[j]))) continue;
      const short = caps.every((c) => (c.it.els || []).filter((e) => !!e.text).length <= 1);
      const n = body.length;
      return j < i || short ? (n === 3 ? 'caps3' : 'caps2') : (n === 3 ? 'pics3' : 'pics2');
    }
  }
  return null;
}

export function closestLayout(items: BlockItem[]): SectionLayout {
  const kindOf = (it: BlockItem) => it.els?.length === 1 && it.els[0].kind === 'frame' && it.els[0].look?.fill?.type === 'image' ? 'image' : it.look?.fill || it.look?.stroke ? 'card' : 'text';
  const all = items.filter((it) => !it.hidden).map((it) => ({ it, k: kindOf(it) }));
  const of = (k: string) => all.filter((x) => x.k === k);
  const img = of('image'), txt = of('text'), card = of('card');
  const rows = [...new Set(items.map((it) => it.row || 1))].sort((a, b) => a - b);
  const oneRow = rows.length === 1;
  const left = (x: { it: BlockItem }[]) => Math.min(...x.map((y) => y.it.col || 1));
  const same = (x: { it: BlockItem }[]) => x.length > 1 && x.every((y) => Math.abs((y.it.w || 1) - (x[0].it.w || 1)) <= 1);
  if (!img.length && !card.length) return txt.length <= 1 ? 'text' : oneRow && txt.length === 2 ? 'aside-long' : 'text';
  if (txt.length === 1 && oneRow && left(txt) < left([...img, ...card])) {
    if (img.length === 1 && !card.length) return 'aside-image';
    if (img.length === 2 && !card.length) return 'aside-pair';
    if (card.length >= 2 && !img.length) return 'aside-table';
    if (img.length + card.length === 2) return 'aside-pair';
  }
  if (!txt.length && !card.length && img.length === 1) return 'image';
  const cols = captionedCols(all, rows);
  if (cols) return cols;
  if (!txt.length && !img.length && oneRow && same(card) && card.length <= 4) return (`cols${card.length}`) as SectionLayout;
  if (!card.length && oneRow && same(img) && img.length <= 3 && txt.length <= 1) return img.length === 3 ? 'caps3' : 'caps2';
  // Pictures in a row, each with words under it
  const imgRow = img.length ? img[0].it.row : 0;
  if (!card.length && same(img) && img.length <= 3 && img.every((x) => x.it.row === imgRow) && txt.filter((t) => (t.it.row || 1) > (imgRow || 1)).length >= img.length) return img.length === 3 ? 'pics3' : 'pics2';
  if (txt.length === 1 && img.length === 1 && !card.length) return 'split';
  return 'bento';
}

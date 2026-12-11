import type { Block, BlockItem, BlockMedia, ItemEl, SectionLayout, TextStyle } from './figma/blocks';

// Sections on the 12-column grid (Labs: the 'grid12' stage). Every such section is a freeform grid of 12 columns
// and as many square rows as it needs, the row as tall as a column is wide. A layout from the layout library is
// only a starting arrangement: applying one moves the section's words and pictures into its places, and after that
// anything can be moved. Sections not on the grid (every section made before it) are left exactly as they are.

/** The grid's margin (the page's space either side of its fixed width) and the gutter between columns and rows, in px.
 *  The 12 columns stretch to the page's fixed width; a row is as tall as a column is wide. */
export type GridSpec = { margin: number; gutter: number };
export const GRID_DEFAULT: GridSpec = { margin: 48, gutter: 10 };
/** The layout library's web grid in Figma: a 1440 frame, 96px margins, 10px gutters, 12 columns */
export const FIGMA_GRID = { frame: 1440, margin: 96, gutter: 10 };
export const GRID_COLS = 12;

export type SlotRole = 'head' | 'text' | 'image' | 'card' | 'caption';
/** A place in a layout: its role and where it sits (column, width, row, height, in grid cells) */
type Slot = { role: SlotRole; c: number; w: number; r: number; h: number };
/** How a layout's headline is set: with the introduction under it or not, and in which text style */
type Head = { intro: boolean; ts: 'h1' | 'h2' | 'h6' };

const s = (role: SlotRole, c: number, w: number, r: number, h: number): Slot => ({ role, c, w, r, h });
const across = (role: SlotRole, n: number, r: number, h: number) => Array.from({ length: n }, (_, i) => s(role, 1 + (i * GRID_COLS) / n, GRID_COLS / n, r, h));

/** The layout library ("_layout library" in the guidelines template), measured onto the grid */
export const TEMPLATES: Partial<Record<SectionLayout, { head?: Head; slots: Slot[] }>> = {
  headline: { head: { intro: false, ts: 'h2' }, slots: [s('head', 1, 12, 1, 1)] },
  text: { head: { intro: true, ts: 'h2' }, slots: [s('head', 1, 8, 1, 2)] },
  statement: { head: { intro: false, ts: 'h1' }, slots: [s('head', 1, 10, 1, 2)] },
  'aside-long': { head: { intro: false, ts: 'h6' }, slots: [s('head', 1, 6, 1, 1), s('text', 7, 6, 1, 7)] },
  'aside-table': { head: { intro: true, ts: 'h6' }, slots: [s('head', 1, 3, 1, 2), s('card', 4, 9, 1, 2), s('card', 4, 9, 3, 2), s('card', 4, 9, 5, 2)] },
  'aside-image': { head: { intro: true, ts: 'h6' }, slots: [s('head', 1, 3, 1, 2), s('image', 4, 9, 1, 7)] },
  'aside-pair': { head: { intro: true, ts: 'h6' }, slots: [s('head', 1, 4, 1, 2), s('image', 5, 4, 1, 7), s('image', 9, 4, 1, 7)] },
  pics2: { head: { intro: true, ts: 'h2' }, slots: [s('head', 1, 8, 1, 1), ...across('image', 2, 2, 4), ...across('caption', 2, 6, 1)] },
  pics3: { head: { intro: true, ts: 'h2' }, slots: [s('head', 1, 8, 1, 1), ...across('image', 3, 2, 4), ...across('caption', 3, 6, 1)] },
  caps2: { head: { intro: false, ts: 'h2' }, slots: [s('head', 1, 12, 1, 1), ...across('image', 2, 2, 5), ...across('caption', 2, 7, 1)] },
  caps3: { head: { intro: false, ts: 'h2' }, slots: [s('head', 1, 12, 1, 1), ...across('image', 3, 2, 5), ...across('caption', 3, 7, 1)] },
  cols2: { head: { intro: true, ts: 'h2' }, slots: [s('head', 1, 8, 1, 1), ...across('card', 2, 2, 3)] },
  cols3: { head: { intro: true, ts: 'h2' }, slots: [s('head', 1, 8, 1, 1), ...across('card', 3, 2, 3)] },
  cols4: { head: { intro: true, ts: 'h2' }, slots: [s('head', 1, 8, 1, 1), ...across('card', 4, 2, 3)] },
  bento: { head: { intro: false, ts: 'h2' }, slots: [s('head', 1, 12, 1, 1), s('card', 1, 6, 2, 7), s('card', 7, 6, 2, 3), s('card', 7, 3, 5, 4), s('image', 10, 3, 5, 4)] },
  image: { slots: [s('image', 1, 12, 1, 8), s('caption', 1, 6, 9, 1)] },
  split: { head: { intro: true, ts: 'h2' }, slots: [s('head', 1, 6, 1, 1), s('image', 7, 6, 1, 6)] }
};
export const onGrid = (l: SectionLayout) => !!TEMPLATES[l];

const HEAD = 'Headline goes here', INTRO = 'A short introduction goes here.', LABEL = 'Label goes here', LINE = 'A sentence or two goes here.', CAP = 'Caption goes here';
const iid = () => 'i' + Math.random().toString(36).slice(2, 8);
const txt = (it: BlockItem) => [it.label, it.heading, it.body, ...(it.els || []).map((e) => e.text)].some((t) => !!t?.trim());
const picOf = (it: BlockItem): BlockMedia | undefined => it.media || (it.els || []).map((e) => (e.kind === 'image' ? e.media : e.kind === 'frame' && e.look?.fill && 'media' in e.look.fill ? e.look.fill.media : undefined)).find((m) => !!m);
const textEls = (it: BlockItem): ItemEl[] => it.els ? it.els.filter((e) => !!e.text) : [
  ...(it.label ? [{ id: 'label', kind: 'label' as const, text: it.label }] : []),
  ...(it.heading ? [{ id: 'heading', kind: 'heading' as const, text: it.heading }] : []),
  ...(it.body ? [{ id: 'body', kind: 'text' as const, text: it.body }] : [])];
/** What an item is, for a section on the grid: its own role when it has one, else worked out from what's in it */
export function roleOf(it: BlockItem): SlotRole {
  if (it.slot) return it.slot;
  return picOf(it) || (it.els || []).some((e) => e.kind === 'image') ? 'image' : 'card';
}

type Piece = { role: SlotRole; item: BlockItem; styles?: Record<string, TextStyle> };
/** The section's content as pieces to place: its headline, words, pictures and their captions, and frames */
function piecesOf(b: Block, head: Head | undefined): Piece[] {
  const out: Piece[] = [];
  const styleOf = (id: string) => Object.fromEntries(Object.entries(b.styles || {}).filter(([k]) => k.startsWith(id + '.')));
  if (b.g12) {
    for (const it of b.items || []) out.push({ role: roleOf(it), item: it, styles: styleOf(it.id) });
    return out;
  }
  const intro = head?.intro !== false;
  if (b.eyebrow || b.heading || (b.body && intro)) out.push({ role: 'head', item: { id: iid(), els: [
    ...(b.eyebrow ? [{ id: 'label', kind: 'label' as const, text: b.eyebrow }] : []),
    ...(b.heading ? [{ id: 'heading', kind: 'heading' as const, text: b.heading }] : []),
    ...(b.body && intro ? [{ id: 'body', kind: 'text' as const, text: b.body }] : [])] } });
  if (b.body && !intro) out.push({ role: 'text', item: { id: iid(), els: [{ id: 'body', kind: 'text', text: b.body }] } });
  for (const it of b.items || []) {
    const m = picOf(it);
    if (!m && !(it.els || []).some((e) => e.kind === 'image')) { out.push({ role: 'card', item: it, styles: styleOf(it.id) }); continue; }
    out.push({ role: 'image', item: { id: it.id, els: [{ id: 'img', kind: 'image', ...(m ? { media: m } : {}) }] } });
    const words = textEls(it);
    if (words.length) { const id = iid(); out.push({ role: 'caption', item: { id, els: words }, styles: Object.fromEntries(Object.entries(styleOf(it.id)).map(([k, v]) => [id + k.slice(it.id.length), v])) }); }
  }
  for (const m of b.media || []) {
    out.push({ role: 'image', item: { id: iid(), els: [{ id: 'img', kind: 'image', ...(m.path ? { media: { ...m, caption: undefined } } : {}) }] } });
    if (m.caption) out.push({ role: 'caption', item: { id: iid(), els: [{ id: 'cap', kind: 'text', text: m.caption }] } });
  }
  return out;
}

/** A picture fills its place on the grid, cropped to it, instead of keeping its own shape */
const fillPlace = (it: BlockItem): BlockItem => ({ ...it, els: (it.els || []).map((e) => (e.kind === 'image' ? { ...e, look: { ...e.look, ratio: 'auto', sh: 'fill', fit: e.look?.fit || 'fill' } } : e)) });

/** A stand-in for an empty place, in words that count as not written yet */
function blank(role: SlotRole, head: Head | undefined): BlockItem {
  const id = iid();
  if (role === 'head') return { id, els: [{ id: 'heading', kind: 'heading', text: HEAD }, ...(head?.intro ? [{ id: 'body', kind: 'text' as const, text: INTRO }] : [])] };
  if (role === 'image') return { id, els: [{ id: 'img', kind: 'image' }] };
  if (role === 'caption') return { id, els: [{ id: 'cap', kind: 'text', text: CAP }] };
  if (role === 'text') return { id, els: [{ id: 'body', kind: 'text', text: LINE }] };
  return { id, box: 'fill', els: [{ id: 'label', kind: 'label', text: LABEL }, { id: 'body', kind: 'text', text: LINE }] };
}
/** Which pieces can stand in for a place when none of its own kind are left */
const STAND_IN: Record<SlotRole, SlotRole[]> = { head: ['text'], text: ['head', 'card'], image: [], card: ['text'], caption: [] };

/** The section on the grid in a layout: its content moved into the layout's places, empty places filled with stand-ins,
 *  and anything the layout has no place for kept below, where it can be moved */
export function placeOnGrid(b: Block, layout: SectionLayout): Partial<Block> {
  const t = TEMPLATES[layout];
  if (!t) return {};
  const queue = piecesOf(b, t.head);
  const take = (role: SlotRole) => { for (const r of [role, ...STAND_IN[role]]) { const k = queue.findIndex((p) => p.role === r); if (k >= 0) return queue.splice(k, 1)[0]; } return null; };
  const items: BlockItem[] = [];
  const styles: Record<string, TextStyle> = {};
  const headStyle = (it: BlockItem) => { if (!t.head) return; for (const e of it.els || []) if (e.kind === 'heading' && !b.styles?.[`${it.id}.${e.id}`]?.ts) styles[`${it.id}.${e.id}`] = { ...styles[`${it.id}.${e.id}`], ts: t.head.ts }; };
  for (const sl of t.slots) {
    const p = take(sl.role);
    const it = p ? p.item : blank(sl.role, t.head);
    if (p?.styles) Object.assign(styles, p.styles);
    const placed: BlockItem = { ...(sl.role === 'image' ? fillPlace(it) : it), slot: sl.role, col: sl.c, w: sl.w, row: sl.r, h: sl.h, ...(sl.role === 'card' && !it.look?.fill && !it.look?.stroke && !it.box ? { box: 'fill' as const } : {}) };
    if (sl.role === 'caption') for (const e of placed.els || []) if (!styles[`${placed.id}.${e.id}`]?.ts && e.kind === 'text') styles[`${placed.id}.${e.id}`] = { ...styles[`${placed.id}.${e.id}`], ts: 'caption' };
    if (sl.role === 'head') headStyle(placed);
    items.push(placed);
  }
  // What's left goes in rows under the layout, side by side
  let row = Math.max(0, ...items.map((it) => (it.row || 1) + (it.h || 1) - 1)) + 1, col = 1, tall = 0;
  for (const p of queue) {
    const w = Math.min(GRID_COLS, p.item.w && b.g12 ? p.item.w : p.role === 'image' ? 4 : p.role === 'card' ? 4 : 6), h = p.item.h && b.g12 ? p.item.h : p.role === 'image' ? 4 : p.role === 'card' ? 3 : 1;
    if (col + w - 1 > GRID_COLS) { row += tall; col = 1; tall = 0; }
    items.push({ ...(p.role === 'image' ? fillPlace(p.item) : p.item), slot: p.role, col, w, row, h });
    if (p.styles) Object.assign(styles, p.styles);
    col += w; tall = Math.max(tall, h);
  }
  return {
    layout, kind: 'grid', g12: true, items, styles: { ...(b.g12 ? b.styles : {}), ...styles },
    eyebrow: undefined, heading: undefined, body: undefined, media: [], aside: undefined, cols: undefined, gridCols: GRID_COLS, rowH: undefined, rowGaps: undefined, dw: undefined,
    box: 'none', gapX: undefined, gapY: undefined, pad: undefined, flow: undefined, order: undefined, variant: undefined, swatches: undefined, side: undefined
  };
}

/** A new section on the grid, in a layout */
export const newGridSection = (layout: SectionLayout): Partial<Block> => placeOnGrid({ id: '', kind: 'grid', g12: true, items: [] }, layout);

/** The grid's cells on screen, from its box, its gutter and the heights its rows have now (rows past the last are
 *  square). Finds the cell under a point, and a cell's edges. */
export function gridCells(box: { left: number; top: number; width: number }, gap: number, rows: number[], cols = GRID_COLS, rowGap = gap) {
  const colW = (box.width - (cols - 1) * gap) / cols;
  const rowH = (r: number) => rows[r] ?? colW;
  const rowTop = (r: number) => { let y = box.top; for (let k = 0; k < r; k++) y += rowH(k) + rowGap; return y; };
  const colAt = (x: number) => Math.max(0, Math.min(cols - 1, Math.floor((x - box.left + gap / 2) / (colW + gap))));
  const rowAt = (y: number) => { let r = 0; while (r < 200 && y > rowTop(r + 1) - rowGap / 2) r++; return r; };
  const colLeft = (c: number) => box.left + c * (colW + gap);
  return { colW, colAt, rowAt, colLeft, rowTop, rowH };
}

/** The place two corners span, in cells (1-based column and row) */
export function spanOf(a: { c: number; r: number }, b: { c: number; r: number }) {
  return { col: Math.min(a.c, b.c) + 1, w: Math.abs(a.c - b.c) + 1, row: Math.min(a.r, b.r) + 1, h: Math.abs(a.r - b.r) + 1 };
}

/** The size a click (without dragging) gives what's added */
export const CLICK_SIZE: Record<string, { w: number; h: number }> = { box: { w: 3, h: 2 }, image: { w: 4, h: 3 }, text: { w: 4, h: 1 }, headline: { w: 6, h: 1 }, label: { w: 3, h: 1 }, button: { w: 2, h: 1 } };

/** A new thing drawn on the grid */
export function drawnItem(what: string, at: { col: number; w: number; row: number; h: number }): BlockItem {
  const id = iid();
  if (what === 'image') return { id, ...at, slot: 'image', els: [{ id: 'img', kind: 'image', look: { ratio: 'auto', sh: 'fill', fit: 'fill' } }] };
  if (what === 'box') return { id, ...at, slot: 'card', look: { fill: { type: 'colour', colour: '#EEEEEE' } }, els: [] };
  const kind = what === 'headline' ? 'heading' : what === 'label' ? 'label' : what === 'button' ? 'button' : 'text';
  return { id, ...at, slot: 'text', els: [kind === 'button' ? { id: 'e1', kind, text: 'Find out more', variant: 'primary' } : { id: 'e1', kind, text: kind === 'heading' ? 'Headline' : kind === 'label' ? 'Label' : 'Write something…' }] };
}

/** A colour written as a hex code, made #RRGGBB (short codes widened, any alpha dropped); anything else is no colour */
const hex6 = (c: string | undefined) => { const m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec((c || '').trim()); if (!m) return null; const h = m[1].length === 3 ? m[1].replace(/./g, (x) => x + x) : m[1].slice(0, 6); return '#' + h.toUpperCase(); };
const colourOf = (look: BlockItem['look']) => (look?.fill?.type === 'colour' ? hex6(look.fill.colour) : null);

/** A section on the grid with a fill of its own runs edge to edge across the page, a slice through the scroll, its
 *  words and pictures still on the grid. The fill is the section's colour; a statement whose colour sits on its headline
 *  frame instead (as sections placed on the grid, or brought in from Figma, can have it: the frame's own fill, the
 *  section's frame fill, or one coloured frame wrapping all its words) takes that colour as the section's, and the frame
 *  is drawn without it. */
export function sectionFill(b: Block): { bg: string; from?: string; el?: string; box?: boolean } | null {
  if (!b.g12) return null;
  const own = hex6(b.bg);
  if (own) return { bg: own };
  const items = (b.items || []).filter((x) => !x.hidden);
  const it = items.find((x) => x.slot === 'head') || (items.length === 1 ? items[0] : undefined);
  // A statement, or a section that is nothing but one frame of words
  const wordsOnly = items.length === 1 && !it?.media && !(it?.els || []).some((e) => e.kind === 'image' || (e.look?.fill && e.look.fill.type !== 'colour'));
  if (!it || (b.layout !== 'statement' && !wordsOnly)) return null;
  const c = colourOf(it.look);
  if (c) return { bg: c, from: it.id };
  const boxed = it.box ? it.box === 'fill' : b.box === 'fill';
  if (boxed && !it.look?.fill) { const bb = hex6(b.boxBg); if (bb) return { bg: bb, from: it.id, box: true }; }
  const top = (it.els || []).filter((e) => !e.hidden && !e.parent);
  if (top.length === 1 && top[0].kind === 'frame') { const fc = colourOf(top[0].look); if (fc) return { bg: fc, from: it.id, el: top[0].id }; }
  return null;
}

/** The section's frames with the colour it has taken (see sectionFill) left off the frame it came from, along with the
 *  padding and corners that kept the words off the colour's edge, so they line up with the page's left edge */
export function withoutSectionFill(items: BlockItem[], fill: ReturnType<typeof sectionFill>, sectionBox?: string): BlockItem[] {
  if (!fill?.from) return items;
  const bare = <L extends BlockItem['look']>(l: L): L => (l ? { ...l, fill: undefined, pad: undefined, padX: undefined, padY: undefined, radius: undefined } : l);
  return items.map((x) => {
    if (x.id !== fill.from) return x;
    if (fill.el) return { ...x, els: (x.els || []).map((e) => (e.id === fill.el ? { ...e, look: bare(e.look) } : e)) };
    return { ...x, pad: undefined, box: (x.box || sectionBox) === 'fill' ? 'none' : x.box, look: bare(x.look) };
  });
}

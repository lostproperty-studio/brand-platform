// Frames inside frames, as in Figma. A frame's elements stay one flat list (so everything that finds, edits or hides
// an element by its id keeps working); an element inside a nested frame names that frame as its parent. These pure
// functions wrap a selection in a new frame (auto layout or not), take a frame apart again, and copy and paste.

import type { Block, BlockItem, BoxAlign, FrameLook, ItemEl, TextStyle } from '@/lib/figma/blocks';

/** A frame's elements as a list (as itemEls in blocks.ts; kept here so this file has no runtime imports and can be tested on its own) */
const itemEls = (it: BlockItem): ItemEl[] => it.els || [
  ...(it.media ? [{ id: 'media', kind: 'image' as const, media: it.media }] : []),
  ...(it.label ? [{ id: 'label', kind: 'label' as const, text: it.label }] : []),
  ...(it.heading ? [{ id: 'heading', kind: 'heading' as const, text: it.heading }] : []),
  ...(it.body ? [{ id: 'body', kind: 'text' as const, text: it.body }] : [])
];

const nid = () => 'e-' + Math.random().toString(36).slice(2, 8);
const iid = () => 'i-' + Math.random().toString(36).slice(2, 8);
type Styles = Record<string, TextStyle>;

/** Whether a frame lays its contents out with auto layout. Frames from before the switch existed count as auto layout
 *  when they had a direction or alignment set. */
export const isAuto = (look?: FrameLook, align?: BoxAlign) => look?.auto ?? (!!look?.flow || !!(align && (align.x || align.y)));

/** The frames that hold elements: frame elements that something names as its parent */
const frameIds = (els: ItemEl[]) => new Set(els.filter((e) => e.kind === 'frame').map((e) => e.id));
/** The elements directly in a frame (no id: the elements directly in the item) */
export function kidsOf(els: ItemEl[], id?: string) {
  const f = frameIds(els);
  return els.filter((e) => (id ? e.parent === id : !e.parent || !f.has(e.parent)));
}
/** An element's id and everything inside it */
export function subtree(els: ItemEl[], id: string): string[] {
  const out = [id];
  for (let k = 0; k < out.length; k++) for (const e of els) if (e.parent === out[k]) out.push(e.id);
  return out;
}
/** The frame an element sits in (undefined: directly in the item) */
export const parentOf = (els: ItemEl[], id: string) => { const e = els.find((x) => x.id === id); return e?.parent && frameIds(els).has(e.parent) ? e.parent : undefined; };

/** Remove elements and everything inside them */
export function removeEls(els: ItemEl[], ids: string[]) {
  const gone = new Set(ids.flatMap((id) => subtree(els, id)));
  return els.filter((e) => !gone.has(e.id));
}

/** Wrap elements of one frame in a new frame, where the first of them was. They must share a parent; the frame
 *  takes the look given (auto layout or not). */
export function wrapEls(els: ItemEl[], ids: string[], frame: Partial<ItemEl> = {}): { els: ItemEl[]; id: string } | null {
  const picked = els.filter((e) => ids.includes(e.id));
  if (!picked.length) return null;
  const parent = parentOf(els, picked[0].id);
  if (picked.some((e) => parentOf(els, e.id) !== parent)) return null;
  const id = nid();
  const fr: ItemEl = { kind: 'frame', ...frame, id, parent };
  const at = els.indexOf(picked[0]);
  const out = els.map((e) => (ids.includes(e.id) ? { ...e, parent: id } : e));
  out.splice(at, 0, fr);
  return { els: out, id };
}
/** Take a frame apart: what was in it goes where it was, in the frame's own parent */
export function unwrapEl(els: ItemEl[], id: string): ItemEl[] {
  const fr = els.find((e) => e.id === id); if (!fr) return els;
  return els.filter((e) => e.id !== id).map((e) => (e.parent === id ? { ...e, parent: fr.parent } : e));
}
/** Move an element (and what's in it) before or after another, or into a frame, in the same list */
export function moveEl(els: ItemEl[], id: string, to: string | undefined, pos: 'before' | 'after' | 'inside'): ItemEl[] {
  const ids = subtree(els, id); if (to && ids.includes(to)) return els;
  const moving = els.filter((e) => ids.includes(e.id)); const rest = els.filter((e) => !ids.includes(e.id));
  const target = rest.find((e) => e.id === to);
  const parent = pos === 'inside' ? to : target ? parentOf(rest, target.id) : undefined;
  moving[0] = { ...moving[0], parent };
  let at = rest.length;
  if (target && pos !== 'inside') at = rest.indexOf(target) + (pos === 'after' ? subtree(rest, target.id).length : 0);
  else if (pos === 'inside' && to) { const inside = subtree(rest, to); at = Math.max(...inside.map((x) => rest.findIndex((e) => e.id === x))) + 1; }
  return [...rest.slice(0, at), ...moving, ...rest.slice(at)];
}

/** An item's elements as a free list with fresh ids, and its styles keyed to a new item id */
function freshEls(it: BlockItem, styles: Styles, toItem: string): { els: ItemEl[]; styles: Styles } {
  const src = it.els || itemEls(it);
  const map = new Map(src.map((e) => [e.id, nid()]));
  const els = src.map((e) => ({ ...e, id: map.get(e.id)!, parent: e.parent && map.has(e.parent) ? map.get(e.parent) : undefined }));
  const st: Styles = {};
  for (const [old, nw] of map) { const s = styles[`${it.id}.${old}`]; if (s) st[`${toItem}.${nw}`] = s; }
  return { els, styles: st };
}
/** A frame's own layout and look as a nested frame */
const asFrame = (it: BlockItem, id: string): ItemEl => ({ id, kind: 'frame', name: it.name || (it.label || it.heading || itemEls(it).find((e) => e.text)?.text || '').replace(/\s+/g, ' ').trim().slice(0, 28) || undefined, hidden: it.hidden,
  look: { ...(it.look || {}), ...(it.align ? { align: it.align } : {}), ...(it.gap !== undefined ? { gap: it.gap } : {}), ...(it.pad !== undefined && it.look?.pad === undefined ? { pad: it.pad } : {}), sw: it.look?.sw ?? 'fill' } });

/** Wrap frames of a section in one new frame, where the first of them was: each becomes a frame inside it */
export function wrapItems(b: Block, idx: number[], auto: boolean): { patch: Partial<Block>; item: number } | null {
  const items = b.items || []; const pick = [...new Set(idx)].filter((n) => items[n]).sort((x, y) => x - y);
  if (pick.length < 2) return null;
  const id = iid(); let styles: Styles = { ...(b.styles || {}) }; const els: ItemEl[] = [];
  for (const n of pick) {
    const it = items[n]; const fid = nid();
    const f = freshEls(it, styles, id);
    els.push(asFrame(it, fid), ...f.els.map((e) => (e.parent ? e : { ...e, parent: fid })));
    for (const k of Object.keys(styles)) if (k.startsWith(it.id + '.')) delete styles[k];
    styles = { ...styles, ...f.styles };
  }
  const first = items[pick[0]];
  const row = b.kind !== 'columns' || b.flow?.dir !== 'col';
  const grid = b.kind === 'grid' ? (() => { const ps = pick.map((n) => items[n]); const c0 = Math.min(...ps.map((x) => x.col || 1)); const c1 = Math.max(...ps.map((x) => (x.col || 1) + (x.w || 2))); const r0 = Math.min(...ps.map((x) => x.row || 1)); const r1 = Math.max(...ps.map((x) => (x.row || 1) + (x.h || 1))); return first.col || first.row ? { col: c0, w: c1 - c0, row: r0, h: r1 - r0 } : { w: Math.min(b.gridCols || 6, ps.reduce((s, x) => s + (x.w || 2), 0)), h: Math.max(...ps.map((x) => x.h || 2)) }; })() : { w: pick.reduce((s, n) => s + (items[n].w || 1), 0) };
  const item: BlockItem = { id, els, box: 'none', ...grid, look: { auto, ...(auto ? { flow: row ? 'row' : 'col' } : {}) }, name: auto ? 'Auto layout' : 'Frame' };
  const next = items.filter((_, n) => !pick.includes(n)); next.splice(pick[0], 0, item);
  return { patch: { items: next, styles, ...(b.kind === 'columns' && b.flow?.dir !== 'col' ? { cols: Math.max(1, Math.min(6, next.length)) } : {}) }, item: pick[0] };
}
/** Take a frame of a section apart: each thing directly in it becomes a frame of the section, where it was */
export function unwrapItem(b: Block, i: number): { patch: Partial<Block> } | null {
  const items = b.items || []; const it = items[i]; if (!it?.els) return null;
  const top = kidsOf(it.els);
  if (!top.some((e) => e.kind === 'frame' && kidsOf(it.els!, e.id).length)) return null;
  let styles: Styles = { ...(b.styles || {}) };
  const made: BlockItem[] = top.map((e) => {
    const nidI = iid();
    const inner = subtree(it.els!, e.id).map((x) => it.els!.find((y) => y.id === x)!);
    const holder = e.kind === 'frame' && kidsOf(it.els!, e.id).length;
    const els = holder ? inner.filter((x) => x.id !== e.id).map((x) => (x.parent === e.id ? { ...x, parent: undefined } : x)) : inner.map((x) => (x.id === e.id ? { ...x, parent: undefined } : x));
    for (const x of els) { const s = styles[`${it.id}.${x.id}`]; if (s) styles[`${nidI}.${x.id}`] = s; }
    const { align, gap, auto, ...look } = (holder ? e.look : undefined) || {};
    return { id: nidI, els, name: holder ? e.name : undefined, hidden: holder ? e.hidden : undefined, w: b.kind === 'grid' ? it.w : 1, h: it.h, box: it.box,
      ...(holder ? { look: { ...look, auto }, align, gap } : {}) };
  });
  for (const k of Object.keys(styles)) if (k.startsWith(it.id + '.')) delete styles[k];
  const next = [...items]; next.splice(i, 1, ...made);
  return { patch: { items: next, styles, ...(b.kind === 'columns' && b.flow?.dir !== 'col' ? { cols: Math.max(1, Math.min(6, next.length)) } : {}) } };
}

// ---------- Copy and paste, inside the editor
export type Clip = { kind: 'els'; els: ItemEl[]; styles: Styles } | { kind: 'items'; items: BlockItem[]; styles: Styles };
let clip: Clip | null = null;
const current = () => clip;
export const clipboard = () => clip;
export const setClipboard = (c: Clip | null) => { clip = c; };
/** Copy elements of one frame (with what's in them), keyed by element id */
export function copyEls(it: BlockItem, ids: string[], styles: Styles = {}) { const c = clipEls(it, ids, styles); if (c) clip = c; return !!c; }
export function clipEls(it: BlockItem, ids: string[], styles: Styles = {}): Clip | null {
  const els = it.els || itemEls(it);
  const keep = new Set(ids.flatMap((id) => subtree(els, id)));
  const picked = els.filter((e) => keep.has(e.id)).map((e) => (e.parent && keep.has(e.parent) ? e : { ...e, parent: undefined }));
  if (!picked.length) return null;
  const st: Styles = {}; for (const e of picked) { const s = styles[`${it.id}.${e.id}`]; if (s) st[e.id] = s; }
  return { kind: 'els', els: structuredClone(picked), styles: st };
}
export function copyItems(b: Block, idx: number[]) { const c = clipItems(b, idx); if (c) clip = c; return !!c; }
export function clipItems(b: Block, idx: number[]): Clip | null {
  const items = idx.map((n) => b.items?.[n]).filter(Boolean) as BlockItem[]; if (!items.length) return null;
  const st: Styles = {}; for (const [k, v] of Object.entries(b.styles || {})) if (items.some((it) => k.startsWith(it.id + '.'))) st[k] = v;
  return { kind: 'items', items: structuredClone(items), styles: st };
}
/** Paste copied elements into a frame: inside the given frame element, or after it, or at the end */
export function pasteEls(it: BlockItem, styles: Styles, at?: { id: string; inside: boolean }, clip: Clip | null = current()): { els: ItemEl[]; styles: Styles; ids: string[] } | null {
  if (clip?.kind !== 'els') return null;
  const base = it.els || itemEls(it);
  const map = new Map(clip.els.map((e) => [e.id, nid()]));
  const parent = at ? (at.inside ? at.id : parentOf(base, at.id)) : undefined;
  const add = clip.els.map((e) => ({ ...structuredClone(e), id: map.get(e.id)!, parent: e.parent ? map.get(e.parent) : parent }));
  const st = { ...styles }; for (const [old, s] of Object.entries(clip.styles)) st[`${it.id}.${map.get(old)}`] = s;
  let k = base.length;
  if (at && !at.inside) { const j = base.findIndex((e) => e.id === at.id); if (j >= 0) k = j + subtree(base, at.id).length; }
  else if (at?.inside) { const inside = subtree(base, at.id); k = Math.max(...inside.map((x) => base.findIndex((e) => e.id === x))) + 1; }
  return { els: [...base.slice(0, k), ...add, ...base.slice(k)], styles: st, ids: add.filter((e) => e.parent === parent).map((e) => e.id) };
}
/** Paste copied frames into a section, after the given frame (or at the end) */
export function pasteItems(b: Block, after?: number, clip: Clip | null = current()): { patch: Partial<Block>; at: number; n: number } | null {
  if (clip?.kind !== 'items' || !['columns', 'grid', 'carousel'].includes(b.kind)) return null;
  const st = { ...(b.styles || {}) };
  const add = clip.items.map((it) => { const id = iid(); for (const [k, s] of Object.entries(clip!.styles)) if (k.startsWith(it.id + '.')) st[id + k.slice(it.id.length)] = s; return { ...structuredClone(it), id, col: undefined, row: undefined }; });
  const items = [...(b.items || [])]; const at = after === undefined ? items.length : after + 1;
  items.splice(at, 0, ...add);
  return { patch: { items, styles: st, ...(b.kind === 'columns' && b.flow?.dir !== 'col' ? { cols: Math.max(1, Math.min(6, items.length)) } : {}) }, at, n: add.length };
}

/** A section as clients saw it before frames inside frames (while the 'frames' release stage hides them): what was in
 *  a nested frame sits directly in its frame, and auto layout follows the old rules */
export function withoutFrames(b: Block): Block {
  const strip = (l?: FrameLook) => { if (!l || (l.auto === undefined && l.flow !== 'grid')) return l; const { auto: _a, ...rest } = l; void _a; return { ...rest, flow: rest.flow === 'grid' ? undefined : rest.flow }; };
  if (!b.items?.some((it) => it.look?.auto !== undefined || it.look?.flow === 'grid' || it.els?.some((e) => e.parent || e.look?.auto !== undefined))) return b;
  return { ...b, items: b.items.map((it) => {
    const els = it.els ? it.els.filter((e) => !(e.kind === 'frame' && it.els!.some((x) => x.parent === e.id))).map((e) => ({ ...e, parent: undefined, look: strip(e.look) })) : undefined;
    return { ...it, look: strip(it.look), ...(els ? { els } : {}) };
  }) };
}

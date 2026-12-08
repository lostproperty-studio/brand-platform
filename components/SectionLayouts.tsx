'use client';
import { closestLayout } from '@/lib/figma/faithful';
import { useEffect, useState } from 'react';
import type { Block, BlockItem, BlockKind, BlockMedia, SectionLayout } from '@/lib/figma/blocks';
import { KINDS, KindIcon } from '@/components/GuideEditor';

// Section layouts, like choosing a slide layout: Lost Property's layout library (the guidelines template's "_layout
// library" in Figma), each set up with the library's arrangement, spacing and frame styles. Every section starts
// with a headline; the PDF tab has an equivalent page for each (lib/pdf.ts). In the editor each section is a slide
// with clear edges; the client sees one continuous page.

const iid = () => 'i' + Math.random().toString(36).slice(2, 8);
// Stand-in words: anything that ends "goes here" counts as not written yet (lib/placeholder.ts), so a new section never
// reaches the client portal or the AI connector looking finished
const HEAD = 'Headline goes here', INTRO = 'A short introduction goes here.', LABEL = 'Label goes here', LINE = 'A sentence or two goes here.', CAP = 'Caption goes here';
const card = (n: number): BlockItem => ({ id: iid(), label: String(n).padStart(2, '0'), heading: HEAD, body: LINE });
/** A text frame: a label at the top, a line of text on the bottom */
const col = (): BlockItem => ({ id: iid(), label: LABEL, body: LINE });
/** An empty picture, ready for one to be dropped in, in the layout's shape */
const pic = (w: number, h: number, caption?: string): BlockMedia => ({ path: '', w, h, kind: 'photo', ...(caption ? { caption } : {}) });
/** A frame with a picture on top and a label and a line under it */
const picItem = (w: number, h: number): BlockItem => ({ id: iid(), els: [{ id: 'img', kind: 'image', look: { ratio: `${w}:${h}` } }, { id: 'label', kind: 'label', text: LABEL }, { id: 'body', kind: 'text', text: LINE }] });

export type LayoutGroup = 'Text' | 'Text beside' | 'Columns and grids' | 'Images and carousels';
export type LayoutDef = { id: SectionLayout; group: LayoutGroup; label: string; help: string; make: () => Partial<Block>; art: React.ReactNode; /** Kept for sections made with it, not offered for new ones */ legacy?: boolean };

// Wireframes, drawn on a 120×72 slide
const T = <><rect x="10" y="9" width="46" height="5" rx="1" className="lw-ink" /><rect x="10" y="17" width="70" height="3" rx="1" className="lw-mute" /></>;
const H1 = <rect x="10" y="9" width="46" height="5" rx="1" className="lw-ink" />;
/** The words in a narrow column on the left, for the "text beside" layouts */
const L = <><rect x="10" y="10" width="24" height="3.5" rx="1" className="lw-ink" /><rect x="10" y="17" width="24" height="2.5" rx="1" className="lw-mute" /><rect x="10" y="22" width="18" height="2.5" rx="1" className="lw-mute" /></>;
const row = (n: number, y: number, h: number, cls: string, x0 = 10, w0 = 100, gap = 3) => Array.from({ length: n }, (_, i) => { const w = (w0 - (n - 1) * gap) / n; return <rect key={i} x={x0 + i * (w + gap)} y={y} width={w} height={h} rx="1.5" className={cls} />; });
const lines = (n: number, y: number, h: number, x0 = 10, w0 = 100, gap = 3) => Array.from({ length: n }, (_, i) => { const w = (w0 - (n - 1) * gap) / n, x = x0 + i * (w + gap); return <g key={i}><rect x={x} y={y} width={w * 0.5} height="2.5" rx="1" className="lw-ink" /><rect x={x} y={y + h} width={w * 0.8} height="2" rx="1" className="lw-mute" /></g>; });
const boxes = (n: number) => Array.from({ length: n }, (_, i) => { const w = (100 - (n - 1) * 3) / n, x = 10 + i * (w + 3); return <g key={i}><rect x={x} y="30" width={w} height="32" rx="1.5" className="lw-box" /><rect x={x + 3} y="33" width={w * 0.4} height="2.5" rx="1" className="lw-ink" /><rect x={x + 3} y="56" width={w * 0.7} height="2" rx="1" className="lw-mute" /></g>; });

export const LAYOUTS: LayoutDef[] = [
  // Text
  { id: 'headline', group: 'Text', label: 'Headline', help: 'A large headline on its own, to open a run of sections.', make: () => ({ kind: 'divider', heading: HEAD, body: undefined }), art: <><rect x="10" y="30" width="70" height="10" rx="1.5" className="lw-ink" /></> },
  { id: 'text', group: 'Text', label: 'Text', help: 'One point: a headline that counts or claims, then a sentence or three.', make: () => ({ kind: 'text', body: LINE }), art: <><rect x="10" y="28" width="58" height="5" rx="1" className="lw-ink" /><rect x="10" y="37" width="64" height="2.5" rx="1" className="lw-mute" /><rect x="10" y="42" width="40" height="2.5" rx="1" className="lw-mute" /></> },
  { id: 'statement', group: 'Text', label: 'Statement', help: 'Something in the brand’s voice, said big and on its own, on a band of colour.', make: () => ({ kind: 'statement', heading: 'A statement goes here.', body: undefined, bg: '#EFEFEF', full: true }), art: <><rect x="0" y="0" width="120" height="72" className="lw-panel" /><rect x="10" y="28" width="70" height="6" rx="1.5" className="lw-inv" /><rect x="10" y="37" width="44" height="6" rx="1.5" className="lw-inv" /></> },
  // Text beside
  { id: 'aside-long', group: 'Text beside', label: 'Text + long text', help: 'A headline and introduction on the left, longer writing beside them: an about us, a story.', make: () => ({ kind: 'text', aside: true, body: INTRO, extras: [{ id: 'x' + iid(), kind: 'text', text: 'Longer text goes here.' }] }), art: <>{L}{Array.from({ length: 7 }, (_, i) => <rect key={i} x="44" y={10 + i * 5} width={i === 6 ? 40 : 66} height="2.5" rx="1" className="lw-mute" />)}<rect x="44" y="50" width="26" height="8" rx="1" className="lw-box" /></> },
  { id: 'aside-table', group: 'Text beside', label: 'Text + table', help: 'A grid of labelled cells beside the words: principles, the question each asks, how it should feel.', make: () => ({ kind: 'grid', aside: true, body: INTRO, gridCols: 3, rowH: 'l', box: 'fill', gapX: 4, gapY: 4, items: Array.from({ length: 9 }, () => ({ id: iid(), label: LABEL, heading: 'Text goes here', w: 1, h: 2 })) }), art: <>{L}{[10, 31, 52].map((y) => <g key={y}>{row(3, y, 19, 'lw-box', 44, 66, 1.5)}</g>)}</> },
  { id: 'aside-image', group: 'Text beside', label: 'Text + image', help: 'The words on the left, one picture beside them.', make: () => ({ kind: 'image', aside: true, body: INTRO, media: [pic(887, 688)] }), art: <>{L}<rect x="44" y="10" width="66" height="52" rx="1.5" className="lw-img" /></> },
  { id: 'aside-pair', group: 'Text beside', label: 'Text + two images', help: 'The words on the left, two tall pictures side by side: placements, a pair.', make: () => ({ kind: 'media', aside: true, body: INTRO, cols: 2, media: [pic(441, 688, CAP), pic(441, 688, CAP)] }), art: <>{L}{row(2, 10, 52, 'lw-img', 44, 66, 2)}</> },
  { id: 'aside-colours', group: 'Text beside', label: 'Text + colours', help: 'The words on the left, the palette as tall panels, the lead colour widest.', make: () => ({ kind: 'swatches', aside: true, swatchStyle: 'panels', body: INTRO, swatches: [{ name: 'Colour name', hex: '#EFEFEF' }, { name: 'Colour name', hex: '#EFEFEF' }, { name: 'Colour name', hex: '#EFEFEF' }] }), art: <>{L}<rect x="44" y="10" width="40" height="52" className="lw-box" /><rect x="85.5" y="10" width="11.5" height="52" className="lw-box" /><rect x="98.5" y="10" width="11.5" height="52" className="lw-panel" /></> },
  // Columns and grids
  { id: 'pics2', group: 'Columns and grids', label: '2 images, described', help: 'Two pictures, each with a label and a line: a pair of modes, a do and a don’t.', make: () => ({ kind: 'columns', body: INTRO, cols: 2, flow: { dir: 'row' }, box: 'none', gapX: 10, items: [picItem(612, 408), picItem(612, 408)] }), art: <>{T}{row(2, 26, 26, 'lw-img')}{lines(2, 55, 5)}</> },
  { id: 'pics3', group: 'Columns and grids', label: '3 images, described', help: 'Three pictures, each with a label and a line.', make: () => ({ kind: 'columns', body: INTRO, cols: 3, flow: { dir: 'row' }, box: 'none', gapX: 10, items: [picItem(409, 408), picItem(409, 408), picItem(409, 408)] }), art: <>{T}{row(3, 26, 26, 'lw-img')}{lines(3, 55, 5)}</> },
  { id: 'caps2', group: 'Columns and grids', label: '2 images, captioned', help: 'Two pictures with a small caption under each: where it’s used.', make: () => ({ kind: 'media', body: undefined, cols: 2, media: [pic(619, 500, CAP), pic(619, 500, CAP)] }), art: <>{H1}{row(2, 20, 38, 'lw-img')}{row(2, 61, 2, 'lw-mute').map((r, i) => <g key={i} transform="scale(1)">{r}</g>)}</> },
  { id: 'caps3', group: 'Columns and grids', label: '3 images, captioned', help: 'Three pictures with a small caption under each.', make: () => ({ kind: 'media', body: undefined, cols: 3, media: [pic(409, 500, CAP), pic(409, 500, CAP), pic(409, 500, CAP)] }), art: <>{H1}{row(3, 20, 38, 'lw-img')}{row(3, 61, 2, 'lw-mute')}</> },
  { id: 'cols2', group: 'Columns and grids', label: '2 text frames', help: 'Two frames, a label at the top and a line at the bottom: colourways, modes.', make: () => ({ kind: 'columns', body: INTRO, cols: 2, flow: { dir: 'row' }, box: 'fill', gapX: 10, pad: 24, items: [col(), col()] }), art: <>{T}{boxes(2)}</> },
  { id: 'cols3', group: 'Columns and grids', label: '3 text frames', help: 'Three frames: points, examples or modes.', make: () => ({ kind: 'columns', body: INTRO, cols: 3, flow: { dir: 'row' }, box: 'fill', gapX: 10, pad: 24, items: [col(), col(), col()] }), art: <>{T}{boxes(3)}</> },
  { id: 'cols4', group: 'Columns and grids', label: '4 text frames', help: 'Four smaller frames: type styles, values, sizes.', make: () => ({ kind: 'columns', body: INTRO, cols: 4, flow: { dir: 'row' }, box: 'fill', gapX: 10, pad: 24, items: [col(), col(), col(), col()] }), art: <>{T}{boxes(4)}</> },
  { id: 'bento', group: 'Columns and grids', label: 'Bento grid', help: 'One tall frame with smaller ones and a picture beside it: a concept on a page.', make: () => ({ kind: 'grid', body: undefined, gridCols: 4, rowH: 'm', box: 'fill', gapX: 10, gapY: 10, pad: 24, items: [
    { id: iid(), label: LABEL, body: LINE, w: 2, h: 6 }, { id: iid(), label: LABEL, heading: HEAD, w: 2, h: 3 }, { id: iid(), label: LABEL, body: LINE, w: 1, h: 3 },
    { id: iid(), w: 1, h: 3, els: [{ id: 'img', kind: 'image', look: { sh: 'fill' } }], pad: 0 }] }), art: <>{H1}<rect x="10" y="20" width="49" height="44" rx="1.5" className="lw-box" /><rect x="61" y="20" width="49" height="21" rx="1.5" className="lw-box" /><rect x="61" y="43" width="23.5" height="21" rx="1.5" className="lw-box" /><rect x="86.5" y="43" width="23.5" height="21" rx="1.5" className="lw-img" /></> },
  // Images and carousels
  { id: 'image', group: 'Images and carousels', label: 'Image and caption', help: 'One picture across the page, a caption and a line under it. Words never go on the picture.', make: () => ({ kind: 'image', heading: undefined, body: 'A description goes here.', media: [pic(1248, 832, CAP)] }), art: <><rect x="10" y="8" width="100" height="48" rx="1.5" className="lw-img" /><rect x="10" y="59" width="16" height="2" rx="1" className="lw-mute" /><rect x="10" y="63" width="30" height="2.5" rx="1" className="lw-ink" /></> },
  { id: 'slides', group: 'Images and carousels', label: 'Image carousel', help: 'Large pictures to click through, the next one peeking in, with one caption under them.', make: () => ({ kind: 'carousel', variant: 'images', body: 'A description goes here.', order: ['head', 'items', 'body'], media: [pic(1248, 832, CAP), pic(1248, 832, CAP), pic(1248, 832, CAP)] }), art: <>{H1}<rect x="10" y="20" width="88" height="38" rx="1.5" className="lw-img" /><rect x="101" y="20" width="19" height="38" rx="1.5" className="lw-img lw-fade" /><rect x="10" y="61" width="30" height="2.5" rx="1" className="lw-mute" /></> },
  { id: 'slides-captions', group: 'Images and carousels', label: 'Image carousel, captioned', help: 'Pictures to click through, each with its own small caption: in action, applications.', make: () => ({ kind: 'carousel', variant: 'images', body: undefined, media: [pic(1200, 800, CAP), pic(1200, 800, CAP), pic(1200, 800, CAP)] }), art: <>{H1}<rect x="10" y="20" width="84" height="38" rx="1.5" className="lw-img" /><rect x="97" y="20" width="23" height="38" rx="1.5" className="lw-img lw-fade" /><rect x="10" y="61" width="12" height="2" rx="1" className="lw-mute" /><rect x="97" y="61" width="12" height="2" rx="1" className="lw-mute lw-fade" /></> },
  { id: 'carousel', group: 'Images and carousels', label: 'Card carousel', help: 'Wide cards that scroll sideways, a number at the top and a big line at the bottom: principles, steps.', make: () => ({ kind: 'carousel', variant: 'cards', body: undefined, box: 'fill', pad: 48, items: [1, 2, 3].map(card) }), art: <>{H1}<rect x="10" y="20" width="78" height="42" rx="1.5" className="lw-box" /><rect x="15" y="50" width="50" height="5" rx="1" className="lw-ink" /><rect x="91" y="20" width="29" height="42" rx="1.5" className="lw-box lw-fade" /></> },
  // Earlier layouts, kept for sections made with them
  { id: 'split', group: 'Images and carousels', legacy: true, label: 'Text and image', help: 'Text on the left, an image on the right.', make: () => ({ kind: 'split', side: 'right', media: [] }), art: <><rect x="10" y="16" width="42" height="5" rx="1" className="lw-ink" /><rect x="10" y="25" width="46" height="3" rx="1" className="lw-mute" /><rect x="64" y="10" width="46" height="52" rx="2" className="lw-img" /></> }
];
const GROUPS: LayoutGroup[] = ['Text', 'Text beside', 'Columns and grids', 'Images and carousels'];

/** The layout a section has: the one it was made with, while it still fits what it's made of, else worked out from that */
export function layoutOf(b: Block): SectionLayout | null {
  const def = b.layout ? LAYOUTS.find((x) => x.id === b.layout) : undefined;
  // On the 12-column grid: the layout it was last given (the content may have been moved since)
  if (b.g12) return def ? def.id : null;
  // Rebuilt exactly from Figma: the layout it was matched to, whatever it's built from
  if (b.dw && b.items?.length) return def && def.id !== 'bento' ? def.id : closestLayout(b.items);
  if (def && def.make().kind === b.kind && !!def.make().aside === !!b.aside) {
    if (b.kind !== 'columns' || !/^(cols|pics)\d$/.test(def.id) || Number(def.id.slice(-1)) === Math.min(4, Math.max(2, (b.items || []).length || b.cols || 3))) return def.id;
  }
  if (b.kind === 'columns') return (`cols${Math.min(4, Math.max(2, (b.items || []).length || b.cols || 3))}`) as SectionLayout;
  if (b.kind === 'carousel') return b.variant === 'images' ? 'slides-captions' : 'carousel';
  if (b.kind === 'grid') return b.aside ? 'aside-table' : 'bento';
  if (b.kind === 'image') return b.aside ? 'aside-image' : 'image';
  if (b.kind === 'split') return 'split';
  if (b.kind === 'statement') return 'statement';
  if (b.kind === 'divider') return 'headline';
  if (b.kind === 'swatches' && b.aside) return 'aside-colours';
  if (b.kind === 'media') return b.aside ? 'aside-pair' : (b.media || []).length >= 3 ? 'caps3' : 'caps2';
  if (b.kind === 'text') return b.aside ? 'aside-long' : 'text';
  return null;
}
export const layoutLabel = (b: Block) => { const l = layoutOf(b); if (b.g12 && !l) return 'Freeform'; return l ? LAYOUTS.find((x) => x.id === l)!.label : KINDS.find(([k]) => k === b.kind)?.[1] || 'Section'; };

/** A new section in a layout: a headline (and, where the layout has one, an introduction), then the layout's content */
export function newSection(layout: SectionLayout): Partial<Block> {
  const d = LAYOUTS.find((x) => x.id === layout)!;
  return { layout, heading: HEAD, ...d.make() };
}

/** Changes a section's layout and keeps its content: frames stay frames, pictures stay pictures, colours stay colours.
 *  The new layout brings its own arrangement and spacing; anything it has no room for is kept, out of sight. */
export function convertSection(b: Block, to: SectionLayout): Partial<Block> {
  const t = LAYOUTS.find((x) => x.id === to)!.make();
  const items = b.items || [];
  const media = (b.media || []).filter((m) => m.path);
  const itemPics = items.flatMap((it) => [it.media, ...(it.els || []).map((e) => (e.kind === 'image' ? e.media : undefined))]).filter((m): m is BlockMedia => !!m?.path);
  const out: Partial<Block> = {
    layout: to, kind: t.kind, aside: t.aside, swatchStyle: t.swatchStyle, cols: t.cols, box: t.box, gridCols: t.gridCols, rowH: t.rowH, gapX: t.gapX, gapY: t.gapY, pad: t.pad,
    flow: t.flow, variant: t.variant, order: t.order, full: t.full ?? (t.kind === 'statement' ? b.full : undefined), ratio: t.kind === 'statement' ? b.ratio : undefined,
    ...(t.kind === 'statement' ? { bg: b.bg || t.bg } : {})
  };
  if (t.items) {
    // The frames you have, in the new layout's sizes; new empty ones only to make up its number
    const base = items.length ? items : media.map((m) => ({ id: iid(), media: m } as BlockItem));
    out.items = [...t.items.map((ti, i) => (base[i] ? { ...base[i], w: ti.w, h: ti.h } : ti)), ...base.slice(t.items.length).map((it) => ({ ...it, w: t.kind === 'columns' ? 1 : it.w }))];
    if (t.kind === 'columns') out.cols = Math.min(4, Math.max(t.cols || 2, out.items.length));
  }
  if (t.media) {
    const have = media.length ? media : itemPics;
    const n = t.kind === 'image' ? 1 : t.kind === 'media' ? Math.max(t.media.length, Math.min(4, have.length)) : Math.max(t.media.length, have.length);
    out.media = have.length ? have.slice(0, n) : t.media;
    if (t.kind === 'media') out.cols = Math.min(4, out.media.length);
  }
  if (t.swatches) out.swatches = b.swatches?.length ? b.swatches : t.swatches;
  if (t.kind === 'text' || t.kind === 'split') out.body = b.body || items.map((it) => [it.heading, it.body].filter(Boolean).join(': ')).filter(Boolean).join('\n\n') || t.body;
  if (t.kind === 'statement') out.heading = b.heading || items[0]?.heading || t.heading;
  if (to === 'split') out.side = 'right';
  return out;
}

const OTHER: BlockKind[] = ['text', 'divider', 'swatches', 'media', 'spacer'];

/** The layout picker: the layout library as slide thumbnails in groups, and the other kinds of section below */
const PICK = LAYOUTS.filter((l) => !l.legacy);
export type FigmaPick = { load: () => Promise<{ file: string; layouts: { id: string; name: string; chapter: string; thumb?: string }[] }>; pick: (id: string) => Promise<void> };

export function LayoutPicker({ title = 'Add a section', current, onPick, onPickKind, onClose, figma }: { title?: string; current?: SectionLayout | null; onPick: (l: SectionLayout) => void; onPickKind?: (k: BlockKind) => void; onClose: () => void;
  /** Add from Figma: the layouts in the project's Figma guidelines, to import one as the new section */ figma?: FigmaPick }) {
  const [focus, setFocus] = useState(0);
  const [tab, setTab] = useState<'layouts' | 'figma'>('layouts');
  const [fig, setFig] = useState<{ file: string; layouts: { id: string; name: string; chapter: string; thumb?: string }[] } | null>(null);
  const [err, setErr] = useState(''), [busy, setBusy] = useState<string | null>(null), [q, setQ] = useState('');
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true); }, [onClose]);
  function openFigma() {
    setTab('figma');
    if (fig || !figma) return;
    setErr(''); figma.load().then(setFig).catch((e) => setErr(e instanceof Error ? e.message : 'Couldn’t read the Figma file.'));
  }
  async function choose(id: string) {
    if (!figma || busy) return;
    setBusy(id); setErr('');
    try { await figma.pick(id); } catch (e) { setErr(e instanceof Error ? e.message : 'Couldn’t import that layout.'); setBusy(null); }
  }
  const shown = (fig?.layouts || []).filter((l) => !q.trim() || `${l.name} ${l.chapter}`.toLowerCase().includes(q.trim().toLowerCase()));
  const chapters = [...new Set(shown.map((l) => l.chapter))];
  return <div className="cf-back" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <div className="cf lp-pick" role="dialog" aria-modal="true" aria-labelledby="lp-t">
      <div className="lp-top">
        <h2 id="lp-t" className="cf-t">{title}</h2>
        {figma ? <div className="lp-tabs" role="tablist" aria-label="Where the section comes from">
          <button type="button" role="tab" aria-selected={tab === 'layouts'} className={tab === 'layouts' ? 'on' : ''} onClick={() => setTab('layouts')}>Layouts</button>
          <button type="button" role="tab" aria-selected={tab === 'figma'} className={tab === 'figma' ? 'on' : ''} onClick={openFigma}>From Figma</button>
        </div> : null}
      </div>
      {tab === 'layouts' ? <>
        <p className="cf-b">Every section starts with a headline and an introduction. Pick what comes after.</p>
        {GROUPS.map((g) => { const ls = PICK.filter((l) => l.group === g); return ls.length ? <section key={g} aria-label={g}>
          <p className="lp-h">{g}</p>
          <div className="lp-grid" role="listbox" aria-label={g}>
            {ls.map((l) => { const i = PICK.indexOf(l); return <button key={l.id} role="option" aria-selected={current === l.id} autoFocus={i === 0} className={'lp-opt' + (current === l.id ? ' on' : '')} onClick={() => onPick(l.id)} onFocus={() => setFocus(i)}>
              <svg viewBox="0 0 120 72" aria-hidden>{l.art}</svg>
              <b>{l.label}</b><span>{l.help}</span>
            </button>; })}
          </div>
        </section> : null; })}
        {onPickKind ? <><p className="lp-h">Other sections</p><div className="lp-other">{OTHER.map((k) => <button key={k} className="lp-kind" onClick={() => onPickKind(k)}><KindIcon k={k} />{KINDS.find(([x]) => x === k)?.[1]}</button>)}</div></> : null}
        <span className="sr" aria-live="polite">{PICK[focus]?.label}</span>
      </> : <div className="lp-fig">
        <div className="lp-fig-bar">
          <p className="cf-b">{fig ? <>Layouts in <b>{fig.file}</b>. Pick one to add it here, with its pictures and words.</> : err ? null : 'Reading the Figma file…'}</p>
          {fig && fig.layouts.length > 8 ? <input className="lp-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search layouts" aria-label="Search layouts" /> : null}
        </div>
        {err ? <p className="lp-err" role="alert">{err}</p> : null}
        {!fig && !err ? <div className="lp-fgrid" aria-busy>{Array.from({ length: 6 }, (_, i) => <div key={i} className="lp-fopt sk"><span className="lp-fimg" /></div>)}</div> : null}
        {fig && !fig.layouts.length ? <p className="cf-b">No layouts found. Frames on the Guidelines page are named for their layout (Cards, Columns, Split and so on).</p> : null}
        {chapters.map((c) => <section key={c} aria-label={c}>
          <p className="lp-h">{c}</p>
          <div className="lp-fgrid" role="listbox" aria-label={`Layouts in ${c}`}>
            {shown.filter((l) => l.chapter === c).map((l) => <button key={l.id} type="button" role="option" aria-selected={busy === l.id} className={'lp-fopt' + (busy === l.id ? ' on' : '')} disabled={!!busy && busy !== l.id} onClick={() => choose(l.id)}>
              <span className="lp-fimg">{l.thumb ? <img src={l.thumb} alt="" loading="lazy" /> : null}{busy === l.id ? <i className="lp-fbusy">Importing…</i> : null}</span>
              <b>{l.name}</b>
            </button>)}
          </div>
        </section>)}
      </div>}
      <div className="cf-row"><button className="btn" onClick={onClose} disabled={!!busy}>Cancel</button></div>
    </div>
  </div>;
}

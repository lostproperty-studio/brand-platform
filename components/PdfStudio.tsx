'use client';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlignCenter, AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignLeft, AlignStartHorizontal, AlignStartVertical, ArrowUpRight, ChevronDown, Hash, Heading as HeadingIc, Upload, BadgeCheck, PanelTop, Calendar, AlignLeft as TextIc, Frame as FrameIc, ImagePlus, MousePointer2, SquarePlus, Trash2, Type as TypeIc, Copy, ChevronRight, Download, Eye, EyeOff, Grid3x3, Keyboard, Link2, Link2Off, Loader2, Redo2, RotateCcw, Rows3, Undo2 } from 'lucide-react';
import type { Block, Guide } from '@/lib/portal/guide';
import { defaultSystem, type GuideSystem, type SpaceRule } from '@/lib/guideSystem';
import { groupOf, groupTexts, itemEls, textPart, ungroupTexts } from '@/lib/figma/blocks';
import {
  SLIDE_H, SLIDE_W, STYLE_IDS, STYLE_USE, areaBox, gradientCss, inkOn, blockImages, cellAt, headerParts, canBecome, defaultStyles, diffBlock, masterText, ownChanges, logoFor, mergeBlock, ovEntries, readPdf, resolveStyles, slideSpec, toV2, slideSysCss, tidyOv, visibleBlock,
  type Area, type BlockOv, type Fit, type HeadLayout, type Pos, type KitLogo, type Look, type LogoPlace, type PdfCase, type PdfSettings, type PdfStyle, type SlideAdd, type SlideOverrides, type StyleId, type VAlign
} from '@/lib/pdf';
import { Slide, SlideBox, type SlideCtx, type SlideInfo } from '@/components/pdf/Slide';
import { Focus, I, Num, Pics, Row, Seg, SpanPick, Swatches } from '@/components/pdf/controls';
import { DpHead, DpPx, DpRow, DpSec, DpSeg, Inspector } from '@/components/GuideInspector';
import type { Sel, ToolbarFont } from '@/components/GuideDock';
import { editorOwnsUndo } from '@/lib/editorUndo';
import { LayersPanel, type MenuEntry } from '@/components/LayersPanel';
import { isAuto } from '@/lib/frames';
import { FillPicker } from '@/components/FillPicker';
import type { BlockMedia, FrameLook } from '@/lib/figma/blocks';
import { download, fileName, slidesDeck, slidesPdf } from '@/components/pdf/exportDeck';
import { slidesPlugin } from '@/lib/figmaDeck';
import '@/components/pdf/pdf.css';

type Colour = { name: string; hex: string };
type Font = { role: string; name: string; weights?: number[] };
type Rect = { x: number; y: number; w: number; h: number };

// The PDF tab: a slide editor for the guidelines as a 16:9 deck, built to feel like the guideline editor. Each section
// slide is the guideline's section itself, in its own styles, laid across the slide's grid: a header frame (an auto
// layout of its label, headline and introduction) and a content frame, each covering columns and rows of the grid and
// snapping to it when moved or resized. Click a section, frame, text or image on the slide to select it, and the design panel
// shows the guideline editor's own controls for it. The words and pictures are linked to the guidelines (the
// master) and can't be changed here; every layout and formatting change is kept in the PDF's settings, shown as a
// change from the guidelines, and can be put back one at a time or for the whole slide.
export function PdfStudio({ projectId, client, guide, urls, logos = [], colours, content, fontCss, system, fonts }: {
  projectId: string; client: string; guide: Guide | null; urls: Record<string, string>; logos?: KitLogo[]; colours: Colour[];
  content: unknown; fontCss: string; system: GuideSystem | null; fonts: Font[];
}) {
  const [cfg, setCfg] = useState<PdfSettings>(() => readPdf(content, colours));
  const [sel, setSel] = useState('title');
  const [dsel, setDsel] = useState<Sel | null>(null);
  const [multi, setMulti] = useState<Sel[]>([]);
  const [tab, setTab] = useState<'design' | 'doc'>('design');
  const [keysOpen, setKeysOpen] = useState(false);
  const [fillOpen, setFillOpen] = useState(false);
  // Allow overrides: the adding toolbar, for text boxes and frames of the PDF's own. xsel is the added thing selected.
  const [overrides, setOverrides] = useState(false);
  const [xsel, setXsel] = useState<string | null>(null);
  const [addFill, setAddFill] = useState(false);
  const [dragAdd, setDragAdd] = useState<string | null>(null);
  // One of the slide's own elements selected (its logo, words, chapter header, page number), and the assets panel
  const [fsel, setFsel] = useState<string | null>(null);
  const [fixRect, setFixRect] = useState<Rect | null>(null);
  const [assetsOpen, setAssetsOpen] = useState(true);
  const assetIn = useRef<HTMLInputElement>(null);
  const addFileIn = useRef<HTMLInputElement>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  const [printing, setPrinting] = useState(false);
  const [msg, setMsg] = useState('');
  const [added, setAdded] = useState<Record<string, string>>({});
  const [show, setShow] = useState({ grid: true });
  const [linked, setLinked] = useState(() => { const m = cfg.margins; return m.left === m.right && m.top === m.bottom; });
  const [overflow, setOverflow] = useState('');
  // Logo files are reachable as 'logo:<kit path>', so a frame can be filled with one
  const allUrls = useMemo(() => ({ ...urls, ...added, ...Object.fromEntries(logos.map((l) => ['logo:' + l.key, l.url])) }), [urls, added, logos]);
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem('pd2-show') || 'null'); if (v && typeof v.grid === 'boolean') setShow(v); } catch { /* the default is fine */ } }, []);
  const toggle = (k: 'grid') => setShow((s) => { const n = { ...s, [k]: !s[k] }; try { localStorage.setItem('pd2-show', JSON.stringify(n)); } catch { /* not kept */ } return n; });

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(cfg); latest.current = cfg;
  const persist = useCallback((next: PdfSettings) => {
    latest.current = next; setCfg(next); setMsg('Saving…');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { fetch(`/api/projects/${projectId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: { pdf: latest.current } }) }).then((r) => setMsg(r.ok ? 'Saved' : 'Couldn’t save. Try again.')).catch(() => setMsg('Couldn’t save. Try again.')); }, 600);
  }, [projectId]);
  // Undo and redo, as in the guideline editor: every change is a step, except quick runs of them (a slider being
  // dragged, a frame being moved across the grid), which are one
  const past = useRef<PdfSettings[]>([]), future = useRef<PdfSettings[]>([]), lastStep = useRef(0), holding = useRef(false);
  const save = useCallback((next: PdfSettings) => {
    const now = Date.now();
    if (!holding.current && now - lastStep.current > 600) { past.current.push(latest.current); if (past.current.length > 200) past.current.shift(); }
    lastStep.current = now; future.current = [];
    persist(next);
  }, [persist]);
  const step = (dir: 'undo' | 'redo') => {
    const from = dir === 'undo' ? past : future, to = dir === 'undo' ? future : past;
    const x = from.current.pop(); if (!x) { setMsg(dir === 'undo' ? 'Nothing to undo' : 'Nothing to redo'); return; }
    to.current.push(latest.current); lastStep.current = 0; persist(x);
  };
  useEffect(() => { if (msg !== 'Saved' && msg !== 'Linked' && !msg.startsWith('Nothing')) return; const t = setTimeout(() => setMsg(''), 1500); return () => clearTimeout(t); }, [msg]);

  const chapters = (guide?.chapters || []).filter((c) => !c.removed && !c.hidden);
  const skip = new Set(cfg.skip || []);
  // Every slide, in order, with page numbers for the ones that go in
  const all: SlideInfo[] = useMemo(() => {
    const out: SlideInfo[] = [{ kind: 'title', id: 'title', label: 'Title', page: 0 }];
    chapters.forEach((c, n) => {
      out.push({ kind: 'divider', chapter: c.id, n: n + 1, id: 'd:' + c.id, label: c.title, page: 0 });
      for (const b of c.blocks) if (!b.hidden && b.draft !== 'draft' && b.draft !== 'missing' && b.kind !== 'cover' && (b.kind !== 'divider' || cfg.v === 2) && b.kind !== 'spacer') out.push({ kind: 'section', chapter: c.id, n: n + 1, block: b.id, id: 's:' + b.id, label: (b.heading || b.eyebrow || 'Section').replace(/\s+/g, ' ').slice(0, 48), page: 0 });
    });
    let p = 1; for (const s of out) { const off = s.kind !== 'title' && (skip.has(s.chapter) || (s.kind === 'section' && skip.has(s.block))); s.page = off ? 0 : p++; }
    return out;
  }, [guide, cfg.skip, cfg.v]); // eslint-disable-line react-hooks/exhaustive-deps
  const included = all.filter((s) => s.page > 0);
  const cur = all.find((s) => s.id === sel) || all[0];
  const curCh = cur.kind !== 'title' ? chapters.find((c) => c.id === cur.chapter) : undefined;
  const master = cur.kind === 'section' ? curCh?.blocks.find((b) => b.id === cur.block) : undefined;
  const ov: SlideOverrides = cfg.slides[cur.id] || {};
  // The section as the slide shows it: the guide's, with this slide's changes, without what's left out
  const shown: Block | undefined = useMemo(() => (master ? visibleBlock(mergeBlock(master, ov.block)) : undefined), [master, ov.block]);
  const spec = slideSpec(cfg, cur.id, cur.kind, shown);
  const skipKey = cur.kind === 'divider' ? cur.chapter : cur.kind === 'section' ? cur.block : null;
  const toggleSkip = (id: string) => save({ ...cfg, skip: skip.has(id) ? [...skip].filter((x) => x !== id) : [...skip, id] });
  // A new slide selects its content frame (a title slide or divider, the slide itself)
  useEffect(() => { setDsel(cur.kind === 'section' ? { block: cur.block } : null); setMulti([]); }, [cur.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const sys0 = useMemo(() => system || defaultSystem({}), [system]);
  const sys: GuideSystem = useMemo(() => ({ ...sys0, space: { ...sys0.space, ...cfg.space } }), [sys0, cfg.space]);
  // On the new grid, a guide with no styles of its own takes the platform's (so sections keep their web sizes)
  const typeSys = cfg.v === 2 ? sys0 : system;
  const styles = resolveStyles(cfg, typeSys);
  const base = useMemo(() => defaultStyles(typeSys, cfg.v), [typeSys, cfg.v]);
  const typeCss = STYLE_IDS.map((id) => { const s = styles[id]; return `.pd2-root .pd2-t-${id}, .pd2-print .pd2-t-${id} { font-family: var(--font-${s.font}, var(--font)); font-size: ${s.size}px; font-weight: ${s.weight}; line-height: ${s.leading}; letter-spacing: ${s.tracking}em; text-transform: ${s.case === 'upper' ? 'uppercase' : s.case === 'lower' || s.case === 'sentence' ? 'lowercase' : s.case === 'title' ? 'capitalize' : 'none'}; font-variant-caps: ${s.case === 'smallcaps' ? 'all-small-caps' : 'normal'}; }${s.case === 'sentence' ? ` .pd2-root .pd2-t-${id}::first-letter, .pd2-print .pd2-t-${id}::first-letter { text-transform: uppercase; }` : ''}`; }).join('\n');
  const guideCss = slideSysCss(styles, sys.space, cfg.scale);

  // A slide's own settings: set some, or clear them back to the document's
  const setOvFor = (id: string, patch: Partial<SlideOverrides>) => {
    const c = latest.current; const cur0 = c.slides[id] || {};
    const n: Record<string, unknown> = { ...cur0, ...patch };
    for (const k of Object.keys(n)) if (n[k] === undefined) delete n[k];
    const slides = { ...c.slides }; if (Object.keys(n).length) slides[id] = n as SlideOverrides; else delete slides[id];
    save({ ...c, slides });
  };
  const setOv = (patch: Partial<SlideOverrides>) => setOvFor(cur.id, patch);
  const clear = (...keys: (keyof SlideOverrides)[]) => setOv(Object.fromEntries(keys.map((k) => [k, undefined])));
  const has = (...keys: (keyof SlideOverrides)[]) => keys.some((k) => ov[k] !== undefined);
  const setKind = <K extends 'title' | 'divider' | 'section'>(k: K, v: Partial<PdfSettings[K]>) => save({ ...cfg, [k]: { ...cfg[k], ...v } });
  const setStyle = (id: StyleId, v: Partial<PdfStyle> | null) => {
    const st = { ...cfg.styles };
    if (!v) delete st[id]; else { const n = { ...(st[id] || {}), ...v } as Record<string, unknown>; for (const [k, x] of Object.entries(n)) if (x === (base[id] as Record<string, unknown>)[k]) delete n[k]; if (Object.keys(n).length) st[id] = n as Partial<PdfStyle>; else delete st[id]; }
    save({ ...cfg, styles: st });
  };

  // ---------- Formatting a section in the PDF: the guideline editor's changes, kept as the slide's own
  const setBlockOv = (block: BlockOv | undefined) => setOv({ block: tidyOv(block) });
  const editBlock = (_id: string, patch: Partial<Block>) => {
    if (!master || !shown) return;
    if (patch.kind && patch.kind !== shown.kind && !canBecome(master, patch.kind)) { setMsg('That layout rearranges the words and pictures, so it can only be changed in Guidelines.'); return; }
    const latestOv = latest.current.slides[cur.id]?.block;
    const now = visibleBlock(mergeBlock(master, latestOv));
    const next = { ...now, ...patch };
    // With Allow overrides, changed words and pictures are the slide's own; otherwise only layout and formatting are kept
    setBlockOv({ ...(diffBlock(master, next, latestOv) || {}), ...(overrides ? ownChanges(master, now, next, latestOv) : {}) });
  };
  /** The section with one of its texts changed */
  const withText = (b: Block, key: string, v: string): Partial<Block> => {
    if (key === 'eyebrow' || key === 'heading' || key === 'body') return { [key]: v } as Partial<Block>;
    if (key.startsWith('x-')) return { extras: (b.extras || []).map((x) => ('x-' + x.id === key ? { ...x, text: v } : x)) };
    const [iid, f] = key.split('.');
    return { items: (b.items || []).map((it) => (it.id !== iid ? it : it.els ? { ...it, els: it.els.map((e) => (e.id === f ? { ...e, text: v } : e)) } : { ...it, [f]: v })) };
  };
  const setWords = (key: string, v: string) => { if (!shown || !master) return; editBlock(shown.id, withText(shown, key, v.trim() ? v : masterText(master, key) || '')); };
  /** The selected picture replaced by another (an upload or an asset), on this slide only */
  const swapSel = (path: string, at: Sel | null = dsel) => {
    if (!shown || !at?.el) return false;
    const el = at.el, items = shown.items || [];
    const pic = (m?: BlockMedia) => (m ? { ...m, path } : m);
    if (el.startsWith('img:')) { const k = Number(el.slice(4)); editBlock(shown.id, { media: (shown.media || []).map((m, n) => (n === k ? pic(m)! : m)) }); return true; }
    if (el.startsWith('itemimg:')) { const i = Number(el.slice(8)); editBlock(shown.id, { items: items.map((it, n) => (n === i ? { ...it, media: pic(it.media) } : it)) }); return true; }
    if (el.includes('.') && at.item !== undefined) {
      const [iid, eid] = el.split('.'); const e = items[at.item]?.els?.find((x) => x.id === eid);
      if (e?.media) { editBlock(shown.id, { items: items.map((it) => (it.id !== iid ? it : { ...it, els: it.els!.map((x) => (x.id === eid ? { ...x, media: pic(x.media) } : x)) })) }); return true; }
    }
    return false;
  };
  const ownPicIn = useRef<HTMLInputElement>(null);
  // Double-click a section's text with overrides on to type over it on the slide. The slide is drawn afresh after, so
  // the typing never fights the renderer.
  const [slideRev, setSlideRev] = useState(0);
  const editInline = (t: HTMLElement) => {
    if (!overrides || cur.kind !== 'section' || !shown || !master) return false;
    const hit = selAt(t); const key = hit?.el;
    if (!hit || !key || key === HEAD || masterText(master, key) === undefined) return false;
    const node = nodesFor(hit)[0]; if (!node) return false;
    setDsel(hit);
    node.contentEditable = 'true'; node.spellcheck = true; node.classList.add('pd3-typing'); node.focus();
    const r = document.createRange(); r.selectNodeContents(node); const sl = window.getSelection(); sl?.removeAllRanges(); sl?.addRange(r);
    let cancel = false;
    const done = () => {
      node.removeEventListener('blur', done); node.removeEventListener('keydown', key0);
      const v = node.innerText.replace(/\n{3,}/g, '\n\n').trim();
      node.contentEditable = 'false'; setSlideRev((n) => n + 1);
      if (!cancel && v !== (masterText(shown, key) || '').trim()) setWords(key, v);
    };
    const key0 = (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === 'Escape') { cancel = true; node.blur(); } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) node.blur(); };
    node.addEventListener('blur', done); node.addEventListener('keydown', key0);
    return true;
  };
  const pickOwn = () => ownPicIn.current?.click();
  const linkedMsg = () => setMsg('Pictures are linked to the guidelines. Replace them in Guidelines and the PDF follows.');
  const setSys = (s: GuideSystem) => { const space: Partial<Record<SpaceRule, number>> = {}; for (const [k, v] of Object.entries(s.space) as [SpaceRule, number][]) if (v !== sys0.space[k]) space[k] = v; save({ ...latest.current, space }); };
  /** Leave the selected text, picture, element or frame out of this slide (it stays in the guidelines) */
  const hideSel = (at: Sel | null = dsel) => {
    if (!shown || !at) return;
    const el = at.el, items = shown.items || [], i = at.item;
    if (el === 'eyebrow' || el === 'heading' || el === 'body') { editBlock(shown.id, { [el]: undefined } as Partial<Block>); setDsel({ block: shown.id }); return; }
    if (el?.startsWith('x-')) { editBlock(shown.id, { extras: (shown.extras || []).filter((x) => 'x-' + x.id !== el) }); setDsel({ block: shown.id }); return; }
    if (el?.startsWith('img:')) { const k = Number(el.slice(4)); editBlock(shown.id, { media: (shown.media || []).map((m, n) => (n === k ? { ...m, path: '' } : m)) }); setDsel({ block: shown.id }); return; }
    if (i === undefined || !items[i]) return;
    const it = items[i];
    if (el?.startsWith('itemimg:')) { editBlock(shown.id, { items: items.map((x, n) => (n === i ? { ...x, media: undefined } : x)) }); setDsel({ block: shown.id, item: i }); return; }
    if (el?.includes('.')) {
      const eid = el.split('.')[1];
      editBlock(shown.id, { items: items.map((x, n) => (n !== i ? x : x.els ? { ...x, els: x.els.filter((e) => e.id !== eid) } : { ...x, [eid]: undefined })) });
      setDsel({ block: shown.id, item: i }); return;
    }
    editBlock(shown.id, { items: items.filter((x) => x.id !== it.id) }); setDsel({ block: shown.id });
  };

  /** Auto layout on or off for the selected frame (⇧A, ⌥⇧A). Putting several things in a new frame changes the
   *  guidelines, so that's done there. */
  const autoOf = () => {
    if (!shown || !dsel || dsel.item === undefined || multi.length > 1) return null;
    const items = shown.items || [], i = dsel.item, it = items[i]; if (!it) return null;
    const eid = dsel.el?.includes('.') ? dsel.el.split('.')[1] : undefined; const fe = eid ? it.els?.find((x) => x.id === eid && x.kind === 'frame') : undefined;
    if (eid && !fe) return null;
    const on = fe ? isAuto(fe.look, fe.look?.align) : isAuto(it.look, it.align || shown.boxAlign);
    const set = (v: boolean) => editBlock(shown.id, { items: items.map((x, n) => (n !== i ? x : fe ? { ...x, els: (x.els || []).map((y) => (y.id === fe.id ? { ...y, look: { ...(y.look || {}), auto: v } } : y)) } : { ...x, look: { ...(x.look || {}), auto: v } })) });
    return { on, set };
  };
  function pdfAuto(on: boolean) {
    const a = autoOf();
    if (!a) { setMsg(multi.length > 1 ? 'Putting several things in a new frame changes the guidelines, so do it there.' : 'Select a frame to give it auto layout.'); return; }
    if (a.on !== on) a.set(on);
  }
  const pdfMenu = (): MenuEntry[] => {
    const a = autoOf(); const texts = (multi.length ? multi : dsel ? [dsel] : []).filter((x) => x.el && textPart(x.el));
    const grp = shown && dsel?.el ? (dsel.el.startsWith('grp:') ? dsel.el.slice(4) : groupOf(shown, textPart(dsel.el))?.id) : undefined;
    return [
      a?.on ? { label: 'Remove auto layout', keys: '⌥⇧A', run: () => pdfAuto(false) } : { label: 'Add auto layout', keys: '⇧A', run: () => pdfAuto(true), off: !a },
      null,
      { label: 'Group texts', keys: '⌘G', run: () => { if (!shown) return; const r = groupTexts(shown, texts.map((x) => x.el!)); if (r) { editBlock(shown.id, { groups: r.groups }); setMulti([]); setDsel({ block: shown.id, el: 'grp:' + r.id }); } }, off: texts.length < 2 },
      { label: 'Ungroup', keys: '⇧⌘G', run: () => { if (shown && grp) { editBlock(shown.id, { groups: ungroupTexts(shown, grp) }); setDsel({ block: shown.id }); } }, off: !grp },
      null,
      { label: 'Leave out of the PDF', keys: '⌫', run: () => hideSel(), off: !dsel || (dsel.item === undefined && !dsel.el) }
    ];
  };

  async function upload(f: File): Promise<string | null> {
    setMsg('Uploading…');
    const fd = new FormData(); fd.set('file', f);
    const r = await fetch(`/api/projects/${projectId}/guide/upload`, { method: 'POST', body: fd }).catch(() => null); const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok || !j.path) { setMsg(j.error || 'The upload didn’t go through.'); return null; }
    setAdded((a) => ({ ...a, [j.path]: j.url })); setMsg(''); return j.path as string;
  }

  // Export: the slides drawn full size off screen, then made into a PDF, or a deck for the Figma plug-in
  const printRef = useRef<HTMLDivElement>(null);
  const [exportOpen, setExportOpen] = useState(false);
  useEffect(() => {
    if (!exportOpen) return;
    const off = (e: MouseEvent) => { if (!(e.target as Element).closest?.('.pd2-exp')) setExportOpen(false); };
    document.addEventListener('mousedown', off); return () => document.removeEventListener('mousedown', off);
  }, [exportOpen]);
  async function exportAs(kind: 'pdf' | 'figma') {
    setExportOpen(false); setPrinting(true); setMsg('Getting the slides ready…');
    try {
      // Wait for the copy to render, its pictures to load and the fonts to be ready
      await new Promise((r) => setTimeout(r, 150));
      await document.fonts?.ready;
      const imgs = [...(printRef.current?.querySelectorAll<HTMLImageElement>('img') || [])];
      await Promise.all(imgs.map((im) => { im.loading = 'eager'; return im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; setTimeout(r, 8000); }); }));
      await new Promise((r) => setTimeout(r, 300));
      const els = [...(printRef.current?.querySelectorAll<HTMLElement>(':scope > .pd2-page > .pd2-page-in > .pd2-s') || [])];
      const name = fileName(`${client} brand guidelines`);
      if (kind === 'pdf') {
        const pdf = await slidesPdf(els, `${client} brand guidelines`, (n, of) => setMsg(`Slide ${n} of ${of}…`));
        download(pdf, name + '.pdf', 'application/pdf');
      } else {
        const deck = await slidesDeck(els.map((el, i) => ({ el, name: slideName(included[i]) })), latest.current, `${client} brand guidelines`, (n, of) => setMsg(`Picture ${n} of ${of}…`));
        download(JSON.stringify(deck), name + ' (Figma).json', 'application/json');
      }
      setMsg('');
    } catch (e) {
      console.error(e);
      setMsg(kind === 'pdf' ? 'The PDF couldn’t be made. Try again.' : 'The Figma file couldn’t be made. Try again.');
    }
    setPrinting(false);
  }
  const slideName = (s: SlideInfo) => `${String(s.page).padStart(2, '0')} ${s.kind === 'title' ? 'Title' : s.label}`;

  // Pictures to choose from: this slide's chapter first, then the rest of the guide, then this session's uploads
  const pics = useMemo(() => {
    const seen = new Set<string>(); const out: { path: string; url: string }[] = [];
    const add = (p?: string) => { if (p && !seen.has(p) && allUrls[p] && !/\.(svg|mp4|webm|mov)$/i.test(p)) { seen.add(p); out.push({ path: p, url: allUrls[p] }); } };
    Object.keys(added).forEach(add);
    if (curCh) for (const b of curCh.blocks) blockImages(b).filter((m) => m.kind === 'photo').forEach((m) => add(m.path));
    for (const c of chapters) for (const b of c.blocks) blockImages(b).filter((m) => m.kind === 'photo').forEach((m) => add(m.path));
    return out.slice(0, 24);
  }, [curCh, chapters, allUrls, added]); // eslint-disable-line react-hooks/exhaustive-deps
  const withCurrent = (p?: string) => (p && allUrls[p] && !pics.some((x) => x.path === p) ? [{ path: p, url: allUrls[p] }, ...pics] : pics);

  const ctx: SlideCtx | null = guide ? { cfg, guide, urls: allUrls, logos, client, total: included.length } : null;
  const onWords = (s: SlideInfo) => (k: string, v: string) => {
    if (s.kind === 'title') setKind('title', { [k]: v || undefined } as Partial<PdfSettings['title']>);
    if (s.kind === 'divider') save({ ...cfg, dividers: { ...(cfg.dividers || {}), [s.chapter]: { ...(cfg.dividers?.[s.chapter] || {}), [k]: v || undefined } } });
  };

  // ---------- Selecting on the slide, as in the guideline editor
  const boxRef = useRef<HTMLDivElement>(null);
  const [rects, setRects] = useState<{ sel: Rect | null; hover: Rect | null; marks: Rect[]; multi?: Rect[] }>({ sel: null, hover: null, marks: [] });
  const hoverNode = useRef<HTMLElement | null>(null);
  const visibleMedia = (b: Block) => (b.media || []).map((m, k) => ({ m, k })).filter(({ m }) => m.path && allUrls[m.path]).map(({ k }) => k);
  const itemNodes = (z: Element | null) => (z ? [...z.querySelectorAll<HTMLElement>('.gi, .gc-card')] : []);
  /** What was clicked: the text, picture, element in a frame, frame or section under the pointer */
  const selAt = (t: HTMLElement): Sel | null => {
    if (!shown) return null;
    const block = shown.id;
    const f = t.closest<HTMLElement>('[data-pdf-field]'); if (f) return { block, el: f.dataset.pdfField };
    if (t.closest('[data-zone="head"]')) return { block, el: HEAD };
    // Outside the frames: the slide itself
    const z = t.closest('[data-zone="body"]'); if (!z) return null;
    const items = shown.items || [];
    const itemNode = t.closest<HTMLElement>('.gi, .gc-card');
    if (itemNode && z.contains(itemNode)) {
      const i = itemNodes(z).indexOf(itemNode); const it = items[i]; if (!it) return { block };
      const e = t.closest<HTMLElement>('[data-el]');
      if (e && itemNode.contains(e)) { const eid = e.dataset.el!; return !it.els && eid === 'media' ? { block, item: i, el: `itemimg:${i}` } : { block, item: i, el: `${it.id}.${eid}` }; }
      return { block, item: i };
    }
    const group = t.closest('.gb-columns, .gb-grid, .gc-track'); if (group && z.contains(group)) return { block, el: 'items' };
    const fig = t.closest<HTMLElement>('.gb-fig');
    if (fig && z.contains(fig)) { const k = [...z.querySelectorAll('.gb-fig')].indexOf(fig); const orig = visibleMedia(shown)[k]; if (orig !== undefined) return { block, el: `img:${orig}` }; }
    const part = t.closest<HTMLElement>('[data-part^="x-"]'); if (part) return { block, el: part.dataset.part };
    const grp = t.closest<HTMLElement>('[data-group]'); if (grp && !t.closest('.gb-part')) return { block, el: 'grp:' + grp.dataset.group };
    if (t.closest('.gb-stmt-h, .gb-h')) return { block, el: 'heading' };
    if (t.closest('.gb-eb')) return { block, el: 'eyebrow' };
    if (t.closest('.gb-body')) return { block, el: 'body' };
    return { block };
  };
  /** Where a selection is on the slide */
  const nodesFor = (s: Sel | null): HTMLElement[] => {
    const root = boxRef.current; if (!root || !s || !shown) return [];
    const head = root.querySelector<HTMLElement>('[data-zone="head"]'), z = root.querySelector<HTMLElement>('[data-zone="body"]');
    const el = s.el;
    if (s.item !== undefined) {
      const node = itemNodes(z)[s.item]; if (!node) return [];
      if (!el) return [node];
      if (el.startsWith('itemimg:')) return [node.querySelector<HTMLElement>('[data-el="media"]') || node];
      const eid = el.split('.')[1]; const e = node.querySelector<HTMLElement>(`[data-el="${CSS.escape(eid)}"]`);
      return [e?.querySelector<HTMLElement>(':scope > .fr, :scope > .gi-icon, :scope > p, :scope > div') || e || node];
    }
    if (!el) return z ? [z] : [];
    if (el === HEAD) return head ? [head] : [];
    if (el === 'items') { const g = z?.querySelector<HTMLElement>('.gb-columns, .gb-grid, .gc-track'); return g ? [g] : []; }
    const field = root.querySelector<HTMLElement>(`[data-pdf-field="${CSS.escape(el)}"]`); if (field) return [field];
    if (el.startsWith('img:')) { const k = visibleMedia(shown).indexOf(Number(el.slice(4))); const f = z?.querySelectorAll<HTMLElement>('.gb-fig')[k]; return f ? [f] : []; }
    if (el.startsWith('grp:')) { const g = z?.querySelector<HTMLElement>(`[data-group="${CSS.escape(el.slice(4))}"]`); return g ? [g] : []; }
    if (el.startsWith('x-')) { const p = z?.querySelector<HTMLElement>(`[data-part="${CSS.escape(el)}"]`); return p ? [p] : []; }
    const sel0 = el === 'heading' ? '.gb-stmt-h, .gb-h' : el === 'eyebrow' ? '.gb-eb' : '.gb-body';
    const n = [...(z?.querySelectorAll<HTMLElement>(sel0) || [])].find((x) => !x.closest('.gi, .gc-card'));
    return n ? [n] : [];
  };
  const rectOf = (ns: HTMLElement[]): Rect | null => {
    const box = boxRef.current?.getBoundingClientRect(); if (!box || !ns.length) return null;
    const rs = ns.map((n) => n.getBoundingClientRect()).filter((r) => r.width || r.height); if (!rs.length) return null;
    const x = Math.min(...rs.map((r) => r.left)), y = Math.min(...rs.map((r) => r.top)), r = Math.max(...rs.map((q) => q.right)), b = Math.max(...rs.map((q) => q.bottom));
    return { x: x - box.left, y: y - box.top, w: r - x, h: b - y };
  };
  const entries = useMemo(() => (master ? ovEntries(ov.block, master) : []), [master, ov.block]);
  // The selection outline, the hover outline and a dot on everything changed for the PDF, measured after each render
  useLayoutEffect(() => {
    const measure = () => {
      const marks: Rect[] = [];
      if (shown) for (const e of entries) {
        const i = e.scope.item ? (shown.items || []).findIndex((x) => x.id === e.scope.item) : -1;
        if (e.scope.item && i < 0) continue;
        const s: Sel = { block: shown.id, ...(i >= 0 ? { item: i } : {}), ...(e.scope.el ? { el: e.scope.el } : e.scope.text ? { el: e.scope.text } : {}) };
        if (!e.scope.item && !e.scope.el && !e.scope.text) continue;
        const r = rectOf(nodesFor(s)); if (r && !marks.some((m) => m.x === r.x && m.y === r.y)) marks.push(r);
      }
      document.querySelectorAll('[data-sel-on]').forEach((n) => n.removeAttribute('data-sel-on'));
      const ns = nodesFor(dsel); if (ns[0]) ns[0].setAttribute('data-sel-on', '');
      const multiR = multi.map((m0) => rectOf(nodesFor(m0))).filter((r): r is Rect => !!r);
      setRects((p) => ({ ...p, sel: rectOf(ns), marks, multi: multiR }));
    };
    measure();
    const t = setTimeout(measure, 120); document.fonts?.ready.then(measure);
    return () => clearTimeout(t);
  }, [dsel, multi, cfg, cur.id, entries]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const measure = () => { const n = fsel ? boxRef.current?.querySelector<HTMLElement>(`.pd2-zoom [data-fix="${CSS.escape(fsel)}"]`) : null; setFixRect(n ? rectOf([n]) : null); };
    measure(); const t = setTimeout(measure, 120); return () => clearTimeout(t);
  }, [fsel, cfg, cur.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const onDown = (e: React.MouseEvent) => {
    const t0 = e.target as HTMLElement;
    if (t0.closest('.pd3-chip, .pd3-place')) return;
    // Something added to the slide: select it, and drag to move it on the grid (double-click a text to write in it)
    const addNode = t0.closest<HTMLElement>('[data-add]');
    if (addNode) {
      if (t0.isContentEditable && document.activeElement === t0) return;
      const id = addNode.dataset.add!, a = adds.find((x) => x.id === id);
      e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur?.();
      setMulti([]); setDsel(null); setXsel(id); setTab('design');
      if (a) dragArea(e, a.area, (n) => editAdd(id, { area: n }), 'move', zoomNow());
      return;
    }
    if (xsel) setXsel(null);
    // The slide's own elements: the logo, its words, the chapter header and the page number
    const fixNode = t0.closest<HTMLElement>('[data-fix]');
    if (fixNode) {
      if (!t0.isContentEditable) { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur?.(); }
      setMulti([]); setDsel(null); setFsel(fixNode.dataset.fix!); setTab('design'); return;
    }
    if (fsel) setFsel(null);
    if (cur.kind !== 'section') return;
    e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur?.(); const s0 = selAt(e.target as HTMLElement);
    // Shift adds texts to the selection, to group them with ⌘G
    if (e.shiftKey && s0?.el && dsel?.el && textPart(s0.el) && textPart(dsel.el)) { const base = multi.length ? multi : [dsel]; const has = base.some((x) => x.el === s0.el); setMulti(has ? base.filter((x) => x.el !== s0.el) : [...base, s0]); setDsel(s0); setTab('design'); return; }
    setMulti([]); setDsel(s0); setTab('design');
  };
  const onMove = (e: React.MouseEvent) => {
    if (cur.kind !== 'section' || drag.current) return;
    const s = selAt(e.target as HTMLElement); const ns = nodesFor(s);
    if (ns[0] === hoverNode.current) return; hoverNode.current = ns[0] || null;
    setRects((p) => ({ ...p, hover: rectOf(ns) }));
  };
  // Figma's way round the layers: Esc (or ⇧Enter) selects the frame around, Enter the first thing inside
  const headFields = shown && spec.headArea ? headerParts(shown) : { eyebrow: false, heading: false, body: false };
  const hasHeadFrame = !!spec.headArea && Object.values(headFields).some(Boolean);
  const parentOf = (s: Sel | null): Sel | null => {
    if (!s || !shown) return null;
    if (s.el && s.item !== undefined) return { block: s.block, item: s.item };
    if (s.item !== undefined) return ['columns', 'grid', 'carousel'].includes(shown.kind) ? { block: s.block, el: 'items' } : { block: s.block };
    if (s.el === HEAD) return null;
    if (s.el && (s.el === 'eyebrow' || s.el === 'heading' || s.el === 'body') && hasHeadFrame && headFields[s.el]) return { block: s.block, el: HEAD };
    if (s.el && !s.el.startsWith('grp:')) { const g = groupOf(shown, textPart(s.el)); if (g) return { block: s.block, el: 'grp:' + g.id }; }
    if (s.el) return { block: s.block };
    return null;
  };
  const childOf = (s: Sel | null): Sel | null => {
    if (!shown) return null;
    if (!s) return hasHeadFrame ? { block: shown.id, el: HEAD } : { block: shown.id };
    if (s.el === HEAD) { const f = (['eyebrow', 'heading', 'body'] as const).find((x) => headFields[x]); return f ? { block: shown.id, el: f } : null; }
    if ((!s.el || s.el === 'items') && s.item === undefined && (shown.items || []).length) return { block: shown.id, item: 0 };
    return null;
  };

  // ---------- The header and content frames on the grid: move and resize them on the slide, snapping to the grid
  const placeOf = (s: Sel | null): 'head' | 'body' | null => (!s || !shown ? null : s.el === HEAD && spec.headArea ? 'head' : !s.el && s.item === undefined && spec.bodyArea ? 'body' : null);
  const setPlace = (which: 'head' | 'body', a: Area | undefined) => {
    const p0 = latest.current.slides[cur.id]?.place || {}; const p: Record<string, Area> = { ...p0 } as Record<string, Area>;
    if (a) p[which] = a; else delete p[which];
    setOv({ place: Object.keys(p).length ? p : undefined });
  };
  const drag = useRef(false);
  const startDrag = (e: React.MouseEvent, which: 'head' | 'body', mode: 'move' | 'l' | 'r' | 't' | 'b', z: number) => {
    const a0 = which === 'head' ? spec.headArea : spec.bodyArea; if (!a0) return;
    dragArea(e, a0, (a) => setPlace(which, a), mode, z);
  };
  /** Move or resize anything placed on the grid, snapping to its columns and rows */
  const dragArea = (e: React.MouseEvent, a0: Area, put: (a: Area) => void, mode: 'move' | 'l' | 'r' | 't' | 'b', z: number) => {
    e.preventDefault(); e.stopPropagation();
    const b0 = areaBox(cfg, a0), x0 = e.clientX, y0 = e.clientY, cols = cfg.grid.cols, rows = cfg.grid.rows || 11;
    let last = JSON.stringify(a0); drag.current = true;
    const mv = (ev: PointerEvent) => {
      const dx = (ev.clientX - x0) / z, dy = (ev.clientY - y0) / z;
      const c: [number, number] = [...a0.c], r: [number, number] = [...a0.r];
      if (mode === 'move') { const [cs, rs] = cellAt(cfg, b0.left + dx, b0.top + dy, 'start'); const w = a0.c[1] - a0.c[0], h = a0.r[1] - a0.r[0]; c[0] = Math.min(cs, cols - w); c[1] = c[0] + w; r[0] = Math.min(rs, rows - h); r[1] = r[0] + h; }
      if (mode === 'l') c[0] = Math.min(c[1], cellAt(cfg, b0.left + dx, 0, 'start')[0]);
      if (mode === 'r') c[1] = Math.max(c[0], cellAt(cfg, b0.left + b0.width + dx, 0, 'end')[0]);
      if (mode === 't') r[0] = Math.min(r[1], cellAt(cfg, 0, b0.top + dy, 'start')[1]);
      if (mode === 'b') r[1] = Math.max(r[0], cellAt(cfg, 0, b0.top + b0.height + dy, 'end')[1]);
      const next = JSON.stringify({ c, r }); if (next === last) return; last = next;
      put({ c, r }); holding.current = true;
    };
    const up0 = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up0); holding.current = false; drag.current = false; document.body.classList.remove('pd3-dragging'); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up0); document.body.classList.add('pd3-dragging');
  };
  /** Arrow keys move the selected frame a column or row; with Shift they make it a column or row bigger or smaller */
  const nudge = (which: 'head' | 'body', key: string, grow: boolean) => {
    const a = which === 'head' ? spec.headArea : spec.bodyArea; if (!a) return;
    const n = nudged(a, key, grow); if (n) setPlace(which, n);
  };
  const nudged = (a: Area, key: string, grow: boolean): Area | null => {
    const cols = cfg.grid.cols, rows = cfg.grid.rows || 11, c: [number, number] = [...a.c], r: [number, number] = [...a.r];
    const dx = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0, dy = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
    if (grow) { c[1] = Math.max(c[0], Math.min(cols, c[1] + dx)); r[1] = Math.max(r[0], Math.min(rows, r[1] + dy)); }
    else { const sx = Math.max(1 - c[0], Math.min(cols - c[1], dx)), sy = Math.max(1 - r[0], Math.min(rows - r[1], dy)); c[0] += sx; c[1] += sx; r[0] += sy; r[1] += sy; }
    return { c, r };
  };

  // ---------- Text boxes and frames added to the slide (Allow overrides), on the grid, in the PDF only
  const adds = ov.adds || [];
  const curAdd = xsel ? adds.find((a) => a.id === xsel) : undefined;
  const setAdds = (next: SlideAdd[]) => setOv({ adds: next.length ? next : undefined });
  const editAdd = (id: string, patch: Partial<SlideAdd>) => setAdds((latest.current.slides[cur.id]?.adds || []).map((a) => (a.id === id ? { ...a, ...patch } : a)));
  const newId = () => 'a' + Math.random().toString(36).slice(2, 9);
  const addNew = (kind: 'text' | 'frame' | 'image') => {
    const cols = cfg.grid.cols, rows = cfg.grid.rows || 11;
    const w = Math.max(1, Math.round(cols * (kind === 'text' ? 0.45 : 0.3))), h = kind === 'text' ? 2 : Math.max(1, Math.round(rows * 0.45));
    const c0 = Math.floor((cols - w) / 2) + 1, r0 = Math.floor((rows - h) / 2) + 1;
    const a: SlideAdd = { id: newId(), kind: kind === 'text' ? 'text' : 'frame', area: { c: [c0, c0 + w - 1], r: [r0, r0 + h - 1] },
      ...(kind === 'text' ? { style: 'headline' as const } : kind === 'frame' ? { look: { fill: { type: 'colour' as const, colour: colours[0]?.hex || '#EEEEEE' } } } : { name: 'Picture frame', look: {} }) };
    setAdds([...adds, a]); setMulti([]); setDsel(null); setXsel(a.id); setTab('design'); setAddFill(false);
  };
  const removeAdd = (id: string) => { setAdds(adds.filter((a) => a.id !== id)); if (xsel === id) setXsel(null); };
  const duplicateAdd = (id: string) => { const a = adds.find((x) => x.id === id); if (!a) return; const rows = cfg.grid.rows || 11; const dr = a.area.r[1] < rows ? 1 : 0; const n = { ...a, id: newId(), area: { c: a.area.c, r: [a.area.r[0] + dr, a.area.r[1] + dr] as [number, number] } }; setAdds([...adds, n]); setXsel(n.id); };
  const stackAdd = (id: string, to: number) => { const l = [...adds]; const i = l.findIndex((a) => a.id === id); if (i < 0) return; const [x] = l.splice(i, 1); l.splice(Math.max(0, Math.min(l.length, to)), 0, x); setAdds(l); };
  const zoomNow = () => (boxRef.current?.querySelector<HTMLElement>('.pd2-box')?.getBoundingClientRect().width || SLIDE_W) / SLIDE_W;
  const editAddText = (id: string) => requestAnimationFrame(() => { const n = boxRef.current?.querySelector<HTMLElement>(`[data-add="${CSS.escape(id)}"] .pd2-ed`); if (!n) return; n.focus(); const r = document.createRange(); r.selectNodeContents(n); const sl = window.getSelection(); sl?.removeAllRanges(); sl?.addRange(r); });
  useEffect(() => { if (dsel) { setXsel(null); setFsel(null); } }, [dsel]);
  useEffect(() => { if (xsel) setFsel(null); }, [xsel]);
  useEffect(() => { setXsel(null); setFsel(null); setAddFill(false); }, [cur.id]);

  // The guideline editor's keys: undo and redo, Esc and Enter round the layers, ⌫ to leave out, ⌘[ ⌘] to reorder,
  // ⇧⌘H to leave the slide out, the arrows to move the selected frame on the grid, ? for the list
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const t = e.target as HTMLElement;
      const typing = t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
      const cmd = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
      if (keysOpen && e.key === 'Escape') { setKeysOpen(false); return; }
      if (cmd && !e.altKey && (!typing || editorOwnsUndo(t)) && (k === 'z' || k === 'y')) { e.preventDefault(); step(k === 'z' && !e.shiftKey ? 'undo' : 'redo'); return; }
      if (typing || (t.closest('.pd2-film') && e.key.startsWith('Arrow'))) return;
      if (e.key === '?') { setKeysOpen((o) => !o); return; }
      if (cmd && e.shiftKey && k === 'h' && skipKey) { e.preventDefault(); toggleSkip(skipKey); return; }
      if (fsel && (e.key === 'Backspace' || e.key === 'Delete')) { e.preventDefault(); showFix(fsel, false); setFsel(null); return; }
      if (fsel && e.key === 'Escape') { e.preventDefault(); setFsel(null); return; }
      if (curAdd) {
        if (e.key === 'Escape') { e.preventDefault(); setXsel(null); return; }
        if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); removeAdd(curAdd.id); return; }
        if (cmd && k === 'd') { e.preventDefault(); duplicateAdd(curAdd.id); return; }
        if (cmd && (e.key === '[' || e.key === ']')) { e.preventDefault(); stackAdd(curAdd.id, adds.indexOf(curAdd) + (e.key === ']' ? 1 : -1)); return; }
        if (e.key === 'Enter' && curAdd.kind === 'text') { e.preventDefault(); editAddText(curAdd.id); return; }
        if (!cmd && e.key.startsWith('Arrow')) { e.preventDefault(); const n = nudged(curAdd.area, e.key, e.shiftKey); if (n) editAdd(curAdd.id, { area: n }); return; }
      }
      if (overrides && !cmd && !e.altKey && (k === 't' || k === 'f')) { e.preventDefault(); addNew(k === 't' ? 'text' : 'frame'); return; }
      if (cur.kind !== 'section' || !shown) return;
      if (cmd && k === 'g') {
        e.preventDefault();
        if (e.shiftKey) { const id = dsel?.el?.startsWith('grp:') ? dsel.el.slice(4) : groupOf(shown, textPart(dsel?.el))?.id; if (id) { editBlock(shown.id, { groups: ungroupTexts(shown, id) }); setDsel({ block: shown.id }); } return; }
        const r = groupTexts(shown, (multi.length ? multi : dsel ? [dsel] : []).map((x) => x.el || ''));
        if (r) { editBlock(shown.id, { groups: r.groups }); setMulti([]); setDsel({ block: shown.id, el: 'grp:' + r.id }); } else setMsg('Shift-click two or more texts in the content, then ⌘G to group them.');
        return;
      }
      if (!cmd && e.shiftKey && e.code === 'KeyA') { e.preventDefault(); pdfAuto(!e.altKey); return; }
      if (e.key === 'Escape' && multi.length) { setMulti([]); return; }
      if (e.key === 'Escape' || (e.key === 'Enter' && e.shiftKey)) { e.preventDefault(); setDsel(parentOf(dsel)); setTab('design'); return; }
      if (e.key === 'Enter' && !cmd) { const c = childOf(dsel); if (c) { e.preventDefault(); setDsel(c); setTab('design'); } return; }
      if ((e.key === 'Backspace' || e.key === 'Delete') && dsel?.el?.startsWith('grp:')) { e.preventDefault(); editBlock(shown.id, { groups: ungroupTexts(shown, dsel.el.slice(4)) }); setDsel({ block: shown.id }); return; }
      if ((e.key === 'Backspace' || e.key === 'Delete') && dsel && (dsel.item !== undefined || (dsel.el && dsel.el !== HEAD && dsel.el !== 'items'))) { e.preventDefault(); hideSel(); return; }
      if (cmd && (e.key === '[' || e.key === ']') && dsel?.item !== undefined) {
        e.preventDefault(); const items = [...(shown.items || [])]; const n = dsel.item; const to = Math.max(0, Math.min(items.length - 1, n + (e.key === ']' ? 1 : -1))); if (to === n) return;
        const [x] = items.splice(n, 1); items.splice(to, 0, x); editBlock(shown.id, { items }); setDsel({ ...dsel, item: to }); return;
      }
      const which = placeOf(dsel);
      if (which && !cmd && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); nudge(which, e.key, e.shiftKey); }
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  });

  // Words that run past their frame, so the studio can give it more of the grid or smaller type
  useEffect(() => {
    let alive = true;
    const check = () => {
      const root = boxRef.current; if (!root || !alive) return;
      const head = root.querySelector<HTMLElement>('[data-zone="head"]'), body = root.querySelector<HTMLElement>('[data-zone="body"] > .pd3-g'), area = root.querySelector<HTMLElement>('.pd2-area');
      let w = '';
      if (head) { const r = head.getBoundingClientRect(); const kids = [...head.querySelectorAll<HTMLElement>('.pd3-hd > *, .pd3-hd > .gb-head > *')]; if (kids.some((k) => k.getBoundingClientRect().bottom > r.bottom + 2 || k.getBoundingClientRect().right > r.right + 2)) w = 'The header is bigger than its frame: give it more rows or columns, or make the headline smaller'; }
      if (body) { const r = body.getBoundingClientRect(); const kids = [...body.querySelectorAll<HTMLElement>(':scope > * > *')]; if (kids.some((k) => k.getBoundingClientRect().bottom > r.bottom + 2)) w = 'The content runs past its frame: give it more rows or columns, or use smaller type'; }
      if (area) { const r = area.getBoundingClientRect(); if ([...area.children].some((k) => { const b = k.getBoundingClientRect(); return b.bottom > r.bottom + 2 || b.top < r.top - 2; })) w = 'Runs past the margin: try other columns or smaller type'; }
      setOverflow(w);
    };
    const t = setTimeout(check, 80); document.fonts?.ready.then(check);
    return () => { alive = false; clearTimeout(t); };
  });

  // The slide list moves with the arrow keys
  const filmKey = (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!d) return;
    e.preventDefault(); const i = all.findIndex((s) => s.id === cur.id); const n = all[Math.max(0, Math.min(all.length - 1, i + d))];
    setSel(n.id); requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-th="${CSS.escape(n.id)}"]`)?.focus());
  };

  if (!guide || !chapters.length || !ctx) return <p className="mute">Build the guidelines first. The PDF is made from them.</p>;

  const guideHref = (block?: string) => `/studio/projects/${projectId}?tab=guidelines${curCh ? `&ch=${encodeURIComponent(curCh.id)}` : ''}${block ? `&b=${encodeURIComponent(block)}` : ''}`;
  const lookOf = (kind: 'title' | 'divider' | 'section'): Look => cfg[kind];
  const kindName = cur.kind === 'title' ? 'title slide' : cur.kind === 'divider' ? 'dividers' : 'content slides';
  const L = spec.look;
  const imgs = shown ? blockImages(shown) : [];
  const feature = imgs[Math.min(spec.pick, Math.max(0, imgs.length - 1))];
  const logoOpts: [LogoPlace, string][] = [['none', 'No logo'], ['top-left', 'Top left'], ['top-right', 'Top right'], ['centre', 'Centre'], ['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right']];
  const alignSeg = (v: Look['align'], set: (x: Look['align']) => void) => <Seg value={v} set={set} label="Alignment" opts={[['left', <AlignLeft key="l" {...I} />, 'Left'], ['centre', <AlignCenter key="c" {...I} />, 'Centre']]} />;
  const vSeg = (v: VAlign, set: (x: VAlign) => void) => <Seg value={v} set={set} label="Vertical position" opts={[['top', 'Top', 'Top margin'], ['hang', 'Low', 'Lower down the grid'], ['centre', 'Mid', 'Centre'], ['bottom', 'Base', 'Bottom margin']]} />;
  const fitSeg = (v: Fit, set: (x: Fit) => void) => <Seg value={v} set={set} label="Fit" opts={[['cover', 'Fill'], ['contain', 'Fit']]} />;
  const logoPick = (value: string | undefined, set: (k: string | undefined) => void, label: string, auto: string) => <select className="pd2-in" value={value || ''} onChange={(e) => set(e.target.value || undefined)} aria-label={label}>
    <option value="">{auto}</option>{logos.map((l) => <option key={l.key} value={l.key}>{l.name}{l.light ? ' (for dark backgrounds)' : ''}</option>)}</select>;
  const slideLogo = logoFor(logos, cfg, L.ink, ov.logoFile);

  // ---------- Design: the guideline editor's panel for what's selected, over the linked master
  const fontsTb: ToolbarFont[] = fonts.map((f) => ({ role: f.role, label: f.name, name: f.name, weights: f.weights || [] }));
  const selItem = dsel?.item !== undefined ? shown?.items?.[dsel.item] : undefined;
  const elKind = (() => { const el = dsel?.el; if (!el || el === 'items' || el === HEAD || el.startsWith('grp:')) return null; if (el.startsWith('img:') || el.startsWith('itemimg:')) return 'image'; if (el.includes('.')) { const eid = el.split('.')[1]; const e = selItem ? itemEls(selItem).find((x) => x.id === eid) : undefined; return e?.kind === 'image' || (e?.kind === 'frame' && e.look?.fill && e.look.fill.type !== 'colour' && e.look.fill.type !== 'gradient') ? 'image' : e?.kind === 'frame' || e?.kind === 'spacer' ? 'frame' : e?.kind === 'icon' ? 'icon' : 'text'; } return 'text'; })();
  const crumbs = !shown || !dsel ? [] : [
    { label: shown.kind === 'columns' ? 'Auto layout' : shown.kind[0].toUpperCase() + shown.kind.slice(1), sel: { block: shown.id } as Sel },
    ...(dsel.item !== undefined ? [{ label: `Frame ${dsel.item + 1}`, sel: { block: shown.id, item: dsel.item } as Sel }] : []),
    ...(dsel.el === 'items' ? [{ label: 'Frames', sel: dsel }] : dsel.el ? [{ label: elKind === 'image' ? 'Picture' : elKind === 'frame' ? 'Frame inside' : elKind === 'icon' ? 'Icon' : ({ eyebrow: 'Label', heading: 'Headline', body: 'Text' } as Record<string, string>)[dsel.el] || 'Text', sel: dsel }] : [])
  ];
  const selItemId = selItem?.id;
  // Everything selectable in the section, for the keyboard: its texts, pictures, frames and what's in each frame
  const layerOpts: [string, string][] = !shown ? [] : [
    [JSON.stringify({ block: shown.id }), 'Section'],
    ...(['eyebrow', 'heading', 'body'] as const).filter((f) => shown[f]).map((f) => [JSON.stringify({ block: shown.id, el: f }), `${({ eyebrow: 'Label', heading: 'Headline', body: 'Text' })[f]}: ${shown[f]!.replace(/\s+/g, ' ').slice(0, 30)}`] as [string, string]),
    ...(shown.media || []).map((m, k) => [m, k] as const).filter(([m]) => m.path && allUrls[m.path]).map(([, k]) => [JSON.stringify({ block: shown.id, el: `img:${k}` }), `Picture ${k + 1}`] as [string, string]),
    ...(shown.items || []).flatMap((it, i) => [[JSON.stringify({ block: shown.id, item: i }), `Frame ${i + 1}`] as [string, string],
      ...itemEls(it).map((e) => [JSON.stringify({ block: shown.id, item: i, el: !it.els && e.id === 'media' ? `itemimg:${i}` : `${it.id}.${e.id}` }), `  Frame ${i + 1} › ${e.kind === 'text' ? 'Text' : e.kind[0].toUpperCase() + e.kind.slice(1)}${e.text ? ': ' + e.text.replace(/\s+/g, ' ').slice(0, 24) : ''}`] as [string, string])])
  ];
  const mine = entries.filter((e) => (dsel?.item === undefined ? !e.scope.item : e.scope.item === selItemId) && (!dsel?.el || !e.scope.text && !e.scope.el ? true : e.scope.text === dsel.el || e.scope.el === dsel.el));
  const others = entries.filter((e) => !mine.includes(e));
  const dropEntry = (id: string) => { const e = entries.find((x) => x.id === id); if (e && ov.block) setBlockOv(e.drop(ov.block)); };
  const chEntry = (e: (typeof entries)[number]) => <li key={e.id}><span><i aria-hidden />{e.group !== 'Section' && e.group !== 'Text' ? <b>{e.group} · </b> : null}{e.label}</span><button type="button" className="pd2-reset" onClick={() => dropEntry(e.id)} aria-label={`Reset ${e.label.toLowerCase()} to the guidelines`} title="Back to the guidelines"><RotateCcw {...I} size={13} /></button></li>;
  const layersEl = !shown || !curCh || !master ? <p className="pd2-note" style={{ padding: '4px 10px' }}><b className="pd2-lh" style={{ display: 'block', padding: '4px 0' }}>Layers</b>Click the words on title slides and dividers to change them; select the slide for its fill. Turn on Allow overrides to add text boxes and frames.</p> : <div className="pd3-layers"><LayersPanel block={shown} title={`Content · ${crumbs[0]?.label || 'Section'}`} sel={dsel} multi={multi} select={(s0, shift) => { if (shift && s0.el && textPart(s0.el) && dsel?.el && textPart(dsel.el)) { const base = multi.length ? multi : [dsel]; setMulti(base.some((x) => x.el === s0.el) ? base.filter((x) => x.el !== s0.el) : [...base, s0]); } else setMulti([]); setDsel(s0); setTab('design'); }}
      slide={{ name: `Slide ${cur.page || ''}`.trim(), on: !dsel && !xsel, select: () => { setDsel(null); setXsel(null); setTab('design'); }, head: hasHeadFrame ? { el: HEAD, fields: (['eyebrow', 'heading', 'body'] as const).filter((f) => headFields[f]) } : undefined }}       hide={(at, hidden) => { if (!hidden) return; const it = shown.items?.[at.i]; hideSel(at.el && it ? { block: shown.id, item: at.i, el: `${it.id}.${at.el}` } : { block: shown.id, item: at.i }); }}       rename={() => setMsg('Layer names come from the guidelines. Rename them there.')}       move={(from, to) => { if (from.el !== undefined || to.el !== undefined || to.pos === 'inside') { setMsg('Moving things between frames changes the guidelines, so do it there.'); return; } const l = [...(shown.items || [])]; const [x] = l.splice(from.i, 1); const at = Math.max(0, Math.min(l.length, to.i - (from.i < to.i ? 1 : 0) + (to.pos === 'after' ? 1 : 0))); l.splice(at, 0, x); editBlock(shown.id, { items: l }); setDsel({ block: shown.id, item: at }); }}
      reorder={(order) => editBlock(shown.id, { order })} menu={pdfMenu} /></div>;
  // ---------- A frame placed on the grid: its columns and rows, as numbers, with its size in pixels
  const gridPlace = (which: 'head' | 'body') => { const a = which === 'head' ? spec.headArea : spec.bodyArea; if (!a) return null;
    return areaSec(a, (n) => setPlace(which, n), ov.place?.[which] ? () => setPlace(which, undefined) : undefined); };
  const areaSec = (a: Area, put0: (a: Area) => void, reset?: () => void) => {
    const bx = areaBox(cfg, a), rows = cfg.grid.rows || 11, own = !!reset;
    const n2 = (v: number, max: number, set: (n: number) => void, label: string) => <input className="dp-in pd3-n2" type="number" min={1} max={max} value={v} onChange={(e) => { const n = Number(e.target.value); if (n >= 1 && n <= max) set(n); }} aria-label={label} />;
    const put = (c: [number, number], r: [number, number]) => put0({ c: [Math.min(c[0], c[1]), Math.max(c[0], c[1])], r: [Math.min(r[0], r[1]), Math.max(r[0], r[1])] });
    return <DpSec title="Position on the grid" extra={own ? <button type="button" className="pd2-reset" onClick={reset} aria-label="Back to where the layout puts it" title="Back to the layout’s place"><RotateCcw {...I} size={13} /></button> : undefined}>
      <DpRow label="Columns"><span className="pd3-rng">{n2(a.c[0], cfg.grid.cols, (n) => put([n, a.c[1]], a.r), 'First column')}<i>to</i>{n2(a.c[1], cfg.grid.cols, (n) => put([a.c[0], n], a.r), 'Last column')}<i>of {cfg.grid.cols}</i></span></DpRow>
      <DpRow label="Rows"><span className="pd3-rng">{n2(a.r[0], rows, (n) => put(a.c, [n, a.r[1]]), 'First row')}<i>to</i>{n2(a.r[1], rows, (n) => put(a.c, [a.r[0], n]), 'Last row')}<i>of {rows}</i></span></DpRow>
      <p className="dp-tip" style={{ padding: 0 }}>W {Math.round(bx.width)} × H {Math.round(bx.height)} px. Drag its edges on the slide, or use the arrow keys (⇧ to resize). It snaps to the grid.</p>
    </DpSec>; };
  const setHL = (p: Partial<HeadLayout>) => { const n = { ...(latest.current.slides[cur.id]?.headLayout || {}), ...p } as Record<string, unknown>; for (const k of Object.keys(n)) if (n[k] === undefined) delete n[k]; setOv({ headLayout: Object.keys(n).length ? n as HeadLayout : undefined }); };
  const HL = ov.headLayout || {};
  const headPanel = !shown ? null : <aside className="dp" aria-label="Design panel">
    <DpHead title="Frame" sub="Header · auto layout" />
    {gridPlace('head')}
    <DpSec title="Auto layout" icon={<Rows3 {...I} />} extra={ov.headLayout ? <button type="button" className="pd2-reset" onClick={() => clear('headLayout')} aria-label="Reset the header’s auto layout" title="Reset"><RotateCcw {...I} size={13} /></button> : undefined}>
      <DpRow label="Gap" hint="Between the label, headline and introduction"><DpPx value={HL.gap} placeholder="Auto" set={(n) => setHL({ gap: n })} label="Gap between texts" icon={Rows3} step={4} max={400} /></DpRow>
      <DpRow label="Across"><DpSeg value={(HL.x || (L.align === 'centre' ? 'center' : 'start')) as Pos} set={(v) => setHL({ x: v })} label="Align across" opts={[['start', 'Left', AlignStartVertical], ['center', 'Centre', AlignCenterVertical], ['end', 'Right', AlignEndVertical]]} /></DpRow>
      <DpRow label="Down"><DpSeg value={(HL.y || 'start') as Pos} set={(v) => setHL({ y: v })} label="Align down" opts={[['start', 'Top', AlignStartHorizontal], ['center', 'Middle', AlignCenterHorizontal], ['end', 'Bottom', AlignEndHorizontal]]} /></DpRow>
    </DpSec>
    <DpSec title="Inside">
      <div className="pd3-frames">{(['eyebrow', 'heading', 'body'] as const).filter((f) => headFields[f]).map((f) => <button key={f} type="button" onClick={() => setDsel({ block: shown.id, el: f })}><Rows3 {...I} /><span>{({ eyebrow: 'Label', heading: 'Headline', body: 'Introduction' })[f]}</span><i>{(shown[f] || '').replace(/\s+/g, ' ').slice(0, 22)}</i></button>)}</div>
    </DpSec>
  </aside>;
  const designTab = !shown || !curCh || !master ? null : <div className="pd3-design">
    <div className="pd3-linkbar">{overrides ? <Link2Off {...I} size={13} /> : <Link2 {...I} size={13} />}<span>{overrides ? 'Overrides on: words and pictures changed here are for the PDF only.' : 'Words and pictures are linked to Guidelines. Layout changes here are for the PDF only.'}</span><a href={guideHref(shown.id)}><ArrowUpRight {...I} size={13} />{elKind === 'text' ? 'Edit words' : elKind === 'image' ? 'Replace' : 'Open'}</a></div>
    {entries.length ? <details className="pd3-changes"><summary><i aria-hidden />{entries.length} change{entries.length === 1 ? '' : 's'} in this PDF{mine.length && dsel ? ` · ${mine.length} here` : ''}<button type="button" className="pd2-reset" onClick={(e) => { e.preventDefault(); setBlockOv(undefined); }} aria-label="Reset this slide’s formatting to the guidelines" title="Reset the whole slide to the guidelines"><RotateCcw {...I} size={13} /></button></summary>
      <ul className="pd3-ch">{[...mine, ...others].map(chEntry)}</ul></details> : null}
    {overrides && elKind === 'text' && dsel?.el && master && masterText(master, dsel.el) !== undefined ? <div className="pd3-words">
      <p className="dp-h">Words</p>
      <textarea key={dsel.el + (ov.block?.words?.[dsel.el] ?? "")} className="dp-in pd3-ta" rows={3} defaultValue={masterText(shown, dsel.el) || ''} onBlur={(e) => setWords(dsel.el!, e.target.value)} aria-label="Words on this slide" />
    </div> : null}
    {overrides && elKind === 'image' ? <div className="pd3-words"><button type="button" className="btn" onClick={pickOwn}><Upload {...I} />Replace picture</button></div> : null}
    {dsel?.el === HEAD ? headPanel : <Inspector sel={dsel} setSel={setDsel} ch={{ ...curCh, blocks: [shown] }} colours={colours} editBlock={editBlock} pickImage={overrides ? pickOwn : linkedMsg} sys={sys} setSys={setSys}
      openStyles={() => setTab('doc')} onDelete={() => hideSel()} fonts={fontsTb} pdf sectionTop={gridPlace('body')} />}
    {dsel && (dsel.el || dsel.item !== undefined) && dsel.el !== HEAD && dsel.el !== 'items' && !dsel.el?.startsWith('grp:') ? <div className="pd3-leave"><button type="button" className="btn" onClick={() => hideSel()}><EyeOff {...I} />Leave out of the PDF <kbd>⌫</kbd></button></div> : null}
    {cfg.space && Object.keys(cfg.space).length ? <p className="pd2-note" style={{ padding: '0 12px 12px' }}>Spacing rules changed for the PDF are in Document. <button type="button" className="pd3-lnk" onClick={() => save({ ...cfg, space: {} })}>Use the guidelines’ spacing</button></p> : null}
  </div>;
  // ---------- Something added to the slide, selected: a text box or a frame, with the regular controls
  const palette = colours.map((c) => ({ name: c.name || c.hex, hex: c.hex }));
  const putAddPic = (id: string, path: string) => putAsset(id, { path, logo: path.startsWith('logo:') });
  const putAsset = (id: string, x: Asset) => { const a = adds.find((y) => y.id === id); editAdd(id, { look: { ...(a?.look || {}), fill: { type: 'image', media: { path: x.path, w: 0, h: 0, kind: x.logo ? 'graphic' : 'photo' } }, ...(x.logo ? { fit: 'fit' as const } : {}) } }); };
  // ---------- Assets: the brand's logos and pictures, to drag onto the slide (a new frame), into a frame or onto a fill
  const ASSET = 'application/x-lp-asset';
  const dragAsset = (e: React.DragEvent, x: Asset) => { e.dataTransfer.setData(ASSET, JSON.stringify(x)); e.dataTransfer.effectAllowed = 'copy'; };
  const readAsset = (e: React.DragEvent): Asset | null => { try { const v = e.dataTransfer.getData(ASSET); return v ? JSON.parse(v) as Asset : null; } catch { return null; } };
  const dropZone = (put: (x: Asset) => void) => ({
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(ASSET)) { e.preventDefault(); e.stopPropagation(); (e.currentTarget as HTMLElement).classList.add('pd3-dropok'); } },
    onDragLeave: (e: React.DragEvent) => (e.currentTarget as HTMLElement).classList.remove('pd3-dropok'),
    onDrop: (e: React.DragEvent) => { (e.currentTarget as HTMLElement).classList.remove('pd3-dropok'); const x = readAsset(e); if (!x) return; e.preventDefault(); e.stopPropagation(); put(x); }
  });
  /** An asset as a new frame on the slide, at a grid cell (the middle when there's none) */
  const addAsset = (x: Asset, at?: [number, number]) => {
    const cols = cfg.grid.cols, rows = cfg.grid.rows || 11;
    const w = Math.max(1, Math.round(cols * (x.logo ? 0.2 : 0.3))), h = x.logo ? 1 : Math.max(1, Math.round(rows * 0.4));
    const c0 = Math.max(1, Math.min(cols - w + 1, at ? at[0] : Math.floor((cols - w) / 2) + 1)), r0 = Math.max(1, Math.min(rows - h + 1, at ? at[1] : Math.floor((rows - h) / 2) + 1));
    const a: SlideAdd = { id: newId(), kind: 'frame', name: x.name, area: { c: [c0, c0 + w - 1], r: [r0, r0 + h - 1] }, look: { fill: { type: 'image', media: { path: x.path, w: 0, h: 0, kind: x.logo ? 'graphic' : 'photo' } }, ...(x.logo ? { fit: 'fit' as const } : {}) } };
    setAdds([...(latest.current.slides[cur.id]?.adds || []), a]); setMulti([]); setDsel(null); setXsel(a.id); setTab('design');
  };
  /** Clicking an asset: into the selected frame, as the selected logo's file, or as a new frame */
  const useAsset = (x: Asset) => {
    if (curAdd?.kind === 'frame') { putAsset(curAdd.id, x); return; }
    if (fsel === 'logo' && x.logo) { setOv({ logoFile: x.path.slice(5) }); return; }
    if (overrides && elKind === 'image' && swapSel(x.path)) return;
    addAsset(x);
  };
  const onStageDrop = (e: React.DragEvent) => {
    const x = readAsset(e); if (!x) return; e.preventDefault();
    const t = e.target as HTMLElement;
    const fr = t.closest<HTMLElement>('[data-add]'); const fa = fr ? adds.find((y) => y.id === fr.dataset.add) : undefined;
    if (fa?.kind === 'frame') { putAsset(fa.id, x); setXsel(fa.id); return; }
    if (x.logo && t.closest('[data-fix="logo"]')) { setOv({ logoFile: x.path.slice(5) }); setFsel('logo'); return; }
    if (overrides && cur.kind === 'section') {
      // Onto one of the section's pictures: it takes the asset's place on this slide
      const hit = selAt(t);
      if (hit?.el && (hit.el.startsWith('img:') || hit.el.startsWith('itemimg:') || (hit.item !== undefined && hit.el.includes('.')))) { setDsel(hit); if (swapSel(x.path, hit)) return; }
    }
    const box = boxRef.current?.querySelector<HTMLElement>('.pd2-box')?.getBoundingClientRect(); if (!box) return addAsset(x);
    const z = box.width / SLIDE_W; const [c, r] = cellAt(cfg, (e.clientX - box.left) / z, (e.clientY - box.top) / z, 'start');
    addAsset(x, [c, r]);
  };
  const addPanel = !curAdd ? null : (() => { const a = curAdd, look = a.look || {}; const fill = look.fill;
    const sw = !fill ? 'transparent' : fill.type === 'colour' ? fill.colour : fill.type === 'gradient' ? gradientCss({ ...fill, angle: 90 }) : allUrls[fill.media.path] ? `center / cover url("${allUrls[fill.media.path]}")` : '#ddd';
    return <aside className="dp" aria-label="Design panel">
      <DpHead title={a.kind === 'text' ? 'Text' : 'Frame'} sub={`${addName(a)} · added in this PDF`} />
      {areaSec(a.area, (n) => editAdd(a.id, { area: n }))}
      {a.kind === 'text' ? <>
        <DpSec title="Text">
          <textarea className="dp-in pd3-ta" rows={3} value={a.text || ''} placeholder="Your text" onChange={(e) => editAdd(a.id, { text: e.target.value || undefined })} aria-label="Text" />
          <DpRow label="Style"><select className="dp-in" value={a.style || 'body'} onChange={(e) => editAdd(a.id, { style: e.target.value as StyleId })} aria-label="Type style">{STYLE_IDS.map((id) => <option key={id} value={id}>{styles[id].name} · {styles[id].size}px</option>)}</select></DpRow>
          <DpRow label="Across"><DpSeg value={a.align || 'left'} set={(v) => editAdd(a.id, { align: v === 'left' ? undefined : v })} label="Align across" opts={[['left', 'Left', AlignLeft], ['centre', 'Centre', AlignCenter], ['right', 'Right', AlignEndVertical]]} /></DpRow>
          <DpRow label="Down"><DpSeg value={a.valign || 'start'} set={(v) => editAdd(a.id, { valign: v === 'start' ? undefined : v })} label="Align down" opts={[['start', 'Top', AlignStartHorizontal], ['center', 'Middle', AlignCenterHorizontal], ['end', 'Bottom', AlignEndHorizontal]]} /></DpRow>
          <Row label="Colour" over={!!a.colour} onReset={() => editAdd(a.id, { colour: undefined })} from="the slide’s"><Swatches value={a.colour || L.ink} colours={colours} set={(h) => editAdd(a.id, { colour: h })} label="Text colour" /></Row>
        </DpSec>
      </> : <>
        <section className="dp-sec tx" aria-label="Fill">
          <p className="dp-h">Fill</p>
          <button type="button" className={'fp-swbtn' + (addFill ? ' on' : '')} onClick={() => setAddFill(!addFill)} aria-expanded={addFill} {...dropZone((x) => putAsset(a.id, x))}>
            <span className="tx-sw" style={{ background: sw }} />
            <span className="fp-swl">{!fill ? 'Empty · choose a picture' : fill.type === 'colour' ? fill.colour.replace('#', '').toUpperCase() : fill.type === 'gradient' ? 'Linear gradient' : 'Picture'}</span>
            <span className="fp-swa">{look.fillAlpha ?? 100}%</span>
          </button>
          {addFill ? <FillPicker look={look} set={(patch) => editAdd(a.id, { look: { ...(latest.current.slides[cur.id]?.adds?.find((x) => x.id === a.id)?.look || {}), ...patch } })} palette={palette} pageColours={[]} kinds={['colour', 'gradient', 'image']} title="Frame fill"
            upload={() => addFileIn.current?.click()} onClose={() => setAddFill(false)} /> : null}
          <input ref={addFileIn} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const p = await upload(f); if (p) putAddPic(a.id, p); }} />
          <p className="dp-tip" style={{ padding: 0 }}>Drag a picture or logo from Assets onto the frame, or onto this fill.</p>
        </section>
        <DpSec title="Appearance">
          <Num label="Corner radius" value={look.radius || 0} min={0} max={400} step={4} unit="px" set={(n) => editAdd(a.id, { look: { ...look, radius: n || undefined } })} />
          <Num label="Opacity" value={look.opacity ?? 100} min={0} max={100} step={5} unit="%" set={(n) => editAdd(a.id, { look: { ...look, opacity: n >= 100 ? undefined : n } })} />
        </DpSec>
      </>}
      <div className="pd2-foot">
        <button type="button" className="btn" onClick={() => duplicateAdd(a.id)}><Copy {...I} />Duplicate</button>
        <button type="button" className="btn" onClick={() => removeAdd(a.id)}><Trash2 {...I} />Delete</button>
      </div>
    </aside>; })();
  // The added things in the layers, top of the stack first: click to select, drag to restack, the eye to hide
  const addLayers = !adds.length ? null : <section className="ly pd3-addly" aria-label="Added in this PDF">
    <p className="ly-h">Added in this PDF</p>
    <div className="ly-list" role="tree">{[...adds].reverse().map((a) => <div key={a.id} role="treeitem" aria-selected={xsel === a.id}
      className={'ly-row' + (xsel === a.id ? ' on' : '') + (a.hidden ? ' off' : '')} style={{ paddingLeft: 6 }} draggable
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; setDragAdd(a.id); }} onDragEnd={() => setDragAdd(null)}
      onDragOver={(e) => { if (dragAdd && dragAdd !== a.id) e.preventDefault(); }}
      onDrop={(e) => { e.preventDefault(); if (dragAdd && dragAdd !== a.id) stackAdd(dragAdd, adds.findIndex((x) => x.id === a.id)); setDragAdd(null); }}
      onClick={() => { setMulti([]); setDsel(null); setXsel(a.id); setTab('design'); }}>
      <span className="ly-tw" /><span className="ly-ic">{a.kind === 'text' ? <TypeIc {...I} size={14} /> : a.look?.fill?.type === 'image' || a.name === 'Picture frame' ? <ImagePlus {...I} size={14} /> : <FrameIc {...I} size={14} />}</span>
      <span className="ly-n" title={`${addName(a)} · drag to restack`}>{addName(a)}</span>
      <button type="button" className={'ly-eye' + (a.hidden ? ' on' : '')} onClick={(e) => { e.stopPropagation(); editAdd(a.id, { hidden: a.hidden ? undefined : true }); }} aria-label={a.hidden ? `Show ${addName(a)}` : `Hide ${addName(a)}`}>{a.hidden ? <EyeOff {...I} size={14} /> : <Eye {...I} size={14} />}</button>
    </div>)}</div>
  </section>;
  // ---------- The slide's own elements as layers: shown, hidden (the eye, or ⌫) and edited in the panel
  const hidden = new Set(ov.hide || []);
  const TW = ['heading', 'sub', 'meta'];
  const fixList: { id: string; name: string; icon: React.ReactNode }[] = [
    ...(logos.length && L.logo !== 'none' ? [{ id: 'logo', name: 'Logo', icon: <BadgeCheck {...I} size={14} /> }] : []),
    ...(cur.kind === 'title' ? [{ id: 'heading', name: 'Title', icon: <HeadingIc {...I} size={14} /> }, { id: 'sub', name: 'Subtitle', icon: <TextIc {...I} size={14} /> }, { id: 'meta', name: 'Date', icon: <Calendar {...I} size={14} /> }] : []),
    ...(cur.kind === 'divider' ? [...(cfg.divider.number ? [{ id: 'number', name: 'Chapter number', icon: <Hash {...I} size={14} /> }] : []), { id: 'title', name: 'Chapter name', icon: <HeadingIc {...I} size={14} /> }, ...(cfg.divider.intro ? [{ id: 'intro', name: 'Introduction', icon: <TextIc {...I} size={14} /> }] : [])] : []),
    ...(cur.kind !== 'title' && L.header ? [{ id: 'header', name: 'Chapter header', icon: <PanelTop {...I} size={14} /> }] : []),
    ...(L.pageNumber && cur.page ? [{ id: 'page', name: 'Page number', icon: <Hash {...I} size={14} /> }] : [])
  ];
  const fixShown = (id: string) => !hidden.has(id) && (cur.kind !== 'title' || !TW.includes(id) || !!cfg.title.words);
  const showFix = (id: string, on: boolean) => {
    const c = latest.current; const h = new Set(c.slides[cur.id]?.hide || []);
    // The title slide's words are off unless turned on: turning one on keeps the others off
    if (on && cur.kind === 'title' && TW.includes(id) && !c.title.words) { TW.forEach((x) => h.add(x)); h.delete(id); save({ ...c, title: { ...c.title, words: true }, slides: { ...c.slides, [cur.id]: { ...(c.slides[cur.id] || {}), hide: [...h] } } }); return; }
    if (on) h.delete(id); else h.add(id);
    setOv({ hide: h.size ? [...h] : undefined });
  };
  const fixLayers = !fixList.length ? null : <section className="ly pd3-addly" aria-label="On this slide">
    <p className="ly-h">{cur.kind === 'section' ? 'Page furniture' : 'On this slide'}</p>
    <div className="ly-list" role="tree">{fixList.map((f) => { const on = fixShown(f.id); return <div key={f.id} role="treeitem" aria-selected={fsel === f.id}
      className={'ly-row' + (fsel === f.id ? ' on' : '') + (on ? '' : ' off')} style={{ paddingLeft: 6 }}
      onClick={() => { setMulti([]); setDsel(null); setXsel(null); setFsel(f.id); setTab('design'); }}>
      <span className="ly-tw" /><span className="ly-ic">{f.icon}</span><span className="ly-n">{f.name}</span>
      <button type="button" className={'ly-eye' + (on ? '' : ' on')} onClick={(e) => { e.stopPropagation(); showFix(f.id, !on); }} aria-label={on ? `Hide ${f.name}` : `Show ${f.name}`}>{on ? <Eye {...I} size={14} /> : <EyeOff {...I} size={14} />}</button>
    </div>; })}</div>
  </section>;
  const wordKey = (id: string) => (cur.kind === 'title' ? id : id === 'title' ? 'title' : 'intro');
  const wordVal = (id: string) => cur.kind === 'title' ? (cfg.title as Record<string, unknown>)[id] as string | undefined : cur.kind === 'divider' ? cfg.dividers?.[cur.chapter]?.[id as 'title' | 'intro'] : undefined;
  const fixItem = fsel ? fixList.find((f) => f.id === fsel) : undefined;
  const fixPanel = !fixItem ? null : <aside className="dp" aria-label="Design panel">
    <DpHead title={fixItem.id === 'logo' ? 'Logo' : 'Text'} sub={`${fixItem.name} · this slide${fixShown(fixItem.id) ? '' : ' · hidden'}`} />
    {fixItem.id === 'logo' ? <DpSec title="Logo">
      <Row label="Position" over={has('logo')} onReset={() => clear('logo')}><select className="pd2-in" value={L.logo} onChange={(e) => setOv({ logo: e.target.value as LogoPlace })} aria-label="Logo position">{logoOpts.filter(([k]) => k !== 'none').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Row>
      <Num label="Height (px)" value={ov.logoSize ?? (L.logo === 'centre' ? 200 : 48)} min={16} max={800} step={8} set={(n) => setOv({ logoSize: n })} />
      <p className="pd2-h" style={{ marginTop: 10 }}>Logo file</p>
      <div className="pd3-as-g">
        <button type="button" className={'pd3-as-auto' + (!ov.logoFile ? ' on' : '')} onClick={() => clear('logoFile')}>Auto</button>
        {logos.map((l) => <button key={l.key} type="button" className={(l.light ? 'dark' : '') + (ov.logoFile === l.key ? ' on' : '')} onClick={() => setOv({ logoFile: l.key })} title={l.name} aria-label={l.name}><img src={l.url} alt="" /></button>)}
      </div>
    </DpSec> : ['header', 'page', 'number'].includes(fixItem.id) ? <DpSec title="Page furniture"><p className="pd2-note">Set for every slide in Document › Page furniture. Hide it here for this slide only.</p></DpSec>
      : <DpSec title="Text">
        <textarea className="dp-in pd3-ta" rows={3} value={wordVal(fixItem.id) || ''} placeholder="As the guidelines have it" onChange={(e) => onWords(cur)(wordKey(fixItem.id), e.target.value)} aria-label={fixItem.name} />
        <p className="pd2-note">Or click the words on the slide to write in place. These words are in the PDF only.</p>
      </DpSec>}
    <div className="pd2-foot">
      {fixShown(fixItem.id) ? <button type="button" className="btn" onClick={() => { showFix(fixItem.id, false); setFsel(null); }}><Trash2 {...I} />Remove from this slide</button>
        : <button type="button" className="btn" onClick={() => showFix(fixItem.id, true)}><Eye {...I} />Show on this slide</button>}
    </div>
  </aside>;
  // The assets: logos and pictures to drag onto the slide, into a frame or onto a fill. Click one to use it too.
  const assetsEl = <section className={'pd3-assets' + (assetsOpen ? ' open' : '')} aria-label="Assets">
    <button type="button" className="pd3-as-h" onClick={() => setAssetsOpen((o) => !o)} aria-expanded={assetsOpen}><span>Assets</span><ChevronDown {...I} size={14} /></button>
    {assetsOpen ? <div className="pd3-as-b">
      {logos.length ? <><p className="pd3-as-l">Logos</p><div className="pd3-as-g">{logos.map((l) => <button key={l.key} type="button" className={l.light ? 'dark' : ''} draggable onDragStart={(e) => dragAsset(e, { path: 'logo:' + l.key, logo: true, name: l.name })} onClick={() => useAsset({ path: 'logo:' + l.key, logo: true, name: l.name })} title={`${l.name} · drag onto the slide`} aria-label={l.name}><img src={l.url} alt="" draggable={false} /></button>)}</div></> : null}
      <p className="pd3-as-l">Pictures</p>
      <div className="pd3-as-g">{pics.map((x) => <button key={x.path} type="button" className="pic" draggable onDragStart={(e) => dragAsset(e, { path: x.path, name: 'Picture' })} onClick={() => useAsset({ path: x.path, name: 'Picture' })} title="Drag onto the slide, a frame or a fill"><img src={x.url} alt="" draggable={false} /></button>)}
        <button type="button" className="pd3-as-up" onClick={() => assetIn.current?.click()}><Upload {...I} size={14} /><span>Upload</span></button></div>
      <input ref={assetIn} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) await upload(f); }} />
    </div> : null}
  </section>;
  // ---------- The slide itself, selected: a frame in its own right, with a fill (colour, gradient or picture)
  const slideFill: FrameLook = L.image ? { fill: { type: 'image', media: { path: L.image, w: 0, h: 0, kind: 'photo' } }, fit: L.fit === 'contain' ? 'fit' : undefined }
    : L.gradient ? { fill: { type: 'gradient', ...L.gradient } } : { fill: { type: 'colour', colour: L.bg } };
  const setSlideFill = (patch: Partial<FrameLook>) => {
    const f = patch.fill;
    if (patch.fit !== undefined || ('fit' in patch && !f)) setOv({ fit: patch.fit === 'fit' ? 'contain' : 'cover' });
    if (!f) return;
    const off = { ...(L.image ? { image: '' } : {}), ...(L.gradient ? { gradient: null } : {}) };
    if (f.type === 'colour') setOv({ ...off, bg: f.colour, ...(has('ink') ? {} : { ink: inkOn(f.colour) }) });
    if (f.type === 'gradient') setOv({ ...(L.image ? { image: '' } : {}), gradient: { angle: f.angle, stops: f.stops }, ...(has('ink') ? {} : { ink: inkOn(f.stops[0]?.colour || L.bg) }) });
  };
  const fillName = L.image ? 'Picture' : L.gradient ? 'Linear gradient' : L.bg.replace('#', '').toUpperCase();
  const fillSw = L.gradient && !L.image ? gradientCss({ ...L.gradient, angle: 90 }) : L.image && allUrls[L.image] ? `center / cover url("${allUrls[L.image]}")` : L.bg;
  const slideTab = <>
    <DpHead title={cur.kind === 'title' ? 'Title slide' : cur.kind === 'divider' ? 'Divider' : 'Slide'} sub={`Frame · ${SLIDE_W} × ${SLIDE_H}${cur.page ? ` · page ${cur.page}` : ' · left out'}`} />
    <DpSec title="Slide">
      {cur.kind === 'section' ? <p className="pd2-note">{spec.bodyArea ? 'The header and content are frames on the grid. Select one to move or resize it; it snaps to the columns and rows.' : 'Select anything on the slide to format it.'}</p>
        : <p className="pd2-note">{cur.kind === 'title' ? (cfg.title.words ? 'These words are only in the PDF. Click them on the slide to change them.' : 'The title slide is the logo on the brand colour.') : 'Click the chapter name or introduction on the slide to change them for the PDF only.'} Turn on Allow overrides to add your own text and frames.</p>}
      {cur.kind === 'divider' && cfg.dividers?.[cur.chapter] && (cfg.dividers[cur.chapter].title || cfg.dividers[cur.chapter].intro) ? <button type="button" className="btn" onClick={() => { const d = { ...(cfg.dividers || {}) }; delete d[cur.chapter]; save({ ...cfg, dividers: d }); }}>Use the chapter’s own words</button> : null}
      {cur.kind === 'title' ? <label className="pd2-check"><input type="checkbox" checked={!!cfg.title.words} onChange={(e) => setKind('title', { words: e.target.checked })} />Show the client’s name, subtitle and date</label> : null}
      {skipKey ? <label className="pd2-check"><input type="checkbox" checked={!skip.has(skipKey)} onChange={() => toggleSkip(skipKey)} />{cur.kind === 'divider' ? 'Include this chapter in the PDF' : 'Include this slide in the PDF'}</label> : null}
    </DpSec>
    {cur.kind === 'section' && shown ? <DpSec title="Frames" extra={ov.place || ov.headLayout ? <button type="button" className="tx-ic" onClick={() => clear('place', 'headLayout')} aria-label="Put the frames back where the layout puts them" data-tip="Back to the layout"><RotateCcw {...I} size={13} /></button> : undefined}>
      <div className="pd3-frames">
        {hasHeadFrame ? <button type="button" onClick={() => setDsel({ block: shown.id, el: HEAD })}><Rows3 {...I} /><span>Header</span><i>{spec.headArea ? areaName(spec.headArea) : ''}</i></button> : null}
        <button type="button" onClick={() => setDsel({ block: shown.id })}><Grid3x3 {...I} /><span>Content</span><i>{spec.bodyArea ? areaName(spec.bodyArea) : ''}</i></button>
      </div>
    </DpSec> : null}
    <DpSec title="Layout">
      <Row label="Align" over={has('align')} onReset={() => clear('align')}>{alignSeg(L.align, (v) => setOv({ align: v }))}</Row>
      {cur.kind !== 'section' ? <>
        <Row label="Words sit" over={has('valign')} onReset={() => clear('valign')}>{vSeg(L.valign, (v) => setOv({ valign: v }))}</Row>
        <Row label="Headline" over={has('head')} onReset={() => clear('head')}><SpanPick value={spec.head} cols={cfg.grid.cols} set={(v) => setOv({ head: v })} label="Headline columns" /></Row>
        <Row label="Text" over={has('body')} onReset={() => clear('body')}><SpanPick value={spec.body} cols={cfg.grid.cols} set={(v) => setOv({ body: v })} label="Text columns" /></Row>
      </> : !spec.bodyArea ? <>
        <Row label="Header" over={has('head')} onReset={() => clear('head')}><SpanPick value={spec.head} cols={cfg.grid.cols} set={(v) => setOv({ head: v })} label="Header columns" /></Row>
        <Row label="Body" over={has('body')} onReset={() => clear('body')}><SpanPick value={spec.body} cols={cfg.grid.cols} set={(v) => setOv({ body: v })} label="Body columns" /></Row>
      </> : null}
      <Row label="Logo" over={has('logo')} onReset={() => clear('logo')}><select className="pd2-in" value={L.logo} onChange={(e) => setOv({ logo: e.target.value as LogoPlace })} aria-label="Logo position">{logoOpts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Row>
    </DpSec>
    {spec.canBleed ? <DpSec title="Picture">
      <Row label="Bleed" over={has('bleed')} onReset={() => clear('bleed')}><label className="pd2-check"><input type="checkbox" checked={spec.bleed} onChange={(e) => setOv({ bleed: e.target.checked })} />{shown?.kind === 'split' ? 'Run its half off the edges' : 'Fill the slide'}</label></Row>
      {spec.bleed ? <>
        {imgs.length > 1 ? <Pics label="Which picture" none={false} value={feature?.path} pics={imgs.filter((m) => allUrls[m.path]).map((m) => ({ path: m.path, url: allUrls[m.path] }))} set={(p) => setOv({ pick: imgs.findIndex((m) => m.path === p) || undefined })} /> : null}
        <Row label="Fit" over={has('mediaFit')} onReset={() => clear('mediaFit')}>{fitSeg(spec.mediaFit || (feature?.kind === 'graphic' ? 'contain' : 'cover'), (v) => setOv({ mediaFit: v }))}</Row>
        {feature && allUrls[feature.path] ? <Focus url={allUrls[feature.path]} value={spec.mediaFocus} set={(v) => setOv({ mediaFocus: v })} /> : null}
      </> : null}
    </DpSec> : null}
    <section className="dp-sec tx" aria-label="Fill">
      <p className="dp-h">Fill{has('bg', 'image', 'gradient', 'fit', 'dim', 'focus') ? <span className="dp-h-x"><button type="button" className="tx-ic" onClick={() => clear('bg', 'image', 'gradient', 'fit', 'dim', 'focus')} aria-label="Back to the document’s fill" data-tip="Back to the document’s"><RotateCcw {...I} size={13} /></button></span> : null}</p>
      <button type="button" className={'fp-swbtn' + (fillOpen ? ' on' : '')} onClick={() => setFillOpen(!fillOpen)} aria-expanded={fillOpen} {...dropZone((a) => setOv({ image: a.path, ...(L.gradient ? { gradient: null } : {}), ...(has('ink') ? {} : { ink: inkOn(L.bg) }) }))}>
        <span className="tx-sw" style={{ background: fillSw }} />
        <span className="fp-swl">{fillName}</span>
        <span className="fp-swa">100%</span>
      </button>
      {fillOpen ? <FillPicker look={slideFill} set={(patch) => setSlideFill(patch)} palette={palette} pageColours={[]} kinds={['colour', 'gradient', 'image']} title="Slide fill"
        upload={() => fileIn.current?.click()} onClose={() => setFillOpen(false)} /> : null}
      <input ref={ownPicIn} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const p = await upload(f); if (p) swapSel(p); }} />
      <input ref={fileIn} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const p = await upload(f); if (p) setOv({ image: p, ...(L.gradient ? { gradient: null } : {}), ...(has('ink') ? {} : { ink: '#ffffff' }) }); }} />
      {L.image ? <button type="button" className="btn pd3-rm" onClick={() => setOv({ image: '' })}>Remove the picture</button> : null}
      <p className="dp-tip" style={{ padding: 0 }}>Drag a picture or logo from Assets onto this fill.</p>
      {L.image ? <>
        <Row label="Tint" over={has('dim')} onReset={() => clear('dim')}><input className="pd2-range" type="range" min={0} max={90} step={5} value={L.dim} onChange={(e) => setOv({ dim: Number(e.target.value) })} aria-label="Background colour over the picture, in percent" /></Row>
        {allUrls[L.image] ? <Focus url={allUrls[L.image]} value={L.focus} set={(v) => setOv({ focus: v })} /> : null}
      </> : null}
    </section>
    <DpSec title="Text colour">
      <Row label="Colour" over={has('ink')} onReset={() => clear('ink')}><Swatches value={L.ink} colours={colours} set={(h) => setOv({ ink: h })} label="Text colour" /></Row>
    </DpSec>
    <div className="pd2-foot">
      <button type="button" className="btn" disabled={!Object.keys(ov).length} onClick={() => { const slides = { ...cfg.slides }; delete slides[cur.id]; save({ ...cfg, slides }); }}><RotateCcw {...I} />Reset this slide</button>
      <button type="button" className="btn" onClick={() => setTab('doc')}>Page furniture and {kindName} defaults</button>
    </div>
  </>;

  const margin = (k: keyof PdfSettings['margins']) => <Num key={k} label={k[0].toUpperCase() + k.slice(1)} value={cfg.margins[k]} min={0} max={k === 'left' || k === 'right' ? 600 : 400} step={8} set={(n) => {
    const m = { ...cfg.margins, [k]: n };
    if (linked) { if (k === 'left' || k === 'right') { m.left = n; m.right = n; } else { m.top = n; m.bottom = n; } }
    save({ ...cfg, margins: m });
  }} />;
  const caseSeg = (v: PdfCase, set: (x: PdfCase) => void) => <Seg value={v} set={set} label="Case" opts={[['none', 'Aa', 'As written'], ['upper', 'AA', 'Capitals'], ['lower', 'aa', 'Lower case'], ['sentence', 'Ab.', 'Sentence case'], ['title', 'Ab', 'Title case'], ['smallcaps', 'Sc', 'Small capitals']]} />;
  const kindBlock = (k: 'title' | 'divider' | 'section', name: string) => { const l = lookOf(k); return <div className="pd2-kind" key={k}>
    <h4>{name}</h4>
    <Row label="Background"><Swatches value={l.bg} colours={colours} set={(h) => setKind(k, { bg: h })} label={`${name} background`} /></Row>
    <Row label="Text"><Swatches value={l.ink} colours={colours} set={(h) => setKind(k, { ink: h })} label={`${name} text colour`} /></Row>
    <Row label="Align">{alignSeg(l.align, (v) => setKind(k, { align: v }))}</Row>
    {k !== 'section' ? <Row label="Words sit">{vSeg(l.valign, (v) => setKind(k, { valign: v }))}</Row> : null}
    {k !== 'section' ? <><Row label="Picture"><span className="pd2-note">{l.image ? 'Behind every ' + (k === 'title' ? 'title' : 'divider') : 'None'}</span></Row>
      <Pics label={`${name} background picture`} value={l.image} pics={withCurrent(l.image)} set={(p) => setKind(k, { image: p || undefined })} onUpload={async (f) => { const p = await upload(f); if (p) setKind(k, { image: p }); }} />
      {l.image ? <Row label="Tint"><input className="pd2-range" type="range" min={0} max={90} step={5} value={l.dim} onChange={(e) => setKind(k, { dim: Number(e.target.value) })} aria-label={`${name}: background colour over the picture, in percent`} /></Row> : null}</> : null}
  </div>; };
  const furnBlock = (k: 'title' | 'divider' | 'section', name: string) => { const l = lookOf(k); return <div className="pd2-kind" key={'f' + k}>
    <h4>{name}</h4>
    <Row label="Logo"><select className="pd2-in" value={l.logo} onChange={(e) => setKind(k, { logo: e.target.value as LogoPlace })} aria-label={`${name} logo`}>{logoOpts.map(([x, t]) => <option key={x} value={x}>{t}</option>)}</select></Row>
    {k !== 'title' ? <Row label="Show"><div style={{ display: 'grid', gap: 4 }}>
      <label className="pd2-check"><input type="checkbox" checked={l.header} onChange={(e) => setKind(k, { header: e.target.checked })} />Chapter name</label>
      <label className="pd2-check"><input type="checkbox" checked={l.pageNumber} onChange={(e) => setKind(k, { pageNumber: e.target.checked })} />Page numbers</label>
      {k === 'divider' ? <><label className="pd2-check"><input type="checkbox" checked={cfg.divider.number} onChange={(e) => setKind('divider', { number: e.target.checked })} />Chapter number</label>
        <label className="pd2-check"><input type="checkbox" checked={cfg.divider.intro} onChange={(e) => setKind('divider', { intro: e.target.checked })} />Introduction</label></> : null}
    </div></Row> : null}
  </div>; };
  const autoMain = logos.find((l) => !l.light) || logos[0], autoLight = logos.find((l) => l.light);

  const docTab = <>
    <section className="pd2-sec" aria-label="Grid">
      <p className="pd2-h">Grid</p>
      <div className="pd2-ins">{cfg.v === 2 ? <Num label="Rows" value={cfg.grid.rows || 11} min={1} max={24} set={(n) => save({ ...cfg, grid: { ...cfg.grid, rows: n } })} /> : null}<Num label="Gutter" unit="px" value={cfg.grid.gutter} min={0} max={200} step={1} set={(n) => save({ ...cfg, grid: { ...cfg.grid, gutter: n } })} /></div>
      <div className="pd2-ins x4" style={{ alignItems: 'end' }}>{margin('top')}{margin('right')}{margin('bottom')}{margin('left')}</div>
      <label className="pd2-check"><input type="checkbox" checked={linked} onChange={() => setLinked(!linked)} />{linked ? <Link2 {...I} /> : <Link2Off {...I} />}Opposite margins move together</label>
      <p className="pd2-note">In pixels of a 1920 × 1080 slide. Every slide’s words and pictures sit on these columns.</p>
      {cfg.v === 2 ? null : <Row label="New grid"><button type="button" className="btn" onClick={() => save(toV2(cfg))}><RotateCcw {...I} />Use the new default grid and layouts</button></Row>}
      {cfg.v === 2 ? null : <p className="pd2-note">Moves this deck to the layout library’s grid: 22 columns with 5px gutters, headers from the top margin and each kind of section laid out as designed. Each slide’s own columns are cleared.</p>}
    </section>
    <section className="pd2-sec" aria-label="Guideline styles">
      <p className="pd2-h">Guideline styles on a slide</p>
      <p className="pd2-note">Sections keep the guidelines’ frames, rules, fills and spacing. This sets how much larger they are on a slide than on the web page.</p>
      <Row label="Scale"><div className="pd2-ins" style={{ gridTemplateColumns: '1fr 72px', alignItems: 'center' }}><input className="pd2-range" type="range" min={0.8} max={3} step={0.05} value={cfg.scale} onChange={(e) => save({ ...cfg, scale: Number(e.target.value) })} aria-label="Scale of the guideline’s frames and spacing" /><Num label="Scale" hideLabel value={cfg.scale} min={0.8} max={3} step={0.05} set={(n) => save({ ...cfg, scale: n })} /></div></Row>
      {Object.keys(cfg.space).length ? <Row label="Spacing"><button type="button" className="btn" onClick={() => save({ ...cfg, space: {} })}><RotateCcw {...I} />Use the guidelines’ spacing rules</button></Row> : null}
    </section>
    <section className="pd2-sec" aria-label="Type styles">
      <p className="pd2-h">Type styles{Object.keys(cfg.styles).length ? <button type="button" className="pd2-reset" onClick={() => save({ ...cfg, styles: {} })} aria-label="Reset every style to the guide’s" title="Reset every style to the guide’s"><RotateCcw {...I} size={13} /></button> : null}</p>
      <p className="pd2-note">Every word in the deck is set in one of these. Each starts from the guide’s own style at a slide size, and sets that style wherever the guidelines use it.</p>
      <div className="pd2-styles">{STYLE_IDS.map((id) => { const s = styles[id], edited = !!cfg.styles[id]; const fnt = fonts.find((f) => f.role === s.font); return <details key={id} className="pd2-st">
        <summary><span className="pd2-st-n">{edited ? <span className="pd2-st-ed" aria-label="Changed" /> : null}<b style={{ fontFamily: `var(--font-${s.font}, var(--font))`, fontWeight: s.weight }}>{s.name}</b></span><span className="pd2-st-m">{fnt?.name || s.font} · {s.size}</span></summary>
        <div className="pd2-st-body">
          <p className="pd2-note">{STYLE_USE[id]}</p>
          <select className="pd2-in" value={s.font} onChange={(e) => setStyle(id, { font: e.target.value })} aria-label={`${s.name} typeface`}>
            {fonts.map((f) => <option key={f.role} value={f.role}>{f.name || f.role}</option>)}
            {!fonts.some((f) => f.role === s.font) ? <option value={s.font}>{s.font}</option> : null}
          </select>
          <div className="pd2-ins">
            <Num label="Size" unit="px" value={s.size} min={8} max={400} set={(n) => setStyle(id, { size: n })} />
            <label className="pd2-nf"><span>Weight</span><select className="pd2-in" value={s.weight} onChange={(e) => setStyle(id, { weight: Number(e.target.value) })}>{[100, 200, 300, 400, 500, 600, 700, 800, 900].map((w) => <option key={w} value={w}>{w}</option>)}</select></label>
            <Num label="Leading" unit="%" value={Math.round(s.leading * 100)} min={70} max={250} step={5} set={(n) => setStyle(id, { leading: n / 100 })} />
            <Num label="Tracking" unit="%" value={Math.round(s.tracking * 1000) / 10} min={-20} max={50} step={0.5} set={(n) => setStyle(id, { tracking: n / 100 })} />
          </div>
          {caseSeg(s.case, (v) => setStyle(id, { case: v }))}
          {edited ? <button type="button" className="btn" onClick={() => setStyle(id, null)}><RotateCcw {...I} />Back to the guide’s</button> : null}
        </div>
      </details>; })}</div>
    </section>
    <section className="pd2-sec" aria-label="Page furniture">
      <p className="pd2-h">Page furniture</p>
      <p className="pd2-note">The chapter name, page numbers and logo on each kind of slide. A slide can change its own below.</p>
      {furnBlock('title', 'Title slide')}{furnBlock('divider', 'Dividers')}{furnBlock('section', 'Content slides')}
      <h4 className="pd2-sub">Logo files</h4>
      {logos.length ? <>
        <Row label="On light">{logoPick(cfg.logo.main, (k) => save({ ...cfg, logo: { ...cfg.logo, main: k } }), 'Logo on light backgrounds', `Automatic: ${autoMain?.name || 'none'}`)}</Row>
        <Row label="On dark">{logoPick(cfg.logo.light, (k) => save({ ...cfg, logo: { ...cfg.logo, light: k } }), 'Logo on dark backgrounds', `Automatic: ${autoLight?.name || autoMain?.name || 'none'}`)}</Row>
        <div className="pd3-logos">{[['#ffffff', cfg.logo.main], ['#111111', cfg.logo.light]].map(([bg]) => { const l = logoFor(logos, cfg, inkOnHex(bg as string)); return <span key={bg} style={{ background: bg }}>{l ? <img src={l.url} alt={l.name} /> : null}</span>; })}</div>
        <p className="pd2-note">Slides with light text use the dark-background logo. A slide can pick its own under On this slide.</p>
      </> : <p className="pd2-note">No logo files in the kit yet. Add them under assets/logo in Resources.</p>}
    </section>
    <section className="pd2-sec" aria-label="On this slide">
      <p className="pd2-h">On this slide</p>
      <p className="pd2-note">{cur.kind === 'title' ? 'Title slide' : cur.kind === 'divider' ? `Chapter ${cur.n} divider` : cur.label}. Changes here are for this slide only.</p>
      {cur.kind !== 'title' ? <Row label="Header" over={has('header')} onReset={() => clear('header')}><label className="pd2-check"><input type="checkbox" checked={L.header} onChange={(e) => setOv({ header: e.target.checked })} />Chapter name</label></Row> : null}
      {cur.kind !== 'title' ? <Row label="Page no." over={has('pageNumber')} onReset={() => clear('pageNumber')}><label className="pd2-check"><input type="checkbox" checked={L.pageNumber} onChange={(e) => setOv({ pageNumber: e.target.checked })} />Page number</label></Row> : null}
      <Row label="Logo" over={has('logo')} onReset={() => clear('logo')}><select className="pd2-in" value={L.logo} onChange={(e) => setOv({ logo: e.target.value as LogoPlace })} aria-label="Logo position">{logoOpts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Row>
      {L.logo !== 'none' && logos.length ? <Row label="Logo file" over={has('logoFile')} onReset={() => clear('logoFile')}>{logoPick(ov.logoFile, (k) => setOv({ logoFile: k }), 'Logo file for this slide', `Document’s: ${slideLogo && !ov.logoFile ? slideLogo.name : 'automatic'}`)}</Row> : null}
      {L.logo !== 'none' && !logos.length ? <p className="pd2-note">No logo files in the kit yet. Add them under assets/logo in Resources.</p> : null}
    </section>
    <section className="pd2-sec" aria-label="Slide defaults">
      <p className="pd2-h">Slide defaults</p>
      <p className="pd2-note">Colours, alignment and pictures for each kind of slide. Select a slide’s background to change its own.</p>
      {kindBlock('title', 'Title slide')}{kindBlock('divider', 'Dividers')}{kindBlock('section', 'Content slides')}
    </section>
  </>;

  const linkChip = rects.sel && dsel?.el && (elKind === 'text' || elKind === 'image') ? <a className="pd3-chip" href={guideHref(shown?.id)} style={{ left: rects.sel.x, top: Math.max(0, rects.sel.y - 26) }} title="The words and pictures are the guidelines’ own. Change them there and the PDF follows.">
    <Link2 {...I} size={12} />Linked to Guidelines<span>· Edit in Guidelines</span></a> : null;
  const addBox = curAdd ? areaBox(cfg, curAdd.area) : null;
  const addPlace = (z: number) => !curAdd || !addBox ? null : <div className="pd3-place pd3-place-add" style={{ left: addBox.left * z, top: addBox.top * z, width: addBox.width * z, height: addBox.height * z }}>
    <span className="pd3-place-tag" onPointerDown={(e) => dragArea(e, curAdd.area, (n) => editAdd(curAdd.id, { area: n }), 'move', z)} title="Drag to move it on the grid">{addName(curAdd)} · {areaName(curAdd.area)}</span>
    {(['l', 'r', 't', 'b'] as const).map((m) => <span key={m} className={'pd3-edge ' + m} onPointerDown={(e) => dragArea(e, curAdd.area, (n) => editAdd(curAdd.id, { area: n }), m, z)} title="Drag to resize; it snaps to the grid" />)}
  </div>;
  const fixSel = fixRect ? <span className="pd3-sel el" style={{ left: fixRect.x, top: fixRect.y, width: fixRect.w, height: fixRect.h }} /> : null;
  const overlay = (z: number) => { if (cur.kind !== 'section') return curAdd || fixSel ? <div className="pd3-ov">{addPlace(z)}{fixSel}</div> : null;
    const which = placeOf(dsel), a = which === 'head' ? spec.headArea : which === 'body' ? spec.bodyArea : undefined, bx = a ? areaBox(cfg, a) : null;
    return <div className="pd3-ov" aria-hidden={!linkChip}>
    {rects.marks.map((r, i) => <span key={i} className="pd3-mark" style={{ left: r.x + r.w - 5, top: r.y - 5 }} title="Changed in this PDF" />)}
    {rects.hover && (!rects.sel || rects.hover.x !== rects.sel.x || rects.hover.y !== rects.sel.y || rects.hover.w !== rects.sel.w) ? <span className="pd3-hov" style={{ left: rects.hover.x, top: rects.hover.y, width: rects.hover.w, height: rects.hover.h }} /> : null}
    {(rects.multi || []).map((r, i) => <span key={'m' + i} className="pd3-sel el" style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />)}
    {rects.sel && !bx ? <span className={'pd3-sel' + (dsel?.el ? ' el' : dsel?.item !== undefined ? ' item' : '')} style={{ left: rects.sel.x, top: rects.sel.y, width: rects.sel.w, height: rects.sel.h }} /> : null}
    {bx && a && which ? <div className="pd3-place" style={{ left: bx.left * z, top: bx.top * z, width: bx.width * z, height: bx.height * z }}>
      <span className="pd3-place-tag" onPointerDown={(e) => startDrag(e, which, 'move', z)} title="Drag to move it on the grid">{which === 'head' ? 'Header' : 'Content'} · {areaName(a)}</span>
      <span className="pd3-move" onPointerDown={(e) => startDrag(e, which, 'move', z)} />
      {(['l', 'r', 't', 'b'] as const).map((m) => <span key={m} className={'pd3-edge ' + m} onPointerDown={(e) => startDrag(e, which, m, z)} title="Drag to resize; it snaps to the grid" />)}
    </div> : null}
    {addPlace(z)}{fixSel}
    {linkChip}
  </div>; };
  const keysList: [string, string][] = [['⌘Z', 'Undo'], ['⇧⌘Z', 'Redo'], ['T  F', 'Add a text box or frame (with Allow overrides on)'], ['⌘D', 'Duplicate what you added'], ['Esc', 'Select the frame around'], ['Enter', 'Select inside'], ['← → ↑ ↓', 'Move the header or content frame on the grid'], ['⇧ + arrows', 'Resize it a column or row'], ['⇧ click', 'Add a text to the selection'], ['⇧A  ⌥⇧A', 'Auto layout on or off for the selected frame'], ['⌘G  ⇧⌘G', 'Group the selected texts in an auto layout, or ungroup'], ['Right-click a layer', 'More options'], ['⌫', 'Leave the selection out of the PDF'], ['⌘[  ⌘]', 'Move a frame earlier or later'], ['⇧⌘H', 'Leave this slide out'], ['?', 'These shortcuts']];

  return <div className="pd2-root">
    <style dangerouslySetInnerHTML={{ __html: fontCss + '\n' + typeCss + '\n' + guideCss }} />
    <div className="pd2-bar">
      <div className="pd2-bar-l">
        <p className="mute">{included.length} slides at 16:9</p>
        <span className="pd2-status" role="status">{msg}</span>
      </div>
      <button type="button" className="pd2-tog" aria-pressed={show.grid} onClick={() => toggle('grid')}><Grid3x3 {...I} />Grid</button>
      <button type="button" className="pd2-tog" aria-pressed={overrides} onClick={() => setOverrides((o) => !o)} title="Change words and pictures, and add text boxes and frames, in the PDF only"><SquarePlus {...I} />Allow overrides</button>
      <button type="button" className="pd2-tog" onClick={() => step('undo')} disabled={!past.current.length} aria-label="Undo" title="Undo ⌘Z"><Undo2 {...I} /></button>
      <button type="button" className="pd2-tog" onClick={() => step('redo')} disabled={!future.current.length} aria-label="Redo" title="Redo ⇧⌘Z"><Redo2 {...I} /></button>
      <button type="button" className="pd2-tog" aria-pressed={keysOpen} onClick={() => setKeysOpen((o) => !o)} aria-label="Keyboard shortcuts" title="Keyboard shortcuts ?"><Keyboard {...I} /></button>
      <div className="pd2-exp">
        <button type="button" className="btn solid" onClick={() => setExportOpen((o) => !o)} disabled={printing} aria-haspopup="menu" aria-expanded={exportOpen}>{printing ? <Loader2 {...I} className="spin" /> : <Download {...I} />}Export<ChevronDown {...I} /></button>
        {exportOpen ? <div className="pd2-exp-m" role="menu" onKeyDown={(e) => { if (e.key === 'Escape') setExportOpen(false); }}>
          <button type="button" role="menuitem" autoFocus onClick={() => exportAs('pdf')}>PDF</button>
          <button type="button" role="menuitem" onClick={() => exportAs('figma')}>Figma</button>
          <button type="button" role="menuitem" className="pd2-exp-s" onClick={() => { setExportOpen(false); download(slidesPlugin(), 'Slides from Lost Property.zip', 'application/zip'); }}>Figma plug-in</button>
        </div> : null}
      </div>
    </div>
    {keysOpen ? <div className="pd3-keys" role="dialog" aria-label="Keyboard shortcuts"><p className="dp-h">Keyboard shortcuts<button type="button" className="pd2-reset" onClick={() => setKeysOpen(false)} aria-label="Close">×</button></p><dl>{keysList.map(([k, v]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>)}</dl></div> : null}
    <div className="pd2-ui">
      <div className="pd2-left">
      <p className="pd2-lh">Slides</p>
      <nav className="pd2-film" aria-label="Slides" onKeyDown={filmKey}>
        {all.map((s) => { const off = s.page === 0; const ch = s.kind === 'divider' ? s.label : null; const changed = !!cfg.slides[s.id]?.block; return <div key={s.id}>
          {ch ? <p className="pd2-chap">{String((s as { n: number }).n).padStart(2, '0')} {ch}</p> : null}
          <div className={'pd2-th' + (s.id === cur.id ? ' on' : '') + (off ? ' off' : '')}>
            <button type="button" className="pd2-th-b" data-th={s.id} tabIndex={s.id === cur.id ? 0 : -1} onClick={() => setSel(s.id)} aria-current={s.id === cur.id ? 'true' : undefined} aria-label={`${s.kind === 'title' ? 'Title slide' : s.kind === 'divider' ? 'Divider: ' + s.label : s.label}${off ? ', left out' : `, page ${s.page}`}${changed ? ', formatting changed for the PDF' : ''}`}>
              <span className="pd2-th-n">{off ? '–' : s.page}</span>
              <span className="pd2-th-pv"><SlideBox width={156}><Slide s={s} ctx={ctx} /></SlideBox>{changed ? <i className="pd3-th-ch" title="Formatting changed for the PDF" /> : null}</span>
            </button>
            {s.kind !== 'title' ? <button type="button" className="pd2-th-x" onClick={() => toggleSkip(s.kind === 'divider' ? s.chapter : s.block)} aria-label={off ? `Put ${s.label} back in` : `Leave ${s.label} out`} title={off ? 'Put it back in' : s.kind === 'divider' ? 'Leave this chapter out' : 'Leave this slide out'}>{off ? <EyeOff {...I} /> : <Eye {...I} />}</button> : null}
          </div>
        </div>; })}
      </nav>
      <div className="pd2-lyr">{addLayers}{fixLayers}{cur.kind === 'section' ? layersEl : null}</div>
      {assetsEl}
      </div>
      <main className="pd2-stage" aria-label="Selected slide">
        <Fit>{(w) => <div ref={boxRef} className={'pd3-stage' + (cur.kind === 'section' ? ' picking' : '')} onDragOver={(e) => { if (e.dataTransfer.types.includes(ASSET)) e.preventDefault(); }} onDrop={onStageDrop} onMouseDownCapture={onDown} onDoubleClick={(e) => { if (editInline(e.target as HTMLElement)) return; const n = (e.target as HTMLElement).closest<HTMLElement>('[data-add]'); const a = n && adds.find((x) => x.id === n.dataset.add); if (a?.kind === 'text') editAddText(a.id); else if (a) setAddFill(true); }} onMouseMove={onMove} onMouseLeave={() => { hoverNode.current = null; setRects((p) => ({ ...p, hover: null })); }}>
          <SlideBox width={w} label={`${cur.label}, slide preview`} guides={{ cfg, grid: show.grid }} overlay={overlay(w / SLIDE_W)}><Slide key={cur.id + ':' + slideRev} s={cur} ctx={ctx} onWords={cur.kind !== 'section' ? onWords(cur) : undefined} onAddText={(id, v) => editAdd(id, { text: v || undefined })} /></SlideBox>
        </div>}</Fit>
        {overrides ? <div className="ab pd3-ab" role="toolbar" aria-label="Add to this slide" onMouseDown={(e) => e.preventDefault()}>
          <button type="button" className={'ab-btn' + (!xsel ? ' on' : '')} onClick={() => setXsel(null)} aria-label="Select" data-tip="Select"><MousePointer2 {...I} /></button>
          <span className="ab-sep" />
          <button type="button" className="ab-btn" onClick={() => addNew('text')} aria-label="Add a text box" data-tip="Text box · T"><TypeIc {...I} /></button>
          <button type="button" className="ab-btn" onClick={() => addNew('frame')} aria-label="Add a frame" data-tip="Frame · F"><FrameIc {...I} /></button>
          <button type="button" className="ab-btn" onClick={() => addNew('image')} aria-label="Add a picture frame" data-tip="Picture frame"><ImagePlus {...I} /></button>
        </div> : null}
        <p className="pd2-cap">
          <span>{cur.kind === 'title' ? 'Title slide' : cur.kind === 'divider' ? `Chapter ${cur.n} divider` : `${curCh?.title} · ${cur.label}`}{cur.page ? ` · page ${cur.page}` : ' · left out'}</span>
          {cur.kind === 'section' ? <span>· Click the header, content, a frame, text or picture to format it. Esc selects the frame around; press ? for shortcuts.</span> : null}
          {overflow ? <span className="pd2-warn" role="status">{overflow}</span> : null}
        </p>
      </main>
      <aside className="pd2-insp" aria-label="Inspector">
        <div className="pd2-tabs" role="tablist" aria-label="Settings">
          <button type="button" role="tab" id="pd2-tab-design" aria-selected={tab === 'design'} aria-controls="pd2-panel" onClick={() => setTab('design')}>Design</button>
          <button type="button" role="tab" id="pd2-tab-doc" aria-selected={tab === 'doc'} aria-controls="pd2-panel" onClick={() => setTab('doc')}>Document</button>
        </div>
        <div id="pd2-panel" role="tabpanel" aria-labelledby={`pd2-tab-${tab}`}>{tab === 'doc' ? docTab : curAdd ? addPanel : fixPanel ? fixPanel : cur.kind === 'section' && dsel ? designTab : slideTab}</div>
      </aside>
    </div>
    {printing ? <div className="pd2-print" ref={printRef} aria-hidden>{included.map((s) => <div key={s.id} className="pd2-page"><div className="pd2-page-in"><Slide s={s} ctx={ctx} /></div></div>)}</div> : null}
  </div>;
}

/** The header frame's selection: an auto layout of the section's label, headline and introduction, PDF only */
const HEAD = 'pd:head';
/** A grid area, as people read it */
type Asset = { path: string; logo?: boolean; name?: string };
const addName = (a: SlideAdd) => a.name || (a.kind === 'text' ? (a.text ? a.text.replace(/\s+/g, ' ').slice(0, 28) : 'Text box') : a.look?.fill?.type === 'image' ? 'Picture frame' : 'Frame');
const areaName = (a: Area) => `cols ${a.c[0]}–${a.c[1]} · rows ${a.r[0]}–${a.r[1]}`;
const inkOnHex = (bg: string) => (bg === '#ffffff' ? '#111111' : '#ffffff');

/** The space available for the big slide, in pixels of width: as wide as the column, as tall as the window allows */
function Fit({ children }: { children: (w: number) => React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(960);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const fit = () => { const r = el.getBoundingClientRect(); setW(Math.floor(Math.max(320, Math.min(r.width, (window.innerHeight - 76 - 72) * SLIDE_W / SLIDE_H)))); };
    const ro = new ResizeObserver(fit); ro.observe(el); fit(); window.addEventListener('resize', fit); return () => { ro.disconnect(); window.removeEventListener('resize', fit); };
  }, []);
  return <div ref={ref} className="pd2-fitw">{children(w)}</div>;
}

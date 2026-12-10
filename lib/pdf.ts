// The guidelines as a PDF: 16:9 slides built from the guide, with a title slide, a divider for each chapter and a page
// for each section. Each section is drawn by the guideline's own section renderer, in the guideline's own styles
// (frames, rules, fills, corners), laid out across the slide's content width. The words and pictures always come from
// the guide (the master); the studio designs the deck here: a grid, a hang line the section's body hangs from (its
// header sits above it), type styles at slide sizes, colours, backgrounds, logos, and formatting changes to any
// section, frame, text or image. Those changes are kept in the PDF's own settings and never touch the guide.
import { itemEls, ownName, type Block, type BlockItem, type BlockMedia, type FrameLook, type TextStyle } from '@/lib/figma/blocks';
import type { GuideSystem, SpaceRule, TypeId } from '@/lib/guideSystem';

export const SLIDE_W = 1920, SLIDE_H = 1080;
export type LogoPlace = 'none' | 'top-left' | 'top-right' | 'centre' | 'bottom-left' | 'bottom-right';
export type Align = 'left' | 'centre';
/** Where the words sit down a title slide or divider: at the top margin, from the hang line, centred, or on the bottom margin */
export type VAlign = 'top' | 'hang' | 'centre' | 'bottom';
export type Fit = 'cover' | 'contain';
/** The per-slide layouts of the previous version, read from older saves and mapped onto the guideline's own layouts */
type OldLayout = 'text' | 'text-image' | 'image-text' | 'image' | 'statement' | 'grid' | 'swatches';

/** The deck's type styles. Every word on every slide is set in one of them. */
export type StyleId = 'title' | 'divider' | 'statement' | 'headline' | 'frame' | 'subhead' | 'body' | 'small' | 'caption' | 'label';
export type PdfCase = 'none' | 'upper' | 'lower' | 'sentence' | 'title' | 'smallcaps';
/** font is a typeface role on the project; size in px of a 1920×1080 slide; leading a line-height multiple; tracking in em */
export type PdfStyle = { name: string; font: string; size: number; weight: number; leading: number; tracking: number; case: PdfCase };
export const STYLE_IDS: StyleId[] = ['title', 'divider', 'statement', 'headline', 'frame', 'subhead', 'body', 'small', 'caption', 'label'];
export const STYLE_USE: Record<StyleId, string> = {
  title: 'The client’s name on the title slide', divider: 'Chapter names on dividers', statement: 'Statements and big headlines (the guide’s H1)',
  headline: 'Section headlines (H2)', frame: 'Headlines in frames and cards (H3, H4)', subhead: 'Introductions and subheaders (H5)', body: 'Paragraphs (Body)',
  small: 'Text in frames and cards (Body)', caption: 'Small labels, captions, the date (Caption)', label: 'Labels in frames, header and page numbers (H6)'
};
// Each style starts from one of the guide's own styles (typeface, weight, leading, tracking, case), at a size made for a slide
const BASE: Record<StyleId, { from: TypeId; name: string; size: number }> = {
  title: { from: 'h1', name: 'Title', size: 168 }, divider: { from: 'h1', name: 'Divider', size: 144 }, statement: { from: 'h1', name: 'Statement', size: 104 },
  headline: { from: 'h2', name: 'Headline', size: 72 }, frame: { from: 'h4', name: 'Frame headline', size: 40 }, subhead: { from: 'h5', name: 'Subhead', size: 34 },
  body: { from: 'body', name: 'Body', size: 24 }, small: { from: 'body', name: 'Frame text', size: 24 }, caption: { from: 'caption', name: 'Caption', size: 18 }, label: { from: 'h6', name: 'Label', size: 22 }
};

/** A run of grid columns: the first and the last, counting from 1 */
export type Span = [number, number];
/** How a slide looks. Each kind of slide (title, dividers, content) has a full set; a slide can override any of it. */
export type Look = {
  bg: string; ink: string; align: Align; valign: VAlign; logo: LogoPlace; header: boolean; pageNumber: boolean;
  /** A background picture (a stored path); '' means none */ image?: string; fit: Fit; /** Focal point, % across and down */ focus: [number, number];
  /** How much of the background colour lies over the picture, 0–90 % */ dim: number;
  /** A gradient fill instead of the flat colour; null clears the document's */ gradient?: Gradient | null;
};
export type Gradient = { angle: number; stops: { colour: string; pos: number }[] };
export const gradientCss = (g: Gradient) => `linear-gradient(${g.angle}deg, ${g.stops.map((x) => `${x.colour} ${x.pos}%`).join(', ')})`;

// ---------- Formatting changes to a section, kept in the PDF only
/** A change to an element inside a frame (a frame in a frame, an icon, a button, a spacer) */
export type ElOv = { look?: FrameLook; size?: number | null; colour?: string | null; variant?: 'primary' | 'link' | null; hidden?: boolean };
/** A change to a frame (an item in an auto layout, grid or carousel). null clears what the guide sets. */
export type ItemOv = { w?: number | null; h?: number | null; align?: BlockItem['align'] | null; gap?: number | null; pad?: number | null; box?: BlockItem['box'] | null;
  look?: FrameLook; hidden?: boolean; /** Fixed fields (label, heading, body, media) left out of the PDF */ hide?: string[]; els?: Record<string, ElOv> };
/** A change to one of the section's pictures, by its stored path */
export type MediaOv = { look?: FrameLook; hidden?: boolean };
/** The section-level settings a PDF can change: layout and formatting, never words or pictures */
export const SECTION_KEYS = ['kind', 'layout', 'cols', 'side', 'textAlign', 'box', 'flow', 'gridCols', 'rowH', 'gap', 'gapX', 'gapY', 'pad', 'boxAlign', 'boxGap', 'boxBg', 'order', 'variant', 'ratio', 'full', 'headSize', 'bodySize', 'bodyCols', 'align', 'bg', 'ink', 'gapBefore', 'aside', 'swatchStyle', 'groups'] as const;
type SectionKey = typeof SECTION_KEYS[number];
/** A slide's changes to its section, merged over the guide's section when it's drawn */
export type BlockOv = { [K in SectionKey]?: Block[K] | null } & {
  /** Text styles, by text key ('heading', '<itemId>.<field>'), each replacing the guide's for that text */ styles?: Record<string, TextStyle>;
  items?: Record<string, ItemOv>; /** Frame order, by id */ itemOrder?: string[];
  media?: Record<string, MediaOv>; /** Section texts left out of the PDF ('eyebrow', 'heading', 'body', 'x-<id>') */ hide?: string[];
  /** With Allow overrides: the slide's own words, by text key, in place of the guide's */ words?: Record<string, string>;
  /** With Allow overrides: the slide's own pictures, the guide's stored path to the one shown instead */ swaps?: Record<string, string>;
};
const ITEM_KEYS = ['w', 'h', 'align', 'gap', 'pad', 'box'] as const;
const EL_KEYS = ['size', 'colour', 'variant'] as const;

/** A layer placed on the grid: the columns and rows it covers, each counting from 1 */
export type Area = { c: Span; r: Span };
export type Pos = 'start' | 'center' | 'end';
/** The section's header (label, headline, introduction) as an auto layout frame: the gap between its texts, and where
 *  they sit in the frame's area across and down */
export type HeadLayout = { gap?: number; x?: Pos; y?: Pos };
/** Something added to one slide in the PDF only: a text box or a frame (filled with a colour, a gradient or a picture),
 *  placed on the grid. Listed bottom to top, as they stack. */
export type SlideAdd = {
  id: string; kind: 'text' | 'frame'; area: Area; name?: string; hidden?: boolean;
  /** Text */ text?: string; style?: StyleId; colour?: string; align?: 'left' | 'centre' | 'right'; valign?: Pos;
  /** Frame */ look?: FrameLook;
};
/** One slide's own settings, over its kind's */
export type SlideOverrides = Partial<Look> & {
  /** Text boxes and frames added to this slide */ adds?: SlideAdd[];
  /** The slide's own elements taken off it: 'logo', 'header', 'page', and the words ('heading', 'sub', 'meta' on the
   *  title slide; 'number', 'title', 'intro' on a divider) */ hide?: string[];
  /** The logo's height on this slide, in pixels */ logoSize?: number;
  /** Where the header frame and the content frame sit on the grid, over the defaults for the kind of section */ place?: { head?: Area; body?: Area };
  /** The header frame's auto layout */ headLayout?: HeadLayout;
  /** Grid columns for the section's header (above the hang line) and its body (from the hang line) */ head?: Span; body?: Span;
  /** The section's picture fills the slide (one image) or its half of it (text and image), running off the edges */ bleed?: boolean;
  /** Which of the section's pictures fills the slide when it bleeds, and its focal point */ pick?: number; mediaFit?: Fit; mediaFocus?: [number, number];
  /** The section's formatting in the PDF, over the guide's */ block?: BlockOv;
  /** A logo file for this slide (a kit path) instead of the document's */ logoFile?: string;
  /** Older saves */ layout?: OldLayout; media?: Span; up?: number;
};
export type PdfSettings = {
  /** 2: the layout library's slides (the Figma PDF layouts): a 22-column grid with 5px gutters, headers from the top
   *  margin, type at the guide's own sizes, and each kind of section laid out as designed. Older saves keep the first
   *  design until the studio chooses the new grid. */
  v?: 2;
  /** Space around the content on every slide, in pixels of a 1920×1080 slide */
  margins: { top: number; right: number; bottom: number; left: number };
  /** Columns between the margins and the gutter between them; rows (shown on the grid) share the gutter */
  grid: { cols: number; gutter: number; rows?: number };
  /** The lines section bodies and dividers hang from, in pixels down the slide */
  hang: { content: number; divider: number };
  /** The space between a section's header (label, headline, introduction) and the hang line under it */
  headerGap: number;
  /** How much larger the guideline's frames, spacing and strokes are on a slide than on the web page */
  scale: number;
  /** Changes to the type styles (what's not set follows the guide) */
  styles: Partial<Record<StyleId, Partial<PdfStyle>>>;
  /** The guide's spacing rules, changed for the PDF only */
  space: Partial<Record<SpaceRule, number>>;
  /** The logo files to use (kit paths): on light backgrounds and on dark ones. Unset is automatic. */
  logo: { main?: string; light?: string };
  /** words: show the client's name, subtitle and date on the title slide (off by default: just the logo) */
  title: Look & { heading?: string; sub?: string; meta?: string; words?: boolean };
  /** 2 once the title slide follows the default of the main logo, centred, on the main colour */
  cover?: 2;
  divider: Look & { number: boolean; intro: boolean };
  section: Look;
  /** Each slide's own settings, by slide id ('title', 'd:<chapter>', 's:<block>') */
  slides: Record<string, SlideOverrides>;
  /** Changed words for a chapter's divider */
  dividers?: Record<string, { title?: string; intro?: string }>;
  /** Chapters and sections left out of the PDF */
  skip?: string[];
};

type GridDefaults = Pick<PdfSettings, 'margins' | 'grid' | 'hang' | 'headerGap' | 'scale'>;
const GRID_V1: GridDefaults = { margins: { top: 96, right: 120, bottom: 96, left: 120 }, grid: { cols: 12, gutter: 32 }, hang: { content: 312, divider: 624 }, headerGap: 56, scale: 1.6 };
/** The layout library's PDF grid: 24 columns and 13 rows with a 10px edge and 5px gutters, the content set one column
 *  and one row in. Here the outer column and row are the margins, so it reads as 22 columns by 11 rows; the body hangs
 *  from the top of the fourth row. */
export const GRID_V2: GridDefaults = { margins: { top: 92, right: 89, bottom: 92, left: 89 }, grid: { cols: 22, gutter: 5, rows: 11 }, hang: { content: 338, divider: 583 }, headerGap: 32, scale: 1 };
/** The settings moved onto the new grid: the grid, margins, hang lines and scale, with type at the guide's own sizes.
 *  Each slide's columns are cleared, since they were drawn for the old grid. */
export function toV2(cfg: PdfSettings): PdfSettings {
  const slides = Object.fromEntries(Object.entries(cfg.slides).map(([k, v]) => { const { head: _h, body: _b, ...rest } = v; void _h; void _b; return [k, rest]; }));
  const styles = Object.fromEntries(Object.entries(cfg.styles).map(([k, v]) => { const { size: _s, ...rest } = v || {}; void _s; return [k, rest]; }));
  return { ...cfg, ...GRID_V2, margins: { ...GRID_V2.margins }, grid: { ...GRID_V2.grid }, hang: { ...GRID_V2.hang }, styles, slides, v: 2 };
}

const HEX6 = /^#[0-9a-f]{6}$/i;
const lum = (h: string) => { const n = parseInt(h.slice(1, 7), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
/** Black or white, whichever reads on a colour */
export const inkOn = (h: string) => (HEX6.test(h) && lum(h) > 0.6 ? '#111111' : '#ffffff');
/** Light ink (white text) means a dark slide */
export const isLightInk = (h: string) => HEX6.test(h) && lum(h) > 0.6;
const num = (v: unknown, d: number, lo = -Infinity, hi = Infinity) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const placeTo = (p: unknown): VAlign | undefined => (p === 'top' ? 'top' : p === 'centre' ? 'centre' : p === 'bottom' ? 'bottom' : undefined);

/** An older slide's layout, read as the new settings: a full-bleed or half-bleed picture, frames per row */
function upgradeSlide(s: SlideOverrides): SlideOverrides {
  if (!s || (!s.layout && s.up === undefined && !s.media)) return s;
  const { layout, up, media: _m, ...rest } = s; void _m;
  const out: SlideOverrides = { ...rest };
  if (layout === 'image' || layout === 'text-image' || layout === 'image-text') { if (out.bleed === undefined) out.bleed = true; }
  if (layout === 'text-image' || layout === 'image-text') out.block = { side: layout === 'image-text' ? 'left' : 'right', ...(out.block || {}) };
  if (up !== undefined && (layout === 'grid' || !layout)) out.block = { cols: up, ...(out.block || {}) };
  return out;
}

/** The saved settings, with older saves (templates with a place, margins only, per-slide layouts) mapped onto the new shape */
export function readPdf(content: unknown, colours: { hex: string }[] = []): PdfSettings {
  type Old = { place?: string; pageNumbers?: boolean };
  const saved = ((content as { pdf?: Record<string, unknown> } | null)?.pdf || {}) as Partial<PdfSettings> & { title?: Old; divider?: Old; section?: Old };
  // Defaults from the brand: its first colour for the covers, paper white for the pages
  const brand = colours.find((c) => HEX6.test(c.hex))?.hex || '#111111';
  const look = (d: Look, s: (Partial<Look> & Old) | undefined, oldPlace: (p: unknown) => VAlign | undefined): Look => {
    const { place, pageNumbers, ...rest } = s || {};
    return { ...d, ...rest, valign: rest.valign || oldPlace(place) || d.valign, pageNumber: rest.pageNumber ?? pageNumbers ?? d.pageNumber,
      focus: Array.isArray(rest.focus) ? rest.focus : d.focus, dim: num(rest.dim, d.dim, 0, 90) };
  };
  const cover: Look = { bg: brand, ink: inkOn(brand), align: 'left', valign: 'bottom', logo: 'top-left', header: false, pageNumber: false, fit: 'cover', focus: [50, 50], dim: 0 };
  // Every brand's title slide starts as its main logo, centred, on its main colour. Older saves that still carry the
  // old starting point (the logo top left, on the brand colour, no picture) move to it once.
  let t = saved.title as (PdfSettings['title'] & Old) | undefined;
  if (saved.cover !== 2 && t && (t.logo === undefined || t.logo === 'top-left') && (t.bg === undefined || t.bg === brand) && !t.image) t = { ...t, logo: 'centre' };
  const d = saved.divider as (PdfSettings['divider'] & Old) | undefined;
  const m = saved.margins || ({} as Partial<PdfSettings['margins']>);
  const slides = Object.fromEntries(Object.entries(saved.slides || {}).map(([k, v]) => [k, upgradeSlide(v)]));
  // A deck that has never been saved starts on the new grid; a saved one keeps its own until the studio changes it
  const v2 = saved.v === 2 || !Object.keys(saved).length;
  const D = v2 ? GRID_V2 : GRID_V1;
  return {
    ...(v2 ? { v: 2 as const } : {}),
    margins: { top: num(m.top, D.margins.top, 0, 400), right: num(m.right, D.margins.right, 0, 600), bottom: num(m.bottom, D.margins.bottom, 0, 400), left: num(m.left, D.margins.left, 0, 600) },
    grid: { cols: num(saved.grid?.cols, D.grid.cols, 1, 24), gutter: num(saved.grid?.gutter, D.grid.gutter, 0, 200), ...(v2 ? { rows: num(saved.grid?.rows, D.grid.rows!, 1, 24) } : {}) },
    hang: { content: num(saved.hang?.content, D.hang.content, 0, SLIDE_H), divider: num(saved.hang?.divider, D.hang.divider, 0, SLIDE_H) },
    headerGap: num(saved.headerGap, D.headerGap, 0, 400), scale: num(saved.scale, D.scale, 0.8, 3),
    styles: saved.styles || {}, space: saved.space || {}, logo: saved.logo || {},
    cover: 2,
    title: { ...look({ ...cover, logo: 'centre' }, t, placeTo), heading: t?.heading, sub: t?.sub, meta: t?.meta,
      // Title slides are just the logo, unless words were turned on, or a deck already wrote its own
      words: t?.words ?? (saved.cover !== 2 && !!(t?.heading || t?.sub || t?.meta)) },
    divider: { ...look({ ...cover, valign: 'hang', logo: 'none' }, d, placeTo), number: d?.number ?? true, intro: d?.intro ?? true },
    section: look({ bg: '#ffffff', ink: '#111111', align: 'left', valign: 'hang', logo: 'none', header: true, pageNumber: true, fit: 'cover', focus: [50, 50], dim: 0 }, saved.section, (p) => (p === 'centre' ? 'centre' : p === 'top' ? 'hang' : undefined)),
    slides, dividers: saved.dividers || {}, skip: saved.skip || []
  };
}

/** Every stored picture the settings use (title and slide backgrounds), so the page can sign them */
export function pdfPaths(content: unknown): string[] {
  const p = (content as { pdf?: Partial<PdfSettings> } | null)?.pdf; if (!p) return [];
  const addPics = Object.values(p.slides || {}).flatMap((s) => (s?.adds || []).map((a) => (a.look?.fill?.type === 'image' ? a.look.fill.media.path : undefined)));
  const swapPics = Object.values(p.slides || {}).flatMap((s) => Object.values(s?.block?.swaps || {}));
  return [p.title?.image, p.divider?.image, p.section?.image, ...Object.values(p.slides || {}).map((s) => s?.image), ...addPics, ...swapPics].filter((x): x is string => !!x && !x.startsWith('logo:'));
}

/** The type styles: the guide's styles at slide sizes, with the studio's changes */
// On the new grid a section's words are the guide's own sizes (the layout library's PDF pages set them as on the web);
// the title slide and chapter dividers keep their slide sizes
const AT_GUIDE_SIZE = new Set<StyleId>(['statement', 'headline', 'frame', 'subhead', 'body', 'small', 'caption', 'label']);
export function resolveStyles(cfg: Pick<PdfSettings, 'styles'> & { v?: 2 }, sys?: GuideSystem | null): Record<StyleId, PdfStyle> {
  const caseOf = (c?: string): PdfCase => (c === 'upper' || c === 'lower' || c === 'sentence' || c === 'title' || c === 'smallcaps' ? c : 'none');
  return Object.fromEntries(STYLE_IDS.map((id) => {
    const b = BASE[id], g = sys?.type?.[b.from];
    const d: PdfStyle = { name: b.name, font: g?.font || (b.from.startsWith('h') ? 'display' : 'body'), size: cfg.v === 2 && AT_GUIDE_SIZE.has(id) && g?.size ? g.size : b.size, weight: g?.weight || 400,
      leading: g?.leading || (b.size > 60 ? 1 : 1.4), tracking: g?.tracking ?? 0, case: caseOf(g?.case) };
    // Big type reads tighter than the guide's web sizes; body copy keeps the guide's leading
    if (id === 'title' || id === 'divider' || (id === 'statement' && cfg.v !== 2)) d.leading = Math.min(d.leading, 1.02);
    if (id === 'body' || id === 'small') d.leading = Math.max(d.leading, 1.4);
    return [id, { ...d, ...(cfg.styles[id] || {}), name: b.name }];
  })) as Record<StyleId, PdfStyle>;
}
export const defaultStyles = (sys?: GuideSystem | null, v?: 2) => resolveStyles({ styles: {}, v }, sys);
export const caseCss = (c: PdfCase) => `text-transform: ${c === 'upper' ? 'uppercase' : c === 'lower' || c === 'sentence' ? 'lowercase' : c === 'title' ? 'capitalize' : 'none'}; font-variant-caps: ${c === 'smallcaps' ? 'all-small-caps' : 'normal'};`;

// Where each guide style applies in a section (as in the guide's own CSS), and which deck style sets it on a slide
const WHERE: [TypeId, StyleId, string[]][] = [
  ['h1', 'statement', ['.gb-h.xl', '.gb-div-h', '.gb-stmt-h', '.gb-cover .gb-h']], ['h2', 'headline', ['.gb-h']], ['h3', 'frame', ['.gc-h', '.gb-xh']], ['h4', 'frame', ['.gi-h']],
  ['h5', 'subhead', ['.gb-body.lg', '.gb-stmt-sub']], ['h6', 'label', ['.gi-label', '.gb-aside > .gb-aside-txt .gb-h']], ['body', 'body', ['.gb-body']], ['body', 'small', ['.gi-body', '.gc-body']],
  ['caption', 'caption', ['.gb-eb', '.gc-label', '.gb-cap', '.gb-div-n', '.gb-fig figcaption']]
];
const TS_STYLE: Record<TypeId, StyleId> = { h1: 'statement', h2: 'headline', h3: 'frame', h4: 'frame', h5: 'subhead', h6: 'label', body: 'body', caption: 'caption' };
const fam = (role: string) => `var(--font-${role}, ${role === 'display' ? 'var(--pt-display, inherit)' : role === 'body' ? 'var(--pt-body, inherit)' : 'inherit'})`;

/** The guide's design system on a slide: its text styles at the deck's sizes, and its spacing rules (with the PDF's
 *  changes). Sections are drawn at 1/scale and zoomed up, so sizes here are divided by the scale. */
export function slideSysCss(styles: Record<StyleId, PdfStyle>, space: Record<string, number>, scale: number): string {
  const S = '.pd3-g.pd3-g';
  const decl = (s: PdfStyle) => `font-family: ${fam(s.font)}; font-weight: ${s.weight}; font-size: ${Math.round((s.size / scale) * 100) / 100}px; line-height: ${s.leading}; letter-spacing: ${s.tracking}em; ${caseCss(s.case)}`;
  return [
    `.pd3-g { ${Object.entries(space).map(([k, v]) => `--sp-${k}: ${v}px;`).join(' ')} }`,
    `${S} :is(.gb-body, .gi-body, .gc-body) p { font: inherit; letter-spacing: inherit; text-transform: inherit; }`,
    ...WHERE.map(([, id, sel]) => `${sel.map((w) => `${S} ${w}`).join(', ')} { ${decl(styles[id])} }`),
    ...WHERE.filter(([, id]) => styles[id].case === 'sentence').map(([, , sel]) => `${sel.map((w) => `${S} ${w}::first-letter`).join(', ')} { text-transform: uppercase; }`),
    ...(Object.keys(TS_STYLE) as TypeId[]).map((t) => `${S} .ts-${t}.ts-${t} { ${decl(styles[TS_STYLE[t]])} }`)
  ].join('\n');
}

/** Every picture in a section, in order: its images, then its frames' */
export function blockImages(b: Block): BlockMedia[] {
  const out: BlockMedia[] = [...(b.media || []).filter((m) => !m.video)];
  for (const it of b.items || []) {
    if (it.media && !it.media.video) out.push(it.media);
    for (const e of it.els || []) if (e.kind === 'image' && e.media && !e.media.video) out.push(e.media);
  }
  return out;
}

// ---------- Merging a slide's changes over the guide's section, and working out the changes from an edited section
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const ITEMISH = new Set(['columns', 'grid', 'carousel']);
const PLAIN = new Set(['text', 'split', 'media', 'image', 'statement']);
/** Whether a section can take another layout without its words and pictures being rearranged (which only the guide can do) */
export function canBecome(b: Block, kind: Block['kind']): boolean {
  if (kind === b.kind) return true;
  if (ITEMISH.has(b.kind) && ITEMISH.has(kind)) return !!(b.items || []).length || kind !== 'carousel';
  return PLAIN.has(b.kind) && PLAIN.has(kind);
}
/** A frame's look from the PDF, with any picture in it kept linked to the guide's (a picture only the PDF has is dropped) */
function linkLook(master: FrameLook | undefined, ov: FrameLook): FrameLook {
  const f = ov.fill;
  if (f && (f.type === 'image' || f.type === 'video')) {
    const mf = master?.fill;
    if (mf && (mf.type === 'image' || mf.type === 'video')) return { ...ov, fill: mf };
    const { fill: _f, ...rest } = ov; void _f; return rest;
  }
  return ov;
}
const put = <T extends object>(o: T, k: string, v: unknown) => { const r = o as Record<string, unknown>; if (v === null) delete r[k]; else if (v !== undefined) r[k] = v; };

/** The guide's section with the slide's changes over it. Changes that point at something the guide no longer has are
 *  ignored. Hidden frames, texts and pictures are left out, so the result is what the slide shows. */
export function mergeBlock(master: Block, ov?: BlockOv): Block {
  const b: Block = { ...master, hidden: false, draft: undefined };
  if (!ov) return b;
  for (const k of SECTION_KEYS) if (k in ov) put(b, k, ov[k]);
  if (b.kind !== master.kind && !canBecome(master, b.kind)) b.kind = master.kind;
  if (ov.styles) { const st = { ...(master.styles || {}) }; for (const [k, v] of Object.entries(ov.styles)) { if (v && Object.keys(v).length) st[k] = v; else delete st[k]; } b.styles = st; }
  for (const f of ov.hide || []) { if (f === 'eyebrow' || f === 'heading' || f === 'body') b[f] = undefined; else if (f.startsWith('x-')) b.extras = (b.extras || []).filter((x) => 'x-' + x.id !== f); }
  if (master.items) {
    let items = master.items.map((it) => {
      const io = ov.items?.[it.id]; if (!io) return it;
      const n: BlockItem = { ...it };
      for (const k of ITEM_KEYS) if (k in io) put(n, k, io[k]);
      if (io.look) n.look = linkLook(it.look, io.look);
      if (io.hidden) n.hidden = true;
      for (const f of io.hide || []) { if (f === 'label' || f === 'heading' || f === 'body') n[f] = undefined; else if (f === 'media') n.media = undefined; }
      if (io.els && it.els) n.els = it.els.map((e) => {
        const eo = io.els![e.id]; if (!eo) return e;
        const ne = { ...e };
        for (const k of EL_KEYS) if (k in eo) put(ne, k, eo[k]);
        if (eo.look) ne.look = linkLook(e.look, eo.look);
        if (eo.hidden) ne.hidden = true;
        return ne;
      });
      return n;
    });
    if (ov.itemOrder?.length) { const at = new Map(ov.itemOrder.map((id, i) => [id, i])); items = [...items].sort((x, y) => (at.get(x.id) ?? 1e6) - (at.get(y.id) ?? 1e6)); }
    b.items = items;
  }
  if (master.media && ov.media) b.media = master.media.map((m) => { const mo = ov.media![m.path]; return !mo ? m : { ...m, ...(mo.look ? { look: linkLook(m.look, mo.look) } : {}), ...(mo.hidden ? { path: '' } : {}) }; });
  return ov.words || ov.swaps ? ownContent(b, ov.words || {}, ov.swaps || {}) : b;
}
/** The slide's own words and pictures (Allow overrides) in place of the guide's, on the merged section */
function ownContent(b: Block, words: Record<string, string>, swaps: Record<string, string>): Block {
  const w = (k: string, v?: string) => (v && words[k] ? words[k] : v);
  const pic = <T extends { path: string } | undefined>(m: T): T => (m && m.path && swaps[m.path] ? { ...m, path: swaps[m.path] } : m);
  return { ...b, eyebrow: w('eyebrow', b.eyebrow), heading: w('heading', b.heading), body: w('body', b.body),
    extras: b.extras?.map((x) => (words['x-' + x.id] ? { ...x, text: words['x-' + x.id] } : x)),
    media: b.media?.map(pic),
    items: b.items?.map((it) => ({ ...it, label: w(it.id + '.label', it.label), heading: w(it.id + '.heading', it.heading), body: w(it.id + '.body', it.body), media: pic(it.media),
      els: it.els?.map((e) => ({ ...e, ...(e.text !== undefined && words[`${it.id}.${e.id}`] ? { text: words[`${it.id}.${e.id}`] } : {}), ...(e.media ? { media: pic(e.media) } : {}) })) })) };
}
/** With Allow overrides: the words and pictures an edit changes, kept as the slide's own (a text or picture put back
 *  to the guide's is no longer the slide's own) */
export function ownChanges(master: Block, now: Block, next: Block, prev?: BlockOv): Pick<BlockOv, 'words' | 'swaps'> {
  const words = { ...(prev?.words || {}) }, swaps = { ...(prev?.swaps || {}) };
  for (const k of textKeys(master)) {
    const m = masterText(master, k); if (m === undefined) continue;
    const a = masterText(now, k), b = masterText(next, k);
    if (b === undefined || b === a || !b.trim()) continue;
    if (b === m) delete words[k]; else words[k] = b;
  }
  const pics = (b: Block) => [...(b.media || []).map((m, k) => ['m' + k, m.path] as const),
    ...(b.items || []).flatMap((it) => [['i' + it.id, it.media?.path] as const, ...(it.els || []).map((e) => [`e${it.id}.${e.id}`, e.media?.path] as const)])];
  const was = new Map(pics(master)), cur = new Map(pics(now));
  for (const [k, p] of pics(next)) {
    const orig = was.get(k);
    if (!orig || !p || p === cur.get(k)) continue;
    if (p === orig) delete swaps[orig]; else swaps[orig] = p;
  }
  return { words, swaps };
}
/** The guide's own text for a text key, before the slide's words */
export function masterText(b: Block, key: string): string | undefined {
  if (key === 'eyebrow' || key === 'heading' || key === 'body') return b[key];
  if (key.startsWith('x-')) return b.extras?.find((x) => 'x-' + x.id === key)?.text;
  const [iid, f] = key.split('.'); const it = b.items?.find((x) => x.id === iid); if (!it) return undefined;
  if (it.els) return it.els.find((e) => e.id === f)?.text;
  return f === 'label' || f === 'heading' || f === 'body' ? it[f] : undefined;
}
/** What the slide shows: the merged section without hidden frames and elements. Hidden pictures keep their place in
 *  the list (with no file), so picture numbers stay the guide's. */
export function visibleBlock(b: Block): Block {
  return { ...b, items: b.items?.filter((i) => !i.hidden).map((i) => (i.els ? { ...i, els: i.els.filter((e) => !e.hidden) } : i)) };
}

/** The slide's changes, worked out from the section as edited in the PDF against the guide's. Only layout and
 *  formatting are kept: changes to words, pictures or which frames exist belong to the guide and are dropped, and a
 *  frame, text or picture that's missing from the edit is hidden in the PDF. */
export function diffBlock(master: Block, next: Block, prev?: BlockOv): BlockOv | undefined {
  const ov: BlockOv = {};
  const o = ov as Record<string, unknown>, m = master as unknown as Record<string, unknown>, n = next as unknown as Record<string, unknown>;
  for (const k of SECTION_KEYS) if (!same(m[k], n[k])) o[k] = n[k] === undefined ? null : n[k];
  if (ov.kind && !canBecome(master, ov.kind)) delete ov.kind;
  const keys = new Set([...Object.keys(master.styles || {}), ...Object.keys(next.styles || {})]);
  for (const k of keys) { const a = master.styles?.[k], b = next.styles?.[k]; if (!same(a && Object.keys(a).length ? a : undefined, b && Object.keys(b).length ? b : undefined)) (ov.styles ||= {})[k] = b || {}; }
  const hide = (['eyebrow', 'heading', 'body'] as const).filter((f) => master[f] && !next[f]) as string[];
  for (const x of master.extras || []) if (!(next.extras || []).some((y) => y.id === x.id)) hide.push('x-' + x.id);
  // Hidden texts stay hidden while the slide keeps hiding them (the edited section never has them to compare)
  for (const f of prev?.hide || []) if (!hide.includes(f)) hide.push(f);
  if (hide.length) ov.hide = hide;
  if (prev?.words && Object.keys(prev.words).length) ov.words = prev.words;
  if (prev?.swaps && Object.keys(prev.swaps).length) ov.swaps = prev.swaps;
  if (master.items) {
    const nextItems = next.items || [];
    for (const it of master.items) {
      const ni = nextItems.find((x) => x.id === it.id);
      const io: ItemOv = {};
      if (!ni) { if (!it.hidden) { io.hidden = true; ov.items = { ...(ov.items || {}), [it.id]: io }; } continue; }
      const a = it as unknown as Record<string, unknown>, b = ni as unknown as Record<string, unknown>;
      for (const k of ITEM_KEYS) if (!same(a[k], b[k])) (io as Record<string, unknown>)[k] = b[k] === undefined ? null : b[k];
      if (!same(it.look, ni.look)) io.look = ni.look || {};
      if (ni.hidden && !it.hidden) io.hidden = true;
      const ih = (['label', 'heading', 'body', 'media'] as const).filter((f) => !it.els && it[f] && !ni[f]) as string[];
      for (const f of prev?.items?.[it.id]?.hide || []) if (!ih.includes(f)) ih.push(f);
      if (ih.length) io.hide = ih;
      if (it.els) for (const e of it.els) {
        const ne = (ni.els || []).find((x) => x.id === e.id);
        const eo: ElOv = {};
        if (!ne) { if (!e.hidden) eo.hidden = true; }
        else {
          const ea = e as unknown as Record<string, unknown>, eb = ne as unknown as Record<string, unknown>;
          for (const k of EL_KEYS) if (!same(ea[k], eb[k])) (eo as Record<string, unknown>)[k] = eb[k] === undefined ? null : eb[k];
          if (!same(e.look, ne.look)) eo.look = ne.look || {};
          if (ne.hidden && !e.hidden) eo.hidden = true;
        }
        if (Object.keys(eo).length) io.els = { ...(io.els || {}), [e.id]: eo };
      }
      if (Object.keys(io).length) ov.items = { ...(ov.items || {}), [it.id]: io };
    }
    const order = nextItems.map((x) => x.id).filter((id) => master.items!.some((y) => y.id === id));
    const base = master.items.map((x) => x.id).filter((id) => order.includes(id));
    if (!same(order, base)) ov.itemOrder = order;
  }
  if (master.media) for (const [k, mm] of master.media.entries()) {
    if (!mm.path) continue;
    const nm = (next.media || [])[k];
    const mo: MediaOv = {};
    if (!nm || !nm.path) mo.hidden = true;
    else if (!same(mm.look, nm.look)) mo.look = nm.look || {};
    if (prev?.media?.[mm.path]?.hidden) mo.hidden = true;
    if (Object.keys(mo).length) ov.media = { ...(ov.media || {}), [mm.path]: mo };
  }
  return Object.keys(ov).length ? ov : undefined;
}

/** A change made in the PDF, for the list of them in the inspector: what it is, where, and how to put it back */
export type OvEntry = { id: string; group: string; label: string; scope: { item?: string; el?: string; text?: string }; drop: (ov: BlockOv) => BlockOv };
const SECTION_LABEL: Partial<Record<SectionKey, string>> = {
  kind: 'Layout', layout: 'Layout', cols: 'Columns', side: 'Image side', textAlign: 'Text beside the image', box: 'Frame style', flow: 'Auto layout', gridCols: 'Grid columns',
  rowH: 'Row height', gap: 'Gap', gapX: 'Gap between frames', gapY: 'Gap between rows', pad: 'Padding in frames', boxAlign: 'Alignment in frames', boxGap: 'Gap inside frames',
  boxBg: 'Frame fill', order: 'Order of parts', variant: 'Carousel slides', ratio: 'Shape', full: 'Width', headSize: 'Headline size', bodySize: 'Text size', bodyCols: 'Text columns',
  align: 'Alignment', bg: 'Fill', ink: 'Text colour', gapBefore: 'Space between parts', aside: 'Headline beside', swatchStyle: 'Colour style', groups: 'Grouped texts'
};
const ITEM_LABEL: Record<string, string> = { w: 'Width', h: 'Height', align: 'Alignment', gap: 'Gap', pad: 'Padding', box: 'Style', look: 'Fill, stroke and shape', hidden: 'Left out of the PDF' };
const FIELD: Record<string, string> = { eyebrow: 'Label', heading: 'Headline', body: 'Text', label: 'Label', media: 'Picture' };
const strip = <T extends object>(o: T, k: string): T => { const c = { ...o } as Record<string, unknown>; delete c[k]; return c as T; };
const clean = (ov: BlockOv): BlockOv => {
  const c: BlockOv = { ...ov };
  if (c.items) { const it = Object.fromEntries(Object.entries(c.items).map(([k, v]) => [k, v.els && !Object.keys(v.els).length ? strip(v, 'els') : v]).filter(([, v]) => Object.keys(v as object).length)); if (Object.keys(it).length) c.items = it; else delete c.items; }
  for (const k of ['styles', 'media', 'words', 'swaps'] as const) if (c[k] && !Object.keys(c[k]!).length) delete c[k];
  if (c.hide && !c.hide.length) delete c.hide;
  return c;
};
/** Every change on a slide, readable, each with a way to drop it */
export function ovEntries(ov: BlockOv | undefined, master: Block): OvEntry[] {
  if (!ov) return [];
  const out: OvEntry[] = [];
  const itemName = (id: string) => { const i = (master.items || []).findIndex((x) => x.id === id); const it = master.items?.[i]; return `Frame ${i + 1}${ownName(it?.name) ? ` (${ownName(it?.name)})` : ''}`; };
  const textName = (k: string) => { if (k.includes('.')) { const [iid, f] = k.split('.'); const it = master.items?.find((x) => x.id === iid); const e = it?.els?.find((x) => x.id === f); return `${itemName(iid)} · ${FIELD[e?.kind || f] || (e?.kind ? e.kind[0].toUpperCase() + e.kind.slice(1) : 'Text')}`; } return k.startsWith('x-') ? 'Added text' : FIELD[k] || k; };
  // Changes the guide's section can no longer take (a layout it can't become, texts it no longer has) are left out: they're ignored when it's drawn
  const texts = new Set(textKeys(master));
  for (const k of SECTION_KEYS) if (k in ov && !(k === 'kind' && ov.kind && !canBecome(master, ov.kind))) out.push({ id: k, group: 'Section', label: SECTION_LABEL[k] || k, scope: {}, drop: (o) => clean(strip(o, k)) });
  if (ov.itemOrder) out.push({ id: 'itemOrder', group: 'Section', label: 'Order of frames', scope: {}, drop: (o) => clean(strip(o, 'itemOrder')) });
  for (const f of ov.hide || []) if (texts.has(f)) out.push({ id: 'hide:' + f, group: 'Section', label: `${textName(f)} left out of the PDF`, scope: { text: f }, drop: (o) => clean({ ...o, hide: (o.hide || []).filter((x) => x !== f) }) });
  for (const k of Object.keys(ov.styles || {})) if (texts.has(k)) out.push({ id: 'st:' + k, group: k.includes('.') ? itemName(k.split('.')[0]) : 'Text', label: `${textName(k)}: text style`, scope: k.includes('.') ? { item: k.split('.')[0], text: k } : { text: k },
    drop: (o) => clean({ ...o, styles: strip(o.styles || {}, k) }) });
  for (const [id, io] of Object.entries(ov.items || {})) {
    if (!master.items?.some((x) => x.id === id)) continue;
    const g = itemName(id);
    const dropItem = (f: (i: ItemOv) => ItemOv) => (o: BlockOv) => clean({ ...o, items: { ...(o.items || {}), [id]: f((o.items || {})[id] || {}) } });
    for (const k of [...ITEM_KEYS, 'look', 'hidden'] as const) if (k in io) out.push({ id: `it:${id}:${k}`, group: g, label: ITEM_LABEL[k], scope: { item: id }, drop: dropItem((i) => strip(i, k)) });
    for (const f of io.hide || []) out.push({ id: `it:${id}:hide:${f}`, group: g, label: `${FIELD[f] || f} left out of the PDF`, scope: { item: id, text: `${id}.${f}` }, drop: dropItem((i) => ({ ...i, hide: (i.hide || []).filter((x) => x !== f) })) });
    for (const [eid, eo] of Object.entries(io.els || {})) {
      const e = master.items?.find((x) => x.id === id)?.els?.find((x) => x.id === eid); if (!e) continue;
      const nm = ownName(e.name) || (e.kind === 'frame' ? 'Frame inside' : e.kind[0].toUpperCase() + e.kind.slice(1));
      for (const k of Object.keys(eo)) out.push({ id: `el:${id}:${eid}:${k}`, group: g, label: `${nm}: ${k === 'hidden' ? 'left out of the PDF' : k === 'look' ? 'fill, stroke and shape' : k}`, scope: { item: id, el: `${id}.${eid}` },
        drop: dropItem((i) => ({ ...i, els: { ...(i.els || {}), [eid]: strip((i.els || {})[eid] || {}, k) } })) });
    }
  }
  for (const k of Object.keys(ov.words || {})) if (masterText(master, k) !== undefined) out.push({ id: 'w:' + k, group: k.includes('.') ? itemName(k.split('.')[0]) : 'Text', label: `${textName(k)}: words`,
    scope: k.includes('.') ? { item: k.split('.')[0], text: k } : { text: k }, drop: (o) => clean({ ...o, words: strip(o.words || {}, k) }) });
  for (const p of Object.keys(ov.swaps || {})) out.push({ id: 'sw:' + p, group: 'Pictures', label: 'Picture replaced', scope: {}, drop: (o) => clean({ ...o, swaps: strip(o.swaps || {}, p) }) });
  for (const [p, mo] of Object.entries(ov.media || {})) {
    const k = (master.media || []).findIndex((x) => x.path === p); if (k < 0) continue;
    for (const key of Object.keys(mo)) out.push({ id: `md:${p}:${key}`, group: `Picture ${k + 1}`, label: key === 'hidden' ? 'Left out of the PDF' : 'Fit, crop and frame', scope: { el: 'img:' + k },
      drop: (o) => clean({ ...o, media: { ...(o.media || {}), [p]: strip((o.media || {})[p] || {}, key) } }) });
  }
  return out;
}
/** A slide's changes, tidied: empty groups dropped, and nothing left means no changes */
export const tidyOv = (ov: BlockOv | undefined) => { if (!ov) return undefined; const c = clean(ov); return Object.keys(c).length ? c : undefined; };

/** Which section texts sit in the header above the hang line: the label and headline, and the introduction of a section
 *  whose body is frames, cards or swatches. A statement is all one piece and hangs as a whole. */
export function headerParts(b: Block): { eyebrow: boolean; heading: boolean; body: boolean } {
  if (b.kind === 'statement') return { eyebrow: false, heading: false, body: false };
  const intro = ITEMISH.has(b.kind) || b.kind === 'swatches' || !!b.aside;
  return { eyebrow: !!b.eyebrow, heading: !!b.heading, body: intro && !!b.body };
}
/** The section's body: what hangs from the hang line, without the parts that sit in the header */
export function bodyBlock(b: Block): Block {
  const h = headerParts(b);
  return { ...b, aside: undefined, eyebrow: h.eyebrow ? undefined : b.eyebrow, heading: h.heading ? undefined : b.heading, body: h.body ? undefined : b.body };
}

export const clampSpan = ([a, b]: Span, cols: number): Span => { const s = Math.max(1, Math.min(cols, Math.round(a))); return [s, Math.max(s, Math.min(cols, Math.round(b)))]; };
/** A span drawn for 12 columns, on a grid with another number of columns */
const scale12 = ([a, b]: Span, cols: number): Span => { const s = Math.max(1, Math.min(cols, Math.round(((a - 1) * cols) / 12) + 1)); return [s, Math.max(s, Math.min(cols, Math.round((b * cols) / 12)))]; };

export type SlideRef = { kind: 'title' } | { kind: 'divider'; chapter: string; n: number } | { kind: 'section'; chapter: string; block: string };
const LOOK_KEYS: (keyof Look)[] = ['bg', 'ink', 'align', 'valign', 'logo', 'header', 'pageNumber', 'image', 'fit', 'focus', 'dim', 'gradient'];
/** A slide, worked out: its look (kind, then section, then its own changes), the header and body columns, the hang
 *  line, and whether the section's picture bleeds */
/** How a section sits on a slide on the new grid, as the layout library's PDF pages show it:
 *  hang: the header from the top margin, the body from the hang line to the bottom margin (frames, images, grids)
 *  base: text frames standing on the bottom margin, five rows tall
 *  aside: the words in a narrow column on the left, the rest beside them, both from the top margin to the bottom one
 *  centre: a headline, text or statement, centred down the slide
 *  top: one picture filling the slide from the top edge, its caption under it
 *  run: a carousel of pictures running off the slide's right edge
 *  The first grid's slides are all 'hang', with the header standing on the hang line. */
export type SlideMode = 'hang' | 'base' | 'aside' | 'centre' | 'top' | 'run';
export type Spec = { look: Look; head: Span; body: Span; hangY: number;
  /** On the new grid: where the header and content frames sit, and the header's auto layout */ headArea?: Area; bodyArea?: Area; headLayout: HeadLayout; bleed: boolean; canBleed: boolean; pick: number; mediaFit?: Fit; mediaFocus: [number, number]; mode: SlideMode; v2: boolean };
/** The mode for a section on the new grid */
export function sectionMode(b: Block): SlideMode {
  if (b.aside && ['text', 'media', 'image', 'columns', 'grid', 'swatches'].includes(b.kind)) return 'aside';
  if (b.kind === 'text' || b.kind === 'divider' || b.kind === 'statement') return 'centre';
  if (b.kind === 'image' && !b.heading && !b.eyebrow && (b.media || []).filter((m) => m.path).length === 1) return 'top';
  if (b.kind === 'carousel' && b.variant === 'images') return 'run';
  // Frames of words only (no pictures, and no picture frames waiting for one) stand on the bottom margin
  if (b.kind === 'columns' && (b.items || []).length && !blockImages(b).length && (b.items || []).every((i) => !i.media && !i.els?.some((e) => e.kind === 'image' || e.kind === 'frame'))) return 'base';
  return 'hang';
}
/** Top and height of a run of rows (counting from 1), in slide pixels, on a grid with rows */
export function rowBox(cfg: PdfSettings, [a, b]: Span) {
  const m = cfg.margins, g = cfg.grid.gutter, n = cfg.grid.rows || 11;
  const rowH = (SLIDE_H - m.top - m.bottom - g * (n - 1)) / n;
  return { top: m.top + (a - 1) * (rowH + g), height: (b - a + 1) * rowH + (b - a) * g, rowH };
}
export function slideSpec(cfg: PdfSettings, id: string, kind: SlideRef['kind'], b?: Block): Spec {
  const ov = cfg.slides[id] || {};
  const base: Look = kind === 'title' ? cfg.title : kind === 'divider' ? cfg.divider : cfg.section;
  const canBleed = kind === 'section' && !!b && (b.kind === 'image' || b.kind === 'split' || (b.kind === 'media' && (b.media || []).filter((m) => m.path).length === 1)) && blockImages(b).length > 0;
  const bleed = canBleed && !!ov.bleed;
  // A statement on a colour or a picture takes it as the slide's background; a full-bleed picture takes white words
  const byBlock: Partial<Look> = kind === 'section' && b?.kind === 'statement' && (b.bg || b.backdrop)
    ? { ...(b.bg && HEX6.test(b.bg) ? { bg: b.bg, ink: b.ink && HEX6.test(b.ink) ? b.ink : inkOn(b.bg) } : {}), ...(b.backdrop?.path ? { image: b.backdrop.path, ink: b.ink && HEX6.test(b.ink) ? b.ink : '#ffffff' } : {}) }
    : bleed && b?.kind !== 'split' ? { ink: '#ffffff', header: false } : {};
  const own = Object.fromEntries(LOOK_KEYS.filter((k) => ov[k] !== undefined).map((k) => [k, ov[k]])) as Partial<Look>;
  const look: Look = { ...base, ...byBlock, ...own };
  const cols = cfg.grid.cols;
  const centred = look.align === 'centre';
  const v2 = cfg.v === 2;
  const mode: SlideMode = v2 && kind === 'section' && b && !bleed ? sectionMode(b) : 'hang';
  // The layout library's columns, drawn for 22 and kept in proportion on another number
  const c22 = (x: number) => Math.max(1, Math.min(cols, Math.round((x * cols) / 22)));
  const head0: Span = !v2 || kind !== 'section' ? (kind === 'section' ? scale12(centred ? [2, 11] : [1, 8], cols) : scale12(centred ? [2, 11] : [1, 10], cols))
    : mode === 'aside' ? [1, c22(5)] : b?.kind === 'statement' ? [1, c22(13)] : centred ? [c22(4), c22(19)] : [1, c22(16)];
  const body0: Span = kind !== 'section' ? scale12(centred ? [3, 10] : [1, 7], cols) : mode === 'aside' ? [Math.min(cols, c22(7) + 1), cols] : [1, cols];
  const head = ov.head ? clampSpan(ov.head, cols) : head0, body = ov.body ? clampSpan(ov.body, cols) : body0;
  // On the new grid the header and content are frames placed on the grid's columns and rows. Each kind of section
  // starts where the layout library puts it; the slide can move or resize either, and they snap to the grid.
  let headArea: Area | undefined, bodyArea: Area | undefined;
  if (v2 && kind === 'section' && ['hang', 'base', 'aside', 'centre'].includes(mode)) {
    const R = cfg.grid.rows || 11, top = Math.max(1, Math.round((3 * R) / 11));
    const d = mode === 'aside' ? { head: { c: head, r: [1, R] }, body: { c: body, r: [1, R] } }
      : mode === 'base' ? { head: { c: head, r: [1, Math.max(1, R - 5)] }, body: { c: body, r: [Math.max(1, R - 4), R] } }
      : mode === 'centre' ? { body: { c: head, r: [1, R] } }
      : { head: { c: head, r: [1, top] }, body: { c: body, r: [Math.min(R, top + 1), R] } };
    const fit = (a?: Area): Area | undefined => (a ? { c: clampSpan(a.c, cols), r: clampSpan(a.r, R) } : undefined);
    headArea = mode === 'centre' ? undefined : fit(ov.place?.head || (d.head as Area | undefined));
    bodyArea = fit(ov.place?.body || (d.body as Area));
  }
  const headLayout: HeadLayout = { ...(mode === 'centre' ? { y: 'center' as const } : {}), ...(ov.headLayout || {}) };
  return { look, head, body, hangY: kind === 'divider' ? cfg.hang.divider : cfg.hang.content, headArea, bodyArea, headLayout, bleed, canBleed, pick: ov.pick || 0, mediaFit: ov.mediaFit, mediaFocus: ov.mediaFocus || [50, 50], mode, v2 };
}
/** The slide pixels a grid area covers */
export function areaBox(cfg: PdfSettings, a: Area) {
  const x = spanBox(cfg, a.c), y = rowBox(cfg, a.r);
  return { left: x.left, width: x.width, top: y.top, height: y.height };
}
/** The grid cell (column, row) nearest a point on the slide, for snapping */
export function cellAt(cfg: PdfSettings, x: number, y: number, edge: 'start' | 'end'): [number, number] {
  const cols = cfg.grid.cols, rows = cfg.grid.rows || 11;
  const near = (n: number, dist: (i: number) => number) => { let best = 1; for (let i = 2; i <= n; i++) if (Math.abs(dist(i)) < Math.abs(dist(best))) best = i; return best; };
  const c = near(cols, (i) => { const b = spanBox(cfg, [i, i]); return (edge === 'start' ? b.left : b.left + b.width) - x; });
  const r = near(rows, (i) => { const b = rowBox(cfg, [i, i]); return (edge === 'start' ? b.top : b.top + b.height) - y; });
  return [c, r];
}

/** Left edge and width of a run of columns, in slide pixels */
export function spanBox(cfg: PdfSettings, [a, b]: Span) {
  const m = cfg.margins, g = cfg.grid.gutter, n = cfg.grid.cols;
  const colW = (SLIDE_W - m.left - m.right - g * (n - 1)) / n;
  return { left: m.left + (a - 1) * (colW + g), width: (b - a + 1) * colW + (b - a) * g, colW };
}

// ---------- Logos
/** A logo file from the kit: its path, a name, a signed address, and whether it's artwork for dark backgrounds */
export type KitLogo = { key: string; name: string; url: string; light: boolean };
/** The logo for a slide: the slide's own choice, else the document's choice for the background (light artwork on
 *  dark slides), else the kit's first suitable file */
export function logoFor(logos: KitLogo[], cfg: PdfSettings, ink: string, own?: string): KitLogo | undefined {
  if (own) { const l = logos.find((x) => x.key === own); if (l) return l; }
  const dark = isLightInk(ink);
  const want = dark ? cfg.logo.light : cfg.logo.main;
  return logos.find((x) => x.key === want) || (dark ? logos.find((x) => x.light) : logos.find((x) => !x.light)) || logos.find((x) => x.key === cfg.logo.main) || logos[0];
}

/** The section's own texts, for the inspector and the stale-change check */
export const textKeys = (b: Block) => [...(['eyebrow', 'heading', 'body'] as const).filter((f) => b[f]), ...(b.extras || []).map((x) => 'x-' + x.id), ...(b.items || []).flatMap((it) => itemEls(it).map((e) => `${it.id}.${e.id}`))];

import type { TextStyle } from '@/lib/figma/blocks';

/** The platform's own typeface: used for text whose font the project doesn't have */
export const LP_FONT = "'KMR Waldenburg', 'Helvetica Neue', Arial, sans-serif";
export const LP_FONT_NAME = 'KMR Waldenburg';
/** A text style's typeface as CSS: the brand's for a role, the platform's own when none is uploaded for it */
export const fontCss = (role: string) => (role === 'lp' || role === LP_PICK ? LP_FONT : `var(--font-${role}, var(--font))`);
/** KMR Waldenburg picked for one text in the design panel. (A text's own 'lp' is older: what the Figma import set when
 *  the brand's typeface wasn't uploaded yet. It isn't a choice, so the text follows its text style's typeface.) */
export const LP_PICK = 'kmr';
/** A text's own typeface, if it has one: the import's stand-in doesn't count */
export const ownFont = (f?: string) => (f && f !== 'lp' ? f : undefined);

const rgba = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${Math.round(a) / 100})`; };

/** CSS for text styled in the editor. Sentence case has no CSS equivalent, so it's a class (lowercase, first letter up);
 *  lists, paragraph spacing and truncation are classes too. */
export function textProps(s?: TextStyle): { style?: React.CSSProperties; className: string } {
  if (!s) return { className: '' };
  const color = s.color && /^#[0-9a-f]{6}$/i.test(s.color) ? (s.alpha !== undefined && s.alpha < 100 ? rgba(s.color, s.alpha) : s.color) : s.color;
  const style: React.CSSProperties & Record<string, unknown> = {
    ...(s.size ? { fontSize: s.size } : {}), ...(s.weight ? { fontWeight: s.weight } : {}), ...(color ? { color } : {}),
    ...(ownFont(s.font) ? { fontFamily: fontCss(s.font!) } : {}),
    ...(s.tracking !== undefined ? { letterSpacing: `${s.tracking}em` } : {}),
    ...(s.leading ? { lineHeight: s.leading } : {}),
    ...(s.case === 'upper' ? { textTransform: 'uppercase' } : s.case === 'lower' || s.case === 'sentence' ? { textTransform: 'lowercase' } : s.case === 'title' ? { textTransform: 'capitalize' } : s.case === 'smallcaps' ? { fontVariantCaps: 'all-small-caps', textTransform: 'none' } : {}),
    ...(s.align ? { textAlign: s.align } : {}),
    ...(s.decoration ? { textDecoration: s.decoration === 'strike' ? 'line-through' : 'underline' } : {}),
    ...(s.wrap ? { textWrap: s.wrap } : {}),
    ...(s.opacity !== undefined && s.opacity < 100 ? { opacity: s.opacity / 100 } : {}),
    ...(s.paraGap !== undefined ? { '--pgap': `${s.paraGap}px` } : {}),
    ...(s.sw === 'hug' ? { width: 'max-content', maxWidth: '100%' } : s.w ? { width: s.w, maxWidth: '100%' } : {}), ...(s.h ? { height: s.h, overflow: 'hidden' } : {}),
    ...(s.trim ? { textBox: 'trim-both cap alphabetic' } : {})
  };
  const className = [s.case === 'sentence' ? 'tc-sentence' : '', s.ts ? `ts-${s.ts}` : '', s.list ? `tl-${s.list}` : '', s.paraGap !== undefined ? 'tl-pgap' : '', s.truncate ? 'tl-trunc' : '', s.sw === 'hug' ? 'tw-hug' : s.w ? 'tw-fixed' : 'tw-fill'].filter(Boolean).join(' ');
  return { style: Object.keys(style).length ? (style as React.CSSProperties) : undefined, className };
}

/** Below this width a section rebuilt from Figma is on a small screen, and its type starts to scale down */
const TYPE_FULL_AT = 720;

/** Text styled in Figma pixels, in a section rebuilt from Figma (dw, its design width). The type is set at its size,
 *  as in Figma and as the design panel says, whatever the width of the page: the section's frames scale with the page,
 *  its words don't. Only on a small screen does the type shrink, in proportion but never below 60% of its size, so the
 *  hierarchy holds on a phone. A text's fixed width is kept, as far as its frame allows. */
export function scaledTextProps(s: TextStyle | undefined, dw?: number): { style?: React.CSSProperties; className: string } {
  const t = textProps(s);
  if (!dw || !s || !t.style || !s.size) return t;
  const ref = Math.min(dw, TYPE_FULL_AT);
  const style: React.CSSProperties & Record<string, unknown> = { ...t.style, fontSize: `clamp(${Math.round(s.size * 0.6 * 10) / 10}px, calc(${s.size} * 100cqw / ${ref}), ${s.size}px)` };
  return { style: style as React.CSSProperties, className: t.className };
}

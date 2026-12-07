// What counts as text nobody has written yet: the stand-ins the guide editor and the studio's Figma template put in
// a new section, frame or card. Shared by the AI connector and the studio's "Guidelines to finish" list.

export const norm = (t: string) => t.toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().replace(/[.…:]+$/, '').trim();

/** Text the editor and the studio template insert as stand-ins (components/GuideEditor.tsx, components/SectionLayouts.tsx, lib/figma/template.ts) */
const DEFAULTS = new Set([
  // Section layouts and the editor's new sections, frames and cards
  'section headline', 'a short introduction to this section', 'a headline', 'a headline for this card', 'a sentence or two to go with it',
  'a sentence or two about this point', 'a large statement', 'a line to go under it', "a statement in the brand's voice", 'new section',
  'new subsection', 'write something',
  // The studio's Figma template
  'brand name', 'one line about the brand', 'colour name', 'family name', "where it's used", 'chapter title'
  // Not single words like "Headline", "Label", "Text" or "Title": the editor puts them in a new field, but they're also
  // real content (a type specimen, the parts of a layout), and calling real guidance "not written yet" is worse
].map(norm));

/** True when the text is a stand-in, not something the studio wrote: editor defaults, lorem ipsum, [bracketed] prompts, TBC. */
export function isPlaceholder(text: string | undefined | null): boolean {
  if (!text) return false;
  const t = norm(text);
  if (!t) return false;
  return DEFAULTS.has(t) || / goes here$/.test(t) || /lorem ipsum|dolor sit amet/.test(t) || /^\[[^\]]*\]$/.test(t) || /^(tbc|tbd|tk|xxx+|todo|to come|coming soon|placeholder)$/.test(t);
}


// Words in the guidelines are plain text with a little markup, so they read cleanly anywhere they go (Ask, the Claude
// skill, the text guidelines) and render the same in the editor, the portal and the PDF:
//  - <b>…</b> and <i>…</i> for bold and italic, the only tags recognised; anything else is literal text
//  - U+2028 (the line separator) for a soft return: a new line in the same paragraph (Figma's shift-return)
//  - "\n" between paragraphs; in text that keeps Figma's paragraph spacing, an empty line is a real empty line

export type Seg = { t: string; b?: boolean; i?: boolean };
const TAG = /<(\/?)([bi])>/g;
/** Soft returns: the line separator, and a plain newline inside text that has no paragraphs (a headline) */
export const SOFT = /\u2028|\r?\n/;

/** The words without their markup */
export const plainText = (t: string | undefined) => (t || '').replace(TAG, '').replace(/\u2028/g, '\n');

/** One line of text as runs of plain, bold and italic words. Unbalanced tags are forgiven. */
export function segments(line: string): Seg[] {
  const out: Seg[] = []; let b = 0, i = 0, last = 0;
  const push = (t: string) => { if (!t) return; const p = out[out.length - 1]; if (p && !!p.b === b > 0 && !!p.i === i > 0) p.t += t; else out.push({ t, ...(b > 0 ? { b: true } : {}), ...(i > 0 ? { i: true } : {}) }); };
  for (const m of line.matchAll(TAG)) {
    push(line.slice(last, m.index));
    const d = m[1] ? -1 : 1;
    if (m[2] === 'b') b = Math.max(0, b + d); else i = Math.max(0, i + d);
    last = m.index! + m[0].length;
  }
  push(line.slice(last));
  return out;
}

/** Runs of plain, bold and italic words written back as text with markup, tags opened and closed in order */
export function fromSegs(segs: Seg[]): string {
  let s = '', b = false, i = false;
  for (const g of segs) {
    if (!g.t) continue;
    const nb = !!g.b && /\S/.test(g.t), ni = !!g.i && /\S/.test(g.t);
    if (i && (!ni || nb !== b)) { s += '</i>'; i = false; }
    if (b && !nb) { s += '</b>'; b = false; }
    if (nb && !b) { s += '<b>'; b = true; }
    if (ni && !i) { s += '<i>'; i = true; }
    s += g.t;
  }
  if (i) s += '</i>';
  if (b) s += '</b>';
  // Spaces at the edge of a bold or italic run sit outside it
  return s.replace(/<(b|i)>(\s+)/g, '$2<$1>').replace(/(\s+)<\/(b|i)>/g, '</$2>$1');
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** One paragraph as HTML for the editor: bold, italic and soft returns */
export const lineHtml = (p: string) => p.split(SOFT).map((l) => segments(l).map((g) => { const t = esc(g.t); return g.b && g.i ? `<b><i>${t}</i></b>` : g.b ? `<b>${t}</b>` : g.i ? `<i>${t}</i>` : t; }).join('')).join('<br>');

/** Paragraphs of a text. Blank lines are spacing only in text that keeps Figma's paragraph spacing (keepBlank);
 *  otherwise every line is its own paragraph and blank lines between them are ignored. */
export function paragraphs(text: string, keepBlank: boolean): string[] {
  const ps = text.replace(/\r\n/g, '\n').split('\n');
  if (!keepBlank) return ps.filter((p) => p.trim());
  let a = 0, z = ps.length;
  while (a < z && !ps[a].trim()) a++;
  while (z > a && !ps[z - 1].trim()) z--;
  return ps.slice(a, z).map((p) => (p.trim() ? p : ''));
}

/** Text from what's typed in an editable element: paragraphs (p, div, li) joined by "\n", line breaks as soft returns,
 *  bold and italic (b, strong, i, em, or inline font weight and style, as browsers write them) kept as markup.
 *  Reads the DOM, not innerText, so CSS case changes never get saved into the words. */
export function fromDom(root: HTMLElement, multiline: boolean): string {
  const paras: Seg[][] = [[]];
  const BLOCK = /^(P|DIV|LI|H[1-6]|BLOCKQUOTE)$/;
  const cur = () => paras[paras.length - 1];
  const breakPara = () => { if (cur().length) paras.push([]); };
  const walk = (n: Node, b: boolean, i: boolean) => {
    if (n.nodeType === 3) { const t = (n.nodeValue || '').replace(/\u00a0/g, ' ').replace(/[\t\r]/g, ''); if (t) for (const [k, part] of t.split('\n').entries()) { if (k) cur().push({ t: '\u2028' }); if (part) cur().push({ t: part, b, i }); } return; }
    if (n.nodeType !== 1) return;
    const el = n as HTMLElement, tag = el.tagName;
    if (tag === 'BR') { cur().push({ t: '\u2028' }); return; }
    const fw = el.style?.fontWeight, fs = el.style?.fontStyle;
    const nb = tag === 'B' || tag === 'STRONG' || fw === 'bold' || fw === 'bolder' || Number(fw) >= 600 ? true : fw === 'normal' || (fw && Number(fw) < 600) ? false : b;
    const ni = tag === 'I' || tag === 'EM' || fs === 'italic' || fs === 'oblique' ? true : fs === 'normal' ? false : i;
    const block = BLOCK.test(tag) && el !== root;
    if (block) { if (multiline) breakPara(); else if (cur().length) cur().push({ t: '\u2028' }); }
    // An empty paragraph (only a placeholder line break) is an empty line
    if (block && multiline && !el.textContent?.trim()) { breakPara(); cur().push({ t: '' }); breakPara(); return; }
    el.childNodes.forEach((c) => walk(c, nb, ni));
    if (block && multiline) breakPara();
  };
  walk(root, false, false);
  const lines = paras.map((segs) => {
    // A trailing line break is the browser's placeholder, not a soft return
    while (segs.length && segs[segs.length - 1].t === '\u2028') segs.pop();
    const out: string[] = []; let run: Seg[] = [];
    for (const g of segs) { if (g.t === '\u2028') { out.push(fromSegs(run)); run = []; } else run.push(g); }
    out.push(fromSegs(run));
    return out.join('\u2028').replace(/ +/g, ' ').replace(/ ?\u2028 ?/g, '\u2028').trim();
  });
  // Drop the empty paragraphs the walk leaves at the edges; keep empty lines between paragraphs
  let a = 0, z = lines.length;
  while (a < z && !lines[a]) a++;
  while (z > a && !lines[z - 1]) z--;
  const kept = lines.slice(a, z);
  return multiline ? kept.join('\n') : kept.join('\u2028');
}

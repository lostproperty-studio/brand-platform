// ⌘Z in the editors: undo belongs to the editor unless you're in the middle of typing something. A text box you've
// clicked into but not changed, or a field in the design panel, hands ⌘Z to the editor's history instead of the
// browser's (which has nothing to undo there, so it looked as if undo had stopped working).

const seen = new WeakMap<HTMLElement, string>();
if (typeof document !== 'undefined') document.addEventListener('focusin', (e) => { const t = e.target as HTMLElement | null; if (t?.isContentEditable) seen.set(t, t.innerHTML); }, true);

export function editorOwnsUndo(t: HTMLElement) {
  if (t.isContentEditable) return seen.get(t) === t.innerHTML;
  if (t.tagName === 'TEXTAREA') return false;
  if (t.tagName === 'SELECT') return true;
  if (t.tagName === 'INPUT') { const type = (t as HTMLInputElement).type; return type !== 'text' && type !== 'search' && type !== 'email' && type !== 'url' || !!t.closest('.dp, .ly, .pd3-dp, .pd2-panel'); }
  return true;
}

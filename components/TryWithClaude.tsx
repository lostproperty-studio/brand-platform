'use client';
import { useEffect, useRef, useState } from 'react';
import { Loader2, Sparkles, Square, X } from 'lucide-react';

const I = { size: 14, strokeWidth: 1.75, 'aria-hidden': true } as const;
const BRIEFS = [
  'An Instagram post (1080 × 1350) announcing an evening event, with a headline, date and a call to action',
  'A website hero section (1440 × 800) with a headline, a short intro and a button',
  'A presentation title slide (1920 × 1080) for a quarterly update',
  'A one-page A4 letterhead with a short letter'
];

/** The page size the brief asks for (e.g. 1080 × 1350, or A4), so the preview can show the whole thing scaled down */
function sizeOf(brief: string) {
  const m = brief.match(/(\d{3,4})\s*[×x]\s*(\d{3,4})/);
  if (m) return { w: +m[1], h: +m[2] };
  if (/\bA4\b/i.test(brief)) return { w: 794, h: 1123 };
  return { w: 1440, h: 900 };
}

/** Split Claude's reply into the HTML and its notes */
function parse(text: string) {
  const m = text.match(/```html\s*([\s\S]*?)(```|$)/i);
  const html = m ? m[1] : '';
  const done = !!m && m[2] === '```';
  const notes = (text.split(/\n#*\s*NOTES\s*:?\s*\n/i)[1] || '').trim();
  return { html, done, notes };
}

// Try a package the way a client would: the studio's Claude makes something from that package alone, shown in a
// safe preview (no scripts), with a note of what it followed and what it had to guess. Studio only.
export function TryWithClaude({ projectId, source, title, onClose }: { projectId: string; source: string; title: string; onClose: () => void }) {
  const [brief, setBrief] = useState(BRIEFS[0]);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [fonts, setFonts] = useState('');
  const [err, setErr] = useState('');
  const [cut, setCut] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const [asked, setAsked] = useState(brief);
  const box = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(800);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setBoxW(el.clientWidth)); ro.observe(el); return () => ro.disconnect(); });
  async function go() {
    setBusy(true); setText(''); setErr(''); setCut(false); setAsked(brief);
    const ctl = new AbortController(); abort.current = ctl;
    try {
      const r = await fetch(`/api/projects/${projectId}/try`, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source, brief }) });
      if (!r.ok || !r.body) { setErr((await r.text().catch(() => '')) || 'That didn’t work. Try again.'); return; }
      const reader = r.body.getReader(); const dec = new TextDecoder(); let acc = '', head = true;
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        acc += dec.decode(value, { stream: true });
        if (head) { const nl = acc.indexOf('\n'); if (nl < 0) continue; try { const h = JSON.parse(acc.slice(0, nl)); setFonts(h.fontCss || ''); setCut(!!h.cut); } catch { /* no header */ } acc = acc.slice(nl + 1); head = false; }
        setText(acc);
      }
    } catch (e) { if ((e as Error).name !== 'AbortError') setErr('The connection dropped. Try again.'); }
    finally { setBusy(false); abort.current = null; }
  }
  const { html, done, notes } = parse(text);
  // Scripts never run: the frame is sandboxed. The brand's fonts go in first so the typefaces show.
  const doc = html ? `<!doctype html><html><head><meta charset="utf-8"><style>${fonts}</style></head><body style="margin:0">${html.replace(/<script[\s\S]*?<\/script>/gi, '')}</body></html>` : '';
  return <div className="rm2-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <aside className="rm2-pane wide tc" role="dialog" aria-modal="true" aria-label={`Try ${title} with Claude`}>
      <div className="rm2-pane-h"><strong>Try {title} with Claude</strong><button type="button" className="rm2-ic" onClick={onClose} aria-label="Close"><X {...I} /></button></div>
      <div className="rm2-pane-b">
        <p className="mute">Claude makes something using only {title}, as a client’s AI tool would with just this download. Use it to check the package is good enough before you show it to the client. It runs on Lost Property’s AI, never the client’s.</p>
        <label className="tc-l" htmlFor="tc-brief">What should Claude make?</label>
        <textarea id="tc-brief" className="in" rows={2} value={brief} onChange={(e) => setBrief(e.target.value)} />
        <div className="tc-chips">{BRIEFS.map((b) => <button key={b} type="button" className={'ak-chip' + (b === brief ? ' on' : '')} onClick={() => setBrief(b)}>{b.split(' (')[0].split(',')[0]}</button>)}</div>
        <div className="rm2-row">
          {busy ? <button type="button" className="btn" onClick={() => abort.current?.abort()}><Square size={11} strokeWidth={0} fill="currentColor" aria-hidden />Stop</button>
            : <button type="button" className="btn solid" onClick={go} disabled={brief.trim().length < 3}><Sparkles {...I} />{text ? 'Try again' : 'Make it'}</button>}
          {busy ? <span className="mute"><Loader2 {...I} className="spin" /> {html ? 'Writing the page…' : 'Reading the package and planning…'} This takes a minute or two.</span> : null}
        </div>
        {err ? <p className="rm2-msg" role="alert">{err}</p> : null}
        {cut ? <p className="mute">The package is very long, so Claude read the first part only.</p> : null}
        {doc ? <div className="tc-frame" ref={box} style={{ height: Math.round(sizeOf(asked).h * Math.min(1, boxW / sizeOf(asked).w)) }}><iframe title="What Claude made" sandbox="" srcDoc={done || !busy ? doc : undefined} style={{ width: sizeOf(asked).w, height: sizeOf(asked).h, transform: `scale(${Math.min(1, boxW / sizeOf(asked).w)})`, transformOrigin: '0 0' }} />{!done && busy ? <p className="mute tc-wait">The preview shows when the page is finished.</p> : null}</div> : null}
        {notes ? <div className="tc-notes"><strong>What Claude followed, and what it had to guess</strong><pre>{notes}</pre></div> : null}
        {!busy && text && !html ? <pre className="tc-raw">{text}</pre> : null}
      </div>
    </aside>
  </div>;
}

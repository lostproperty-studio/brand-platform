'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUp, X } from 'lucide-react';
import { AskMark } from '@/components/portal/AskAnswer';

// The Ask bar at the top of a home page: the question goes to Ask (the dock at the bottom of every page), which
// answers in place. Used by both portals' home pages.
// Until the client connects their AI account, the bar shows as off and opens a note pointing to Settings.
export function AskBar({ className = '', off, slug, canConnect }: { className?: string; off?: boolean; slug?: string; canConnect?: boolean }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(false);
  const [note, setNote] = useState(false);
  const ask = (e: React.FormEvent) => { e.preventDefault(); if (!q.trim()) return; window.dispatchEvent(new CustomEvent('lp-ask', { detail: q.trim() })); setQ(''); };
  if (off) return <>
    <button type="button" className={'h2-ask h2-ask-off' + (className ? ' ' + className : '')} onClick={() => setNote(true)} aria-haspopup="dialog">
      <AskMark state="rest" />
      <span className="h2-ask-ph">Connect your team’s Claude account to use Ask</span>
      <span className="h2-ask-go" aria-hidden><ArrowUp size={16} strokeWidth={1.75} /></span>
    </button>
    {note ? <AskOffNote slug={slug} canConnect={canConnect} onClose={() => setNote(false)} /> : null}
  </>;
  return <form className={'h2-ask' + (active ? ' on' : '') + (className ? ' ' + className : '')} onSubmit={ask}>
    <AskMark state={active ? 'scan' : 'rest'} />
    <label htmlFor="h2-q" className="sr">Ask or search</label>
    <input id="h2-q" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setActive(true)} onBlur={() => setActive(false)} placeholder="Ask about the brand, find a file, or describe what you need to make" autoComplete="off" />
    <button type="submit" aria-label="Ask" disabled={!q.trim()}><ArrowUp size={16} strokeWidth={1.75} aria-hidden /></button>
  </form>;
}

function AskOffNote({ slug, canConnect, onClose }: { slug?: string; canConnect?: boolean; onClose: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return <div className="plg-scrim" onClick={onClose}>
    <div className="plg-modal h2-ask-note" role="dialog" aria-modal="true" aria-labelledby="h2-ask-note-t" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="plg-x plg-close" onClick={onClose} aria-label="Close"><X size={14} strokeWidth={1.75} aria-hidden /></button>
      <AskMark state="rest" />
      <h3 id="h2-ask-note-t" className="plg-title">Connect Claude to use Ask</h3>
      <p className="mute plg-sub">Ask runs on your team’s own Claude account, so it answers from your brand and usage is billed to you.</p>
      <ul className="h2-ask-prov">
        <li><span>Claude</span><span className="mute">Available</span></li>
        <li><span>ChatGPT</span><span className="mute">Coming soon</span></li>
      </ul>
      {canConnect && slug
        ? <Link href={`/p/${slug}/settings#ai`} className="btn solid h2-ask-cta" onClick={onClose}>Go to Settings</Link>
        : <p className="mute plg-sub">Ask an admin on your team to connect it in Settings.</p>}
    </div>
  </div>;
}

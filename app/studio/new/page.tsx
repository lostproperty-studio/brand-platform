'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, ChevronDown, Figma, Image as ImageIcon, LayoutTemplate, Layers, Palette, Sparkles, Type, Wand2 } from 'lucide-react';
import { Review, type Item } from '@/components/Review';
import { FontManager } from '@/components/FontManager';
import { ProgressBar, useProgress, type Phase } from '@/components/Progress';
import { TIERS, type Tier } from '@/lib/playbook';

// New project, in three steps: paste the Figma file (the client's name and its pages are read from it), watch it
// being read (what's found shows as it's found, while you check the tier and add the typefaces), then build.
// The review questions can be answered here or later from the project's Review tab.

type Step = { title: string; desc: string; state: 'waiting' | 'running' | 'done' };
type Peek = { file: string; client: string; thumbnail: string | null; lastModified: string | null; pages: { id: string; name: string; frames: number }[]; guidelines: string | null; assets: string | null };
type Found = {
  file?: string; page?: string; template?: boolean; chapters?: { id: string; title: string; pages?: number }[]; fonts?: string[];
  named?: boolean; sections?: { chapter: string; pages: { id: string; name: string; known: boolean; thumb?: string | null }[] }[]; stats?: { frames: number; texts: number; assets: number };
  colours?: { hex: string; count: number; name?: string; role?: string }[]; type?: { font: string; size: number; count: number; sample?: string }[];
  assets?: { id: string; name: string; w: number; h: number; url?: string | null }[]; questions?: number;
  layouts?: { name: string; chapter: string; thumb?: string | null }[];
};
type Scan = { status: string; steps: Step[]; meta: Found; error?: string; figma_key: string };

const STEPS = [
  { title: 'Figma file', hint: 'Paste the link' },
  { title: 'Reading', hint: 'Finding the brand' },
  { title: 'Build', hint: 'Making the first draft' }
];
const SCAN_PHASES: Phase[] = [{ label: 'Opening the Figma file', expected: 6 }, { label: 'Reading the text', expected: 2 }, { label: 'Reading colours and type', expected: 2 }, { label: 'Exporting asset previews', expected: 20 }, { label: 'Claude is drafting rules and questions', expected: 140 }];
const CREATE_PHASES: Phase[] = [{ label: 'Building the kit and the repository', expected: 45 }, { label: 'Bringing in logos, fonts and colours', expected: 45 }];
const isFigma = (u: string) => /figma\.com\/(file|design|proto)\/[A-Za-z0-9]{10,}/.test(u);
const ago = (iso: string | null) => { if (!iso) return ''; const d = (Date.now() - new Date(iso).getTime()) / 86400e3; return d < 1 ? 'edited today' : d < 2 ? 'edited yesterday' : d < 30 ? `edited ${Math.round(d)} days ago` : `edited ${new Date(iso).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}`; };
/** How deep the guidelines go, suggested from how much is in the file */
const suggestTier = (f: Found): Tier | undefined => { const n = f.chapters?.length; if (!n) return undefined; const frames = f.stats?.frames || 0; return n >= 8 || frames > 140 ? 'comprehensive' : n >= 5 || frames > 50 ? 'standard' : 'essentials'; };
const family = (font: string) => font.replace(/\s+\d+$/, '').replace(/\s*\b(trial|test)\b\s*/gi, ' ').replace(/\s+/g, ' ').trim();

/** Something the scan found: shown in full as it's found, then folded into a one-line summary after a few seconds
 *  (or straight away if it was found before the page opened). Open again with a click. */
function Found({ label, icon, title, peek, children }: { label: string; icon: React.ReactNode; title: string; peek: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  const touched = useRef(false);
  useEffect(() => { const t = setTimeout(() => { if (!touched.current) setOpen(false); }, 6000); return () => clearTimeout(t); }, []);
  return (
    <section className={'nw-found nw-in' + (open ? ' open' : '')} aria-label={label}>
      <button type="button" className="nw-found-h" aria-expanded={open} onClick={() => { touched.current = true; setOpen(!open); }}>
        <span className="nw-found-i">{icon}</span><span className="nw-found-t">{title}</span>
        <span className="nw-found-p" aria-hidden>{peek}</span>
        <ChevronDown size={14} strokeWidth={2} aria-hidden className="nw-found-c" />
      </button>
      <div className="nw-found-b"><div>{children}</div></div>
    </section>
  );
}

export default function NewProject() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [figma, setFigma] = useState('');
  const [assetsUrl, setAssetsUrl] = useState('');
  const [otherAssets, setOtherAssets] = useState(false);
  const [peek, setPeek] = useState<Peek | null>(null);
  const [peeking, setPeeking] = useState(false);
  const [peekErr, setPeekErr] = useState('');
  const [client, setClient] = useState('');
  const [clientTyped, setClientTyped] = useState(false);
  const [line, setLine] = useState('');
  const [brief, setBrief] = useState('');
  const [more, setMore] = useState(false);
  const [tier, setTier] = useState<Tier | undefined>();
  const [project, setProject] = useState<{ id: string; slug: string; figma: string } | null>(null);
  const [scanId, setScanId] = useState<string | null>(null);
  const [scan, setScan] = useState<Scan | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [questions, setQuestions] = useState(false);
  const [busy, setBusy] = useState('');
  const [createPhase, setCreatePhase] = useState(-1);
  const [error, setError] = useState('');
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);

  // A first look at the file as soon as the link is pasted: its name (for the client's), cover and pages
  useEffect(() => {
    setPeekErr('');
    if (!isFigma(figma)) { setPeek(null); return; }
    const t = setTimeout(async () => {
      setPeeking(true);
      const r = await fetch('/api/figma/peek', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: figma }) }).catch(() => null);
      const j = r ? await r.json().catch(() => ({})) : {};
      setPeeking(false);
      if (!r?.ok) { setPeek(null); setPeekErr(j.error || 'Couldn’t open the file just now.'); return; }
      setPeek(j as Peek);
      if (!clientTyped && j.client) setClient(j.client);
    }, 450);
    return () => clearTimeout(t);
  }, [figma]); // eslint-disable-line react-hooks/exhaustive-deps

  const found: Found = scan?.meta || {};
  const suggested = suggestTier(found);
  const chosenTier = tier || suggested;
  const detected = useMemo(() => found.fonts?.length ? found.fonts : [...new Set((found.type || []).map((t) => family(t.font)))].filter(Boolean).slice(0, 3), [found.type, found.fonts]);
  const scanSteps = scan?.steps || [];
  const scanCurrent = scan ? Math.max(scanSteps.findIndex((x) => x.state === 'running'), scanSteps.filter((x) => x.state === 'done').length) : -1;
  const scanDone = scan?.status === 'done', scanFailed = scan?.status === 'failed';
  const scanProgress = useProgress(SCAN_PHASES, scanId ? Math.min(scanCurrent, SCAN_PHASES.length - 1) : -1, scanDone);
  const createProgress = useProgress(CREATE_PHASES, Math.min(createPhase, 1), createPhase >= 2);
  const ready = isFigma(figma) && (!assetsUrl.trim() || isFigma(assetsUrl)) && !!client.trim() && !peekErr;
  // The pink line along the top: how far through the whole thing
  const overall = step === 0 ? (isFigma(figma) ? 0.08 : 0) + (peek ? 0.12 : 0) + (client.trim() ? 0.05 : 0)
    : step === 1 ? 1 / 3 + scanProgress.value / 3 : 2 / 3 + createProgress.value / 3;

  async function startScan() {
    setError(''); setScan(null); setScanId(null);
    // The project is made once; scanning again reuses it instead of making a duplicate
    let p = project;
    if (!p) {
      setBusy('Setting up the project…');
      const r = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client: client.trim(), line: line.trim(), figmaUrl: figma }) });
      const j = await r.json(); if (!r.ok) { setError(j.error || 'Couldn’t create the project.'); setBusy(''); return; }
      p = { id: j.id, slug: j.slug, figma };
    }
    const patch = (body: unknown) => fetch(`/api/projects/${p!.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    // What the studio said about the brand goes to Claude with the scan, for a better first draft
    await patch({ line: line.trim(), content: { brief: brief.trim() || null } });
    const sr = await patch({ sources: { guidelines: figma, assets: assetsUrl.trim() || null } });
    if (!sr.ok) { setError((await sr.json().catch(() => ({}))).error || 'Couldn’t open one of the Figma links.'); setBusy(''); return; }
    setProject({ ...p, figma }); setStep(1); setBusy('');
    const s = await fetch(`/api/projects/${p.id}/scan`, { method: 'POST' }); const sj = await s.json();
    if (!s.ok) { setError(sj.error || 'The scan couldn’t start.'); return; }
    setScanId(sj.scanId);
  }

  useEffect(() => {
    if (!scanId) return;
    const tick = async () => {
      const r = await fetch(`/api/scans/${scanId}`); if (!r.ok) return;
      const j = await r.json(); setScan(j.scan);
      if (j.scan.status === 'done') { setItems(j.items); if (poll.current) clearInterval(poll.current); }
      if (j.scan.status === 'failed' && poll.current) clearInterval(poll.current);
    };
    tick(); poll.current = setInterval(tick, 1500);
    return () => { if (poll.current) clearInterval(poll.current); };
  }, [scanId]);

  async function create() {
    if (!project) return;
    setError(''); setStep(2);
    if (chosenTier) await fetch(`/api/projects/${project.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tier: chosenTier }) });
    setBusy('Building'); setCreatePhase(0);
    const k = await fetch(`/api/projects/${project.id}/kit?direct=1`, { method: 'POST' });
    if (!k.ok) { setError('The kit build failed: ' + (await k.text()).slice(0, 200)); setBusy(''); setCreatePhase(-1); return; }
    setCreatePhase(1);
    const g = await fetch(`/api/projects/${project.id}/guide`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ part: 'assets' }) });
    if (!g.ok) { setError('The kit is built, but the brand assets didn’t come in: ' + ((await g.json().catch(() => ({}))).error || g.status) + '. You can retry from the project’s Overview.'); setBusy(''); setCreatePhase(-1); return; }
    setCreatePhase(2);
    const answered = items.filter((i) => i.status !== 'open').length;
    router.push(`/studio/projects/${project.id}?tab=guidelines&import=1${answered ? '' : '&skipped=1'}`);
  }

  // What each step found, shown under it in the sidebar
  const sub = [peek ? peek.file : STEPS[0].hint, found.chapters ? `${found.chapters.length} chapters${found.colours ? ` · ${found.colours.length} colours` : ''}` : STEPS[1].hint, STEPS[2].hint];

  return (
    <div className="pj-shell nw">
      <aside className="pj-side" aria-label="New project">
        <div className="pj-bar"><Link href="/studio" className="pj-bp" aria-label="Brand Platform home"><img src="/lp-logo.svg" alt="" /><span className="bp-sub">Brand Platform</span></Link><Link className="btn ic pj-back" href="/studio"><ArrowLeft size={15} strokeWidth={1.75} aria-hidden />Projects</Link></div>
        <p className="pj-side-name" title={client}>{client.trim() || 'New project'}</p>
        <ol className="nw-steps" aria-label="Steps">
          {STEPS.map((s, i) => <li key={s.title} className={'nw-step' + (i === step ? ' on' : i < step ? ' done' : '')} aria-current={i === step ? 'step' : undefined}>
            <span className="nw-dot">{i < step ? <Check size={12} strokeWidth={2.5} aria-hidden /> : i + 1}</span>
            <span className="nw-step-t"><span>{s.title}</span><span className="nw-step-s">{sub[i]}</span></span>
          </li>)}
        </ol>
        <div className="nw-side-pg" aria-hidden><i style={{ width: `${Math.round(overall * 100)}%` }} /></div>
      </aside>
      <div className="pj-main">
        <header className="pj-head">
          <h1 className="pj-title"><span className="pj-title-c">New project</span><span className="pj-title-t">{STEPS[step].title}</span></h1>
          <div className="pj-acts"><span className="mute nw-of">Step {step + 1} of {STEPS.length}</span></div>
          <span className="nw-top-pg" aria-hidden><i style={{ width: `${Math.round(overall * 100)}%` }} /></span>
        </header>
        <div className={'nw-col' + (questions ? ' wide' : '')}>

          {step === 0 ? <>
            <div className="nw-hero"><Sparkles size={18} strokeWidth={1.75} aria-hidden className="nw-spark" /><h2>Start with the Figma file</h2><p className="mute">Paste the link to the brand’s guidelines file. The platform reads it, finds the chapters, colours, type and logos, and drafts the guidelines from it.</p></div>
            <label className="nw-link">
              <Figma size={18} strokeWidth={1.75} aria-hidden />
              <input autoFocus value={figma} onChange={(e) => setFigma(e.target.value.trim())} placeholder="https://www.figma.com/design/…" aria-label="Figma file link" spellCheck={false} />
              {peeking ? <span className="nw-pulse" aria-label="Opening the file" /> : peek ? <Check size={16} strokeWidth={2.25} className="nw-ok" aria-label="File found" /> : null}
            </label>
            {figma && !isFigma(figma) ? <p className="mute nw-note">That doesn’t look like a Figma file link yet.</p> : null}
            {peekErr ? <p className="nw-err">{peekErr}</p> : null}

            {peek ? <div className="nw-file nw-in">
              {peek.thumbnail ? <img className="nw-thumb" src={peek.thumbnail} alt="" /> : <span className="nw-thumb" />}
              <div className="nw-file-b">
                <p className="nw-file-n">{peek.file}</p>
                <p className="mute nw-file-m">{peek.pages.length} pages{peek.lastModified ? ` · ${ago(peek.lastModified)}` : ''}</p>
                <div className="nw-pages">{peek.pages.slice(0, 10).map((p) => { const tag = p.name === peek.guidelines ? 'Guidelines' : p.name === peek.assets ? 'Assets' : ''; return <span key={p.id} className={'nw-page' + (tag ? ' on' : '')}>{tag ? <i /> : null}{p.name}{tag ? <em>{tag}</em> : null}</span>; })}</div>
              </div>
            </div> : null}
            {peek && !peek.assets && !otherAssets ? <button type="button" className="nw-text-btn" onClick={() => setOtherAssets(true)}>No Assets page in this file. Are the logos and colours in another file?</button> : null}
            {otherAssets ? <div className="nw-field"><label htmlFor="fa">Brand assets file <span className="mute">(optional)</span></label><input id="fa" className="in" value={assetsUrl} onChange={(e) => setAssetsUrl(e.target.value.trim())} placeholder="Link to the file with the logos, colours and type" />{assetsUrl && !isFigma(assetsUrl) ? <p className="mute nw-note">That doesn’t look like a Figma file link yet.</p> : null}</div> : null}

            <div className="nw-field"><label htmlFor="c">Client {peek && !clientTyped && client ? <span className="nw-auto"><Wand2 size={12} strokeWidth={2} aria-hidden />From the file’s name</span> : null}</label>
              <input id="c" className="in nw-big" value={client} onChange={(e) => { setClient(e.target.value); setClientTyped(true); }} placeholder="e.g. Tileyard" /></div>
            <div className="nw-field"><label htmlFor="l">The brand in one line <span className="mute">(optional)</span></label>
              <input id="l" className="in" value={line} onChange={(e) => setLine(e.target.value)} placeholder="e.g. A creative campus for music and the arts in King’s Cross" /></div>
            <button type="button" className={'nw-more' + (more ? ' open' : '')} onClick={() => setMore(!more)} aria-expanded={more}><ChevronDown size={14} strokeWidth={2} aria-hidden />Tell Claude more for the first draft</button>
            {more ? <div className="nw-field nw-in"><textarea id="b" className="in nw-ta" rows={4} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="Who it’s for, the tone of voice, what the guidelines are for, anything the file doesn’t say" aria-label="Notes for the first draft" /></div> : null}
          </> : null}

          {step === 1 ? <>
            <div className="nw-hero"><Sparkles size={18} strokeWidth={1.75} aria-hidden className={'nw-spark' + (scanDone ? '' : ' live')} />
              <h2>{scanDone ? `Here’s what’s in ${found.file || 'the file'}` : scanFailed ? 'The scan stopped' : `Reading ${found.file || peek?.file || 'the file'}…`}</h2>
              <p className="mute">{scanDone ? 'Check the tier and add the typefaces, then build. The questions can wait for the Review tab.' : 'Everything found shows up here as it’s found. You can check the tier and add the typefaces while it reads.'}</p></div>
            <div className="nw-scan">
              <ProgressBar {...scanProgress} label={scanDone ? 'Read' : scanProgress.label} failed={scanFailed} />
              <ol className="nw-ticks">{(scanSteps.length ? scanSteps : SCAN_PHASES.map((p) => ({ title: p.label, desc: '', state: 'waiting' as const }))).map((s) => <li key={s.title} className={'nw-tick ' + s.state} title={s.desc}><span className="nw-tick-d">{s.state === 'done' ? <Check size={10} strokeWidth={3} aria-hidden /> : null}</span>{s.title}</li>)}</ol>
            </div>
            {scanFailed ? <div className="nw-card"><p>The scan stopped: {scan?.error}</p><button className="btn solid" onClick={startScan}>Read the file again</button> <span className="mute">Uses the same project; nothing is duplicated.</span></div> : null}

            {found.chapters ? <Found label="Chapters" icon={<Layers size={15} strokeWidth={1.75} />} title={`${found.chapters.length} chapters`}
              peek={found.chapters.slice(0, 3).map((c) => c.title).join(', ') + (found.chapters.length > 3 ? '…' : '')}>
              <p className="mute nw-found-m">{found.stats ? `${found.stats.frames} pages on “${found.page}”` : ''}</p>
              <ol className="nw-chaps">{found.chapters.map((c, i) => <li key={c.id} style={{ animationDelay: `${i * 60}ms` }}><span>{String(i + 1).padStart(2, '0')}</span>{c.title}{c.pages ? <em className="mute">{c.pages} {c.pages === 1 ? 'page' : 'pages'}</em> : null}</li>)}</ol>
            </Found> : null}
            {found.colours?.length ? <Found label="Colours" icon={<Palette size={15} strokeWidth={1.75} />} title={`${found.colours.length} colours`}
              peek={<span className="nw-mini-sw">{found.colours.slice(0, 8).map((c, i) => <i key={i} style={{ background: c.hex }} />)}</span>}>
              <div className="nw-sw">{found.colours.map((c, i) => <span key={c.hex + i} style={{ animationDelay: `${i * 50}ms` }} title={c.role}><i style={{ background: c.hex }} />{c.name && c.name !== c.hex ? <b>{c.name}</b> : null}{c.hex.toUpperCase()}</span>)}</div>
            </Found> : null}
            {found.type?.length ? <Found label="Type" icon={<Type size={15} strokeWidth={1.75} />} title={`${detected.length} ${detected.length === 1 ? 'typeface' : 'typefaces'}`} peek={detected.join(', ')}>
              <div className="nw-type">{detected.map((f) => { const sizes = [...new Set((found.type || []).filter((t) => family(t.font) === f).map((t) => Math.round(t.size)))].sort((a, b) => b - a); return <div key={f}><span className="nw-aa" style={{ fontFamily: `"${f}", var(--font)` }}>Aa</span><span><b>{f}</b>{sizes.length ? <span className="mute">{sizes.slice(0, 6).join(' · ')} px</span> : null}</span></div>; })}</div>
            </Found> : null}
            {found.assets?.length ? <Found label="Logos and assets" icon={<ImageIcon size={15} strokeWidth={1.75} />} title={`${found.stats?.assets || found.assets.length} logos and assets`}
              peek={<span className="nw-mini-th">{found.assets.slice(0, 4).map((a) => a.url ? <img key={a.id} src={a.url} alt="" /> : null)}</span>}>
              <div className="nw-assets">{found.assets.map((a, i) => <figure key={a.id} style={{ animationDelay: `${i * 60}ms` }}>{a.url ? <img src={a.url} alt="" /> : <span />}<figcaption title={a.name}>{a.name}</figcaption></figure>)}</div>
            </Found> : null}
            {found.sections?.length ? (() => { const all = found.sections.flatMap((x) => x.pages); const known = all.filter((x) => x.known).length; return <Found label="Section layouts" icon={<LayoutTemplate size={15} strokeWidth={1.75} />} title={found.named ? `${known} of ${all.length} pages matched to section layouts` : `${all.length} pages to rebuild as sections`}
              peek={<span className="nw-mini-th wide">{all.filter((x) => x.thumb).slice(0, 3).map((x) => <img key={x.id} src={x.thumb!} alt="" />)}</span>}>
              <p className="mute nw-found-m">{found.named ? <>Each page in a chapter column becomes a section in that chapter, laid out like the template layout it’s named after, with its pictures and frames brought in.{known < all.length ? ' Pages named for something else aren’t brought in: rename them to a layout from the layout library.' : ''}</> : 'Each page in a chapter column becomes a section in that chapter, rebuilt from what’s on it: its words, pictures and frames, with the page itself kept alongside for reference.'}</p>
              {found.sections.map((x) => <div key={x.chapter} className="nw-sec">
                <p className="nw-sec-h">{x.chapter}<span className="mute">{x.pages.length} {x.pages.length === 1 ? 'page' : 'pages'}</span></p>
                <div className="nw-sec-row">{x.pages.map((pg, i) => <figure key={pg.id} className={pg.known ? '' : 'off'} style={{ animationDelay: `${i * 50}ms` }}>{pg.thumb ? <img src={pg.thumb} alt="" /> : <span />}<figcaption title={pg.name}>{pg.known ? pg.name : `${pg.name} · not a layout`}</figcaption></figure>)}</div>
              </div>)}
            </Found>; })() : null}
            {!found.sections?.length && found.layouts?.length ? <Found label="Section layouts" icon={<LayoutTemplate size={15} strokeWidth={1.75} />} title={`${found.layouts.length} section layouts`}
              peek={<span className="nw-mini-th wide">{found.layouts.slice(0, 3).map((l, i) => l.thumb ? <img key={i} src={l.thumb} alt="" /> : null)}</span>}>
              <p className="mute nw-found-m">A typical page from each chapter. This file isn’t made from the studio template, so its pages are read as text and pictures rather than rebuilt layout by layout.</p>
              <div className="nw-layouts">{found.layouts.map((l, i) => <figure key={i} style={{ animationDelay: `${i * 70}ms` }}>{l.thumb ? <img src={l.thumb} alt="" /> : <span />}<figcaption><span>{l.name}</span><span className="mute">{l.chapter}</span></figcaption></figure>)}</div>
            </Found> : null}
            {scanId && !scanDone && !scanFailed && scanCurrent >= 4 ? <section className="nw-card nw-think nw-in" aria-live="polite"><Sparkles size={15} strokeWidth={1.75} aria-hidden /><span>Claude is reading the guidelines and drafting rules and questions{line || brief ? ', with what you told it about the brand' : ''}…</span></section> : null}
            {scanDone ? <section className="nw-card nw-in nw-q" aria-label="Questions">
              <p className="nw-card-h"><Sparkles size={15} strokeWidth={1.75} aria-hidden />{items.length} {items.length === 1 ? 'thing' : 'things'} for you to check</p>
              <p className="mute">Proposed rules, gaps and conflicts in the file. Open ones use the suggested answer until you change them.</p>
              <button type="button" className="btn" onClick={() => setQuestions(!questions)} aria-expanded={questions}>{questions ? 'Hide the questions' : 'Answer them now'}</button>
            </section> : null}
            {scanDone && questions && scan ? <Review initial={items} figmaKey={scan.figma_key} scanId={scanId!} /> : null}

            <section className="nw-card" aria-label="Guide tier">
              <p className="nw-card-h">How deep the guidelines go{suggested ? <span className="nw-auto"><Wand2 size={12} strokeWidth={2} aria-hidden />{tier && tier !== suggested ? 'Changed from the suggestion' : 'Suggested from the file'}</span> : null}</p>
              <div className="nw-tiers" role="radiogroup" aria-label="Guide tier">{TIERS.map((t) => <button key={t.id} type="button" role="radio" aria-checked={chosenTier === t.id} className={'nw-tier' + (chosenTier === t.id ? ' on' : '')} onClick={() => setTier(t.id)}><b>{t.label}</b><span className="mute">{t.blurb}</span></button>)}</div>
            </section>
            {project ? <section className="nw-card" aria-label="Typefaces">
              <p className="nw-card-h"><Type size={15} strokeWidth={1.75} aria-hidden />Typefaces</p>
              <p className="mute">Figma can’t hand over font files, so add them here or later. Trial files are fine for previews; you’ll be reminded to swap in licensed ones before publishing.</p>
              <FontManager projectId={project.id} detected={detected} />
            </section> : null}
          </> : null}

          {step === 2 ? <>
            <div className="nw-hero"><Sparkles size={18} strokeWidth={1.75} aria-hidden className="nw-spark live" /><h2>Building {client.trim()}’s first draft</h2><p className="mute">The kit repository, the logos, colours and type, and the online guidelines from the Figma file. The client portal stays in draft until you publish it.</p></div>
            <ProgressBar {...createProgress} label={createProgress.label || 'Finishing'} failed={!!error} />
            <div className="nw-sum">
              <span><b>{found.chapters?.length ?? '–'}</b>chapters</span><span><b>{found.colours?.length ?? '–'}</b>colours</span><span><b>{detected.length || '–'}</b>typefaces</span><span><b>{found.stats?.assets ?? '–'}</b>assets</span><span><b>{TIERS.find((t) => t.id === chosenTier)?.label || '–'}</b>tier</span>
            </div>
          </> : null}

          {busy && step === 0 ? <p className="mute">{busy}</p> : null}
          {error ? <p className="nw-err">{error}</p> : null}
          <div className="nw-nav">
            {step === 0 ? <Link className="btn" href="/studio">Cancel</Link> : step === 1 && scanFailed ? <button className="btn" onClick={() => setStep(0)}>Back</button> : <span />}
            {step === 0 ? <button className="btn pink nw-go" disabled={!ready || !!busy} onClick={startScan}><Sparkles size={15} strokeWidth={1.75} aria-hidden />Read the file</button> : null}
            {step === 1 ? <button className="btn pink nw-go" disabled={!scanDone || !!busy} onClick={create} title={scanDone ? undefined : 'Ready when the file has been read'}><Wand2 size={15} strokeWidth={1.75} aria-hidden />Build the first draft</button> : null}
            {step === 2 && error ? <button className="btn" onClick={() => { setStep(1); setError(''); }}>Back</button> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

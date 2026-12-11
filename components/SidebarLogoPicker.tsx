'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Upload } from 'lucide-react';

// Which logos the client portal's sidebar shows: the full logo when it's open, a small one when it's closed.
// Left automatic, the full logo is the main logo and the small one is the social avatar. The studio can pick a kit
// logo for either, or upload a file of its own (kept as 'up:<path>', see lib/portal/logo.ts).
type Logo = { path: string; url: string | null; name: string };
type Pick = { full?: string; mini?: string };

export function SidebarLogoPicker({ projectId, logos, full, mini, avatarUrl, autoFullUrl, ownFullUrl, ownMiniUrl }: { projectId: string; logos: Logo[]; full?: string; mini?: string; avatarUrl: string | null; autoFullUrl: string | null; ownFullUrl?: string | null; ownMiniUrl?: string | null }) {
  const router = useRouter();
  const [pick, setPick] = useState<Pick>({ full, mini });
  // The uploaded file for each, while it's the one chosen or until another upload replaces it
  const [own, setOwn] = useState<{ full?: { v: string; url: string }; mini?: { v: string; url: string } }>({
    ...(full?.startsWith('up:') && ownFullUrl ? { full: { v: full, url: ownFullUrl } } : {}),
    ...(mini?.startsWith('up:') && ownMiniUrl ? { mini: { v: mini, url: ownMiniUrl } } : {})
  });
  const [msg, setMsg] = useState('');
  const fileIn = useRef<HTMLInputElement>(null);
  const into = useRef<'full' | 'mini'>('mini');
  async function save(next: Pick) {
    setPick(next); setMsg('Saving…');
    const r = await fetch(`/api/projects/${projectId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: { sidebar: next } }) });
    setMsg(r.ok ? 'Saved. The portal shows it straight away.' : 'Couldn’t save that.'); if (r.ok) router.refresh();
  }
  async function upload(f: File) {
    const which = into.current;
    setMsg('Uploading…');
    const fd = new FormData(); fd.set('file', f);
    const r = await fetch(`/api/projects/${projectId}/guide/upload`, { method: 'POST', body: fd }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok || !j.path) { setMsg(j.error || 'The upload didn’t go through.'); return; }
    const v = 'up:' + j.path;
    setOwn((o) => ({ ...o, [which]: { v, url: j.url } }));
    await save({ ...pick, [which]: v });
  }
  const tile = (on: boolean, click: () => void, img: string | null, label: string, small = false) => <button type="button" className={'slp-tile' + (on ? ' on' : '') + (small ? ' sm' : '')} onClick={click} aria-pressed={on}>
    <span className="slp-art">{img ? <img src={img} alt="" /> : <span className="mute">None</span>}</span><span className="slp-l">{on ? <Check size={13} strokeWidth={2} aria-hidden /> : null}{label}</span></button>;
  const add = (which: 'full' | 'mini') => <button type="button" className={'slp-tile slp-up' + (which === 'mini' ? ' sm' : '')} onClick={() => { into.current = which; fileIn.current?.click(); }}>
    <span className="slp-art"><Upload size={18} strokeWidth={1.75} aria-hidden /></span><span className="slp-l">{own[which] ? 'Replace upload' : 'Upload'}</span></button>;
  const nice = (n: string) => n.replace(/\.(svg|png)$/i, '').replace(/[_-]+/g, ' ');
  const row = (which: 'full' | 'mini') => {
    const small = which === 'mini', mine = own[which];
    return <div className="slp-tiles">
      {tile(!pick[which], () => save({ ...pick, [which]: undefined }), small ? avatarUrl : autoFullUrl, small ? 'Social avatar' : 'Automatic', small)}
      {mine ? tile(pick[which] === mine.v, () => save({ ...pick, [which]: mine.v }), mine.url, 'Uploaded', small) : null}
      {logos.map((l) => tile(pick[which] === l.path, () => save({ ...pick, [which]: l.path }), l.url, nice(l.name), small))}
      {add(which)}
    </div>;
  };
  return <div className="slp">
    <input ref={fileIn} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} />
    <div className="slp-row"><p className="slp-h">Full logo <span className="mute">· when the sidebar is open</span></p>{row('full')}</div>
    <div className="slp-row"><p className="slp-h">Small logo <span className="mute">· when the sidebar is closed</span></p>{row('mini')}</div>
    {msg ? <p className="mute" role="status" style={{ margin: 0 }}>{msg}</p> : null}
  </div>;
}

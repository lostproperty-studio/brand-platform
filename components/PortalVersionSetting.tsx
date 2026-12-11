'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { portalName, type BetaAccess } from '@/lib/portalVersion';

// Which portal a client sees: the main portal, or the newer one (the beta) where the studio has given it to them.
// With the main portal, the studio can still try the newer one on this client in Staging. Only studio admins change
// it; switching back is instant. Stored as the project's beta access (lib/portalVersionServer.ts).
export function PortalVersionSetting({ projectId, slug, client, main, beta, access, admin }: { projectId: string; slug: string; client: string; main: number; beta: number | null; access: BetaAccess; admin: boolean }) {
  const router = useRouter();
  const [now, setNow] = useState(access);
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  async function set(a: BetaAccess) {
    if (a === now) return;
    if (a === 'client' && !confirm(`Switch ${client} to ${beta ? portalName(beta) : 'the new portal'}? Their team sees it the next time they open their portal.`)) return;
    if (now === 'client' && a !== 'client' && !confirm(`Switch ${client} back to ${portalName(main)}?`)) return;
    setBusy(true); setMsg('');
    const r = await fetch(`/api/projects/${projectId}/portal`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ access: a }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg(j.error || 'Couldn’t save.'); return; }
    setNow(a); router.refresh();
  }
  const onNew = !!beta && now === 'client';
  const pick = (n: number) => <button key={n} type="button" role="radio" aria-checked={(n === beta) === onNew} className={'seg-o' + ((n === beta) === onNew ? ' on' : '')} disabled={!admin || busy}
    onClick={() => set(n === beta ? 'client' : now === 'client' ? 'studio' : now)}>{portalName(n)}</button>;
  return <div className="ss-rows">
    <div className="ss-row"><div><p className="ss-name">{client} sees</p>
      <p className="ss-about">{onNew ? `${portalName(beta!)}, the new portal.` : `${portalName(main)}${beta ? '' : ', the latest portal'}.`}</p></div>
      {beta ? <div className="seg ss-seg-r" role="radiogroup" aria-label={`Portal ${client} sees`}>{[main, beta].map(pick)}</div> : <span className="ss-val">{portalName(main)}</span>}
    </div>
    {beta && !onNew ? <div className="ss-row"><div><p className="ss-name">Try {portalName(beta)} in Staging</p><p className="ss-about">For the studio only. {client} keeps {portalName(main)}.</p></div>
      <div className="seg ss-seg-r" role="radiogroup" aria-label={`Try ${portalName(beta)} in Staging`}>
        {(['off', 'studio'] as const).map((a) => <button key={a} type="button" role="radio" aria-checked={now === a} className={'seg-o' + (now === a ? ' on' : '')} disabled={!admin || busy} onClick={() => set(a)}>{a === 'off' ? 'Off' : 'On'}</button>)}
      </div></div> : null}
    {beta && now !== 'off' ? <div className="ss-row ss-col"><a className="btn" href={`/api/p/${slug}/staging?portal=beta`}>Open {portalName(beta)} in Staging</a></div> : null}
    {msg ? <p className="ss-about" role="alert">{msg}</p> : null}
  </div>;
}

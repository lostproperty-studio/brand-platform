'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// In the studio's Resources: whether this client sees Plug-ins (the brand panel in Canva, Figma, Office and Google).
// Off by default; the studio sees and sets them up either way.
export function PluginsSwitch({ projectId, on: initial }: { projectId: string; on: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [msg, setMsg] = useState('');
  async function flip() {
    const next = !on; setOn(next); setMsg('Saving…');
    const r = await fetch(`/api/projects/${projectId}/plugins-release`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on: next }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setOn(!next);
    setMsg(r.ok ? '' : j.error || 'Couldn’t save.');
    router.refresh();
  }
  return (
    <div className="card psw">
      <ul className="psw-list">
        <li>
          <label className="psw-row">
            <span><span className="psw-name">Show to the client</span><span className="mute psw-about">The brand panel for Canva, Figma, Office and Google, in their Resources.</span></span>
            <input type="checkbox" role="switch" className="psw-tog" checked={on} onChange={flip} aria-label="Show Plug-ins to the client" />
          </label>
        </li>
      </ul>
      {msg ? <span className="mute" role="status">{msg}</span> : null}
    </div>
  );
}

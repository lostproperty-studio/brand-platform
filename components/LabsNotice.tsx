'use client';
import { useState } from 'react';
import type { Block } from '@/lib/figma/blocks';
import { FEATURES } from '@/lib/featureStages';
import { unreleased, type LabsStages } from '@/lib/labs';
export type { LabsStages } from '@/lib/labs';

// Above the chapter in the guideline editor: what the client doesn't see yet, and a way to show it to them
export function LabsNotice({ projectId, blocks, labs }: { projectId: string; blocks: Block[]; labs: LabsStages }) {
  const [stages, setStages] = useState({ frames: labs.frames, textGroups: labs.textGroups });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const need = unreleased(blocks, stages);
  if (!need.length) return null;
  const names = need.map((k) => FEATURES[k].name).join(' and ');
  async function release() {
    setBusy(true); setErr('');
    for (const k of need) {
      const r = await fetch('/api/admin/features', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, feature: k, stage: 'live' }) });
      if (!r.ok) { setErr((await r.json().catch(() => ({}))).error || 'Couldn’t release it.'); setBusy(false); return; }
      setStages((s) => ({ ...s, [k]: 'live' }));
    }
    setBusy(false);
  }
  return <div className="lb-note" role="status">
    <p><strong>{labs.client} sees this chapter differently.</strong> It uses {names}, still in Labs for {labs.client}, so the portal shows these sections without it.</p>
    {labs.admin ? <button type="button" className="btn solid" disabled={busy} onClick={release}>{busy ? 'Releasing…' : `Show it to ${labs.client}`}</button> : <p className="mute">An admin can release it in Admin settings → Releases.</p>}
    {err ? <p className="mute">{err}</p> : null}
  </div>;
}

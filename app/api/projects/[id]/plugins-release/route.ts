import { NextResponse } from 'next/server';
import { z } from 'zod';
import { adminClient, requireStaff } from '@/lib/supabase/server';
import { teamGate } from '@/lib/studioTeam';

export const runtime = 'nodejs';

// The studio turns Plug-ins on or off for one client, from the studio's Resources. On is the 'live' stage; off goes
// back to 'studio' (the studio still sees and sets it up, marked Labs). Same setting as Admin settings → Releases.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const st = await requireStaff(); if (st instanceof Response) return st;
  const { id } = await params;
  { const gate = await teamGate(id, st, 'editor', 'plugins'); if (gate) return gate; }
  const b = z.object({ on: z.boolean() }).safeParse(await req.json().catch(() => ({})));
  if (!b.success) return NextResponse.json({ error: 'Bad request.' }, { status: 400 });
  const { error } = await adminClient().from('project_features').upsert({ project_id: id, feature: 'plugins', stage: b.data.on ? 'live' : 'studio', updated_at: new Date().toISOString(), updated_by: st.user.id });
  if (error) return NextResponse.json({ error: 'Couldn’t save: ' + error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

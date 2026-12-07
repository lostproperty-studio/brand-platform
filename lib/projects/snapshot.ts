import { isSubmitted, readMotion } from '@/lib/motion/model';
import { readVoice } from '@/lib/voice';
import { readKnowledge } from '@/lib/voiceKnowledge';
import { readProfile } from '@/lib/designProfile';
import { SETTING_INFO, showSetting, type SettingKey } from '@/lib/designProfileInfo';
import { readShowcase } from '@/lib/showcase';
import { readForm } from '@/lib/brandForm';
import { adminClient } from '@/lib/supabase/server';
import { BUILDER_KINDS, builderOn } from '@/lib/portal/packages';
import type { Snapshot } from '@/lib/ai/project';
import { chapterText, normaliseGuide, type Guide } from '@/lib/portal/guide';

/** The published view of a project: what clients, the chat and the connector are allowed to see. */
type PartRow = { key: string; title: string; status: string; visible: boolean; deliverable_files?: unknown };
/** What's been delivered: parts with files in them are ready (publishing is the sign-off, the brief's status no
 *  longer holds them back); parts with nothing in them aren't listed, so nothing shows as "not available yet".
 *  Tokens, guidelines as text and templates are listed only once the studio has switched them on in Resources. */
function delivered(parts: PartRow[] | null, content: unknown) {
  const n = (d: PartRow) => (d.deliverable_files as { count: number }[] | null)?.[0]?.count || 0;
  return (parts || []).filter((d) => d.visible && n(d) > 0 && (!(BUILDER_KINDS as readonly string[]).includes(d.key) || builderOn(content, d.key))).map((d) => ({ title: d.title, status: d.status === 'not_in_scope' ? 'not_in_scope' : 'ready' }));
}

export async function publishedSnapshot(projectId: string): Promise<Snapshot | null> {
  const sb = adminClient();
  const [{ data }, { data: p }] = await Promise.all([
    sb.from('project_versions').select('snapshot').eq('project_id', projectId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    sb.from('projects').select('content').eq('id', projectId).maybeSingle()
  ]);
  const s = (data?.snapshot as Snapshot) ?? null;
  // What's been delivered is read as it is now, not as it was at the last publish
  const { data: parts } = s ? await sb.from('deliverable_parts').select('key, title, status, visible, deliverable_files(count)').eq('project_id', projectId).order('ord') : { data: null };
  if (s && parts) s.deliverables = delivered(parts, p?.content);
  // What's worked, added by the client's team, applies straight away: it doesn't wait for a publish
  // And the brand's motion, once a lead has submitted it in the Motion tab
  return s ? { ...s, knowledge: readKnowledge(p?.content), motion: isSubmitted(p?.content) ? readMotion(p?.content) : undefined } : null;
}

export async function projectBySlug(slug: string) {
  const { data } = await adminClient().from('projects').select('id, client, name, slug, status, repo_full_name, mcp_token_hash, ai_key_hint, ai_provider, content').eq('slug', slug).maybeSingle();
  return data;
}

/** Builds the snapshot from the working copy (guidelines from Figma + review, brand basics, deliverables). Called on Publish,
 *  and used directly for studio previews so the studio sees changes before they're published. */
/** The design profile as short lines for the brand AI: settings that are on, and the do's and don'ts */
function designLines(content: unknown) {
  const p = readProfile(content); if (!p) return undefined;
  const out: string[] = [];
  for (const k of Object.keys(SETTING_INFO) as SettingKey[]) {
    const st = p.settings[k]; if (!st || st.off) continue;
    if (k === 'dos' || k === 'donts' || k === 'devices') { for (const x of st.value as string[]) out.push(`${k === 'dos' ? 'Do' : k === 'donts' ? "Don't" : 'Graphic device'}: ${x}`); continue; }
    out.push(`${SETTING_INFO[k].label}: ${showSetting(st.value, k)}`);
  }
  return out;
}

export async function buildSnapshot(projectId: string): Promise<Snapshot> {
  const sb = adminClient();
  const { data: p, error } = await sb.from('projects').select('client, line, brand, content').eq('id', projectId).single();
  if (error) throw error;
  const { data: parts } = await sb.from('deliverable_parts').select('key, title, status, visible, deliverable_files(count)').eq('project_id', projectId).order('ord');
  const brand = (p.brand || {}) as { core?: { name: string; hex: string; note?: string }[]; fonts?: { role: string; name: string; label?: string }[] };
  const content = (p.content || {}) as { guide?: Guide };
  const g = normaliseGuide(content.guide);
  const guide = g ? { ...g, chapters: g.chapters.filter((c) => !c.hidden && !c.removed).map((c) => ({ ...c, blocks: c.blocks.filter((b) => !b.hidden && !b.draft) })).filter((c) => (!c.id.startsWith('draft-') && c.slot !== 'motion') || c.blocks.length) } : undefined;
  // The palette: the studio's saved core colours, plus every swatch shown in the guidelines (so a palette saved
  // early with one or two colours doesn't hide the rest). Falls back to colours read from the Figma file.
  const seen = new Set<string>();
  const add = (list: { name: string; hex: string; role: string }[]) => list.filter((c) => /^#[0-9A-F]{6}$/i.test(c.hex)).map((c) => ({ ...c, hex: c.hex.toUpperCase() })).filter((c) => !seen.has(c.hex) && seen.add(c.hex));
  const core = add((brand.core || []).map((c) => ({ name: c.name, hex: c.hex, role: c.note || '' })));
  const swatches = add((guide?.chapters || []).flatMap((c) => c.blocks.flatMap((b) => (b.swatches || []).map((x) => ({ name: x.name, hex: x.hex, role: x.note || '' })))));
  // Named colours read from the Figma text (hex codes with a name beside them); unnamed ones are only page fills
  const named = add((guide?.colours || []).filter((c) => c.name && c.name.toUpperCase() !== c.hex.toUpperCase()));
  const colours = core.length + swatches.length + named.length ? [...core, ...swatches, ...named] : guide?.colours || [];
  return {
    client: p.client, line: p.line || '',
    colours,
    fonts: (brand.fonts || []).filter((f) => f.name).map((f) => ({ role: f.role, name: f.name, usage: f.label || '' })),
    // What the chat and connector know: each chapter's rules plus the text written on its Figma frames
    chapters: (guide?.chapters || []).map((c) => ({ id: c.id, title: c.title, rules: [...c.rules, ...chapterText(c).filter((t) => t.length > 24).map((t) => ({ title: 'From the guidelines', text: t }))].slice(0, 60) })),
    deliverables: delivered(parts, p.content),
    guide: guide ? { ...guide, colours } : undefined,
    showcase: readShowcase(p.content),
    form: readForm(p.content),
    design: designLines(p.content),
    voice: readVoice(p.content),
    knowledge: readKnowledge(p.content),
    motion: isSubmitted(p.content) ? readMotion(p.content) : undefined
  };
}

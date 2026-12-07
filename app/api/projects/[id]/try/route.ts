import { z } from 'zod';
import { adminClient, requireStaff } from '@/lib/supabase/server';
import { teamGate } from '@/lib/studioTeam';
import { portalContext } from '@/lib/portal/context';
import { dsSource } from '@/lib/designSystemSource';
import { designSystemFiles } from '@/lib/designSystem';
import { SKILLS, skillFiles, type SkillId } from '@/lib/skills';
import { studioAnthropic } from '@/lib/ai/studio';
import { CHAT } from '@/lib/ai/answer';

export const maxDuration = 300;

const Body = z.object({ source: z.string().regex(/^(tokens|guidelines|skill:[a-z]+)$/), brief: z.string().trim().min(3).max(1500) });
const MAX = 120_000; // characters of material, about what a client would paste or upload

// Try a package before clients get it: the studio's Claude makes something from that package alone, the way a
// client's AI tool would with only that download, and says what was missing. Studio only, on the studio's key.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const st = await requireStaff(); if (st instanceof Response) return st;
  const { id } = await ctx.params;
  { const gate = await teamGate(id, st, 'viewer', 'project'); if (gate) return gate; }
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return new Response('Say what to make.', { status: 400 });
  const { data: p } = await adminClient().from('projects').select('slug, client').eq('id', id).single();
  const pc = p?.slug ? await portalContext(p.slug) : null;
  if (!pc?.snap) return new Response('Publish the guidelines first.', { status: 400 });

  // The material: exactly the files that package gives a client
  const read = async (want: RegExp) => {
    const out: string[] = [];
    for (const f of pc.files.filter((x) => x.storage_path && want.test(x.path) && x.partStatus !== 'not_in_scope')) {
      const { data } = await adminClient().storage.from('kits').download(f.storage_path!);
      if (data) out.push(`=== ${f.path} ===\n${await data.text()}`);
    }
    return out.join('\n\n');
  };
  const { source, brief } = b.data;
  let label = '', material = '';
  if (source === 'tokens') { label = 'the Design tokens download (JSON and CSS)'; material = await read(/^tokens\/.*\.(json|css)$/); }
  else if (source === 'guidelines') { label = 'the Guidelines as text download (Markdown, with instructions for AI tools)'; material = await read(/^(guidelines\/.*\.md|AGENTS\.md|README\.md)$/); }
  else {
    const sid = source.slice(6) as SkillId;
    const def = SKILLS.find((s) => s.id === sid);
    if (!def) return new Response('No such skill.', { status: 400 });
    const { input, storage } = await dsSource(pc);
    const ds = designSystemFiles(input);
    const f = skillFiles(sid, pc.snap, pc.fonts, [...storage.keys()], input.aiDonts, ds);
    label = `the “${def.title}” Claude skill`;
    material = [`=== SKILL.md ===\n${f.md}`, `=== reference/brand.md ===\n${f.reference}`, `=== reference/voice.md ===\n${f.voice}`, ...Object.entries(f.design).filter(([k]) => /\.(md|css|json)$/.test(k)).map(([k, v]) => `=== ${k} ===\n${v}`), f.include.length ? `=== Other files in the skill (not readable here) ===\n${f.include.join('\n')}` : ''].filter(Boolean).join('\n\n');
  }
  if (!material.trim()) return new Response(`There’s nothing in ${label} yet. Build the kit first (Settings → Brand kit).`, { status: 400 });
  const cut = material.length > MAX;
  if (cut) material = material.slice(0, MAX);

  const system = `You are an AI design assistant working for ${pc.snap.client}. Someone at ${pc.snap.client} has given you ${label}, and nothing else: no other brand knowledge, no image or font files. Use only what that material tells you.

Make what they ask for as ONE self-contained HTML file: inline <style>, no scripts, no external links or images. Use the font family names the material gives (with sensible fallbacks). Where a logo or photograph belongs, draw a plain labelled placeholder box at the right size and position. Size the page to the format asked for.

Reply with the HTML in a single \`\`\`html block. Then, under the heading NOTES, list in a few short lines:
- which rules or values from the material you followed,
- anything you needed but the material didn't tell you, and what you guessed instead.
Be honest about the guesses: this is how the studio judges whether the material is good enough.`;
  const stream = studioAnthropic().messages.stream({ model: 'claude-opus-5-5', ...CHAT, system, messages: [{ role: 'user', content: `THE MATERIAL\n\n${material}${cut ? '\n\n[The material was cut short here because it is very long.]' : ''}\n\n---\n\nPlease make: ${brief}` }] });
  const enc = new TextEncoder();
  return new Response(new ReadableStream({
    async start(controller) {
      // The brand's fonts first, so the preview shows the real typefaces where the HTML names them
      controller.enqueue(enc.encode(`${JSON.stringify({ fontCss: pc.fontCss || '', cut })}\n`));
      let any = false;
      try {
        for await (const ev of stream) if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') { any = true; controller.enqueue(enc.encode(ev.delta.text)); }
        if (!any) controller.enqueue(enc.encode('NOTES\nClaude didn’t write anything that time. Try again.'));
      } catch (e) { controller.enqueue(enc.encode(`\n\nNOTES\nClaude couldn’t finish: ${(e as Error).message}`)); }
      controller.close();
    }
  }), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}

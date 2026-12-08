import { teamGate } from '@/lib/studioTeam';
import { NextResponse } from 'next/server';
import { after } from 'next/server';
import { adminClient, requireStaff } from '@/lib/supabase/server';
import { exportNodes, scanFigmaPage } from '@/lib/figma/scan';
import { prepareReview } from '@/lib/review/prepare';
import { buildReview } from '@/lib/scan/review';
import { listFigmaLayouts } from '@/lib/portal/figmaLayouts';

export const maxDuration = 300;

// Scans the project's Figma page and writes review items. The wizard polls the scan row for step progress.
export async function POST(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const st = await requireStaff();
  if (st instanceof Response) return st;
  const { user } = st;
  const { id } = await ctx.params;
  { const gate = await teamGate(id, st, 'editor', 'review'); if (gate) return gate; }
  const sb = adminClient();
  const { data: p, error } = await sb.from('projects').select('client, line, content, figma_key, figma_page_id').eq('id', id).single();
  if (error || !p?.figma_key) return NextResponse.json({ error: 'Link a Figma file first.' }, { status: 400 });

  const steps = ['Read the page', 'Read the text', 'Read colours and type', 'Find the assets', 'Check for gaps'].map((title) => ({ title, desc: '', state: 'waiting' }));
  const { data: scan } = await sb.from('scans').insert({ project_id: id, figma_key: p.figma_key, page_id: p.figma_page_id, status: 'running', steps, created_by: user.id }).select('id').single();
  // done(i, desc): step i finished with a note on what it found; the next step shows as running.
  const done = async (i: number, desc: string, next = '') => { steps.forEach((s, j) => { s.state = j <= i ? 'done' : j === i + 1 ? 'running' : 'waiting'; }); steps[i].desc = desc; if (steps[i + 1] && next) steps[i + 1].desc = next; await sb.from('scans').update({ steps }).eq('id', scan!.id); };

  after(async () => { try {
    steps[0].state = 'running'; steps[0].desc = 'Opening the file'; await sb.from('scans').update({ steps }).eq('id', scan!.id);
    const result = await scanFigmaPage(p.figma_key, p.figma_page_id);
    // What's been found so far, written as it's found so the wizard can show it while the scan carries on
    const meta: Record<string, unknown> = { file: result.fileName, page: result.pageName, chapters: result.chapters.map((c) => ({ id: c.id, title: c.title })), stats: result.stats };
    const found = async (more: Record<string, unknown>) => { Object.assign(meta, more); await sb.from('scans').update({ meta }).eq('id', scan!.id); };
    await found({});
    await done(0, `${result.stats.frames} frames on “${result.pageName}”, grouped into ${result.chapters.length} chapters`);
    await done(1, `${result.stats.texts} text layers read`);
    await found({ colours: result.colours.slice(0, 12), type: result.type.slice(0, 12) });
    await done(2, `${result.colours.length} colours and ${result.type.length} type settings; ${result.styles.length ? result.styles.length + ' styles' : 'no styles in the file'}`, 'Exporting previews');
    const previews = await exportNodes(p.figma_key, result.assets.slice(0, 40).map((a) => a.id), 'png', 1);
    const previewPaths: Record<string, string> = {};
    for (const [nodeId, url] of Object.entries(previews)) {
      if (!url) continue;
      const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
      const path = `${id}/${scan!.id}/${nodeId.replace(':', '-')}.png`;
      await sb.storage.from('previews').upload(path, bytes, { contentType: 'image/png', upsert: true });
      previewPaths[nodeId] = path;
    }
    await found({ assets: result.assets.filter((a) => previewPaths[a.id]).slice(0, 12).map((a) => ({ id: a.id, name: a.name, w: a.w, h: a.h, path: previewPaths[a.id] })) });
    await done(3, `${result.assets.length} named asset layers found`, 'Claude is drafting rules and questions. This takes a minute or two.');
    // The section layouts the guidelines will be built from, previewed while Claude reads. Files made from the
    // studio's template name each layout; any other file shows a typical page from each chapter.
    const layouts = (async () => {
      const named = await listFigmaLayouts(id).catch(() => null);
      let list: { name: string; chapter: string; thumb?: string | null }[] = [];
      if (named?.layouts.length) {
        const seen = new Set<string>();
        list = named.layouts.filter((l) => l.thumb && !seen.has(l.name.toLowerCase()) && seen.add(l.name.toLowerCase())).slice(0, 12);
      } else {
        const picks = result.chapters.map((c) => ({ c, f: c.frames[1] || c.frames[0] })).filter((x) => x.f).slice(0, 12);
        const thumbs = picks.length ? await exportNodes(p.figma_key, picks.map((x) => x.f.id), 'png', 0.25).catch(() => ({} as Record<string, string | null>)) : {};
        list = picks.map((x) => ({ name: x.f.name, chapter: x.c.title, thumb: thumbs[x.f.id] })).filter((l) => l.thumb);
      }
      if (list.length) await found({ layouts: list, layoutsNamed: !!named?.layouts.length });
    })().catch(() => null);
    const brief = ((p.content as { brief?: string } | null)?.brief || '').slice(0, 2000);
    const items = await buildReview(result, p.client, { line: p.line || undefined, brief: brief || undefined });
    await sb.from('review_items').insert(items.map((it, ord) => ({ ...it, scan_id: scan!.id, ord, preview_path: it.node_id ? previewPaths[it.node_id] ?? null : null })));
    steps[4].desc = 'Writing your questions and marking where each one is in Figma';
    await sb.from('scans').update({ steps }).eq('id', scan!.id);
    await prepareReview(scan!.id).catch(() => null);
    await layouts;
    steps.forEach((s) => { s.state = 'done'; }); steps[4].desc = `${items.length} things checked`;
    await sb.from('scans').update({ status: 'done', steps, finished_at: new Date().toISOString(), meta: { ...meta, colours: result.colours.slice(0, 12), type: result.type.slice(0, 12), questions: items.length } }).eq('id', scan!.id);
  } catch (e) {
    await sb.from('scans').update({ status: 'failed', error: String((e as Error).message || e).slice(0, 500) }).eq('id', scan!.id);
  } });
  return NextResponse.json({ scanId: scan!.id });
}

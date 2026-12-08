import { teamGate } from '@/lib/studioTeam';
import { NextResponse } from 'next/server';
import { after } from 'next/server';
import { adminClient, requireStaff } from '@/lib/supabase/server';
import { chapterTitle, exportNodes, scanFigmaPage } from '@/lib/figma/scan';
import { prepareReview } from '@/lib/review/prepare';
import { buildReview } from '@/lib/scan/review';
import { readSources, resolvePage } from '@/lib/figma/sources';
import { frameToTemplateBlock, pagesNamedForLayouts, readTemplate, type TemplateRead } from '@/lib/figma/template';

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

  // The guidelines page: in a file made from the template, the page named Guidelines wherever the link points.
  // The scan row records it, so the review's later reads of the file look at the same page.
  const gsrc = readSources(p.content, p).guidelines;
  const where = gsrc ? await resolvePage(gsrc.key, gsrc.page, 'guidelines').catch(() => null) : null;
  const steps = ['Read the page', 'Read the text', 'Read colours and type', 'Find the assets', 'Check for gaps'].map((title) => ({ title, desc: '', state: 'waiting' }));
  const { data: scan } = await sb.from('scans').insert({ project_id: id, figma_key: gsrc?.key || p.figma_key, page_id: where?.page || p.figma_page_id, status: 'running', steps, created_by: user.id }).select('id').single();
  // done(i, desc): step i finished with a note on what it found; the next step shows as running.
  const done = async (i: number, desc: string, next = '') => { steps.forEach((s, j) => { s.state = j <= i ? 'done' : j === i + 1 ? 'running' : 'waiting'; }); steps[i].desc = desc; if (steps[i + 1] && next) steps[i + 1].desc = next; await sb.from('scans').update({ steps }).eq('id', scan!.id); };

  after(async () => { try {
    steps[0].state = 'running'; steps[0].desc = 'Opening the file'; await sb.from('scans').update({ steps }).eq('id', scan!.id);
    const result = await scanFigmaPage(gsrc?.key || p.figma_key, where?.page || p.figma_page_id);
    // A file made from the studio template is read by its layer names: chapters from the Guidelines page, and the
    // logos, colours and type only from the Assets page (never from pictures of them in the guidelines)
    const tpl = await readTemplateFor(p).catch(() => null);
    if (tpl) {
      if (tpl.assets.length) result.assets = tpl.assets.map((a) => ({ id: a.nodeId, name: a.name, w: tpl.sizes[a.nodeId]?.w || 0, h: tpl.sizes[a.nodeId]?.h || 0, frameId: '', visibleLayers: 1 }));
      else result.assets = [];
    }
    // What's been found so far, written as it's found so the wizard can show it while the scan carries on
    const chapters = tpl?.chapters.length ? tpl.chapters.map((c, i) => ({ id: c.frames[0]?.id || String(i), title: c.title, pages: c.frames.length })) : result.chapters.map((c) => ({ id: c.id, title: c.title, pages: c.frames.length }));
    const meta: Record<string, unknown> = { file: result.fileName, page: result.pageName, template: !!tpl, chapters, stats: { ...result.stats, frames: tpl?.chapters.length ? tpl.chapters.reduce((n, c) => n + c.frames.length, 0) : result.stats.frames, assets: result.assets.length } };
    // Merged into what's stored, so the review's prepared questions and previews (written alongside) are never overwritten
    const found = async (more: Record<string, unknown>) => { Object.assign(meta, more); const { data: cur } = await sb.from('scans').select('meta').eq('id', scan!.id).single(); await sb.from('scans').update({ meta: { ...((cur?.meta as object) || {}), ...meta } }).eq('id', scan!.id); };
    await found({});
    await done(0, `${(meta.stats as { frames: number }).frames} pages on “${result.pageName}”, in ${chapters.length} chapters`);
    await done(1, `${result.stats.texts} text layers read`);
    const colours = tpl?.colours.length ? tpl.colours.map((c) => ({ hex: c.hex, count: 1, name: c.name, role: c.role })) : result.colours.slice(0, 12);
    const fonts = tpl?.fonts.length ? [...new Set(tpl.fonts.map((f) => f.family))] : undefined;
    await found({ colours, type: result.type.slice(0, 12), fonts });
    await done(2, tpl?.colours.length ? `${colours.length} named colours and ${fonts?.length || 0} typefaces from the Assets page` : `${result.colours.length} colours and ${result.type.length} type settings; ${result.styles.length ? result.styles.length + ' styles' : 'no styles in the file'}`, 'Exporting previews');
    const previews = await exportNodes(tpl?.assetsKey || p.figma_key, result.assets.slice(0, 40).map((a) => a.id), 'png', 1);
    const previewPaths: Record<string, string> = {};
    for (const [nodeId, url] of Object.entries(previews)) {
      if (!url) continue;
      const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
      const path = `${id}/${scan!.id}/${nodeId.replace(':', '-')}.png`;
      await sb.storage.from('previews').upload(path, bytes, { contentType: 'image/png', upsert: true });
      previewPaths[nodeId] = path;
    }
    await found({ assets: result.assets.filter((a) => previewPaths[a.id]).slice(0, 12).map((a) => ({ id: a.id, name: a.name, w: a.w, h: a.h, path: previewPaths[a.id] })) });
    await done(3, tpl ? `${result.assets.length} files on the Assets page` : `${result.assets.length} named asset layers found`, 'Claude is drafting rules and questions. This takes a minute or two.');
    // Each chapter's pages, previewed with the section layout each one becomes. Template files name every page for
    // its layout; pages the platform can't lay out are flagged. Other files show a typical page from each chapter.
    const layouts = (async () => {
      if (tpl?.chapters.length) {
        const pages = tpl.chapters.flatMap((c) => c.frames.map((f) => ({ c, f })));
        const thumbs = await exportNodes(gsrc?.key || p.figma_key, pages.slice(0, 90).map((x) => x.f.id), 'png', 0.2).catch(() => ({} as Record<string, string | null>));
        const named = pagesNamedForLayouts(tpl);
        const stub = () => ({ path: '', w: 1, h: 1, kind: 'photo' as const });
        const sections = tpl.chapters.map((c) => ({ chapter: c.title, pages: c.frames.map((f, i) => {
          let known = !named; if (named) try { known = !!frameToTemplateBlock(f, stub); } catch { known = false; }
          const nm = f.name.split('·')[0].trim();
          return { id: f.id, name: named ? nm : i === 0 && chapterTitle(nm).title === c.title ? 'Chapter opener' : /^[\w]/.test(nm) && !/^frame\s*\d/i.test(nm) ? nm : `Page ${i + 1}`, known, thumb: thumbs[f.id] || null };
        }) }));
        await found({ sections, named });
        return;
      }
      const picks = result.chapters.map((c) => ({ c, f: c.frames[1] || c.frames[0] })).filter((x) => x.f).slice(0, 12);
      const thumbs = picks.length ? await exportNodes(p.figma_key, picks.map((x) => x.f.id), 'png', 0.25).catch(() => ({} as Record<string, string | null>)) : {};
      const list = picks.map((x) => ({ name: x.f.name, chapter: x.c.title, thumb: thumbs[x.f.id] })).filter((l) => l.thumb);
      if (list.length) await found({ layouts: list });
    })().catch(() => null);
    const brief = ((p.content as { brief?: string } | null)?.brief || '').slice(0, 2000);
    const items = await buildReview(result, p.client, { line: p.line || undefined, brief: brief || undefined });
    await sb.from('review_items').insert(items.map((it, ord) => ({ ...it, scan_id: scan!.id, ord, preview_path: it.node_id ? previewPaths[it.node_id] ?? null : null })));
    steps[4].desc = 'Writing your questions and marking where each one is in Figma';
    await sb.from('scans').update({ steps }).eq('id', scan!.id);
    await prepareReview(scan!.id).catch(() => null);
    await layouts;
    steps.forEach((s) => { s.state = 'done'; }); steps[4].desc = `${items.length} things checked`;
    await sb.from('scans').update({ status: 'done', steps, finished_at: new Date().toISOString(), }).eq('id', scan!.id);
  } catch (e) {
    await sb.from('scans').update({ status: 'failed', error: String((e as Error).message || e).slice(0, 500) }).eq('id', scan!.id);
  } });
  return NextResponse.json({ scanId: scan!.id });
}

/** The template's reading of the project's file(s), or null when the guidelines file isn't made from the template */
async function readTemplateFor(p: { content: unknown; figma_key: string | null; figma_page_id: string | null }): Promise<(TemplateRead & { assetsKey: string }) | null> {
  const src = readSources(p.content, p);
  if (!src.guidelines) return null;
  const g = await resolvePage(src.guidelines.key, src.guidelines.page, 'guidelines');
  if (!g.template || !g.page) return null;
  const a = src.assets && src.assets.key !== src.guidelines.key ? { key: src.assets.key, ...(await resolvePage(src.assets.key, src.assets.page, 'assets')) } : { key: src.guidelines.key, ...(await resolvePage(src.guidelines.key, null, 'assets')) };
  const guide = await readTemplate(src.guidelines.key, { assets: a.key === src.guidelines.key && a.template ? a.page || '' : '', guidelines: g.page });
  if (a.key !== src.guidelines.key && a.page) {
    const other = await readTemplate(a.key, { assets: a.page, guidelines: '' }).catch(() => null);
    if (other) return { ...guide, colours: other.colours, fonts: other.fonts, styles: other.styles, assets: other.assets, sizes: { ...guide.sizes, ...other.sizes }, assetsKey: a.key };
  }
  return { ...guide, assetsKey: src.guidelines.key };
}

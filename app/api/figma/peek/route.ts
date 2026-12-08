import { NextResponse } from 'next/server';
import { requireStaff } from '@/lib/supabase/server';
import { figma, parseFigmaUrl } from '@/lib/figma/scan';

// A first look at a Figma file for the new project wizard, before there's a project: its name, cover, pages, and
// which pages hold the guidelines and the brand assets. The client's name is suggested from the file's name.
const NOISE = /\b(brand|guidelines?|guide|identity|visual|system|toolkit|kit|template|master|final|draft|lost\s*property|lp|v\d+(\.\d+)?|\d{4})\b/gi;
function clientFromFile(name: string) {
  const first = name.split(/\s[–—|:]\s|\s-\s|_/)[0] || name;
  const clean = first.replace(NOISE, ' ').replace(/[()[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  return clean || first.trim();
}

export async function POST(req: Request) {
  const st = await requireStaff();
  if (st instanceof Response) return st;
  const { url } = await req.json().catch(() => ({ url: '' })) as { url?: string };
  const f = url ? parseFigmaUrl(url) : null;
  if (!f) return NextResponse.json({ error: 'That isn’t a Figma file link.' }, { status: 400 });
  try {
    const meta = await figma<{ name: string; thumbnailUrl?: string; lastModified?: string; document: { children?: { id: string; name: string; type: string; children?: unknown[] }[] } }>(`/files/${f.key}?depth=2`);
    const pages = (meta.document.children || []).filter((p) => p.type === 'CANVAS').map((p) => ({ id: p.id, name: p.name.trim(), frames: (p.children || []).length }));
    const guide = pages.find((p) => p.id === f.nodeId) || pages.find((p) => /guide/i.test(p.name)) || null;
    const assets = pages.find((p) => /^assets?$|asset/i.test(p.name)) || null;
    return NextResponse.json({ file: meta.name, client: clientFromFile(meta.name), thumbnail: meta.thumbnailUrl || null, lastModified: meta.lastModified || null, pages, guidelines: guide?.name || null, assets: assets?.name || null });
  } catch (e) {
    const msg = String((e as Error).message || e);
    return NextResponse.json({ error: /403|404|not found|forbidden/i.test(msg) ? 'Figma won’t open that file for the studio. Check it’s shared with the studio’s Figma account.' : 'Couldn’t open the file just now. Try again in a moment.' }, { status: 400 });
  }
}

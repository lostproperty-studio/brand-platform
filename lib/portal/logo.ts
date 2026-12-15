import type { PkgFile } from '@/lib/portal/packages';

// Logos imported from the Figma assets page take over from the kit's logos everywhere the platform shows a logo:
// the portal header, the sign-in screen, emails, avatars and project thumbnails.
type Row = { path: string; storage_path: string | null };

export function figmaLogoFiles(content: unknown): PkgFile[] {
  const files = ((content as { packages?: Record<string, { files?: PkgFile[] }> } | null)?.packages?.logos?.files) || [];
  return files.filter((f) => f.fromFigma && /\.(svg|png)$/i.test(f.name));
}

/** The project's files with kit logos swapped for the Figma ones, when there are any */
export function withFigmaLogos<T extends Row>(files: T[], content: unknown, extra: Omit<T, 'path' | 'storage_path'>): T[] {
  const fig = figmaLogoFiles(content);
  if (!fig.length) return files;
  return [...files.filter((f) => !f.path.startsWith('assets/logo/')), ...fig.map((f) => ({ ...extra, path: `assets/logo/${f.name}`, storage_path: f.path } as T))];
}

/** The logo to show on light grounds, and one for dark grounds if there is one. SVG first, and the plain wordmark
 *  before lockups and symbols ("Tileyard_Wordmark_Dark" over "Tileyard_Lockup_London_Dark"). "Dark" and "Black"
 *  mean dark artwork for light grounds; "Light", "White", "Reverse" mean artwork for dark grounds. */
export function pickLogo<T extends Row>(files: T[]) {
  const name = (p: string) => p.split('/').pop()!.toLowerCase();
  const kind = (p: string) => { const n = name(p); return /wordmark/.test(n) && !/lockup/.test(n) ? 0 : /lockup|horizontal|primary|main/.test(n) ? 1 + (/london|north|south|east|west|stacked|sub/.test(n) ? 1 : 0) : /symbol|mark|icon|monogram/.test(n) ? 3 : 2; };
  const logos = files.filter((f) => f.path.startsWith('assets/logo/') && f.storage_path)
    .sort((a, b) => Number(b.path.endsWith('.svg')) - Number(a.path.endsWith('.svg')) || kind(a.path) - kind(b.path));
  const isLight = (p: string) => /white|light|reverse|negative|inverse/.test(name(p));
  const main = logos.find((l) => !isLight(l.path)) || logos[0];
  return { main, light: logos.find((l) => isLight(l.path)) };
}

/** The studio's choice of logos for the portal sidebar: a full logo for the open sidebar and a small one for the
 *  closed sidebar, as kit paths (assets/logo/…). Unset means automatic. */
export type SidebarLogos = { full?: string; mini?: string };
/** A sidebar logo the studio uploaded itself (stored as 'up:<path in previews>') rather than a file from the kit.
 *  Only a file in the project's own folder counts. */
export const uploadedLogo = (v: string | undefined, projectId: string) => (v?.startsWith('up:') && v.startsWith(`up:${projectId}/`) && !v.includes('..') ? v.slice(3) : undefined);
export const sidebarChoice = (content: unknown): SidebarLogos => ((content as { sidebar?: SidebarLogos } | null)?.sidebar) || {};

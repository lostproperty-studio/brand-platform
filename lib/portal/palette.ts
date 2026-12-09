// Which colours make up a client's palette.

type Colour = { name: string; hex: string; role: string };

/** True once the brand assets (the Assets page, with its palette) have been brought in from Figma. */
export function paletteFromAssets(content: unknown): boolean {
  const c = (content || {}) as { assetsReport?: unknown; sources?: { assets?: { importedAt?: string } } };
  return !!c.assetsReport || !!c.sources?.assets?.importedAt;
}

/** The palette clients see. Once the Assets page has been imported, only the colours its palette calls out count:
 *  swatches and hex codes on guideline pages (a don'ts page, an example) are left out. Before that, the saved
 *  colours plus the guidelines' swatches and named colours stand in. */
export function paletteOf(o: { core: Colour[]; swatches: Colour[]; named: Colour[]; read: Colour[]; fromAssets: boolean }): Colour[] {
  const seen = new Set<string>();
  const add = (list: Colour[]) => list.filter((c) => /^#[0-9A-F]{6}$/i.test(c.hex)).map((c) => ({ ...c, hex: c.hex.toUpperCase() })).filter((c) => !seen.has(c.hex) && seen.add(c.hex));
  const core = add(o.core);
  if (o.fromAssets && core.length) return core;
  const swatches = add(o.swatches);
  const named = add(o.named.filter((c) => c.name && c.name.toUpperCase() !== c.hex.toUpperCase()));
  return core.length + swatches.length + named.length ? [...core, ...swatches, ...named] : o.read;
}

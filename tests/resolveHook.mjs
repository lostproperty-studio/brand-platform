import { existsSync } from 'node:fs';
const root = new URL('../', import.meta.url);
export async function resolve(spec, ctx, next) {
  // The app's '@/' paths, from the repository's root
  if (spec.startsWith('@/')) {
    const u = new URL(spec.slice(2), root);
    for (const ext of ['', '.ts', '.tsx', '/index.ts']) if (existsSync(u.pathname + ext) && (ext || /\.\w+$/.test(spec))) return next(u.href + ext, ctx);
  }
  if (spec.startsWith('.') && ctx.parentURL?.startsWith('file://') && !ctx.parentURL.includes('/node_modules/') && !/\.\w+$/.test(spec)) {
    const u = new URL(spec, ctx.parentURL);
    for (const ext of ['.ts', '.tsx']) if (existsSync(u.pathname + ext)) return next(u.href + ext, ctx);
  }
  return next(spec, ctx);
}

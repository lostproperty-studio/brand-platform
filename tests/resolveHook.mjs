import { existsSync } from 'node:fs';
export async function resolve(spec, ctx, next) {
  if (spec.startsWith('.') && ctx.parentURL?.startsWith('file://') && !ctx.parentURL.includes('/node_modules/') && !/\.\w+$/.test(spec)) {
    const u = new URL(spec, ctx.parentURL);
    for (const ext of ['.ts', '.tsx']) if (existsSync(u.pathname + ext)) return next(u.href + ext, ctx);
  }
  return next(spec, ctx);
}

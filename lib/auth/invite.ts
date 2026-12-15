import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '@/lib/env';
import { safeNext } from '@/lib/safeNext';

// Invite emails link here rather than to a Supabase sign-in link, which lasts an hour at most by default. An invite
// lasts a week and works once: it's refused after the person has signed in, by any route. Opening it makes a fresh
// sign-in on the spot. Signed with a key derived from the service key, so nothing needs storing.

export const INVITE_DAYS = 7;
type Claim = { u: string; e: string; n: string; i: number; x: number };

const key = () => createHmac('sha256', env.supabaseService()).update('lp-invite-v1').digest();
const sign = (body: string) => createHmac('sha256', key()).update(body).digest('base64url');

/** until: when it stops working (unset: a week from now) */
export function inviteToken(userId: string, email: string, next: string, now = Date.now(), until?: number): string {
  const c: Claim = { u: userId, e: email.trim().toLowerCase(), n: safeNext(next), i: now, x: until ?? now + INVITE_DAYS * 864e5 };
  const body = Buffer.from(JSON.stringify(c)).toString('base64url');
  return `${body}.${sign(body)}`;
}

/** The invite's details when it's genuine and in date; null otherwise */
export function readInvite(token: string | undefined, now = Date.now()): Claim | null {
  const [body, sig] = (token || '').split('.');
  if (!body || !sig) return null;
  const want = Buffer.from(sign(body)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try { const c = JSON.parse(Buffer.from(body, 'base64url').toString()) as Claim; return c.x > now && c.u && c.e ? { ...c, n: safeNext(c.n) } : null; } catch { return null; }
}

export async function inviteUrl(userId: string, email: string, next: string, until?: number) {
  const { appOrigin } = await import('@/lib/origin');
  return `${await appOrigin()}/auth/invite?t=${encodeURIComponent(inviteToken(userId, email, next, Date.now(), until))}`;
}

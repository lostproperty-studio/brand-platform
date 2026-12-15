import { redirect } from 'next/navigation';
import { readInvite } from '@/lib/auth/invite';
import { studioByDomain } from '@/lib/auth/studioDomain';
import { adminClient, currentUser, userClient } from '@/lib/supabase/server';

// Where to sign in instead, or back to the invite link they came from. At the top level, not inside the page: the
// Continue action uses it, and an action can't carry a function from the page with it
const login = (next: string) => { if (next.startsWith('/join/')) return next; const portal = next.match(/^\/p\/([^/]+)/)?.[1]; return portal ? `/login/${portal}?next=${encodeURIComponent(next)}` : `/login?next=${encodeURIComponent(next)}`; };

// An invite from an email: a week to use it, once. Like the sign-in page, it only signs in when the person presses
// Continue, so email security checks opening the link first don't use it up.
export default async function Invite({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const sp = await searchParams;
  const c = readInvite(sp.t);
  const me = await currentUser();
  if (c && me?.id === c.u) redirect(c.n);

  // Used already: they've signed in since it was sent
  let used = false;
  if (c) { const { data } = await adminClient().auth.admin.getUserById(c.u); const last = data.user?.last_sign_in_at ? Date.parse(data.user.last_sign_in_at) : 0; used = !data.user || last > c.i; }

  async function finish(form: FormData) {
    'use server';
    const c = readInvite(String(form.get('t') || ''));
    if (!c) redirect('/auth/invite');
    const admin = adminClient();
    const { data: u } = await admin.auth.admin.getUserById(c.u);
    const last = u.user?.last_sign_in_at ? Date.parse(u.user.last_sign_in_at) : 0;
    if (!u.user || last > c.i || u.user.email?.toLowerCase() !== c.e) redirect(`/auth/invite?t=${encodeURIComponent(String(form.get('t')))}`);
    const { data: link, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: c.e });
    if (error || !link?.properties?.hashed_token) redirect(login(c.n));
    const { data, error: e2 } = await (await userClient()).auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'magiclink' });
    if (e2 || !data.user) redirect(login(c.n));
    if (studioByDomain(data.user)) await admin.from('staff').upsert({ user_id: data.user.id, email: data.user.email }, { onConflict: 'user_id', ignoreDuplicates: true });
    redirect(c.n);
  }

  if (!c || used) return (
    <main className="auth"><div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 340 }}>
      <img src="/lp-logo.svg" alt="Lost Property" width={64} />
      <h1>{used ? 'This invite has been used' : 'This invite has expired'}</h1>
      <p className="mute">{used ? 'You’ve already signed in with it. Sign in with your email to carry on.' : 'Sign in with your email, or ask for a new invite.'}</p>
      <a className="btn solid" href={login(c?.n || '/')}>Sign in with your email</a>
    </div></main>
  );
  return (
    <main className="auth"><form action={finish} style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 320 }}>
      <img src="/lp-logo.svg" alt="Lost Property" width={64} />
      <h1>Accept your invite</h1>
      <p className="mute">Press Continue to sign in as {c.e}.</p>
      <input type="hidden" name="t" value={sp.t} />
      <button className="btn solid" type="submit" autoFocus>Continue</button>
    </form></main>
  );
}

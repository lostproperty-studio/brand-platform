import { test } from 'node:test'; import assert from 'node:assert/strict';
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test-key';
const { inviteToken, readInvite } = await import('../lib/auth/invite.ts');
const now = Date.UTC(2026, 11, 1);
test('an invite lasts a week', () => {
  const t = inviteToken('u1', 'A@b.com', '/studio', now);
  assert.equal(readInvite(t, now + 6.9 * 864e5)?.e, 'a@b.com');
  assert.equal(readInvite(t, now + 7.01 * 864e5), null);
});
test('a changed invite is refused', () => {
  const [body, sig] = inviteToken('u1', 'a@b.com', '/studio', now).split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), e: 'x@y.com' })).toString('base64url');
  assert.equal(readInvite(`${forged}.${sig}`, now), null);
});
test('next stays on the platform', () => assert.equal(readInvite(inviteToken('u1', 'a@b.com', 'https://evil.example', now), now)?.n.startsWith('/'), true));
test('a join email lasts until its invite link expires', () => {
  const t = inviteToken('u1', 'a@b.com', '/join/abc', now, now + 10 * 864e5);
  assert.equal(readInvite(t, now + 9 * 864e5)?.n, '/join/abc');
  assert.equal(readInvite(t, now + 10.1 * 864e5), null);
});

/* POST /api/setup-hash { password } → { hash }
   Live only while the host has no password. It returns the hash, never the
   password, and stores nothing. */
import { hashPassword } from '../../lib/session.mjs';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost({ request, env }) {
  if (env.DRAFTS_PASSWORD_HASH) return json(409, { error: 'already configured' });
  let body;
  try { body = await request.json(); } catch { return json(400, { error: 'body must be JSON' }); }
  const password = String((body && body.password) || '');
  if (password.length < 12) return json(400, { error: 'use at least 12 characters' });
  return json(200, { hash: await hashPassword(password) });
}

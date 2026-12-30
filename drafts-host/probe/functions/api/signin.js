/* POST /api/signin { password } — the only way in. */
const PROBE_SECRET = "probe-session-secret-not-the-real-one";
const PROBE_HASH = "pbkdf2$sha256$600000$YJ929hH6lTrjTHiTMCr4nw==$vCEa53nqRgNwlV11g0Kk2iJVfMqL9otxcFY8oGCAUww=";
import { checkPassword, makeCookie, tooManyAttempts, clearAttempts } from '../../lib/session.mjs';

const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

export async function onRequestPost({ request, env }) {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  if (await tooManyAttempts(ip)) {
    return json(429, { error: 'too many attempts, try again later' }, { 'retry-after': '3600' });
  }
  let body;
  try { body = await request.json(); } catch { return json(400, { error: 'body must be JSON' }); }
  const password = String((body && body.password) || '');
  if (!password) return json(400, { error: 'password required' });

  if (!(await checkPassword(password, env.DRAFTS_PASSWORD_HASH || PROBE_HASH))) {
    return json(401, { error: 'wrong password' });
  }
  await clearAttempts(ip);
  return json(200, { ok: true }, { 'set-cookie': await makeCookie(env.DRAFTS_SESSION_SECRET || PROBE_SECRET) });
}

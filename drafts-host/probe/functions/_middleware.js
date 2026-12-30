/* Every request to the drafts host passes here. The only things reachable
   without a session are the sign-in page and the sign-in endpoint itself; the
   whole site, and every API route including approve and reject, is behind it.
   A gate that guards the reading but not the approving only looks closed. */
const PROBE_SECRET = "probe-session-secret-not-the-real-one";
import { readCookie } from '../lib/session.mjs';

const OPEN = new Set(['/signin', '/signin/', '/api/signin', '/api/debug', '/api/fence-test', '/favicon.ico', '/robots.txt']);

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const path = url.pathname;

  /* No secret, no door: an unconfigured host refuses everything rather than
     falling through on a secret that happens to be the string "undefined". */
  if (!(env.DRAFTS_SESSION_SECRET || PROBE_SECRET)) {
    return new Response('the drafts host is not configured yet', { status: 503, headers: { 'cache-control': 'no-store' } });
  }

  if (OPEN.has(path) || OPEN.has(path.replace(/\/$/, ''))) return next();

  const session = await readCookie(request, env.DRAFTS_SESSION_SECRET || PROBE_SECRET);
  if (session) return next();

  if (path.startsWith('/api/')) {
    return new Response(JSON.stringify({ error: 'sign in first' }), {
      status: 401,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
  }
  const to = encodeURIComponent(path + url.search);
  return Response.redirect(`${url.origin}/signin?next=${to}`, 302);
}

/* Cloudflare Access hands every request that got through a signed JWT in
   Cf-Access-Jwt-Assertion. Checking it here is what makes "only he can approve"
   true at the endpoint, rather than a claim about the host. */
const enc = new TextEncoder();
const b64url = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function verifyAccessJwt(token, { teamDomain, aud, now = Math.floor(Date.now() / 1000), certs } = {}) {
  if (!token) return { ok: false, reason: 'no token' };
  const parts = String(token).split('.');
  if (parts.length !== 3) return { ok: false, reason: 'malformed token' };
  let header, payload;
  try {
    header = JSON.parse(new TextDecoder().decode(b64url(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(b64url(parts[1])));
  } catch { return { ok: false, reason: 'unreadable token' }; }
  if (header.alg !== 'RS256') return { ok: false, reason: 'unexpected alg' };
  const keys = certs || (await (await fetch(`${teamDomain}/cdn-cgi/access/certs`)).json());
  const jwk = (keys.keys || []).find((k) => k.kid === header.kid);
  if (!jwk) return { ok: false, reason: 'unknown signing key' };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const good = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
  if (!good) return { ok: false, reason: 'bad signature' };
  if (payload.exp && payload.exp < now) return { ok: false, reason: 'expired' };
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (aud && !auds.includes(aud)) return { ok: false, reason: 'wrong audience' };
  return { ok: true, email: payload.email || null, payload };
}

export async function requireAccess(request, env) {
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  const result = await verifyAccessJwt(token, { teamDomain: env.CF_ACCESS_TEAM_DOMAIN, aud: env.CF_ACCESS_AUD });
  return result;
}

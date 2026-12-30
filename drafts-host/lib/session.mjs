/* The drafts host's own gate.
   One password, one cookie, nothing else. The password is never stored: only a
   PBKDF2-SHA256 hash of it, salted, at the highest iteration count the Workers
   runtime accepts. Argon2 and bcrypt are not in that runtime without shipping
   WASM; PBKDF2 is what WebCrypto gives us, and the throttle below is the rest
   of the answer. The cookie is signed with HMAC-SHA256 and lives a month. */

/* Cloudflare refuses any single PBKDF2 call above 100,000 iterations, so one
   call cannot be made slow enough. The work is stacked instead: the output of
   each round is the input of the next, ten rounds deep, which is a million
   iterations of PBKDF2 for one password check. It costs about a fifth of a
   second on the one sign-in he does a month, and it puts an offline attack on
   a leaked hash back out of reach. Found by measuring on a deployed probe, not
   by reading documentation. */
const ITER = 100000;
const ROUNDS = 10;
const COOKIE = 'drafts_session';
const MAX_AGE = 60 * 60 * 24 * 30;

const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function parseHash(stored) {
  const [scheme, alg, iter, salt, hash] = String(stored || '').split('$');
  if (scheme !== 'pbkdf2' || alg !== 'sha256' || !iter || !salt || !hash) return null;
  const [count, rounds] = String(iter).split('x');
  const n = Number(count);
  const r = rounds === undefined ? 1 : Number(rounds);
  if (!Number.isFinite(n) || n <= 0 || !Number.isFinite(r) || r <= 0) return null;
  return { iter: n, rounds: r, salt: unb64(salt), hash: unb64(hash) };
}

export async function hashPassword(password, saltBytes, iter = ITER, rounds = ROUNDS) {
  const salt = saltBytes || crypto.getRandomValues(new Uint8Array(16));
  let material = enc.encode(password);
  for (let r = 0; r < rounds; r += 1) {
    const key = await crypto.subtle.importKey('raw', material, 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
    material = new Uint8Array(bits);
  }
  const label = rounds === 1 ? `${iter}` : `${iter}x${rounds}`;
  return `pbkdf2$sha256$${label}$${b64(salt)}$${b64(material)}`;
}

/* A constant-time compare, because a byte-by-byte one leaks how much of the
   hash the guess got right. */
function equal(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function checkPassword(password, stored) {
  const parsed = parseHash(stored);
  if (!parsed) return false;
  const candidate = await hashPassword(password, parsed.salt, parsed.iter, parsed.rounds);
  return equal(unb64(candidate.split('$')[4]), parsed.hash);
}

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}

export async function makeCookie(secret, now = Date.now()) {
  const exp = Math.floor(now / 1000) + MAX_AGE;
  const sig = await hmac(secret, `v1|${exp}`);
  return `${COOKIE}=${exp}.${sig}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${MAX_AGE}`;
}

export function clearCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

export async function readCookie(request, secret, now = Date.now()) {
  const raw = request.headers.get('cookie') || '';
  const found = raw.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`));
  if (!found) return null;
  const value = found.slice(COOKIE.length + 1);
  const [exp, sig] = value.split('.');
  if (!exp || !sig) return null;
  if (Number(exp) * 1000 < now) return null;
  const expected = await hmac(secret, `v1|${exp}`);
  return expected === sig ? { exp: Number(exp) } : null;
}

/* Five tries an hour per address. The count lives in the edge cache because a
   Worker keeps no state between requests; it is per-colo, which is enough to
   make guessing a password with no throttle into a slow, visible failure. */
export async function tooManyAttempts(ip) {
  const key = new Request(`https://rate-limit.internal/${encodeURIComponent(ip)}`);
  const cache = caches.default;
  const hit = await cache.match(key);
  const count = hit ? Number(await hit.text()) : 0;
  if (count >= 5) return true;
  await cache.put(key, new Response(String(count + 1), { headers: { 'cache-control': 'max-age=3600' } }));
  return false;
}

export async function clearAttempts(ip) {
  await caches.default.delete(new Request(`https://rate-limit.internal/${encodeURIComponent(ip)}`));
}

export const SESSION_MAX_AGE = MAX_AGE;

/* Who is asking. With one password there is one answer, but the endpoints that
   record an approval need a name to write beside it. */
export async function whoami(request, env) {
  const session = await readCookie(request, env.DRAFTS_SESSION_SECRET);
  if (!session) return { ok: false, reason: 'no session' };
  return { ok: true, email: env.DRAFTS_OWNER_EMAIL || 'owner' };
}

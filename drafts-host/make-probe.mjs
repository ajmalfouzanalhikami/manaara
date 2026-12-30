/* Builds a throwaway deployment that runs the real gate, so the gate can be
   proven in the place it will actually live rather than in a test file. The
   only changes are the two values that would come from project secrets; the
   code that decides is the code that ships. */
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from './lib/session.mjs';

const ROOT = new URL('.', import.meta.url).pathname;
const OUT = path.join(ROOT, 'probe');
const PROBE_SECRET = 'probe-session-secret-not-the-real-one';
const PROBE_PASSWORD = 'probe-password-123';
const PROBE_HASH = await hashPassword(PROBE_PASSWORD);

const copy = (from, to, edits = []) => {
  let s = fs.readFileSync(path.join(ROOT, from), 'utf8');
  for (const [a, b] of edits) {
    if (!s.includes(a)) throw new Error(`probe edit did not apply in ${from}: ${a}`);
    s = s.split(a).join(b);
  }
  fs.mkdirSync(path.dirname(path.join(OUT, to)), { recursive: true });
  fs.writeFileSync(path.join(OUT, to), s);
};

fs.rmSync(OUT, { recursive: true, force: true });

copy('lib/session.mjs', 'lib/session.mjs');
/* The same two modules the drafts build writes: the rules and the baseline,
   carried as code because the runtime has no filesystem. */
fs.copyFileSync(path.join(ROOT, '..', 'tools', 'fence-rules.mjs'), path.join(OUT, 'lib', 'fence-rules.mjs'));
fs.writeFileSync(
  path.join(OUT, 'lib', 'fence-baseline.mjs'),
  `export default ${JSON.stringify(JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'data', 'fence-baseline.json'), 'utf8')))};\n`,
);
copy('functions/_middleware.js', 'functions/_middleware.js', [
  ['if (!env.DRAFTS_SESSION_SECRET) {', 'if (!(env.DRAFTS_SESSION_SECRET || PROBE_SECRET)) {'],
  ['const session = await readCookie(request, env.DRAFTS_SESSION_SECRET);', 'const session = await readCookie(request, env.DRAFTS_SESSION_SECRET || PROBE_SECRET);'],
  ['import { readCookie }', `const PROBE_SECRET = ${JSON.stringify(PROBE_SECRET)};\nimport { readCookie }`],
  ["const OPEN = new Set(['/signin', '/signin/', '/api/signin', '/favicon.ico', '/robots.txt']);",
   "const OPEN = new Set(['/signin', '/signin/', '/api/signin', '/api/debug', '/api/fence-test', '/favicon.ico', '/robots.txt']);"],
]);
copy('functions/signin.js', 'functions/signin.js');
copy('functions/api/signin.js', 'functions/api/signin.js', [
  ['env.DRAFTS_PASSWORD_HASH', 'env.DRAFTS_PASSWORD_HASH || PROBE_HASH'],
  ['env.DRAFTS_SESSION_SECRET', 'env.DRAFTS_SESSION_SECRET || PROBE_SECRET'],
  ['import { checkPassword', `const PROBE_SECRET = ${JSON.stringify(PROBE_SECRET)};\nconst PROBE_HASH = ${JSON.stringify(PROBE_HASH)};\nimport { checkPassword`],
]);


/* A read-only check of what the runtime actually offers, so a failure can be
   named instead of guessed at. */
fs.mkdirSync(path.join(OUT, 'functions', 'api'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'functions', 'api', 'fence-test.js'), `
import { checkPages } from '../../lib/fence-rules.mjs';
import baseline from '../../lib/fence-baseline.mjs';

/* Does the build's own fence rule run here, with its baseline in the bundle?
   One page that must fail (its sources array and its refs fence disagree) and
   one that must pass. */
export async function onRequestGet() {
  const bad = ['---', JSON.stringify({ sources: ['book one', 'book two'] }), '---', ':::refs', '- book one', ':::', ''].join('\\n');
  const good = ['---', JSON.stringify({ sources: ['book one'] }), '---', ':::refs', '- book one', ':::', ''].join('\\n');
  return new Response(JSON.stringify({
    baselineSlugs: Object.keys(baseline).length,
    bad: checkPages([{ slug: 'probe/bad', raw: bad }], baseline),
    good: checkPages([{ slug: 'probe/good', raw: good }], baseline),
  }, null, 1), { headers: { 'content-type': 'application/json' } });
}
`);
fs.writeFileSync(path.join(OUT, 'functions', 'api', 'debug.js'), `
export async function onRequestGet({ request }) {
  const out = {};
  if (new URL(request.url).searchParams.get('reset') === '1') {
    const ip = request.headers.get('cf-connecting-ip') || 'unknown';
    await caches.default.delete(new Request('https://rate-limit.internal/' + encodeURIComponent(ip)));
    out.reset = ip;
  }
  const step = async (name, fn) => { try { out[name] = await fn(); } catch (e) { out[name] = 'THREW: ' + (e && e.message); } };
  await step('caches', () => typeof caches + '/' + typeof (caches && caches.default));
  await step('cacheMatch', async () => String(await caches.default.match(new Request('https://rate-limit.internal/x'))));
  await step('cachePut', async () => { await caches.default.put(new Request('https://rate-limit.internal/x'), new Response('1', { headers: { 'cache-control': 'max-age=3600' } })); return 'put ok'; });
  await step('btoa', () => btoa(String.fromCharCode(...new Uint8Array(4))));
  await step('pbkdf2-600000', async () => {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('x'), 'PBKDF2', false, ['deriveBits']);
    const t0 = Date.now();
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(16), iterations: 600000 }, key, 256);
    return 'bits ' + new Uint8Array(bits).length + ' in ' + (Date.now() - t0) + 'ms';
  });
  await step('pbkdf2-100000', async () => {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('x'), 'PBKDF2', false, ['deriveBits']);
    const t0 = Date.now();
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(16), iterations: 100000 }, key, 256);
    return 'bits ' + new Uint8Array(bits).length + ' in ' + (Date.now() - t0) + 'ms';
  });
  await step('pbkdf2-1000', async () => {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('x'), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(16), iterations: 1000 }, key, 256);
    return 'bits ' + new Uint8Array(bits).length;
  });
  return new Response(JSON.stringify(out, null, 1), { headers: { 'content-type': 'application/json' } });
}
`);

fs.writeFileSync(path.join(OUT, 'index.html'), '<!doctype html><meta charset="utf-8"><title>probe</title><p id="probe">this page is behind the gate</p>\n');
fs.mkdirSync(path.join(OUT, 'protected'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'protected', 'index.html'), '<!doctype html><meta charset="utf-8"><title>probe protected</title><p>signed in</p>\n');

/* The shapes a real article takes: a directory index, the file behind it, and
   a plain asset. If the middleware runs in front of routes but not in front of
   files, this is where a "closed" host leaks. */
for (const dir of ['aqeeda/nifaq', 'drafts']) {
  fs.mkdirSync(path.join(OUT, dir), { recursive: true });
  fs.writeFileSync(path.join(OUT, dir, 'index.html'), `<!doctype html><meta charset="utf-8"><title>${dir}</title><p>ARTICLE BODY ${dir}</p>\n`);
}
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'assets', 'probe.txt'), 'PLAIN ASSET BODY\n');
fs.writeFileSync(path.join(OUT, 'aqeeda', 'nifaq', 'plain.txt'), 'PLAIN FILE IN AN ARTICLE DIRECTORY\n');
console.log('probe written to drafts-host/probe');

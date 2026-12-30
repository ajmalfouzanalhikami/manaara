/* Does the middleware actually close the door? Signed out must reach nothing,
   API included; signed in must reach the page. */
import { onRequest } from './functions/_middleware.js';
import { makeCookie } from './lib/session.mjs';

const secret = 'test-secret-not-the-real-one';
const env = { DRAFTS_SESSION_SECRET: secret, DRAFTS_OWNER_EMAIL: 'owner@example' };
let pass = 0, fail = 0;
const ok = (n, c) => { c ? (pass++, console.log('ok   ', n)) : (fail++, console.log('FAIL ', n)); };
const reached = () => new Response('the page', { status: 200 });

async function call(path, cookie) {
  const headers = cookie ? { cookie } : {};
  const request = new Request(`https://drafts.example${path}`, { headers });
  return onRequest({ request, env, next: async () => reached() });
}

const cookie = (await makeCookie(secret)).split(';')[0];

for (const path of ['/aqeeda/nifaq/', '/drafts/', '/aqeeda/nifaq/index.html']) {
  const r = await call(path);
  ok(`signed out: ${path} redirects to sign-in`, r.status === 302 && (r.headers.get('location') || '').includes('/signin?next='));
}
for (const path of ['/api/approve', '/api/reject', '/api/save-blocks', '/api/draft']) {
  const r = await call(path);
  ok(`signed out: ${path} is refused with 401`, r.status === 401);
}
ok('signed in: the article is served', (await call('/aqeeda/nifaq/', cookie)).status === 200);
ok('signed in: the drafts index is served', (await call('/drafts/', cookie)).status === 200);
ok('the sign-in page itself is reachable signed out', (await call('/signin')).status === 200);
ok('the sign-in endpoint is reachable signed out', (await call('/api/signin')).status === 200);
ok('a forged cookie does not open the door', (await call('/drafts/', 'drafts_session=9999999999.deadbeef')).status === 302);
const loc = (await call('/aqeeda/nifaq/?x=1')).headers.get('location');
ok('the redirect keeps where he was going', loc === 'https://drafts.example/signin?next=%2Faqeeda%2Fnifaq%2F%3Fx%3D1');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

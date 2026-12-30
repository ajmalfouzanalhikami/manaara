/* The gate's own tests. No framework: run it with node. */
import { hashPassword, checkPassword, makeCookie, readCookie, whoami, parseHash } from './lib/session.mjs';

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log('ok   ', name); } else { fail++; console.log('FAIL ', name); } };

const secret = 'test-secret-not-the-real-one';
const hash = await hashPassword('correct horse battery staple');
ok('hash has the documented shape', /^pbkdf2\$sha256\$100000x10\$[^$]+\$[^$]+$/.test(hash));
ok('the password verifies', await checkPassword('correct horse battery staple', hash));
ok('a wrong password does not', !(await checkPassword('correct horse battery stapl', hash)));
ok('an empty password does not', !(await checkPassword('', hash)));
ok('a malformed stored hash fails closed', !(await checkPassword('x', 'garbage')));
ok('a one-round hash of the same password does not verify against a ten-round one', !(await checkPassword('correct horse battery staple', hash.replace('100000x10','100000'))))
ok('two hashes of the same password differ (salt)', (await hashPassword('same')) !== (await hashPassword('same')));

const setCookie = await makeCookie(secret);
const cookie = setCookie.split(';')[0];
const withCookie = new Request('https://drafts.example/aqeeda/nifaq/', { headers: { cookie } });
const session = await readCookie(withCookie, secret);
ok('a fresh cookie verifies', Boolean(session));
ok('a cookie signed with another secret is refused', !(await readCookie(withCookie, 'rotated-secret')));
ok('an expired cookie is refused', !(await readCookie(withCookie, secret, Date.now() + 31 * 24 * 3600 * 1000)));
const tampered = cookie.replace(/=([0-9]+)\./, (m, exp) => `=${Number(exp) + 86400}.`);
ok('the tamper actually changed the expiry', tampered !== cookie);
ok('a tampered expiry is refused', !(await readCookie(new Request('https://x/', { headers: { cookie: tampered } }), secret)));
ok('a tampered signature is refused', !(await readCookie(new Request('https://x/', { headers: { cookie: cookie.slice(0, -2) + 'aa' } }), secret)));
ok('no cookie means no session', !(await readCookie(new Request('https://x/'), secret)));
ok('whoami names the owner', (await whoami(withCookie, { DRAFTS_SESSION_SECRET: secret, DRAFTS_OWNER_EMAIL: 'a@b' })).email === 'a@b');
ok('whoami refuses without a cookie', !(await whoami(new Request('https://x/'), { DRAFTS_SESSION_SECRET: secret })).ok);
ok('cookie flags are all set', /HttpOnly/.test(setCookie) && /Secure/.test(setCookie) && /SameSite=Strict/.test(setCookie) && /Max-Age=2592000/.test(setCookie));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

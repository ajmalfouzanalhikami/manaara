import assert from 'node:assert';
import crypto from 'node:crypto';
import { verifyAccessJwt } from './lib/access.mjs';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = publicKey.export({ format: 'jwk' });
const certs = { keys: [{ ...jwk, kid: 'test-key' }] };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

function sign(payload, kid = 'test-key') {
  const head = b64({ alg: 'RS256', kid, typ: 'JWT' });
  const body = b64(payload);
  const sig = crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), privateKey).toString('base64url');
  return `${head}.${body}.${sig}`;
}

const now = Math.floor(Date.now() / 1000);
const good = sign({ aud: ['aud-1'], email: 'ocsioh@mail.instinct.com', exp: now + 60 });
const opts = { teamDomain: 'https://x.cloudflareaccess.com', aud: 'aud-1', now, certs };

assert.equal((await verifyAccessJwt(good, opts)).ok, true, 'a correctly signed token passes');
assert.equal((await verifyAccessJwt(good, opts)).email, 'ocsioh@mail.instinct.com');
assert.equal((await verifyAccessJwt(sign({ aud: ['aud-1'], exp: now + 60 }, 'other-key'), opts)).reason, 'unknown signing key');
assert.equal((await verifyAccessJwt(sign({ aud: ['aud-2'], exp: now + 60 }), opts)).reason, 'wrong audience');
assert.equal((await verifyAccessJwt(sign({ aud: ['aud-1'], exp: now - 10 }), opts)).reason, 'expired');
assert.equal((await verifyAccessJwt('', opts)).reason, 'no token');
const tampered = good.split('.'); tampered[1] = b64({ aud: ['aud-1'], exp: now + 60, email: 'someone@else' });
assert.equal((await verifyAccessJwt(tampered.join('.'), opts)).reason, 'bad signature', 'an edited payload fails');
console.log('access.mjs: all assertions pass');

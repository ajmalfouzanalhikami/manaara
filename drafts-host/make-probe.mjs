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
copy('functions/_middleware.js', 'functions/_middleware.js', [
  ['if (!env.DRAFTS_SESSION_SECRET) {', 'if (!(env.DRAFTS_SESSION_SECRET || PROBE_SECRET)) {'],
  ['const session = await readCookie(request, env.DRAFTS_SESSION_SECRET);', 'const session = await readCookie(request, env.DRAFTS_SESSION_SECRET || PROBE_SECRET);'],
  ['import { readCookie }', `const PROBE_SECRET = ${JSON.stringify(PROBE_SECRET)};\nimport { readCookie }`],
]);
copy('functions/signin.js', 'functions/signin.js');
copy('functions/api/signin.js', 'functions/api/signin.js', [
  ['env.DRAFTS_PASSWORD_HASH', 'env.DRAFTS_PASSWORD_HASH || PROBE_HASH'],
  ['env.DRAFTS_SESSION_SECRET', 'env.DRAFTS_SESSION_SECRET || PROBE_SECRET'],
  ['import { checkPassword', `const PROBE_SECRET = ${JSON.stringify(PROBE_SECRET)};\nconst PROBE_HASH = ${JSON.stringify(PROBE_HASH)};\nimport { checkPassword`],
]);

fs.writeFileSync(path.join(OUT, 'index.html'), '<!doctype html><meta charset="utf-8"><title>probe</title><p id="probe">this page is behind the gate</p>\n');
fs.mkdirSync(path.join(OUT, 'protected'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'protected', 'index.html'), '<!doctype html><meta charset="utf-8"><title>probe protected</title><p>signed in</p>\n');
fs.writeFileSync(path.join(OUT, 'PROBE-PASSWORD.txt'), PROBE_PASSWORD + '\n');
console.log('probe written to drafts-host/probe');

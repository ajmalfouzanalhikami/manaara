/* CLI over fence-guard.mjs.

   check.py calls this so a page is only reported clean when the same rules the
   build refuses on agree. A page can never again pass the checker and fail the
   deploy because the two read the page differently.

   Usage: node tools/guard-cli.mjs <page.md> [...]
   Prints GUARD FAIL <path> and one code per line; exits 1 if any page carries a
   fault its data/fence-baseline.json entry does not already record.
*/
import fs from 'node:fs';
import path from 'node:path';
import { codesOf } from './fence-guard.mjs';

let baseline = {};
try {
  baseline = JSON.parse(fs.readFileSync('data/fence-baseline.json', 'utf8'));
} catch {
  baseline = {};
}

let bad = 0;
for (const f of process.argv.slice(2)) {
  const raw = fs.readFileSync(f, 'utf8');
  const slug = path.basename(f, '.md');
  const known = new Set(baseline[slug] || []);
  const fresh = codesOf(raw).filter((c) => !known.has(c));
  if (fresh.length) {
    bad += 1;
    console.log('GUARD FAIL ' + f);
    for (const c of fresh) console.log('   - guard: ' + c);
  }
}
process.exit(bad ? 1 : 0);

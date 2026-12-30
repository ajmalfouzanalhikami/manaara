/* Parse every Function and library module before a deploy can happen.
   The deploy that published the drafts failed for a different reason, but the
   one after it failed because a malformed object literal reached the bundler
   and the only place that error showed up was a log nobody could read. A parse
   here costs a second and turns that into a failed build with a line number. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = new URL('.', import.meta.url).pathname;
const files = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(mjs|js)$/.test(e.name)) files.push(p);
  }
};
for (const d of ['functions', 'lib']) walk(path.join(ROOT, d));

let bad = 0;
for (const f of files) {
  try {
    new vm.SourceTextModule(fs.readFileSync(f, 'utf8'), { identifier: f });
  } catch (e) {
    bad += 1;
    console.error(`PARSE FAIL ${path.relative(ROOT, f)}: ${e.message}`);
  }
}
console.log(`parsed ${files.length} module(s), ${bad} failure(s)`);
process.exit(bad ? 1 : 0);

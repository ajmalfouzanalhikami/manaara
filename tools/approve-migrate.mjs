#!/usr/bin/env node
/* One-time: every article that is already public gets approved: true, with the
   date it already carried, and joins his review queue. Run once; harmless if
   run again, because it only fills in what is missing. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'site.json'), 'utf8'));
let changed = 0;
for (const s of (cfg.sections || [])) {
  const dir = path.join(ROOT, 'content', s.dir);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
    const p = path.join(dir, f);
    const src = fs.readFileSync(p, 'utf8');
    const m = src.match(/^---\n([\s\S]*?)\n---\n/);
    if (!m) continue;
    let meta;
    try { meta = JSON.parse(m[1]); } catch { continue; }
    if (meta.approved === true) continue;
    const out = { ...meta };
    const keys = Object.keys(meta);
    const rebuilt = {};
    for (const k of keys) rebuilt[k] = meta[k];
    rebuilt.approved = true;
    rebuilt.approvedAt = meta.updated || new Date().toISOString().slice(0, 10);
    if (!rebuilt.review) rebuilt.review = 'pending';
    const line = JSON.stringify(rebuilt);
    fs.writeFileSync(p, src.replace(m[0], `---\n${line}\n---\n`));
    changed++;
  }
}
console.log(`approved ${changed} article(s) that were already public`);

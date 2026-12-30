/* Reference provenance.
   Every bullet in a :::refs fence has to say where it came from and who checked
   it. The fault this exists for is not a wrong reference - it is a reference
   nobody owns: a citation that arrived with a draft, looked like the rest, and
   was never seen by anyone. A status field alone cannot catch that, because a
   row that says "confirmed" with no brief behind it is the same fault with
   better paperwork. So the brief name is required and has to be declared in
   data/briefs-index.json, which is where a desk records the packs it holds.

   Shape of data/refs-provenance.json:
     {
       "pages": {
         "marupadi/ithreyum-hadees-engine-labhichu": [
           {"ref": "തഹ്ദീബ് അൽ-കമാൽ 19/96-97", "brief": "bukhari-03.md", "status": "confirmed"}
         ]
       }
     }
   status is confirmed, wrong, unseen or unowned. unseen means a brief exists
   and nobody has read the page behind it; unowned means no brief exists at all
   - articles 1 to 3 were written before the first brief did. Both fail, and
   they are counted apart because they are different facts about the site. A page with no entry, a bullet with no
   row, a row naming a brief the index does not declare, an unseen row and a
   wrong row are all faults. Pages already carrying unowned references are
   grandfathered in data/refs-provenance-baseline.json, so the class cannot grow
   and shrinks as rows are added. The baseline is only ever changed by a
   hand-written commit that says which ids it adds and why; there is no
   environment variable that rewrites it, because a one-line switch that
   grandfathers everything is the hole under the whole gate. */
import fs from 'node:fs';

export function refsLinesOf(body) {
  const out = [];
  const lines = String(body || '').split('\n');
  let inFence = false;
  for (const raw of lines) {
    const s = raw.trim();
    if (s === ':::refs') { inFence = true; continue; }
    if (inFence && s === ':::') { inFence = false; continue; }
    if (inFence && s.startsWith('- ')) out.push(s.slice(2).trim());
  }
  return out;
}

/* A reference is identified by what it cites, not by how the line is typed.
   "അൽ-ഹുജുറാത്ത് 49:6, 49:12" and "ഖുർആൻ അൽ-ഹുജുറാത്ത് 49:6, 49:12" are the
   same two verses, so they are the same row; a page that adds a verse it did not
   cite before is a new identity and needs a new row. Without this the guard
   blocked corrections, which is worse than the fault it was built for. */
const PREFIX = new Set(['ഖുർആൻ', 'ഖുർആനിൽ', 'ഖുർആനിന്റെ', 'അൽ', 'അൽ-', 'സൂറ', 'സൂറ:', 'സൂറത്ത്']);
export function identityOf(ref) {
  let s = String(ref || '');
  s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');   // a link counts by its label
  s = s.replace(/^\s*\d+\s*[.)]\s*/, '');            // a list number is not a citation
  const verses = [...s.matchAll(/(\d+)\s*:\s*(\d+)(?:\s*[-–]\s*(\d+))?/g)]
    .map((m) => (m[3] ? `${m[1]}:${m[2]}-${m[3]}` : `${m[1]}:${m[2]}`));
  if (verses.length) return 'v' + [...new Set(verses)].sort().join('+');
  const words = s
    .replace(/[\d:.,;()[\]"“”'’/\\|]+/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w && !PREFIX.has(w));
  return 'w' + words.join(' ').toLowerCase();
}

export function checkProvenance(pagesIn, provenancePath, briefsPath, baselinePath) {
  let prov = { pages: {} };
  try { prov = JSON.parse(fs.readFileSync(provenancePath, 'utf-8')); } catch { prov = { pages: {} }; }
  let briefs = { briefs: {} };
  try { briefs = JSON.parse(fs.readFileSync(briefsPath, 'utf-8')); } catch { briefs = { briefs: {} }; }
  let baseline = [];
  try { baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf-8')); } catch { baseline = []; }
  const baseSet = new Set(baseline);
  const declared = new Set(Object.keys(briefs.briefs || {}));
  const violations = [];
  const seen = new Set();
  let refs = 0;
  let pages = 0;
  for (const p of pagesIn) {
    const key = `${p.section ? p.section + '/' : ''}${p.slug}`;
    const lines = refsLinesOf(p.body);
    if (!lines.length) continue;
    pages += 1;
    const rows = (prov.pages && prov.pages[key]) || [];
    for (const ref of lines) {
      refs += 1;
      /* The code is part of the id on purpose: a row that moves from no-row to
         unseen has changed what the site knows about the reference, and a
         baseline keyed on the line alone would grandfather the new state
         silently. */
      const ident = identityOf(ref);
      const id = `${key}::${ident}`;
      seen.add(id);
      const row = rows.find((r) => identityOf(r.ref) === ident);
      if (!row) { violations.push({ id, key, ref, code: 'no-row' }); continue; }
      const status = String(row.status || '').trim();
      const brief = String(row.brief || '').trim();
      /* unowned is the honest row for a page written before any brief existed:
         there is no filename to name, and inventing one would be the fault the
         guard exists to catch. Every other status has to produce its brief. */
      /* A brief says where the article's material came from. A dated verification
         says someone opened the place and read it - desk, date, and the edition
         the page number belongs to. They are different kinds of evidence, so a
         row may name either, and a row that names neither fails. */
      const ver = row.verification || null;
      if (status !== 'unowned') {
        const hasBrief = Boolean(brief);
        const hasVer = ver && String(ver.desk || '').trim() && String(ver.date || '').trim() && String(ver.edition || '').trim();
        if (!hasBrief && !hasVer) { violations.push({ id, key, ref, code: 'no-source' }); continue; }
        if (hasBrief && !declared.has(brief)) { violations.push({ id, key, ref, code: 'brief-not-held' }); continue; }
      }
      if (status === 'unseen') violations.push({ id, key, ref, code: 'unseen' });
      else if (status === 'wrong') violations.push({ id, key, ref, code: 'wrong' });
      else if (status === 'unowned') violations.push({ id, key, ref, code: 'unowned' });
      else if (status !== 'confirmed') violations.push({ id, key, ref, code: 'no-status' });
    }
  }
  for (const v of violations) { v.id = `${v.id}::${v.code}`; seen.add(v.id); }
  const fresh = violations.filter((v) => !baseSet.has(v.id));
  return { pages, refs, violations, fresh, baselineCount: baseSet.size, stale: [...baseSet].filter((id) => !seen.has(id)).length };
}

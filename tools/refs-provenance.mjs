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
   and shrinks as rows are added. REFS_PROV_BASELINE_WRITE=1 rewrites it. */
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
      const id = `${key}::${ref}`;
      seen.add(id);
      const row = rows.find((r) => String(r.ref || '').trim() === ref);
      if (!row) { violations.push({ id, key, ref, code: 'no-row' }); continue; }
      const status = String(row.status || '').trim();
      const brief = String(row.brief || '').trim();
      /* unowned is the honest row for a page written before any brief existed:
         there is no filename to name, and inventing one would be the fault the
         guard exists to catch. Every other status has to produce its brief. */
      if (status !== 'unowned') {
        if (!brief) { violations.push({ id, key, ref, code: 'no-brief' }); continue; }
        if (!declared.has(brief)) { violations.push({ id, key, ref, code: 'brief-not-held' }); continue; }
      }
      if (status === 'unseen') violations.push({ id, key, ref, code: 'unseen' });
      else if (status === 'wrong') violations.push({ id, key, ref, code: 'wrong' });
      else if (status === 'unowned') violations.push({ id, key, ref, code: 'unowned' });
      else if (status !== 'confirmed') violations.push({ id, key, ref, code: 'no-status' });
    }
  }
  for (const v of violations) { v.id = `${v.id}::${v.code}`; seen.add(v.id); }
  if (process.env.REFS_PROV_BASELINE_WRITE) {
    fs.writeFileSync(baselinePath, JSON.stringify([...new Set(violations.map((v) => v.id))].sort(), null, 1) + '\n');
  }
  const fresh = violations.filter((v) => !baseSet.has(v.id));
  return { pages, refs, violations, fresh, baselineCount: baseSet.size, stale: [...baseSet].filter((id) => !seen.has(id)).length };
}

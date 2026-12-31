/* Fence guard: the mechanical faults that used to be swept up nightly.

   The rules are the ones the checker test suite pins (18 shapes, one fixture
   page each). They are applied here as a ratchet, not a clean-up: every page
   that carries a fault today is listed with its codes in
   data/fence-baseline.json, and the build refuses only a page that carries a
   fault its baseline entry does not already record. So the class cannot grow,
   and it shrinks as pages are fixed and their baseline entries are removed.

   Judgement faults are deliberately not here: a fence that lists a verse the
   page never shows, Arabic set as a plain paragraph, and a quote whose number
   sits only in the fence all need a person to read the page. This guard does
   not pretend to decide them.
*/
import fs from 'node:fs';
import path from 'node:path';

const ARABIC = /[\u0600-\u06FF]/;
const VERSE_QUOTE = /^>+\s*V:(\d+):(\d+)\s*$/gm;
const AYAH_DIRECTIVE = /^:::ayah\s+(?:\S+\s+)?(\d+):(\d+)\s*$/gm;
const EM_DASH = '\u2014';
const LIGATURE_BAD = 'ഇസ്ലാം';

function fenceLines(body) {
  if (!body.includes(':::refs')) return [];
  const block = body.split(':::refs')[1].split(':::')[0];
  return block.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2).trim());
}

function shownVerses(body) {
  const out = new Set();
  for (const m of body.matchAll(VERSE_QUOTE)) out.add(`${m[1]}:${m[2]}`);
  for (const m of body.matchAll(AYAH_DIRECTIVE)) out.add(`${m[1]}:${m[2]}`);
  // the older convention: the Arabic as a quote with its surah reference nearby
  const lines = body.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (!ARABIC.test(lines[i])) continue;
    const s = lines[i].trim();
    if (s.startsWith(':::') || s.startsWith('-')) continue;
    if (/^>+\s*V:/.test(s)) continue;
    for (let j = Math.max(0, i - 1); j < Math.min(lines.length, i + 7); j++) {
      const ref = lines[j];
      if (ref.includes('സൂറ') || ref.includes('അധ്യായം')) {
        for (const m of ref.matchAll(/(\d+):(\d+)/g)) out.add(`${m[1]}:${m[2]}`);
        break;
      }
    }
  }
  return out;
}

function listedVerses(fence) {
  const out = new Set();
  for (const line of fence) {
    if (!line.includes('ഖുർആൻ')) continue;
    // A refs line may name a range: 8:5-6 covers 8:5 and 8:6. Reading only the
    // first number calls the second verse unlisted and fails a correct page.
    for (const m of line.matchAll(/(\d+):(\d+)(?:\s*[-–]\s*(\d+))?/g)) {
      out.add(`${m[1]}:${m[2]}`);
      if (m[3]) for (let a = +m[2] + 1; a <= +m[3]; a += 1) out.add(`${m[1]}:${a}`);
    }
  }
  return out;
}

export function codesOf(raw) {
  const codes = [];
  const m = raw.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return ['no-frontmatter'];
  let meta = {};
  try {
    meta = JSON.parse(m[1]);
  } catch {
    return ['bad-frontmatter'];
  }
  const body = raw.slice(m[0].length);
  const fence = fenceLines(body);
  const shown = shownVerses(body);
  const listed = listedVerses(fence);
  if ((body.match(/^:::refs\s*$/gm) || []).length > 1) codes.push('duplicate-fence');
  if (body.includes(':::refs') && fence.length === 0) codes.push('empty-fence');
  if (Array.isArray(meta.sources) && meta.sources.length && !body.includes(':::refs')) codes.push('missing-fence');
  if (body.includes(':::refs') && meta.sources === undefined) codes.push('missing-sources');
  if (Array.isArray(meta.sources) && fence.length && JSON.stringify(meta.sources) !== JSON.stringify(fence)) {
    codes.push('sources-mismatch');
  }
  for (const v of shown) if (!listed.has(v)) codes.push(`shown-not-listed:${v}`);
  if (raw.includes(EM_DASH)) codes.push('em-dash');
  if (raw.includes(LIGATURE_BAD)) codes.push('ligature');
  return codes.sort();
}

/* The baseline is a to-do list, so the build has to be able to see the items
   that are done. A row whose fault no longer exists is stale: the page is fixed
   and the exemption stayed behind, which means a page that regresses later
   passes silently behind it. This reports those rows; it never edits them. */
export function staleBaseline(pages, baselinePath) {
  if (!fs.existsSync(baselinePath)) return [];
  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  const current = new Set();
  for (const p of pages) {
    let raw;
    if (typeof p.raw === 'string') raw = p.raw;
    else if (p.file && fs.existsSync(p.file)) raw = fs.readFileSync(p.file, 'utf8');
    else raw = '---\n' + JSON.stringify({ sources: p.sources }) + '\n---\n' + (p.body || '');
    for (const c of codesOf(raw)) current.add(`${p.slug}::${c}`);
  }
  const stale = [];
  for (const [slug, codes] of Object.entries(baseline)) {
    for (const code of codes) if (!current.has(`${slug}::${code}`)) stale.push({ slug, code });
  }
  return stale;
}

export function guardFences(pages, baselinePath) {
  let baseline = {};
  if (fs.existsSync(baselinePath)) {
    baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  }
  const violations = [];
  for (const p of pages) {
    // Never reconstruct a path: use the file the loader assigned, and if there is
    // none, build the text from the page object the build has already parsed. A
    // page whose slug and filename disagree (mahasin/tawhid.md carries the slug
    // tawhid-simple) is exactly what a reconstructed path gets wrong.
    let raw;
    if (typeof p.raw === 'string') {
      raw = p.raw;
    } else if (p.file && fs.existsSync(p.file)) {
      raw = fs.readFileSync(p.file, 'utf8');
    } else {
      raw = '---\n' + JSON.stringify({ sources: p.sources }) + '\n---\n' + (p.body || '');
    }
    const known = new Set(baseline[p.slug] || []);
    for (const c of codesOf(raw)) {
      if (!known.has(c)) violations.push({ slug: p.slug, code: c });
    }
  }
  return violations;
}

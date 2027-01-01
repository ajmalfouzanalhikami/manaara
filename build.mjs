#!/usr/bin/env node
/* Manaara static site builder — no dependencies. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stepRow } from './figs.mjs';
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import { guardFences, staleBaseline } from './tools/fence-guard.mjs';
import { checkProvenance } from './tools/refs-provenance.mjs';
import { checkFenceRegression } from './tools/fence-regression.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
/* --drafts builds the review copy: the same site, the same templates, but with
   content/drafts/ folded in and the output in dist-drafts/ for the drafts host.
   It is the only mode that reads content/drafts/, so a draft has no URL, no
   sitemap line and no feed item on the public site. */
const DRAFT_MODE = process.argv.includes('--drafts');
const DIST = path.join(ROOT, DRAFT_MODE ? 'dist-drafts' : 'dist');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'site.json'), 'utf8'));

/* Every key a section carries must be one the build reads. "empty": true used to
   sit on five sections and was read nowhere; this refuses that class of key. */
const SECTION_KEYS = new Set(['dir', 'title', 'short', 'desc', 'intro', 'eras', 'course', 'shell', 'topics', 'subsections', 'heroButton', 'groups']);
for (const s of (cfg.sections || [])) {
  for (const k of Object.keys(s)) {
    if (!SECTION_KEYS.has(k)) throw new Error(`site.json: section "${s.dir}" carries the key "${k}", which the build does not read. Add it to the build or remove it.`);
  }
}

/* ---------- one ordered tree: 13 top-level sections, subsections under them ---------- */
const TREE = cfg.tree || [];
const PARENT = (() => {
  const m = new Map();
  for (const t of TREE) for (const sub of (t.subs || [])) m.set(sub, t.dir);
  return m;
})();
let TOP = [];            /* visible sections, in order; filled once pages are loaded */
let NUM = new Map();     /* dir -> its number among visible sections */
const sectionByDir = (d) => SECTIONS.find((x) => x.dir === d);
function topOf(dir) { return PARENT.get(dir) || dir; }
const AUDIENCE = new Set(['sthree', 'kids']);
const SIDRA_URL = 'https://sidra-women.pages.dev/';
const RUMMAN_URL = 'https://rumman-kids.pages.dev/';
const audienceUrl = (dir) => dir === 'sthree' ? SIDRA_URL : dir === 'kids' ? RUMMAN_URL : null;
function treeNumber(dir) { return AUDIENCE.has(topOf(dir)) ? '' : (NUM.get(topOf(dir)) || 99); }
function treeLabel(dir) { if (dir === 'kids') return 'റുമ്മാൻ'; if (dir === 'sthree') return 'സിദ്ര'; const s = sectionByDir(dir); return s ? s.title : dir; }
function treeShort(dir) { if (dir === 'kids') return 'കുട്ടികൾക്ക്'; if (dir === 'sthree') return 'വനിതകൾക്ക്'; const s = sectionByDir(dir); return s ? s.short : dir; }
function treeCount(dir) { if (dir === 'kids') return kidsPages.length; return pagesIn(dir).length; }

const QUIZ = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'quizzes.json'), 'utf8'));
const EXERCISES = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'exercises.json'), 'utf8'));
const LOGO = '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">'
  + '<g fill="var(--accent)"><path d="M18 58h28v-4H18z"/><path d="M23 54 25 28h14l2 26z"/><path d="M27.5 24h9l.8 4h-10.6z"/></g>'
  + '<g fill="var(--gold)"><path d="M19.6 19.6h24.8v4.8H19.6z"/><path d="M28.4 19.6 32 8l3.6 11.6z"/><circle cx="32" cy="6" r="2.2"/></g></svg>';
const BASE = (cfg.baseUrl || '').replace(/\/+$/, '');
const SECTIONS = cfg.sections;
const BUILD_DATE = new Date().toISOString().slice(0, 10);

/* ---------- citation data (exact Arabic + Malayalam, verified) ---------- */
const QFULL_EARLY = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'quran-full.json'), 'utf8'));
const SURA_ML = new Map(QFULL_EARLY.suras.map((s) => [s.n, s.name_ml]));
/* One stream only: QuranEnc Uthmani + Kunhi Muhammad Malayalam, all 6,236 ayahs.
   A second edition must never sit behind a merge and override some verses. */
const QURAN = Object.fromEntries(
  QFULL_EARLY.ayahs.map((v) => [`${v.s}:${v.a}`, { ref: `${v.s}:${v.a}`, ar: v.ar, ml: v.ml, caption: `${SURA_ML.get(v.s)} ${v.s}:${v.a}` }])
);
const HADITH = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'hadith.json'), 'utf8'));

/* ---------- pages that are not content ----------
   A page kept in the repo as a reference for building new blocks is not
   published. It is named here rather than given a date, so the file stays
   exactly as it was written and the build is the only thing keeping it out. If
   this rule ever stops matching, that page has no updated date and the dates
   guard stops the build instead of quietly serving it with a build date. */
/* 'nabi' is unpublished on request: its hadith fences render as a bare label
   and two sections that carry its whole case are empty blocks. Remove it from
   this set when the desk has filled them. */
const INTERNAL_SLUGS = new Set(['elements-demo']);

/* ---------- content loading ---------- */
function parseFile(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) throw new Error('Missing JSON frontmatter: ' + file);
  let meta;
  try { meta = JSON.parse(m[1]); } catch (e) { throw new Error('Bad frontmatter JSON in ' + file + ': ' + e.message); }
  const body = (m[2] || '').trim();
  checkFences(body, file);
  checkCitations(body, file);
  return { meta, body };
}

/* Every ::: block must open once and close once. A desk file that doubles the
   opener (:::ayah :::ayah <ref>) leaves a stray closer that swallows the next
   section, and a page must never publish like that. This fails the build. */
function checkFences(body, file) {
  const lines = String(body || '').split('\n');
  let depth = 0;
  const bad = [];
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i].trim();
    if (!s.startsWith(':::')) continue;
    if (s === ':::') {
      if (depth === 0) bad.push(`line ${i + 1}: closer that closes nothing`);
      else depth--;
      continue;
    }
    /* A closer with the next paragraph glued to it: "::: അതായത് ...". No
       opener on this site takes a space after the colons, so this shape is
       always a lost newline, and it reads as a paragraph inside a verse block
       rather than as a fault. Name it instead of letting it fall out as
       "block left open" three screens later. */
    if (/^:::\s+\S/.test(s)) {
      bad.push(`line ${i + 1}: closer with text glued after it "${s.slice(0, 48)}" - put the text on its own line`);
      depth++;
      continue;
    }
    if (s.indexOf(':::', 3) !== -1) bad.push(`line ${i + 1}: doubled opener "${s.slice(0, 48)}"`);
    depth++;
  }
  if (depth > 0) bad.push(`${depth} block(s) left open`);
  if (bad.length) throw new Error(`Broken ::: block in ${file}\n  ` + bad.join('\n  '));
}

/* ---------- citations the renderer would print as words ----------
   A verse or hadith is only rendered when the blockquote is exactly one line:
   "> V:9:25" or "> H:b3166". Everything else - a space after the colon, a
   collection written inside the key, a bare line with no ">", or two
   references stacked in one blockquote - comes out as literal text where a
   verse should be, which is a fault a reader sees and a build never did.
   Collected here and failed after every page is read, so the count prints. */
const BAD_CITATIONS = [];
function checkCitations(body, file) {
  const lines = String(body || '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    const quoted = raw.startsWith('>');
    const s = quoted ? raw.replace(/^>\s?/, '') : raw;
    const bad = (why) => BAD_CITATIONS.push(`${file}:${i + 1} "${raw}" (${why})`);
    if (/^V:\s+\d+\s*:\s*\d+$/.test(s)) { bad('space after the colon'); continue; }
    if (/^H:[a-z]+\s*:\s*\d+$/i.test(s)) { bad('collection written inside the key'); continue; }
    const isCite = /^V:\d+:\d+$/.test(s) || /^H:[a-z0-9]+$/i.test(s);
    if (!isCite) continue;
    if (!quoted) { bad('no ">" so it renders as a paragraph'); continue; }
    let more = 0;
    for (let j = i + 1; j < lines.length && lines[j].trim().startsWith('>'); j++) more++;
    if (more > 0) bad('stacked blockquote, the whole quote renders as text');
  }
}


/* ---------- page metadata: every page carries its own description ----------
   A page's description is its own first prose sentence, trimmed at a word
   boundary. A description shared by two pages is worse than none, so a shared
   one is replaced the same way. Two pages with one title get the section
   appended, never a number. */
const stripMd = (t) => t
  .replace(/`([^`]*)`/g, '$1')
  .replace(/==([^=]+)==/g, '$1')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/\*\*|__|\*|_/g, '')
  .replace(/\s+/g, ' ')
  .trim();
function trimDesc(s, max = 158) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  let cut = s.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  if (sp > 70) cut = cut.slice(0, sp);
  return cut.replace(/[\s,;:.]+$/, '') + '\u2026';
}
function firstProse(body) {
  let out = '';
  for (const raw of String(body || '').split(/\n\s*\n/)) {
    const t = raw.trim();
    if (!t) continue;
    if (/^(#{1,6}\s|:::|\||>|[-*+]\s|\d+[.)]\s|!\[|<|\{\{|@@)/.test(t)) continue;
    const plain = stripMd(t);
    if (plain.length < 25) continue;
    out = out ? `${out} ${plain}` : plain;
    if (out.length >= 110) break;
  }
  return out;
}
function assignMeta(list, sectionTitleOf, subLabelOf) {
  const _fp = new Map();
  const FP = (p) => { let v = _fp.get(p); if (v === undefined) { v = firstProse(p.body); _fp.set(p, v); } return v; };
  const descCount = new Map();
  const titleCount = new Map();
  for (const p of list) {
    if (p.desc) descCount.set(p.desc, (descCount.get(p.desc) || 0) + 1);
    titleCount.set(p.title, (titleCount.get(p.title) || 0) + 1);
  }
  const used = new Set();
  for (const p of list) {
    const own = FP(p);
    let d = p.desc && descCount.get(p.desc) === 1 ? p.desc : '';
    if (!d) d = trimDesc(own);
    if (!d) d = trimDesc(p.title);
    if (used.has(d)) d = trimDesc(`${p.title}: ${own}`);
    if (used.has(d)) {
      /* the counter must fit inside the window, or trimming keeps returning the
         same string and this loop never ends: bound the base first. */
      const base = trimDesc(`${p.title}: ${own}`, 140) || trimDesc(p.title, 140);
      let n = 2;
      d = base;
      while (used.has(d)) d = `${base} (${n++})`;
      DESC_NUMBERED.push(`${p.section || ''}/${p.slug}`);
    }
    used.add(d);
    p.desc = d;
    if (!p.desc) throw new Error(`Page without a description: ${p.section || ''}/${p.slug}`);
  }
  /* two pages with one title: make it specific with the section, then the
     subtopic or era, then the page's own summary. Never a number. */
  const eff = (p) => p.seoTitle || p.title;
  for (let pass = 0; pass < 5; pass++) {
    const counts = new Map();
    for (const p of list) counts.set(eff(p), (counts.get(eff(p)) || 0) + 1);
    const clashing = list.filter((p) => counts.get(eff(p)) > 1);
    if (!clashing.length) break;
    let changed = false;
    for (const p of clashing) {
      let suffix = '';
      if (pass === 0) suffix = sectionTitleOf(p) || '';
      else if (pass === 1) suffix = (subLabelOf && subLabelOf(p)) || '';
      else if (pass === 2) suffix = p.summary ? trimDesc(stripMd(p.summary), 48) : '';
      else if (pass === 3) suffix = trimDesc(stripMd(FP(p)), 44);
      if (!suffix) continue;
      p.seoTitle = `${p.title} \u00b7 ${suffix}`;
      TITLE_SUFFIXED.push(`${p.section || ''}/${p.slug}`);
      changed = true;
    }
    if (!changed) break;
  }
  /* the meta window: a description that is too long is trimmed at a word
     boundary; one that is too short borrows the page's own opening sentence.
     A title that is too long becomes the page's own first strong phrase. */
  const windowed = new Set();
  for (const p of list) {
    let d = trimDesc(p.desc, 158);
    if (d.length < 90) {
      const own = FP(p);
      if (own && !d.includes(own.slice(0, 40))) d = trimDesc(`${d} ${own}`, 158);
    }
    if (windowed.has(d)) {
      const base = trimDesc(`${p.title}: ${d}`, 140);
      let n = 2;
      d = base;
      while (windowed.has(d)) d = `${base} (${n++})`;
    }
    windowed.add(d);
    p.desc = d;
  }
  const budgetOf = (p) => {
    const sec = p.section ? (SECTIONS.find((x) => x.dir === p.section) || {}).title : '';
    const suffix = p.section === 'sthree' ? ` | ${sec || ''}` : ` | ${cfg.name}`;
    return Math.max(32, 70 - suffix.length);
  };
  for (const p of list) {
    const budget = budgetOf(p);
    let t = p.seoTitle || p.title;
    if (t.length <= budget) continue;
    /* keep whatever distinguishes this page from its twin: the suffix after
       the middle dot stays, the base is what gets shortened */
    const dot = t.lastIndexOf(' \u00b7 ');
    const base = dot > 0 ? t.slice(0, dot) : t;
    const tail = dot > 0 ? t.slice(dot) : '';
    const room = Math.max(24, budget - tail.length);
    let head = base;
    if (head.length > room) {
      const colon = head.indexOf(':');
      if (colon > 15 && colon <= room) head = head.slice(0, colon).trim();
      else {
        let cut = head.slice(0, room);
        const sp = cut.lastIndexOf(' ');
        if (sp > 20) cut = cut.slice(0, sp);
        head = cut.trim();
      }
    }
    p.seoTitle = head + tail;
  }
}


/* ---------- punctuation: no em dashes ----------
   A dash between clauses becomes a comma; a dash that introduces a gloss or a
   list item becomes a colon. Code spans are left alone, and every change is
   logged so the desk can read what the punctuation used to be. */
const EMDASH_LOG = [];
const TITLE_SUFFIXED = [];   /* pages whose title the build made unique */
const DESC_NUMBERED = [];    /* pages whose description took a (n) counter */
/* The arabi lessons repeat their own title as the body's first line, so every
   lesson printed its title twice: once from the template, once from the body
   with a visible hash in front of it. Stripped in the renderer rather than in
   seventy pages. Only a heading that says the same thing as the frontmatter
   title is stripped; a heading that says something else is a real first
   section and stays. Counted on every build, because this is a fault that
   passes every guard. */
const STRIPPED_TITLES = [];
const plainHead = (s) => String(s || '').replace(/[\u200c\u200d]/g, '').replace(/\s+/g, ' ').trim();
function stripDupTitle(body, title, name) {
  const m = body.match(/^\s*#{1,6}[ \t]+(.+?)[ \t]*\r?\n/);
  if (!m) return body;
  const head = plainHead(m[1]);
  const full = plainHead(title);
  /* A lesson title often carries its Arabic gloss in brackets while the body
     heading does not: "പാഠം 75: പരസ്പരം ചെയ്യൽ" under "പാഠം 75: പരസ്പരം ചെയ്യൽ
     (تَفَاعَلَ)". That is the same title line, so it goes too. Anything else
     that differs stays, because it may be a real first section. */
  const sameLine = head === full || (full.startsWith(head) && /^[\s]*[\(\[]/.test(full.slice(head.length)));
  if (!sameLine) return body;
  STRIPPED_TITLES.push(name);
  return body.slice(m[0].length).replace(/^\s*\n/, '');
}


/* Arabic written in a page, set apart. A verse or a hadith that comes from the
   data already renders as a figure; Arabic written into the prose used to come
   out as a plain paragraph, no direction, no Arabic face, and read as running
   text. A block counts as Arabic only when it carries Arabic and no Malayalam
   and no Latin at all: one Malayalam word, even a gloss in brackets, keeps it a
   Malayalam paragraph, because a mixed block set right-to-left is unreadable. */
const AR_ONLY = /[\u0600-\u06ff]/;
const ML_ANY = /[\u0d00-\u0d7f]/;
const LATIN_ANY = /[A-Za-z]/;
const arabicOnly = (t) => AR_ONLY.test(t) && !ML_ANY.test(t) && !LATIN_ANY.test(t);

function dedashLine(line) {
  const listItem = /^\s*(?:[-*+]|\d+[.)])\s+/.test(line);
  let out = line.replace(/[ \t]*\u2014[ \t]*/g, () => (listItem ? ': ' : ', '));
  out = out.replace(/,\s*,/g, ',').replace(/,\s*([.!\u0964])/g, '$1').replace(/:\s*:/g, ':').replace(/,\s*:/g, ':');
  return out;
}
function dedash(text, where) {
  if (typeof text !== 'string' || text.indexOf('\u2014') < 0) return text;
  const parts = text.split('`');
  let changed = 0;
  for (let i = 0; i < parts.length; i += 2) {
    if (parts[i].indexOf('\u2014') < 0) continue;
    parts[i] = parts[i].split('\n').map((ln) => {
      if (ln.indexOf('\u2014') < 0) return ln;
      changed += (ln.match(/\u2014/g) || []).length;
      return dedashLine(ln);
    }).join('\n');
  }
  if (changed) EMDASH_LOG.push(`${where}\t${changed}`);
  return parts.join('`');
}

const pages = [];
/* ---------- the publication gate ----------
   An article reaches the site only when its own frontmatter says approved: true.
   A draft lives in content/drafts/ and is never walked from here, so it has no
   URL, no sitemap line and no feed item. A file that lands in a section without
   that flag stops the build instead of being published, which also stops the
   nightly redeploy: a failed build leaves the previous deployment live. */
const UNAPPROVED = [];
let HELD_KEYS = new Set();
let HELD_LINKS = 0;
/* A page he signed off that now reads differently is not unapproved, so it stays
   live; it is recorded so the change can be found without re-reading the site.
   The stamp is a hash of the body taken when the article was approved. */
const CHANGED_SINCE_APPROVAL = [];
const HELD_RENDER = [];
const bodyHash = (body) => crypto.createHash('sha1').update(String(body || '')).digest('hex').slice(0, 16);
const STAMP = process.argv.includes('--stamp-approval');
let STAMPED = 0;
for (const s of SECTIONS) {
  const dir = path.join(ROOT, 'content', s.dir);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.md'))) {
    const { meta, body } = parseFile(path.join(dir, f));
    if (meta.approved !== true) {
      const key = `${s.dir}/${meta.slug || f.replace(/\.md$/, '')}`;
      UNAPPROVED.push({ file: `content/${s.dir}/${f}`, title: meta.title || f, key });
      /* On the review host a held-back article is exactly what has to be shown,
         so it renders there and only there; the public build leaves it out. */
      if (!DRAFT_MODE) continue;
      HELD_RENDER.push({ ...meta, body: stripDupTitle(dedash(body, `${s.dir}/${meta.slug || f}`), meta.title, `${s.dir}/${meta.slug || f}`), section: s.dir, srcFile: f, file: path.join(dir, f), kind: 'article', draft: true, heldBack: true });
      continue;
    }
    const hash = bodyHash(body);
    if (STAMP) {
      const p = path.join(dir, f);
      const raw = fs.readFileSync(p, 'utf8');
      if (meta.approvedHash !== hash) {
        const stamped = { ...meta, approvedHash: hash };
        fs.writeFileSync(p, raw.replace(/^---\r?\n[\s\S]*?\r?\n---/, `---\n${JSON.stringify(stamped)}\n---`));
        STAMPED++;
      }
    } else if (meta.approvedHash && meta.approvedHash !== hash) {
      CHANGED_SINCE_APPROVAL.push({ file: `content/${s.dir}/${f}`, title: meta.title || f, key: `${s.dir}/${meta.slug || f.replace(/\.md$/, '')}`, approvedAt: meta.approvedAt || null });
    }
    if (INTERNAL_SLUGS.has(meta.slug || f.replace(/\.md$/, ''))) continue;
    for (const k of ['title', 'seoTitle', 'desc', 'description', 'summary', 'kicker', 'reference', 'source']) {
      if (typeof meta[k] === 'string') meta[k] = dedash(meta[k], `${s.dir}/${meta.slug || f}:${k}`);
    }
    pages.push({ ...meta, body: stripDupTitle(dedash(body, `${s.dir}/${meta.slug || f}`), meta.title, `${s.dir}/${meta.slug || f}`), section: s.dir, srcFile: f, file: path.join(dir, f), kind: 'article' });
  }
}
/* An unapproved article is not a broken page, it is a page waiting for a
   decision, so it is held back and the rest of the site still builds and
   deploys. The list is written out and printed, because the queue has to be
   visible to whoever chases it, and it must never be a silent drop. */
/* Pages held back for want of approval are not missing by accident, so the
   guards that ask "where did this page go" must not count them. */
const HELD_BACK = new Set(UNAPPROVED.map((u) => u.file.replace(/^content\//, '')));
HELD_KEYS = new Set(UNAPPROVED.map((u) => u.key));
if (STAMP) console.log(`stamped: ${STAMPED} article(s) recorded with the hash of the body they were approved at`);
if (UNAPPROVED.length || CHANGED_SINCE_APPROVAL.length) {
  fs.mkdirSync(path.join(ROOT, 'reports'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'reports', 'unapproved.json'), JSON.stringify({
    heldBack: UNAPPROVED,
    changedSinceApproval: CHANGED_SINCE_APPROVAL,
  }, null, 1) + '\n');
  if (UNAPPROVED.length) {
    console.log(`unapproved: ${UNAPPROVED.length} article(s) held back, the rest of the site builds`);
    for (const u of UNAPPROVED) console.log(`  - ${u.file}\t${u.title}`);
  }
  if (CHANGED_SINCE_APPROVAL.length) {
    console.log(`changed since approval: ${CHANGED_SINCE_APPROVAL.length} live article(s) read differently from the version that was approved`);
    for (const u of CHANGED_SINCE_APPROVAL) console.log(`  - ${u.file}\t${u.title}\tapproved ${u.approvedAt || 'unknown'}`);
  }
}
/* ---------- drafts: only ever read in --drafts mode ---------- */
if (DRAFT_MODE) {
  const drafts = [];
  for (const s of SECTIONS) {
    const dir = path.join(ROOT, 'content', 'drafts', s.dir);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
      const { meta, body } = parseFile(path.join(dir, f));
      for (const k of ['title', 'seoTitle', 'desc', 'description', 'summary', 'kicker', 'reference', 'source']) {
        if (typeof meta[k] === 'string') meta[k] = dedash(meta[k], `drafts/${s.dir}/${meta.slug || f}:${k}`);
      }
      drafts.push({ ...meta, body: stripDupTitle(dedash(body, `drafts/${s.dir}/${meta.slug || f}`), meta.title, `drafts/${s.dir}/${meta.slug || f}`), section: s.dir, srcFile: f, file: path.join(dir, f), kind: 'article', draft: true });
    }
  }
  /* a draft of an article that is still published replaces it in the review copy,
     so the reviewer sees the edit, not two versions of the same page */
  const draftKeys = new Set(drafts.map((d) => `${d.section}/${d.slug || d.srcFile.replace(/\.md$/, '')}`));
  for (let i = pages.length - 1; i >= 0; i--) {
    const p = pages[i];
    if (p.kind === 'article' && draftKeys.has(`${p.section}/${p.slug || p.srcFile.replace(/\.md$/, '')}`)) pages.splice(i, 1);
  }
  pages.push(...drafts);
  console.log(`drafts: ${drafts.length} draft(s) folded in for the review copy`);
}
/* ---------- a check that has to pass before a page can be published ----------
   A page approved through the review host carries approvedBy. If such a page
   has no :::refs fence it has no sources at all, which is the one thing a
   citation-bearing site cannot ship. The 172 pages approved before the gate
   lack a fence too; they are named in the count but not failed, because the
   gate governs what comes after it, not a rewrite of what came before. */
{
  const NO_REFS = [];
  let legacy = 0;
  for (const p of pages) {
    if (p.kind !== 'article') continue;
    if (String(p.body || '').includes(':::refs')) continue;
    if (p.approvedBy) NO_REFS.push(`${p.section}/${p.slug}`);
    else legacy++;
  }
  console.log(`refs: ${NO_REFS.length} approved page(s) with no sources at all, ${legacy} older page(s) without a fence`);
  if (NO_REFS.length) {
    console.error('\nFAIL: an approved page has no :::refs fence, so it cites nothing. The desk supplies the sources, or the page is not approved.');
    for (const k of NO_REFS.slice(0, 40)) console.error('  -', k);
    throw new Error(`${NO_REFS.length} approved page(s) with no sources`);
  }
}
if (DRAFT_MODE && HELD_RENDER.length) {
  pages.push(...HELD_RENDER);
  console.log(`drafts: ${HELD_RENDER.length} held-back article(s) rendered for review`);
}
const pagesDir = path.join(ROOT, 'content', 'pages');
for (const f of fs.readdirSync(pagesDir).filter((f) => f.endsWith('.md'))) {
  const { meta, body } = parseFile(path.join(pagesDir, f));
  for (const k of ['title', 'seoTitle', 'desc', 'description', 'summary', 'kicker', 'reference', 'source']) {
    if (typeof meta[k] === 'string') meta[k] = dedash(meta[k], `pages/${meta.slug || f}:${k}`);
  }
  pages.push({ ...meta, body: stripDupTitle(dedash(body, `pages/${meta.slug || f}`), meta.title, `pages/${meta.slug || f}`), section: null, srcFile: f, file: path.join(pagesDir, f), kind: 'page' });
}

/* ---------- content guards: a page that would sort into nothing fails the build ---------- */
const KNOWN_SECTIONS = new Set([...SECTIONS.map((s) => s.dir), 'kids']);
const KNOWN_ERAS = new Set(SECTIONS.flatMap((x) => (x.eras || []).map((e) => e.key)));
const KNOWN_TRACKS = new Set(SECTIONS.flatMap((x) => (x.eras || []).map((e) => e.key)));
for (const p of pages) {
  if (p.kind !== 'page' && (!p.section || !KNOWN_SECTIONS.has(p.section))) throw new Error(`Unknown section "${p.section}" on page "${p.slug}" (${p.title}); known: ${[...KNOWN_SECTIONS].join(', ')}`);
  if (p.section === 'tarikh' && p.era === undefined) throw new Error(`History page without an era: "${p.slug}"; known: ${[...KNOWN_ERAS].join(', ')}`);
  if (p.era !== undefined && !KNOWN_ERAS.has(p.era)) throw new Error(`Unknown era "${p.era}" on page "${p.slug}"; known: ${[...KNOWN_ERAS].join(', ')}`);
  if (p.track !== undefined && !KNOWN_TRACKS.has(p.track)) throw new Error(`Unknown track "${p.track}" on page "${p.slug}"; known: ${[...KNOWN_TRACKS].join(', ')}`);
  if (!p.title) throw new Error(`Page without a title: ${p.slug}`);
  if (p.sub !== undefined) {
    const keys = new Set((sectionByDir(p.section)?.subsections || []).map((x) => x.key).concat(TREE.find((t) => t.dir === p.section)?.subs || []));
    if (!keys.has(p.sub)) throw new Error(`Unknown subsection "${p.sub}" on page "${p.slug}" in section "${p.section}"; known: ${[...keys].join(', ')}`);
  }
}

assignMeta(
  pages,
  (p) => (SECTIONS.find((x) => x.dir === p.section) || {}).title || p.section,
  (p) => {
    const sec = SECTIONS.find((x) => x.dir === p.section) || {};
    if (p.era) { const e = (sec.eras || []).find((x) => x.key === p.era); if (e) return e.title; }
    if (p.sub) { const sb = (sec.subsections || []).find((x) => x.key === p.sub); if (sb) return sb.title; }
    return p.subtopic || '';
  },
);

/* ---------- near-duplicate bodies ----------
   Two pages carrying one article under two URLs is the same class of silent
   fault as a guard that matches nothing: nothing fails, and the site quietly
   publishes the same words twice. Compare every page's five-word shingles
   through an inverted index, and fail the build when one page's body is
   mostly the same text as another's. Merge the pair and redirect one URL. */
function checkNearDuplicates() {
  if (process.env.SKIP_DUPE_GUARD) return;
  const norm = (t) => String(t || '').replace(/[\u200c\u200d]/g, '')
    .replace(/^:::.*$/gm, ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const shingles = (t) => {
    const w = norm(t).split(' ');
    const out = new Set();
    for (let i = 0; i + 5 <= w.length; i++) out.add(w.slice(i, i + 5).join(' '));
    return out;
  };
  const all = [...pages.map((p) => ({ p, kind: 'page' })), ...kidsPages.map((p) => ({ p, kind: 'kids' }))];
  const sets = all.map(({ p }) => shingles(p.body));
  const index = new Map();
  sets.forEach((set, i) => { for (const sh of set) { if (!index.has(sh)) index.set(sh, []); index.get(sh).push(i); } });
  const shared = new Map();
  for (const [, list] of index) {
    if (list.length < 2 || list.length > 25) continue;   /* boilerplate shingles say nothing */
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      const key = list[a] + ':' + list[b];
      shared.set(key, (shared.get(key) || 0) + 1);
    }
  }
  const pairs = [];
  for (const [key, n] of shared) {
    const [a, b] = key.split(':').map(Number);
    const small = Math.min(sets[a].size, sets[b].size);
    if (small < 60) continue;                            /* too short to judge */
    const ratio = n / small;
    if (ratio >= 0.85) pairs.push([all[a].p, all[b].p, ratio]);
  }
  if (pairs.length) {
    console.error(`\nFAIL: ${pairs.length} pair(s) of pages carry the same article.`);
    for (const [a, b, r] of pairs.slice(0, 20)) {
      console.error(`  - ${a.section || ''}/${a.slug} ~ ${b.section || ''}/${b.slug} (${Math.round(r * 100)}% shared)`);
    }
    throw new Error(`${pairs.length} duplicate page pair(s): merge the pair and redirect one URL`);
  }
}

const bySlug = new Map();
for (const p of pages) {
  if (!p.slug) { p.slug = path.basename(p.file || '', '.md'); console.warn('slug derived for', p.title, '->', p.slug); }
  if (p.section === 'kids') continue; // kids live in their own namespace (kidsBySlug)
  const prior = bySlug.get(p.slug);
  if (prior && prior.section === p.section) throw new Error('Duplicate slug: ' + p.slug + ' in ' + p.section);
  if (!prior) bySlug.set(p.slug, p);
}
const secOf = (dir) => SECTIONS.find((s) => s.dir === dir);
const ERAS = (dir) => (SECTIONS.find((x) => x.dir === dir) || {}).eras || [];
const eraRank = (dir, p) => { const e = ERAS(dir); const i = e.findIndex((x) => x.key === p.era); return i < 0 ? 99 : i; };
const pagesIn = (dir) => pages.filter((p) => p.section === dir).sort((a, b) =>
  dir === 'keralam'
    ? String(b.claimDate || '').localeCompare(String(a.claimDate || ''))
    : (eraRank(dir, a) - eraRank(dir, b)) || ((a.order ?? 99) - (b.order ?? 99)));

function urlOf(p) { return p.section ? `/${p.section}/${p.slug}/` : `/${p.slug}/`; }
function depthOf(p) { return p.depth ?? (p.section ? 2 : 1); }
const rel = (depth) => '../'.repeat(depth);

const SAW = '\uFDFA';


const SPRITE = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
<symbol id="m-star" viewBox="0 0 24 24"><path d="M12 2l2.4 6.1L21 9.3l-4.6 4.4 1.2 6.3L12 17l-5.6 3 1.2-6.3L3 9.3l6.6-1.2z"/></symbol>
<symbol id="m-arch" viewBox="0 0 24 24"><path d="M5 21V11a7 7 0 0 1 14 0v10"/><path d="M9 21v-9a3 3 0 0 1 6 0v9"/></symbol>
<symbol id="m-muq" viewBox="0 0 24 24"><path d="M3 21h18"/><path d="M5 21v-4h4v4"/><path d="M10 21v-7h4v7"/><path d="M15 21v-4h4v4"/><path d="M7 13V9h10v4"/><path d="M12 9V4"/></symbol>
<symbol id="m-rule" viewBox="0 0 24 24"><path d="M2 12h7"/><path d="M15 12h7"/><path d="M12 9.5l2.5 2.5L12 14.5 9.5 12z"/></symbol>
</defs></svg>`;

const MOTIF = {
  arch: (cls = '') => `<svg class="${cls}" viewBox="0 0 120 140" aria-hidden="true" focusable="false"><path d="M8 140V52c0-24 18-40 40-48L60 0l12 4c22 8 40 24 40 48v88" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 140V56c0-18 14-30 32-36l8-3 8 3c18 6 32 18 32 36v84" fill="none" stroke="currentColor" stroke-width="1" opacity=".55"/></svg>`,
  star: (cls = '') => `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M32 2 40 12 52 8 48 20 62 24 52 32 62 40 48 44 52 56 40 52 32 62 24 52 12 56 16 44 2 40 12 32 2 24 16 20 12 8 24 12Z" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`,
  muqarnas: (cls = '') => `<svg class="${cls}" viewBox="0 0 120 40" aria-hidden="true" focusable="false"><path d="M0 40V24c0-8 6-12 12-12s12 4 12 12v16M24 40V16c0-9 7-14 14-14s14 5 14 14v24M52 40V24c0-8 6-12 12-12s12 4 12 12v16M76 40V16c0-9 7-14 14-14s14 5 14 14v24M104 40V24c0-8 6-12 12-12s12 4 12 12v16" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`,
  sthree: (cls = '') => `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M8 60V30C8 16 19 6 32 6s24 10 24 24v30" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M32 52V28" stroke="currentColor" stroke-width="1.2"/><path d="M32 44c-6 0-10-4-10-9 5 0 10 3 10 9zM32 44c6 0 10-4 10-9-5 0-10 3-10 9zM32 34c-4-1-7-4-7-8 4 1 7 4 7 8zM32 34c4-1 7-4 7-8-4 1-7 4-7 8z" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>`,
  rule: (cls = '') => `<svg class="${cls}" viewBox="0 0 240 12" aria-hidden="true" focusable="false"><path d="M0 6h96M144 6h96" stroke="currentColor" stroke-width="1"/><path d="M120 1l5 5-5 5-5-5z" fill="currentColor"/></svg>`,
};

const MOTIFS = ['m-star', 'm-arch', 'm-muq', 'm-rule'];

/* ---------- markdown (small, deliberate subset) ---------- */
/* ZWNJ after ഇസ്ലാം and മുസ്ലിം in their inflected forms, at render time and idempotent,
   so the desks do not have to resend pages for it. */
const ZW = [['ഇസ്ലാമിക', 'ഇസ്ലാമിക'], ['ഇസ്ലാമിൽ', 'ഇസ്ലാമിൽ'], ['ഇസ്ലാമിന്', 'ഇസ്ലാമിന്'],
  ['മുസ്ലിംകൾ', 'മുസ്ലിംകൾ'], ['മുസ്ലിംകളും', 'മുസ്ലിംകളും'], ['മുസ്ലിംകളെ', 'മുസ്ലിംകളെ'], ['മുസ്ലിംകളുടെ', 'മുസ്ലിംകളുടെ']];
function zwnj(t) {
  if (typeof t !== 'string' || !t.includes('സ്')) return t;
  let out = t;
  for (const [from, to] of ZW) out = out.split(from).join(to);
  return out;
}

const esc = (s) => zwnj(s == null ? '' : String(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* Pages held back for want of approval still exist as files, so a hand-written
   link to one is not a mistake in the page that carries it. The link renders as
   its own label instead of a dead anchor, and the count is reported. */
function inline(text, page) {
  let s = esc(text);
  s = s.replace(/(^|[\s])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" rel="noopener nofollow">$2</a>');
  s = s.replace(/==([^=]+)==/g, '<mark class="band">$1</mark>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, href) => {
    if (/^(https?:|mailto:|#)/.test(href)) return `<a href="${href}"${/^https?:/.test(href) ? ' rel="noopener"' : ''}>${label}</a>`;
    const key = href.replace(/^\/|\/$/g, '');
    const map = page.__bySlug || bySlug;
    let target = map.get(key);
    if (!target && key.includes('/')) {
      const [pre, ...rest] = key.split('/');
      const cand = map.get(rest.join('/'));
      if (cand && (cand.section === pre || topOf(cand.section) === pre)) target = cand;
    }
    if (!target) {
      const bare = key.includes('/') ? key.split('/').slice(1).join('/') : key;
      if (HELD_KEYS.has(key) || HELD_KEYS.has(bare)) { HELD_LINKS++; return label; }
      throw new Error(`Unresolved internal link "${href}" on page ${page.slug}`);
    }
    const r = rel(depthOf(page));
    const pathPart = target.section ? `${target.section}/${target.slug}/` : `${target.slug}/`;
    return `<a href="${r}${pathPart}">${label}</a>`;
  });
  return s;
}


/* ---------- :::figure — structured infographic blocks ---------- */
/* A desk may write a figure's columns and rows as block YAML lists:
     columns:
       - പേര്
     rows:
       - - cell, with a comma
         - cell
   Normalise that to the inline form the parser reads, keeping a cell's own
   commas by using || between cells. Their figure is not rewritten. */
function normaliseFigureYaml(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*columns:\s*$/.test(line)) {
      const cols = [];
      while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1])) { cols.push(lines[++i].replace(/^\s*-\s+/, '').trim()); }
      out.push('columns: [' + cols.join(', ') + ']');
      continue;
    }
    if (/^\s*rows:\s*$/.test(line)) {
      const rows = [];
      let row = null;
      while (i + 1 < lines.length) {
        const nx = lines[i + 1];
        const startsRow = nx.match(/^\s*-\s+-\s*(.*)$/);
        const cell = nx.match(/^\s*-\s+(.*)$/);
        if (startsRow) { if (row) rows.push(row); row = [startsRow[1].trim()]; i++; continue; }
        if (cell && row) { row.push(cell[1].trim()); i++; continue; }
        break;
      }
      if (row) rows.push(row);
      for (const r of rows) out.push('- [' + r.join(' || ') + ']');
      continue;
    }
    out.push(line);
  }
  return out;
}

function parseFigureBlock(lines, where) {
  const head = {};
  const lists = { rows: [], items: [], steps: [], events: [] };
  let mode = null;
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (numbered) {
      const item = numbered[1].trim();
      if (!mode) {
        const t = (head.type || '').trim();
        mode = t === 'flow' ? 'steps' : t === 'timeline' ? 'events' : t === 'table' ? 'rows' : 'items';
      }
      if (mode === 'events') lists.events.push({ date: '', text: item });
      else if (mode === 'steps') lists.steps.push(item);
      else if (mode === 'rows') lists.rows.push([item]);
      else lists.items.push(item);
      continue;
    }
    const dash = line.match(/^\s*-\s+(.*)$/);
    if (dash) {
      const item = dash[1].trim();
      if (!mode) {
        const t = (head.type || '').trim();
        if (t === 'table') mode = 'rows';
        else if (t === 'flow') mode = 'steps';
        else if (t === 'timeline') mode = 'events';
        else mode = 'items';
      }
      if (mode === 'rows') {
        const m = item.match(/^\[(.*)\]$/);
        if (!m) throw new Error(`:::figure row must be [a, b] in ${where}: "${item.slice(0, 40)}"`);
        lists.rows.push((m[1].includes('||') ? m[1].split('||') : m[1].split(',')).map((x) => x.trim()));
      } else if (mode === 'items') lists.items.push(item);
      else if (mode === 'steps') lists.steps.push(item);
      else if (mode === 'events') {
        const d = item.match(/^date:\s*(.+)$/);
        if (d) { lists.events.push({ date: d[1].trim(), text: '' }); continue; }
        const pair = item.match(/^(.+?):\s*(.+)$/);
        if (pair) { lists.events.push({ date: pair[1].trim(), text: pair[2].trim() }); continue; }
        lists.events.push({ date: '', text: item });
      } else throw new Error(`:::figure has a list item before any rows/items/steps/events key in ${where}`);
      continue;
    }
    const kv = line.match(/^\s*([a-z]+):\s*(.*)$/);
    if (!kv) {
      const txt = line.trim();
      if (mode === 'items' && lists.items.length) lists.items[lists.items.length - 1] += ' ' + txt;
      else if (mode === 'steps' && lists.steps.length) lists.steps[lists.steps.length - 1] += ' ' + txt;
      else if (mode === 'events' && lists.events.length) lists.events[lists.events.length - 1].text += ' ' + txt;
      else if (!head.title) head.title = txt;
      else head.note = (head.note ? head.note + ' ' : '') + txt;
      continue;
    }
    const key = kv[1], val = kv[2].trim();
    if (key === 'rows' || key === 'items' || key === 'steps' || key === 'events') { mode = key; continue; }
    if (key === 'text' && mode === 'events' && lists.events.length) { lists.events[lists.events.length - 1].text = val; continue; }
    mode = null;
    if (key === 'columns') {
      const m = val.match(/^\[(.*)\]$/);
      head.columns = (m ? m[1] : val).split(',').map((x) => x.trim()).filter(Boolean);
    } else head[key] = val;
  }
  return { head, lists };
}

function renderFigure({ head, lists }, where) {
  const type = (head.type || '').trim();
  const title = head.title || '';
  if (type === 'table') {
    if (!head.columns || !head.columns.length || !lists.rows.length) throw new Error(`:::figure table needs columns and rows in ${where}`);
    const head_ = `<thead><tr>${head.columns.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>`;
    const body = `<tbody>${lists.rows.map((r) => `<tr>${r.map((c, i) => (i === 0 ? `<th scope="row">${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join('')}</tr>`).join('')}</tbody>`;
    return `<figure class="fig-inline fig-table-wrap">${title ? `<p class="fig-title">${esc(title)}</p>` : ''}<table class="fig-table">${head_}${body}</table></figure>`;
  }
  if (type === 'list') {
    if (!lists.items.length) throw new Error(`:::figure list needs items in ${where}`);
    return `<figure class="fig-inline">${title ? `<p class="fig-title">${esc(title)}</p>` : ''}<ul class="fig-list">${lists.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></figure>`;
  }
  if (type === 'flow') {
    if (!lists.steps.length) throw new Error(`:::figure flow needs steps in ${where}`);
    return `<figure class="fig-inline">${title ? `<p class="fig-title">${esc(title)}</p>` : ''}<ol class="fig-flow">${lists.steps.map((i) => `<li><span class="fig-step">${esc(i)}</span></li>`).join('')}</ol></figure>`;
  }
  if (type === 'timeline') {
    if (!lists.events.length) throw new Error(`:::figure timeline needs events in ${where}`);
    return `<figure class="fig-inline">${title ? `<p class="fig-title">${esc(title)}</p>` : ''}<ol class="fig-timeline">${lists.events.map((e) => `<li><span class="fig-date">${esc(e.date)}</span><span class="fig-text">${esc(e.text)}</span></li>`).join('')}</ol></figure>`;
  }
  throw new Error(`:::figure has an unknown type "${type || '(none)'}" in ${where}; known: table, list, flow, timeline`);
}






/* ---------- schematic map of the Arabian Peninsula ---------- */
function renderArabiaMap() {
  const labels = [
    ['ശാം', 118, 40], ['ഇറാഖ്', 196, 62], ['ഹിജാസ്', 96, 108],
    ['നജ്ദ്', 176, 118], ['യെമൻ', 150, 196], ['ഒമാൻ', 250, 150],
    ['ബഹ്‌റൈൻ', 244, 108]
  ];
  return `<figure class="fig-inline ar-map">
    <svg viewBox="0 0 320 240" role="img" aria-label="അറേബ്യൻ ഉപദ്വീപ്">
      <path class="ar-land" d="M62 34 L150 24 L214 44 L262 92 L286 138 L268 186 L206 214 L150 222 L112 196 L86 150 L58 96 Z"/>
      <path class="ar-sea" d="M62 34 C40 70 34 120 44 168 C50 196 62 214 78 226" fill="none"/>
      <path class="ar-gulf" d="M214 44 C236 70 250 96 258 118" fill="none"/>
      ${labels.map(([t, x, y]) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="9">${esc(t)}</text>`).join('')}
      <text class="ar-water" x="52" y="200" font-size="7.5" transform="rotate(-70 52 200)">ചെങ്കടൽ</text>
      <text class="ar-water" x="286" y="120" font-size="7.5" transform="rotate(70 286 120)">പേർഷ്യൻ ഗൾഫ്</text>
    </svg>
    <figcaption>ഉപദ്വീപ്: രൂപരേഖ, കൃത്യമായ അതിർത്തികളല്ല.</figcaption>
  </figure>`;
}

/* ---------- schematic Kerala: fourteen districts as blocks, tappable ---------- */
const KL_DISTRICTS = [
  { k: 'ksd', ml: 'കാസർകോട്', lat: 12.50, lng: 74.99 },
  { k: 'knr', ml: 'കണ്ണൂർ', lat: 11.87, lng: 75.37, dx: -26 },
  { k: 'wyd', ml: 'വയനാട്', lat: 11.61, lng: 76.08, dx: 30 },
  { k: 'clt', ml: 'കോഴിക്കോട്', lat: 11.26, lng: 75.78, dx: -22 },
  { k: 'mlp', ml: 'മലപ്പുറം', lat: 11.05, lng: 76.07, dx: 26 },
  { k: 'pkd', ml: 'പാലക്കാട്', lat: 10.79, lng: 76.65 },
  { k: 'tcr', ml: 'തൃശൂർ', lat: 10.53, lng: 76.21, dx: -26 },
  { k: 'ekm', ml: 'എറണാകുളം', lat: 9.93, lng: 76.27, dx: 6 },
  { k: 'idk', ml: 'ഇടുക്കി', lat: 9.75, lng: 76.97, dx: 34 },
  { k: 'ktm', ml: 'കോട്ടയം', lat: 9.59, lng: 76.52, dx: -24 },
  { k: 'alp', ml: 'ആലപ്പുഴ', lat: 9.50, lng: 76.34, dx: -46 },
  { k: 'pta', ml: 'പത്തനംതിട്ട', lat: 9.26, lng: 76.79, dx: 24 },
  { k: 'klm', ml: 'കൊല്ലം', lat: 8.89, lng: 76.61 },
  { k: 'tvm', ml: 'തിരുവനന്തപുരം', lat: 8.52, lng: 76.94 }
];

function renderKeralaMap() {
  const W = 320, H = 330, PAD = 16;
  const latMin = 8.2, latMax = 12.9, lngMin = 74.6, lngMax = 77.4;
  const px = (lng) => PAD + ((lng - lngMin) / (lngMax - lngMin)) * (W - 2 * PAD);
  const py = (lat) => H - PAD - ((lat - latMin) / (latMax - latMin)) * (H - 2 * PAD);
  const boxes = KL_DISTRICTS.map((d) => {
    const x = px(d.lng) + (d.dx || 0), y = py(d.lat);
    return `<g class="kl-d" data-city="${d.k}" role="button" tabindex="0" aria-label="${esc(d.ml)}">
      <rect class="kl-hit" x="${(x - 30).toFixed(1)}" y="${(y - 22).toFixed(1)}" width="64" height="44" rx="8" fill="transparent"/>
      <rect x="${(x - 26).toFixed(1)}" y="${(y - 10).toFixed(1)}" width="52" height="20" rx="6"/>
      <text x="${x.toFixed(1)}" y="${(y + 3.4).toFixed(1)}" text-anchor="middle" font-size="7.6">${esc(d.ml)}</text>
    </g>`;
  }).join('');
  return `<figure class="fig-inline kl-map">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="കേരളത്തിലെ പതിനാല് ജില്ലകൾ">
      <rect class="kl-sea" x="0" y="0" width="${W}" height="${H}" rx="10"/>
      <path class="kl-coast" d="M ${px(74.9)} ${py(12.7)} C ${px(75.2)} ${py(11.4)}, ${px(75.6)} ${py(10.2)}, ${px(76.0)} ${py(9.2)} S ${px(76.6)} ${py(8.4)}, ${px(77.0)} ${py(8.2)}" fill="none"/>
      ${boxes}
    </svg>
    <figcaption>ജില്ലകൾ അവയുടെ സ്ഥാനത്ത്, രൂപരേഖയല്ല. തൊട്ടാൽ സമയം മാറും.</figcaption>
  </figure>`;
}

/* ---------- :::chart — plain SVG charts, numbers printed on the graphic ---------- */
function parseChartBlock(lines, where) {
  const c = { labels: [], values: [], series: [] };
  let mode = null;
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    const item = line.match(/^\s*-\s+(.*)$/);
    if (item) {
      const v = item[1].trim();
      if (mode === 'labels') c.labels.push(v);
      else if (mode === 'values') c.values.push(Number(v));
      else if (mode === 'series') {
        const m = v.match(/^([^:]+):\s*\[(.*)\]$/);
        if (!m) throw new Error(`:::chart series line must be "name: [1, 2]" in ${where}: "${v.slice(0, 40)}"`);
        c.series.push({ name: m[1].trim(), values: m[2].split(',').map((x) => Number(x.trim())) });
      } else throw new Error(`:::chart list item before labels/values/series in ${where}`);
      continue;
    }
    const kv = line.match(/^\s*([a-z]+):\s*(.*)$/);
    if (!kv) throw new Error(`:::chart line not understood in ${where}: "${line.trim().slice(0, 40)}"`);
    const key = kv[1], val = kv[2].trim();
    if ((key === 'labels' || key === 'values' || key === 'series') && !val) { mode = key; continue; }
    mode = null;
    if (key === 'labels') c.labels = val.replace(/^\[|\]$/g, '').split(',').map((x) => x.trim());
    else if (key === 'values') c.values = val.replace(/^\[|\]$/g, '').split(',').map((x) => Number(x.trim()));
    else c[key] = val;
  }
  return c;
}

function renderChart(c, where) {
  const kind = (c.kind || 'bar').trim();
  const W = 320, H = 190, PADL = 8, PADR = 8, PADT = 18, PADB = 34;
  const acc = 'var(--accent,#8c3552)', acc2 = 'var(--gold,#b48a5a)';
  const labels = c.labels || [];
  const values = c.values || [];
  const all = values.concat(...(c.series || []).map((s) => s.values));
  const max = Math.max(1, ...all);
  const title = c.title ? `<p class="fig-title">${esc(c.title)}</p>` : '';
  const axis = `<line x1="${PADL}" y1="${H - PADB}" x2="${W - PADR}" y2="${H - PADB}" stroke="currentColor" stroke-opacity=".25"/>`;
  const x = (i, n) => PADL + ((W - PADL - PADR) / Math.max(1, n)) * (i + 0.5);
  const y = (v) => H - PADB - ((H - PADB - PADT) * v) / max;

  if (kind === 'bar' || kind === 'grouped' || kind === 'stacked') {
    const groups = labels.length || (c.series[0] ? c.series[0].values.length : values.length);
    const series = c.series && c.series.length ? c.series : [{ name: '', values }];
    const gw = (W - PADL - PADR) / Math.max(1, groups);
    let bars = '';
    if (kind === 'stacked') {
      const totals = labels.map((_, i) => series.reduce((a, s) => a + (s.values[i] || 0), 0));
      const tmax = Math.max(1, ...totals);
      for (let i = 0; i < groups; i++) {
        let acc0 = 0;
        for (let k = 0; k < series.length; k++) {
          const v = series[k].values[i] || 0;
          const h = ((H - PADB - PADT) * v) / tmax;
          bars += `<rect x="${PADL + gw * i + gw * 0.2}" y="${H - PADB - acc0 - h}" width="${gw * 0.6}" height="${h}" fill="${k % 2 ? acc2 : acc}" fill-opacity="${1 - k * 0.18}"/>`;
          if (v) bars += `<text x="${PADL + gw * i + gw * 0.5}" y="${H - PADB - acc0 - h / 2}" text-anchor="middle" font-size="9" fill="#fff">${v}</text>`;
          acc0 += h;
        }
      }
    } else {
      const per = kind === 'grouped' ? gw / (series.length + 0.4) : gw * 0.6;
      for (let k = 0; k < series.length; k++) {
        for (let i = 0; i < groups; i++) {
          const v = series[k].values[i] || 0;
          const h = ((H - PADB - PADT) * v) / max;
          const bx = kind === 'grouped' ? PADL + gw * i + gw * 0.2 + per * k : PADL + gw * i + gw * 0.2;
          bars += `<rect x="${bx}" y="${H - PADB - h}" width="${per}" height="${h}" fill="${k % 2 ? acc2 : acc}" rx="2"/>`;
          if (v) bars += `<text x="${bx + per / 2}" y="${H - PADB - h - 4}" text-anchor="middle" font-size="9" fill="currentColor">${v}</text>`;
        }
      }
    }
    const ticks = labels.map((l, i) => `<text x="${x(i, groups)}" y="${H - PADB + 13}" text-anchor="middle" font-size="9" fill="currentColor" opacity=".75">${esc(l)}</text>`).join('');
    return `<figure class="fig-inline fig-chart">${title}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.title || 'chart')}">${axis}${bars}${ticks}</svg></figure>`;
  }

  if (kind === 'line' || kind === 'area') {
    const n = values.length;
    if (!n) throw new Error(`:::chart ${kind} needs values in ${where}`);
    const pts = values.map((v, i) => `${x(i, n)},${y(v)}`).join(' ');
    const areaPath = kind === 'area' ? `<polygon points="${PADL},${H - PADB} ${pts} ${W - PADR},${H - PADB}" fill="${acc}" fill-opacity=".18"/>` : '';
    const dots = values.map((v, i) => `<circle cx="${x(i, n)}" cy="${y(v)}" r="2.5" fill="${acc}"/><text x="${x(i, n)}" y="${y(v) - 6}" text-anchor="middle" font-size="9" fill="currentColor">${v}</text>`).join('');
    const ticks = labels.map((l, i) => `<text x="${x(i, n)}" y="${H - PADB + 13}" text-anchor="middle" font-size="9" fill="currentColor" opacity=".75">${esc(l)}</text>`).join('');
    return `<figure class="fig-inline fig-chart">${title}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.title || 'chart')}">${axis}${areaPath}<polyline points="${pts}" fill="none" stroke="${acc}" stroke-width="2"/>${dots}${ticks}</svg></figure>`;
  }

  if (kind === 'donut') {
    const n = values.length;
    const total = values.reduce((a, b) => a + b, 0) || 1;
    const cx = 90, cy = 85, r = 58, sw = 26;
    let a0 = -Math.PI / 2, seg = '';
    for (let i = 0; i < n; i++) {
      const a1 = a0 + (values[i] / total) * Math.PI * 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0);
      const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
      seg += `<path d="M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}" fill="none" stroke="${i % 2 ? acc2 : acc}" stroke-width="${sw}" stroke-opacity="${1 - i * 0.15}"/>`;
      const mid = (a0 + a1) / 2;
      const pct = Math.round((values[i] / total) * 100);
      seg += `<text x="${cx + (r + 2) * Math.cos(mid)}" y="${cy + (r + 2) * Math.sin(mid) + 3}" text-anchor="middle" font-size="9" fill="#fff">${pct}%</text>`;
      a0 = a1;
    }
    const legend = labels.map((l, i) => `<g><rect x="175" y="${44 + i * 18}" width="9" height="9" rx="2" fill="${i % 2 ? acc2 : acc}"/><text x="190" y="${52 + i * 18}" font-size="10" fill="currentColor">${esc(l)} · ${values[i]}</text></g>`).join('');
    return `<figure class="fig-inline fig-chart">${title}<svg viewBox="0 0 320 190" role="img" aria-label="${esc(c.title || 'chart')}">${seg}${legend}</svg></figure>`;
  }
  throw new Error(`:::chart has an unknown kind "${kind}" in ${where}; known: bar, grouped, stacked, line, area, donut`);
}

/* ---------- blocks, with the lines they came from ----------
   The review page lets him edit the article where it sits, and only what he
   touches is written back. That needs the line range of every block, and the
   only place that range is exactly known is here, where the markdown is walked.
   splitBlocks uses the same rules renderBlocks does, keeps a ::: block whole,
   and returns each block with its first and last line. renderBlocks then
   renders one block at a time, so the HTML is identical to a plain render. */
function splitBlocks(md) {
  const lines = String(md || '').split('\n');
  const blocks = [];
  let i = 0;
  const starts = (l) =>
    /^\s*$/.test(l) || /^:::/.test(l) || /^#{2,3}\s/.test(l) || /^>\s?/.test(l) || /^[-*]\s/.test(l) || /^\d+\.\s/.test(l) || /^---+\s*$/.test(l);
  while (i < lines.length) {
    if (/^\s*$/.test(lines[i])) { i++; continue; }
    const start = i;
    if (/^:::/.test(lines[i])) {
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') i++;
      i++;
      blocks.push({ start: start + 1, end: Math.min(i, lines.length), text: lines.slice(start, i).join('\n') });
      continue;
    }
    i++;
    while (i < lines.length && !starts(lines[i])) i++;
    blocks.push({ start: start + 1, end: i, text: lines.slice(start, i).join('\n') });
  }
  return blocks;
}

/* Renders the same HTML as renderBlocks, but each block comes back wrapped in
   the line range it was written on, so the review page can edit one block and
   write back only that block's lines. */
function renderBlocksRanged(md, page, state = { toc: [] }) {
  const out = [];
  /* What can be edited where it sits: a block whose source is plain words, with
     no inline markup, no fence, no quote and no list. Everything else opens the
     source view instead, because writing a rendered block back as markdown
     would lose what the markup said. */
  const plain = (t) => !/^\s*(:::|-|\*|\d+\.|>|\||#)/.test(t) && !/[*_`\[\]<>]/.test(t) && !/\n\s*\n/.test(t);
  for (const b of splitBlocks(md)) {
    const html = renderBlocks(b.text, page, state).trim();
    if (!html) continue;
    /* The source travels base64'd: putting the raw markdown in an attribute
       would print a ::: marker into the page, which the output guard reads as a
       fence that reached a reader. */
    const editable = plain(b.text) ? ' data-editable="1"' : ` data-source="${Buffer.from(b.text, 'utf8').toString('base64')}"`;
    out.push(`<div class="draft-block" data-src="${b.start}-${b.end}"${editable}>${html}</div>`);
  }
  return out.join('\n');
}

function renderBlocks(md, page, state = { toc: [] }) {
  const lines = md.split('\n');
  let i = 0;
  const out = [];
  const startsBlock = (l) =>
    /^\s*$/.test(l) || /^:::/.test(l) || /^#{2,3}\s/.test(l) || /^>\s?/.test(l) || /^[-*]\s/.test(l) || /^\d+\.\s/.test(l) || /^---+\s*$/.test(l);
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*$/.test(line)) { i++; continue; }
    if (/^:::/.test(line)) {
      const name = line.slice(3).trim();
      i++;
      const buf = [];
      while (i < lines.length && lines[i].trim() !== ':::') { buf.push(lines[i]); i++; }
      i++;
      const body = buf.join('\n');
      if (name.startsWith('steps ')) {
        const items = buf.filter((l) => /^\d+\.\s/.test(l)).map((l) => inline(l.replace(/^\d+\.\s/, ''), page));
        out.push(stepRow(name.slice(6).trim(), items));
      } else if (name === 'ayah' || name.startsWith('ayah ')) {
        const arg = name.replace(/^ayah\s*/, '').trim();
        const m = arg.match(/(\d+)\s*[:：]\s*(\d+)/);
        const ref = m ? `${m[1]}:${m[2]}` : '';
        const v = ref ? QURAN[ref] : null;
        const where = `${page.file || page.slug} (${arg || 'no reference'})`;
        if (!v) throw new Error(`::ayah with no verse in the data: ${where}`);
        const body_ = buf.filter((l) => l.trim());
        const norm = (s) => s.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u200c\u200d\u0640]/g, '').replace(/[\u0622\u0623\u0625\u0627\u0671]/g, '\u0627').replace(/\u0649/g, '\u064a').replace(/\s+/g, ' ').trim();
        const arGiven = (body_[0] || '').trim();
        const mlGiven = body_.slice(1).join(' ').trim();
        const diffAt = (a, b2) => { const n = Math.min(a.length, b2.length); for (let i = 0; i < n; i++) if (a[i] !== b2[i]) return i; return n; };
        if (arGiven && norm(arGiven) !== norm(v.ar)) {
          const i = diffAt(norm(arGiven), norm(v.ar));
          throw new Error(`::ayah Arabic differs from the data at ${ref} in ${where}: desk "${norm(arGiven).slice(i, i + 20)}" vs data "${norm(v.ar).slice(i, i + 20)}"`);
        }
        const normMl = (t) => t.replace(/[\u200c\u200d\u0640]/g, '').replace(/\s+([.,;:!?])/g, '$1').replace(/[.,;:!?]+/g, '').replace(/\s+/g, ' ').trim();
        if (mlGiven && normMl(mlGiven) !== normMl(v.ml)) {
          const i = diffAt(norm(mlGiven), norm(v.ml));
          const i2 = diffAt(normMl(mlGiven), normMl(v.ml));
          throw new Error(`::ayah Malayalam differs from the data at ${ref} in ${where}: desk "${normMl(mlGiven).slice(i2, i2 + 24)}" vs data "${normMl(v.ml).slice(i2, i2 + 24)}"`);
        }
        out.push(`<figure class="quote"><p class="ar" lang="ar" dir="rtl">${esc(v.ar)}</p><p class="ml">${esc(v.ml)}</p><figcaption>${esc(v.caption)}</figcaption></figure>`);
      } else if (name === 'figure' || name.startsWith('figure ')) {
        const where = `${page.file || page.slug} (:::figure)`;
        const cap = name.replace(/^figure\s*/, '').trim();
        if (cap) {
          const raw = buf.join('\n').trim();
          if (!/^<(svg|table|div|img|figure)/i.test(raw)) throw new Error(`:::figure raw form needs inline SVG or a table, in ${where}: "${raw.slice(0, 40)}"`);
          out.push(`<figure class="fig-inline">${raw}<figcaption>${esc(cap)}</figcaption></figure>`);
        } else {
          const f = parseFigureBlock(normaliseFigureYaml(buf), where);
          out.push(renderFigure(f, where));
        }
      } else if (name === 'hadith' || name.startsWith('hadith ')) {
        const arg = name.replace(/^hadith\s*/, '').trim();
        let h = HADITH[arg] || HADITH[arg.replace(/[^a-z0-9]/gi, '')];
        if (!h) {
          // A desk file may name the collection and number instead of the key.
          // A Malayalam label is not a key, so it can only resolve by number,
          // and that resolution must be unique: taking the first candidate is
          // how a wrong collection slips through and prints the wrong report.
          const num = (arg.match(/(\d+)\s*$/) || [])[1];
          if (num) {
            const wantMuslim = /മുസ്/.test(arg);
            const cand = Object.values(HADITH).filter((v) => String(v.number) === num);
            if (cand.length > 1) {
              throw new Error(`::hadith label resolves to ${cand.length} hadiths by number ${num} in ${page.file || page.slug}: "${arg}". Write the data key instead.`);
            }
            h = cand[0];
          }
        }
        const where = `${page.file || page.slug} (${arg || 'no key'})`;
        if (!h) throw new Error(`::hadith with an unknown key: ${where}`);
        const body_ = buf.filter((l) => l.trim());
        const norm = (s) => s.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u200c\u200d\u200e\u200f\u061c]/g, '')
          .replace(/[\u060c\u061b\u061f"'\u201c\u201d\u2018\u2019.,:;()]/g, '')
          .replace(/\s+/g, ' ').trim();
        const given = body_[0] ? norm(body_[0]) : '';
        // Three shapes are legitimate: the data's text exactly; a shortened
        // quotation of it; and the report as the collection prints it, isnad
        // included, which contains the matn. The third is allowed only when the
        // matn really is inside the quoted text, so the exception cannot be
        // used to put a chain in front of something else.
        const containsMatn = given.includes(norm(h.ar));
        if (given && given !== norm(h.ar) && !norm(h.ar).includes(given) && !containsMatn) throw new Error(`::hadith Arabic differs from the data at ${arg} in ${where}`);
        out.push(`<figure class="quote hadith">${h.narrator ? `<p class="hd-narrator">${esc(h.narrator)}</p>` : ''}<p class="ar" lang="ar" dir="rtl">${esc(h.ar)}</p><p class="ml">${esc(h.ml)}</p><figcaption><span class="hd-src">${esc(h.collection)}: ${h.number}</span>${h.grade ? `<span class="hd-grade">${esc(h.grade)}</span>` : ''}</figcaption></figure>`);
      } else if (name === 'aboutlogo' || name.startsWith('aboutlogo ')) {
        const src = (name.replace(/^aboutlogo\s*/, '').trim() || (buf.find((l) => l.trim()) || '').trim());
        if (!src) throw new Error(`:::aboutlogo needs an image path in ${page.file || page.slug}`);
        out.push(`<div class="about-logo"><img src="${esc(src)}" alt="റുഷ്ദ് ഇൻസ്റ്റിറ്റ്യൂട്ട് ഫോർ ഇസ്\u200cലാമിക് സ്റ്റഡീസ്" width="900" height="688" decoding="async"></div>`);
      } else if (name === 'icons') {
        const labels = { arch: 'കമാനം', book: 'ഗ്രന്ഥം', scales: 'തുലാസ്', lamp: 'വിളക്ക്', minaret: 'മിനാരം',
          map: 'ഭൂപടം', pen: 'പേന', star: 'നക്ഷത്രം', compass: 'ദിക്കുകാട്ടി', mosque: 'പള്ളി', path: 'പാത', globe: 'ഭൂഗോളം' };
        out.push('<figure class="fig-inline icon-set"><div class="icon-row">' + Object.keys(ICON_PATHS).map((k) =>
          `<span class="icon-cell"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[k]}</svg><span class="icon-label">${esc(labels[k] || k)}</span></span>`).join('') + '</div><figcaption>വിഭാഗ തലക്കെട്ടുകൾക്കുള്ള ചിഹ്നങ്ങൾ</figcaption></figure>');
      } else if (name === 'map' || name.startsWith('map ')) {
        const which = name.replace(/^map\s*/, '').trim();
        if (which === 'arabia') out.push(renderArabiaMap());
        else if (which === 'kerala') out.push(renderKeralaMap());
        else throw new Error(`:::map needs "kerala" or "arabia" in ${page.file || page.slug}: "${which}"`);
      } else if (name === 'chart' || name.startsWith('chart ')) {
        const where = `${page.file || page.slug} (:::chart)`;
        out.push(renderChart(parseChartBlock(buf, where), where));
      } else if (name === 'quote' || name.startsWith('quote ')) {
        const who = name.replace(/^quote\s*/, '').trim();
        out.push(`<figure class="quote-card"><blockquote>${renderBlocks(body, page, state)}</blockquote>${who ? `<figcaption>${esc(who)}</figcaption>` : ''}</figure>`);
      } else if (name === 'callout' || name.startsWith('callout ')) {
        const label = name.replace(/^callout\s*/, '').trim();
        out.push(`<aside class="callout">${label ? `<p class="box-label">${esc(label)}</p>` : ''}${renderBlocks(body, page, state)}</aside>`);
      } else if (name === 'answer') {
        out.push(`<aside class="answer"><p class="box-label">ചുരുക്കത്തിൽ</p>${renderBlocks(body, page, state)}</aside>`);
      } else if (name === 'note') {
        out.push(`<aside class="note">${renderBlocks(body, page, state)}</aside>`);
      } else if (name === 'refs') {
        /* Sources arrive in two shapes: a bullet list, and a sentence with the
           references in it. Only the bullets used to be rendered, so a prose
           fence came out as an empty list with its text thrown away, on 42 pages.
           Both shapes are rendered now, in the order they were written. */
        const items = buf.filter((l) => /^[-*]\s/.test(l)).map((l) => `<li>${inline(l.replace(/^[-*]\s/, ''), page)}</li>`);
        const prose = buf.filter((l) => l.trim() && !/^[-*]\s/.test(l));
        const list = items.length ? `<ol>${items.join('')}</ol>` : '';
        const paras = prose.length ? renderBlocks(prose.join('\n\n'), page, state) : '';
        out.push(`<section class="refs"><h2 id="refs">ഉറവിടങ്ങൾ</h2>${list}${paras}</section>`);
      } else {
        out.push(`<div class="${name}">${renderBlocks(body, page, state)}</div>`);
      }
      continue;
    }
    if (/^\|/.test(line) && i + 1 < lines.length && /^\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
      const split = (l) => l.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      const head = split(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) { rows.push(split(lines[i])); i++; }
      const cell = (tag, c) => (arabicOnly(c) ? `<${tag} class="ar" lang="ar" dir="rtl">${inline(c, page)}</${tag}>` : `<${tag}>${inline(c, page)}</${tag}>`);
      const th = head.map((c) => cell('th', c)).join('');
      const tb = rows.map((r) => `<tr>${head.map((_, k) => cell('td', r[k] || '')).join('')}</tr>`).join('');
      out.push(`<div class="table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table></div>`);
      continue;
    }
    if (/^###\s/.test(line)) { const t = line.slice(4); out.push(arabicOnly(t) ? `<h3 class="ar" lang="ar" dir="rtl">${inline(t, page)}</h3>` : `<h3>${inline(t, page)}</h3>`); i++; continue; }
    if (/^##\s/.test(line)) {
      const text = line.slice(3);
      const n = state.toc.length + 1;
      state.toc.push({ id: `sec-${n}`, text });
      out.push(arabicOnly(text) ? `<h2 id="sec-${n}" class="ar" lang="ar" dir="rtl">${inline(text, page)}</h2>` : `<h2 id="sec-${n}">${inline(text, page)}</h2>`);
      i++;
      continue;
    }
    if (/^---+\s*$/.test(line)) { out.push('<hr>'); i++; continue; }
    if (/^>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^>\s?/, '')); i++; }
      const one = buf.length === 1 ? buf[0].trim() : '';
      if (/^V:\d+:\d+$/.test(one)) {
        const v = QURAN[one.slice(2)];
        if (!v) throw new Error(`Unknown verse ${one} on page ${page.slug}`);
        out.push(`<figure class="quote"><p class="ar" lang="ar" dir="rtl">${esc(v.ar)}</p><p class="ml">${esc(v.ml)}</p><figcaption>${esc(v.caption)}</figcaption></figure>`);
        continue;
      }
      if (/^H:[a-z0-9-]+$/.test(one)) {
        const h = HADITH[one.slice(2)];
        if (!h) throw new Error(`Unknown hadith ${one} on page ${page.slug}`);
        out.push(`<figure class="quote hadith">${h.narrator ? `<p class="hd-narrator">${esc(h.narrator)}</p>` : ''}<p class="ar" lang="ar" dir="rtl">${esc(h.ar)}</p><p class="ml">${esc(h.ml)}</p><figcaption><span class="hd-src">${esc(h.collection)}: ${h.number}</span>${h.grade ? `<span class="hd-grade">${esc(h.grade)}</span>` : ''}</figcaption></figure>`);
        continue;
      }
      const ar = buf.filter((l) => /^AR:/.test(l)).map((l) => l.replace(/^AR:\s?/, ''));
      const ml = buf.filter((l) => /^ML:/.test(l)).map((l) => l.replace(/^ML:\s?/, ''));
      const src = buf.filter((l) => /^SRC:/.test(l)).map((l) => l.replace(/^SRC:\s?/, ''));
      if (ar.length || ml.length || src.length) {
        out.push(
          `<figure class="quote">${ar.length ? `<p class="ar" lang="ar" dir="rtl">${ar.map(esc).join(' ')}</p>` : ''}${
            ml.length ? `<p class="ml">${ml.map((t) => inline(t, page)).join(' ')}</p>` : ''
          }${src.length ? `<figcaption>${src.map((t) => inline(t, page)).join(' · ')}</figcaption>` : ''}</figure>`
        );
      } else {
        const qt = buf.join(' ');
        out.push(arabicOnly(qt)
          ? `<blockquote class="ar" lang="ar" dir="rtl"><p>${inline(qt, page)}</p></blockquote>`
          : `<blockquote><p>${inline(qt, page)}</p></blockquote>`);
      }
      continue;
    }
    if (/^[-*]\s/.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*]\s/.test(lines[i])) { items.push(lines[i].replace(/^[-*]\s/, '')); i++; }
      out.push(`<ul>${items.map((t) => (arabicOnly(t) ? `<li class="ar" lang="ar" dir="rtl">${inline(t, page)}</li>` : `<li>${inline(t, page)}</li>`)).join('')}</ul>`);
      continue;
    }
    if (/^\d+\.\s/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) { items.push(lines[i].replace(/^\d+\.\s/, '')); i++; }
      out.push(`<ol>${items.map((t) => (arabicOnly(t) ? `<li class="ar" lang="ar" dir="rtl">${inline(t, page)}</li>` : `<li>${inline(t, page)}</li>`)).join('')}</ol>`);
      continue;
    }
    const buf = [];
    while (i < lines.length && !startsBlock(lines[i])) { buf.push(lines[i]); i++; }
    {
      const text = buf.join(' ');
      out.push(arabicOnly(text) ? `<p class="ar" lang="ar" dir="rtl">${inline(text, page)}</p>` : `<p>${inline(text, page)}</p>`);
    }
  }
  return out.join('\n');
}

/* ---------- html shell ---------- */
/* the full numbered tree, for the phone menu */
function drawerHtml(r) {
  const rows = TOP.map((t) => {
    const subs = (t.subs || []).map((d) => sectionByDir(d)).filter(Boolean);
    return `<li><a href="${audienceUrl(t.dir) || r + t.dir + '/'}">${NUM.has(t.dir) ? `<span class="d-n" aria-hidden="true">${NUM.get(t.dir)}</span>` : ''}${esc(treeShort(t.dir))}</a>${subs.length ? `<ul class="d-subs">${subs.map((sd) => `<li><a href="${r}${sd.dir}/">${esc(sd.short)}</a></li>`).join('')}</ul>` : ''}</li>`;
  }).join('');
  return `<div class="drawer" id="tree-drawer" hidden><nav aria-label="ഉള്ളടക്കക്രമം"><ol class="d-list">${rows}</ol><p class="d-all"><a href="${r}tree/">ഉള്ളടക്കക്രമം മുഴുവൻ</a></p></nav></div>`;
}

function navHtml(page) {
  const r = rel(depthOf(page));
  const items = TOP.map((t) => {
    const active = topOf(page.section) === t.dir ? ' class="active" aria-current="page"' : '';
    return `<a href="${audienceUrl(t.dir) || r + t.dir + '/'}"${active}>${NUM.has(t.dir) ? `<span class="nav-n" aria-hidden="true">${NUM.get(t.dir)}</span>` : ''}${esc(treeShort(t.dir))}</a>`;
  }).join('');
  return `<nav class="nav" aria-label="വിഭാഗങ്ങൾ">${items}</nav>`;
}

function head({ page, title, desc, canonical, type = 'website', jsonld = [], noindex = false }) {
  const r = rel(depthOf(page));
  return `<!doctype html>
<html lang="ml" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title).split(SAW).join('സ്വല്ലല്ലാഹു അലൈഹി വസല്ലം')}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="${noindex ? 'noindex,follow' : 'index,follow,max-snippet:-1,max-image-preview:large'}">
<meta name="theme-color" content="#faf7f0" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#101310" media="(prefers-color-scheme: dark)">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="${esc(cfg.nameLatin)}">
<meta property="og:locale" content="ml_IN">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${canonical}">
<link rel="icon" href="${r}assets/favicon-32.png" sizes="32x32" type="image/png">
<link rel="icon" href="${r}assets/mark-small.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${r}assets/apple-touch-icon.png">
<meta property="og:image" content="https://manaara.pages.dev/assets/social-card.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="manifest" href="${r}site.webmanifest">
<link rel="preload" href="${r}assets/fonts/NotoSerifMalayalam-400-malayalam.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${r}assets/style.css">
<script>try{var t=localStorage.getItem('ik-theme');if(t)document.documentElement.dataset.theme=t;var f=localStorage.getItem('manaara-font-scale');if(f)document.documentElement.style.setProperty('--font-scale',f)}catch(e){}</script>
${jsonld.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join('\n')}
</head>
<body>
<a class="skip" href="#main">ഉള്ളടക്കത്തിലേക്ക്</a>
<header class="site-head">
  <div class="wrap head-in">
    <a class="brand" href="${r}"><img class="brand-mark" src="${r}assets/mark.svg" alt="" width="30" height="30" decoding="async"><span class="brand-name">${esc(cfg.name)}</span></a>
    ${navHtml(page)}
    <div class="head-actions">
      <a class="btn search-link" href="${r}search/" aria-label="തിരയുക">തിരയുക</a>
      <a class="btn kids-link" href="https://sidra-women.pages.dev/">വനിതകൾക്ക്</a>
      <a class="btn kids-link" href="https://rumman-kids.pages.dev/">കുട്ടികൾക്ക്</a>
      <a class="btn saved-link" href="${r}saved/">സൂക്ഷിച്ചവ</a>
      <button class="font-dec" type="button" aria-label="അക്ഷരം ചെറുതാക്കുക">A−</button>
      <button class="font-inc" type="button" aria-label="അക്ഷരം വലുതാക്കുക">A+</button>
      <button class="theme-btn" type="button" aria-label="നിറം മാറ്റുക" title="നിറം മാറ്റുക"><span aria-hidden="true">◐</span></button>
      <button class="menu-btn" type="button" aria-expanded="false" aria-controls="tree-drawer" aria-label="വിഭാഗങ്ങൾ തുറക്കുക"><span class="menu-bars" aria-hidden="true"></span><span class="menu-txt">വിഭാഗങ്ങൾ</span></button>
    </div>
  </div>
  ${drawerHtml(r)}
</header>`;
}

function foot(page) {
  const r = rel(depthOf(page));
  const links = visibleSections().map((s) => `<li><a href="${r}${s.dir}/">${s.title}</a></li>`).join('');
  return SPRITE + `<footer class="site-foot">
  <div class="wrap foot-in">
    <div class="foot-brand">
      <p class="foot-name"><img class="foot-mark" src="${r}assets/mark-dark.svg" alt="" width="22" height="22" decoding="async"> ${esc(cfg.name)}</p>
      <p class="foot-desc">${esc(cfg.tagline)}</p>
    </div>
    <nav aria-label="വിഭാഗങ്ങൾ"><ul>${links}</ul></nav>
  </div>
  <div class="wrap foot-base"><p>© ${new Date().getFullYear()} ${esc(cfg.name)}. <span class="foot-inst">${esc(cfg.attribution)}</span></p></div>
</footer>
<script src="${r}assets/app.js" defer></script>
<script src="${r}assets/bookmarks.js" defer></script>
<script src="${r}assets/dua.js" defer></script>
<script src="${r}assets/courses.js" defer></script>
<script src="${r}assets/course-exam.js" defer></script>
<script>(function(){var b=document.querySelector('.theme-btn');if(!b)return;b.addEventListener('click',function(){var d=document.documentElement;var cur=d.dataset.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');var next=cur==='dark'?'light':'dark';d.dataset.theme=next;try{localStorage.setItem('ik-theme',next)}catch(e){}});})();</script>
</body>
</html>`;
}

function breadcrumbs(page, label) {
  const r = rel(depthOf(page));
  const items = [{ name: 'ഹോം', url: '/' }];
  const parts = [];
  if (page.section) {
    const top = topOf(page.section);
    const topSec = sectionByDir(top);
    if (topSec) { items.push({ name: topSec.short, url: `/${top}/` }); parts.push(`<a href="${r}${top}/">${esc(topSec.short)}</a>`); }
    if (top !== page.section) {
      const sub = secOf(page.section);
      items.push({ name: sub.short, url: `/${page.section}/` });
      parts.push(`<a href="${r}${page.section}/">${esc(sub.short)}</a>`);
    }
  }
  items.push({ name: label, url: urlOf(page) });
  const trail = parts.length ? ` <span aria-hidden="true">›</span> ${parts.join(' <span aria-hidden="true">›</span> ')}` : '';
  const num = page.section && treeNumber(page.section) !== '' ? `<span class="crumb-n" aria-hidden="true">${treeNumber(page.section)}</span> ` : '';
  const html = `<nav class="crumbs" aria-label="പാത">${num}<a href="${r}">ഹോം</a>${trail} <span aria-hidden="true">›</span> <span>${esc(label)}</span></nav>`;
  return { html, items };
}

/* ---------- page renderers ---------- */
/* One FAQ block for every renderer. It used to exist only in renderArticle, so
   the twelve sthree pages that carry a faq array rendered none of it, and
   renderPage would have dropped the next one written the same way. */
function faqBlock(p) {
  const faq = p.faq || [];
  if (!faq.length) return '';
  return `<section class="faq"><h2>പതിവായി ചോദിക്കുന്ന ചോദ്യങ്ങൾ</h2>${faq
    .map((f) => `<details><summary>${esc(f.q)}</summary><div class="faq-a"><p>${inline(f.a, p)}</p></div></details>`)
    .join('')}</section>`;
}

function renderArticle(p) {
  const sec = secOf(p.section);
  const state = { toc: [] };
  const bodyHtml = DRAFT_MODE && p.draft ? renderBlocksRanged(p.body, p, state) : renderBlocks(p.body, p, state);
  const canonical = `${BASE}${urlOf(p)}`;
  const title = p.seoTitle || `${p.title} | ${cfg.name}`;
  const crumb = breadcrumbs(p, p.crumb || p.title);
  const series = p.era ? pagesIn(p.section).filter((x) => x.era === p.era) : [];
  const sIdx = series.findIndex((x) => x.slug === p.slug);
  const sPrev = sIdx > 0 ? series[sIdx - 1] : null;
  const sNext = sIdx >= 0 && sIdx < series.length - 1 ? series[sIdx + 1] : null;
  const seriesHtml = p.era
    ? `<nav class="series-nav" aria-label="കഥാ ക്രമം">${sPrev ? `<a class="prev" href="${rel(depthOf(p))}${p.section}/${sPrev.slug}/">← ${esc(sPrev.title)}</a>` : '<span></span>'}${sNext ? `<a class="next" href="${rel(depthOf(p))}${p.section}/${sNext.slug}/">${esc(sNext.title)} →</a>` : '<span></span>'}</nav>`
    : '';
  const refFootHtml = (p.reference || p.source)
    ? `<section class="story-ref"><h2>ഉറവിടം</h2>${p.reference ? `<p>${esc(p.reference)}</p>` : ''}${p.source ? `<p class="src">${esc(p.source)}</p>` : ''}</section>`
    : '';
  const related = (p.related || []).map((s) => bySlug.get(s)).filter(Boolean);
  const faq = p.faq || [];
  const words = p.body.replace(/[#>*:\-\[\]()]/g, ' ').split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(2, Math.round(words / 160));
  const jsonld = [
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: p.title,
      description: p.desc,
      inLanguage: 'ml',
      datePublished: p.date || p.updated || BUILD_DATE,
      dateModified: p.updated || BUILD_DATE,
      articleSection: sec.title,
      keywords: (p.keywords || []).join(', '),
      mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
      author: { '@type': 'Organization', name: cfg.name, url: BASE + '/' },
      publisher: { '@type': 'Organization', name: cfg.name, url: BASE + '/' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: crumb.items.map((it, idx) => ({
        '@type': 'ListItem', position: idx + 1, name: it.name, item: BASE + it.url,
      })),
    },
  ];
  if (faq.length) {
    jsonld.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    });
  }
  /* A long article gives a reader no way to see its shape, and the build has
     been computing this nav and discarding it since it was written. It is on
     now, for articles only, and only from six headings up: an answer page or a
     short article with a contents list is furniture. It sits after the opening
     summary, not above the title, so the reader meets the page before its index. */
  // A lesson is not an article: a 230-word lesson with twelve headings gets no
  // contents nav, because the nav is furniture on a page that short. The class
  // comes from the page, not from the heading count.
  const isLesson = String(p.klass || p.class || '').toLowerCase() === 'lesson' || p.section === 'arabi';
  /* Every page in tarikh is history, biography or seerah, which is written in
     the story register, and a story does not open with a table of contents. The
     switch is on the section, not on the file, so a new tarikh page does not
     inherit the box. Other sections keep it: on an answer or reference page the
     reader is looking something up. */
  const isHistory = p.section === 'tarikh';
  const toc = (!isLesson && !isHistory && state.toc.length >= 6)
    ? `<nav class="toc" aria-label="ഈ പേജിൽ"><p class="box-label">ഈ പേജിൽ</p><ol>${state.toc.map((t) => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`).join('')}</ol></nav>`
    : '';
  let bodyHead = '', bodyRest = bodyHtml;
  if (toc) {
    let cut = -1;
    if (/^\s*<aside[^>]*>/.test(bodyHtml)) {
      const end = bodyHtml.indexOf('</aside>');
      if (end >= 0) cut = end + '</aside>'.length;
    }
    if (cut < 0 && /^\s*<p[\s>]/.test(bodyHtml)) {
      const end = bodyHtml.indexOf('</p>');
      if (end >= 0) cut = end + 4;
    }
    if (cut > 0) { bodyHead = bodyHtml.slice(0, cut); bodyRest = bodyHtml.slice(cut); }
  }
  const faqHtml = faqBlock(p);
  /* The sibling dump at the foot of a page lists every other page in its
     section, which on tarikh is 226 links after the writing stops. A page can
     turn it off with `noSiblings: true`; sira does, because it already carries
     its own hand-written related list and the dump buried it. */
  const siblings = p.noSiblings ? [] : pagesIn(p.section).filter((x) => x.slug !== p.slug);
  const secList = pagesIn(p.section);
  const secIdx = secList.findIndex((x) => x.slug === p.slug);
  const nextInSec = secIdx >= 0 && secIdx < secList.length - 1 ? secList[secIdx + 1] : null;
  /* The card counts what the reader is actually working through. On an arabi
     lesson that is the course, not the section: the section holds 92 pages
     because it also carries the reference pages and a primer, so a reader on
     lesson 78 was being shown 87 / 92 and reading it as nearly finished. Each
     lesson carries its book's lesson count, so the course total and the page's
     place in it come from the data: the books before this one, then its own
     lesson number. A page that is not a lesson keeps the section count, and the
     label says which it is counting. */
  const courseLessons = p.section === 'arabi' ? pagesIn('arabi').filter((x) => x.level && x.part === 'course') : [];
  const bookTotal = {};
  for (const x of courseLessons) if (x.volume && x.total) bookTotal[x.volume] = x.total;
  const books = Object.keys(bookTotal).sort((a, b) => (parseInt(String(a).replace(/\D/g, ''), 10) || 0) - (parseInt(String(b).replace(/\D/g, ''), 10) || 0));
  const courseTotal = books.reduce((n, b) => n + bookTotal[b], 0);
  const volKey = p.volume != null ? String(p.volume) : null;
  const before = volKey && bookTotal[volKey] ? books.slice(0, books.indexOf(volKey)).reduce((n, b) => n + bookTotal[b], 0) : 0;
  const coursePos = p.level && p.part === 'course' && p.lesson ? before + p.lesson : 0;
  const nrDone = coursePos > 0 ? coursePos : secIdx + 1;
  const nrTotal = coursePos > 0 ? courseTotal : secList.length;
  const nrMeta = coursePos > 0
    ? `${esc(sec.title)}: പാഠം ${coursePos} / ${courseTotal}`
    : `${esc(sec.title)}: ${secIdx + 1} / ${secList.length} പേജ്`;
  const nextReadHtml = nextInSec ? `<aside class="next-read"><p class="nr-label">അടുത്തത് വായിക്കൂ</p><a href="${rel(depthOf(p))}${p.section}/${nextInSec.slug}/">${esc(nextInSec.title)} →</a><div class="nr-progress" aria-hidden="true"><i style="width:${Math.round(nrDone / nrTotal * 100)}%"></i></div><p class="nr-meta">${nrMeta}</p></aside>` : '';
  const sibHtml = siblings.length
    ? `<section class="siblings"><h2>${esc(sec.title)}: മറ്റ് പേജുകൾ</h2><ul>${siblings
        .map((x) => `<li><a href="${rel(depthOf(p))}${x.section}/${x.slug}/">${esc(x.title)}</a></li>`)
        .join('')}</ul></section>`
    : '';
  const relHtml = related.length
    ? `<section class="related"><h2>ബന്ധപ്പെട്ട പേജുകൾ</h2><ul class="cards small">${related
        .map((r2) => `<li class="card"><a href="${rel(depthOf(p))}${r2.section}/${r2.slug}/"><span class="card-sec">${esc(secOf(r2.section).short)}</span><span class="card-title">${esc(r2.title)}</span></a></li>`)
        .join('')}</ul></section>`
    : '';

  return head({ page: p, title, desc: p.desc, canonical, type: 'article', jsonld }) + `
<div class="progress" aria-hidden="true"></div>
<main id="main" class="wrap article">
  ${crumb.html}
  <article>
    <header class="art-head">
      <p class="kicker"><a href="${rel(depthOf(p))}${p.section}/">${esc(sec.title)}</a></p>
  ${p.level ? `<p class="lesson-meta"><span class="lm-level">${levelLabel(p)}</span> · പാഠം ${p.lesson}${p.total ? ' / ' + p.total : ''}</p>${p.assumes ? `<p class="lesson-assumes">ഈ പാഠം അനുമാനിക്കുന്നത്: ${esc(p.assumes)}</p>` : ''}` : ''}
  <h1>${esc(p.title)}</h1>
      <p class="meta">${minutes} മിനിറ്റ് വായന${p.updated ? ` · പുതുക്കിയത് ${esc(p.updated)}` : ''}</p>
    </header>
    ${p.section === 'aqeeda' ? '<p class="audience">ഈ പേജ് മുസ്‌ലിം വായനക്കാർക്കുള്ളതാണ്: വിശ്വാസത്തെക്കുറിച്ചുള്ള ചർച്ചകൾക്ക് ഉത്തരം നൽകുന്നു. ഇസ്‌ലാമിനെ ആദ്യമായി അറിയാൻ വന്ന ഒരാൾക്ക് <a href="' + rel(depthOf(p)) + 'adisthanangal/">അടിസ്ഥാനങ്ങൾ</a> എന്ന വിഭാഗത്തിൽ നിന്ന് തുടങ്ങാം.</p>' : ''}
    ${p.claimDate ? `<div class="claim"><p class="claim-line"><strong>ആരോപണം</strong> ${esc(p.claim || '')}</p><p class="claim-meta">തീയതി: ${esc(p.claimDate)}${p.sourceName ? ' · ഉറവിടം: ' + esc(p.sourceName) : ''}${p.sourceUrl ? ` · <a href="${esc(p.sourceUrl)}" rel="noopener nofollow">യഥാർത്ഥ കുറിപ്പ്</a>` : ''}</p></div>` : ''}
    ${bodyHead}${toc}${bodyRest}
    ${p.level ? coursePager(p) : ''}
    ${refFootHtml}
    ${seriesHtml}
    ${nextReadHtml}
    <div class="share-row"><button class="btn bookmark-btn" type="button">സൂക്ഷിക്കുക</button><button class="btn copy-link" type="button">ലിങ്ക് പകർത്തുക</button><a class="btn wa-share" href="#" target="_blank" rel="noopener">WhatsApp</a><button class="btn share-card-btn" type="button">Share ചിത്രം</button></div>
    ${faqHtml}
    ${relHtml}
    ${EXERCISES[p.slug] ? exerciseHtml(p.slug, EXERCISES[p.slug]) : ''}
    ${sibHtml}
  </article>
</main>
${foot(p)}`;
}


/* ---------- section icons: flat, single colour, no faces, no living beings ---------- */
const ICON_PATHS = {
  arch: '<path d="M4 20V10a8 8 0 0 1 16 0v10"/><path d="M4 20h16"/>',
  book: '<path d="M6 4h11v16H6z"/><path d="M9 4v16"/><path d="M12 8h3"/><path d="M12 12h3"/><path d="M12 16h3"/>',
  scales: '<path d="M12 4v16"/><path d="M6 8h12"/><path d="M6 8l-3 6h6z"/><path d="M18 8l-3 6h6z"/>',
  lamp: '<path d="M6 20h12"/><path d="M8 20v-6l4-4 4 4v6"/><path d="M12 6v2"/>',
  minaret: '<path d="M9 20V8l3-4 3 4v12"/><path d="M7 20h10"/><path d="M12 8v6"/>',
  map: '<path d="M3 7l6-3 6 3 6-3v13l-6 3-6-3-6 3z"/><path d="M9 4v13"/><path d="M15 7v13"/><circle cx="16" cy="14" r="1.6"/><path d="M16 14l2.6-1.4"/>',
  pen: '<path d="M4 20l4-1 10-10-3-3L5 16z"/><path d="M14 6l3 3"/>',
  compass: '<circle cx="12" cy="12" r="8"/><path d="M9 15l2-6 4 4-6 2z"/>',
  mosque: '<path d="M4 20V12a4 4 0 0 1 8 0v8"/><path d="M12 20V12a4 4 0 0 1 8 0v8"/><path d="M4 20h16"/>',
  path: '<path d="M6 20c6 0 2-6 8-6s2-6 4-8"/>',
  globe: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16"/><path d="M12 4c3 3 3 13 0 16"/>'
};
const SECTION_ICON = {
  adisthanangal: 'arch', marupadi: 'scales', sanshayam: 'compass', aashayangal: 'book',
  aqeeda: 'lamp', quran: 'book', hadees: 'book', tarikh: 'path', fiqh: 'scales',
  arabi: 'pen', chintadharakal: 'pen', vibhagangal: 'map', sthree: 'arch',
  mahasin: 'arch', mathangal: 'globe', keralam: 'map', visekalanam: 'compass',
  granthalayam: 'book', samooham: 'globe', rashtreeyam: 'globe', lokam: 'globe',
  adab: 'lamp', samakalika: 'compass'
};
function sectionIcon(dir) {
  const key = SECTION_ICON[dir];
  if (!key) return '';
  return `<span class="sec-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[key]}</svg></span>`;
}

function renderSection(s) {
  const list = pagesIn(s.dir);
  const pseudo = { slug: '', section: s.dir, depth: 1, title: s.title, kind: 'section' };
  const canonical = `${BASE}/${s.dir}/`;
  const jsonld = [
    {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: s.title,
      description: s.desc,
      inLanguage: 'ml',
      url: canonical,
      isPartOf: { '@type': 'WebSite', name: cfg.name, url: BASE + '/' },
      hasPart: list.map((p) => ({ '@type': 'Article', headline: p.title, url: BASE + urlOf(p) })),
    },
  ];
  const cardOf = (p) => `<li class="card"><a href="${p.slug}/">${p.claimDate ? `<span class="card-date">${esc(p.claimDate)}</span>` : ''}${p.era ? `<span class="card-num">${String(p.order ?? '').padStart(3, '0')}</span>` : ''}<span class="card-title">${esc(p.title)}</span><span class="card-desc">${esc(p.desc)}</span></a></li>`;
  const cards = list.map(cardOf).join('');
  const eras = s.eras || [];
  const eraHtml = eras.map((e) => {
    const items = list.filter((p) => p.era === e.key);
    return `<section class="era"><h2 id="${e.key}">${esc(e.title)} <span class="era-count">${items.length}</span></h2><p class="era-desc">${esc(e.desc)}</p>${items.length ? (items.length > 8
      ? `<ol class="story-list">${items.map((p) => `<li><a href="${p.slug}/"><span class="sl-num">${String(p.order ?? '').padStart(3, '0')}</span><span class="sl-title">${esc(p.title)}</span></a></li>`).join('')}</ol>`
      : `<ul class="cards">${items.map(cardOf).join('')}</ul>`) : '<p class="empty">ഈ കാലഘട്ടത്തിലെ കഥകൾ ഉടൻ വരുന്നു.</p>'}</section>`;
  }).join('');
  /* A section may group its cards under headings it names in site.json. A page
     that belongs to no group would silently vanish from the hub, so that fails
     the build instead. */
  const groups = s.groups || [];
  const grouped = groups.map((g) => {
    const items = g.slugs.map((sl) => list.find((p) => p.slug === sl)).filter(Boolean);
    return `<section class="era"><h2 id="g-${g.key}">${esc(g.title)} <span class="era-count">${items.length}</span></h2>${g.desc ? `<p class="era-desc">${esc(g.desc)}</p>` : ''}${items.length ? `<ul class="cards">${items.map(cardOf).join('')}</ul>` : ''}</section>`;
  }).join('');
  if (groups.length) {
    const assigned = new Set(groups.flatMap((g) => g.slugs));
    const loose = list.filter((p) => !assigned.has(p.slug)).map((p) => p.slug);
    if (loose.length) throw new Error(`site.json: ${s.dir} lists ${loose.length} page(s) in no group: ${loose.join(', ')}`);
  }
  const others = visibleSections().filter((x) => x.dir !== s.dir);
  return head({ page: pseudo, title: `${s.title} | ${cfg.name}`, desc: s.desc, canonical, jsonld, noindex: !NUM.has(s.dir) }) + `
<main id="main" class="wrap">
  <nav class="crumbs" aria-label="പാത">${treeNumber(s.dir) !== '' ? `<span class="crumb-n" aria-hidden="true">${treeNumber(s.dir)}</span>` : ''}<a href="../">ഹോം</a>${topOf(s.dir) !== s.dir && sectionByDir(topOf(s.dir)) ? ` <span aria-hidden="true">›</span> <a href="../${topOf(s.dir)}/">${esc(sectionByDir(topOf(s.dir)).short)}</a>` : ''} <span aria-hidden="true">›</span> <span>${esc(s.title)}</span></nav>
  <header class="sec-head">
    ${sectionIcon(s.dir)}
    <h1>${esc(s.title)}</h1>
    ${s.intro ? `<p class="lede">${esc(s.intro)}</p>` : ''}
    ${s.note ? `<p class="sec-note">${esc(s.note)}</p>` : ''}
  </header>
  ${(TREE.find((t) => t.dir === s.dir)?.subs || []).length ? `<nav class="subnav" aria-label="ഉപവിഭാഗങ്ങൾ"><ul>${(TREE.find((t) => t.dir === s.dir).subs).map((d) => { const sd = sectionByDir(d); return sd ? `<li><a href="../${d}/"><span class="sn-n">${treeNumber(s.dir)}</span>${esc(sd.title)} <span class="sn-c">${pagesIn(d).length}</span></a></li>` : ''; }).join('')}</ul></nav>` : ''}
  ${s.course ? courseIndex(s, list, cardOf) : ''}
  ${groups.length ? `<nav class="era-nav" aria-label="വിഷയങ്ങൾ"><ul>${groups.map((g) => `<li><a href="#g-${g.key}">${esc(g.title)}</a></li>`).join('')}</ul></nav>${grouped}` : (eras.length ? `<nav class="era-nav" aria-label="കാലഘട്ടങ്ങൾ"><ul>${eras.map((e) => `<li><a href="#${e.key}">${esc(e.title)}</a></li>`).join('')}</ul></nav>${eraHtml}` : (list.length ? `<ul class="cards">${cards}</ul>` : '<p class="empty">ഈ വിഭാഗത്തിലെ പേജുകൾ ഉടൻ വരുന്നു.</p>'))}
  ${s.dir === 'quran' ? `<nav class="sura-link" aria-label="ഖുർആൻ സൂറത്തുകൾ"><a href="surahs/">ഖുർആൻ മുഴുവൻ: നൂറ്റിപതിനാല് സൂറത്തുകൾ, വചനം വചനമായി <span aria-hidden="true">→</span></a></nav>` : ''}
  ${s.dir === 'arabi' ? `<nav class="sura-link" aria-label="അറബി കോഴ്സ്"><a href="kors/">അറബി കോഴ്സ്: പാഠം ഒന്ന് മുതൽ, പുസ്തകത്തിന്റെ ക്രമത്തിൽ <span aria-hidden="true">→</span></a></nav>` : ''}
  ${quizHtml(s.dir, (QUIZ.sections || {})[s.dir], false)}
  <nav class="other-secs" aria-label="മറ്റ് വിഭാഗങ്ങൾ"><p class="box-label">മറ്റ് വിഭാഗങ്ങൾ</p><ul>${others
    .map((o) => `<li><a href="../${o.dir}/">${esc(o.title)}</a></li>`)
    .join('')}</ul></nav>
</main>
${foot(pseudo)}`;
}


function renderSearch() {
  const pseudo = { slug: 'search', section: null, depth: 1, title: 'തിരയുക', kind: 'page' };
  const canonical = `${BASE}/search/`;
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'SearchResultsPage', name: 'തിരയുക', url: canonical, inLanguage: 'ml' }];
  const groups = SECTIONS.map((sec) => {
    const items = pagesIn(sec.dir);
    if (!items.length) return '';
    return `<section class="era"><h2 id="${sec.dir}">${esc(sec.title)} <span class="era-count">${items.length}</span></h2><ul class="cards">${items
      .map((p) => `<li class="card"><a href="../${sec.dir}/${p.slug}/"><span class="card-title">${esc(p.title)}</span><span class="card-desc">${esc(p.desc)}</span></a></li>`)
      .join('')}</ul></section>`;
  }).join('');
  return head({ page: pseudo, title: `തിരയുക | ${cfg.name}`, desc: 'മനാറയിലെ എല്ലാ പേജുകളിലും തിരയുക: അടിസ്ഥാനങ്ങൾ, മറുപടികൾ, സംശയങ്ങൾ, ഫിഖ്ഹ്, താരീഖ്, ചിന്താധാരകൾ.', canonical, jsonld }) + `
<main id="main" class="wrap">
  <nav class="crumbs" aria-label="പാത"><a href="../">ഹോം</a> <span aria-hidden="true">›</span> <span>തിരയുക</span></nav>
  <header class="sec-head">
    <h1>തിരയുക</h1>
    <p class="lede">ഒരു വാക്കോ ചോദ്യമോ ടൈപ്പ് ചെയ്യുക. എഴുതുമ്പോൾ തന്നെ ഫലം വരും.</p>
  </header>
  <form class="search-form" role="search" onsubmit="return false">
    <label class="sr-only" for="q">തിരയാനുള്ള വാക്ക്</label>
    <input id="q" type="search" name="q" placeholder="ഉദാ: നമസ്കാരം, പലിശ, ഖദർ" autocomplete="off">
  </form>
  <ul id="results" class="cards"></ul>
  <noscript><p class="empty">തിരയാൻ ജാവാസ്ക്രിപ്റ്റ് വേണം. താഴെ എല്ലാ പേജുകളും ക്രമത്തിൽ നൽകിയിരിക്കുന്നു.</p>${groups}</noscript>
</main>
${foot(pseudo)}`;
}

function renderHome() {
  const pseudo = { slug: '', section: null, depth: 0, title: cfg.name, kind: 'home' };
  const canonical = `${BASE}/`;
  const jsonld = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: cfg.name,
      alternateName: cfg.nameLatin,
      url: BASE + '/',
      inLanguage: 'ml',
      description: cfg.description,
      publisher: { '@type': 'Organization', name: cfg.name, url: BASE + '/' },
    },
  ];
  const secCards = visibleSections().map((s) => {
    const top = pagesIn(s.dir).slice(0, 3);
    const mi = SECTIONS.indexOf(s) % MOTIFS.length;
    return `<li class="sec-card"><svg class="motif" aria-hidden="true" focusable="false"><use href="#${MOTIFS[mi]}"/></svg><a class="sec-card-head" href="${s.dir}/"><h2>${esc(s.title)}</h2><p>${esc(s.desc)}</p></a><ul>${top
      .map((p) => `<li><a href="${s.dir}/${p.slug}/">${esc(p.title)}</a></li>`)
      .join('')}</ul></li>`;
  }).join('');
  return head({ page: pseudo, title: `${cfg.name}: ${cfg.tagline}`, desc: cfg.description, canonical, jsonld }) + `
<main id="main">
  <section class="hero">
    <div class="wrap hero-in">
      <div class="hero-copy">
      <svg class="hero-motif" viewBox="0 0 200 200" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.2"><path d="M100 6l22 58 58 22-58 22-22 58-22-58-58-22 58-22z"/><circle cx="100" cy="86" r="52"/><circle cx="100" cy="86" r="34"/><path d="M100 6v160M20 86h160"/></g></svg>
      <p class="hero-kicker">ഇസ്‌ലാം അറിയാൻ ഒരു ലളിതമായ വഴി</p>
      <h1>ഇസ്‌ലാമിനെക്കുറിച്ച് വ്യക്തമായി, ഉറവിടത്തോടെ.</h1>
      <p class="hero-lede">അടിസ്ഥാനങ്ങൾ മുതൽ സംശയങ്ങൾ വരെ, ലളിതമായ മലയാളത്തിൽ, ഖുർആനും പ്രാമാണിക ഹദീസുകളും ഇസ്‌ലാമിക പണ്ഡിതന്മാരുടെ വിശദീകരണങ്ങളും അടിസ്ഥാനമാക്കി എഴുതിയ ഉത്തരങ്ങൾ.</p>
      <p class="hero-actions"><a class="btn btn-primary" href="adisthanangal/">അടിസ്ഥാനങ്ങളിൽ നിന്ന് തുടങ്ങാം</a><a class="btn ghost" href="tree/">ഉള്ളടക്കക്രമം കാണുക</a></p>
      </div>
      <aside class="hero-panel" aria-label="ഇവിടെ നിന്ന് തുടങ്ങാം">
        <p>ഇവിടെ നിന്ന് തുടങ്ങാം</p>
        <ul>
          <li><a href="adisthanangal/">ഇസ്‌ലാമിന്റെ അടിസ്ഥാനങ്ങൾ <span aria-hidden="true">→</span></a></li>
          <li><a href="marupadi/">ആശയക്കുഴപ്പങ്ങൾക്ക് മറുപടി <span aria-hidden="true">→</span></a></li>
          <li><a href="sanshayam/">സംശയങ്ങൾക്ക് ഉത്തരം <span aria-hidden="true">→</span></a></li>
          <li><a href="tarikh/">താരീഖ്: കഥകളിലൂടെ <span aria-hidden="true">→</span></a></li>
          <li><a href="https://sidra-women.pages.dev/">സിദ്ര: വനിതകൾക്ക് <span aria-hidden="true">→</span></a></li>
          <li><a href="https://rumman-kids.pages.dev/">റുമ്മാൻ: കുട്ടികൾക്ക് <span aria-hidden="true">→</span></a></li>
        </ul>
      </aside>
    </div>
  </section>
  <section class="wrap home-secs">
    <h2 class="sr-only">വിഭാഗങ്ങൾ</h2>
    <ul class="sec-grid">${secCards}</ul>
  </section>
</main>
${foot(pseudo)}`;
}

const DRAFT_UI = `
<div class="draft-banner" role="status">ഇത് ഒരു കരടാണ് · പ്രസിദ്ധീകരിച്ച ലേഖനം അല്ല</div>
<script>
(function () {
  var blocks = document.querySelectorAll('.draft-block[data-editable]');
  var dirty = {};
  blocks.forEach(function (b) {
    b.addEventListener('click', function () {
      if (b.isContentEditable) return;
      var r = document.caretRangeFromPoint ? document.caretRangeFromPoint(event.clientX, event.clientY) : null;
      b.dataset.orig = b.textContent;
      b.setAttribute('contenteditable', 'true');
      b.focus({ preventScroll: true });
      if (r) { var sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }
    });
    b.addEventListener('blur', function () {
      b.removeAttribute('contenteditable');
      if (b.textContent !== b.dataset.orig) dirty[b.dataset.src] = b.textContent;
    });
  });
  function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) });
  }
  document.querySelectorAll('.draft-block[data-source]').forEach(function (b) {
    b.addEventListener('click', function (ev) {
      if (ev.target.closest('a')) return;
      var box = document.createElement('div');
      box.className = 'draft-source';
      box.innerHTML = '<p class="draft-source-hint">ഈ ഭാഗം നേരിട്ട് എഡിറ്റ് ചെയ്യാനാകില്ല. ഉറവിടം താഴെ.</p>' +
        '<textarea spellcheck="false"></textarea>' +
        '<div class="draft-source-row"><button class="ok">സേവ് ചെയ്യുക</button><button class="no">അടയ്ക്കുക</button></div>';
      var ta = box.querySelector('textarea');
      ta.value = new TextDecoder().decode(Uint8Array.from(atob(b.getAttribute('data-source')), function (c) { return c.charCodeAt(0); }));
      box.querySelector('.no').onclick = function () { box.remove(); };
      box.querySelector('.ok').onclick = function () {
        var a = b.dataset.src.split('-');
        dirty[b.dataset.src] = ta.value;
        b.setAttribute('data-source', btoa(String.fromCharCode.apply(null, new TextEncoder().encode(ta.value))));
        box.remove();
      };
      b.parentNode.insertBefore(box, b.nextSibling);
      ta.focus();
    });
  });
  var bar = document.createElement('div');
  bar.className = 'draft-actions';
  bar.innerHTML = '<button id="d-save">സേവ് ചെയ്യുക</button><button id="d-approve" class="primary">അംഗീകരിച്ച് പ്രസിദ്ധീകരിക്കുക</button><button id="d-reject">അംഗീകരിക്കുന്നില്ല</button><span id="d-status"></span>'
    + '<div id="d-reject-box" hidden><label for="d-reason">എന്താണ് തിരുത്തേണ്ടത്?</label><textarea id="d-reason" rows="3" placeholder="കാരണം ഇവിടെ എഴുതുക"></textarea><div class="row"><button id="d-reject-go" class="primary">അയയ്ക്കുക</button><button id="d-reject-cancel">റദ്ദാക്കുക</button></div></div>';
  var art = document.querySelector('article') || document.querySelector('main');
  art.parentNode.insertBefore(bar, art.nextSibling);
  var st = bar.querySelector('#d-status');
  var parts = location.pathname.split('/').filter(Boolean);
  var section = parts[0], slug = parts[1];
  function payload() {
    return { section: section, slug: slug, blocks: Object.keys(dirty).map(function (k) {
      var a = k.split('-'); return { start: +a[0], end: +a[1], text: dirty[k] };
    }) };
  }
  bar.querySelector('#d-save').onclick = function () {
    if (!Object.keys(dirty).length) { st.textContent = 'മാറ്റങ്ങളൊന്നുമില്ല'; return; }
    st.textContent = 'സേവ് ചെയ്യുന്നു…';
    post('/api/save-blocks', payload()).then(function (r) {
      st.textContent = r.ok ? 'സേവ് ചെയ്തു' : 'സേവ് പരാജയപ്പെട്ടു (' + r.status + ')';
      if (r.ok) dirty = {};
    });
  };
  /* The next chapter, taken from the queue bar the page already carries, so a
     decision moves him on instead of leaving him on the page he just decided. */
  var nextLink = document.querySelector('.queue-bar a[href]');
  var nextHref = nextLink ? nextLink.getAttribute('href') : null;
  function goNext(msg) {
    if (!nextHref) { st.textContent = msg + ' · ഇതാണ് അവസാനത്തേത്'; return; }
    st.textContent = msg + ' · അടുത്തതിലേക്ക്…';
    setTimeout(function () { location.href = nextHref; }, 900);
  }
  bar.querySelector('#d-approve').onclick = function () {
    if (!confirm('ഈ ലേഖനം അംഗീകരിച്ച് പ്രസിദ്ധീകരിക്കണോ?')) return;
    st.textContent = 'അംഗീകരിക്കുന്നു…';
    post('/api/save-blocks', payload())
      .then(function (r) { if (!r.ok) throw new Error(r.status); return post('/api/approve', { section: section, slug: slug }); })
      .then(function (r) { if (!r.ok) { st.textContent = 'അംഗീകരണം പരാജയപ്പെട്ടു (' + r.status + ')'; return; } goNext('അംഗീകരിച്ചു'); })
      .catch(function (e) { st.textContent = 'പരാജയപ്പെട്ടു (' + e.message + ')'; });
  };
  var rbox = bar.querySelector('#d-reject-box'), rta = bar.querySelector('#d-reason');
  bar.querySelector('#d-reject').onclick = function () { rbox.hidden = false; rta.focus(); };
  bar.querySelector('#d-reject-cancel').onclick = function () { rbox.hidden = true; rta.value = ''; };
  bar.querySelector('#d-reject-go').onclick = function () {
    var why = rta.value.trim();
    if (why.length < 3) { st.textContent = 'കാരണം എഴുതേണ്ടതുണ്ട്'; rta.focus(); return; }
    st.textContent = 'അയയ്ക്കുന്നു…';
    post('/api/reject', { section: section, slug: slug, reason: why })
      .then(function (r) { if (!r.ok) { st.textContent = 'അയയ്ക്കാനായില്ല (' + r.status + ')'; return; } goNext('അംഗീകരിച്ചിട്ടില്ല'); })
      .catch(function (e) { st.textContent = 'പരാജയപ്പെട്ടു (' + e.message + ')'; });
  };
})();
</script>
<style>
  .queue-bar { position: sticky; top: 34px; z-index: 49; display: flex; gap: 12px; align-items: center; justify-content: space-between; background: #fff; border-bottom: 1px solid #d9d3c4; padding: 8px 14px; font: 14px/1.4 system-ui, sans-serif; }
  .queue-bar a { color: #0e5b43; text-decoration: none; }
  .draft-banner { position: sticky; top: 0; z-index: 50; background: #0e5b43; color: #fff; font: 500 14px/1.4 system-ui, sans-serif; padding: 8px 14px; text-align: center; }
  .draft-block[data-editable] { cursor: text; border-radius: 4px; }
  .draft-block[data-editable]:hover { background: rgba(14,91,67,.05); }
  .draft-block[contenteditable="true"] { outline: 2px solid #0e5b43; outline-offset: 3px; background: #fff; }
  .draft-actions { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; padding: 28px 0 64px; font: 16px/1.5 system-ui, sans-serif; }
  .draft-actions button { font: inherit; padding: 12px 18px; border-radius: 999px; border: 1px solid #0e5b43; background: #fff; color: #0e5b43; }
  .draft-actions button.primary { background: #0e5b43; color: #fff; }
  .draft-source { margin: 14px 0 24px; padding: 12px; border: 1px solid #d9d3c4; border-radius: 10px; background: #fff; font: 15px/1.5 system-ui, sans-serif; }
  .draft-source-hint { margin: 0 0 8px; color: #555; }
  .draft-source textarea { width: 100%; min-height: 9em; padding: 10px; border: 1px solid #d9d3c4; border-radius: 8px; font: 14px/1.6 ui-monospace, Menlo, monospace; color: #1d1d1b; }
  .draft-source-row { display: flex; gap: 8px; margin-top: 8px; }
  .draft-source-row button { font: inherit; padding: 9px 16px; border-radius: 999px; border: 1px solid #0e5b43; background: #fff; color: #0e5b43; }
  .draft-source-row button.ok { background: #0e5b43; color: #fff; }
  .draft-actions #d-reject { border-color: #8a2b2b; color: #8a2b2b; }
  #d-reject-box { flex-basis: 100%; margin-top: 6px; }
  #d-reject-box label { display: block; margin-bottom: 6px; color: #8a2b2b; }
  #d-reject-box textarea { width: 100%; padding: 10px; border: 1px solid #d9d3c4; border-radius: 8px; font: inherit; }
  #d-reject-box .row { display: flex; gap: 8px; margin-top: 8px; }
</style>`;

function renderPage(p) {
  const state = { toc: [] };
  const bodyHtml = DRAFT_MODE && p.draft ? renderBlocksRanged(p.body, p, state) : renderBlocks(p.body, p, state);
  const canonical = `${BASE}${urlOf(p)}`;
  const crumb = breadcrumbs(p, p.title);
  const jsonld = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: p.title,
      description: p.desc,
      inLanguage: 'ml',
      url: canonical,
      isPartOf: { '@type': 'WebSite', name: cfg.name, url: BASE + '/' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: crumb.items.map((it, idx) => ({ '@type': 'ListItem', position: idx + 1, name: it.name, item: BASE + it.url })),
    },
  ];
  return head({ page: p, title: p.seoTitle || `${p.title} | ${cfg.name}`, desc: p.desc, canonical, jsonld, noindex: p.noindex === true }) + `
<main id="main" class="wrap article">
  ${crumb.html}
  <article>
    <header class="art-head"><h1>${esc(p.title)}</h1>${p.date ? `<p class="meta">തീയതി ${esc(p.date)}</p>` : ''}${p.updated ? `<p class="meta">പുതുക്കിയത് ${esc(p.updated)}</p>` : ''}</header>
    ${bodyHtml}
    ${faqBlock(p)}
  </article>
</main>
${foot(p)}`;
}



/* ---------- children's edition ---------- */
const KIDS_SRC = path.join(ROOT, 'content-kids');
const kidsPages = fs.existsSync(KIDS_SRC)
  ? fs.readdirSync(KIDS_SRC).filter((f) => f.endsWith('.md')).map((f) => {
      const { meta, body } = parseFile(path.join(KIDS_SRC, f));
      return { ...meta, body: stripDupTitle(dedash(body, `kids/${meta.slug || f}`), meta.title, `kids/${meta.slug || f}`), section: 'kids', srcFile: f, file: path.join(KIDS_SRC, f), kind: 'article' };
    }).sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
  : [];
const kidsBySlug = new Map();
for (const p of kidsPages) {
  if (kidsBySlug.has(p.slug)) throw new Error('Duplicate kids slug: ' + p.slug);
  kidsBySlug.set(p.slug, p);
  p.__bySlug = kidsBySlug;
}

assignMeta(kidsPages, () => 'റുമ്മാൻ');

/* ---------- visible sections: a section shows only when it has pages ----------
   Numbering is derived from the order in site.json among the visible ones, so an
   empty or held section never leaves a gap, and publishing one shifts the rest. */
const sectionPages = (dir) => (dir === 'kids' ? kidsPages.length : pagesIn(dir).length);
const treeHasPages = (t) => sectionPages(t.dir) > 0 || (t.subs || []).some((d) => pagesIn(d).length > 0);
TOP = TREE.filter((t) => !t.hidden && (treeHasPages(t) || t.showWhenEmpty));
NUM = new Map(); { let n = 0; for (const t of TOP) { if (!AUDIENCE.has(t.dir)) NUM.set(t.dir, ++n); } }
const visibleSections = () => TOP.map((t) => sectionByDir(t.dir)).filter(Boolean);
const ML_COUNT = ['പൂജ്യം', 'ഒന്ന്', 'രണ്ട്', 'മൂന്ന്', 'നാല്', 'അഞ്ച്', 'ആറ്', 'ഏഴ്', 'എട്ട്', 'ഒമ്പത്', 'പത്ത്', 'പതിനൊന്ന്', 'പന്ത്രണ്ട്', 'പതിമൂന്ന്', 'പതിനാല്', 'പതിനഞ്ച്', 'പതിനാറ്', 'പതിനേഴ്', 'പതിനെട്ട്', 'പത്തൊമ്പത്', 'ഇരുപത്'];
const mlCount = (n) => ML_COUNT[n] || String(n);

function kidsHead({ page, title, desc, canonical, jsonld = [] }) {
  const r = page.slug ? '../../' : '../';
  return `<!doctype html>
<html lang="ml" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title).split(SAW).join('സ്വല്ലല്ലാഹു അലൈഹി വസല്ലം')}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="index,follow">
<link rel="icon" href="/assets/favicon-32.png" sizes="32x32" type="image/png">
<link rel="icon" href="/assets/mark-small.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<meta property="og:image" content="https://manaara.pages.dev/assets/social-card.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="manifest" href="${r}site.webmanifest">
<link rel="preload" href="/assets/fonts/Manjari-400-normal-108645.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/kids.css">
${jsonld.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join('\n')}
</head>
<body class="kids">
<a class="skip" href="#main">ഉള്ളടക്കത്തിലേക്ക്</a>
<header class="k-head">
  <div class="k-wrap k-head-in">
    <a class="k-brand" href="${page.slug ? '../' : './'}"><img class="k-mark" src="/assets/mark-small.svg" alt="" width="26" height="26" decoding="async"><span>റുമ്മാൻ</span></a>
    <nav class="k-nav" aria-label="പാഠങ്ങൾ">${kidsPages.slice(0, 8).map((p) => `<a href="${page.slug ? '../' : './'}${p.slug}/"${page.slug === p.slug ? ' aria-current="page"' : ''}>${esc(p.short || p.title)}</a>`).join('')}</nav>
    <a class="k-switch" href="${r}">വലിയവർക്കുള്ള സൈറ്റ്</a>
  </div>
</header>`;
}

function kidsFoot() {
  return `${SPRITE}<footer class="k-foot">
  <div class="k-wrap">
    <p>റുമ്മാൻ · കുട്ടികൾക്കുള്ള പതിപ്പ്</p>
    <p class="k-inst">${esc(cfg.attribution)}</p>
    <p><a href="../">വലിയവർക്കുള്ള സൈറ്റിലേക്ക് മടങ്ങുക</a></p>
  </div>
</footer>
<script src="/assets/app.js" defer></script>
<script src="/assets/kids-lang.js" defer></script>
<script src="/assets/kids-lessons-en.js" defer></script>
<script src="/assets/kids-quiz.js" defer></script>
<script src="/assets/kids-interactive.js" defer></script>
<script src="/assets/kids-leaderboard.js" defer></script>
<script src="/assets/kids-path.js" defer></script>
<script src="/assets/course-exam.js" defer></script>
<script src="/assets/kids-games.js" defer></script>
</body>
</html>`;
}

function renderKidsHome() {
  const pseudo = { slug: '', section: 'kids', depth: 1, title: 'റുമ്മാൻ' };
  const canonical = `${BASE}/kids/`;
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'റുമ്മാൻ', url: canonical, inLanguage: 'ml' }];
  const cards = kidsPages.map((p) => `<li class="k-card"><a href="${p.slug}/"><span class="k-card-star" aria-hidden="true">${MOTIF.star()}</span><svg class="k-motif" aria-hidden="true"><use href="#${MOTIFS[(p.order ?? 0) % MOTIFS.length]}"/></svg><span class="k-card-title">${esc(p.title)}</span><span class="k-card-desc">${esc(p.desc)}</span></a></li>`).join('');
  return kidsHead({ page: pseudo, title: 'റുമ്മാൻ | മനാറ', desc: 'കുട്ടികൾക്കായി ലളിതമായ ഇസ്‌ലാം പാഠങ്ങൾ: അല്ലാഹു, പ്രവാചകൻ, അഞ്ച് സ്തംഭങ്ങൾ, ഖുർആൻ, നമസ്കാരം, നല്ല സ്വഭാവം.', canonical, jsonld }).replace('</head>', `<link rel="stylesheet" href="/assets/kids-hub.css"></head>`) + `
<main id="main" class="k-wrap">
  <nav class="crumbs" aria-label="പാത"><a href="../">ഹോം</a> <span aria-hidden="true">›</span> <span>റുമ്മാൻ</span></nav>
  <section class="k-hero">
    <span class="k-hero-arch" aria-hidden="true">${MOTIF.arch()}</span>
    <h1>ചെറിയ കഥകളിൽ, ചെറിയ വാക്കുകളിൽ</h1>
    <p class="k-lede">ഇവിടെ ഓരോ പേജിലും ഒരു കാര്യം മാത്രം. വായിച്ചു തുടങ്ങാം.</p>
    <span class="k-hero-rule" aria-hidden="true">${MOTIF.rule()}</span>
  </section>
  <p class="k-games-link"><a href="games/">കളികൾ കളിക്കാം ★</a> <a href="letters/">അറബി അക്ഷരങ്ങൾ</a></p>
  <ul class="k-grid">${cards}</ul>
</main>
${kidsFoot()}`;
}


function exerciseHtml(key, items, kids = false) {
  if (!items || !items.length) return '';
  const pts = { easy: (QUIZ.points || {}).easy || 5, hard: (QUIZ.points || {}).hard || 10 };
  const list = items.map((it, n) => `<li class="ex-q" data-a="${it.a}" data-pts="${it.lvl === 'hard' ? pts.hard : pts.easy}">
      <p class="ex-t"><span class="ex-n" aria-hidden="true">${n + 1}</span> ${esc(it.q)}</p>
      <div class="ex-opts" role="group" aria-label="ഉത്തരം തിരഞ്ഞെടുക്കുക">${it.o.map((o, i) => `<button type="button" class="ex-o" data-i="${i}">${esc(o)}</button>`).join('')}</div>
      <p class="ex-fb" role="status" aria-live="polite"></p>
      <p class="ex-e" hidden>${esc(it.e || '')}</p>
    </li>`).join('');
  return `<section class="ex" data-ex="${esc(key)}">
  <h2>${kids ? 'ചെറിയ ചോദ്യങ്ങൾ' : 'അഭ്യാസം'}</h2>
  <p class="ex-intro">${kids ? 'ഓരോ ചോദ്യത്തിനും ഒരു ഉത്തരം. തെറ്റിയാൽ കുഴപ്പമില്ല.' : 'ഈ പാഠത്തിൽ നിന്നുള്ള ചോദ്യങ്ങൾ. ഉത്തരം തിരഞ്ഞെടുത്താൽ ഉടൻ ഫലം കാണാം.'}</p>
  <ol class="ex-list">${list}</ol>
  <p class="ex-board" role="status" aria-live="polite">ശരി <strong class="ex-ok">0</strong> · തെറ്റ് <strong class="ex-no">0</strong> · പോയിന്റ് <strong class="ex-pts">0</strong></p>
</section>`;
}

function quizHtml(key, items, kids) {
  const data = (items && items.length) ? items : ((QUIZ.kids || {})[key] || []);
  if (!data.length) return '';
  return exerciseHtml(key, data, kids);
}
function _oldQuiz(key, items, kids) {
  if (!items || !items.length) return '';
  const pts = QUIZ.points || { easy: 5, hard: 10 };
  const list = items.map((it, n) => `<li class="qz" data-a="${it.a}" data-lvl="${it.lvl || 'easy'}">
      <p class="qz-q"><span class="qz-n">${n + 1}</span> ${esc(it.q)}</p>
      <ul class="qz-opts">${it.o.map((o, i) => `<li><label><input type="radio" name="${esc(key)}-${n}" value="${i}"><span>${esc(o)}</span></label></li>`).join('')}</ul>
      <details class="qz-a"><summary>ഉത്തരവും വിശദീകരണവും</summary>
        <p><strong>ശരിയുത്തരം:</strong> ${esc(it.o[it.a])}</p>
        <p class="qz-e">${esc(it.e)}</p>
      </details>
    </li>`).join('');
  return `<section class="quiz" data-quiz="${esc(key)}" data-easy="${pts.easy}" data-hard="${pts.hard}">
  <h2>${kids ? 'ചെറിയ ചോദ്യങ്ങൾ' : 'ഈ വിഭാഗത്തിൽ നിന്നുള്ള ചോദ്യങ്ങൾ'}</h2>
  <p class="qz-intro">${kids ? 'ഓരോ ചോദ്യത്തിനും ഒരു ഉത്തരം. തെറ്റിയാൽ കുഴപ്പമില്ല; വിശദീകരണം വായിക്കുക.' : 'ഓരോ ചോദ്യത്തിനും ഒരു ശരിയുത്തരം. ഉത്തരം തിരഞ്ഞെടുത്താൽ വിശദീകരണം തുറക്കും; ജാവാസ്ക്രിപ്റ്റ് ഇല്ലെങ്കിൽ താഴെയുള്ള ഉത്തരം തുറക്കാം.'}</p>
  <ol class="qz-list">${list}</ol>
  <p class="qz-score" aria-live="polite">${kids ? `ഇവിടെ കിട്ടിയ പോയിന്റ്: <strong class="qz-pts">0</strong>` : ''}</p>
</section>`;
}



/* A lesson's level is a key from site.json's course.levels, and the label above
   the lesson number is derived from it. The primer is its own step with its own
   name, so it is not given a volume label. */
function levelLabel(p) {
  if (p.level === 'primer') return 'തുകക്കം';
  if (p.part === 'reference') return `ഘട്ടം ${p.level}`;
  return `${['ഒന്നാം', 'രണ്ടാം', 'മൂന്നാം', 'നാലാം'][(p.volume || 1) - 1]} ഭാഗം`;
}

function coursePager(p) {
  const part = p.part || String(p.level);
  /* Both volumes are one part, so the pager has to order by volume first; sorting
     by lesson alone walks out of volume 2 into volume 1's lesson 1. */
  const all = pagesIn('arabi').filter((x) => x.level && (x.part || String(x.level)) === part).sort((a, b) => (a.volume || 1) - (b.volume || 1) || a.lesson - b.lesson);
  const i = all.findIndex((x) => x.slug === p.slug);
  const prev = i > 0 ? all[i - 1] : null;
  const next = i >= 0 && i < all.length - 1 ? all[i + 1] : null;
  if (!prev && !next) return '';
  return `<nav class="lesson-pager" aria-label="അടുത്തതും മുൻപത്തേതും">
    ${prev ? `<a class="lp-prev" href="../${prev.slug}/">← ${levelLabel(prev)} · പാഠം ${prev.lesson}: ${esc(prev.title.replace(/^പാഠം\s*\d+:\s*/, ''))}</a>` : '<span></span>'}
    ${next ? `<a class="lp-next" href="../${next.slug}/">${levelLabel(next)} · പാഠം ${next.lesson}: ${esc(next.title.replace(/^പാഠം\s*\d+:\s*/, ''))} →</a>` : '<span></span>'}
  </nav>`;
}

function courseIndex(s, list, cardOf) {
  const lessons = list.filter((p) => p.level).sort((a, b) => (a.level - b.level) || (a.lesson - b.lesson));
  const others = list.filter((p) => !p.level);
  const levels = (s.course.levels || []).filter((lv) => lessons.some((p) => p.level === lv.key)).map((lv) => {
    const items = lessons.filter((p) => p.level === lv.key);
    return `<section class="course-level"><h2 id="level-${lv.key}">${esc(lv.title)} <span class="era-count">${items.length}</span></h2>
      <p class="era-desc">${esc(lv.desc)}</p>
      <ol class="lesson-list">${items.map((p) => `<li><a href="${p.slug}/" data-lesson="${p.slug}"><span class="ll-num">${String(p.lesson).padStart(2, '0')}</span><span class="ll-title">${esc(p.title.replace(/^പാഠം\s*\d+:\s*/, ''))}</span><span class="ll-min">${p.minutes ? p.minutes + ' മിനിറ്റ്' : ''}</span></a></li>`).join('')}</ol>
    </section>`;
  }).join('');
  return `<div class="course">${levels}</div>
  ${others.length ? `<section class="course-level"><h2>പൊതു പേജുകൾ <span class="era-count">${others.length}</span></h2><ul class="cards">${others.map(cardOf).join('')}</ul></section>` : ''}`;
}


/* ---------- women's section: its own shell, one door back ---------- */
function sthreeHead({ title, desc, canonical, jsonld = [], slug }) {
  const r = slug ? '../../' : '../';
  const sec = SECTIONS.find((x) => x.dir === 'sthree');
  return `<!doctype html>
<html lang="ml" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title).split(SAW).join('സ്വല്ലല്ലാഹു അലൈഹി വസല്ലം')}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="index,follow">
<link rel="icon" href="${r}assets/favicon-32.png" sizes="32x32" type="image/png">
<link rel="icon" href="${r}assets/mark-small.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${r}assets/apple-touch-icon.png">
<meta property="og:image" content="https://manaara.pages.dev/assets/social-card.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="manifest" href="${r}site.webmanifest">
<link rel="preload" href="${r}assets/fonts/Manjari-400-normal-108645.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${r}assets/style.css">
<link rel="stylesheet" href="${r}assets/sthree.css">
<link rel="stylesheet" href="/assets/sthree-theme.css">
${jsonld.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join('\n')}
</head>
<body class="sthree">
<a class="skip" href="#main">ഉള്ളടക്കത്തിലേക്ക്</a>
<header class="s-head">
  <div class="wrap s-head-in">
    <a class="s-brand" href="${slug ? '../' : './'}"><img class="s-mark" src="${r}assets/mark.svg" alt="" width="26" height="26" decoding="async"><span>സിദ്ര</span></a>
    <nav class="s-nav" aria-label="വിഷയങ്ങൾ">${(sec.subsections || []).map((t) => `<a href="${slug ? '../' : './'}${t.key}/">${esc(t.title)}</a>`).join('')}</nav>
    <a class="s-switch" href="${r}">മുഖ്യ സൈറ്റിലേക്ക്</a>
  </div>
</header>`;
}

function sthreeFoot() {
  return `<footer class="s-foot"><div class="wrap">
  <p class="s-note">ആരോഗ്യത്തെക്കുറിച്ചുള്ള ചോദ്യങ്ങൾക്ക് ഡോക്ടറെ സമീപിക്കുക. വിധിയെക്കുറിച്ചുള്ള ചോദ്യങ്ങൾക്ക് പണ്ഡിതനെ സമീപിക്കുക.</p>
  <p class="s-note s-copy">© ${new Date().getFullYear()} മനാറ</p>
  <p class="s-note"><a href="/">മുഖ്യ സൈറ്റ്</a> · <a href="/kids/">റുമ്മാൻ</a></p>
  <p class="s-inst">${esc(cfg.attribution)}</p>
</div></footer>
<script src="/assets/sthree.js" defer></script>
<script src="/assets/course-exam.js" defer></script>
<script src="/assets/app.js" defer></script>
</div></footer>
<script src="/assets/app.js" defer></script>
</body></html>`;
}


function renderTree() {
  const canonical = `${BASE}/tree/`;
  const rows = TOP.map((t) => {
    const sec = sectionByDir(t.dir) || { title: treeLabel(t.dir), desc: 'കുട്ടികൾക്കായുള്ള വിഭാഗം, അതിന്റെ സ്വന്തം രൂപത്തിൽ.' };
    const own = treeCount(t.dir);
    const subs = (t.subs || []).map((d) => {
      const sd = sectionByDir(d);
      if (!sd) return '';
      return `<li><a href="../${d}/"><span class="tr-n">${NUM.get(t.dir)}</span><span class="tr-title">${esc(sd.title)}</span><span class="tr-count">${treeCount(d)}</span></a></li>`;
    }).join('');
    return `<section class="tr-sec"><h2><span class="tr-n">${NUM.get(t.dir)}</span><a href="../${t.dir}/">${esc(sec.title)}</a> <span class="tr-count">${own} പേജ്</span></h2>
      <p class="tr-desc">${esc(sec.desc)}</p>
      ${subs ? `<ul class="tr-subs">${subs}</ul>` : ''}</section>`;
  }).join('');
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'ഉള്ളടക്കക്രമം', url: canonical, inLanguage: 'ml' }];
  return head({ page: { slug: 'tree', depth: 1, title: 'ഉള്ളടക്കക്രമം' }, title: `ഉള്ളടക്കക്രമം | ${cfg.name}`, desc: 'സൈറ്റിലെ എല്ലാ വിഭാഗങ്ങളും ഉപവിഭാഗങ്ങളും അവയുടെ ക്രമവും ഒരു പേജിൽ: എവിടെ നിന്ന് തുടങ്ങണം, ഏത് വിഷയം ഏത് വിഭാഗത്തിൽ എന്ന് കാണാം.', canonical, jsonld }) + `
<main id="main" class="wrap">
  <nav class="crumbs" aria-label="പാത"><a href="../">ഹോം</a> <span aria-hidden="true">›</span> <span>ഉള്ളടക്കക്രമം</span></nav>
  <header class="sec-head"><h1>ഉള്ളടക്കക്രമം</h1><p class="lede">${mlCount(TOP.length)} വിഭാഗങ്ങൾ, അവയുടെ ക്രമത്തിൽ. ഓരോ വിഭാഗത്തിനും കീഴിൽ അതിന്റെ ഉപവിഭാഗങ്ങൾ.</p></header>
  <div class="table-wrap">${rows}</div>
  <p class="table-hint">പട്ടിക വലിച്ച് നോക്കുക.</p>
</main>
${foot({ slug: 'tree', depth: 1 })}`;
}

function renderSthreeHub(s) {
  const canonical = `${BASE}/${s.dir}/`;
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: s.title, url: canonical, inLanguage: 'ml' }];
  const all = pagesIn(s.dir);
  const lead = all.find((p) => p.lead);
  const cards = (s.subsections || []).map((t) => {
    const n = all.filter((p) => p.sub === t.key).length;
    return `<li class="s-sub"><a href="${t.key}/">
      <span class="s-sub-orn" aria-hidden="true">${MOTIF.sthree()}</span>
      <span class="s-sub-title">${esc(t.title)}</span>
      <span class="s-sub-desc">${esc(t.desc)}</span>
      <span class="s-sub-count">${n ? n + ' പേജ്' : 'ഉടൻ വരുന്നു'}</span></a></li>`;
  }).join('');
  return sthreeHead({ title: `${s.title} | ${cfg.name}`, desc: s.desc, canonical, jsonld }) + `
<main id="main" class="wrap s-main">
  <nav class="crumbs" aria-label="പാത">${treeNumber(s.dir) !== '' ? `<span class="crumb-n" aria-hidden="true">${treeNumber(s.dir)}</span>` : ''}<a href="../">ഹോം</a> <span aria-hidden="true">›</span> <span>${esc(s.title)}</span></nav>
  <header class="s-hero">
    <span class="s-hero-arch" aria-hidden="true">${MOTIF.arch()}</span>
    <p class="s-kicker">വനിതകൾക്കായുള്ള വിഭാഗം</p>
    <h1>${esc(s.title)}</h1>
    <span class="s-hero-rule" aria-hidden="true">${MOTIF.rule()}</span>
    ${s.intro ? `<p class="s-lede">${esc(s.intro)}</p>` : ''}
  </header>
  <section class="s-tools" aria-label="ദിവസത്തെ ദുആയും ഉപകരണങ്ങളും">
    <div class="s-dua" id="s-dua"><p class="s-dua-kicker">ദിവസത്തെ ദുആ</p>
      <p class="s-dua-text"></p><p class="s-dua-src"></p>
      <button type="button" class="s-btn s-dua-copy">പകർത്തുക</button>
      <button type="button" class="s-btn s-btn-ghost s-dua-wa">WhatsApp</button>
      <button type="button" class="s-btn s-btn-ghost s-dua-next">അടുത്ത ദുആ</button></div>
    <ul class="s-tool-cards">
      <li><a href="tracker/"><strong>ആർത്തവവും ഖളായും tracker</strong><span>സ്വകാര്യമായി ഈ ഉപകരണത്തിൽ മാത്രം</span></a></li>
      <li><a href="garbha-week-guide/"><strong>ഗർഭകാല വഴികാട്ടി</strong><span>ആഴ്ച തിരിച്ച് ദുആകളും അറിവും</span></a></li>
      <li><a href="sahabiyat-profiles/"><strong>വനിതാരത്നങ്ങൾ</strong><span>ഖദീജ, ആയിഷ, ഫാത്വിമ (റ)…</span></a></li>
      <li><a href="reading-paths/"><strong>വനിതാ കോഴ്സുകൾ</strong><span>4 കോഴ്സുകൾ, പുരോഗതിയും സർട്ടിഫിക്കറ്റും</span></a></li>
    </ul>
  </section>
  ${lead ? `<a class="s-lead" href="${lead.slug}/"><span class="s-lead-kicker">ഇവിടെ നിന്ന് തുടങ്ങാം</span><span class="s-lead-title">${esc(lead.title)}</span><span class="s-lead-desc">${esc(lead.desc || '')}</span></a>` : ''}
  <ul class="s-subs">${cards}</ul>
  <section class="s-ask"><h2>ചോദ്യമുണ്ടോ?</h2><p>വനിതാ വിഷയങ്ങളിൽ ചോദ്യം അയക്കാം; ഉറവിടത്തോടെ ഉത്തരം തയ്യാറാക്കും.</p><a class="s-btn" href="../community/">ചോദ്യം അയക്കുക</a></section>
</main>
${sthreeFoot()}`;
}

function renderSthreeSub(s, sub) {
  const canonical = `${BASE}/${s.dir}/${sub.key}/`;
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: sub.title, url: canonical, inLanguage: 'ml' }];
  const items = pagesIn(s.dir).filter((p) => p.sub === sub.key).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return sthreeHead({ title: `${sub.title} | ${s.title} | ${cfg.name}`, desc: sub.desc, canonical, jsonld, slug: sub.key }) + `
<main id="main" class="wrap s-main">
  <nav class="crumbs" aria-label="പാത">${treeNumber(s.dir) !== '' ? `<span class="crumb-n" aria-hidden="true">${treeNumber(s.dir)}</span>` : ''}<a href="../">${esc(s.title)}</a> <span aria-hidden="true">›</span> <span>${esc(sub.title)}</span></nav>
  <header class="s-subhead">
    <h1>${esc(sub.title)}</h1>
    <span class="s-hero-rule" aria-hidden="true">${MOTIF.rule()}</span>
    <p class="s-lede">${esc(sub.desc)}</p>
  </header>
  ${items.length ? `<ul class="s-list">${items.map((p) => `<li><a href="${p.slug}/"><span class="s-title">${esc(p.title)}</span><span class="s-sub-desc">${esc(p.desc || '')}</span></a></li>`).join('')}</ul>`
    : '<p class="s-empty">ഈ ഉപവിഭാഗത്തിലെ പേജുകൾ ഉടൻ വരുന്നു.</p>'}
</main>
${sthreeFoot()}`;
}

function renderSthreePage(p) {
  const s = SECTIONS.find((x) => x.dir === 'sthree');
  const canonical = `${BASE}/${p.section}/${p.slug}/`;
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'Article', headline: p.title, inLanguage: 'ml', url: canonical, isPartOf: { '@type': 'CollectionPage', name: s.title, url: BASE + '/' + s.dir + '/' } }];
  const sub = (s.subsections || []).find((x) => x.key === p.sub);
  const all = pagesIn(s.dir).filter((x) => x.sub === p.sub).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const i = all.findIndex((x) => x.slug === p.slug);
  const prev = i > 0 ? all[i - 1] : null, next = i >= 0 && i < all.length - 1 ? all[i + 1] : null;
  const topic = sub;
  const state = { toc: [] };
  let bodyHtml = renderBlocks(p.body, p, state);
  /* a link written as "slug/" inside a sthree article points at its own
     directory. If that slug is a page in this section, point it one level up,
     where the page actually lives. Anything else is left for QA to report. */
  const sSlugs = new Set(pagesIn('sthree').map((x) => x.slug));
  bodyHtml = bodyHtml.replace(/href="([a-z0-9-]+)\//g, (m, slug) => (sSlugs.has(slug) ? `href="../${slug}/` : m));
  const mins = p.minutes || Math.max(2, Math.round((p.body || '').length / 1100));
  return sthreeHead({ title: `${p.title} | ${s.title}`, desc: p.desc, canonical, jsonld, slug: p.slug }) + `
<main id="main" class="wrap s-main">
  <nav class="crumbs" aria-label="പാത"><a href="../">${esc(s.title)}</a> <span aria-hidden="true">›</span> ${topic ? `<a href="../${topic.key}/">${esc(topic.title)}</a> <span aria-hidden="true">›</span> ` : ''}<span>${esc(p.title)}</span></nav>
  <article class="s-article">
    <header class="s-art-head"><p class="s-art-kicker"><span class="s-art-orn" aria-hidden="true">${MOTIF.sthree()}</span>${esc(topic ? topic.title : s.title)}</p><h1>${esc(p.title)}</h1><p class="meta">${mins} മിനിറ്റ് വായന${p.updated ? ` · പുതുക്കിയത് ${esc(p.updated)}` : ''}</p><span class="s-art-rule" aria-hidden="true">${MOTIF.rule()}</span></header>
    ${bodyHtml}
    ${faqBlock(p)}
    ${p.slug === 'tracker' ? '<div id="s-tracker" class="s-tool"></div>' : ''}
    ${p.slug === 'marriage-checklist' ? '<div id="s-marriage"></div>' : ''}
    ${p.slug === 'reading-paths' ? '<div id="s-paths"></div>' : ''}
    <nav class="s-pager" aria-label="അടുത്തതും മുൻപത്തേതും">
      ${prev ? `<a href="../${prev.slug}/">← ${esc(prev.title)}</a>` : '<span></span>'}
      ${next ? `<a href="../${next.slug}/">${esc(next.title)} →</a>` : '<span></span>'}
    </nav>
    <p class="s-standing">ആരോഗ്യത്തെക്കുറിച്ചുള്ള ചോദ്യങ്ങൾക്ക് ഡോക്ടറെ സമീപിക്കുക; വിധിയെക്കുറിച്ചുള്ള ചോദ്യങ്ങൾക്ക് പണ്ഡിതനെ സമീപിക്കുക.</p>
  </article>
</main>
${sthreeFoot()}`;
}

function renderKidsLetters() {
  const pseudo = { slug: 'letters', section: 'kids', depth: 2, title: 'അറബി അക്ഷരങ്ങൾ' };
  return kidsHead({ page: pseudo, title: 'അറബി അക്ഷരങ്ങൾ: വരച്ചു പഠിക്കാം | റുമ്മാൻ', desc: '28 അറബി അക്ഷരങ്ങൾ: പേര്, ശബ്ദം, ഉദാഹരണ വാക്ക്, വരച്ചു പഠിക്കാം.', canonical: BASE + '/kids/letters/' }) + `
<main id="main" class="k-wrap">
  <nav class="k-crumbs" aria-label="പാത"><a href="../">റുമ്മാൻ</a> <span aria-hidden="true">›</span> <span>അറബി അക്ഷരങ്ങൾ</span></nav>
  <h1 class="k-games-title">അറബി അക്ഷരങ്ങൾ</h1>
  <p>ഒരു അക്ഷരം തൊടൂ. പേരും ശബ്ദവും വാക്കും കാണാം. താഴെ വിരൽ കൊണ്ട് വരച്ചു പഠിക്കാം.</p>
  <div id="kids-letters"></div>
</main>
${kidsFoot()}`;
}

function renderKidsLeaderboard() {
  const pseudo = { slug: 'leaderboard', section: 'kids', depth: 2, title: 'Leaderboard' };
  return kidsHead({ page: pseudo, title: 'Leaderboard | റുമ്മാൻ', desc: 'കുട്ടികളുടെ പോയിന്റുകളും മുന്നിൽ നിൽക്കുന്നവരും.', canonical: BASE + '/kids/leaderboard/' }) + `
<main id="main" class="k-wrap">
  <nav class="k-crumbs" aria-label="പാത"><a href="../">റുമ്മാൻ</a> <span aria-hidden="true">›</span> <span>Leaderboard</span></nav>
  <h1 class="k-games-title">🏆 Leaderboard</h1>
  <p>Quiz, കളികൾ, അക്ഷരങ്ങൾ, സ്റ്റിക്കറുകൾ, എല്ലാം ചേർത്ത് പോയിന്റുകൾ. ആരാണ് മുന്നിൽ?</p>
  <div id="kids-leaderboard"></div>
</main>
${kidsFoot()}`;
}

function renderKidsPage(p) {
  const canonical = `${BASE}/kids/${p.slug}/`;
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'Article', headline: p.title, inLanguage: 'ml', url: canonical, isPartOf: { '@type': 'CollectionPage', name: 'റുമ്മാൻ', url: BASE + '/kids/' } }];
  const i = kidsPages.findIndex((x) => x.slug === p.slug);
  const prev = i > 0 ? kidsPages[i - 1] : null;
  const next = i >= 0 && i < kidsPages.length - 1 ? kidsPages[i + 1] : null;
  const state = { toc: [] };
  const bodyHtml = DRAFT_MODE && p.draft ? renderBlocksRanged(p.body, p, state) : renderBlocks(p.body, p, state);
  return kidsHead({ page: p, title: `${p.title} | റുമ്മാൻ`, desc: p.desc, canonical, jsonld }) + `
<main id="main" class="k-wrap k-article">
  <nav class="k-crumbs" aria-label="പാത"><a href="../">ചെറിയവർക്ക്</a> <span aria-hidden="true">›</span> <span>${esc(p.title)}</span></nav>
  <h1>${esc(p.title)}</h1>
  ${bodyHtml}
  ${EXERCISES[p.slug] ? exerciseHtml(p.slug, EXERCISES[p.slug]) : quizHtml(p.slug, (QUIZ.kids || {})[p.slug], true)}
  <nav class="k-pager" aria-label="അടുത്തതും മുൻപത്തേതും">
    ${prev ? `<a class="k-prev" href="../${prev.slug}/">← ${esc(prev.title)}</a>` : '<span></span>'}
    ${next ? `<a class="k-next" href="../${next.slug}/">${esc(next.title)} →</a>` : '<span></span>'}
  </nav>
</main>
${kidsFoot()}`;
}


/* ---------- dua library, saved, seerah timeline ---------- */
const DUAS = [
  { t: 'രാവിലെ', topic: 'ravile', title: 'രാവിലെ പറയുന്ന ദുആ', ar: 'اللَّهُمَّ بِكَ أَصْبَحْنَا، وَبِكَ أَمْسَيْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ النُّشُورُ', ml: 'അല്ലാഹുവേ, നിന്റെ (അനുഗ്രഹം) കൊണ്ടാണ് ഞങ്ങൾ പ്രഭാതത്തിലെത്തിയത്, നിന്റെ കൊണ്ടാണ് സായാഹ്നത്തിലെത്തിയത്, നിന്റെ കൊണ്ടാണ് ഞങ്ങൾ ജീവിക്കുന്നത്, നിന്റെ കൊണ്ടാണ് മരിക്കുന്നത്, നിന്റെ അടുക്കലേക്കാണ് ഉയിർത്തെഴുന്നേൽപ്പ്.', src: 'തിർമിദി: 3391' },
  { t: 'വൈകുന്നേരം', topic: 'ravile', title: 'വൈകുന്നേരം പറയുന്ന ദുആ', ar: 'اللَّهُمَّ بِكَ أَمْسَيْنَا، وَبِكَ أَصْبَحْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ الْمَصِيرُ', ml: 'അല്ലാഹുവേ, നിന്റെ (അനുഗ്രഹം) കൊണ്ടാണ് ഞങ്ങൾ സായാഹ്നത്തിലെത്തിയത്, നിന്റെ കൊണ്ടാണ് പ്രഭാതത്തിലെത്തിയത്, നിന്റെ കൊണ്ടാണ് ഞങ്ങൾ ജീവിക്കുന്നത്, നിന്റെ കൊണ്ടാണ് മരിക്കുന്നത്, നിന്റെ അടുക്കലേക്കാണ് മടക്കം.', src: 'തിർമിദി: 3391' },
  { t: 'ഉറക്കം', topic: 'urakkam', title: 'ഉറങ്ങുമ്പോൾ', ar: 'بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا', ml: 'അല്ലാഹുവേ, നിന്റെ നാമത്തിൽ ഞാൻ മരിക്കുകയും (ഉറങ്ങുകയും) ജീവിക്കുകയും (ഉണരുകയും) ചെയ്യുന്നു.', src: 'ബുഖാരി: 6324' },
  { t: 'ഉണരുമ്പോൾ', topic: 'urakkam', title: 'ഉണരുമ്പോൾ', ar: 'الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ', ml: 'ഞങ്ങളെ മരിപ്പിച്ച ശേഷം ജീവിപ്പിച്ച അല്ലാഹുവിന് സ്തുതി; അവന്റെ അടുക്കലേക്കാണ് ഉയിർത്തെഴുന്നേൽപ്പ്.', src: 'ബുഖാരി: 6324' },
  { t: 'ഭക്ഷണം', topic: 'bhakshanam', title: 'ഭക്ഷണത്തിന് മുമ്പ്', ar: 'بِسْمِ اللَّهِ', ml: 'അല്ലാഹുവിന്റെ നാമത്തിൽ (തുടങ്ങുന്നു).', src: 'ബുഖാരി: 5376, മുസ്‌ലിം: 2022' },
  { t: 'ഭക്ഷണം', topic: 'bhakshanam', title: 'ഭക്ഷണത്തിന് ശേഷം', ar: 'الْحَمْدُ لِلَّهِ الَّذِي أَطْعَمَنِي هَذَا وَرَزَقَنِيهِ مِنْ غَيْرِ حَوْلٍ مِنِّي وَلَا قُوَّةٍ', ml: 'എന്റെ യാതൊരു ശക്തിയും കഴിവും ഇല്ലാതെ എനിക്ക് ഇത് ഭക്ഷിപ്പിക്കുകയും ഉപജീവനമായി നൽകുകയും ചെയ്ത അല്ലാഹുവിന് സ്തുതി.', src: 'അബൂദാവൂദ്: 4023, തിർമിദി: 3458' },
  { t: 'വീട്', topic: 'veedu', title: 'വീട്ടിൽ നിന്ന് ഇറങ്ങുമ്പോൾ', ar: 'بِسْمِ اللَّهِ، تَوَكَّلْتُ عَلَى اللَّهِ، وَلَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ', ml: 'അല്ലാഹുവിന്റെ നാമത്തിൽ; അല്ലാഹുവിൽ ഞാൻ ഭരമേൽപ്പിച്ചു; അല്ലാഹുവിനെക്കൊണ്ടല്ലാതെ യാതൊരു ശക്തിയും കഴിവുമില്ല.', src: 'അബൂദാവൂദ്: 5095, തിർമിദി: 3426' },
  { t: 'വീട്', topic: 'veedu', title: 'വീട്ടിൽ പ്രവേശിക്കുമ്പോൾ', ar: 'بِسْمِ اللَّهِ وَلَجْنَا، وَبِسْمِ اللَّهِ خَرَجْنَا، وَعَلَى رَبِّنَا تَوَكَّلْنَا', ml: 'അല്ലാഹുവിന്റെ നാമത്തിൽ ഞങ്ങൾ പ്രവേശിച്ചു, അല്ലാഹുവിന്റെ നാമത്തിൽ ഞങ്ങൾ ഇറങ്ങി, ഞങ്ങളുടെ രക്ഷിതാവിൽ ഞങ്ങൾ ഭരമേൽപ്പിച്ചു.', src: 'അബൂദാവൂദ്: 5096' },
  { t: 'പള്ളി', topic: 'palli', title: 'പള്ളിയിൽ പ്രവേശിക്കുമ്പോൾ', ar: 'اللَّهُمَّ افْتَحْ لِي أَبْوَابَ رَحْمَتِكَ', ml: 'അല്ലാഹുവേ, നിന്റെ കാരുണ്യത്തിന്റെ വാതിലുകൾ എനിക്ക് തുറന്നുതരണേ.', src: 'മുസ്‌ലിം: 713' },
  { t: 'പള്ളി', topic: 'palli', title: 'പള്ളിയിൽ നിന്ന് ഇറങ്ങുമ്പോൾ', ar: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ مِنْ فَضْلِكَ', ml: 'അല്ലാഹുവേ, നിന്റെ ഔദാര്യത്തിൽ നിന്ന് ഞാൻ നിന്നോട് ചോദിക്കുന്നു.', src: 'മുസ്‌ലിം: 713' },
  { t: 'യാത്ര', topic: 'yathra', title: 'യാത്രയുടെ ദുആ', ar: 'اللَّهُ أَكْبَرُ، اللَّهُ أَكْبَرُ، اللَّهُ أَكْبَرُ، سُبْحَانَ الَّذِي سَخَّرَ لَنَا هَذَا وَمَا كُنَّا لَهُ مُقْرِنِينَ، وَإِنَّا إِلَى رَبِّنَا لَمُنْقَلِبُونَ، اللَّهُمَّ إِنَّا نَسْأَلُكَ فِي سَفَرِنَا هَذَا الْبِرَّ وَالتَّقْوَى، وَمِنَ الْعَمَلِ مَا تَرْضَى، اللَّهُمَّ هَوِّنْ عَلَيْنَا سَفَرَنَا هَذَا وَاطْوِ عَنَّا بُعْدَهُ', ml: 'അല്ലാഹു ഏറ്റവും വലിയവൻ (മൂന്ന് തവണ). ഇതിനെ ഞങ്ങൾക്ക് കീഴ്പ്പെടുത്തിത്തന്നവൻ പരിശുദ്ധൻ; ഞങ്ങൾക്ക് അതിന് കഴിവുണ്ടായിരുന്നില്ല. തീർച്ചയായും ഞങ്ങൾ ഞങ്ങളുടെ രക്ഷിതാവിലേക്ക് മടങ്ങുന്നവരാണ്. അല്ലാഹുവേ, ഈ യാത്രയിൽ നന്മയും തഖ്‌വയും നീ തൃപ്തിപ്പെടുന്ന പ്രവൃത്തിയും ഞങ്ങൾ നിന്നോട് ചോദിക്കുന്നു. അല്ലാഹുവേ, ഈ യാത്ര ഞങ്ങൾക്ക് എളുപ്പമാക്കുകയും അതിന്റെ ദൂരം ചുരുക്കിത്തരികയും ചെയ്യണേ.', src: 'മുസ്‌ലിം: 1342' },
  { t: 'രോഗം', topic: 'rogam', title: 'രോഗിയെ സന്ദർശിക്കുമ്പോൾ', ar: 'أَسْأَلُ اللَّهَ الْعَظِيمَ رَبَّ الْعَرْشِ الْعَظِيمِ أَنْ يَشْفِيَكَ', ml: 'മഹത്തായ അർശിന്റെ രക്ഷിതാവായ മഹാനായ അല്ലാഹുവോട് നിന്നെ സുഖപ്പെടുത്താൻ ഞാൻ ചോദിക്കുന്നു. (ഏഴ് തവണ)', src: 'അബൂദാവൂദ്: 3106, തിർമിദി: 2083' },
  { t: 'രോഗം', topic: 'rogam', title: 'വേദനയുള്ളിടത്ത്', ar: 'بِسْمِ اللَّهِ', ml: 'അല്ലാഹുവിന്റെ നാമത്തിൽ (മൂന്ന് തവണ). ശേഷം: أَعُوذُ بِاللَّهِ وَقُدْرَتِهِ مِنْ شَرِّ مَا أَجِدُ وَأُحَاذِرُ, ഞാൻ അനുഭവിക്കുന്നതും ഭയപ്പെടുന്നതുമായ തിന്മയിൽ നിന്ന് അല്ലാഹുവിനെയും അവന്റെ കഴിവിനെയും കൊണ്ട് ഞാൻ കാവൽ തേടുന്നു (ഏഴ് തവണ).', src: 'മുസ്‌ലിം: 2202' },
  { t: 'സങ്കടം', topic: 'sankadam', title: 'സങ്കടവും ഉത്കണ്ഠയും', ar: 'اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْهَمِّ وَالْحَزَنِ، وَالْعَجْزِ وَالْكَسَلِ، وَالْبُخْلِ وَالْجُبْنِ، وَضَلَعِ الدَّيْنِ وَغَلَبَةِ الرِّجَالِ', ml: 'അല്ലാഹുവേ, ഉത്കണ്ഠയിൽ നിന്നും സങ്കടത്തിൽ നിന്നും, കഴിവില്ലായ്മയിൽ നിന്നും മടിയിൽ നിന്നും, പിശുക്കിൽ നിന്നും ഭീരുത്വത്തിൽ നിന്നും, കടത്തിന്റെ ഭാരത്തിൽ നിന്നും ആളുകളുടെ ആധിപത്യത്തിൽ നിന്നും നിന്നെക്കൊണ്ട് ഞാൻ കാവൽ തേടുന്നു.', src: 'ബുഖാരി: 6369' },
  { t: 'സങ്കടം', topic: 'sankadam', title: 'വിഷമത്തിൽ', ar: 'لَا إِلَهَ إِلَّا اللَّهُ الْعَظِيمُ الْحَلِيمُ، لَا إِلَهَ إِلَّا اللَّهُ رَبُّ الْعَرْشِ الْعَظِيمِ، لَا إِلَهَ إِلَّا اللَّهُ رَبُّ السَّمَاوَاتِ وَرَبُّ الْأَرْضِ وَرَبُّ الْعَرْشِ الْكَرِيمِ', ml: 'മഹാനും സഹനശീലനുമായ അല്ലാഹുവല്ലാതെ ആരാധ്യനില്ല. മഹത്തായ അർശിന്റെ രക്ഷിതാവായ അല്ലാഹുവല്ലാതെ ആരാധ്യനില്ല. ആകാശങ്ങളുടെയും ഭൂമിയുടെയും മഹത്തായ അർശിന്റെയും രക്ഷിതാവായ അല്ലാഹുവല്ലാതെ ആരാധ്യനില്ല.', src: 'ബുഖാരി: 6346, മുസ്‌ലിം: 2730' },
  { t: 'അറിവ്', topic: 'arivu', title: 'അറിവിനായി', ar: 'رَّبِّ زِدْنِي عِلْمًا', ml: 'എന്റെ രക്ഷിതാവേ, എനിക്ക് അറിവ് വർധിപ്പിച്ചുതരണേ.', src: 'ഖുർആൻ 20:114' },
  { t: 'അറിവ്', topic: 'arivu', title: 'ഉപകാരമുള്ള അറിവ്', ar: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا، وَرِزْقًا طَيِّبًا، وَعَمَلًا مُتَقَبَّلًا', ml: 'അല്ലാഹുവേ, ഉപകാരമുള്ള അറിവും നല്ല ഉപജീവനവും സ്വീകരിക്കപ്പെടുന്ന പ്രവൃത്തിയും ഞാൻ നിന്നോട് ചോദിക്കുന്നു.', src: 'ഇബ്നു മാജ: 925' },
  { t: 'മാതാപിതാക്കൾ', topic: 'kudumbam', title: 'മാതാപിതാക്കൾക്കായി', ar: 'رَّبِّ ارْحَمْهُمَا كَمَا رَبَّيَانِي صَغِيرًا', ml: 'എന്റെ രക്ഷിതാവേ, ചെറുപ്പത്തിൽ അവർ എന്നെ വളർത്തിയതുപോലെ അവരോട് നീ കാരുണ്യം കാണിക്കണേ.', src: 'ഖുർആൻ 17:24' },
  { t: 'കുടുംബം', topic: 'kudumbam', title: 'കുടുംബത്തിനായി', ar: 'رَبَّنَا هَبْ لَنَا مِنْ أَزْوَاجِنَا وَذُرِّيَّاتِنَا قُرَّةَ أَعْيُنٍ وَاجْعَلْنَا لِلْمُتَّقِينَ إِمَامًا', ml: 'ഞങ്ങളുടെ രക്ഷിതാവേ, ഞങ്ങളുടെ ഇണകളിൽ നിന്നും സന്തതികളിൽ നിന്നും കൺകുളിർമ ഞങ്ങൾക്ക് നൽകുകയും ഞങ്ങളെ സൂക്ഷ്മതയുള്ളവർക്ക് മാതൃകയാക്കുകയും ചെയ്യണേ.', src: 'ഖുർആൻ 25:74' },
  { t: 'ഇഹലോകവും പരലോകവും', topic: 'nallathu', title: 'ഇഹലോകത്തും പരലോകത്തും നന്മ', ar: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ', ml: 'ഞങ്ങളുടെ രക്ഷിതാവേ, ഇഹലോകത്ത് ഞങ്ങൾക്ക് നന്മ നൽകുകയും പരലോകത്ത് നന്മ നൽകുകയും നരകശിക്ഷയിൽ നിന്ന് ഞങ്ങളെ കാക്കുകയും ചെയ്യണേ.', src: 'ഖുർആൻ 2:201' },
  { t: 'ക്ഷമ', topic: 'nallathu', title: 'ഹൃദയത്തിന്റെ ഉറപ്പിനായി', ar: 'يَا مُقَلِّبَ الْقُلُوبِ ثَبِّتْ قَلْبِي عَلَى دِينِكَ', ml: 'ഹൃദയങ്ങളെ മാറ്റിമറിക്കുന്നവനേ, എന്റെ ഹൃദയത്തെ നിന്റെ ദീനിൽ ഉറപ്പിച്ചുനിർത്തണേ.', src: 'തിർമിദി: 3522' },
  { t: 'മഴ', topic: 'mazha', title: 'മഴ പെയ്യുമ്പോൾ', ar: 'اللَّهُمَّ صَيِّبًا نَافِعًا', ml: 'അല്ലാഹുവേ, ഉപകാരമുള്ള മഴയാക്കണേ.', src: 'ബുഖാരി: 1032' },
  { t: 'കണ്ണാടി', topic: 'nallathu', title: 'നല്ല സ്വഭാവത്തിനായി', ar: 'اللَّهُمَّ أَنْتَ حَسَّنْتَ خَلْقِي فَحَسِّنْ خُلُقِي', ml: 'അല്ലാഹുവേ, നീ എന്റെ രൂപം നന്നാക്കി; അതിനാൽ എന്റെ സ്വഭാവവും നന്നാക്കണേ.', src: 'അഹ്മദ്: 3823' },
];
function renderDua() {
  const pseudo = { slug: 'dua', section: null, depth: 1, title: 'ദുആകൾ', kind: 'page' };
  const topics = [['all', 'എല്ലാം'], ['ravile', 'രാവിലെ/വൈകുന്നേരം'], ['urakkam', 'ഉറക്കം'], ['bhakshanam', 'ഭക്ഷണം'], ['veedu', 'വീട്'], ['palli', 'പള്ളി'], ['yathra', 'യാത്ര'], ['rogam', 'രോഗം'], ['sankadam', 'സങ്കടം'], ['arivu', 'അറിവ്'], ['kudumbam', 'കുടുംബം'], ['mazha', 'മഴ'], ['nallathu', 'നല്ലത്']];
  const chips = topics.map(([k, label], i) => `<button type="button" class="dua-chip${i === 0 ? ' is-on' : ''}" data-topic="${k}">${label}</button>`).join('');
  const cards = DUAS.map((d) => `<article class="dua-card" data-topic="${d.topic}">
    <h2 class="dua-title">${esc(d.title)}</h2>
    <p class="ar" lang="ar" dir="rtl">${esc(d.ar)}</p>
    <p class="dua-ml">${esc(d.ml)}</p>
    <p class="dua-src">ഉറവിടം: ${esc(d.src)}</p>
    <div class="dua-actions"><button type="button" class="btn" data-dua-copy>പകർത്തുക</button><button type="button" class="btn" data-dua-share>WhatsApp</button></div>
  </article>`).join('');
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'ദുആകൾ', url: BASE + '/dua/', inLanguage: 'ml' }];
  return head({ page: pseudo, title: `ദുആകൾ | ${cfg.name}`, desc: 'വിഷയം തിരിച്ച് ദുആകൾ: അറബി പാഠവും മലയാള അർത്ഥവും ഉറവിടവും സഹിതം.', canonical: BASE + '/dua/', jsonld }) + `
<main id="main" class="wrap">
  <nav class="crumbs" aria-label="പാത"><a href="../">ഹോം</a> <span aria-hidden="true">›</span> <span>ദുആകൾ</span></nav>
  <header class="sec-head"><h1>ദുആകൾ</h1><p class="lede">വിഷയം തിരഞ്ഞെടുക്കുക. ഓരോ ദുആയുടെയും അറബിയും അർത്ഥവും ഉറവിടവും നൽകിയിരിക്കുന്നു.</p></header>
  <div id="dua-library">
    <div class="dua-chips" role="group" aria-label="വിഷയം">${chips}</div>
    <div class="dua-grid">${cards}</div>
  </div>
</main>
${foot(pseudo)}`;
}
function renderSaved() {
  const pseudo = { slug: 'saved', section: null, depth: 1, title: 'സൂക്ഷിച്ചവ', kind: 'page' };
  return head({ page: pseudo, title: `സൂക്ഷിച്ചവ | ${cfg.name}`, desc: 'നിങ്ങൾ സൂക്ഷിച്ച ലേഖനങ്ങൾ ഈ ഉപകരണത്തിൽ തന്നെ: ഇന്റർനെറ്റ് ഇല്ലാതെയും തിരികെ വായിക്കാം.', canonical: BASE + '/saved/', noindex: true }) + `
<main id="main" class="wrap">
  <nav class="crumbs" aria-label="പാത"><a href="../">ഹോം</a> <span aria-hidden="true">›</span> <span>സൂക്ഷിച്ചവ</span></nav>
  <header class="sec-head"><h1>സൂക്ഷിച്ചവ</h1><p class="lede">നിങ്ങൾ സൂക്ഷിച്ച ലേഖനങ്ങൾ ഇവിടെ. ഇവ ഈ ഉപകരണത്തിൽ മാത്രമാണ് സൂക്ഷിക്കുന്നത്.</p></header>
  <ul id="saved-list" class="cards"></ul>
  <noscript><p class="empty">സൂക്ഷിച്ചവ കാണാൻ ജാവാസ്ക്രിപ്റ്റ് വേണം.</p></noscript>
</main>
${foot(pseudo)}`;
}
const SEERAH = [
  ['ആനക്കാരുടെ വർഷം', '570 CE', 'നബി ﷺയുടെ ജനനം മക്കയിൽ.', 'katha-birth'],
  ['കുട്ടിക്കാലം', '570–576 CE', 'ഹലീമയുടെ അടുക്കൽ, പിന്നെ മാതാവ് ആമിനയുടെ കൂടെ.', 'katha-halima'],
  ['മാതാവിന്റെ വേർപാട്', '576 CE', 'അബ്‌വയിൽ വെച്ച് ആമിന (റ) മരിക്കുന്നു.', 'katha-abwa'],
  ['പിതാമഹന്റെ സംരക്ഷണം', '576–578 CE', 'അബ്ദുൽ മുത്തലിബിന്റെ കൂടെ; ശേഷം അബൂത്വാലിബിന്റെ കൂടെ.', 'katha-grandfather'],
  ['ആട്ടിടയൻ', 'കൗമാരം', 'മക്കയിലെ ആടുകളെ മേയ്ക്കുന്ന കാലം.', 'katha-shepherd'],
  ['ബഹീറ', 'ഏകദേശം 582 CE', 'ശാമിലേക്കുള്ള യാത്രയിൽ ബഹീറ എന്ന സന്യാസിയുമായുള്ള കൂടിക്കാഴ്ച.', 'katha-bahira'],
  ['ഹിൽഫുൽ ഫുദൂൽ', 'ഏകദേശം 590 CE', 'അക്രമത്തിനെതിരായ ഉടമ്പടിയിൽ പങ്കാളിത്തം.', 'katha-hilf'],
  ['ഖദീജ (റ)യുമായുള്ള വിവാഹം', 'ഏകദേശം 595 CE', '25-ാം വയസ്സിൽ ഖദീജ (റ)യെ വിവാഹം ചെയ്യുന്നു.', 'katha-marriage'],
  ['കഅ്ബ പുതുക്കൽ', 'ഏകദേശം 605 CE', 'ഹജറുൽ അസ്‌വദ് സ്ഥാപിക്കുന്നതിലെ തർക്കം പരിഹരിക്കുന്നു.', 'katha-kaba'],
  ['ആദ്യ വഹ്‌യ്', '610 CE, റമദാൻ', 'ഹിറയിൽ ജിബ്‌രീൽ (അ) വരുന്നു; സൂറ അലഖിന്റെ ആദ്യ വചനങ്ങൾ.', 'katha-iqra'],
  ['ആദ്യ വിശ്വാസികൾ', '610 CE', 'ഖദീജ (റ), അബൂബകർ (റ), അലി (റ), സൈദ് (റ).', 'katha-first-believers'],
  ['സങ്കടത്തിന്റെ വർഷം', '10 പ്രവാചക വർഷം', 'ഖദീജ (റ)യുടെയും അബൂത്വാലിബിന്റെയും വേർപാട്.', 'katha-fatra'],
  ['ഹിജ്റ', '1 ഹി / 622 CE', 'മക്കയിൽ നിന്ന് മദീനയിലേക്ക്.', 'katha-abubakr'],
  ['ബദർ', '2 ഹി / 624 CE', 'ആദ്യത്തെ വലിയ യുദ്ധം.', null],
  ['ഉഹുദ്', '3 ഹി / 625 CE', 'ഉഹുദ് യുദ്ധം.', null],
  ['ഖന്ദഖ്', '5 ഹി / 627 CE', 'കിടങ്ങ് യുദ്ധം.', null],
  ['ഹുദൈബിയ', '6 ഹി / 628 CE', 'ഹുദൈബിയ ഉടമ്പടി.', null],
  ['മക്കാ വിജയം', '8 ഹി / 630 CE', 'മക്ക സമാധാനപരമായി തുറക്കുന്നു.', null],
  ['വിടവാങ്ങൽ ഹജ്ജ്', '10 ഹി / 632 CE', 'അറഫയിലെ പ്രസംഗം.', null],
  ['വഫാത്ത്', '11 ഹി / 632 CE', 'മദീനയിൽ നബി ﷺയുടെ വേർപാട്.', null],
];
function renderTimeline() {
  const pseudo = { slug: 'timeline', section: 'tarikh', depth: 2, title: 'സീറത്ത് കാലരേഖ', kind: 'page' };
  const items = SEERAH.map(([title, when, desc, slug]) => `<li class="tl-item">
    <span class="tl-dot" aria-hidden="true"></span>
    <p class="tl-when">${esc(when)}</p>
    <h2 class="tl-title">${slug ? `<a href="../${slug}/">${esc(title)}</a>` : esc(title)}</h2>
    <p class="tl-desc">${esc(desc)}</p>
  </li>`).join('');
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'സീറത്ത് കാലരേഖ', url: BASE + '/tarikh/timeline/', inLanguage: 'ml' }];
  return head({ page: pseudo, title: `സീറത്ത് കാലരേഖ | ${cfg.name}`, desc: 'നബി ﷺയുടെ ജീവിതത്തിലെ പ്രധാന സംഭവങ്ങൾ, ജനനം മുതൽ വഫാത്ത് വരെ ക്രമത്തിൽ.', canonical: BASE + '/tarikh/timeline/', jsonld }) + `
<main id="main" class="wrap article">
  <nav class="crumbs" aria-label="പാത"><a href="../../">ഹോം</a> <span aria-hidden="true">›</span> <a href="../">ചരിത്രം</a> <span aria-hidden="true">›</span> <span>സീറത്ത് കാലരേഖ</span></nav>
  <header class="art-head"><h1>സീറത്ത് കാലരേഖ</h1><p class="meta">ജനനം മുതൽ വഫാത്ത് വരെ; കഥയുള്ള സംഭവങ്ങളിൽ ലിങ്ക് ഉണ്ട്.</p></header>
  <ol class="timeline">${items}</ol>
</main>
${foot(pseudo)}`;
}


/* ---------- hijri, courses, community, kids games ---------- */
function renderHijri() {
  const pseudo = { slug: 'hijri', section: null, depth: 1, title: 'ഹിജ്റി കലണ്ടർ', kind: 'page' };
  const days = [
    ['1 മുഹർറം', 'ഹിജ്റി വർഷാരംഭം'],
    ['10 മുഹർറം', 'ആശൂറാഅ്: നോമ്പ് സുന്നത്ത് (ബുഖാരി: 2004, മുസ്‌ലിം: 1130)'],
    ['12 റബീഉൽ അവ്വൽ', 'നബി ﷺയുടെ ജനനത്തെക്കുറിച്ച് ചരിത്രഗ്രന്ഥങ്ങളിൽ പരാമർശം'],
    ['27 റജബ്', 'ഇസ്റാഉം മിഅ്റാജും നടന്നതായി പ്രസിദ്ധം'],
    ['1 റമദാൻ', 'റമദാൻ നോമ്പ് തുടങ്ങുന്നു'],
    ['ലൈലത്തുൽ ഖദ്ർ', 'റമദാനിലെ അവസാന പത്തിലെ ഒറ്റ രാത്രികളിൽ തേടുക (ബുഖാരി: 2017)'],
    ['1 ശവ്വാൽ', 'ഈദുൽ ഫിത്വ്ർ'],
    ['9 ദുൽഹിജ്ജ', 'അറഫാ ദിനം: ഹജ്ജ് ചെയ്യാത്തവർക്ക് നോമ്പ് സുന്നത്ത് (മുസ്‌ലിം: 1162)'],
    ['10 ദുൽഹിജ്ജ', 'ഈദുൽ അദ്‌ഹാ'],
    ['11–13 ദുൽഹിജ്ജ', 'തശ്‌രീഖ് ദിനങ്ങൾ'],
  ];
  const rows = days.map(([d, what]) => `<tr><td><strong>${esc(d)}</strong></td><td>${esc(what)}</td></tr>`).join('');
  return head({ page: pseudo, title: `ഹിജ്റി കലണ്ടർ | ${cfg.name}`, desc: 'ഇന്നത്തെ ഹിജ്റി തീയതിയും വർഷത്തിലെ പ്രധാന ദിനങ്ങളും: ഓരോ മാസത്തിലെയും പ്രധാന ദിവസങ്ങൾ ഒരു നോട്ടത്തിൽ.', canonical: BASE + '/hijri/' }) + `
<main id="main" class="wrap article">
  <nav class="crumbs" aria-label="പാത"><a href="../">ഹോം</a> <span aria-hidden="true">›</span> <span>ഹിജ്റി കലണ്ടർ</span></nav>
  <header class="art-head"><h1>ഹിജ്റി കലണ്ടർ</h1>
  <p class="hijri-line">ഇന്ന്: <span class="hijri-today"></span></p>
  <p class="meta">തീയതി ഉമ്മുൽ ഖുറാ കണക്കനുസരിച്ച്; പ്രാദേശിക ചന്ദ്രദർശനം അനുസരിച്ച് ഒരു ദിവസം വ്യത്യാസം വരാം.</p></header>
  <h2>പ്രധാന ദിനങ്ങൾ</h2>
  <div class="table-wrap"><table><thead><tr><th>തീയതി</th><th>ദിനം</th></tr></thead><tbody>${rows}</tbody></table></div>
</main>
${foot(pseudo)}`;
}
function renderCourses() {
  const pseudo = { slug: 'courses', section: null, depth: 1, title: 'കോഴ്സുകൾ', kind: 'page' };
  const defs = [
    ['aqeeda-basics', 'അഖീദ അടിസ്ഥാനം', 'തുടക്കക്കാർ', '~2 മണിക്കൂർ', 'വിശ്വാസത്തിന്റെ അടിത്തറ ക്രമത്തിൽ.', [['aqeeda','islam-iman-ihsan'],['aqeeda','tawhid'],['aqeeda','tawhid-vibhagangal'],['aqeeda','allahuvinte-namangalum-viseshanangalum'],['aqeeda','shirk'],['aqeeda','ikhlas-aqeeda'],['aqeeda','sunnath-pinthudaral'],['aqeeda','akhirah']]],
    ['fiqh-basics', 'ഫിഖ്ഹ് അടിസ്ഥാനം', 'തുടക്കക്കാർ', '~2.5 മണിക്കൂർ', 'ശുദ്ധി മുതൽ ഹജ്ജ് വരെ ദൈനംദിന കർമ്മശാസ്ത്രം.', [['fiqh','fiqh-enthu'],['fiqh','fiqh-tahara'],['fiqh','fiqh-salah'],['fiqh','fiqh-nomb'],['fiqh','fiqh-sakath'],['fiqh','fiqh-hajj'],['fiqh','fiqh-daily']]],
    ['seerah', 'സീറത്ത്', 'തുടക്കക്കാർ', '~3 മണിക്കൂർ', 'നബി ﷺയുടെ ജീവിതം കഥയായി ക്രമത്തിൽ.', [['tarikh','katha-birth'],['tarikh','katha-halima'],['tarikh','katha-grandfather'],['tarikh','katha-amin'],['tarikh','katha-marriage'],['tarikh','katha-iqra'],['tarikh','katha-first-believers'],['tarikh','katha-abubakr'],['tarikh','hajjatul-wada']]],
    ['quran-intro', 'ഖുർആൻ പരിചയം', 'ഇടത്തരം', '~2 മണിക്കൂർ', 'അവതരണം, സമാഹരണം, തഫ്സീർ, പഠനരീതി.', [['quran','quran-enthu'],['quran','quran-avataranam'],['quran','quran-ghatanam'],['quran','quran-samrakshanam'],['quran','quran-ulum'],['quran','quran-tafsir'],['quran','quran-pathanam'],['quran','quran-vishayangal']]],
    ['hadees-intro', 'ഹദീസ് പരിചയം', 'ഇടത്തരം', '~2 മണിക്കൂർ', 'സമാഹാരങ്ങൾ, ഇസ്നാദ്, ഗ്രേഡിംഗ്, വ്യാജ ഹദീസുകൾ.', [['hadees','hadees-enthu'],['hadees','hadees-samaharangal'],['hadees','hadees-isnad'],['hadees','hadees-grade'],['hadees','hadees-charitram'],['hadees','hadees-mawdu'],['hadees','hadees-bhagangal'],['hadees','hadees-tharangangal']]],
    ['arabi-start', 'അറബി തുടക്കം', 'തുടക്കക്കാർ', '~1.5 മണിക്കൂർ', 'അക്ഷരങ്ങൾ മുതൽ ആദ്യ പാഠങ്ങൾ വരെ.', [['arabi','arabi-enthu'],['arabi','arabi-aksharangal'],['arabi','arabi-patham-01'],['arabi','arabi-patham-02'],['arabi','arabi-patham-03'],['arabi','arabi-patham-04'],['arabi','arabi-padanam']]],
    ['kerala-islam', 'കേരള ഇസ്‌ലാം', 'ഇടത്തരം', '~2.5 മണിക്കൂർ', 'മാലിക് ബിൻ ദീനാർ മുതൽ ഗൾഫ് കുടിയേറ്റം വരെ.', [['tarikh','malik-ibn-dinar'],['tarikh','kerala-first-mosques'],['tarikh','kerala-arab-trade'],['tarikh','arabi-malayalam'],['tarikh','vakkom-moulavi'],['tarikh','kerala-organisations'],['tarikh','mappila-1921'],['tarikh','gulf-migration']]],
    ['adab-course', 'അദബ്', 'തുടക്കക്കാർ', '~2 മണിക്കൂർ', 'ഹൃദയം, നാവ്, സലാം, മാതാപിതാക്കൾ, അയൽക്കാർ.', [['adab','adab-enthu'],['adab','hridayam'],['adab','naav'],['adab','salam'],['adab','mathapithakkal'],['adab','ayalkkar'],['adab','sidq'],['adab','tawba']]],
    ['aqeeda-deep','അഖീദ ആഴത്തിൽ','ആഴത്തിലുള്ള പഠനം','~6 മണിക്കൂർ','തൗഹീദ്, നാമവിശേഷണങ്ങൾ, ശിർക്ക്, ബിദ്അത്ത്, ഈമാൻ, ഇസ്തിഗാസ, തവസ്സുൽ, ഖബർ, ജിന്നും സിഹ്റും, ആഖിറത്ത് എന്നിവ തെളിവുകളോടെ ആഴത്തിൽ.',[['aqeeda','islam-iman-ihsan'],['aqeeda','tawhid'],['aqeeda','tawhid-vibhagangal'],['aqeeda','allahuvinte-namangalum-viseshanangalum'],['aqeeda','ibadath-arthavum-vyapthiyum'],['aqeeda','dua-aradhana'],['aqeeda','shirk'],['aqeeda','shirk-valuthum-cheruthum'],['aqeeda','ikhlas-aqeeda'],['aqeeda','bidah'],['aqeeda','bidath-athirukal'],['aqeeda','iman-vakkinum-pravarthiyum'],['aqeeda','istighatha'],['aqeeda','tawassul'],['aqeeda','qabar'],['aqeeda','khabarukalum-pallikalum'],['aqeeda','jinnum-sihrum'],['aqeeda','auliyakal-karamath'],['aqeeda','sunnath-pinthudaral'],['aqeeda','akhirah']]],
    ['fiqh-deep','ഫിഖ്ഹ് ആഴത്തിൽ','ആഴത്തിലുള്ള പഠനം','~8 മണിക്കൂർ','ശുദ്ധി, നമസ്കാരം, നോമ്പ്, സകാത്ത്, ഹജ്ജ്, കുടുംബം, ഇടപാടുകൾ, ഉസൂലും ഖവാഇദും മഖാസിദും വിശദമായി.',[['fiqh','fiqh-enthu'],['fiqh','fiqh-hukm'],['fiqh','fiqh-tahara'],['fiqh','fiqh-najas'],['fiqh','fiqh-ghusl'],['fiqh','fiqh-salah'],['fiqh','fiqh-khushu'],['fiqh','fiqh-sahw'],['fiqh','fiqh-rawatib'],['fiqh','fiqh-tahajjud'],['fiqh','fiqh-nomb'],['fiqh','fiqh-ramadan'],['fiqh','fiqh-sakath'],['fiqh','fiqh-hajj'],['fiqh','fiqh-dampathya'],['fiqh','fiqh-baia'],['fiqh','fiqh-usul'],['fiqh','fiqh-qawaid'],['fiqh','fiqh-maqasid']]],
    ['quran-hadees-deep','ഖുർആനും ഹദീസും ആഴത്തിൽ','ആഴത്തിലുള്ള പഠനം','~7 മണിക്കൂർ','അവതരണം, സമാഹരണം, തഫ്സീർ, ഉലൂമുൽ ഖുർആൻ, ഇസ്നാദ്, ഗ്രേഡിംഗ്, സമാഹാരങ്ങൾ, വ്യാജ ഹദീസ് എന്നിവ മുഴുവൻ.',[['quran','quran-enthu'],['quran','quran-avataranam'],['quran','quran-ghatanam'],['quran','quran-samrakshanam'],['quran','quran-ulum'],['quran','quran-tafsir'],['quran','quran-pathanam'],['quran','quran-vishayangal'],['quran','quran-kathakal'],['quran','quran-pakartthal'],['quran','quran-paribhasha'],['quran','quran-vayanam'],['hadees','hadees-enthu'],['hadees','hadees-samaharangal'],['hadees','hadees-isnad'],['hadees','hadees-grade'],['hadees','hadees-charitram'],['hadees','hadees-mawdu'],['hadees','hadees-bhagangal'],['hadees','hadees-tharangangal'],['hadees','hadees-pareeksha'],['hadees','hadees-verdict']]],
    ['seerah-sahaba-deep','സീറത്തും സഹാബത്തും','ആഴത്തിലുള്ള പഠനം','~8 മണിക്കൂർ','നബി ﷺയുടെ ജീവിതം കഥകളിലൂടെയും ഖുലഫാഉർറാശിദൂനും പ്രമുഖ സഹാബികളും സഹാബിയാത്തും ഉൾപ്പെടെ.',[['tarikh','katha-birth'],['tarikh','katha-halima'],['tarikh','katha-grandfather'],['tarikh','katha-amin'],['tarikh','katha-marriage'],['tarikh','katha-iqra'],['tarikh','katha-first-believers'],['tarikh','katha-khadija-words'],['tarikh','katha-waraqa'],['tarikh','katha-zamzam'],['tarikh','hajjatul-wada'],['tarikh','abu-bakr-siddiq'],['tarikh','umar-ibn-al-khattab'],['tarikh','uthman-ibn-affan'],['tarikh','ali-ibn-abi-talib'],['tarikh','bilal-ibn-rabah'],['tarikh','khadija-bint-khuwaylid'],['tarikh','aisha-bint-abi-bakr'],['tarikh','fatima-bint-muhammad'],['tarikh','abu-hurayra'],['tarikh','anas-ibn-malik'],['tarikh','salman-al-farisi'],['tarikh','khalid-ibn-al-walid']]],
    ['arabi-deep','അറബി ആഴത്തിൽ','ആഴത്തിലുള്ള പഠനം','~8 മണിക്കൂർ','അക്ഷരങ്ങൾ, വ്യാകരണം, രൂപശാസ്ത്രം, പാഠം ഒന്നും രണ്ടും ക്രമത്തിൽ. ഖുർആൻ അറബി മനസ്സിലാക്കാനുള്ള അടിത്തറ.',[['arabi','arabi-enthu'],['arabi','arabi-aksharangal'],['arabi','arabi-vyakaranam'],['arabi','arabi-roopam'],['arabi','patham-1-01'],['arabi','patham-1-02'],['arabi','patham-1-03'],['arabi','patham-1-04'],['arabi','patham-1-05'],['arabi','patham-1-06'],['arabi','patham-1-07'],['arabi','patham-1-08'],['arabi','patham-1-09'],['arabi','patham-1-10'],['arabi','patham-2-01'],['arabi','patham-2-02'],['arabi','patham-2-03'],['arabi','patham-2-04'],['arabi','patham-2-05'],['arabi','patham-2-06'],['arabi','patham-2-07'],['arabi','patham-2-08'],['arabi','patham-2-09'],['arabi','patham-2-10']]],
    ['tazkiya-deep','തസ്കിയത്തും അദബും ആഴത്തിൽ','ആഴത്തിലുള്ള പഠനം','~6 മണിക്കൂർ','ഇഖ്ലാസ്, തഖ്വ, തൗബ, സുഹ്ദ്, ഹസദ്, ഗീബത്ത്, നാവ്, ഹൃദയം, മുഹാസബ, മുറാഖബ എന്നിവ ഹൃദയശുദ്ധിക്കായി.',[['adab','adab-enthu'],['adab','ikhlas'],['adab','taqwa'],['adab','tawba'],['adab','zuhd'],['adab','hasad'],['adab','gheebath'],['adab','naav'],['adab','hridayam'],['adab','haya'],['adab','takabbur'],['adab','ujub'],['adab','kopam'],['adab','kallam'],['adab','nameema'],['adab','tawakkul'],['adab','khawf-raja'],['adab','muhasaba'],['adab','muraqaba'],['adab','jihadun-nafs']]]
  ];
  const cardOf = ([id, title, level, dur, desc, lessons]) => {
    const list = lessons.map(([dir, slug]) => pages.find((p) => p.section === dir && p.slug === slug)).filter(Boolean);
    const items = list.map((p) => `<li><label><input type="checkbox" class="course-check" value="${esc(p.section)}/${esc(p.slug)}"> <a href="../${p.section}/${p.slug}/">${esc(p.title)}</a></label></li>`).join('');
    return `<section class="course-card" data-course="${id}" id="course-${id}">
      <h2>${esc(title)}</h2><p>${esc(desc)}</p>
      <p class="course-badges"><span class="course-badge">${esc(level)}</span><span class="course-badge">${list.length} പാഠങ്ങൾ</span><span class="course-badge">${esc(dur)}</span>
      <a class="course-open" href="?course=${id}">കോഴ്സ് തുറക്കുക</a></p>
      <div class="nr-progress" aria-hidden="true"><i style="width:0%"></i></div>
      <p class="course-meta nr-meta"></p>
      <ol>${items}</ol>
      <div class="cert-box" hidden>
        <div class="cert"><p>മനാറ</p><h3>കോഴ്സ് പൂർത്തിയാക്കി</h3>
        <p class="cert-who">വിദ്യാർത്ഥി</p><p>${esc(title)} മുഴുവൻ വായിച്ചു തീർത്തു.</p>
        <p class="cert-date"></p></div>
        <p class="no-print"><label>പേര്: <input type="text" class="cert-name" placeholder="നിങ്ങളുടെ പേര്"></label>
        <button type="button" class="btn cert-print">സർട്ടിഫിക്കറ്റ് print ചെയ്യുക</button></p>
      </div>
    </section>`;
  };
  const basicCards = defs.slice(0, 8).map(cardOf).join('');
  const deepCards = defs.slice(8).map(cardOf).join('');
  return head({ page: pseudo, title: `കോഴ്സുകൾ | ${cfg.name}`, desc: '8 അടിസ്ഥാന കോഴ്സുകളും 6 ആഴത്തിലുള്ള സർട്ടിഫിക്കറ്റ് കോഴ്സുകളും, പുരോഗതിയും പരീക്ഷയും സർട്ടിഫിക്കറ്റും സഹിതം.', canonical: BASE + '/courses/' }) + `
<main id="main" class="wrap">
  <nav class="crumbs" aria-label="പാത"><a href="../">ഹോം</a> <span aria-hidden="true">›</span> <span>കോഴ്സുകൾ</span></nav>
  <header class="sec-head"><h1>കോഴ്സുകൾ</h1><p class="lede">8 അടിസ്ഥാന കോഴ്സുകളും 6 ആഴത്തിലുള്ള സർട്ടിഫിക്കറ്റ് കോഴ്സുകളും. ഓരോന്നും ക്രമത്തിൽ വായിക്കുക. വായിച്ചു തീർന്ന പാഠം അടയാളപ്പെടുത്തിയാൽ പുരോഗതി ഈ ഉപകരണത്തിൽ സൂക്ഷിക്കും; മുഴുവൻ കഴിഞ്ഞാൽ അവസാന പരീക്ഷ; 90%-ന് മുകളിൽ മാർക്ക് കിട്ടിയാൽ സർട്ടിഫിക്കറ്റ് download ചെയ്യാം.</p>
  <p class="course-also">വനിതകളുടെ കോഴ്സുകൾ <a href="https://sidra-women.pages.dev/courses/">സിദ്രയിൽ</a> · കുട്ടികളുടെ 100-level കോഴ്സുകൾ <a href="https://rumman-kids.pages.dev/">റുമ്മാനിൽ</a></p></header>
  <p class="course-back" hidden><a href="./">← എല്ലാ കോഴ്സുകളും</a></p>
  <h2 class="course-group">അടിസ്ഥാന കോഴ്സുകൾ</h2><div class="course-grid">${basicCards}</div><h2 class="course-group">ആഴത്തിലുള്ള സർട്ടിഫിക്കറ്റ് കോഴ്സുകൾ (Deep Certificate Courses)</h2><p class="lede">16 മുതൽ 24 പാഠങ്ങൾ വരെ. മുഴുവൻ പാഠങ്ങളും കഴിഞ്ഞ് അവസാന പരീക്ഷയിൽ 90 ശതമാനത്തിന് മുകളിൽ മാർക്ക് നേടിയാൽ സർട്ടിഫിക്കറ്റ് ലഭിക്കും.</p><div class="course-grid">${deepCards}</div>
</main>
${foot(pseudo)}`;
}
function renderCommunity() {
  const pseudo = { slug: 'community', section: null, depth: 1, title: 'ചോദ്യങ്ങളും ഉത്തരങ്ങളും', kind: 'page' };
  const qa = [
    ['ചോദ്യം എങ്ങനെ അയയ്ക്കാം?', 'താഴെയുള്ള ഫോമിൽ ചോദ്യം എഴുതി WhatsApp വഴിയോ email വഴിയോ അയയ്ക്കാം. ഉത്തരം തയ്യാറാകുമ്പോൾ ഈ പേജിൽ ചേർക്കും.'],
    ['ഉത്തരം എപ്പോൾ കിട്ടും?', 'ഓരോ ചോദ്യവും ഉറവിടം പരിശോധിച്ച് എഴുതുന്നതിനാൽ കുറച്ച് സമയം എടുക്കും. വ്യക്തിപരമായ ഫത്‌വകൾക്ക് അടുത്തുള്ള പണ്ഡിതനെ സമീപിക്കുക.'],
  ];
  const qaHtml = qa.map(([q, a]) => `<details><summary>${esc(q)}</summary><div class="faq-a"><p>${esc(a)}</p></div></details>`).join('');
  return head({ page: pseudo, title: `ചോദ്യങ്ങളും ഉത്തരങ്ങളും | ${cfg.name}`, desc: 'മനാറയിലേക്ക് ചോദ്യം അയയ്ക്കുക; തിരഞ്ഞെടുത്ത ഉത്തരങ്ങൾ ഇവിടെ പ്രസിദ്ധീകരിക്കും.', canonical: BASE + '/community/' }) + `
<main id="main" class="wrap article">
  <nav class="crumbs" aria-label="പാത"><a href="../">ഹോം</a> <span aria-hidden="true">›</span> <span>ചോദ്യങ്ങളും ഉത്തരങ്ങളും</span></nav>
  <header class="art-head"><h1>ചോദ്യങ്ങളും ഉത്തരങ്ങളും</h1>
  <p class="meta">ഇവിടെ live comment ഇല്ല. ചോദ്യം WhatsApp/email വഴി അയയ്ക്കുക; ഉറവിടത്തോടെ തയ്യാറാക്കിയ ഉത്തരങ്ങൾ ഈ പേജിൽ ചേർക്കും.</p></header>
  <form id="ask-form" class="ask-form" onsubmit="return false">
    <label>പേര് (വേണമെങ്കിൽ) <input id="ask-name" type="text" autocomplete="name"></label>
    <label>വിഷയം <select id="ask-topic"><option>അഖീദ</option><option>ഫിഖ്ഹ്</option><option>ഖുർആൻ</option><option>ഹദീസ്</option><option>ചരിത്രം</option><option>കുടുംബം</option><option>മറ്റുള്ളവ</option></select></label>
    <label>ചോദ്യം <textarea id="ask-q" rows="4" required placeholder="നിങ്ങളുടെ ചോദ്യം എഴുതുക"></textarea></label>
    <div class="share-row"><button type="button" class="btn btn-primary" id="ask-wa">WhatsApp വഴി അയയ്ക്കുക</button>
    <button type="button" class="btn" id="ask-mail">Email വഴി അയയ്ക്കുക</button></div>
  </form>
  <section class="faq"><h2>പതിവ് ചോദ്യങ്ങൾ</h2>${qaHtml}</section>
</main>
${foot(pseudo)}`;
}
function renderKidsGames() {
  const pseudo = { slug: 'games', section: 'kids', depth: 2, title: 'കളികൾ' };
  const colour = (label, paths) => `<figure class="colour-page"><svg viewBox="0 0 300 300" role="img" aria-label="${label}">${paths}</svg><figcaption>${label}</figcaption><button type="button" class="btn colour-print">Print ചെയ്യുക</button></figure>`;
  const mosque = colour('പള്ളി', '<g fill="none" stroke="#222" stroke-width="3"><path d="M60 260 V150 Q150 60 240 150 V260 Z"/><path d="M150 60 V30"/><circle cx="150" cy="24" r="8"/><path d="M125 260 V200 Q150 175 175 200 V260"/><rect x="30" y="110" width="18" height="150"/><path d="M24 110 Q39 80 54 110"/><rect x="252" y="110" width="18" height="150"/><path d="M246 110 Q261 80 276 110"/></g>');
  const moon = colour('ചന്ദ്രനും നക്ഷത്രവും', '<g fill="none" stroke="#222" stroke-width="3"><path d="M190 40 A115 115 0 1 0 190 260 A90 90 0 1 1 190 40 Z"/><path d="M225 90 l10 26 28 2 -21 18 6 27 -23 -15 -23 15 6 -27 -21 -18 28 -2 Z"/></g>');
  const kaaba = colour('കഅ്ബ', '<g fill="none" stroke="#222" stroke-width="3"><rect x="70" y="90" width="160" height="160"/><path d="M70 90 L110 50 H270 L230 90"/><path d="M230 90 V250 L270 210 V50"/><rect x="70" y="130" width="160" height="26"/><rect x="185" y="185" width="34" height="65"/></g>');
  return kidsHead({ page: pseudo, title: 'കളികൾ | റുമ്മാൻ', desc: 'ഓർമ്മക്കളി, അറബി അക്ഷരക്കളി, നിറം കൊടുക്കാനുള്ള ചിത്രങ്ങൾ: കുട്ടികൾ കളിച്ചു പഠിക്കാൻ ലളിതമായ വഴികൾ.', canonical: BASE + '/kids/games/' }) + `
<main id="main" class="k-wrap">
  <nav class="k-crumbs" aria-label="പാത"><a href="../">റുമ്മാൻ</a> <span aria-hidden="true">›</span> <span>കളികൾ</span></nav>
  <h1 class="k-games-title">കളികൾ</h1>
  <div id="kids-games">
    <section class="game-box"><h2>ഓർമ്മക്കളി</h2><p id="memory-status" role="status"></p>
      <div id="memory-game" class="memory-grid"></div>
      <button type="button" class="btn" id="memory-restart">വീണ്ടും കളിക്കാം</button></section>
    <section class="game-box"><h2>അറബി അക്ഷരക്കളി</h2><p id="letter-status" role="status"></p>
      <div id="letter-game"></div>
      <button type="button" class="btn" id="letter-restart">വീണ്ടും കളിക്കാം</button></section>
    <section class="game-box"><h2>നിറം കൊടുക്കാം</h2>
      <div class="colour-grid">${mosque}${moon}${kaaba}</div></section>
  </div>
</main>
${kidsFoot()}`;
}

/* ---------- write ---------- */
if (!process.env.KEEP_DIST) fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
/* wrap the ﷺ ligature in a span that forces a font carrying U+FDFA, text nodes only */
const sawify = (html) => {
  const cut = html.indexOf('<body');
  if (cut < 0) return html;
  const head = html.slice(0, cut), body = html.slice(cut);
  const wrapped = body.replace(/(<[^>]*>)|([^<]+)/g, (m, tag, text) =>
    tag ? tag : text.split(SAW).join(`<span class="saw">${SAW}</span>`));
  return head + wrapped;
};

/* ---------- Qur'an table: 114 surah pages, no JS, from data/quran-full.json ---------- */
const QFULL = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'quran-full.json'), 'utf8'));
const SURAS = QFULL.suras;
const AYAHS_BY_SURA = (() => { const m = new Map(); for (const a of QFULL.ayahs) { if (!m.has(a.s)) m.set(a.s, []); m.get(a.s).push(a); } return m; })();
const SURA_PATH = (n) => `quran/sura-${n}/`;
const suraTitle = (s) => `സൂറ ${s.name_ml}`;

function renderSurahIndex() {
  const page = { slug: 'surahs', section: 'quran', depth: 2, title: 'ഖുർആൻ: സൂറത്തുകൾ', kind: 'page' };
  const canonical = `${BASE}/quran/surahs/`;
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'ItemList', name: 'ഖുർആൻ: സൂറത്തുകൾ', url: canonical, inLanguage: 'ml',
    numberOfItems: SURAS.length,
    itemListElement: SURAS.map((s) => ({ '@type': 'ListItem', position: s.n, name: suraTitle(s), url: `${BASE}/${SURA_PATH(s.n)}` })) }];
  const rows = SURAS.map((s) => `<li><a href="../sura-${s.n}/"><span class="sn-n">${s.n}</span><span class="sn-t">${esc(suraTitle(s))}</span><span class="sn-a" lang="ar" dir="rtl">${esc(s.name_ar)}</span><span class="sn-c">${s.ayahs}</span></a></li>`).join('');
  return head({ page, title: `ഖുർആൻ: സൂറത്തുകൾ | ${cfg.name}`, desc: 'ഖുർആനിലെ നൂറ്റിപതിനാല് സൂറത്തുകൾ: ഓരോ സൂറയിലെയും വചനങ്ങൾ, അറബി പാഠവും മലയാള പരിഭാഷയും സഹിതം.', canonical, jsonld }) + `
<main id="main" class="wrap">
  <nav class="crumbs" aria-label="പാത"><span class="crumb-n" aria-hidden="true">${treeNumber('quran')}</span><a href="../../">ഹോം</a> <span aria-hidden="true">›</span> <a href="../">${esc((secOf('quran') || {}).short || 'ഖുർആൻ')}</a> <span aria-hidden="true">›</span> <span>സൂറത്തുകൾ</span></nav>
  <header class="sec-head">
    <h1>ഖുർആൻ: സൂറത്തുകൾ</h1>
    <p class="lede">ഓരോ സൂറയും പൂർണമായി: അറബി പാഠവും മലയാള പരിഭാഷയും.</p>
  </header>
  <ol class="sura-list">${rows}</ol>
</main>
${foot(page)}`;
}

function renderSurah(s) {
  const page = { slug: `sura-${s.n}`, section: 'quran', depth: 2, title: suraTitle(s), kind: 'page' };
  const canonical = `${BASE}/${SURA_PATH(s.n)}`;
  const ayahs = AYAHS_BY_SURA.get(s.n) || [];
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'Chapter', name: suraTitle(s), alternateName: s.name_en, position: s.n, url: canonical, inLanguage: 'ml', isPartOf: { '@type': 'Book', name: 'ഖുർആൻ' } }];
  const prev = SURAS.find((x) => x.n === s.n - 1);
  const next = SURAS.find((x) => x.n === s.n + 1);
  const rows = ayahs.map((a) => `<li class="ayah" id="a${a.a}"><p class="ayah-ar" lang="ar" dir="rtl">${esc(a.ar)}</p><p class="ayah-ml"><a class="ayah-n" href="#a${a.a}" aria-label="വചനം ${a.a}">${s.n}:${a.a}</a> ${esc(a.ml)}</p></li>`).join('');
  return head({ page, title: `${suraTitle(s)} (${s.n}) | ${cfg.name}`, desc: `${suraTitle(s)}: ${s.ayahs} വചനങ്ങൾ, അറബി പാഠവും മലയാള പരിഭാഷയും സഹിതം, ഒരു പേജിൽ വായിക്കാം.`, canonical, jsonld }) + `
<main id="main" class="wrap">
  <nav class="crumbs" aria-label="പാത"><span class="crumb-n" aria-hidden="true">${treeNumber('quran')}</span><a href="../../">ഹോം</a> <span aria-hidden="true">›</span> <a href="../">${esc((secOf('quran') || {}).short || 'ഖുർആൻ')}</a> <span aria-hidden="true">›</span> <a href="../surahs/">സൂറത്തുകൾ</a> <span aria-hidden="true">›</span> <span>${s.n}</span></nav>
  <header class="sec-head sura-head">
    <h1>${esc(suraTitle(s))}</h1>
    <p class="lede"><span lang="ar" dir="rtl">${esc(s.name_ar)}</span> · ${s.ayahs} വചനങ്ങൾ</p>
  </header>
  <ol class="ayah-list">${rows}</ol>
  <nav class="sura-nav" aria-label="സൂറത്തുകൾ">
    ${prev ? `<a href="../sura-${prev.n}/" rel="prev">← ${esc(suraTitle(prev))}</a>` : '<span></span>'}
    <a href="../surahs/">എല്ലാ സൂറത്തുകളും</a>
    ${next ? `<a href="../sura-${next.n}/" rel="next">${esc(suraTitle(next))} →</a>` : '<span></span>'}
  </nav>
</main>
${foot(page)}`;
}


function renderArabicCourse() {
  const page = { slug: 'kors', section: 'arabi', depth: 2, title: 'അറബി കോഴ്സ്', kind: 'page' };
  const canonical = `${BASE}/arabi/kors/`;
  const lessons = pagesIn('arabi').filter((x) => x.level && x.part === 'course').sort((a, b) => (a.volume || 1) - (b.volume || 1) || a.lesson - b.lesson);
  const names = ['ഒന്നാം ഭാഗം', 'രണ്ടാം ഭാഗം', 'മൂന്നാം ഭാഗം', 'നാലാം ഭാഗം'];
  const vols = [...new Set(lessons.map((l) => l.volume || 1))];
  const blocks = vols.map((v) => `<section class="era"><h2>${names[v - 1] || v}</h2><ol class="story-list">${lessons.filter((l) => (l.volume || 1) === v)
    .map((l) => `<li><a href="../${l.slug}/"><span class="sl-num">${String(l.lesson).padStart(2, '0')}</span><span class="sl-title">${esc(l.title.replace(/^പാഠം\s*\d+:\s*/, ''))}</span></a></li>`).join('')}</ol></section>`).join('');
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'Course', name: 'ദുറൂസുൽ ലുഗതിൽ അറബിയ്യ', url: canonical, inLanguage: 'ml', provider: { '@type': 'Organization', name: cfg.name } }];
  return head({ page, title: `അറബി കോഴ്സ് | ${cfg.name}`, desc: 'ദുറൂസുൽ ലുഗതിൽ അറബിയ്യ പുസ്തകത്തിന്റെ ക്രമത്തിൽ, പാഠം പാഠമായി: അറബി വായിക്കാൻ അറിയുന്ന ഒരാൾ ഇവിടെ നിന്ന് തുടങ്ങുന്നു.', canonical, jsonld }) + `
<main id="main" class="wrap">
  <nav class="crumbs" aria-label="പാത"><span class="crumb-n" aria-hidden="true">${treeNumber('arabi')}</span><a href="../../">ഹോം</a> <span aria-hidden="true">›</span> <a href="../">${esc((secOf('arabi') || {}).short || 'അറബി')}</a> <span aria-hidden="true">›</span> <span>കോഴ്സ്</span></nav>
  <header class="sec-head"><h1>അറബി കോഴ്സ്</h1><p class="lede">ദുറൂസുൽ ലുഗതിൽ അറബിയ്യ പുസ്തകത്തിന്റെ ക്രമത്തിൽ. പാഠം പാഠമായി, പുസ്തകത്തിന്റെ വാക്കുകളോടെ.</p></header>
  ${blocks || '<p class="empty">പാഠങ്ങൾ ഉടൻ വരുന്നു.</p>'}
</main>
${foot(page)}`;
}
const WRITTEN = new Set();
const write = (relPath, html) => {
  WRITTEN.add(relPath.split(path.sep).join('/'));
  const full = path.join(DIST, relPath);
  const out = relPath.endsWith('.html') ? sawify(html) : html;
  if (fs.existsSync(full)) {
    try { if (fs.readFileSync(full, 'utf8') === out) return; } catch (e) {}
  }
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, out);
};

/* ---------- two pages on one topic ----------
   One page named after its subject and a second with the section name glued to
   the front is not two articles that collided, it is the same subject placed
   twice: tarikh/azhar and tarikh/tarikh-azhar, fiqh/palisa and fiqh/fiqh-palisa.
   The body guard cannot see it, because the two arguments differ enough, so the
   slug is the key. A full date is stripped and a leading section name or
   kerala/keralam is stripped; numbers are kept, so patham-01 and patham-02 stay
   two lessons. Two pages in one section with one key fail the build by name. */
function topicKey(slug, section) {
  const toks = String(slug || '').replace(/\d{4}-\d{2}-\d{2}/g, '').split('-').filter(Boolean);
  if (toks.length && (toks[0] === section || toks[0] === 'kerala' || toks[0] === 'keralam')) toks.shift();
  return toks.join('-');
}
function checkTopics() {
  const seen = new Map();
  const pairs = [];
  for (const p of pages) {
    const section = p.section || 'pages';
    const key = topicKey(p.slug, section);
    if (!key) continue;
    const id = section + '/' + key;
    if (seen.has(id)) pairs.push([seen.get(id), `${section}/${p.slug}`, id]);
    else seen.set(id, `${section}/${p.slug}`);
  }
  if (pairs.length) {
    console.error(`\nFAIL: ${pairs.length} pair(s) of pages in one section cover one topic. Merge the pair and redirect the URL that goes.`);
    for (const [a, b, id] of pairs.slice(0, 40)) console.error(`  - ${a} and ${b} (both key "${id}")`);
    throw new Error(`${pairs.length} pair(s) of pages cover one topic: merge the pair and redirect one URL`);
  }
  console.log(`topics: checked ${pages.length} page(s), ${seen.size} topic(s), 0 with two pages`);
}

/* ---------- dates that disagree with themselves ----------
   The visible "പുതുക്കിയത്" line and the structured data both come from
   `updated`. The desk also writes `page_date` on many pages, which this build
   never read, so the two could drift apart and the page would print a date the
   desk did not intend. A page with no `updated` at all falls back to the build
   date, which reads as today and is wrong from tomorrow on. Both fail the build
   by name rather than letting the build choose between two dates. */
function checkDates() {
  const bad = [];
  for (const p of pages) {
    const name = `${p.section ? p.section + '/' : ''}${p.slug}`;
    if (!p.updated) bad.push(`${name}: no updated date, so the page prints today's date`);
    else if (p.page_date && p.page_date !== p.updated) bad.push(`${name}: updated ${p.updated}, page_date ${p.page_date}`);
  }
  if (bad.length) {
    console.error(`\nFAIL: ${bad.length} page(s) carry a date that disagrees with its own frontmatter.`);
    for (const b of bad.slice(0, 40)) console.error('  -', b);
    throw new Error(`${bad.length} page(s) carry a date that disagrees with its own frontmatter`);
  }
  console.log(`dates: checked ${pages.length} page(s), 0 without updated, 0 disagreeing with page_date`);
  /* A patch that rewrites original_date on an existing page leaves no trace on
     the page: it looks the same and its record changes. The baseline holds the
     date each page carried, so a change has to say why ("date_correction"). */
  const origPath = path.join(ROOT, 'data', 'orig-dates.json');
  let orig = {};
  try { orig = JSON.parse(fs.readFileSync(origPath, 'utf-8')); } catch { orig = {}; }
  if (process.env.ORIG_BASELINE_WRITE) {
    for (const p of pages) orig[`${p.section ? p.section + '/' : ''}${p.slug}`] = p.original_date || '';
    fs.writeFileSync(origPath, JSON.stringify(orig, null, 1) + '\n');
    console.log(`dates: original-date baseline written for ${Object.keys(orig).length} page(s)`);
    return;
  }
  const moved = [];
  for (const p of pages) {
    const name = `${p.section ? p.section + '/' : ''}${p.slug}`;
    if (!(name in orig)) continue;
    const now = p.original_date || '';
    if (orig[name] && now && now !== orig[name] && !p.date_correction) {
      moved.push(`${name}: original_date ${orig[name]} -> ${now} with no date_correction`);
    }
  }
  if (moved.length) {
    console.error(`\nFAIL: ${moved.length} page(s) had their original_date changed without saying why.`);
    for (const m of moved.slice(0, 40)) console.error('  -', m);
    throw new Error(`${moved.length} original_date change(s): restore the date, or declare date_correction with the reason`);
  }
  console.log(`dates: ${Object.keys(orig).length} original date(s) held, 0 changed without a reason`);
}

checkNearDuplicates();
checkDates();

/* ---------- order guard ---------- */
/* A patch that drops `order` does not fail, does not warn and does not look
   wrong: the page builds, every guard passes, and it slides to 99 out of its
   run and out of its place on the section page. Nobody sees it until a reader
   finds a page in the wrong place. The baseline below records which pages
   carried an order on 2026-12-29, after 165 pages were found to have lost
   theirs in the 9a1470e merge. A page listed there that now has no order is a
   fault and fails the build. A page not in the baseline is new, and its order
   is the desk's business; a page whose order changed is a deliberate renumber
   and passes. Rebuild the baseline with `node build.mjs --write-order-baseline`
   in the same commit as any deliberate removal. */
const ORDER_BASELINE_FILE = 'docs/order-baseline.json';
{
  const key = (p) => `${p.section || 'pages'}/${p.srcFile}`;
  const current = {};
  for (const p of pages) if (p.order !== undefined && p.order !== null) current[key(p)] = p.order;
  if (process.argv.includes('--write-order-baseline')) {
    fs.mkdirSync('docs', { recursive: true });
    fs.writeFileSync(ORDER_BASELINE_FILE, JSON.stringify(current, null, 1) + '\n');
    console.log(`orders: baseline written, ${Object.keys(current).length} page(s) carry an order`);
  } else if (!process.env.SKIP_GUARD) {
    let baseline = {};
    if (fs.existsSync(ORDER_BASELINE_FILE)) baseline = JSON.parse(fs.readFileSync(ORDER_BASELINE_FILE, 'utf8'));
    const lost = Object.keys(baseline).filter((k) => current[k] === undefined && !HELD_BACK.has(k));
    console.log(`orders: ${Object.keys(current).length} page(s) carry an order, ${lost.length} of the ${Object.keys(baseline).length} in the baseline lost theirs`);
    for (const k of lost.slice(0, 40)) console.log(`  - lost order: ${k} (had ${baseline[k]})`);
    if (lost.length) {
      console.error(`\nFAIL: ${lost.length} page(s) that carried an order now have none, so they slide to 99 and out of their run.`);
      throw new Error(`${lost.length} page(s) lost their order`);
    }
  }
}
checkTopics();
write('index.html', renderHome());
write('search/index.html', renderSearch());
write('kids/index.html', renderKidsHome());
for (const p of kidsPages) write(`kids/${p.slug}/index.html`, renderKidsPage(p));
const SEARCH_ENTRIES = [
  ...pages.map((p) => ({
    path: urlOf(p), title: p.title, desc: p.desc,
    sec: p.section ? (secOf(p.section) || {}).short || '' : '',
    k: ((p.keywords || '') + ' ' + p.slug.replace(/-/g, ' ') + ' ' + (p.section || '')).trim(),
  })),
  ...kidsPages.map((p) => ({
    path: `/kids/${p.slug}/`, title: p.title, desc: p.desc, sec: 'റുമ്മാൻ',
    k: ('kids ' + p.slug.replace(/-/g, ' ')).trim(),
  })),
  { path: '/dua/', title: 'ദുആകൾ', desc: 'വിഷയം തിരിച്ച് ദുആകൾ: അറബിയും മലയാള അർത്ഥവും ഉറവിടവും.', sec: 'അദബ്', k: 'dua duas prarthana' },
  { path: '/tarikh/timeline/', title: 'സീറത്ത് കാലരേഖ', desc: 'നബി ﷺയുടെ ജീവിതത്തിലെ പ്രധാന സംഭവങ്ങൾ ക്രമത്തിൽ.', sec: 'ചരിത്രം', k: 'seerah timeline sira' },
  { path: '/saved/', title: 'സൂക്ഷിച്ചവ', desc: 'നിങ്ങൾ സൂക്ഷിച്ച ലേഖനങ്ങൾ.', sec: '', k: 'saved bookmarks' },
  { path: '/hijri/', title: 'ഹിജ്റി കലണ്ടർ', desc: 'ഇന്നത്തെ ഹിജ്റി തീയതിയും പ്രധാന ദിനങ്ങളും.', sec: '', k: 'hijri calendar ramadan eid' },
  { path: '/courses/', title: 'പാഠപരമ്പര', desc: 'അഖീദ, ഫിഖ്ഹ്, ചരിത്രം ക്രമത്തിൽ വായിക്കാം.', sec: '', k: 'course patham padam' },
  { path: '/community/', title: 'ചോദ്യങ്ങളും ഉത്തരങ്ങളും', desc: 'ചോദ്യം അയയ്ക്കുക.', sec: '', k: 'question chodyam community' },
  { path: '/kids/games/', title: 'കളികൾ', desc: 'കുട്ടികൾക്കുള്ള കളികൾ: അക്ഷരം, നിറം, ഓർമ്മ എന്നിവ കളിച്ചു പഠിക്കാൻ ലളിതമായ വഴികൾ.', sec: 'റുമ്മാൻ', k: 'kids games kali' },
];
write('tree/index.html', renderTree());
write('dua/index.html', renderDua());
write('saved/index.html', renderSaved());
write('tarikh/timeline/index.html', renderTimeline());
write('hijri/index.html', renderHijri());
write('courses/index.html', renderCourses());
write('community/index.html', renderCommunity());
write('kids/games/index.html', renderKidsGames());
write('kids/letters/index.html', renderKidsLetters());
write('kids/leaderboard/index.html', renderKidsLeaderboard());
for (const s of SECTIONS) write(`${s.dir}/index.html`, s.shell === 'sthree' ? renderSthreeHub(s) : renderSection(s));
for (const s of SECTIONS) if (s.shell === 'sthree') for (const sub of (s.subsections || [])) write(`${s.dir}/${sub.key}/index.html`, renderSthreeSub(s, sub));
/* The queue he opens first, and the "1 of 7, next" bar on each page, so he can
   walk the held-back articles in one sitting without hunting URLs. */
const QUEUE = HELD_RENDER.slice().filter((p) => Number(p.order) >= 63).sort((a, b) => String(a.section).localeCompare(String(b.section)) || (Number(a.order) || 99) - (Number(b.order) || 99));
const QUEUE_POS = new Map(QUEUE.map((p, i) => [`${p.section}/${p.slug}`, i]));
const writeDraftQueue = () => {
  const rows = QUEUE.map((p, i) => `<li><a href="/${p.section}/${p.slug}/"><span class="n">${i + 1}</span><span class="t">${esc(p.title)}</span></a><span class="s">${esc(p.section)}</span></li>`).join('\n');
  write('drafts/index.html', `<!doctype html><html lang="ml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>അവലോകനം</title>
<style>
 body{margin:0;background:#f7f4ec;color:#1d1d1b;font:17px/1.6 "Noto Serif Malayalam",Manjari,Georgia,serif}
 .banner{background:#0e5b43;color:#fff;font:500 14px/1.4 system-ui,sans-serif;padding:8px 14px;text-align:center}
 main{max-width:40rem;margin:0 auto;padding:20px 16px 60px}
 h1{font-size:1.25rem;margin:.2em 0 .1em}
 p.lede{color:#555;margin:.2em 0 1.2em}
 ol{list-style:none;padding:0;margin:0}
 li{display:flex;align-items:baseline;gap:10px;border-bottom:1px solid #d9d3c4;padding:12px 0}
 li a{display:flex;gap:12px;align-items:baseline;text-decoration:none;color:#0e5b43;flex:1}
 .n{font:600 13px/1 ui-monospace,monospace;color:#8a8375;min-width:1.4em}
 .s{font:12px/1 system-ui,sans-serif;color:#8a8375}
</style></head><body>
<div class="banner">ഇവ കരടുകളാണ് · പ്രസിദ്ധീകരിച്ചിട്ടില്ല</div>
<main><h1>അവലോകനത്തിന് കാത്തിരിക്കുന്നവ</h1>
<p class="lede">${QUEUE.length} ലേഖനങ്ങൾ. ഓരോന്നും തുടർച്ചയായി വായിച്ച്, തിരുത്തി, അവസാനം അംഗീകരിക്കുക.</p>
<ol>${rows}</ol></main></body></html>`);
};
const queueBar = (p) => {
  const i = QUEUE_POS.get(`${p.section}/${p.slug}`);
  if (i === undefined) return '';
  const next = QUEUE[i + 1];
  return `<div class="queue-bar"><span>${i + 1} / ${QUEUE.length}</span>${next ? `<a href="/${next.section}/${next.slug}/">അടുത്തത്: ${esc(next.title)} →</a>` : '<span>അവസാനത്തേത്</span>'}<a href="/drafts/">പട്ടിക</a></div>`;
};
const injectDraftUi = (html) => {
  const banner = DRAFT_UI.slice(0, DRAFT_UI.indexOf('<script>'));
  const rest = DRAFT_UI.slice(DRAFT_UI.indexOf('<script>'));
  return html.replace(/<body([^>]*)>/i, `<body$1>${banner}`).replace(/<\/body>/i, `${rest}</body>`);
};
for (const p of pages) {
  const html = p.section === 'sthree' ? renderSthreePage(p) : (p.kind === 'article' ? renderArticle(p) : renderPage(p));
  let out = html;
  if (DRAFT_MODE && p.draft) out = injectDraftUi(out);
  if (DRAFT_MODE && p.heldBack) out = out.replace(/(<body[^>]*>)/i, `$1${queueBar(p)}`);
  write(p.section ? `${p.section}/${p.slug}/index.html` : `${p.slug}/index.html`, out);
}
if (DRAFT_MODE) writeDraftQueue();
write('quran/surahs/index.html', renderSurahIndex());
write('arabi/kors/index.html', renderArabicCourse());
for (const s of SURAS) write(`${SURA_PATH(s.n)}index.html`, renderSurah(s));

/* Built last, from what is on disk: a URL that was not written cannot be listed. */
const WRITTEN_PATHS = new Set([...WRITTEN].filter((f) => f.endsWith('index.html')).map((f) => '/' + f.slice(0, f.length - 'index.html'.length)));
write('search-index.json', JSON.stringify(SEARCH_ENTRIES.filter((e) => WRITTEN_PATHS.has(e.path))));

/* assets */
fs.cpSync(path.join(ROOT, 'assets'), path.join(DIST, 'assets'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'assets', 'kids-hub.css'), path.join(DIST, 'assets', 'kids-hub.css'));
fs.copyFileSync(path.join(ROOT, 'assets', 'favicon.svg'), path.join(DIST, 'favicon.svg'));
fs.copyFileSync(path.join(ROOT, 'assets', 'favicon.ico'), path.join(DIST, 'favicon.ico'));
fs.copyFileSync(path.join(ROOT, 'assets', 'favicon-32.png'), path.join(DIST, 'favicon-32.png'));
fs.copyFileSync(path.join(ROOT, 'assets', 'apple-touch-icon.png'), path.join(DIST, 'apple-touch-icon.png'));
for (const f of ['icon-32.png', 'icon-180.png', 'icon-512.png']) fs.copyFileSync(path.join(ROOT, 'assets', f), path.join(DIST, f));
fs.writeFileSync(path.join(DIST, 'site.webmanifest'), JSON.stringify({name: cfg.name, short_name: cfg.name, description: cfg.description, start_url: BASE + '/', display: 'standalone', background_color: '#f7f4ec', theme_color: '#0e5b43', lang: 'ml', icons: [{src: BASE + '/icon-180.png', sizes: '180x180', type: 'image/png'}, {src: BASE + '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any'}]}, null, 2));

/* ---------- the word band ----------
   The standard used to live in seven desks' own counters, which is why four of
   them reported inflated numbers in one night and pages went live under a floor
   the owner had set. It lives here now.
   Two halves, deliberately different:
     - a report over the whole tree, non-fatal, so the backlog stays visible;
     - a hard failure for any page this commit touches, so a thin page cannot
       land by accident. A page may still be published thin, but only by someone
       who changes this rule. */
const BAND_FLOOR = { article: 1500, answer: 300, lesson: 200, reference: 600 };
/* A reference page is mostly tables, and tables are not prose, so the article
   floor would call the most useful page in a section thin. Its own floor is
   lower and it must carry structure: a table or a figure block. */
const BAND_EVIDENCE = new Set(['ayah', 'hadith', 'quote', 'refs', 'figure', 'chart', 'map', 'icons', 'aboutlogo']);
const BAND_PROSE = new Set(['answer', 'note', 'callout']);

function bandWords(s) {
  return s.split(/\s+/).filter((w) => /[0-9A-Za-z\u0D00-\u0D7F]/.test(w)).length;
}

function bandProse(raw) {
  const m = raw.match(/^---\n[\s\S]*?\n---\n/);
  let t = m ? raw.slice(m[0].length) : raw;
  const prose = [];
  let inEv = false, inPro = false;
  for (const line of t.split('\n')) {
    const s = line.trim();
    if (!inEv && !inPro && s.startsWith(':::')) {
      const typ = (s.slice(3).split(/\s+/)[0] || '').toLowerCase().replace(/[^a-z-]/g, '');
      if (BAND_EVIDENCE.has(typ)) { inEv = true; continue; }
      if (BAND_PROSE.has(typ)) { inPro = true; continue; }
      continue;
    }
    if (inEv) { if (s.startsWith(':::')) inEv = false; continue; }
    if (inPro) { if (s.startsWith(':::')) inPro = false; else prose.push(line); continue; }
    prose.push(line);
  }
  let text = prose.join('\n');
  const cut = text.split('\n').findIndex((l) => /^#{1,6}\s/.test(l) && (l.includes('അവലംബ') || /refs/i.test(l)));
  if (cut >= 0) text = text.split('\n').slice(0, cut).join('\n');
  text = text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s*[-*|>]\s*/gm, ' ')
    .replace(/[*_`#]+/g, ' ');
  return bandWords(text);
}

/* Most of this site is written as answers, not as long articles. Defaulting
   every undeclared page to the article floor measured 677 short answer pages
   against 1,500 words and called it debt. A section that is written in answers
   says so here; a page longer than 600 words of prose, or one that declares its
   own class, is still an article. */
const SECTION_ANSWER = new Set(['tarikh', 'sthree', 'fiqh', 'samakalika', 'keralam', 'aqeeda',
  'marupadi', 'mathangal', 'mahasin', 'rashtreeyam', 'samooham', 'chintadharakal', 'adab',
  'quran', 'sanshayam', 'vibhagangal', 'adisthanangal', 'aashayangal', 'hadees', 'lokam',
  'visekalanam', 'granthalayam']);

function bandClass(page, raw) {
  const declared = String(page.class || page.klass || '').toLowerCase();
  if (BAND_FLOOR[declared]) return declared;
  if (page.section === 'arabi') return 'lesson';
  if (page.part === 'reference') return 'reference';
  /* An :::answer block is a summary on some pages and the whole page on
     others. Above 600 words of prose the page is an article with an answer
     on top of it, so length decides before the fence does. */
  if (bandProse(raw) > 600) return 'article';
  if (/^:::answer\b/m.test(raw)) return 'answer';
  if (SECTION_ANSWER.has(page.section)) return 'answer';
  return 'article';
}

const bandPages = [];
for (const s of SECTIONS) {
  const dir = path.join(ROOT, 'content', s.dir);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
    const raw = fs.readFileSync(path.join(dir, f), 'utf-8');
    const meta = parseFile(path.join(dir, f)).meta;
    const slug = meta.slug || f.replace(/\.md$/, '');
    if (INTERNAL_SLUGS.has(slug)) continue;
    const cls = bandClass({ ...meta, section: s.dir }, raw);
    const prose = bandProse(raw);
    const structured = /^\s*\|.*\|\s*$/m.test(raw) || /^:::(figure|chart|map)\b/m.test(raw);
    bandPages.push({ rel: `content/${s.dir}/${f}`, section: s.dir, slug, cls, prose, floor: BAND_FLOOR[cls], structured });
  }
}
if (process.env.BAND_DUMP) {
  fs.writeFileSync(process.env.BAND_DUMP,
    'section,slug,class,prose,floor,under\n' +
    bandPages.map((p) => [p.section, p.slug, p.cls, p.prose, p.floor, p.prose < p.floor ? 1 : 0].join(',')).join('\n') + '\n');
}
const bandUnder = bandPages.filter((p) => p.prose < p.floor);
if (bandUnder.length) {
  const bySection = {};
  for (const p of bandUnder) (bySection[p.section] ||= []).push(p);
  console.log(`band: ${bandUnder.length} of ${bandPages.length} page(s) under their class floor (report only)`);
  for (const sec of Object.keys(bySection).sort()) {
    const list = bySection[sec].sort((a, b) => a.prose - b.prose);
    console.log(`  ${sec}: ${list.length} under floor, thinnest ${list.slice(0, 3).map((p) => `${p.slug} ${p.prose}`).join(', ')}`);
  }
}
let bandChanged = [];
try {
  const out = execSync('git diff --name-only HEAD -- content', { cwd: ROOT, encoding: 'utf-8' }).trim();
  const gone = execSync('git diff --name-only --diff-filter=D HEAD -- content', { cwd: ROOT, encoding: 'utf-8' }).trim();
  const deleted = new Set(gone ? gone.split('\n') : []);
  bandChanged = out ? out.split('\n').filter((f) => !deleted.has(f)) : [];
} catch { bandChanged = []; }

/* A touched page is held to two different rules.
   Thinner than it was: always a failure, floor or no floor - a page getting
   thinner is a fault on every page on the site.
   Otherwise: it must meet its floor only if it is new or rewritten. A repair
   that leaves prose the same or raises it passes, and the report still names it
   as thin so nobody can claim the guard went quiet. */
let REDUCTIONS = {};
const decl = (slug) => {
  const v = REDUCTIONS[slug];
  if (!v) return null;
  return typeof v === 'string' ? { reason: v, short: false } : { reason: v.reason || '', short: !!v.short };
};
try {
  REDUCTIONS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'reductions.json'), 'utf-8'));
} catch { REDUCTIONS = {}; }
const bandFail = [], bandThinTouched = [], bandDeclared = [], bandShort = [];
for (const p of bandPages) {
  if (!bandChanged.includes(p.rel)) continue;
  let before = null;
  try {
    const oldRaw = execSync(`git show HEAD:${p.rel}`, { cwd: ROOT, encoding: 'utf-8', stdio: ['pipe', 'pipe', 'ignore'] });
    // A page whose sources sat in plain paragraphs was over-counted by exactly
    // its source list. Comparing the two numbers would call the repair thinner,
    // so the old count is not a baseline when the old shape had no refs fence.
    const oldHadFence = /^:::refs\b/m.test(oldRaw);
    // No fence at HEAD means the sources were plain text and the old number
    // counted them as writing, so it is not a baseline for a thinner check.
    before = oldHadFence ? bandProse(oldRaw) : null;
  } catch { before = null; }
  if (p.cls === 'reference' && !p.structured) {
    bandFail.push({ ...p, why: 'reference class with no table or figure block' });
  } else if (before !== null && p.prose < before) {
    // A deliberate cut is allowed when the patch declares it in
    // data/reductions.json and the page stays at or above its floor. The rule
    // is there to catch content deleted in silence, not to forbid an editor
    // removing a closing prayer or a duplicate paragraph.
    const d = decl(p.slug);
    const why = d && d.reason;
    const drop = before > 0 ? (before - p.prose) / before : 0;
    // A page already under its floor at HEAD cannot be failed for staying
    // there; it is reported as thin either way. The floor is a hard fail for a
    // page that was at or above it.
    const wasUnder = before < p.floor;
    if (why && (p.prose >= p.floor || wasUnder)) {
      bandDeclared.push({ ...p, before, why });
    } else if (why && d.short) {
      /* A page rewritten down on purpose: the subject no longer carries the
         floor, and the declaration says so. Same rule as a page that was
         already short, applied to one that was cut. */
      bandShort.push({ ...p, why });
    } else if (why) {
      bandFail.push({ ...p, why: `declared reduction, but the page fell to ${p.prose} prose, under the ${p.cls} floor ${p.floor}` });
    } else if (drop > 0.25) {
      bandFail.push({ ...p, why: `lost ${Math.round(drop * 100)}% of its prose (${before} -> ${p.prose}) with no declaration; a cut this size needs one in data/reductions.json` });
    } else {
      bandThinTouched.push(p);
    }
  } else if (before === null || p.prose >= p.floor) {
    if (p.prose < p.floor) bandThinTouched.push(p);
  } else if (p.prose < p.floor && before !== null && before < p.floor) {
    bandThinTouched.push(p);
  } else if (p.prose < p.floor) {
    // A declared short page: the subject genuinely does not carry the floor.
    // Rare and named on purpose; anything else under the floor still fails.
    const d = decl(p.slug);
    if (d && d.short) bandShort.push({ ...p, why: d.reason });
    else bandFail.push({ ...p, why: `new or rewritten under the ${p.cls} floor: ${p.prose} prose, floor ${p.floor}` });
  }
}
if (bandShort.length) {
  console.log(`band: ${bandShort.length} page(s) declared short, under the floor on purpose`);
  for (const p of bandShort) console.log(`  short: ${p.rel} ${p.prose}/${p.floor} ${p.cls}: ${p.why}`);
}
if (bandDeclared.length) {
  console.log(`band: ${bandDeclared.length} page(s) deliberately reduced, declared in data/reductions.json`);
  for (const p of bandDeclared) console.log(`  reduced: ${p.rel} ${p.before} -> ${p.prose} (floor ${p.floor}): ${p.why}`);
}
if (bandThinTouched.length) {
  console.log(`band: ${bandThinTouched.length} page(s) this patch touches are still under their floor (not a failure)`);
  for (const p of bandThinTouched) console.log(`  still thin: ${p.rel} ${p.prose}/${p.floor} ${p.cls}`);
}
if (bandFail.length) {
  for (const p of bandFail) console.error(`  - ${p.rel}: ${p.why}`);
  throw new Error(`${bandFail.length} page(s) this commit touches fail the word band`);
}

/* sitemap + robots + 404 */
/* held = a section the user is keeping back, or one with no pages yet: it stays built but
   out of the nav, the tree, the numbering and the sitemap until it has content. */
const HELD = new Set(TREE.filter((t) => !NUM.has(t.dir)).flatMap((t) => [t.dir, ...(t.subs || [])]));
const INTERNAL = new Set(['adab/elements-demo', 'parichayam']);
/* redirect stubs: old source-marked URLs that must never appear in the sitemap */
const REDIRECTS = [['adab/time', '../samayam/'], ['mahasin/tawhid-simple', '../tawhid/'], ['rashtreeyam/ramakshetra-prasangam-swadiquali-thangal', '../aradhana-sthalangale-kurichu-rashtram/'], ['rashtreeyam/abdulrahiminte-mochanam-vivadangal', '../rajyam-paurane-vittukodukkumbol/'], ['sthree/khadija-beevi', '../khadija/'], ['aqeeda/allahuvinte-namangalum-viseshanangal', '../allahuvinte-namangalum-viseshanangalum/'], ['uruvikal', '../'], ['tarikh/al-ghazali', '../'], ['fiqh/bahubharyathvam-charcha-cheyyappedumbol-ep110', '../bahubharyathvam-charcha-cheyyappedumbol/'], ['marupadi/ep163-janassankhya-vazhapazham-full', '../janassankhya-vazhapazham/'], ['marupadi/janassankhya-vazhapazham-full', '../janassankhya-vazhapazham/'], ['samooham/hiv-bhayappeduthunna-kanakkukal-ep122', '../hiv-bhayappeduthunna-kanakkukal/'], ['aqeeda/pariharam-mathalayanamo-ep110', '../pariharam-mathalayanamo/'], ['marupadi/quran-vivadangal-spotlight-157', '../quran-vivadangal/'],
 ['marupadi/jihad-2026-12-28', '../jihad/'], ['marupadi/triple-talaq-2017-08-22', '../triple-talaq/'], ['marupadi/women-masjid-2026-12-28', '../women-masjid/'], ['marupadi/women-status-2026-12-28', '../women-status/'],
 ['marupadi/foreign-funding', '../../keralam/foreign-funding-2021-09-13/'],
 ['marupadi/parinamam', '../../aqeeda/parinamavadam/'],
 ['sthree/hajj', '../hajj-sthree/'],
 ['granthalayam/quran', '../quran-vijnanangal/'],
 /* merged duplicates and one moved page: every old URL 301s to the page that survived */
['fiqh/wudu-nirbandangal', '../fiqh-tahara/'],
['sthree/wudu', '../../fiqh/fiqh-tahara/'],
['adisthanangal/fasting', '../../fiqh/fiqh-nomb/'],
['sthree/nombu', '../../fiqh/fiqh-nomb/'],
['adisthanangal/zakat', '../../fiqh/fiqh-sakath/'],
['fiqh/fiqh-sakath-arkku', '../fiqh-sakath/'],
['fiqh/sakath-avakashikal', '../fiqh-sakath/'],
['fiqh/fiqh-sakath-panam', '../fiqh-sakath/'],
['fiqh/fiqh-sakath-krishi', '../fiqh-sakath/'],
['fiqh/fiqh-swarna-velli', '../fiqh-sakath/'],
['fiqh/fiqh-sakath-kadam', '../fiqh-sakath/'],
['fiqh/fiqh-sakath-kachavadam', '../fiqh-sakath/'],
['fiqh/fitr-sakath', '../fiqh-sakath/'],
['fiqh/fiqh-nisab', '../fiqh-sakath/'],
['adisthanangal/prayer', '../../fiqh/fiqh-salah/'],
['fiqh/namaskara-samayangal', '../fiqh-salah/'],
['fiqh/jamaath-namaskaram', '../fiqh-salah/'],
['fiqh/yathrayile-namaskaram', '../fiqh-salah/'],
['fiqh/fiqh-qasr', '../fiqh-salah/'],
['tarikh/al-bukhari', '../bukhari/'],
['tarikh/thabieen-hasan-basri', '../hasan-al-basri/'],
['tarikh/thabieen-umar-ibn-abdulaziz', '../umar-ibn-abdul-aziz/'],
['tarikh/katha-hira', '../katha-iqra/'],
['tarikh/zayd', '../zayd-ibn-haritha/'],
 ['adab/mathruka-bharthavu', '../../sthree/veettile-perumattam/'],
['aqeeda/santhosham-vayattilalla', '../../adab/santhosham/'],
['samakalika/ummath-sannyasam', '../../aqeeda/sannyasavum-vahyum/'],
['fiqh/fiqh-rogi-namaskaram', '../../sthree/rogiyude-namaskaram/'],
['marupadi/appeasement', '../../keralam/appeasement-2006-11-17/'],
['keralam/kerala-beef-2017-05-31', '../../keralam/beef-2017-05-31/'],
['marupadi/beef', '../../keralam/beef-2017-05-31/'],
['marupadi/conversion', '../../keralam/conversion-2026-12-28/'],
['marupadi/graves-istighasa', '../../keralam/graves-istighasa-2026-12-28/'],
['keralam/kerala-halal-2022-03-30', '../../keralam/halal-2022-03-30/'],
/* four keralam pairs merged into the longer page of each; the shorter URL 301s */
['keralam/kerala-madrasa-2024-10-16', '../../keralam/madrasa-2024-10-16/'],
['keralam/kerala-zumba-2025-06-27', '../../keralam/zumba-2025-06-27/'],
['keralam/kerala-nilavilakku-2026-06-05', '../../keralam/nilavilakku-2026-06-05/'],
['keralam/kerala-vande-mataram-2026-08-20', '../../keralam/vande-mataram-2026-08-20/'],
/* the grammar course retired: the primer three stay, the rest point at the course */
['arabi/patham-1-04', '../'], ['arabi/patham-1-05', '../'], ['arabi/patham-1-06', '../'], ['arabi/patham-1-07', '../'], ['arabi/patham-1-08', '../'], ['arabi/patham-1-09', '../'], ['arabi/patham-1-10', '../'], ['arabi/patham-1-11', '../'], ['arabi/patham-1-12', '../'], ['arabi/patham-1-13', '../'], ['arabi/patham-1-14', '../'], ['arabi/patham-1-15', '../'], ['arabi/patham-1-16', '../'], ['arabi/patham-1-17', '../'], ['arabi/patham-1-18', '../'], ['arabi/patham-1-19', '../'], ['arabi/patham-2-01', '../'], ['arabi/patham-2-02', '../'], ['arabi/patham-2-03', '../'], ['arabi/patham-2-04', '../'], ['arabi/patham-2-05', '../'], ['arabi/patham-2-06', '../'], ['arabi/patham-2-07', '../'], ['arabi/patham-2-08', '../'], ['arabi/patham-2-09', '../'], ['arabi/patham-2-10', '../'], ['arabi/patham-2-11', '../'], ['arabi/patham-2-12', '../'],
/* five pairs merged into the longer page of each; the shorter URL 301s */
['aqeeda/aqeeda-jyothisham', '../../aqeeda/jyothisham/'],
['fiqh/palisa', '../../fiqh/fiqh-palisa/'],
['tarikh/tarikh-azhar', '../../tarikh/azhar/'],
['tarikh/ibn-khaldun', '../../tarikh/tarikh-ibn-khaldun/'],
['tarikh/al-khwarizmi', '../../tarikh/tarikh-al-khwarizmi/'],
['marupadi/halal', '../../keralam/halal-2022-03-30/'],
['keralam/kerala-hijab-2022-10-13', '../../keralam/hijab-2022-10-13/'],
['marupadi/hijab-marupadi', '../../keralam/hijab-2022-10-13/'],
['keralam/kerala-inheritance-2024-02-07', '../../keralam/inheritance-2024-02-07/'],
['marupadi/inheritance', '../../keralam/inheritance-2024-02-07/'],
['keralam/kerala-love-jihad-2020-01-15', '../../keralam/love-jihad-2020-01-15/'],
['marupadi/love-jihad', '../../keralam/love-jihad-2020-01-15/'],
['keralam/kerala-polygamy-2024-02-10', '../../keralam/polygamy-2024-02-10/'],
['marupadi/polygamy', '../../keralam/polygamy-2024-02-10/'],
['keralam/kerala-population-2015-08-27', '../../keralam/population-2015-08-27/'],
['marupadi/population', '../../keralam/population-2015-08-27/'],
['marupadi/kerala-story', '../../keralam/kerala-story-2023-05-05/'],
['keralam/kerala-terrorism-2022-09-26', '../../keralam/terrorism-2022-09-26/'],
['marupadi/terrorism', '../../keralam/terrorism-2022-09-26/'],
['marupadi/madrasa', '../../keralam/madrasa-2024-10-16/'],
['marupadi/milad', '../../keralam/milad-2026-12-28/'],
['marupadi/music', '../../keralam/music-2026-12-28/'],
['marupadi/nilavilakku', '../../keralam/nilavilakku-2026-06-05/'],
['marupadi/same-god', '../../keralam/ore-daivamo-vere-daivamo/'],
['marupadi/pakistan-go', '../../keralam/pakistan-go-2026-12-27/'],
['marupadi/triple-talaq', '../../keralam/triple-talaq-2017-08-22-keralam/'],
['marupadi/vande-mataram', '../../keralam/vande-mataram-2026-08-20/'],
['marupadi/women-masjid', '../../keralam/women-masjid-2026-12-28-keralam/'],
['marupadi/women-status', '../../keralam/women-status-2026-12-28-keralam/'],
['marupadi/zumba', '../../keralam/zumba-2025-06-27/'],
['mathangal/mathangal-thrithwam', '../../mathangal/thrithwam/'],
 ['tarikh/tarikh-bayt-al-hikma', '../bayt-al-hikma/'],
 ['tarikh/tarikh-bukhari', '../bukhari/'],
 ['aqeeda/sufi-islam', '../../vibhagangal/sufi-islam/'], ['aqeeda/swargathil-aar', '../akhirah/'], ['tarikh/kerala-social-history-20c', '../social-history-20c/'], ['aqeeda/aqeeda-parinamavadam', '../parinamavadam/'], ['fiqh/fiqh-drushti-corrected', '../fiqh-drushti/'], ['keralam/kerala-milad-2026-12-28', '../milad-2026-12-28/'], ['keralam/kerala-music-2026-12-28', '../music-2026-12-28/'], ['mathangal/ella-mathangalum', '../mathangal-ella-mathangalum/'], ['tarikh/tarikh-baghdad', '../baghdad/'], ['tarikh/tarikh-birmingham-quran', '../birmingham-quran/'], ['tarikh/tarikh-hijrah', '../hijrah-calendar/'], ['tarikh/tarikh-usul-fiqh', '../usul-fiqh-history/'], ['namaskaram-samayam', '../'], ['adisthanangal/tawba-adisthanangal', '../tawba-thirike-varam/'], ['sthree/aarthavam-adisthanam', '../aarthavam/'], ['sthree/sthreeyude-hajj', '../hajj-sthree/'], ['sthree/vidyabhyasam', '../vidya-abhyasam/'], ['samooham/covid-19-anchu-varshangal', '../kovid-vitttechu-poyathu/'], ['samooham/aanayum-padakkavum-jeevanedukkumbol', '../aanayum-padakkavum-aaranu-vila-nalkunnathu/'],
 ['samooham/apakadangal-aavarthikkathirikkan', '../padanayathra-pariharangal/'],
 ['rashtreeyam/janakshemam-bharanam', '../bharana-neethi/'],
 ['samooham/jeevanedukkunna-vanyamrugangal', '../aanayum-padakkavum-aaranu-vila-nalkunnathu/'],
 ['samooham/kovid-vitttechu-poyathu', '../rogiyum-paricharikkunnavarum-santhoshikkunna-nimisham/'],
 ['samooham/veluppikkan-visham', '../oru-mukhathekurichu-oru-chattam/'],
 ['samooham/eedil-mulakkunna-mrugasneham', '../puthuvarshathil-kandathu/']]
const REDIRECT_SET = new Set(REDIRECTS.map(([from]) => from));
const pageByUrl = new Map(pages.map((p) => [urlOf(p), p]));
for (const p of kidsPages) pageByUrl.set(`/kids/${p.slug}/`, p);
function sitemapDirs(dir = DIST, rel = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return e.name === 'assets' ? [] : sitemapDirs(path.join(dir, e.name), `${rel}${e.name}/`);
    return e.name === 'index.html' && !HELD.has(rel.replace(/\/$/, '')) && !INTERNAL.has(rel.replace(/\/$/, '')) && !REDIRECT_SET.has(rel.replace(/\/$/, '')) ? [rel] : [];
  });
}
const urls = [
  { loc: BASE + '/', lastmod: BUILD_DATE, priority: '1.0' },
  ...sitemapDirs().filter((d) => d !== '').map((d) => {
    const loc = d === '' ? BASE + '/' : `${BASE}/${d}`;
    const p = pageByUrl.get(loc.replace(BASE, ''));
    return { loc, lastmod: p?.updated || BUILD_DATE, priority: d === '' ? '1.0' : d === 'search/' ? '0.3' : d === 'tree/' || d === 'kids/' ? '0.6' : p?.kind === 'article' ? '0.7' : '0.8' };
  }),
];
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod><changefreq>monthly</changefreq><priority>${u.priority}</priority></url>`).join('\n')}
</urlset>
`);
write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${BASE}/sitemap.xml\n`);
write('404.html', render404());
function render404() {
  const pseudo = { slug: '', section: null, depth: 0 };
  return head({ page: pseudo, title: `പേജ് കണ്ടെത്തിയില്ല | ${cfg.name}`, desc: 'നിങ്ങൾ തിരയുന്ന പേജ് കണ്ടെത്താനായില്ല. മനാറത്തിലെ പ്രധാന വിഭാഗങ്ങളിലേക്ക് ഇവിടെ നിന്ന് പോകാം.', canonical: BASE + '/404.html' }) + `
<main id="main" class="wrap article"><h1>ഈ പേജ് കണ്ടെത്തിയില്ല</h1>
<p>നിങ്ങൾ തിരയുന്ന പേജ് മാറ്റിയതോ നീക്കിയതോ ആകാം. താഴെ നിന്ന് തുടങ്ങാം.</p>
<ul>${visibleSections().map((s) => `<li><a href="${s.dir}/">${esc(s.title)}</a></li>`).join('')}</ul>
<p><a href="index.html">ഹോമിലേക്ക് പോകുക</a></p></main>${foot(pseudo)}`;
}
for (const [from, to] of REDIRECTS) {
  fs.mkdirSync(path.join(DIST, from), { recursive: true });
  WRITTEN.add(`${from}/index.html`);
  fs.writeFileSync(path.join(DIST, from, 'index.html'), `<!doctype html><html lang="ml"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${to}"><link rel="canonical" href="${BASE}/"><title>${esc(cfg.name)}</title></head><body><p><a href="${to}">${esc(cfg.name)}</a></p></body></html>`);
}
/* Cloudflare Pages answers these itself with a 301; the HTML stub above stays for
   any host that ignores _redirects. Targets resolve against the old URL. */
const absTarget = (from, to) => new URL(to, `https://x.invalid/${from}/`).pathname;
write('_redirects', REDIRECTS.map(([from, to]) => `/${from}/ ${absTarget(from, to)} 301\n/${from} ${absTarget(from, to)} 301`).join('\n') + '\n');
write('.nojekyll', '');
/* _headers sat in the repo root and never reached the site: the build copied
   _redirects and forgot this one, so every response took the platform default
   and an unapproved page stayed cached for a week after it was taken down. */
if (fs.existsSync(path.join(ROOT, '_headers'))) write('_headers', fs.readFileSync(path.join(ROOT, '_headers'), 'utf8'));
/* Cloudflare Pages Functions must sit inside the directory being deployed.
   They live in drafts-host/functions, which is not the output, so without this
   the host deploys with no gate at all and every draft is public. */
if (DRAFT_MODE) {
  const from = path.join(ROOT, 'drafts-host', 'functions');
  const to = path.join(DIST, 'functions');
  const copy = (src, dst) => {
    fs.mkdirSync(dst, { recursive: true });
    for (const e of fs.readdirSync(src, { withFileTypes: true })) {
      const s2 = path.join(src, e.name), d2 = path.join(dst, e.name);
      if (e.isDirectory()) copy(s2, d2); else fs.copyFileSync(s2, d2);
    }
  };
  if (fs.existsSync(from)) copy(from, to);
  const lib = path.join(ROOT, 'drafts-host', 'lib');
  if (fs.existsSync(lib)) copy(lib, path.join(DIST, 'lib'));
  /* approve.js asks the fence guard about a page before it publishes it; the
     guard reads the baseline from disk, so the baseline has to travel with the
     deployment too. */
  /* The approve endpoint runs the build's own fence rule. Workers have no
     filesystem, so the rule and its baseline travel as modules. */
  const rulesSrc = path.join(ROOT, 'tools', 'fence-rules.mjs');
  if (fs.existsSync(rulesSrc)) fs.copyFileSync(rulesSrc, path.join(DIST, 'lib', 'fence-rules.mjs'));
  const baselineSrc = path.join(ROOT, 'data', 'fence-baseline.json');
  if (fs.existsSync(baselineSrc)) {
    const parsed = JSON.parse(fs.readFileSync(baselineSrc, 'utf8'));
    fs.writeFileSync(path.join(DIST, 'lib', 'fence-baseline.mjs'), `export default ${JSON.stringify(parsed)};\n`);
  }
  /* Compatibility flags are configuration, not command-line arguments:
     `wrangler pages deploy` refuses them on the command line, and without
     nodejs_compat the Functions bundle does not build at all. */
  fs.writeFileSync(path.join(DIST, 'wrangler.toml'), [
    'name = "manaara-drafts"',
    'pages_build_output_dir = "."',
    'compatibility_date = "2026-12-01"',
    'compatibility_flags = ["nodejs_compat"]',
    '',
  ].join('\n'));

  const guardDir = path.join(DIST, 'tools');
  fs.mkdirSync(guardDir, { recursive: true });
  for (const f of ['fence-guard.mjs']) {
    const src = path.join(ROOT, 'tools', f);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(guardDir, f));
  }
  fs.mkdirSync(path.join(DIST, 'data'), { recursive: true });
  const baseline = path.join(ROOT, 'data', 'fence-baseline.json');
  if (fs.existsSync(baseline)) fs.copyFileSync(baseline, path.join(DIST, 'data', 'fence-baseline.json'));
}
/* ---------- heading guard ----------
   A page whose headings are numbered 1..N reads as a sequence, and a reader who
   is following it counts nothing: a missing 5 or a second 4 is invisible until
   someone scrolls back. It has already cost two patches in one stretch, so the
   build counts for us. Only headings that open with a small number followed by
   a separator count as sequence numbers; a heading that opens with a year
   ("## 1857: ...", "## 1707-1857") is a date, not a position, and is left
   alone. A page with no numbered headings is not this guard's business.
   The baseline holds the pages that were already out of sequence when the guard
   went in; they come off it when they are fixed, and a page not in it that
   breaks the run fails the build. Rebuild with `node build.mjs --write-heading-baseline`. */
const HEADING_BASELINE_FILE = 'docs/heading-baseline.json';
{
  const SEQ = /^\s*(\d{1,2})\s*(?:[.)\u2013\u2014:-]|$)/;
  const numbered = [];
  for (const p of pages) {
    const nums = [];
    for (const line of String(p.body || '').split('\n')) {
      const m = /^##\s+(.*)$/.exec(line);
      if (!m) continue;
      const s = SEQ.exec(m[1]);
      if (s) nums.push(Number(s[1]));
    }
    if (nums.length) numbered.push([p, nums]);
  }
  const key = (p) => `${p.section || ''}/${p.slug}`;
  const broken = numbered.filter(([, nums]) => nums.join(',') !== nums.map((_, i) => i + 1).join(','));
  const current = Object.fromEntries(broken.map(([p, nums]) => [key(p), nums.join(',')]));
  if (process.argv.includes('--write-heading-baseline')) {
    fs.mkdirSync('docs', { recursive: true });
    fs.writeFileSync(HEADING_BASELINE_FILE, JSON.stringify(current, null, 1) + '\n');
    console.log(`headings: baseline written, ${numbered.length} page(s) number their headings, ${broken.length} out of sequence`);
  } else if (!process.env.SKIP_GUARD) {
    let baseline = {};
    if (fs.existsSync(HEADING_BASELINE_FILE)) baseline = JSON.parse(fs.readFileSync(HEADING_BASELINE_FILE, 'utf8'));
    const held = broken.filter(([p]) => baseline[key(p)] !== undefined);
    const fresh = broken.filter(([p]) => baseline[key(p)] === undefined);
    console.log(`headings: ${numbered.length} page(s) number their headings, ${broken.length - held.length} out of sequence, ${held.length} in the baseline`);
    for (const [p, nums] of fresh.slice(0, 20)) console.log(`  - headings do not run 1..N: ${key(p)} (${nums.join(',')})`);
    if (fresh.length) {
      console.error(`\nFAIL: ${fresh.length} page(s) number their headings and the numbers do not run from 1 with no gap and no repeat.`);
      throw new Error(`${fresh.length} page(s) with headings out of sequence`);
    }
  }
}
/* ---------- report guard ----------
   A page that attributes a claim to a report, a news story, a survey or a census
   says something a reader can go and check. If it names no report, the reader
   finds nothing to check, and the claim sits there looking sourced because it
   says "reports say". Three pages were found that way on 2026-12-29; behind two
   of them the numbers were wrong too, and the missing name was the smaller half
   of the fault. So: a page that attributes a claim to a report has to name it.
   The baseline holds the pages that already did this before the guard existed.
   They are cleaned as they are touched, not in a sweep; a page not in the
   baseline that attributes a claim to a report without naming one fails the
   build. Rebuild the baseline with `node build.mjs --write-report-baseline` in
   the same commit as a deliberate new entry.

   A baseline value is either `silent` (the page does attribute a claim to a
   report and has not named it yet: real outstanding work) or `wordsense: ...`
   followed by the word and the sense that fired the rule, for a page where the
   word is doing another job — മാധ്യമം for the media in general or for an
   intermediary, ഏജൻസി for a recruitment agency, സർവേ for a survey nobody has
   done, റിപ്പോർട്ട് ചെയ്യുക the verb. Those pages are not work; they are the
   rule's false positives, and each one says which word and which sense so the
   list can be audited without opening the page. Narrowing the rule to drop
   them would also stop it catching a page that attributes a real claim to "the
   media" without naming the outlet, so they are labelled instead. */
const REPORT_BASELINE_FILE = 'docs/report-baseline.json';
{
  /* A claim attributed to someone outside the page. Kitabs, scholars and hadith
     are not this guard's business; reports, news, surveys and official figures
     are, because those are what a reader expects to be able to open. */
  /* Two lessons in one line. Stems, not words: റിപ്പോർട്ട് / റിപ്പോർട്ടുകൾ /
     റിപ്പോർട്ടിൽ are one thing, and a rule that knows only the nominative singular
     reads the others as absence - the mistake made four times on 2026-12-29 with
     citation shapes. And a word is not a sense: in this site റിപ്പോർട്ട് is mostly
     a hadith narration, not a news report, so a bare റിപ്പോർട്ട് would flag every
     hadith page on the site. What marks a claim about the world outside is a media
     or official word, or a report tied to a year. */
  const ATTRIB = /(സർവേ|സെൻസസ്|ഏജൻസി|അധികൃത|മാധ്യമ|പത്ര(?:ത്തിൽ|\s*റിപ്പോർട്ട)|(?:19|20)\d{2}[^\n]{0,40}(?:റിപ്പോർട്ട|വാർത്ത)|(?:റിപ്പോർട്ട|വാർത്ത)[^\n]{0,40}(?:19|20)\d{2})/;
  /* What counts as naming one: a line in the refs that carries a way to find
     the thing. A URL, a quoted title, a year, or an issue marker, on a line that
     is not scripture or a bare statute. The first version of this test looked
     for a short list of words anywhere in the refs, and got both directions
     wrong on the same day: it read a Malayalam citation (magazine, issue, year,
     dated article) as unnamed, and it read a page as named merely because the
     word പത്ര appeared somewhere in its sources. Ask the refs line what it
     gives a reader, not what words it contains. */
  const SCRIPTURE = /^\s*[-*•]?\s*(?:ഖുർആൻ|ബുഖാരി|മുസ്‌ലിം|അബൂ ദാവൂദ്|തിർമിദി|നസാഈ|ഇബ്നു മാജ|ഭരണഘടന|അനുച്ഛേദം|ഹദീസ്)/;
  const STATUTE = /(?:നിയമം|ചട്ടങ്ങൾ|ആക്ട്|റൂൾസ്)\s*,?\s*(?:18|19|20)\d{2}/;
  const CITES = /(?:https?:\/\/|["“”«»]|(?:18|19|20)\d{2}|ലക്കം|ഇഷ്യൂ|അധ്യായം|വോളിയം|ഭാഗം\s*\d)/;
  const namesOne = (refs) => refs.split('\n').some((line) => {
    const l = line.trim();
    if (!l) return false;
    if (SCRIPTURE.test(l) || STATUTE.test(l)) return false;
    return CITES.test(l);
  });
  const key = (p) => `${p.section || 'pages'}/${p.srcFile}`;
  /* Only the page's source material counts, never its prose: a page whose body
     says "reports say" and whose refs are empty has not named a report just by
     using the word in a sentence. */
  const refsOf = (p) => {
    const b = p.body || '';
    const fences = (b.match(/:::refs[\s\S]*?:::/g) || []).join('\n');
    const m = b.match(/\n#{1,6}\s*[^\n]*(?:ഉറവിട|അവലംബ|സ്രോതസ്സ|ഗ്രന്ഥസൂചി|റഫറൻസ്)[^\n]*\n([\s\S]*)$/);
    return [(p.sources || []).join('\n'), fences, m ? m[1] : ''].join('\n');
  };
  const live = pages.filter((p) => !REDIRECT_SET.has(`${p.section || ''}/${p.slug}`));
  const attributing = live.filter((p) => ATTRIB.test(p.body || ''));
  const named = attributing.filter((p) => namesOne(refsOf(p)));
  const isWordsense = (v) => typeof v === 'string' && v.startsWith('wordsense');
  const kindOf = (baseline, k) => (baseline[k] === undefined ? 'new' : isWordsense(baseline[k]) ? 'wordsense' : 'silent');
  if (process.argv.includes('--write-report-baseline')) {
    fs.mkdirSync('docs', { recursive: true });
    let prev = {};
    if (fs.existsSync(REPORT_BASELINE_FILE)) prev = JSON.parse(fs.readFileSync(REPORT_BASELINE_FILE, 'utf8'));
    /* Only the unnamed pages are exempt, so only they go in the file. A named
       page needs no exemption and would sit in the list looking like work. */
    const next = {};
    for (const p of attributing) {
      if (namesOne(refsOf(p))) continue;
      next[key(p)] = isWordsense(prev[key(p)]) ? prev[key(p)] : 'silent';
    }
    fs.writeFileSync(REPORT_BASELINE_FILE, JSON.stringify(next, null, 1) + '\n');
    console.log(`reports: baseline written, ${attributing.length} page(s) attribute a claim to a report, ${named.length} name one, ${Object.keys(next).length} exempt`);
  } else if (!process.env.SKIP_GUARD) {
    let baseline = {};
    if (fs.existsSync(REPORT_BASELINE_FILE)) baseline = JSON.parse(fs.readFileSync(REPORT_BASELINE_FILE, 'utf8'));
    const unnamed = attributing.filter((p) => !namesOne(refsOf(p)));
    const silentLeft = unnamed.filter((p) => kindOf(baseline, key(p)) === 'silent');
    const wordsense = unnamed.filter((p) => kindOf(baseline, key(p)) === 'wordsense');
    console.log(`reports: ${attributing.length} page(s) attribute a claim to a report, ${named.length} name one, ${silentLeft.length} unnamed in the baseline, ${wordsense.length} word-sense`);
    const fresh = unnamed.filter((p) => kindOf(baseline, key(p)) === 'new');
    for (const p of fresh.slice(0, 40)) console.log(`  - new claim with no report named: ${key(p)}`);
    if (fresh.length) {
      console.error(`\nFAIL: ${fresh.length} page(s) attribute a claim to a report and name none, and none of them are in the baseline.`);
      throw new Error(`${fresh.length} page(s) attribute a claim to a report without naming it`);
    }
  }
}
/* a page this build did not write is a page that no longer exists: a renamed
   slug, a deleted duplicate, a section that moved. Leaving it in dist serves
   an orphan and lies to QA, so it goes. */
function pruneStale(dir = DIST, rel = '') {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = `${rel}${e.name}`;
    if (e.isDirectory()) {
      if (e.name === 'assets') continue;
      pruneStale(path.join(dir, e.name), `${r}/`);
      try { if (!fs.readdirSync(path.join(dir, e.name)).length) fs.rmdirSync(path.join(dir, e.name)); } catch (err) {}
    } else if (e.name === 'index.html' && !WRITTEN.has(r)) {
      fs.unlinkSync(path.join(dir, e.name));
    }
  }
}
pruneStale();
fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'docs', 'em-dash-fixed.txt'), EMDASH_LOG.join('\n') + '\n');
/* a link written as "slug/" inside a page points at that page's own folder.
   If the target is a page one level up, that is where the reader meant to go,
   so the link is corrected here rather than left broken. */
function repairLinks() {
  for (const rel of [...WRITTEN]) {
    if (!rel.endsWith('index.html')) continue;
    const dir = rel.slice(0, -'index.html'.length);
    const up = dir.replace(/[^/]+\/$/, '');
    const full = path.join(DIST, rel);
    let html;
    try { html = fs.readFileSync(full, 'utf8'); } catch (e) { continue; }
    const fixed = html.replace(/href="([a-z0-9-]+)\//g, (m, slug) => {
      if (WRITTEN.has(`${dir}${slug}/index.html`)) return m;
      return WRITTEN.has(`${up}${slug}/index.html`) ? `href="../${slug}/` : m;
    });
    if (fixed !== html) fs.writeFileSync(full, fixed);
  }
}
repairLinks();


/* ---------- no website names anywhere ----------
   A page may name a kitab, an author or a classical scholar. It may not name a
   portal, blog or channel, however useful the link was. This fails the build. */
const PORTALS = ['islamqa', 'dorar', 'binbaz', 'alukah', 'sunnah.com', 'sultan.org', 'quranenc',
  'islamweb', 'fatwa-online', 'islamway', 'albayan', 'almeshkat', 'hadith.islam', 'shamela',
  'islamport', 'rasoulallah', 'kalemasunnah', 'islamhouse', 'archive.org', 'youtube.com',
  'facebook.com', 'twitter.com', 'x.com', 'wikipedia'];
/* Two sibling projects of the same institute are named on purpose: the women's
   course (സിദ്ര) and the kids' course (റുമ്മാൻ), both Rushd sites. Their domains
   are allowed where the build links them, and only there. Everything else in
   PORTALS stays forbidden. */
const ALLOWED_HOSTS = ['sidra-women.pages.dev', 'rumman-kids.pages.dev'];
/* The same portals spelled in Malayalam. A desk that transliterates the site
   name instead of pasting its URL would otherwise walk straight through a
   Latin-only check. Kitab names that resemble a portal (ദുറർ അസ്സുന്നിയ്യ)
   and scholars (ഇബ്നു ബാസ്) are deliberately absent from this list. */
const PORTALS_ML = ['ഇസ്ലാം ക്വ', 'ഇസ്ലാംവെബ്', 'ഇസ്ലാം ഹൗസ്', 'ഫത്‌വ ഓൺലൈൻ', 'വിക്കിപീഡിയ',
  'യൂട്യൂബ്', 'ഫേസ്ബുക്ക്', 'ട്വിറ്റർ', 'സുന്നഹ്.കോം'];
const stripZw = (s) => s.replace(/[\u200c\u200d]/g, '');
const portalHits = new Map();
/* What the guard looked at, not only what it found. A silent rule and a clean
   tree read the same in a build log; this line tells them apart. */
const guardCounts = { pages: 0, names: 0, addresses: 0 };
const SKIP_GUARD = !!process.env.SKIP_GUARD;

/* ---------- the citation guard prints its count, then fails ---------- */
if (!SKIP_GUARD) console.log(`titles: ${STRIPPED_TITLES.length} page(s) repeated their own title as the first line, stripped`);
if (!SKIP_GUARD) console.log(`citations: ${BAD_CITATIONS.length} line(s) that would render as literal text instead of a verse or a hadith`);
if (BAD_CITATIONS.length) throw new Error(`${BAD_CITATIONS.length} citation line(s) render as literal text:\n  ` + BAD_CITATIONS.slice(0, 40).join('\n  '));

(function scanPortals(dir = DIST, rel = '') {
  if (SKIP_GUARD) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) { scanPortals(full, r); continue; }
    if (!e.name.endsWith('.html')) continue;
    let raw = fs.readFileSync(full, 'utf8');
    raw = raw.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
    const text = raw.replace(/<[^>]*>/g, ' ').replace(/&[a-z]+;/gi, ' ').toLowerCase();
    const scanned = ALLOWED_HOSTS.reduce((acc, h) => acc.split(h).join(' '), text);
    const found = [...PORTALS, ...PORTALS_ML].filter((p) => stripZw(scanned).includes(stripZw(p)));
    /* A bare address in visible text is the same fault as a portal name: the
       reader is handed a website where a kitab, a scholar or a labelled link
       belongs. Collected here and made to fail below; before this the list was
       collected and then dropped, so 165 pages carried api.alquran.cloud and
       the guard beside them stayed green. */
    const TLD = /\.(?:com|org|net|sa|ae|cloud|io|dev|co|in|info|edu|me|app|site|xyz|tv)$/;
    const domains = [...new Set(scanned.split(/[^a-z0-9.-]+/).filter((t) => t.includes('.') && TLD.test(t)))].slice(0, 8);
    guardCounts.pages += 1;
    guardCounts.names += found.length;
    guardCounts.addresses += domains.length;
    if (found.length || domains.length) portalHits.set(r, [...found, ...domains.map((d) => 'address:' + d)]);
  }
})();
if (SKIP_GUARD) console.log('guard skipped (SKIP_GUARD=1)');
/* Written on every build, empty when there are no hits: a stale file reads as
   hits on a clean build, or as a clean build that still has hits. */
try {
  fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'docs', 'guard-hits.txt'),
    [...portalHits].sort((a, b) => a[0].localeCompare(b[0])).map(([r, f]) => `${r}\t${f.join(', ')}`).join('\n') + (portalHits.size ? '\n' : ''));
} catch (e) {}
if (!SKIP_GUARD) console.log(`guard: scanned ${guardCounts.pages} pages, ${guardCounts.names} website name(s), ${guardCounts.addresses} bare address(es)`);
if (portalHits.size) {
  console.error(`\nFAIL: ${portalHits.size} page(s) name a website. Kitab, author or scholar only, or a link with a Malayalam label.`);
  for (const [r, f] of [...portalHits].slice(0, 40)) console.error('  -', r, '→', f.join(', '));
  /* It has to stop the build, not just say so. This used to throw only when
     PORTALS_STRICT was set, so a plain `node build.mjs` printed FAIL and then
     went on to report a successful build, which is how a guard sits green beside
     165 pages carrying a website address. SKIP_GUARD is the only way past it. */
  throw new Error(`${portalHits.size} page(s) name a website or carry a bare address`);
}
/* ---------- empty-block guard ---------- */
/* A :::refs fence or a faq array that renders to nothing is the same silent fault
   as a rule that cannot fail: the page looks finished and the sources are gone.
   This walks the pages that carry either one and fails when the output has no
   text for it. Empty placeholders (faq: []) are not faults and are not counted. */
const emptyBlocks = new Map();
const emptyCounts = { checked: 0, refs: 0, faq: 0 };
(function scanEmptyBlocks() {
  if (SKIP_GUARD) return;
  for (const p of pages) {
    const rel = p.section ? `${p.section}/${p.slug}/index.html` : `${p.slug}/index.html`;
    const file = path.join(DIST, rel);
    if (!fs.existsSync(file)) continue;
    if (REDIRECT_SET.has(`${p.section || ''}/${p.slug}`)) continue; /* a redirect stub renders no article */
    const wantsFaq = Array.isArray(p.faq) && p.faq.length > 0;
    const wantsRefs = /(^|\n):::refs\b/.test(p.body || '');
    if (!wantsFaq && !wantsRefs) continue;
    emptyCounts.checked += 1;
    const hits = [];
    const html = fs.readFileSync(file, 'utf8');
    if (wantsFaq) {
      emptyCounts.faq += 1;
      if (!/class="faq"/.test(html)) hits.push('faq produced nothing');
    }
    if (wantsRefs) {
      emptyCounts.refs += 1;
      const m = html.match(/<section class="refs">([\s\S]*?)<\/section>/);
      const text = m ? m[1].replace(/<[^>]*>/g, ' ').replace(/ഉറവിടങ്ങൾ/g, ' ').replace(/\s+/g, ' ').trim() : '';
      if (!text) hits.push('refs produced nothing');
    }
    if (hits.length) emptyBlocks.set(rel, hits);
  }
})();
if (!SKIP_GUARD) console.log(`blocks: checked ${emptyCounts.checked} pages with sources or a faq, ${emptyCounts.refs} refs block(s), ${emptyCounts.faq} faq block(s), ${emptyBlocks.size} empty`);
if (emptyBlocks.size) {
  console.error(`\nFAIL: ${emptyBlocks.size} page(s) carry a block that produced nothing.`);
  for (const [r, f] of [...emptyBlocks].slice(0, 40)) console.error('  -', r, '→', f.join(', '));
  throw new Error(`${emptyBlocks.size} page(s) carry a sources or faq block that rendered empty`);
}
/* ---------- citations guard ---------- */
/* A page carrying sources has to carry a :::refs fence, and the fence is counted
   in the blocks line above. Sources count in either shape: the sources array, or
   the flattened "- Author" keys that an older conversion left behind in the four
   first aqeeda pages. Reading only the array let those four pass while their
   citations were invisible. */
const sourcesOf = (p) => (Array.isArray(p.sources) ? p.sources : []);
const flatSourcesOf = (p) => Object.keys(p).filter((k) => k.startsWith('- ') && k !== '- q');
const notRedirect = (p) => !REDIRECT_SET.has(`${p.section || ''}/${p.slug}`);
const withSources = pages.filter((p) => notRedirect(p) && sourcesOf(p).length > 0);
const missingRefs = withSources.filter((p) => !/(^|\n):::refs\b/.test(p.body || ''));
if (!SKIP_GUARD) console.log(`refs: checked ${withSources.length} page(s) with sources in frontmatter, ${missingRefs.length} without a refs block`);
/* The same fault in the other shape: an older conversion left sources as
   flattened "- Author" keys instead of a sources array. All 89 pages that had
   them were repaired and their keys converted, so this now holds the line
   against a patch that ships the old shape again. */
const flatNoRefs = pages.filter((p) => notRedirect(p) && flatSourcesOf(p).length > 0 && !/(^|\n):::refs\b/.test(p.body || ''));
if (!SKIP_GUARD) console.log(`refs: ${flatNoRefs.length} page(s) with flattened source keys and no refs block`);
if (flatNoRefs.length) {
  console.error(`\nFAIL: ${flatNoRefs.length} page(s) carry flattened source keys and no :::refs block.`);
  for (const p of flatNoRefs.slice(0, 40)) console.error('  -', `${p.section || ''}/${p.slug}`);
  throw new Error(`${flatNoRefs.length} page(s) carry flattened sources that nothing renders`);
}
/* The third shape of the same fault: the sources written as an italic line in the
   body ("*ഉറവിടം: ...*"), which the renderer drops, so the page cites and shows
   nothing. 83 pages did this; all of them are repaired, so it is fatal like the
   other two. */
const ITALIC_SOURCE = /(^|\n)[ \t]*\*+[^*\n]*ഉറവിട/;
const italicNoRefs = pages.filter((p) => notRedirect(p) && ITALIC_SOURCE.test(p.body || '') && !/(^|\n):::refs\b/.test(p.body || ''));
if (!SKIP_GUARD) console.log(`refs: ${italicNoRefs.length} page(s) carry an italic source line and no refs block`);
if (italicNoRefs.length) {
  console.error(`\nFAIL: ${italicNoRefs.length} page(s) carry an italic source line and no :::refs block, so the citations never reach the page.`);
  for (const p of italicNoRefs.slice(0, 40)) console.error('  -', `${p.section || ''}/${p.slug}`);
  throw new Error(`${italicNoRefs.length} page(s) carry italic sources that nothing renders`);
}

/* ---------- a page that cites nothing cannot ship, whoever approved it ----------
   The check above only failed a page that carried approvedBy, so a page
   approved before the review gate could lose its sources and still build. On
   2026-12-30 the tarikh final15 update rebuilt khalid-ibn-al-walid from an
   older copy, turned its :::refs fence into a plain "ഉറവിടം:" line and dropped
   the sources array, and the page went live citing nothing. The class is closed
   by a named baseline: a page that cites nothing is a fault unless
   data/citation-baseline.json names it, and that file moves only in a
   hand-written commit that says which page and why. */
const CITE_SOURCES_HEADING = /(^|\n)#{1,6}[ \t]*(ഉറവിടങ്ങൾ|അവലംബം|സ്രോതസ്സുകൾ)[ \t]*\r?\n/;
const citesNothing = (p) => !/(^|\n):::refs\b/.test(p.body || '')
  && !CITE_SOURCES_HEADING.test(p.body || '')
  && sourcesOf(p).length === 0
  && flatSourcesOf(p).length === 0;
{
  const citeBaselinePath = path.join(ROOT, 'data/citation-baseline.json');
  const citeBaseline = fs.existsSync(citeBaselinePath)
    ? (JSON.parse(fs.readFileSync(citeBaselinePath, 'utf8')).pages || [])
    : [];
  const citeKnown = new Set(citeBaseline);
  const citeEmpty = pages.filter((p) => p.kind === 'article' && notRedirect(p) && p.section !== 'arabi' && citesNothing(p))
    .map((p) => `${p.section}/${p.slug}`);
  const citeFresh = citeEmpty.filter((k) => !citeKnown.has(k));
  const citeStale = citeBaseline.filter((k) => !citeEmpty.includes(k));
  if (!SKIP_GUARD) console.log(`citations: ${citeEmpty.length} page(s) cite nothing, ${citeKnown.size} named in data/citation-baseline.json, ${citeStale.length} baseline row(s) now stale`);
  if (citeFresh.length) {
    console.error(`\nFAIL: ${citeFresh.length} page(s) cite nothing and data/citation-baseline.json does not name them.`);
    for (const k of citeFresh.slice(0, 40)) console.error('  -', k);
    throw new Error(`${citeFresh.length} page(s) cite nothing: give the page its sources back, or name it in data/citation-baseline.json with a reason`);
  }
}

/* ---------- no em dashes, and no en dashes but a verse range ----------
   He asked for this in his own words on 2026-12-31: an em dash reads as
   machine-written, and that will not stop being true. There is no baseline and
   no warning: a page that carries one does not build. The one exemption is a
   citation range, "24:30-31", where the dash is the range and a comma would
   misstate the reference. */
{
  const EM = '\u2014', EN = '\u2013';
  const VERSE_RANGE = /\d+:\d+\u2013\d+/g;
  const offenders = [];
  for (const p of pages) {
    if (p.kind !== 'article') continue;
    if (REDIRECT_SET.has(`${p.section || ''}/${p.slug}`)) continue;
    /* the raw file, not the parsed page: the build already rewrites an em dash
       to a comma on the way out, so a check on the parsed body would never see
       a new one arrive in the source and the habit would come back unseen. */
    let text;
    try { text = fs.readFileSync(p.file, 'utf-8'); } catch { text = [p.title, p.body].filter((x) => typeof x === 'string').join('\n'); }
    const em = (text.match(new RegExp(EM, 'g')) || []).length;
    const en = (text.replace(VERSE_RANGE, '').match(new RegExp(EN, 'g')) || []).length;
    if (em || en) offenders.push({ key: `${p.section}/${p.slug}`, em, en });
  }
  if (!SKIP_GUARD) console.log(`dashes: ${offenders.length} page(s) carry an em dash or an en dash outside a verse range`);
  if (offenders.length) {
    console.error(`\nFAIL: ${offenders.length} page(s) carry an em dash or an en dash. A comma, a full stop or a colon, chosen per sentence.`);
    for (const o of offenders.slice(0, 40)) console.error(`  - ${o.key} em=${o.em} en=${o.en}`);
    throw new Error(`${offenders.length} page(s) carry an em dash or an en dash`);
  }
}
/* ---------- related-card line: a card that goes dark ----------
   A related slug the tree does not carry is filtered out of the card list in
   silence, so a page can look finished with one of its cards missing. This line
   makes the count visible on every build without failing it: a dark card is a
   small fault, and a build that stopped for one would block a page for a reason
   nobody would guess. It also counts cards pointing into another section, which
   render and link correctly but are usually not what the desk meant. */
const relatedPages = pages.filter((p) => notRedirect(p) && Array.isArray(p.related) && p.related.length);
const danglingRelated = [];
const crossRelated = [];
for (const p of relatedPages) {
  for (const s of p.related) {
    const hit = bySlug.get(s);
    if (!hit) danglingRelated.push(`${p.section}/${p.slug} → ${s}`);
    else if (hit.section !== p.section) crossRelated.push(`${p.section}/${p.slug} → ${hit.section}/${hit.slug}`);
  }
}
if (!SKIP_GUARD) console.log(`related: checked ${relatedPages.length} page(s) with related cards, ${danglingRelated.length} dangling slug(s), ${crossRelated.length} into another section (normal on this site, not a fault)`);
if (!SKIP_GUARD) for (const d of danglingRelated) console.log(`  - dangling related: ${d}`);
const shadowed = pages.filter((p) => REDIRECT_SET.has(`${p.section || ''}/${p.slug}`));
if (!SKIP_GUARD) console.log(`redirects: ${shadowed.length} page(s) in the tree the output never serves, their URL is a redirect`);
/* a page's URL comes from its slug, never its folder or filename, so a slug that
   names a different section puts the page somewhere its author never meant.
   Visible, not fatal: printed with the page so it can be fixed at source. */
{
  const misplaced = pages.filter((p) => p.slug && p.slug.includes('/') && p.slug.split('/')[0] !== p.section);
  const renamed = pages.filter((p) => p.slug && p.srcFile && p.slug !== p.srcFile.replace(/\.md$/, ''));
  if (!SKIP_GUARD) {
    console.log(`placement: ${misplaced.length} page(s) whose slug names a section other than their folder, ${renamed.length} page(s) whose slug differs from their filename`);
    for (const p of misplaced) console.log(`  - misplaced: ${p.section || 'pages'}/${p.srcFile} serves at /${p.slug}/`);
    for (const p of renamed) console.log(`  - renamed: ${p.section || 'pages'}/${p.srcFile} serves at /${p.slug}/`);
  }
}
if (!SKIP_GUARD) for (const p of shadowed) console.log(`  - shadowed: ${p.section || ''}/${p.slug}`);

/* ---------- hand-written sources heading guard ---------- */
/* A "## ഉറവിടങ്ങൾ" heading with a list under it is a legitimate house style and
   renders, so the heading itself is not a fault. What is a fault is the heading
   with nothing under it: the list was unsupported markdown, or a later edit
   emptied it, and the page looks like it cites while showing nothing. Checked on
   the rendered page, the same way the empty-block guard checks a fence. */
const SOURCES_HEADING = /(^|\n)#{2,3}[ \t]*ഉറവിടങ്ങൾ[ \t]*(\n|$)/;
const headingPages = pages.filter((p) => notRedirect(p) && SOURCES_HEADING.test(p.body || ''));
const emptyHeading = [];
if (!SKIP_GUARD) {
  for (const p of headingPages) {
    const rel = p.section ? `${p.section}/${p.slug}/index.html` : `${p.slug}/index.html`;
    const file = path.join(DIST, rel);
    if (!fs.existsSync(file)) continue;
    const html = fs.readFileSync(file, 'utf8');
    const hm = html.match(/<h[23][^>]*>[^<]*ഉറവിടങ്ങൾ[^<]*<\/h[23]>/);
    let text = '';
    if (hm) {
      /* Only a list or a paragraph directly under the heading counts as sources.
         The next-read box and the footer that follow the article are not sources,
         and reading past the heading into them is how an emptied list passed. */
      const after = html.slice(hm.index + hm[0].length);
      const block = after.match(/^\s*<(ol|ul|p)\b[\s\S]*?<\/\1>/);
      if (block) text = block[0].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    if (!text) emptyHeading.push(`${p.section || ''}/${p.slug}`);
  }
  console.log(`refs: ${headingPages.length} page(s) with a hand-written sources heading, ${emptyHeading.length} with nothing under it`);
}
if (emptyHeading.length) {
  console.error(`\nFAIL: ${emptyHeading.length} page(s) carry a sources heading with nothing rendered under it.`);
  for (const r of emptyHeading.slice(0, 40)) console.error('  -', r);
  throw new Error(`${emptyHeading.length} page(s) carry an empty sources heading`);
}
if (missingRefs.length) {
  console.error(`\nFAIL: ${missingRefs.length} page(s) carry sources in frontmatter and no :::refs block, so the citations never reach the page.`);
  for (const p of missingRefs.slice(0, 40)) console.error('  -', `${p.section || ''}/${p.slug}`);
  throw new Error(`${missingRefs.length} page(s) carry sources that nothing renders`);
}

/* ---------- refs guard: a verse a page cites must be on the page ---------- */
/* Every source-level version of this check has been wrong: a reference-only
   :::ayah fence fills itself in from the data, a plain Arabic quote is a verse
   shown in the old convention, and a doubled ">" quote is the same thing again.
   The built page cannot lie about whether the Arabic is there, so this reads
   dist/ and asks one question per cited verse: can the reader see it? Pages
   already failing are listed in data/refs-baseline.json, so the class cannot
   grow and shrinks as pages are fixed. */
function refsGuard() {
  const baselinePath = path.join(ROOT, 'data', 'refs-baseline.json');
  let baseline = {};
  try { baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf-8')); } catch { baseline = {}; }
  const qData = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'quran-full.json'), 'utf-8'));
  const ar = new Map();
  for (const a of qData.ayahs) ar.set(`${a.s}:${a.a}`, a.ar || '');
  const normAr = (s) => s
    .replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640\u200c\u200d]/g, '')
    .replace(/[\u0622\u0623\u0625\u0627\u0671]/g, '\u0627')
    .replace(/\u0649/g, '\u064a').replace(/\u06a9/g, '\u0643').replace(/\u06cc/g, '\u064a')
    .replace(/[^\u0600-\u06ff ]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const words = (s) => normAr(s).split(' ').filter(Boolean);
  const partial = [];                      // [rel, range, verses shown, verses in range]
  const verses = [];                       // [slug, rel, cited verses]
  for (const p of pages.filter(notRedirect)) {
    const m = String(p.body || '').match(/:::refs\n([\s\S]*?)\n:::/);
    if (!m) continue;
    const cited = new Set(), ranges = [];
    for (const line of m[1].split('\n')) {
      if (!line.startsWith('- ')) continue;
      const lineQuran = /ഖുർആൻ/.test(line);
      for (const mm of line.matchAll(/(\d{1,3})\s*:\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?/g)) {
        const s = +mm[1], a = +mm[2];
        const head = line.slice(0, mm.index).slice(-32);
        if (!lineQuran && !/\d$/.test(head.trim()) && !/(അൽ|അൻ|അശ്|അസ്|ആലു)/.test(head)) continue;
        cited.add(`${s}:${a}`);
        if (mm[3]) { const hi = +mm[3]; ranges.push([s, a, hi]); for (let x = a + 1; x <= hi; x++) cited.add(`${s}:${x}`); }
      }
    }
    verses.push([p.slug, p.section ? `${p.section}/${p.slug}` : p.slug, cited, ranges]);
  }
  const violations = [];
  for (const [slug, rel, cited, ranges] of verses) {
    const file = path.join(DIST, rel, 'index.html');
    if (!fs.existsSync(file)) continue;
    const html = fs.readFileSync(file, 'utf-8')
      .replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
    const text = words(html.replace(/<[^>]*>/g, ' ')).join(' ');
    const shown = new Set();
    for (const key of cited) {
      const a = ar.get(key);
      if (!a) continue;
      const w = words(a);
      const n = Math.min(4, w.length);
      let ok = false;
      for (let i = 0; i + n <= w.length; i++) {
        const run = w.slice(i, i + n).join(' ');
        // A short verse (four words or fewer) is the whole verse, so the
        // fifteen-character floor would make it unmatchable: 88:22 is three
        // words. The floor drops to eight for those.
        // the floor is measured on the run as written, spaces included: a short
        // verse's four words can fall under fifteen characters once the spaces
        // are stripped, and the page was then reported as not showing a verse it
        // does show (112:4, 53:4 were both counted this way)
        // A verse of one or two words is the whole verse - 103:1 is one word,
        // 90:13 is two - so the floor has to fall to the length of a word or the
        // page can never show it. Three characters is enough to be that word.
        const floor = w.length <= 2 ? 3 : w.length <= 4 ? 8 : 15;
        if (run.length >= floor && text.includes(run)) { ok = true; break; }
      }
      if (ok) shown.add(key);
    }
    // a cited range is satisfied when the page shows any verse inside it
    const covered = new Set();
    for (const [s, lo, hi] of ranges) {
      let any = false;
      for (let x = lo; x <= hi; x++) if (shown.has(`${s}:${x}`)) any = true;
      if (any) for (let x = lo; x <= hi; x++) covered.add(`${s}:${x}`);
    }
    /* A range the page shows part of is not a fault - the citation is satisfied
       by any verse in it - but it is a thing a reader should decide on: does the
       claim need the whole range or only the part the page prints? Listed, never
       failed, so the desks can work it page by page. */
    for (const [s, lo, hi] of ranges) {
      const total = hi - lo + 1;
      const members = [];
      for (let x = lo; x <= hi; x++) members.push(x);
      /* Count a verse in the range as shown only when a run of its words that no
         other verse in the range shares is on the page. Adjacent verses repeat
         each other ("من بعد وصية يوصي بها" opens both 4:11 and 4:12), and a plain
         run match credits the second verse to the first one's text, which would
         hide exactly the case this list exists to show. */
      const shownDistinct = (x) => {
        const a = ar.get(`${s}:${x}`);
        if (!a) return false;
        const ws = words(a);
        const n = ws.length >= 6 ? 4 : Math.max(2, ws.length - 1);
        const mine = new Set();
        for (let i = 0; i + n <= ws.length; i++) mine.add(ws.slice(i, i + n).join(' '));
        const theirs = new Set();
        for (const y of members) {
          if (y === x) continue;
          const b = ar.get(`${s}:${y}`);
          if (!b) continue;
          const wy = words(b);
          for (let i = 0; i + n <= wy.length; i++) theirs.add(wy.slice(i, i + n).join(' '));
        }
        for (const r of mine) if (!theirs.has(r) && text.includes(r)) return true;
        return false;
      };
      let shownIn = 0;
      for (const x of members) if (shownDistinct(x)) shownIn++;
      if (shownIn > 0 && shownIn < total) partial.push([rel, `${s}:${lo}-${hi}`, shownIn, total]);
    }
    const missing = [...cited].filter((k) => !shown.has(k) && !covered.has(k) && ar.has(k));
    if (missing.length) violations.push([rel, missing]);
  }
  const known = new Set(Object.entries(baseline).flatMap(([rel, list]) => list.map((v) => `${rel} ${v}`)));
  const fresh = violations.flatMap(([rel, list]) => list.filter((v) => !known.has(`${rel} ${v}`)).map((v) => `${rel} ${v}`));
  return { violations, fresh, baselinePath, partial };
}
const refsResult = refsGuard();
if (process.env.REFS_BASELINE_WRITE) {
  const out = {};
  for (const [rel, list] of refsResult.violations) out[rel] = list.sort();
  fs.writeFileSync(refsResult.baselinePath, JSON.stringify(out, null, 1) + '\n');
  console.log(`refs: baseline written, ${refsResult.violations.length} page(s), ${refsResult.violations.reduce((n, [, l]) => n + l.length, 0)} entr(ies) grandfathered`);
}
const refsTotal = refsResult.violations.reduce((n, [, l]) => n + l.length, 0);
/* The count alone reads as debt and is mostly not: a page that argues with a
   verse's content and cites it without pasting it is the rule working. Only a
   verse the page does display, which the matcher still could not see, is a fault.
   Split them here so the number a reader of the log quotes is the fault. */
const refsShownButMissed = [];
const refsParaphrased = [];
for (const [rel, list] of refsResult.violations) {
  const page = pages.find((x) => (x.section ? `${x.section}/${x.slug}` : x.slug) === rel);
  const body = page ? String(page.body || '') : '';
  for (const v of list) {
    const esc = String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const shown = new RegExp(`:::ayah[^\\n]*\\b${esc}\\b`).test(body)
      || new RegExp(`^>\\s*(V:|ഖുർആൻ[^\\n]*)\\b${esc}\\b`, 'm').test(body);
    (shown ? refsShownButMissed : refsParaphrased).push(`${rel} ${v}`);
  }
}
const refsParaphrasePages = new Set(refsParaphrased.map((s) => s.split(' ')[0])).size;
const refsMissedPages = new Set(refsShownButMissed.map((s) => s.split(' ')[0])).size;
if (!SKIP_GUARD) console.log(`refs: ${refsTotal} verse(s) cited but not shown - ${refsParaphrased.length} on ${refsParaphrasePages} page(s) are paraphrases, which is the rule working; ${refsShownButMissed.length} on ${refsMissedPages} page(s) are shown on the page and the matcher missed them, which is the fault; ${refsResult.fresh.length} not in the baseline`);
if (refsShownButMissed.length && !SKIP_GUARD) for (const s of refsShownButMissed.slice(0, 15)) console.log(`  - shown but missed: ${s}`);
/* Review list, not a failure: a citation of the form n:m-k where the page shows
   some of the range and not all of it. The guard counts the citation satisfied,
   which is right; whether the claim needs the whole range is a reading, and a
   person has to make it. */
if (!SKIP_GUARD && refsResult.partial.length) {
  const seen = new Set();
  const list = refsResult.partial.filter(([rel, rng, n, total]) => {
    const k = `${rel} ${rng}`;
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
  console.log(`refs: ${list.length} range citation(s) where the page shows part of the range (review list, not a failure)`);
  for (const [rel, rng, n, total] of list) console.log(`  - ${rel}: ${rng} (shows ${n} of ${total})`);
}
if (refsResult.fresh.length) {
  console.error(`\nFAIL: ${refsResult.fresh.length} cited verse(s) not on the page and not in data/refs-baseline.json.`);
  for (const v of refsResult.fresh.slice(0, 40)) console.error('  -', v);
  throw new Error(`${refsResult.fresh.length} new cited-but-unshown verse(s): show what the page cites, or take the citation out`);
}


/* ---------- working-note guard ---------- */
/* "പരിശോധന:" is how we write a note to ourselves. It reached readers on 28
   pages, because nothing refused it. A body line that opens with the marker
   does not ship; the pages that carried one when the rule was written are in
   data/notes-baseline.json so the class cannot grow. */
const NOTE_MARK = /^പരിശോധന:/m;
const notesBaselinePath = path.join(ROOT, 'data', 'notes-baseline.json');
let notesBaseline = [];
try { notesBaseline = JSON.parse(fs.readFileSync(notesBaselinePath, 'utf-8')); } catch { notesBaseline = []; }
const notePages = pages.filter(notRedirect).filter((p) => NOTE_MARK.test(String(p.body || '')));
const noteFresh = notePages.filter((p) => !notesBaseline.includes(p.section ? `${p.section}/${p.slug}` : p.slug));
if (!SKIP_GUARD) console.log(`notes: ${notePages.length} page(s) still print a working note, ${noteFresh.length} not in the baseline`);
if (noteFresh.length) {
  console.error(`\nFAIL: ${noteFresh.length} page(s) print a working note ("പരിശോധന:") to the reader.`);
  for (const p of noteFresh.slice(0, 40)) console.error('  -', p.section ? `${p.section}/${p.slug}` : p.slug);
  throw new Error(`${noteFresh.length} page(s) print a note written for us, not for a reader`);
}

const emdashPlaces = new Set(EMDASH_LOG.map((l) => l.split('\t')[0]));
const emdashTotal = EMDASH_LOG.reduce((n, l) => n + Number(l.split('\t')[1] || 0), 0);
console.log(`em-dash: ${emdashTotal} dash(es) rewritten in ${emdashPlaces.size} place(s), listed in docs/em-dash-fixed.txt`);
/* a page carrying a pile of them has a rhythm the writer did not choose, so it
   names itself here instead of hiding inside the total. */
const EMDASH_HEAVY = 5;
const heavy = EMDASH_LOG.map((l) => [l.split('\t')[0], Number(l.split('\t')[1] || 0)]).filter(([, n]) => n > EMDASH_HEAVY).sort((a, b) => b[1] - a[1]);
for (const [where, n] of heavy) console.log(`  - heavy: ${where} ${n} dash(es)`);
console.log(`meta: ${TITLE_SUFFIXED.length} title(s) made unique by a suffix, ${DESC_NUMBERED.length} description(s) given a counter`);
for (const t of TITLE_SUFFIXED) console.log(`  - title suffixed: ${t}`);
for (const t of DESC_NUMBERED) console.log(`  - description numbered: ${t}`);
/* ---------- fence guard ---------- */
/* The mechanical faults the nightly sweep used to clean up: a verse shown but not
   listed in the fence, a sources array that disagrees with the fence, an em dash,
   the ligature without its ZWNJ, an empty fence, a duplicated fence, sources with
   no fence, and a fence with no sources. Pages that carry one today are listed
   with their codes in data/fence-baseline.json, so this refuses only a page whose
   fault is new: the class cannot grow, and it shrinks as pages are fixed and their
   entries come out of the baseline. Judgement faults are not here on purpose:
   whether a verse reaches the reader is measured on dist/, not on markdown. */
/* On the review host the held-back pages are the point, so their fence faults
   are shown to the reviewer rather than stopping the review build; the public
   build never sees them at all, and /api/approve refuses to approve a page that
   still fails this check. */
const fenceEntries = pages.filter(notRedirect).filter((p) => !(DRAFT_MODE && p.heldBack)).map((p) => ({ slug: p.slug, file: p.file, body: p.body, sources: p.sources }));
const HELD_FAULTS = DRAFT_MODE ? guardFences(pages.filter((p) => p.heldBack).map((p) => ({ slug: p.slug, file: p.file, body: p.body, sources: p.sources })), path.join(ROOT, 'data/fence-baseline.json')) : [];
if (HELD_FAULTS.length) {
  console.log(`drafts: ${HELD_FAULTS.length} fault(s) on held-back pages, to fix before approving`);
  for (const v of HELD_FAULTS.slice(0, 20)) console.log(`  - ${v.slug} ${v.code}`);
}
const fenceViolations = guardFences(fenceEntries, path.join(ROOT, 'data/fence-baseline.json'));
if (!SKIP_GUARD) console.log(`fences: checked ${fenceEntries.length} page(s), ${fenceViolations.length} fault(s) not in the baseline`);
/* The other half of the ratchet: the rows whose fault is gone. A fixed page
   whose entry stays behind is a page that can regress unnoticed, so the number
   is printed every run and goes down as fixes remove their own rows. The build
   never edits the baseline; a repair takes its row out in the same commit. */
{
  const stale = staleBaseline(fenceEntries, path.join(ROOT, 'data/fence-baseline.json'));
  const stalePages = new Set(stale.map((s) => s.slug)).size;
  if (!SKIP_GUARD) console.log(`fences: ${stale.length} baseline row(s) stale on ${stalePages} page(s) - the fault is gone, the exemption stayed`);
  for (const s of stale.slice(0, 20)) console.log(`  - stale row: ${s.slug} ${s.code}`);
  if (stale.length > 20) console.log(`  - ... and ${stale.length - 20} more stale row(s)`);
}
if (fenceViolations.length) {
  console.error(`\nFAIL: ${fenceViolations.length} fence fault(s) that data/fence-baseline.json does not record.`);
  for (const v of fenceViolations.slice(0, 40)) console.error('  -', v.slug, v.code);
  throw new Error(`${fenceViolations.length} new fence fault(s): fix them, or the page does not ship`);
}

/* ---------- fence regression: a fence that vanished between commits ----------
   The guard above only sees pages that still have a fence, so a page whose whole
   :::refs block was deleted passes it. This compares every page that changed
   since the base commit with itself then, and fails when bullets that were there
   are gone - the fence dropped or left empty behind. See tools/fence-regression.mjs. */
{
  const base = (process.env.FENCE_BASE || '').trim() || 'HEAD~1';
  const reg = checkFenceRegression({
    root: ROOT,
    base,
    exceptionsPath: path.join(ROOT, 'data', 'fence-regression-exceptions.json'),
  });
  if (reg.skipped) {
    if (!SKIP_GUARD) console.log(`fences: regression check did not run - ${reg.skipped}`);
  } else {
    if (!SKIP_GUARD) console.log(`fences: regression check against ${base}, ${reg.changed} changed page(s) with refs, ${reg.failed.length} lost fence(s)`);
    for (const v of reg.violations.slice(0, 40)) {
      console.log(`  - ${v.page} ${v.code}: ${v.before} bullet(s) to ${v.after}` + (v.excepted ? ` (excepted: ${v.excepted})` : '') + (v.note ? ` (${v.note})` : ''));
    }
    if (reg.failed.length) {
      console.error(`\nFAIL: ${reg.failed.length} page(s) lost their refs fence or every bullet in it since ${base}.`);
      for (const v of reg.failed.slice(0, 40)) console.error('  -', v.page, v.code, `${v.before} bullet(s) to ${v.after}`);
      throw new Error(`${reg.failed.length} fence regression(s) since ${base}: a page sourced before a rewrite would read as unsourced after it`);
    }
  }
}

/* ---------- reference provenance ----------
   A reference nobody owns is not a wrong reference, it is an unowned one: it
   arrives with a draft, looks like the rest, and no desk ever saw the page it
   cites. Every refs bullet needs a row saying which brief it came from and
   whether that desk confirmed it. Rows live in data/refs-provenance.json, the
   briefs a desk holds in data/briefs-index.json, and tonight's unowned
   references are grandfathered in data/refs-provenance-baseline.json so the
   class cannot grow. */
const provResult = checkProvenance(
  pages.filter(notRedirect).filter((p) => !(DRAFT_MODE && p.heldBack)).map((p) => ({ slug: p.slug, section: p.section, body: p.body })),
  path.join(ROOT, 'data/refs-provenance.json'),
  path.join(ROOT, 'data/briefs-index.json'),
  path.join(ROOT, 'data/refs-provenance-baseline.json'),
);
if (!SKIP_GUARD) {
  const by = {};
  for (const v of provResult.violations) by[v.code] = (by[v.code] || 0) + 1;
  const parts = ['unowned', 'unseen', 'wrong', 'no-row', 'no-source', 'brief-not-held', 'no-status']
    .filter((c) => by[c]).map((c) => `${by[c]} ${c}`);
  console.log(`provenance: ${provResult.refs} reference(s) on ${provResult.pages} page(s), ${provResult.violations.length} without an owner (${parts.join(', ') || 'none'}) - ${provResult.baselineCount} grandfathered, ${provResult.stale} baseline row(s) now stale`);
}
if (provResult.fresh.length) {
  console.error(`\nFAIL: ${provResult.fresh.length} reference(s) with no owner that the baseline does not record.`);
  for (const v of provResult.fresh.slice(0, 40)) console.error(`  - ${v.key} [${v.code}] ${v.ref.slice(0, 60)}`);
  throw new Error(`${provResult.fresh.length} unowned reference(s): name the brief that carries it, or take the reference out`);
}

/* ---------- output guard: what the reader actually receives ---------- */
/* Three faults that live only in the rendered page: a template placeholder
   left in body text, a fence closer that carried text and silently ate the
   verse under it, and a figure whose translation is not the data file's. The
   third one is what keeps one ayah to one rendering. Baseline: pages already
   known, each with the reason, in data/output-baseline.json. */
{
  const baselinePath = path.join(ROOT, 'data', 'output-baseline.json');
  let outBase = {};
  try { outBase = JSON.parse(fs.readFileSync(baselinePath, 'utf-8')); } catch { outBase = {}; }
  const quranPath = path.join(ROOT, 'data', 'quran-full.json');
  let qData = null;
  try { qData = JSON.parse(fs.readFileSync(quranPath, 'utf-8')); } catch { qData = null; }
  const qMap = new Map();
  if (qData && Array.isArray(qData.ayahs)) for (const a of qData.ayahs) qMap.set(`${a.s}:${a.a}`, a.ml || '');
  const norm = (s) => s.normalize('NFC').replace(/[\s\u200c\u200d.,;:()"'’‘\-–—]+/g, '');
  const figs = [];
  for (const p of pages) {
    const rel = p.section ? `${p.section}/${p.slug}` : p.slug;
    const file = path.join(DIST, rel, 'index.html');
    if (!fs.existsSync(file)) continue;
    const html = fs.readFileSync(file, 'utf-8');
    const body = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
    const found = [];
    if (/\{[^}\n]{1,40}\}/.test(body.replace(/<[^>]+>/g, ' '))) found.push('placeholder-brace');
    if (/:::/.test(body)) found.push('literal-fence-marker');
    if (qMap.size) {
      const FIG = /<figure class="quote">([\s\S]*?)<\/figure>/g;
      let m;
      while ((m = FIG.exec(body))) {
        const cap = /<figcaption>([\s\S]*?)<\/figcaption>/.exec(m[1]);
        if (!cap) continue;
        const ref = cap[1].replace(/<[^>]+>/g, ' ');
        const r = /(\d{1,3})\s*:\s*(\d{1,3})/.exec(ref);
        if (!r) continue;
        const want = qMap.get(`${+r[1]}:${+r[2]}`);
        if (!want) continue;
        const text = m[1].replace(/<figcaption>[\s\S]*?<\/figcaption>/, '').replace(/<[^>]+>/g, ' ')
          .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&[a-z]+;/g, ' ')
          .replace(/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g, '');
        if (!norm(text).includes(norm(want))) found.push(`figure-translation:${+r[1]}:${+r[2]}`);
      }
    }
    const known = new Set(outBase[rel] || []);
    for (const code of found) if (!known.has(code)) figs.push({ rel, code });
  }
  if (figs.length) {
    console.error(`\nFAIL: ${figs.length} output fault(s) that data/output-baseline.json does not record.`);
    for (const f of figs.slice(0, 40)) console.error('  -', f.rel, f.code);
    throw new Error(`${figs.length} new output fault(s): the page would reach a reader like this`);
  }
  console.log(`output: ${pages.length} page(s) checked for placeholders, stray fence markers and figure translations, 0 fault(s) not in the baseline`);
}
/* Hand-written apps that are not content pages. `static/` is not deployed by the
   Pages build, so anything a reader must reach from the site is copied into dist/ here.
   Copied last, after every check, because these files are not content pages. */
if (DRAFT_MODE) {
  const host = path.join(ROOT, 'drafts-host', 'public');
  if (fs.existsSync(host)) fs.cpSync(host, DIST, { recursive: true });
}
for (const dir of ['games']) {
  const src = path.join(ROOT, 'static', dir);
  if (fs.existsSync(src)) fs.cpSync(src, path.join(DIST, dir), { recursive: true });
}
console.log(`Built ${pages.length} pages + ${SECTIONS.length} sections + home → dist/`);

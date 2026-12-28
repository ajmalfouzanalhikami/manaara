#!/usr/bin/env node
/* Manaara static site builder — no dependencies. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stepRow } from './figs.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, 'dist');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'site.json'), 'utf8'));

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
function treeNumber(dir) { return NUM.get(topOf(dir)) || 99; }
function treeLabel(dir) { if (dir === 'kids') return 'കുട്ടികൾക്ക്'; const s = sectionByDir(dir); return s ? s.title : dir; }
function treeShort(dir) { if (dir === 'kids') return 'കുട്ടികൾക്ക്'; const s = sectionByDir(dir); return s ? s.short : dir; }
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
const QURAN = Object.fromEntries([
  ...QFULL_EARLY.ayahs.map((v) => ({ ref: `${v.s}:${v.a}`, ar: v.ar, ml: v.ml, caption: `${SURA_ML.get(v.s)} ${v.s}:${v.a}` })),
  ...JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'quran.json'), 'utf8')),
].map((v) => [v.ref, v]));
const HADITH = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'hadith.json'), 'utf8'));

/* ---------- content loading ---------- */
function parseFile(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) throw new Error('Missing JSON frontmatter: ' + file);
  let meta;
  try { meta = JSON.parse(m[1]); } catch (e) { throw new Error('Bad frontmatter JSON in ' + file + ': ' + e.message); }
  return { meta, body: (m[2] || '').trim() };
}

const pages = [];
for (const s of SECTIONS) {
  const dir = path.join(ROOT, 'content', s.dir);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.md'))) {
    const { meta, body } = parseFile(path.join(dir, f));
    pages.push({ ...meta, body, section: s.dir, kind: 'article' });
  }
}
const pagesDir = path.join(ROOT, 'content', 'pages');
for (const f of fs.readdirSync(pagesDir).filter((f) => f.endsWith('.md'))) {
  const { meta, body } = parseFile(path.join(pagesDir, f));
  pages.push({ ...meta, body, section: null, kind: 'page' });
}

/* ---------- content guards: a page that would sort into nothing fails the build ---------- */
const KNOWN_SECTIONS = new Set([...SECTIONS.map((s) => s.dir), 'kids']);
const KNOWN_ERAS = new Set(SECTIONS.flatMap((x) => (x.eras || []).map((e) => e.key)));
const KNOWN_TRACKS = new Set(SECTIONS.flatMap((x) => (x.eras || []).map((e) => e.key)));
for (const p of pages) {
  if (!p.section || !KNOWN_SECTIONS.has(p.section)) throw new Error(`Unknown section "${p.section}" on page "${p.slug}" (${p.title}); known: ${[...KNOWN_SECTIONS].join(', ')}`);
  if (p.section === 'tarikh' && p.era === undefined) throw new Error(`History page without an era: "${p.slug}"; known: ${[...KNOWN_ERAS].join(', ')}`);
  if (p.era !== undefined && !KNOWN_ERAS.has(p.era)) throw new Error(`Unknown era "${p.era}" on page "${p.slug}"; known: ${[...KNOWN_ERAS].join(', ')}`);
  if (p.track !== undefined && !KNOWN_TRACKS.has(p.track)) throw new Error(`Unknown track "${p.track}" on page "${p.slug}"; known: ${[...KNOWN_TRACKS].join(', ')}`);
  if (!p.title) throw new Error(`Page without a title: ${p.slug}`);
  if (p.sub !== undefined) {
    const keys = new Set((sectionByDir(p.section)?.subsections || []).map((x) => x.key).concat(TREE.find((t) => t.dir === p.section)?.subs || []));
    if (!keys.has(p.sub)) throw new Error(`Unknown subsection "${p.sub}" on page "${p.slug}" in section "${p.section}"; known: ${[...keys].join(', ')}`);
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

function inline(text, page) {
  let s = esc(text);
  s = s.replace(/(^|[\s])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" rel="noopener nofollow">$2</a>');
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
    if (!target) throw new Error(`Unresolved internal link "${href}" on page ${page.slug}`);
    const r = rel(depthOf(page));
    const pathPart = target.section ? `${target.section}/${target.slug}/` : `${target.slug}/`;
    return `<a href="${r}${pathPart}">${label}</a>`;
  });
  return s;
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
        if (mlGiven && norm(mlGiven) !== norm(v.ml)) {
          const i = diffAt(norm(mlGiven), norm(v.ml));
          throw new Error(`::ayah Malayalam differs from the data at ${ref} in ${where}: desk "${norm(mlGiven).slice(i, i + 20)}" vs data "${norm(v.ml).slice(i, i + 20)}"`);
        }
        out.push(`<figure class="quote"><p class="ar" lang="ar" dir="rtl">${esc(v.ar)}</p><p class="ml">${esc(v.ml)}</p><figcaption>${esc(v.caption)}</figcaption></figure>`);
      } else if (name === 'hadith' || name.startsWith('hadith ')) {
        const arg = name.replace(/^hadith\s*/, '').trim();
        const h = HADITH[arg] || HADITH[arg.replace(/[^a-z0-9]/gi, '')];
        const where = `${page.file || page.slug} (${arg || 'no key'})`;
        if (!h) throw new Error(`::hadith with an unknown key: ${where}`);
        const body_ = buf.filter((l) => l.trim());
        const norm = (s) => s.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u200c\u200d]/g, '').replace(/\s+/g, ' ').trim();
        if (body_[0] && norm(body_[0]) !== norm(h.ar)) throw new Error(`::hadith Arabic differs from the data at ${arg} in ${where}`);
        out.push(`<figure class="quote hadith"><p class="ar" lang="ar" dir="rtl">${esc(h.ar)}</p><p class="ml">${esc(h.ml)}</p><figcaption>${esc(h.collection)}: ${h.number}</figcaption></figure>`);
      } else if (name === 'answer') {
        out.push(`<aside class="answer"><p class="box-label">ചുരുക്കത്തിൽ</p>${renderBlocks(body, page, state)}</aside>`);
      } else if (name === 'note') {
        out.push(`<aside class="note">${renderBlocks(body, page, state)}</aside>`);
      } else if (name === 'refs') {
        const items = buf.filter((l) => /^[-*]\s/.test(l)).map((l) => `<li>${inline(l.replace(/^[-*]\s/, ''), page)}</li>`);
        out.push(`<section class="refs"><h2 id="refs">ഉറവിടങ്ങൾ</h2><ol>${items.join('')}</ol></section>`);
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
      const th = head.map((c) => `<th>${inline(c, page)}</th>`).join('');
      const tb = rows.map((r) => `<tr>${head.map((_, k) => `<td>${inline(r[k] || '', page)}</td>`).join('')}</tr>`).join('');
      out.push(`<div class="table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table></div>`);
      continue;
    }
    if (/^###\s/.test(line)) { out.push(`<h3>${inline(line.slice(4), page)}</h3>`); i++; continue; }
    if (/^##\s/.test(line)) {
      const text = line.slice(3);
      const n = state.toc.length + 1;
      state.toc.push({ id: `sec-${n}`, text });
      out.push(`<h2 id="sec-${n}">${inline(text, page)}</h2>`);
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
        out.push(`<figure class="quote hadith"><p class="ar" lang="ar" dir="rtl">${esc(h.ar)}</p><p class="ml">${esc(h.ml)}</p><figcaption>${esc(h.collection)}: ${h.number}</figcaption></figure>`);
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
        out.push(`<blockquote><p>${inline(buf.join(' '), page)}</p></blockquote>`);
      }
      continue;
    }
    if (/^[-*]\s/.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*]\s/.test(lines[i])) { items.push(lines[i].replace(/^[-*]\s/, '')); i++; }
      out.push(`<ul>${items.map((t) => `<li>${inline(t, page)}</li>`).join('')}</ul>`);
      continue;
    }
    if (/^\d+\.\s/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) { items.push(lines[i].replace(/^\d+\.\s/, '')); i++; }
      out.push(`<ol>${items.map((t) => `<li>${inline(t, page)}</li>`).join('')}</ol>`);
      continue;
    }
    const buf = [];
    while (i < lines.length && !startsBlock(lines[i])) { buf.push(lines[i]); i++; }
    out.push(`<p>${inline(buf.join(' '), page)}</p>`);
  }
  return out.join('\n');
}

/* ---------- html shell ---------- */
/* the full numbered tree, for the phone menu */
function drawerHtml(r) {
  const rows = TOP.map((t) => {
    const subs = (t.subs || []).map((d) => sectionByDir(d)).filter(Boolean);
    return `<li><a href="${r}${t.dir}/"><span class="d-n" aria-hidden="true">${NUM.get(t.dir)}</span>${esc(treeShort(t.dir))}</a>${subs.length ? `<ul class="d-subs">${subs.map((sd) => `<li><a href="${r}${sd.dir}/">${esc(sd.short)}</a></li>`).join('')}</ul>` : ''}</li>`;
  }).join('');
  return `<div class="drawer" id="tree-drawer" hidden><nav aria-label="ഉള്ളടക്കക്രമം"><ol class="d-list">${rows}</ol><p class="d-all"><a href="${r}tree/">ഉള്ളടക്കക്രമം മുഴുവൻ</a></p></nav></div>`;
}

function navHtml(page) {
  const r = rel(depthOf(page));
  const items = TOP.map((t) => {
    const active = topOf(page.section) === t.dir ? ' class="active" aria-current="page"' : '';
    return `<a href="${r}${t.dir}/"${active}><span class="nav-n" aria-hidden="true">${NUM.get(t.dir)}</span>${esc(treeShort(t.dir))}</a>`;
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
      <a class="btn kids-link" href="${r}kids/">കുട്ടികൾക്ക്</a>
      ${(cfg.sections || []).filter((s) => s.heroButton && s.dir !== 'kids').map((s) => `<a class="btn kids-link" href="${r}${s.dir}/">${esc(s.heroButton)}</a>`).join('')}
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
  <div class="wrap foot-base"><p>© ${new Date().getFullYear()} ${esc(cfg.name)}.</p></div>
</footer>
<script src="${r}assets/app.js" defer></script>
<script src="${r}assets/bookmarks.js" defer></script>
<script src="${r}assets/prayer.js" defer></script>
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
  const num = page.section ? `<span class="crumb-n" aria-hidden="true">${treeNumber(page.section)}</span> ` : '';
  const html = `<nav class="crumbs" aria-label="പാത">${num}<a href="${r}">ഹോം</a>${trail} <span aria-hidden="true">›</span> <span>${esc(label)}</span></nav>`;
  return { html, items };
}

/* ---------- page renderers ---------- */
function renderArticle(p) {
  const sec = secOf(p.section);
  const state = { toc: [] };
  const bodyHtml = renderBlocks(p.body, p, state);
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
  const toc = state.toc.length >= 4
    ? `<nav class="toc" aria-label="ഈ പേജിൽ"><p class="box-label">ഈ പേജിൽ</p><ol>${state.toc.map((t) => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`).join('')}</ol></nav>`
    : '';
  const faqHtml = faq.length
    ? `<section class="faq"><h2>പതിവായി ചോദിക്കുന്ന ചോദ്യങ്ങൾ</h2>${faq
        .map((f) => `<details><summary>${esc(f.q)}</summary><div class="faq-a"><p>${inline(f.a, p)}</p></div></details>`)
        .join('')}</section>`
    : '';
  const siblings = pagesIn(p.section).filter((x) => x.slug !== p.slug);
  const secList = pagesIn(p.section);
  const secIdx = secList.findIndex((x) => x.slug === p.slug);
  const nextInSec = secIdx >= 0 && secIdx < secList.length - 1 ? secList[secIdx + 1] : null;
  const nextReadHtml = nextInSec ? `<aside class="next-read"><p class="nr-label">അടുത്തത് വായിക്കൂ</p><a href="${rel(depthOf(p))}${p.section}/${nextInSec.slug}/">${esc(nextInSec.title)} →</a><div class="nr-progress" aria-hidden="true"><i style="width:${Math.round((secIdx + 1) / secList.length * 100)}%"></i></div><p class="nr-meta">${esc(sec.title)}: ${secIdx + 1} / ${secList.length} പേജ്</p></aside>` : '';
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
  ${p.level ? `<p class="lesson-meta"><span class="lm-level">${p.part === 'reference' ? `ഘട്ടം ${p.level}` : `${['ഒന്നാം','രണ്ടാം','മൂന്നാം','നാലാം'][(p.volume || 1) - 1]} ഭാഗം`}</span> · പാഠം ${p.lesson}${p.total ? ' / ' + p.total : ''}</p>${p.assumes ? `<p class="lesson-assumes">ഈ പാഠം അനുമാനിക്കുന്നത്: ${esc(p.assumes)}</p>` : ''}` : ''}
  <h1>${esc(p.title)}</h1>
      <p class="meta">${minutes} മിനിറ്റ് വായന${p.updated ? ` · പുതുക്കിയത് ${esc(p.updated)}` : ''}</p>
    </header>
    ${p.section === 'aqeeda' ? '<p class="audience">ഈ പേജ് മുസ്‌ലിം വായനക്കാർക്കുള്ളതാണ്: വിശ്വാസത്തെക്കുറിച്ചുള്ള ചർച്ചകൾക്ക് ഉത്തരം നൽകുന്നു. ഇസ്‌ലാമിനെ ആദ്യമായി അറിയാൻ വന്ന ഒരാൾക്ക് <a href="' + rel(depthOf(p)) + 'adisthanangal/">അടിസ്ഥാനങ്ങൾ</a> എന്ന വിഭാഗത്തിൽ നിന്ന് തുടങ്ങാം.</p>' : ''}
    ${p.claimDate ? `<div class="claim"><p class="claim-line"><strong>ആരോപണം</strong> ${esc(p.claim || '')}</p><p class="claim-meta">തീയതി: ${esc(p.claimDate)}${p.sourceName ? ' · ഉറവിടം: ' + esc(p.sourceName) : ''}${p.sourceUrl ? ` · <a href="${esc(p.sourceUrl)}" rel="noopener nofollow">യഥാർത്ഥ കുറിപ്പ്</a>` : ''}</p></div>` : ''}
    ${bodyHtml}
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
  const others = visibleSections().filter((x) => x.dir !== s.dir);
  return head({ page: pseudo, title: `${s.title} | ${cfg.name}`, desc: s.desc, canonical, jsonld, noindex: !NUM.has(s.dir) }) + `
<main id="main" class="wrap">
  <nav class="crumbs" aria-label="പാത"><span class="crumb-n" aria-hidden="true">${treeNumber(s.dir)}</span><a href="../">ഹോം</a>${topOf(s.dir) !== s.dir && sectionByDir(topOf(s.dir)) ? ` <span aria-hidden="true">›</span> <a href="../${topOf(s.dir)}/">${esc(sectionByDir(topOf(s.dir)).short)}</a>` : ''} <span aria-hidden="true">›</span> <span>${esc(s.title)}</span></nav>
  <header class="sec-head">
    <h1>${esc(s.title)}</h1>
    ${s.intro ? `<p class="lede">${esc(s.intro)}</p>` : ''}
    ${s.note ? `<p class="sec-note">${esc(s.note)}</p>` : ''}
  </header>
  ${(TREE.find((t) => t.dir === s.dir)?.subs || []).length ? `<nav class="subnav" aria-label="ഉപവിഭാഗങ്ങൾ"><ul>${(TREE.find((t) => t.dir === s.dir).subs).map((d) => { const sd = sectionByDir(d); return sd ? `<li><a href="../${d}/"><span class="sn-n">${treeNumber(s.dir)}</span>${esc(sd.title)} <span class="sn-c">${pagesIn(d).length}</span></a></li>` : ''; }).join('')}</ul></nav>` : ''}
  ${s.course ? courseIndex(s, list, cardOf) : ''}
  ${eras.length ? `<nav class="era-nav" aria-label="കാലഘട്ടങ്ങൾ"><ul>${eras.map((e) => `<li><a href="#${e.key}">${esc(e.title)}</a></li>`).join('')}</ul></nav>${eraHtml}` : (list.length ? `<ul class="cards">${cards}</ul>` : '<p class="empty">ഈ വിഭാഗത്തിലെ പേജുകൾ ഉടൻ വരുന്നു.</p>')}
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
          <li><a href="kids/">കുട്ടികൾക്കുള്ള പതിപ്പ് <span aria-hidden="true">→</span></a></li>
        </ul>
      </aside>
    </div>
  </section>
  <section class="wrap prayer-wrap"><div id="prayer-widget" class="prayer-widget">
    <div class="prayer-head"><h2>നമസ്കാര സമയം</h2><p class="hijri-line hijri-today"></p>
    <label class="sr-only" for="prayer-place">സ്ഥലം</label>
    <select id="prayer-place"><option value="kerala">കേരളം</option><option value="makkah">മക്ക</option><option value="madinah">മദീന</option><option value="riyadh">റിയാദ്</option><option value="geo">എന്റെ സ്ഥലം</option></select></div>
    <p class="prayer-next" role="status">സമയം എടുക്കുന്നു…</p>
    <ul class="prayer-list"></ul>
    <p class="prayer-note">സമയങ്ങൾ കണക്കുകൂട്ടിയതാണ്; പ്രാദേശിക പള്ളിയിലെ സമയം ഉറപ്പാക്കുക.</p>
  </div></section>
  <section class="wrap home-secs">
    <h2 class="sr-only">വിഭാഗങ്ങൾ</h2>
    <ul class="sec-grid">${secCards}</ul>
  </section>
</main>
${foot(pseudo)}`;
}

function renderPage(p) {
  const state = { toc: [] };
  const bodyHtml = renderBlocks(p.body, p, state);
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
  return head({ page: p, title: p.seoTitle || `${p.title} | ${cfg.name}`, desc: p.desc, canonical, jsonld }) + `
<main id="main" class="wrap article">
  ${crumb.html}
  <article>
    <header class="art-head"><h1>${esc(p.title)}</h1>${p.date ? `<p class="meta">തീയതി ${esc(p.date)}</p>` : ''}${p.updated ? `<p class="meta">പുതുക്കിയത് ${esc(p.updated)}</p>` : ''}</header>
    ${bodyHtml}
  </article>
</main>
${foot(p)}`;
}


/* ---------- children's edition ---------- */
const KIDS_SRC = path.join(ROOT, 'content-kids');
const kidsPages = fs.existsSync(KIDS_SRC)
  ? fs.readdirSync(KIDS_SRC).filter((f) => f.endsWith('.md')).map((f) => {
      const { meta, body } = parseFile(path.join(KIDS_SRC, f));
      return { ...meta, body, section: 'kids', kind: 'article' };
    }).sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
  : [];
const kidsBySlug = new Map();
for (const p of kidsPages) {
  if (kidsBySlug.has(p.slug)) throw new Error('Duplicate kids slug: ' + p.slug);
  kidsBySlug.set(p.slug, p);
  p.__bySlug = kidsBySlug;
}

/* ---------- visible sections: a section shows only when it has pages ----------
   Numbering is derived from the order in site.json among the visible ones, so an
   empty or held section never leaves a gap, and publishing one shifts the rest. */
const sectionPages = (dir) => (dir === 'kids' ? kidsPages.length : pagesIn(dir).length);
const treeHasPages = (t) => sectionPages(t.dir) > 0 || (t.subs || []).some((d) => pagesIn(d).length > 0);
TOP = TREE.filter((t) => !t.hidden && (treeHasPages(t) || t.showWhenEmpty));
NUM = new Map(TOP.map((t, i) => [t.dir, i + 1]));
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
<link rel="icon" href="${r}assets/favicon-32.png" sizes="32x32" type="image/png">
<link rel="icon" href="${r}assets/mark-small.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${r}assets/apple-touch-icon.png">
<meta property="og:image" content="https://manaara.pages.dev/assets/social-card.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="manifest" href="${r}site.webmanifest">
<link rel="preload" href="${r}assets/fonts/Manjari-400-normal-108645.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${r}assets/kids.css">
${jsonld.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join('\n')}
</head>
<body class="kids">
<a class="skip" href="#main">ഉള്ളടക്കത്തിലേക്ക്</a>
<header class="k-head">
  <div class="k-wrap k-head-in">
    <a class="k-brand" href="${page.slug ? '../' : './'}"><img class="k-mark" src="${r}assets/mark-small.svg" alt="" width="26" height="26" decoding="async"><span>മനാറ കുട്ടികൾക്ക്</span></a>
    <nav class="k-nav" aria-label="പാഠങ്ങൾ">${kidsPages.slice(0, 8).map((p) => `<a href="${page.slug ? '../' : './'}${p.slug}/"${page.slug === p.slug ? ' aria-current="page"' : ''}>${esc(p.short || p.title)}</a>`).join('')}</nav>
    <a class="k-switch" href="${r}">വലിയവർക്കുള്ള സൈറ്റ്</a>
  </div>
</header>`;
}

function kidsFoot() {
  return `${SPRITE}<footer class="k-foot">
  <div class="k-wrap">
    <p>മനാറ · കുട്ടികൾക്കുള്ള പതിപ്പ്</p>
    <p><a href="../">വലിയവർക്കുള്ള സൈറ്റിലേക്ക് മടങ്ങുക</a></p>
  </div>
</footer>
<script src="/assets/app.js" defer></script>
<script src="/assets/kids-lang.js" defer></script>
<script src="/assets/kids-lessons-en.js" defer></script>
<script src="/assets/kids-quiz.js" defer></script>
<script src="/assets/kids-games.js" defer></script>
<script src="/assets/kids-interactive.js" defer></script>
<script src="/assets/kids-leaderboard.js" defer></script>
<script src="/assets/kids-path.js" defer></script>
<script src="/assets/course-exam.js" defer></script>
</body>
</html>`;
}

function renderKidsHome() {
  const pseudo = { slug: '', section: 'kids', depth: 1, title: 'മനാറ കുട്ടികൾക്ക്' };
  const canonical = `${BASE}/kids/`;
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'മനാറ കുട്ടികൾക്ക്', url: canonical, inLanguage: 'ml' }];
  const cards = kidsPages.map((p) => `<li class="k-card"><a href="${p.slug}/"><span class="k-card-star" aria-hidden="true">${MOTIF.star()}</span><svg class="k-motif" aria-hidden="true"><use href="#${MOTIFS[(p.order ?? 0) % MOTIFS.length]}"/></svg><span class="k-card-title">${esc(p.title)}</span><span class="k-card-desc">${esc(p.desc)}</span></a></li>`).join('');
  return kidsHead({ page: pseudo, title: 'മനാറ കുട്ടികൾക്ക് | മനാറ', desc: 'കുട്ടികൾക്കായി ലളിതമായ ഇസ്‌ലാം പാഠങ്ങൾ: അല്ലാഹു, പ്രവാചകൻ, അഞ്ച് സ്തംഭങ്ങൾ, ഖുർആൻ, നമസ്കാരം, നല്ല സ്വഭാവം.', canonical, jsonld }).replace('</head>', `<link rel="stylesheet" href="../assets/kids-hub.css"></head>`) + `
<main id="main" class="k-wrap">
  <nav class="crumbs" aria-label="പാത"><span class="crumb-n" aria-hidden="true">${treeNumber('kids')}</span><a href="../">ഹോം</a> <span aria-hidden="true">›</span> <span>മനാറ കുട്ടികൾക്ക്</span></nav>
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



function coursePager(p) {
  const part = p.part || String(p.level);
  const all = pagesIn('arabi').filter((x) => x.level && (x.part || String(x.level)) === part).sort((a, b) => a.lesson - b.lesson);
  const i = all.findIndex((x) => x.slug === p.slug);
  const prev = i > 0 ? all[i - 1] : null;
  const next = i >= 0 && i < all.length - 1 ? all[i + 1] : null;
  if (!prev && !next) return '';
  return `<nav class="lesson-pager" aria-label="അടുത്തതും മുൻപത്തേതും">
    ${prev ? `<a class="lp-prev" href="../${prev.slug}/">← പാഠം ${prev.lesson}: ${esc(prev.title.replace(/^പാഠം\s*\d+:\s*/, ''))}</a>` : '<span></span>'}
    ${next ? `<a class="lp-next" href="../${next.slug}/">പാഠം ${next.lesson}: ${esc(next.title.replace(/^പാഠം\s*\d+:\s*/, ''))} →</a>` : '<span></span>'}
  </nav>`;
}

function courseIndex(s, list, cardOf) {
  const lessons = list.filter((p) => p.level).sort((a, b) => (a.level - b.level) || (a.lesson - b.lesson));
  const others = list.filter((p) => !p.level);
  const levels = (s.course.levels || []).map((lv) => {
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
${jsonld.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join('\n')}
</head>
<body class="sthree">
<a class="skip" href="#main">ഉള്ളടക്കത്തിലേക്ക്</a>
<header class="s-head">
  <div class="wrap s-head-in">
    <a class="s-brand" href="${slug ? '../' : './'}"><img class="s-mark" src="${r}assets/mark.svg" alt="" width="26" height="26" decoding="async"><span>മനാറ · വനിതകൾക്ക്</span></a>
    <nav class="s-nav" aria-label="വിഷയങ്ങൾ">${(sec.subsections || []).map((t) => `<a href="${slug ? '../' : './'}${t.key}/">${esc(t.title)}</a>`).join('')}</nav>
    <a class="s-switch" href="${r}">മുഖ്യ സൈറ്റിലേക്ക്</a>
  </div>
</header>`;
}

function sthreeFoot() {
  return `<footer class="s-foot"><div class="wrap">
  <p class="s-note">ആരോഗ്യത്തെക്കുറിച്ചുള്ള ചോദ്യങ്ങൾക്ക് ഡോക്ടറെ സമീപിക്കുക. വിധിയെക്കുറിച്ചുള്ള ചോദ്യങ്ങൾക്ക് പണ്ഡിതനെ സമീപിക്കുക.</p>
  <p class="s-note s-copy">© ${new Date().getFullYear()} മനാറ</p>
  <p class="s-note"><a href="../">മുഖ്യ സൈറ്റ്</a> · <a href="../kids/">കുട്ടികൾക്ക്</a></p>
</div></footer>
<script src="/assets/app.js" defer></script>
<script src="/assets/sthree.js" defer></script>
<script src="/assets/course-exam.js" defer></script>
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
  return head({ page: { slug: 'tree', depth: 1, title: 'ഉള്ളടക്കക്രമം' }, title: `ഉള്ളടക്കക്രമം | ${cfg.name}`, desc: 'സൈറ്റിലെ എല്ലാ വിഭാഗങ്ങളും അവയുടെ ക്രമവും ഒരു പേജിൽ.', canonical, jsonld }) + `
<main id="main" class="wrap">
  <nav class="crumbs" aria-label="പാത"><a href="../">ഹോം</a> <span aria-hidden="true">›</span> <span>ഉള്ളടക്കക്രമം</span></nav>
  <header class="sec-head"><h1>ഉള്ളടക്കക്രമം</h1><p class="lede">${mlCount(TOP.length)} വിഭാഗങ്ങൾ, അവയുടെ ക്രമത്തിൽ. ഓരോ വിഭാഗത്തിനും കീഴിൽ അതിന്റെ ഉപവിഭാഗങ്ങൾ.</p></header>
  ${rows}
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
      <span class="s-sub-orn" aria-hidden="true">${MOTIF.star()}</span>
      <span class="s-sub-title">${esc(t.title)}</span>
      <span class="s-sub-desc">${esc(t.desc)}</span>
      <span class="s-sub-count">${n ? n + ' പേജ്' : 'ഉടൻ വരുന്നു'}</span></a></li>`;
  }).join('');
  return sthreeHead({ title: `${s.title} | ${cfg.name}`, desc: s.desc, canonical, jsonld }) + `
<main id="main" class="wrap s-main">
  <nav class="crumbs" aria-label="പാത"><span class="crumb-n" aria-hidden="true">${treeNumber(s.dir)}</span><a href="../">ഹോം</a> <span aria-hidden="true">›</span> <span>${esc(s.title)}</span></nav>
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
  return sthreeHead({ title: `${sub.title} | ${s.title}`, desc: sub.desc, canonical, jsonld, slug: sub.key }) + `
<main id="main" class="wrap s-main">
  <nav class="crumbs" aria-label="പാത"><span class="crumb-n" aria-hidden="true">${treeNumber(s.dir)}</span><a href="../">${esc(s.title)}</a> <span aria-hidden="true">›</span> <span>${esc(sub.title)}</span></nav>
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
  const bodyHtml = renderBlocks(p.body, p, state);
  const mins = p.minutes || Math.max(2, Math.round((p.body || '').length / 1100));
  return sthreeHead({ title: `${p.title} | ${s.title}`, desc: p.desc, canonical, jsonld, slug: p.slug }) + `
<main id="main" class="wrap s-main">
  <nav class="crumbs" aria-label="പാത"><a href="../">${esc(s.title)}</a> <span aria-hidden="true">›</span> ${topic ? `<a href="../${topic.key}/">${esc(topic.title)}</a> <span aria-hidden="true">›</span> ` : ''}<span>${esc(p.title)}</span></nav>
  <article class="s-article">
    <header><h1>${esc(p.title)}</h1><p class="meta">${mins} മിനിറ്റ് വായന${p.updated ? ` · പുതുക്കിയത് ${esc(p.updated)}` : ''}</p></header>
    ${bodyHtml}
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

function renderKidsPage(p) {
  const canonical = `${BASE}/kids/${p.slug}/`;
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'Article', headline: p.title, inLanguage: 'ml', url: canonical, isPartOf: { '@type': 'CollectionPage', name: 'മനാറ കുട്ടികൾക്ക്', url: BASE + '/kids/' } }];
  const i = kidsPages.findIndex((x) => x.slug === p.slug);
  const prev = i > 0 ? kidsPages[i - 1] : null;
  const next = i >= 0 && i < kidsPages.length - 1 ? kidsPages[i + 1] : null;
  const state = { toc: [] };
  const bodyHtml = renderBlocks(p.body, p, state);
  return kidsHead({ page: p, title: `${p.title} | മനാറ കുട്ടികൾക്ക്`, desc: p.desc, canonical, jsonld }) + `
<main id="main" class="k-wrap k-article">
  <nav class="k-crumbs" aria-label="പാത"><span class="crumb-n" aria-hidden="true">${treeNumber('kids')}</span><a href="../">ചെറിയവർക്ക്</a> <span aria-hidden="true">›</span> <span>${esc(p.title)}</span></nav>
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
  { t: 'രോഗം', topic: 'rogam', title: 'വേദനയുള്ളിടത്ത്', ar: 'بِسْمِ اللَّهِ', ml: 'അല്ലാഹുവിന്റെ നാമത്തിൽ (മൂന്ന് തവണ). ശേഷം: أَعُوذُ بِاللَّهِ وَقُدْرَتِهِ مِنْ شَرِّ مَا أَجِدُ وَأُحَاذِرُ — ഞാൻ അനുഭവിക്കുന്നതും ഭയപ്പെടുന്നതുമായ തിന്മയിൽ നിന്ന് അല്ലാഹുവിനെയും അവന്റെ കഴിവിനെയും കൊണ്ട് ഞാൻ കാവൽ തേടുന്നു (ഏഴ് തവണ).', src: 'മുസ്‌ലിം: 2202' },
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
  return head({ page: pseudo, title: `സൂക്ഷിച്ചവ | ${cfg.name}`, desc: 'നിങ്ങൾ സൂക്ഷിച്ച ലേഖനങ്ങൾ, ഈ ഉപകരണത്തിൽ തന്നെ.', canonical: BASE + '/saved/', noindex: true }) + `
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
  ['ഹിറാ ഗുഹ', '610 CE വരെ', 'ഏകാന്തതയിൽ ചിന്തയും ആരാധനയും.', 'katha-hira'],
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
    ['10 മുഹർറം', 'ആശൂറാഅ് — നോമ്പ് സുന്നത്ത് (ബുഖാരി: 2004, മുസ്‌ലിം: 1130)'],
    ['12 റബീഉൽ അവ്വൽ', 'നബി ﷺയുടെ ജനനത്തെക്കുറിച്ച് ചരിത്രഗ്രന്ഥങ്ങളിൽ പരാമർശം'],
    ['27 റജബ്', 'ഇസ്റാഉം മിഅ്റാജും നടന്നതായി പ്രസിദ്ധം'],
    ['1 റമദാൻ', 'റമദാൻ നോമ്പ് തുടങ്ങുന്നു'],
    ['ലൈലത്തുൽ ഖദ്ർ', 'റമദാനിലെ അവസാന പത്തിലെ ഒറ്റ രാത്രികളിൽ തേടുക (ബുഖാരി: 2017)'],
    ['1 ശവ്വാൽ', 'ഈദുൽ ഫിത്വ്ർ'],
    ['9 ദുൽഹിജ്ജ', 'അറഫാ ദിനം — ഹജ്ജ് ചെയ്യാത്തവർക്ക് നോമ്പ് സുന്നത്ത് (മുസ്‌ലിം: 1162)'],
    ['10 ദുൽഹിജ്ജ', 'ഈദുൽ അദ്‌ഹാ'],
    ['11–13 ദുൽഹിജ്ജ', 'തശ്‌രീഖ് ദിനങ്ങൾ'],
  ];
  const rows = days.map(([d, what]) => `<tr><td><strong>${esc(d)}</strong></td><td>${esc(what)}</td></tr>`).join('');
  return head({ page: pseudo, title: `ഹിജ്റി കലണ്ടർ | ${cfg.name}`, desc: 'ഇന്നത്തെ ഹിജ്റി തീയതിയും വർഷത്തിലെ പ്രധാന ദിനങ്ങളും.', canonical: BASE + '/hijri/' }) + `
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
    ['fiqh-basics', 'ഫിഖ്ഹ് അടിസ്ഥാനം', 'തുടക്കക്കാർ', '~2.5 മണിക്കൂർ', 'ശുദ്ധി മുതൽ ഹജ്ജ് വരെ ദൈനംദിന കർമ്മശാസ്ത്രം.', [['fiqh','fiqh-enthu'],['fiqh','fiqh-tahara'],['fiqh','wudu-nirbandangal'],['fiqh','fiqh-salah'],['fiqh','fiqh-nomb'],['fiqh','fiqh-sakath'],['fiqh','fiqh-hajj'],['fiqh','fiqh-daily']]],
    ['seerah', 'സീറത്ത്', 'തുടക്കക്കാർ', '~3 മണിക്കൂർ', 'നബി ﷺയുടെ ജീവിതം കഥയായി ക്രമത്തിൽ.', [['tarikh','katha-birth'],['tarikh','katha-halima'],['tarikh','katha-grandfather'],['tarikh','katha-amin'],['tarikh','katha-marriage'],['tarikh','katha-hira'],['tarikh','katha-iqra'],['tarikh','katha-first-believers'],['tarikh','katha-abubakr'],['tarikh','hajjatul-wada']]],
    ['quran-intro', 'ഖുർആൻ പരിചയം', 'ഇടത്തരം', '~2 മണിക്കൂർ', 'അവതരണം, സമാഹരണം, തഫ്സീർ, പഠനരീതി.', [['quran','quran-enthu'],['quran','quran-avataranam'],['quran','quran-ghatanam'],['quran','quran-samrakshanam'],['quran','quran-ulum'],['quran','quran-tafsir'],['quran','quran-pathanam'],['quran','quran-vishayangal']]],
    ['hadees-intro', 'ഹദീസ് പരിചയം', 'ഇടത്തരം', '~2 മണിക്കൂർ', 'സമാഹാരങ്ങൾ, ഇസ്നാദ്, ഗ്രേഡിംഗ്, വ്യാജ ഹദീസുകൾ.', [['hadees','hadees-enthu'],['hadees','hadees-samaharangal'],['hadees','hadees-isnad'],['hadees','hadees-grade'],['hadees','hadees-charitram'],['hadees','hadees-mawdu'],['hadees','hadees-bhagangal'],['hadees','hadees-tharangangal']]],
    ['arabi-start', 'അറബി തുടക്കം', 'തുടക്കക്കാർ', '~1.5 മണിക്കൂർ', 'അക്ഷരങ്ങൾ മുതൽ ആദ്യ പാഠങ്ങൾ വരെ.', [['arabi','arabi-enthu'],['arabi','arabi-aksharangal'],['arabi','arabi-patham-01'],['arabi','arabi-patham-02'],['arabi','arabi-patham-03'],['arabi','arabi-patham-04'],['arabi','arabi-padanam']]],
    ['kerala-islam', 'കേരള ഇസ്‌ലാം', 'ഇടത്തരം', '~2.5 മണിക്കൂർ', 'മാലിക് ബിൻ ദീനാർ മുതൽ ഗൾഫ് കുടിയേറ്റം വരെ.', [['tarikh','malik-ibn-dinar'],['tarikh','kerala-first-mosques'],['tarikh','kerala-arab-trade'],['tarikh','arabi-malayalam'],['tarikh','vakkom-moulavi'],['tarikh','kerala-organisations'],['tarikh','mappila-1921'],['tarikh','gulf-migration']]],
    ['adab-course', 'അദബ്', 'തുടക്കക്കാർ', '~2 മണിക്കൂർ', 'ഹൃദയം, നാവ്, സലാം, മാതാപിതാക്കൾ, അയൽക്കാർ.', [['adab','adab-enthu'],['adab','hridayam'],['adab','naav'],['adab','salam'],['adab','mathapithakkal'],['adab','ayalkkar'],['adab','sidq'],['adab','tawba']]]
  ];
  const cards = defs.map(([id, title, level, dur, desc, lessons]) => {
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
  }).join('');
  return head({ page: pseudo, title: `കോഴ്സുകൾ | ${cfg.name}`, desc: 'അഖീദ, ഫിഖ്ഹ്, സീറത്ത്, ഖുർആൻ, ഹദീസ്, അറബി, കേരള ഇസ്‌ലാം, അദബ് — 8 കോഴ്സുകൾ പുരോഗതിയും സർട്ടിഫിക്കറ്റും സഹിതം.', canonical: BASE + '/courses/' }) + `
<main id="main" class="wrap">
  <nav class="crumbs" aria-label="പാത"><a href="../">ഹോം</a> <span aria-hidden="true">›</span> <span>കോഴ്സുകൾ</span></nav>
  <header class="sec-head"><h1>കോഴ്സുകൾ</h1><p class="lede">8 കോഴ്സുകൾ — ഓരോന്നും ക്രമത്തിൽ വായിക്കുക. വായിച്ചു തീർന്ന പാഠം അടയാളപ്പെടുത്തിയാൽ പുരോഗതി ഈ ഉപകരണത്തിൽ സൂക്ഷിക്കും; മുഴുവൻ കഴിഞ്ഞാൽ അവസാന പരീക്ഷ; 90%-ന് മുകളിൽ മാർക്ക് കിട്ടിയാൽ സർട്ടിഫിക്കറ്റ് download ചെയ്യാം.</p>
  <p class="course-also">വനിതകൾക്കുള്ള കോഴ്സുകൾ <a href="../sthree/reading-paths/">വനിതകൾക്ക് വിഭാഗത്തിൽ</a> · കുട്ടികളുടെ 100-level കോഴ്സുകൾ <a href="../kids/">കുട്ടികൾക്ക് വിഭാഗത്തിൽ</a></p></header>
  <p class="course-back" hidden><a href="./">← എല്ലാ കോഴ്സുകളും</a></p>
  <div class="course-grid">${cards}</div>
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
  return kidsHead({ page: pseudo, title: 'കളികൾ | മനാറ കുട്ടികൾക്ക്', desc: 'ഓർമ്മക്കളി, അറബി അക്ഷരക്കളി, നിറം കൊടുക്കാനുള്ള ചിത്രങ്ങൾ.', canonical: BASE + '/kids/games/' }) + `
<main id="main" class="k-wrap">
  <nav class="k-crumbs" aria-label="പാത"><a href="../">കുട്ടികൾക്ക്</a> <span aria-hidden="true">›</span> <span>കളികൾ</span></nav>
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


function renderKidsLetters() {
  const pseudo = { slug: 'letters', section: 'kids', depth: 2, title: 'അറബി അക്ഷരങ്ങൾ' };
  return kidsHead({ page: pseudo, title: 'അറബി അക്ഷരങ്ങൾ | മനാറ കുട്ടികൾക്ക്', desc: '28 അറബി അക്ഷരങ്ങൾ: പേര്, ശബ്ദം, ഉദാഹരണ വാക്ക്, വരച്ചു പഠിക്കാം.', canonical: BASE + '/kids/letters/' }) + `
<main id="main" class="k-wrap">
  <nav class="k-crumbs" aria-label="പാത"><a href="../">കുട്ടികൾക്ക്</a> <span aria-hidden="true">›</span> <span>അറബി അക്ഷരങ്ങൾ</span></nav>
  <h1 class="k-games-title">അറബി അക്ഷരങ്ങൾ</h1>
  <p>ഒരു അക്ഷരം തൊടൂ. പേരും ശബ്ദവും വാക്കും കാണാം. താഴെ വിരൽ കൊണ്ട് വരച്ചു പഠിക്കാം.</p>
  <div id="kids-letters"></div>
</main>
${kidsFoot()}`;
}

function renderKidsLeaderboard() {
  const pseudo = { slug: 'leaderboard', section: 'kids', depth: 2, title: 'Leaderboard' };
  return kidsHead({ page: pseudo, title: 'Leaderboard | മനാറ കുട്ടികൾക്ക്', desc: 'കുട്ടികളുടെ പോയിന്റുകളും മുന്നിൽ നിൽക്കുന്നവരും.', canonical: BASE + '/kids/leaderboard/' }) + `
<main id="main" class="k-wrap">
  <nav class="k-crumbs" aria-label="പാത"><a href="../">കുട്ടികൾക്ക്</a> <span aria-hidden="true">›</span> <span>Leaderboard</span></nav>
  <h1 class="k-games-title">🏆 Leaderboard</h1>
  <p>Quiz, കളികൾ, അക്ഷരങ്ങൾ, സ്റ്റിക്കറുകൾ — എല്ലാം ചേർത്ത് പോയിന്റുകൾ. ആരാണ് മുന്നിൽ?</p>
  <div id="kids-leaderboard"></div>
</main>
${kidsFoot()}`;
}

/* ---------- write ---------- */
fs.rmSync(DIST, { recursive: true, force: true });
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
  return head({ page, title: `${suraTitle(s)} (${s.n}) | ${cfg.name}`, desc: `${suraTitle(s)}: ${s.ayahs} വചനങ്ങൾ, അറബി പാഠവും മലയാള പരിഭാഷയും സഹിതം.`, canonical, jsonld }) + `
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
const write = (relPath, html) => {
  const full = path.join(DIST, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, relPath.endsWith('.html') ? sawify(html) : html);
};

write('index.html', renderHome());
write('search/index.html', renderSearch());
write('kids/index.html', renderKidsHome());
for (const p of kidsPages) write(`kids/${p.slug}/index.html`, renderKidsPage(p));
write('search-index.json', JSON.stringify([
  ...pages.map((p) => ({
    path: urlOf(p), title: p.title, desc: p.desc,
    sec: p.section ? (secOf(p.section) || {}).short || '' : '',
    k: ((p.keywords || '') + ' ' + p.slug.replace(/-/g, ' ') + ' ' + (p.section || '')).trim(),
  })),
  ...kidsPages.map((p) => ({
    path: `/kids/${p.slug}/`, title: p.title, desc: p.desc, sec: 'കുട്ടികൾക്ക്',
    k: ('kids ' + p.slug.replace(/-/g, ' ')).trim(),
  })),
  { path: '/dua/', title: 'ദുആകൾ', desc: 'വിഷയം തിരിച്ച് ദുആകൾ: അറബിയും മലയാള അർത്ഥവും ഉറവിടവും.', sec: 'അദബ്', k: 'dua duas prarthana' },
  { path: '/tarikh/timeline/', title: 'സീറത്ത് കാലരേഖ', desc: 'നബി ﷺയുടെ ജീവിതത്തിലെ പ്രധാന സംഭവങ്ങൾ ക്രമത്തിൽ.', sec: 'ചരിത്രം', k: 'seerah timeline sira' },
  { path: '/saved/', title: 'സൂക്ഷിച്ചവ', desc: 'നിങ്ങൾ സൂക്ഷിച്ച ലേഖനങ്ങൾ.', sec: '', k: 'saved bookmarks' },
  { path: '/hijri/', title: 'ഹിജ്റി കലണ്ടർ', desc: 'ഇന്നത്തെ ഹിജ്റി തീയതിയും പ്രധാന ദിനങ്ങളും.', sec: '', k: 'hijri calendar ramadan eid' },
  { path: '/courses/', title: 'പാഠപരമ്പര', desc: 'അഖീദ, ഫിഖ്ഹ്, ചരിത്രം ക്രമത്തിൽ വായിക്കാം.', sec: '', k: 'course patham padam' },
  { path: '/community/', title: 'ചോദ്യങ്ങളും ഉത്തരങ്ങളും', desc: 'ചോദ്യം അയയ്ക്കുക.', sec: '', k: 'question chodyam community' },
  { path: '/kids/games/', title: 'കളികൾ', desc: 'കുട്ടികൾക്കുള്ള കളികൾ.', sec: 'കുട്ടികൾക്ക്', k: 'kids games kali' },
  { path: '/kids/letters/', title: 'അറബി അക്ഷരങ്ങൾ', desc: '28 അറബി അക്ഷരങ്ങൾ വരച്ചു പഠിക്കാം.', sec: 'കുട്ടികൾക്ക്', k: 'kids arabic letters aksharam alphabet' },
]));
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
for (const p of pages) write(p.section ? `${p.section}/${p.slug}/index.html` : `${p.slug}/index.html`, p.section === 'sthree' ? renderSthreePage(p) : (p.kind === 'article' ? renderArticle(p) : renderPage(p)));
write('quran/surahs/index.html', renderSurahIndex());
write('arabi/kors/index.html', renderArabicCourse());
for (const s of SURAS) write(`${SURA_PATH(s.n)}index.html`, renderSurah(s));

/* assets */
fs.cpSync(path.join(ROOT, 'assets'), path.join(DIST, 'assets'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'assets', 'kids-hub.css'), path.join(DIST, 'assets', 'kids-hub.css'));
fs.copyFileSync(path.join(ROOT, 'assets', 'favicon.svg'), path.join(DIST, 'favicon.svg'));
fs.copyFileSync(path.join(ROOT, 'assets', 'favicon.ico'), path.join(DIST, 'favicon.ico'));
fs.copyFileSync(path.join(ROOT, 'assets', 'favicon-32.png'), path.join(DIST, 'favicon-32.png'));
fs.copyFileSync(path.join(ROOT, 'assets', 'apple-touch-icon.png'), path.join(DIST, 'apple-touch-icon.png'));
for (const f of ['icon-32.png', 'icon-180.png', 'icon-512.png']) fs.copyFileSync(path.join(ROOT, 'assets', f), path.join(DIST, f));
fs.writeFileSync(path.join(DIST, 'site.webmanifest'), JSON.stringify({name: cfg.name, short_name: cfg.name, description: cfg.description, start_url: BASE + '/', display: 'standalone', background_color: '#f7f4ec', theme_color: '#0e5b43', lang: 'ml', icons: [{src: BASE + '/icon-180.png', sizes: '180x180', type: 'image/png'}, {src: BASE + '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any'}]}, null, 2));

/* sitemap + robots + 404 */
/* held = a section the user is keeping back, or one with no pages yet: it stays built but
   out of the nav, the tree, the numbering and the sitemap until it has content. */
const HELD = new Set(TREE.filter((t) => !NUM.has(t.dir)).flatMap((t) => [t.dir, ...(t.subs || [])]));
const pageByUrl = new Map(pages.map((p) => [urlOf(p), p]));
for (const p of kidsPages) pageByUrl.set(`/kids/${p.slug}/`, p);
function sitemapDirs(dir = DIST, rel = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return e.name === 'assets' ? [] : sitemapDirs(path.join(dir, e.name), `${rel}${e.name}/`);
    return e.name === 'index.html' && !HELD.has(rel.replace(/\/$/, '')) ? [rel] : [];
  });
}
const urls = [
  { loc: BASE + '/', lastmod: BUILD_DATE, priority: '1.0' },
  ...sitemapDirs().map((d) => {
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
for (const [from, to] of [['uruvikal', '../'], ['parichayam', '../']]) {
  fs.mkdirSync(path.join(DIST, from), { recursive: true });
  fs.writeFileSync(path.join(DIST, from, 'index.html'), `<!doctype html><html lang="ml"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${to}"><link rel="canonical" href="${BASE}/"><title>${esc(cfg.name)}</title></head><body><p><a href="${to}">${esc(cfg.name)}</a></p></body></html>`);
}
write('.nojekyll', '');


/* ---------- no website names anywhere ----------
   A page may name a kitab, an author or a classical scholar. It may not name a
   portal, blog or channel, however useful the link was. This fails the build. */
const PORTALS = ['islamqa', 'dorar', 'binbaz', 'alukah', 'sunnah.com', 'sultan.org', 'quranenc',
  'islamweb', 'fatwa-online', 'islamway', 'albayan', 'almeshkat', 'hadith.islam', 'shamela',
  'islamport', 'rasoulallah', 'kalemasunnah', 'islamhouse', 'archive.org', 'youtube.com',
  'facebook.com', 'twitter.com', 'x.com', 'wikipedia'];
const portalHits = new Map();
(function scanPortals(dir = DIST, rel = '') {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) { scanPortals(full, r); continue; }
    if (!e.name.endsWith('.html')) continue;
    let raw = fs.readFileSync(full, 'utf8');
    raw = raw.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
    const text = raw.replace(/<[^>]*>/g, ' ').replace(/&[a-z]+;/gi, ' ').toLowerCase();
    const found = PORTALS.filter((p) => text.includes(p));
    const domains = [...new Set((text.match(/\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|org|net|sa|ae|cloud|io|dev|co|in|info|edu|me|app|site|xyz|tv)\b/g) || []))];
    if (domains.length) found.push(...domains.map((d) => 'domain:' + d));
    if (found.length) portalHits.set(r, found);
  }
})();
if (portalHits.size) {
  console.error(`\nFAIL: ${portalHits.size} page(s) name a website. Kitab, author or scholar only.`);
  for (const [r, f] of [...portalHits].slice(0, 40)) console.error('  -', r, '→', f.join(', '));
  if (process.env.PORTALS_STRICT) throw new Error(`${portalHits.size} page(s) contain a website name`);
}
console.log(`Built ${pages.length} pages + ${SECTIONS.length} sections + home → dist/`);

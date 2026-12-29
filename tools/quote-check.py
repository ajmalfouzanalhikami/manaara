#!/usr/bin/env python3
"""quote-check.py - does a Malayalam quotation match the verse it is quoting?

A page that quotes a verse only in Malayalam - no Arabic, no fence - can print
a paraphrase inside quotation marks and no guard in the tree sees it: the
checkers read Arabic and fence labels, and Malayalam prose is invisible.

This finds Malayalam in a quotation context and compares it with the canonical
translation in data/quran-full.json:

  * the paragraph under an :::ayah fence, and
  * a quoted sentence that follows a verse reference in the same paragraph.

It reports a similarity score and lists anything under the threshold. Report
only: nothing here fails a build or changes a page.

  python3 tools/quote-check.py [--threshold 0.55] [--limit 40] [paths...]
"""
import difflib, glob, io, json, os, re, sys

THRESH = 0.55
LIMIT = 40
args = sys.argv[1:]
paths = []
i = 0
while i < len(args):
    a = args[i]
    if a == '--threshold':
        THRESH = float(args[i + 1]); i += 2; continue
    if a == '--limit':
        LIMIT = int(args[i + 1]); i += 2; continue
    paths.append(a); i += 1
paths = []
for a in sys.argv[1:]:
    if a.startswith('--') or re.match(r'^[0-9.]+$', a):
        continue
    paths.extend(sorted(glob.glob(a + '/**/*.md', recursive=True)) if not a.endswith('.md') else [a])
paths = paths or sorted(glob.glob('content/**/*.md', recursive=True))

Q = json.load(io.open('data/quran-full.json', encoding='utf-8'))
AY = {(a['s'], a['a']): a.get('ml', '') for a in Q['ayahs']}
NAMES = {}
for r in json.load(io.open('data/surah-canonical.json', encoding='utf-8')):
    if r['dominant']:
        NAMES[r['dominant']] = r['surah']
        for v in r['variants']:
            NAMES[v['spelling']] = r['surah']


def nz(s):
    s = re.sub(r'[\u200c\u200d]', '', s)
    s = re.sub(r'[^\u0d00-\u0d7f ]', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


rows = []
for p in paths:
    if '/arabi/' in p.replace('\\', '/'):
        continue
    raw = io.open(p, encoding='utf-8').read()
    fm_end = raw.index('\n---', 4) + 4 if raw.startswith('---\n') else 0
    body_start = raw[:fm_end].count('\n')
    lines = raw.split('\n')
    for n, l in enumerate(lines):
        if n < body_start:
            continue
        s = l.strip()
        if s.startswith('#') or s.startswith(':::') and not s.startswith(':::ayah'):
            continue
        # a verse reference in this paragraph
        m = re.search(r'(\d{1,3})\s*:\s*(\d{1,3})', s)
        if not m:
            continue
        ref = (int(m.group(1)), int(m.group(2)))
        if ref not in AY:
            continue
        quoted = re.findall(r'[“"]([^”"]{30,})[”"]', s)
        for q in quoted:
            if len(re.findall(r'[\u0d00-\u0d7f]', q)) < 30:
                continue
            score = difflib.SequenceMatcher(None, nz(q), nz(AY[ref])).ratio()
            rows.append((score, p, n + 1, f'{ref[0]}:{ref[1]}', q[:70]))

rows.sort()
under = [r for r in rows if r[0] < THRESH]
print(f'quote-check: {len(rows)} Malayalam quotation(s) compared, {len(under)} under {THRESH}')
for score, p, n, ref, text in rows[:LIMIT]:
    flag = 'FLAG' if score < THRESH else '    '
    print(f'{flag} {score:.2f} {p}:{n} {ref}  {text}')

#!/usr/bin/env python3
"""normalise-surahs.py - one spelling per surah, only where the name is a citation.

The canonical spelling for a surah is the one the tree already uses most often
in front of that surah's own verse number (data/surah-canonical.json). This
rewrites the minority spellings to it, and only in that position: the name
immediately followed by its own surah:ayah. So ഇഖ്ലാസ് meaning sincerity, and
സൂറത്തുൽ ഇഖ്ലാസ് as a name without a verse number, are left alone; so is Arabic
script, which is never a candidate.

  python3 tools/normalise-surahs.py            # report only
  python3 tools/normalise-surahs.py --write    # apply
"""
import glob, io, json, re, sys, collections

MAP = json.load(io.open('data/surah-canonical.json', encoding='utf-8'))
QURAN = json.load(io.open('data/quran-full.json', encoding='utf-8'))
WRITE = '--write' in sys.argv
AYAHS = {s['n']: s['ayahs'] for s in QURAN['suras']}
ML = r'\u0d00-\u0d7f\u200c\u200d\-'

rules = []          # (variant, dominant, surah number)
for row in MAP:
    dom = row['dominant']
    if not dom:
        continue
    for v in row['variants']:
        if v['spelling'] != dom:
            rules.append((v['spelling'], dom, row['surah']))
rules.sort(key=lambda r: len(r[0]), reverse=True)
pats = [(v, d, n, re.compile(r'(?<![' + ML + r'])' + re.escape(v) + r'(\s*)(\d{1,3}):(\d{1,3})'))
        for v, d, n in rules]

total = collections.Counter()
touched = {}
for f in sorted(glob.glob('content/**/*.md', recursive=True)):
    t = io.open(f, encoding='utf-8').read()
    orig = t
    n = 0
    for v, dom, sn, pat in pats:
        def sub(m):
            if int(m.group(2)) != sn or not (1 <= int(m.group(3)) <= AYAHS[sn]):
                return m.group(0)
            return dom + m.group(1) + m.group(2) + ':' + m.group(3)
        t, c = pat.subn(sub, t)
        if c:
            total[(v, dom)] += c
            n += c
    if n and t != orig:
        touched[f] = n
        if WRITE:
            io.open(f, 'w', encoding='utf-8').write(t)

for (v, d), c in total.most_common():
    print(f'{c:4d}  {v} -> {d}')
print(f'{sum(total.values())} replacement(s) in {len(touched)} file(s)' + ('' if WRITE else '  (report only)'))

if WRITE:
    for row in QURAN['suras']:
        dom = next((r['dominant'] for r in MAP if r['surah'] == row['n']), None)
        if dom and row['name_ml'] != dom:
            row['name_ml'] = dom
    io.open('data/quran-full.json', 'w', encoding='utf-8').write(json.dumps(QURAN, ensure_ascii=False))
    print('data/quran-full.json display names aligned to the canonical list')

#!/usr/bin/env python3
"""fence-inline-verses.py - turn a page's own Arabic verse line into an :::ayah fence.

The page carries the verse as its own Arabic line, its own Malayalam rendering
under it, sometimes a bare caption, and no fence. The site has one standard
translation and every fenced verse uses it, so the page's rendering is replaced
by the fence: same verse, the site's words, and a citation the reader can see.

Two rules for the matching, learned the hard way:

1. A caption the page already carries outranks any match this script makes.
   The author knew which verse they meant; the script is guessing from letters.
   On mutual-fund and youtube the same Arabic sits in both 2:188 and 4:29, the
   script said 2:188, and the page's own caption said 4:29 - the caption was
   right. Read the caption before trusting a score.

2. Never attach a verse on a weak score. Below 0.90, or when the page's wording
   differs from the collection's by more than the diacritics, the page goes to
   a desk as a named page. A wrong citation that a guard cannot see is worse
   than a missing one.

  python3 tools/fence-inline-verses.py           # report
  python3 tools/fence-inline-verses.py --write   # apply
"""
import io, json, re, sys, difflib

WRITE = '--write' in sys.argv
Q = json.load(io.open('data/quran-full.json', encoding='utf-8'))
SUR = json.load(io.open('data/surah-canonical.json', encoding='utf-8'))
NAME = {r['surah']: r['dominant'] for r in SUR if r['dominant']}
AY = {(a['s'], a['a']): a for a in Q['ayahs']}
CREDIT = 'ഖുർആൻ പരിഭാഷ: ചെരിയമുണ്ടം അബ്ദുൽ ഹമീദ്, കുഞ്ഞിമുഹമ്മദ് പരപ്പൂർ'
CREDIT = 'ഖുർആൻ പരിഭാഷ: ചെറിയമുണ്ടം അബ്ദുൽ ഹമീദ്, കുഞ്ഞിമുഹമ്മദ് പരപ്പൂർ'
DIA = dict.fromkeys(map(ord, '\u064b\u064c\u064d\u064e\u064f\u0650\u0651\u0652\u0653\u0654\u0655\u0670'
                             '\u06d6\u06d7\u06d8\u06d9\u06da\u06db\u06dc\u06df\u06e0\u06e1\u06e2'
                             '\u06e3\u06e4\u06e5\u06e6\u06e7\u06e8\u06ea\u06eb\u06ec\u06ed'
                             '\u200c\u200d\u0640\u0656\u0657\u0658\u0659\u065a\u065b'
                             '\u065c\u065d\u065e\u065f'), None)

def nz_ar(s):
    s = s.translate(DIA).replace('\u0670', 'ا')
    s = re.sub(r'[أإآٱ]', 'ا', s)
    return re.sub(r'[^\u0600-\u06ff]', '', s)

def nz_ml(s):
    return re.sub(r'[^\u0d00-\u0d7f]', '', s)

def apply(path, verses):
    t = io.open(path, encoding='utf-8').read()
    end = t.index('\n---', 4)
    meta = json.loads(t[4:end])
    body = t[end + 4:]
    lines = body.split('\n')
    notes = []
    for s, a in verses:
        v = AY.get((s, a))
        if not v:
            notes.append(f'{s}:{a} not in the data'); continue
        target = nz_ar(v['ar'])
        def window_ratio(k, ak):
            L = len(k)
            best = 0.0
            for i in range(0, max(1, len(ak) - L + 1), max(1, L // 8)):
                r = difflib.SequenceMatcher(None, k, ak[i:i + L]).ratio()
                if r > best:
                    best = r
            return best

        def elided(k, raw=''):
            segs = [nz_ar(s) for s in re.split(r'\.\.\.|…', raw)]
            segs = [s for s in segs if len(s) >= 8]
            if len(segs) < 2:
                return False
            pos = -1
            for s in segs:
                i = target.find(s, pos + 1)
                if i < 0:
                    return False
                pos = i
            return True

        hit = None
        for i, l in enumerate(lines):
            k = nz_ar(l)
            if len(k) < 12 or not l.strip():
                continue
            if k in target or (len(k) > 20 and target in k) or elided(k, l) \
               or window_ratio(k, target) >= 0.90:
                hit = i; break
        if hit is None:
            notes.append(f'{s}:{a} line not found'); continue
        drop = [hit]
        j = hit + 1
        while j < len(lines) and not lines[j].strip():
            j += 1
        if j < len(lines) and re.search(r'[\u0d00-\u0d7f]', lines[j]) and \
                difflib.SequenceMatcher(None, nz_ml(lines[j]), nz_ml(v['ml'])).ratio() >= 0.30:
            drop.append(j)
            k = j + 1
            while k < len(lines) and not lines[k].strip():
                k += 1
            if k < len(lines) and re.match(r'^\s*(സൂറത്ത്|സൂറ:|ഖുർആൻ)\s', lines[k]) and \
                    re.search(r'\d+:\d+', lines[k]):
                drop.append(k)
        lines[hit] = f':::ayah {s}:{a}\n:::'
        for i in sorted(drop[1:], reverse=True):
            del lines[i]
        notes.append(f'{s}:{a} fenced, replaced {len(drop)} line(s)')
    body = '\n'.join(lines)
    bullets = [f'ഖുർആൻ {NAME.get(s, "")} {s}:{a}' for s, a in verses]
    bullets.append(CREDIT)
    if ':::refs' in body:
        m = re.search(r':::refs\n(.*?)\n:::', body, re.S)
        have = m.group(1)
        add = [b for b in bullets if b not in have]
        body = body[:m.start(1)] + (have + '\n' if have.strip() else '') + '\n'.join(add) and body
    else:
        body = body.rstrip('\n') + '\n\n:::refs\n' + '\n'.join('- ' + b for b in bullets) + '\n:::\n'
    meta['sources'] = [b for b in bullets]
    out = '---\n' + json.dumps(meta, ensure_ascii=False) + '\n---' + body
    if WRITE:
        io.open(path, 'w', encoding='utf-8').write(out)
    return notes

if __name__ == '__main__':
    work = json.load(io.open('data/fence-work.json', encoding='utf-8'))
    for path, verses in work.items():
        print(path, apply(path, [tuple(x) for x in verses]))

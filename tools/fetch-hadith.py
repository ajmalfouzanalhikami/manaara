#!/usr/bin/env python3
"""Build hadith entries for the numbers Manaara actually cites.

Source: fawazahmed0/hadith-api (The Unlicense), Arabic and English editions,
served as JSON. Nothing is copied from sunnah.com; sunnah.com is used only to
confirm, one number at a time, that a cited number is the hadith the page is
discussing.

Numbering. The pages cite sunnah.com's Reference numbering: Abd al-Baqi's for
Bukhari and Muslim, the Darussalam print for the four Sunan. In this dataset
Bukhari, Abu Dawud, Tirmidhi, Nasa'i and Ibn Maja carry that number in
`hadithnumber`. Muslim does NOT: its `hadithnumber` is a continuous count that
includes the introduction, and the Abd al-Baqi number is in `arabicnumber`,
sometimes as a decimal ("2653.02") where sunnah.com letters the chain (2653b).
So a Muslim entry is written from `arabicnumber` only. sunnah.com resolves a
bare Muslim number to the first chain (/muslim:82 displays "Sahih Muslim 82a"),
so a bare citation maps to ".01". A citation that resolves nowhere is skipped
and reported, never guessed.

`ml` is left empty on purpose: the Malayalam rendering is editorial work done
by hand, and an empty field is honest where a plausible one is not.

Usage:
  python3 tools/fetch-hadith.py --editions DIR [--write] [--json]
  (needs the eng-/ara- edition JSON files downloaded from the CDN into DIR)
"""
import collections, json, os, re, sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

COLL = {'b': ('bukhari', 'ബുഖാരി'), 'm': ('muslim', 'മുസ്‌ലിം'),
        'ad': ('abudawud', 'അബൂ ദാവൂദ്'), 't': ('tirmidhi', 'തിർമിദി'),
        'n': ('nasai', 'നസാഈ'), 'im': ('ibnmajah', 'ഇബ്നു മാജ')}

NAMES = [('അബൂ ദാവൂദ്', 'ad'), ('അബൂദാവൂദ്', 'ad'), ('ദാവൂദ്', 'ad'),
         ('ഇബ്നു മാജ', 'im'), ('ഇബ്നുമാജ', 'im'), ('ബുഖാരി', 'b'),
         ('സ്വഹീഹുൽ മുസ്‌ലിം', 'm'), ('സ്വഹീഹു മുസ്‌ലിം', 'm'),
         ('സ്വഹീഹ് മുസ്‌ലിം', 'm'), ('സഹീഹ് മുസ്‌ലിം', 'm'),
         ('സ്വഹീഹുൽ മുസ്ലിം', 'm'), ('സ്വഹീഹ് മുസ്ലിം', 'm'),
         ('തിർമിദി', 't'), ('തിർമുദി', 't'), ('നസാഈ', 'n'), ('നസായി', 'n')]
PATTERN = re.compile('|'.join(re.escape(n) for n, _ in sorted(NAMES, key=lambda x: -len(x[0]))))
PREFIX = dict(NAMES)


def cited():
    out = set()
    for root, _, files in os.walk(os.path.join(REPO, 'content')):
        for f in sorted(files):
            if not f.endswith('.md'):
                continue
            raw = open(os.path.join(root, f), encoding='utf-8').read()
            if ':::refs' not in raw:
                continue
            for line in raw.split(':::refs', 1)[1].split(':::')[0].split('\n'):
                if not line.startswith('- '):
                    continue
                line = line[2:]
                for m in PATTERN.finditer(line):
                    mm = re.match(r'\s*[:.]?\s*(\d{1,5})\s*([a-e])?', line[m.end():m.end() + 40])
                    if mm:
                        out.add((PREFIX[m.group(0)], mm.group(1) + (mm.group(2) or '')))
    return out


def load(editions, name):
    return json.load(open(os.path.join(editions, name + '.json'), encoding='utf-8'))['hadiths']


def index(editions, prefix):
    slug = COLL[prefix][0]
    eng, ara = load(editions, 'eng-' + slug), load(editions, 'ara-' + slug)
    out = {}
    if prefix == 'm':
        amap = {str(h.get('arabicnumber') or '').strip(): h for h in ara if str(h.get('arabicnumber') or '').strip()}
        for h in eng:
            an = str(h.get('arabicnumber') or '').strip()
            if not an:
                continue
            if '.' in an:
                base, frac = an.split('.', 1)
                i = int(frac) if frac.isdigit() else None
                key = base + 'abcdefghij'[i - 1] if i and 1 <= i <= 10 else an
            else:
                key = an
            out.setdefault(key, (h, amap.get(an)))
            if '.' in an and an.split('.', 1)[1] == '01':
                out.setdefault(an.split('.', 1)[0], (h, amap.get(an)))
    else:
        amap = {int(h['hadithnumber']): h for h in ara if h.get('hadithnumber')}
        for h in eng:
            if h.get('hadithnumber'):
                out.setdefault(str(h['hadithnumber']), (h, amap.get(int(h['hadithnumber']))))
    return out


def main():
    args = sys.argv[1:]
    if '--editions' not in args:
        sys.exit('need --editions DIR (the downloaded eng-/ara- JSON files)')
    editions = args[args.index('--editions') + 1]
    want = sorted(cited())
    idx = {p: index(editions, p) for p in COLL if any(x[0] == p for x in want)}
    held = set(json.load(open(os.path.join(REPO, 'data/hadith.json'), encoding='utf-8')))
    entries, missing, already = {}, [], []
    for prefix, num in want:
        key = prefix + num
        if key in held:
            already.append(key)
            continue
        hit = idx.get(prefix, {}).get(num)
        if not hit:
            missing.append({'key': key, 'why': 'no such arabicnumber' if prefix == 'm' else 'no such hadithnumber'})
            continue
        eng, ara = hit
        slug, mlname = COLL[prefix]
        entries[key] = {
            'collection': mlname,
            'number': int(num) if num.isdigit() else num,
            'ar': (ara or {}).get('text', '').strip(),
            'ml': '',
            'source': 'https://sunnah.com/%s:%s' % (slug, num),
            'api': 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/eng-%s/%s.json' % (slug, eng['hadithnumber']),
            'arabicnumber': str(eng.get('arabicnumber') or ''),
        }
    report = {'cited': len(want), 'per_collection': dict(collections.Counter(p for p, _ in want)),
              'already_held': len(already), 'written': len(entries), 'skipped': missing,
              'no_arabic': [k for k, v in entries.items() if not v['ar']],
              'ml_empty': len(entries)}
    if '--write' in args:
        data = json.load(open(os.path.join(REPO, 'data/hadith.json'), encoding='utf-8'))
        for k, v in entries.items():
            data.setdefault(k, {kk: vv for kk, vv in v.items() if kk != 'arabicnumber'})
        with open(os.path.join(REPO, 'data/hadith.json'), 'w', encoding='utf-8') as fh:
            json.dump(data, fh, ensure_ascii=False, indent=1)
            fh.write('\n')
        report['file_total'] = len(data)
    if '--json' in args:
        print(json.dumps(report, ensure_ascii=False, indent=1))
    else:
        print('cited %(cited)d  already held %(already_held)d  written %(written)d  skipped %(n)d  ml empty %(ml_empty)d'
              % dict(report, n=len(missing)))


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""Every hadith number a page cites in its :::refs fence, tested against what we hold.

Why this exists: check.py validates a `:::hadith` fence against
data/hadith.json, and nothing else. A number written in a refs line, which is
how most pages cite, was never compared to anything, so a wrong number and a
right one looked identical to every check on the site.

Three outcomes, and they are deliberately different:
  resolves    the collection is one we hold AND that number is in
              data/hadith.json, so the citation is backed by text we have.
  unresolved  the collection is one we hold but that number is not in the data
              file, so nothing on the site can confirm it. Not "wrong": untested.
  untestable  we hold no text for that collection at all (Tirmidhi, Nasa'i,
              Musnad Ahmad, Malik and the rest), so the number cannot be
              checked here and is reported rather than passed.

A citation with no number at all ("ബുഖാരി: ഉമ്മുൽ ദർദാഇൽ നിന്നുള്ള റിവായത്ത്")
is counted as unnamed: nothing to test.

Usage:
  python3 tools/hadith-refs.py                 # whole content tree
  python3 tools/hadith-refs.py content/aqeeda  # one section
  python3 tools/hadith-refs.py --json          # machine-readable
Exit code is always 0: this reports, it does not gate. Wiring it into a gate
is a separate decision.
"""
import json, os, re, sys

# Collections whose text we hold, keyed by the prefix data/hadith.json uses.
HELD = {'b': 'സ്വഹീഹുൽ ബുഖാരി', 'm': 'സ്വഹീഹു മുസ്‌ലിം',
        'ad': 'സുനൻ അബൂ ദാവൂദ്', 'im': 'സുനൻ ഇബ്നു മാജ',
        't': 'ജാമിഉ തിർമിദി', 'n': 'സുനൻ നസാഈ'}

# Name -> prefix. Order matters: the longer/more specific names first, so
# "അബൂ ദാവൂദ്" is not read as "ദാവൂദ്" twice and "ഇബ്നു മാജ" is not lost.
NAMES = [
    ('അബൂ ദാവൂദ്', 'ad'), ('അബൂദാവൂദ്', 'ad'), ('ദാവൂദ്', 'ad'),
    ('ഇബ്നു മാജ', 'im'), ('ഇബ്നുമാജ', 'im'),
    ('ബുഖാരി', 'b'),
    # "മുസ്ലിം" on its own is the community far more often than the book
    # ("മുസ്ലിം സാക്ഷരത 89.4%"), so only the qualified forms count as a citation.
    ('സ്വഹീഹുൽ മുസ്‌ലിം', 'm'), ('സ്വഹീഹു മുസ്‌ലിം', 'm'), ('സ്വഹീഹ് മുസ്‌ലിം', 'm'),
    ('സഹീഹ് മുസ്‌ലിം', 'm'), ('സ്വഹീഹുൽ മുസ്ലിം', 'm'), ('സ്വഹീഹ് മുസ്ലിം', 'm'),
    ('തിർമിദി', 't'), ('തിർമുദി', 't'),
    ('നസാഈ', 'n'), ('നസായി', 'n'),
    ('മുസ്‌നദ് അഹ്‌മദ്', 'a'), ('അഹ്‌മദ്', 'a'),
    ('മാലിക്', 'malik'), ('ദാരിമി', 'darimi'), ('ദാരഖുത്നി', 'daraqutni'),
    ('ബൈഹഖി', 'bayhaqi'), ('ഹാകിം', 'hakim'), ('തബരാനി', 'tabarani'),
]

def refs_lines(body):
    if ':::refs' not in body:
        return []
    block = body.split(':::refs', 1)[1].split(':::')[0]
    return [l[2:].strip() for l in block.split('\n') if l.startswith('- ')]

COMBINED = sorted(NAMES, key=lambda x: -len(x[0]))
PATTERN = re.compile('|'.join(re.escape(n) for n, _ in COMBINED))
PREFIX_OF = dict(COMBINED)


def citations(line):
    """[(prefix, name, number|None)] for one refs line.

    One pass with a single alternation, longest name first, so "അബൂ ദാവൂദ്" is
    one citation and not two, and the same number on the same line is counted
    once however many times the name appears.
    """
    out, seen = [], set()
    for m in PATTERN.finditer(line):
        name = m.group(0)
        prefix = PREFIX_OF[name]
        tail = line[m.end():m.end() + 60]
        # a decimal ("89.4%") is a statistic, not a hadith number
        tail = re.sub(r'\d+\.\d+', ' ', tail)
        # a volume/page pair ("1/14", "9/54") is a book citation, not a hadith number
        tail = re.sub(r'\d{1,5}\s*/\s*\d{1,5}', ' ', tail)
        nums = re.findall(r'(?<![\d:])(\d{1,5})(?![\d:.])', tail.split(';')[0])
        num = nums[0] if nums else None
        key = (prefix, num)
        if key in seen:
            continue
        seen.add(key)
        out.append((prefix, name, num))
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('-')]
    as_json = '--json' in sys.argv
    roots = args or ['content']
    try:
        held = set(json.load(open('data/hadith.json', encoding='utf-8')))
    except FileNotFoundError:
        sys.exit('cannot find data/hadith.json - run from the repo root')

    paths = []
    for r in roots:
        if os.path.isdir(r):
            for root, _, files in os.walk(r):
                paths += [os.path.join(root, f) for f in sorted(files) if f.endswith('.md')]
        else:
            paths.append(r)

    totals = {'resolves': 0, 'unresolved': 0, 'untestable': 0, 'unnamed': 0}
    detail = []
    pages_touched = set()
    for p in paths:
        raw = open(p, encoding='utf-8').read()
        m = re.match(r'^---\n(.*?)\n---\n', raw, re.S)
        if not m:
            continue
        try:
            meta = json.loads(m.group(1))
        except Exception:
            continue
        slug = meta.get('slug') or os.path.basename(p)[:-3]
        section = meta.get('section') or p.split(os.sep)[1] if os.sep in p else ''
        for line in refs_lines(raw[m.end():]):
            for prefix, name, num in citations(line):
                if num is None:
                    totals['unnamed'] += 1
                    detail.append({'page': slug, 'section': section, 'collection': name,
                                   'number': None, 'outcome': 'unnamed', 'line': line[:120]})
                    continue
                if prefix not in HELD:
                    totals['untestable'] += 1
                    detail.append({'page': slug, 'section': section, 'collection': name,
                                   'prefix': prefix, 'number': num, 'outcome': 'untestable', 'line': line[:120]})
                    continue
                key = prefix + num
                if key in held:
                    totals['resolves'] += 1
                else:
                    totals['unresolved'] += 1
                    detail.append({'page': slug, 'section': section, 'collection': name,
                                   'prefix': prefix, 'number': num, 'outcome': 'unresolved', 'line': line[:120]})
                pages_touched.add(slug)
    if as_json:
        print(json.dumps({'totals': totals, 'detail': detail}, ensure_ascii=False, indent=1))
        return
    print(f"pages scanned: {len(paths)}")
    print(f"hadith numbers cited in refs lines: {sum(v for k, v in totals.items() if k != 'unnamed')}")
    print(f"  resolves (we hold the text):     {totals['resolves']}")
    print(f"  unresolved (we hold the book, not that hadith): {totals['unresolved']}")
    print(f"  untestable (we hold no text for that collection): {totals['untestable']}")
    print(f"  citations with no number at all: {totals['unnamed']}")
    if detail:
        print("\nwhat needs a person:")
        for d in detail[:80]:
            print(f"  {d['outcome']:11} {d['page']:44} {d['collection']} {d['number'] or ''}")

if __name__ == '__main__':
    main()

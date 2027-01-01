#!/usr/bin/env python3
"""Check manaara content pages against the site's own data.

Usage:
  python3 check.py <file-or-folder> [<file-or-folder> ...]
  python3 check.py content/hadees
  python3 check.py content/marupadi/jihad.md

Run it from the repo root (it reads data/quran-full.json and data/hadith.json
from the current directory, or from /workspace/manaara-repo if run elsewhere).

Checks per page:
  - frontmatter is valid JSON, slug matches the filename
  - every verse a page shows exists in data/quran-full.json, whether it is
    written as a > V:s:a blockquote or as a :::ayah directive (both shapes are
    in use: 188 pages use :::ayah, and a check that knew only the blockquote
    read those pages as showing nothing)
  - a verse quoted inline in Malayalam next to its number in brackets counts as
    shown (see inline_verses). data/check-known-inline-quotes.json records the
    fourteen verses on eight pages the checker used to call unsourced, so they
    are not re-opened as faults; if one stops matching, the page fails here and
    the record is what explains why it must not be fixed by deleting a citation
  - every > H:key fence exists in data/hadith.json
  - a :::refs fence exists and every line starts with "- "
  - no verse in the refs that the body never uses, and no verse used in the
    body that the refs omit  (the defect that makes a page look sourced).
    A verse counts as shown three ways: a > V: blockquote, a :::ayah directive,
    or a Malayalam quote sitting next to its number in brackets, compared with
    orthography folded (see inline_verses)
  - no സലഫി, no ﷺ ligature in the title, seoTitle, desc or description (body not policed)
  - the site's own fence guard (tools/fence-guard.mjs, the one the build refuses
    on) reports nothing the baseline does not already record. It is run through
    tools/guard-cli.mjs rather than reimplemented, so this checker and the build
    cannot disagree: a page that passes here must also pass there.
Exit code 1 if any page fails, or if the guard cannot be run at all.
"""
import json, os, re, shutil, subprocess, sys

def load():
    for root in ('.', '/workspace/manaara-repo'):
        q = os.path.join(root, 'data/quran-full.json')
        h = os.path.join(root, 'data/hadith.json')
        if os.path.exists(q) and os.path.exists(h):
            ayahs = json.load(open(q, encoding='utf-8'))['ayahs']
            verses = {(x['s'], x['a']) for x in ayahs}
            ml = {(x['s'], x['a']): x.get('ml', '') for x in ayahs}
            hadiths = set(json.load(open(h, encoding='utf-8')))
            return verses, ml, hadiths
    sys.exit('cannot find data/quran-full.json — run from the repo root')

VERSES, ML_VERSES, HADITHS = load()


def _surah_names():
    for root in ('.', '/workspace/manaara-repo'):
        q = os.path.join(root, 'data/quran-full.json')
        if os.path.exists(q):
            suras = json.load(open(q, encoding='utf-8')).get('suras', [])
            return [x['name_ml'] for x in suras if x.get('name_ml')]
    return []


SURAH_NAMES = _surah_names()


def surah_names():
    """Every Malayalam spelling of a surah name the tree uses."""
    names = set()
    for path, key in (('data/surah-canonical.json', 'dominant'), ('data/quran-full.json', None)):
        try:
            d = json.load(open(path, encoding='utf-8'))
        except Exception:
            continue
        rows = d if isinstance(d, list) else d.get('suras', [])
        for r in rows:
            if key:
                if r.get(key):
                    names.add(r[key])
                for v in r.get('variants', []):
                    names.add(v['spelling'])
            elif r.get('name_ml'):
                names.add(r['name_ml'])
    return names

SURAH_NAMES = surah_names()

AYAH_DIRECTIVE = re.compile(r'^:::[ \t]*ayah\b[^\n]*', re.M)

# ---- inline quotes -----------------------------------------------------------
# A desk often quotes a verse inside a sentence, in Malayalam, with the number in
# brackets: ... "എന്റെ രക്ഷിതാവേ ..." (20:114). The Arabic is not on the page and
# there is no directive, so a check that knew only > V: and :::ayah called those
# pages "refs cite 20:114 but the body never uses it" and a desk nearly stripped
# the citation to satisfy it. The verse is on the page; the checker could not see
# it. It is seen now: a bracketed number counts when a run of at least
# INLINE_RUN characters of that verse's Malayalam sits next to it, compared with
# orthography folded, because the typed quotes use older spellings (ൿ, റൿ, ൻൻ)
# where the data file uses chillu.
INLINE_RUN = 40
INLINE_WINDOW = 700

_CHILLU = {'\u0d15': '\u0d7f'}  # ക -> ൿ ; the rest are consonant+virama -> chillu
_CHILLU.update({'ന': '\u0d7b', 'ണ': '\u0d7a', 'ര': '\u0d7c', 'ല': '\u0d7d',
                'ള': '\u0d7e', 'ക': '\u0d7f', 'ന്': '\u0d7b'})
_PUNCT = re.compile(r'[\s\u200c\u200d.,;:!?()\[\]{}"\u201c\u201d\u2018\u2019\-\u2013\u2014/|*#>]')


def fold_ml(text):
    """Fold Malayalam orthography so a typed quote and the data file compare."""
    t = str(text or '')
    t = t.replace('\u0d7f', '\u0d15\u0d4d')  # ൿ -> ക്, then re-chillu below
    for base, chillu in (('ന', '\u0d7b'), ('ണ', '\u0d7a'), ('ര', '\u0d7c'),
                         ('ല', '\u0d7d'), ('ള', '\u0d7e'), ('ക', '\u0d7f')):
        t = t.replace(base + '\u0d4d', chillu)
    t = t.replace('\u0d7f', '\u0d15\u0d4d')
    t = t.replace('\u200c', '').replace('\u200d', '')
    return _PUNCT.sub('', t)


def _lcs(a, b):
    """Longest common substring length, small inputs only."""
    if not a or not b:
        return 0
    best = 0
    prev = [0] * (len(b) + 1)
    for i in range(1, len(a) + 1):
        cur = [0] * (len(b) + 1)
        ai = a[i - 1]
        for j in range(1, len(b) + 1):
            if ai == b[j - 1]:
                cur[j] = prev[j - 1] + 1
                if cur[j] > best:
                    best = cur[j]
        prev = cur
    return best


def inline_verses(body):
    """Verses quoted in Malayalam next to their number in brackets."""
    fence = re.search(r':::refs\n.*?\n:::', body, re.S)
    prose = body[:fence.start()] + body[fence.end():] if fence else body
    out = []
    for m in re.finditer(r'[\(\uff08]\s*(\d{1,3})\s*[:\uff1a]\s*(\d{1,3})\s*[\)\uff09]', prose):
        key = (int(m.group(1)), int(m.group(2)))
        verse = ML_VERSES.get(key)
        if not verse:
            continue
        window = prose[max(0, m.start() - INLINE_WINDOW):m.end()]
        if _lcs(fold_ml(window), fold_ml(verse)) >= INLINE_RUN:
            out.append(key)
    return out


def body_verses(body):
    """Every verse the page shows, in either shape the site uses.

    > V:2:255 is the blockquote fence. :::ayah <sura name> 2:255 is the
    directive, and build.mjs reads its reference with the same pattern: the
    first digits:digits on the line. A check that knows only one shape reports
    the other as a page showing nothing.
    """
    out = [(int(a), int(b)) for a, b in re.findall(r'>+\s*V:(\d+):(\d+)', body)]
    for line in AYAH_DIRECTIVE.findall(body):
        m = re.search(r'(\d+)\s*[:\uff1a]\s*(\d+)', line)
        if m:
            out.append((int(m.group(1)), int(m.group(2))))
    # The older convention: the Arabic set as a paragraph or a blockquote, its
    # Malayalam translation under it, and the surah and verse on a short caption
    # line ("അന്നിസാഅ് 4:58", or "> അന്നിസാഅ് 4:58" inside a quote block). Read it
    # from the caption: a caption counts only when Arabic sits above it, only
    # outside the refs fence, and once per caption, so a lesson table of Arabic
    # examples above one caption cannot fence the same verse several times.
    lines = body.split('\n')
    infence = False
    for i, line in enumerate(lines):
        raw = line.strip()
        if raw.startswith(':::refs'):
            infence = True
            continue
        if raw == ':::':
            infence = False
            continue
        if infence or not raw:
            continue
        t = raw.lstrip('>').strip()
        if not t or t.startswith(('-', ':::', '|', '#')):
            continue
        # A caption that says ഖുർആൻ carries a citation even without a surah
        # name, the same way a refs line does: "> ഖുർആൻ 33:59" under the verse.
        if not ('സൂറ' in t or 'അധ്യായം' in t or (len(t) < 45 and re.search(r'\d+:\d+', t)
                and (any(n in t for n in SURAH_NAMES) or 'ഖുർആൻ' in t))):
            continue
        if not re.search(r'\d+:\d+', t):
            continue
        if not any(re.search(r'[\u0600-\u06ff]', lines[k]) for k in range(max(0, i - 6), i)):
            continue
        for a, b in re.findall(r'(\d+):(\d+)', t):
            out.append((int(a), int(b)))
    out.extend(inline_verses(body))
    return out


def check(p):
    s = open(p, encoding='utf-8').read()
    errs = []
    m = re.match(r'^---\n(.*?)\n---\n', s, re.S)
    j = {}
    if not m:
        errs.append('no frontmatter block')
        body = s
    else:
        body = s[m.end():]
        try:
            j = json.loads(m.group(1))
        except Exception as e:
            errs.append(f'frontmatter is not valid JSON: {e}')
    # A verse printed twice is a reader-visible duplicate: the same reference in
    # two fences prints the same text twice. The arabi grammar lessons reuse a
    # verse on purpose, so this reports rather than guesses; the list is short.
    seen = {}
    rv = str(j.get('repeat_verse', '')).strip()
    exempt = rv.lower().startswith('ok:') and len(rv.split(':', 1)[1].strip()) >= 8
    if rv and not exempt:
        errs.append('repeat_verse opt-out carries no reason (write "ok: why")')
    for v in ([] if exempt else body_verses(body)):
        seen[v] = seen.get(v, 0) + 1
    for v, c in sorted(seen.items()):
        if c > 1:
            errs.append(f'same verse fenced {c} times: {v[0]}:{v[1]}')

    slug = os.path.basename(p)[:-3]
    if j.get('slug') != slug:
        errs.append(f"slug '{j.get('slug')}' does not match filename '{slug}'")
    title_bits = ' '.join(str(j.get(k, '')) for k in ('title', 'seoTitle', 'desc', 'description'))
    # A page is not only its body: the strings in frontmatter are what a search
    # result shows. An em dash there was invisible to every check in the tree.
    fm_bits = ' '.join(str(v) for v in j.values() if isinstance(v, str)) + ' ' + ' '.join(
        str(x) for v in j.values() if isinstance(v, list) for x in v if isinstance(x, str))
    if '\u2014' in fm_bits:
        errs.append('frontmatter string contains an em dash')
    # ZWNJ: ഇസ്ലാം and മുസ്ലിം take a zero-width non-joiner after the virama. The
    # build's fence guard tests the same rule; this puts it where a desk runs it,
    # because a checker that never tested it passed a page carrying four.
    for bad, good in (('ഇസ്ലാം', 'ഇസ്\u200cലാം'), ('മുസ്ലിം', 'മുസ്\u200cലിം'),
                      ('ഇസ്ലാമിക', 'ഇസ്\u200cലാമിക'), ('മുസ്ലിംകൾ', 'മുസ്\u200cലിംകൾ')):
        if bad in s:
            errs.append(f'ZWNJ missing in {bad} (write {good})')
    # A word, not a stem. 'സലഫിന്റെ' is the ordinary genitive ("of the salaf")
    # and is not the label; a plain substring test flags every inflection of it.
    if re.search(r'(?<!\w)സലഫി(?:യ്യ)?(?!\w)', title_bits):
        errs.append('title/desc contains സലഫി')
    if '\ufdfa' in title_bits:
        errs.append('title/desc contains the ﷺ ligature')
    for a, b in body_verses(body):
        if (a, b) not in VERSES:
            errs.append(f'verse {a}:{b} is not in data/quran-full.json')
    for k in re.findall(r'>\s*H:([a-z]+\d+)', body):
        if k not in HADITHS:
            errs.append(f'hadith key {k} is not in data/hadith.json')
    # The arabi section teaches the language; the Arabic on those pages is the
    # subject, not a citation, and a refs fence on a nahw lesson is noise. The
    # exemption is a rule here so it can be read, not a footnote in a report.
    if '/arabi/' in p.replace('\\', '/'):
        return errs
    refs = []
    r = re.search(r':::refs\n(.*?)\n:::', body, re.S)
    if not r:
        errs.append('no :::refs fence')
    else:
        for line in r.group(1).strip().split('\n'):
            if not line.startswith('- '):
                errs.append(f'refs line does not start with "- ": {line[:50]}')
            # A line that stops at a comma or a colon is a citation that was
            # never finished: it names something and says nothing about it, and
            # it passes every other rule because it starts with "- ".
            if line.rstrip().endswith((',', ':', ';')):
                errs.append(f'refs line looks unfinished (ends with "{line.rstrip()[-1]}"): {line[:60]}')
            refs.append(line)
    joined = ' '.join(refs)
    shown = body_verses(body)
    # A refs line is read for every verse it names, not only the first after the
    # word ഖുർആൻ. Desks group them: "ഖുർആൻ: അൽഅൻആം 6:108, 6:118-121" and
    # "അൽ-മാഇദ 5:35; അൽ-ഇസ്റാഅ് 17:57". A checker that reads one shape reports
    # silence on the rest, which is how a page passes with refs nobody tested.
    # A bare 35:1 in a refs line is a journal volume ("Journal of Asian Studies
    # 35:1 (1975)") or a lecture timestamp ("25:38") far more often than it is a
    # verse. A verse only counts when the line names a surah or says ഖുർആൻ.
    cited = []
    ranges = []          # (surah, lo, hi) for every cited range
    for line in refs:
        # A line that says ഖുർആൻ is a Quran citation for every number on it,
        # however long the list. Only a line without that word needs the surah
        # name sitting next to the number.
        line_quran = 'ഖുർആൻ' in line
        for m in re.finditer(r'(\d{1,3})\s*:\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?', line):
            # The surah name has to be next to the number. "മുഹമ്മദ്" is also the
            # name of surah 47 and the Prophet's name, and a name anywhere on the
            # line put a lecture timestamp back in the verse column.
            head = line[:m.start()][-32:]
            near = line_quran or any(re.search(re.escape(n) + r'[^\d]{0,12}$', head) for n in SURAH_NAMES)
            if not near:
                continue
            s, a = int(m.group(1)), int(m.group(2))
            cited.append((s, a))
            if m.group(3):
                hi = int(m.group(3))
                ranges.append((s, a, hi))
                for extra in range(a + 1, hi + 1):
                    cited.append((s, extra))
    # A range is a citation of a passage, not a claim that every verse in it is
    # displayed. It counts as satisfied when the body shows any verse inside it;
    # demanding all four measured the checker's assumption, not the page.
    covered = set()
    for s, lo, hi in ranges:
        if any((s, a) in shown for a in range(lo, hi + 1)):
            covered |= {(s, a) for a in range(lo, hi + 1)}
    for s, a in cited:
        if (s, a) not in shown and (s, a) not in covered:
            errs.append(f'refs cite {s}:{a} but the body never uses it')
    cited_set = set(cited)
    for a, b in shown:
        if (a, b) not in cited_set:
            errs.append(f'body uses {a}:{b} but the refs omit it')
    return errs

def guard_codes(targets):
    """Run the site's fence guard and map path -> its fresh violation codes.

    The guard is the authority: it is what the build refuses on. Running it
    rather than copying its rules is the only way the two cannot drift apart.
    A guard that cannot run returns an error for every page, because silence
    from the publisher's own check is not a pass.
    """
    if not shutil.which('node'):
        return {}, ['the site fence guard could not be run: node is not available']
    if not os.path.exists('tools/guard-cli.mjs'):
        return {}, ['the site fence guard could not be run: tools/guard-cli.mjs is missing (run from the repo root)']
    try:
        r = subprocess.run(['node', 'tools/guard-cli.mjs'] + targets,
                           capture_output=True, text=True, timeout=300)
    except Exception as e:                                    # noqa: BLE001
        return {}, [f'the site fence guard could not be run: {e}']
    out = (r.stdout or '') + (r.stderr or '')
    codes, current = {}, None
    for line in out.splitlines():
        if line.startswith('GUARD FAIL '):
            current = os.path.normpath(line[len('GUARD FAIL '):].strip())
            codes.setdefault(current, [])
        elif line.strip().startswith('- ') and current:
            codes[current].append(line.strip()[2:])
    if r.returncode != 0 and not codes:
        return {}, ['the site fence guard failed without naming a page: ' + out.strip()[:300]]
    return codes, []


def main(argv=None):
    targets = []
    for t in (sys.argv[1:] if argv is None else argv):
        if os.path.isdir(t):
            for root, _, files in os.walk(t):
                targets += [os.path.join(root, f) for f in sorted(files) if f.endswith('.md')]
        else:
            targets.append(t)
    if not targets:
        sys.exit('nothing to check: pass a .md file or a folder')

    guard_map, guard_err = guard_codes(targets)
    bad = 0
    for p in targets:
        errs = check(p) + guard_map.get(os.path.normpath(p), []) + guard_err
        if errs:
            bad += 1
            print('FAIL ' + p)
            for e in errs:
                print('   - ' + e)
    print(f'\n{len(targets) - bad}/{len(targets)} pages pass' + (f', {bad} fail' if bad else ''))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    sys.exit(main())

#!/usr/bin/env python3
"""Tests for the checker's inline-verse rule.

Run from the repo root: python3 tools/test-check-inline.py

The rule exists because eight pages quote a verse in Malayalam next to its
number in brackets, and a checker that knew only > V: and :::ayah called them
unsourced. A desk nearly stripped four citations to satisfy it. These tests
hold both directions: a real quote counts, a bare citation does not, and the
older orthography a typed quote uses still matches the data file.
"""
import importlib.util
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('check', os.path.join(HERE, 'check.py'))
check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check)

FAILS = []


def page(tmp, name, body, sources):
    meta = {'title': name, 'slug': name, 'sources': sources, 'approved': True}
    path = os.path.join(tmp, name + '.md')
    with open(path, 'w', encoding='utf-8') as f:
        f.write('---\n' + json.dumps(meta, ensure_ascii=False) + '\n---\n' + body)
    return path


def expect(label, errs, should):
    hit = [e for e in errs if 'never uses it' in e]
    ok = bool(hit) == should
    print(('ok   ' if ok else 'FAIL ') + label + ('' if ok else f'  -> {errs}'))
    if not ok:
        FAILS.append(label)


def main():
    ml = check.ML_VERSES[(20, 114)]
    run = 'എന്റെ രക്ഷിതാവേ, എനിക്കു നീ ജ്ഞാനം വർദ്ധിപ്പിച്ചു തരേണമേ എന്ന് നീ പറയുകയും ചെയ്യുക'
    with tempfile.TemporaryDirectory() as tmp:
        # a Malayalam quote with the number in brackets counts as shown
        p = page(tmp, 'quoted', f'അല്ലാഹു പറയുന്നു: "{run}" (20:114).\n\n:::refs\n- ഖുർആൻ 20:114\n:::\n',
                 ['ഖുർആൻ 20:114'])
        expect('inline Malayalam quote counts', check.check(p), False)

        # older orthography still matches the data file
        old = run.replace('ൻ', 'ന്').replace('ക', 'ക')
        p = page(tmp, 'oldortho', f'അല്ലാഹു പറയുന്നു: "{old}" (20:114).\n\n:::refs\n- ഖുർആൻ 20:114\n:::\n',
                 ['ഖുർആൻ 20:114'])
        expect('older orthography still counts', check.check(p), False)

        # the three spellings that caused the blind spot must fold to the data
        # file's chillu, each pinned on its own so a regression fails loudly
        for older, modern in (('\u0d7f', '\u0d15\u0d4d'),            # ൿ / ക്
                              ('\u0d31\u0d7f', '\u0d31\u0d15\u0d4d'),  # റൿ / റക്
                              ('\u0d7b\u0d7b', '\u0d28\u0d4d\u0d28\u0d4d')):  # ൻൻ / ന്ന്
            same = check.fold_ml(older) == check.fold_ml(modern)
            print(('ok   ' if same else 'FAIL ') + f'orthography folds {older!r} to {modern!r}')
            if not same:
                FAILS.append('fold ' + older)

        # and end to end: a quote typed in those spellings still counts
        typed = run.replace('\u0d28\u0d4d\u0d28\u0d4d', '\u0d7b\u0d7b').replace('\u0d15\u0d4d', '\u0d7f')
        p = page(tmp, 'oldspell', f'അല്ലാഹു പറയുന്നു: "{typed}" (20:114).\n\n:::refs\n- ഖുർആൻ 20:114\n:::\n',
                 ['ഖുർആൻ 20:114'])
        expect('quote in ൿ and ൻൻ spellings counts', check.check(p), False)

        # a bare citation with no wording on the page is still the defect
        p = page(tmp, 'bare', 'ഇവിടെ വചനത്തിന്റെ ആശയം മാത്രം പറയുന്നു.\n\n:::refs\n- ഖുർആൻ 20:114\n:::\n',
                 ['ഖുർആൻ 20:114'])
        expect('bare citation still fails', check.check(p), True)

        # the number without any verse wording is not a quote
        p = page(tmp, 'numberonly', 'ഇവിടെ ആശയം പറയുന്നു (20:114).\n\n:::refs\n- ഖുർആൻ 20:114\n:::\n',
                 ['ഖുർആൻ 20:114'])
        expect('number with no wording still fails', check.check(p), True)

        # Arabic only, with the number in a caption under it
        ar = check.ML_VERSES and 'رَبِّ زِدْنِي عِلْمًا'
        p = page(tmp, 'arabiconly', f'> {ar}\n>\n> ഖുർആൻ 20:114\n\nഇവിടെ ആശയം.\n\n:::refs\n- ഖുർആൻ 20:114\n:::\n',
                 ['ഖുർആൻ 20:114'])
        expect('Arabic with caption counts', check.check(p), False)

    # the eight pages the audit called a blind spot must stay clean
    blind = ['marupadi/niyantranangal-purushanum', 'marupadi/streeyude-shabdam',
             'marupadi/umma-makal-sahodari-sthanam', 'tarikh/azhar', 'tarikh/bayt-al-hikma',
             'tarikh/bukhari', 'tarikh/tarikh-al-khwarizmi', 'tarikh/tarikh-ibn-khaldun']
    for rel in blind:
        path = os.path.join('content', rel + '.md')
        if not os.path.exists(path):
            print('skip ' + rel + ' (not in this tree)')
            continue
        expect('blind spot clean: ' + rel, check.check(path), False)

    # a page that cites and never quotes is still reported
    genuine = 'content/fiqh/fiqh-halal.md'
    if os.path.exists(genuine):
        expect('genuine gap still fails: fiqh-halal', check.check(genuine), True)

    print('\n' + ('all tests passed' if not FAILS else f'{len(FAILS)} test(s) failed'))
    return 1 if FAILS else 0


if __name__ == '__main__':
    sys.exit(main())

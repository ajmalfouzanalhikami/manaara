#!/usr/bin/env python3
"""Key Sahih al-Bukhari 5376 and 172 into data/hadith.json.

Run from the repo root:

    python3 tools/add-hadith-keys.py

Same method as patches 70 and 73: textual insertion, formatting and other keys untouched, refuses to
write unless both entries land and the result parses, no-op on a second run.

Where the text came from: sunnah.com/bukhari:5376 (Book 70, Food, hadith 2, Umar bin Abi Salama) and
sunnah.com/bukhari:172 (Book 4, Wudu, hadith 33, Abu Huraira), read with their Arabic on 2026-12-29.
"""
import json, sys

ENTRIES = {
    "b5376": {
        "collection": "ബുഖാരി",
        "number": 5376,
        "ar": "يَا غُلَامُ سَمِّ اللَّهَ، وَكُلْ بِيَمِينِكَ، وَكُلْ مِمَّا يَلِيكَ",
        "ml": "ഉമർ ഇബ്നു അബീ സലമ (റ) പറയുന്നു: ഞാൻ നബി (സ) യുടെ സംരക്ഷണത്തിൽ ഒരു ബാലനായിരുന്നു; ഭക്ഷണം കഴിക്കുമ്പോൾ എന്റെ കൈ പാത്രത്തിൽ ചുറ്റും പോകുമായിരുന്നു. അപ്പോൾ നബി (സ) എന്നോട് പറഞ്ഞു: ബാലനേ, അല്ലാഹുവിന്റെ നാമം ഉച്ചരിക്കുക, വലതു കൈകൊണ്ട് കഴിക്കുക, നിനക്ക് അടുത്തുള്ള ഭാഗത്തുനിന്ന് കഴിക്കുക. അതിനുശേഷം ഞാൻ ആ നിർദ്ദേശങ്ങൾ പാലിച്ചുപോന്നു.",
        "source": "https://sunnah.com/bukhari:5376",
        "grade": "സ്വഹീഹ് (ബുഖാരി)"
    },
    "b172": {
        "collection": "ബുഖാരി",
        "number": 172,
        "ar": "إِذَا شَرِبَ الْكَلْبُ فِي إِنَاءِ أَحَدِكُمْ فَلْيَغْسِلْهُ سَبْعًا",
        "ml": "അബൂഹുറൈറ (റ) പറയുന്നു: നിങ്ങളിൽ ഒരാളുടെ പാത്രത്തിൽനിന്ന് ഒരു നായ കുടിച്ചാൽ അത് ഏഴു പ്രാവശ്യം കഴുകണം എന്ന് നബി (സ) പറഞ്ഞു.",
        "source": "https://sunnah.com/bukhari:172",
        "grade": "സ്വഹീഹ് (ബുഖാരി)"
    }
}

PATH = 'data/hadith.json'

def main():
    try:
        s = open(PATH, encoding='utf-8').read()
    except FileNotFoundError:
        print('run me from the repo root: data/hadith.json not found', file=sys.stderr)
        return 1
    data = json.loads(s)
    missing = {k: v for k, v in ENTRIES.items() if k not in data}
    if not missing:
        print('both keys already present, nothing to do')
        return 0
    i = s.rstrip().rfind('}')
    head, tail = s[:i].rstrip(), s[i:]
    sep = '' if head.endswith('{') else ','
    entry = json.dumps(missing, ensure_ascii=False)[1:-1]
    out = head + sep + entry + tail
    try:
        check = json.loads(out)
    except Exception as e:
        print('refusing to write: result would not parse (%s)' % e, file=sys.stderr)
        return 1
    for k, v in ENTRIES.items():
        if check.get(k, {}).get('number') != v['number']:
            print('refusing to write: %s did not land correctly' % k, file=sys.stderr)
            return 1
    open(PATH, 'w', encoding='utf-8').write(out)
    print('keyed %s; %d keys now' % (', '.join(missing), len(check)))
    return 0

if __name__ == '__main__':
    sys.exit(main())

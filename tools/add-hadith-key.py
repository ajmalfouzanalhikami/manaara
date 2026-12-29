#!/usr/bin/env python3
"""Key Sunan Abi Dawud 75 into data/hadith.json.

Run from the repo root:

    python3 tools/add-hadith-key.py

One script name, every key, as agreed: this file is the same method as patches 70, 73 and 79 - textual
insertion, formatting and other keys untouched, refuses to write unless the entry lands and the result
parses, no-op on a second run.

Where the text came from: sunnah.com/abudawud:75, Book 1 (Purification), hadith 75, Abu Qatada through
Kabshah bint Ka'b; grade Hasan Sahih (al-Albani). Read with its Arabic on 2026-12-29.
"""
import json, sys

ENTRIES = {
    "ad75": {
        "collection": "അബൂദാവൂദ്",
        "number": 75,
        "ar": "إِنَّهَا لَيْسَتْ بِنَجَسٍ، إِنَّهَا مِنَ الطَّوَّافِينَ عَلَيْكُمْ وَالطَّوَّافَاتِ",
        "ml": "അബൂഖതാദ (റ) യുടെ ഭാര്യ കബ്ഷ ബിൻത് കഅ്ബ് (റ) പറയുന്നു: അദ്ദേഹത്തിന് വുദുവിനായി ഞാൻ വെള്ളം ഒഴിച്ചു; അപ്പോൾ ഒരു പൂച്ച വന്ന് അതിൽനിന്ന് കുടിച്ചു. അദ്ദേഹം പാത്രം അതിനുവേണ്ടി ചെരിച്ചുകൊടുത്തു. ഞാൻ അത് നോക്കുന്നത് കണ്ടപ്പോൾ അദ്ദേഹം ചോദിച്ചു: അത്ഭുതപ്പെടുന്നുണ്ടോ, എന്റെ സഹോദരിയുടെ മകളേ? ഞാൻ പറഞ്ഞു: അതെ. അപ്പോൾ അദ്ദേഹം പറഞ്ഞു: നബി (സ) പറഞ്ഞിട്ടുണ്ട്, അത് അശുദ്ധമല്ല; അത് നിങ്ങളുടെ ഇടയിൽ ചുറ്റിത്തിരിയുന്നവയിൽ ഒന്നാണ്.",
        "source": "https://sunnah.com/abudawud:75",
        "grade": "ഹസൻ സ്വഹീഹ് (അൽബാനി)"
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
        print('key already present, nothing to do')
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

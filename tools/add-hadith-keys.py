#!/usr/bin/env python3
"""Key Sahih al-Bukhari 5951 and 5954 into data/hadith.json.

Run from the repo root:

    python3 tools/add-hadith-keys.py

Same method as tools/add-hadith-key.py (patch 70): inserts the keys textually, keeps the file's
formatting and every other key untouched, refuses to write unless the result parses and both entries
land, and is safe to run twice.

Where the text came from: sunnah.com/bukhari:5951 and sunnah.com/bukhari:5954, Book 77 (Dress),
hadith 167 and 170. Read with their Arabic on those pages on 2026-12-29.
"""
import json, sys

ENTRIES = {
    "b5951": {
        "collection": "ബുഖാരി",
        "number": 5951,
        "ar": "إِنَّ الَّذِينَ يَصْنَعُونَ هَذِهِ الصُّوَرَ يُعَذَّبُونَ يَوْمَ الْقِيَامَةِ، يُقَالُ لَهُمْ أَحْيُوا مَا خَلَقْتُمْ",
        "ml": "അബ്ദുല്ലാഹ് ഇബ്നു ഉമർ (റ) പറയുന്നു: ഈ ചിത്രങ്ങൾ ഉണ്ടാക്കുന്നവരെ ഉയിർത്തെഴുന്നേൽപ്പിന്റെ നാളിൽ ശിക്ഷിക്കും; അവരോട് പറയും: നിങ്ങൾ സൃഷ്ടിച്ചതിന് ജീവൻ നൽകൂ.",
        "source": "https://sunnah.com/bukhari:5951",
        "grade": "സ്വഹീഹ് (ബുഖാരി)"
    },
    "b5954": {
        "collection": "ബുഖാരി",
        "number": 5954,
        "ar": "قَدِمَ رَسُولُ اللَّهِ صلى الله عليه وسلم مِنْ سَفَرٍ وَقَدْ سَتَرْتُ بِقِرَامٍ لِي عَلَى سَهْوَةٍ لِي فِيهَا تَمَاثِيلُ، فَلَمَّا رَآهُ رَسُولُ اللَّهِ صلى الله عليه وسلم هَتَكَهُ وَقَالَ أَشَدُّ النَّاسِ عَذَابًا يَوْمَ الْقِيَامَةِ الَّذِينَ يُضَاهُونَ بِخَلْقِ اللَّهِ",
        "ml": "ആയിഷ (റ) പറയുന്നു: നബി (സ) ഒരു യാത്രയിൽനിന്ന് മടങ്ങിയപ്പോൾ, ചിത്രങ്ങളുള്ള ഒരു തിരശ്ശീല ഞാൻ എന്റെ ഒരു മുറിയുടെ വാതിലിൽ തൂക്കിയിരുന്നു. അത് കണ്ടപ്പോൾ അവിടുന്ന് അത് കീറി പറഞ്ഞു: ഉയിർത്തെഴുന്നേൽപ്പിന്റെ നാളിൽ ഏറ്റവും കഠിനമായ ശിക്ഷ ലഭിക്കുന്നവർ, അല്ലാഹുവിന്റെ സൃഷ്ടിയോട് സാദൃശ്യം ഉണ്ടാക്കാൻ ശ്രമിക്കുന്നവരാണ്. അങ്ങനെ ഞങ്ങൾ അത് ഒന്നോ രണ്ടോ തലയിണയാക്കി.",
        "source": "https://sunnah.com/bukhari:5954",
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

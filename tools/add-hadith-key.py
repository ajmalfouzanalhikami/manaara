#!/usr/bin/env python3
"""Key Sahih al-Bukhari 5886 into data/hadith.json.

Run from the repo root:

    python3 tools/add-hadith-key.py

Why a script and not a whole-file replacement: data/hadith.json is edited by more
than one desk, so this inserts the one key textually, keeps the file's existing
formatting and every other key untouched, and refuses to write unless the result
still parses as JSON. Safe to run twice: if b5886 is already there it exits 0 and
changes nothing.

Where the text came from: sunnah.com/bukhari:5886, Book 77 (Dress), hadith 103,
narrated by Ibn Abbas. Read with its Arabic on that page on 2026-12-29.
"""
import json, sys

ENTRY = {
    "b5886": {
        "collection": "ബുഖാരി",
        "number": 5886,
        "ar": "لَعَنَ النَّبِيُّ صلى الله عليه وسلم الْمُخَنَّثِينَ مِنَ الرِّجَالِ، وَالْمُتَرَجِّلاَتِ مِنَ النِّسَاءِ وَقَالَ \" أَخْرِجُوهُمْ مِنْ بُيُوتِكُمْ \". قَالَ فَأَخْرَجَ النَّبِيُّ صلى الله عليه وسلم فُلاَنًا، وَأَخْرَجَ عُمَرُ فُلاَنًا.",
        "ml": "ഇബ്നു അബ്ബാസ് (റ) പറയുന്നു: സ്ത്രീകളുടെ രൂപവും ചേഷ്ടയും സ്വീകരിക്കുന്ന പുരുഷന്മാരെയും, പുരുഷന്മാരുടെ ചേഷ്ട സ്വീകരിക്കുന്ന സ്ത്രീകളെയും നബി (സ) ശപിച്ചു. അവിടുന്ന് പറഞ്ഞു: അവരെ നിങ്ങളുടെ വീടുകളിൽനിന്ന് പുറത്താക്കുക. അങ്ങനെ നബി (സ) ഒരാളെയും ഉമർ (റ) ഒരാളെയും പുറത്താക്കി.",
        "source": "https://sunnah.com/bukhari:5886",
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
    if 'b5886' in data:
        print('b5886 already keyed, nothing to do')
        return 0
    i = s.rstrip().rfind('}')
    head, tail = s[:i].rstrip(), s[i:]
    sep = '' if head.endswith('{') else ','
    entry = json.dumps(ENTRY, ensure_ascii=False)[1:-1]
    out = head + sep + entry + tail
    try:
        check = json.loads(out)
    except Exception as e:
        print('refusing to write: result would not parse (%s)' % e, file=sys.stderr)
        return 1
    if check.get('b5886', {}).get('number') != 5886:
        print('refusing to write: entry did not land correctly', file=sys.stderr)
        return 1
    open(PATH, 'w', encoding='utf-8').write(out)
    print('keyed b5886; %d keys now' % len(check))
    return 0

if __name__ == '__main__':
    sys.exit(main())

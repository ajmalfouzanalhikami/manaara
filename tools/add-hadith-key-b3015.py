#!/usr/bin/env python3
"""Insert Sahih al-Bukhari 3015 into data/hadith.json (the yudha-vachanangal page fences it).

    python3 tools/add-hadith-key-b3015.py

One key, everything else untouched, refuses to write invalid JSON, safe to run twice.
Read at sunnah.com/bukhari:3015 on 2026-12-29, Book 56 (Jihad), chapter 148, "Killing the women
in the war": a woman was found killed on one of the Messenger's expeditions, and he forbade the
killing of women and children.
"""
import json, sys

PATH = 'data/hadith.json'

def main():
    entry = json.load(open('data/hadith-b3015.json', encoding='utf-8'))
    try:
        s = open(PATH, encoding='utf-8').read()
    except FileNotFoundError:
        print('run me from the repo root: data/hadith.json not found', file=sys.stderr)
        return 1
    data = json.loads(s)
    if 'b3015' in data:
        print('b3015 already keyed, nothing to do')
        return 0
    data.update(entry)
    open(PATH, 'w', encoding='utf-8').write(json.dumps(data, ensure_ascii=False, indent=1))
    print('added b3015')
    return 0

if __name__ == '__main__':
    sys.exit(main())

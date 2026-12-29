#!/usr/bin/env python3
"""Insert key b5678 (Sahih al-Bukhari 5678) into data/hadith.json.

Run from the repo root:

    python3 tools/add-hadith-key-b5678.py

Name: this file is deliberately NOT tools/add-hadith-key.py. That name is already
taken in the tree by a script that keys ad75 (Abu Dawud 75); reusing the path is
what made an earlier attempt of mine a no-op.

Why a script and not a whole-file replacement: data/hadith.json is edited by more
than one desk, so this inserts the one key, keeps every other key untouched, and
refuses to write unless the result still parses as JSON. Safe to run twice: if
b5678 is already there it exits 0 and changes nothing. If you would rather not
run a script at all, the same object is in data/hadith-b5678.json - paste it in
as the key "b5678".

Where the text came from: sunnah.com/bukhari:5678, Book 76 (Medicine), hadith 1,
narrated by Abu Huraira. Read with its Arabic on that page on 2026-12-29.
"""
import json, sys

PATH = 'data/hadith.json'

def main():
    entry = json.load(open('data/hadith-b5678.json', encoding='utf-8'))
    try:
        s = open(PATH, encoding='utf-8').read()
    except FileNotFoundError:
        print('run me from the repo root: data/hadith.json not found', file=sys.stderr)
        return 1
    data = json.loads(s)
    if 'b5678' in data:
        print('b5678 already keyed, nothing to do')
        return 0
    data.update(entry)
    out = json.dumps(data, ensure_ascii=False, indent=1) + '\n'
    json.loads(out)
    open(PATH, 'w', encoding='utf-8').write(out)
    print('b5678 keyed; %d keys now' % len(data))
    return 0

if __name__ == '__main__':
    sys.exit(main())

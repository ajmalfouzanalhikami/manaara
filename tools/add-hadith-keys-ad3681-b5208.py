#!/usr/bin/env python3
"""Insert keys ad3681 and b5208 into data/hadith.json.

Run from the repo root:

    python3 tools/add-hadith-keys-ad3681-b5208.py

Name: deliberately NOT tools/add-hadith-key.py (that path is already taken in the
tree by a script that keys ad75) and not tools/add-hadith-key-b5678.py either.

Why a script: data/hadith.json is edited by more than one desk, so this inserts
the two keys, leaves every other key alone, and refuses to write unless the
result still parses as JSON. Safe to run twice: a key already present is left
as it is. If you would rather not run it, the same objects are in
data/hadith-ad3681.json and data/hadith-b5208.json - paste them in as keys
"ad3681" and "b5208".

Where the text came from, both read with their Arabic on 2026-12-29:
  ad3681 - sunnah.com/abudawud:3681, Book 27 (Drinks), hadith 13, Jabir ibn
           Abdullah; grade Hasan Sahih (Al-Albani).
  b5208  - sunnah.com/bukhari:5208, Book 67 (Wedlock, Marriage), chapter on
           coitus interruptus, Jabir.
"""
import json, sys

PATH = 'data/hadith.json'
FILES = ['data/hadith-ad3681.json', 'data/hadith-b5208.json']

def main():
    entry = {}
    for f in FILES:
        entry.update(json.load(open(f, encoding='utf-8')))
    try:
        s = open(PATH, encoding='utf-8').read()
    except FileNotFoundError:
        print('run me from the repo root: data/hadith.json not found', file=sys.stderr)
        return 1
    data = json.loads(s)
    added = [k for k in entry if k not in data]
    if not added:
        print('both keys already present, nothing to do')
        return 0
    for k in added:
        data[k] = entry[k]
    out = json.dumps(data, ensure_ascii=False, indent=1) + '\n'
    json.loads(out)
    open(PATH, 'w', encoding='utf-8').write(out)
    print('added %s; %d keys now' % (', '.join(added), len(data)))
    return 0

if __name__ == '__main__':
    sys.exit(main())

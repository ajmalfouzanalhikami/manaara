#!/usr/bin/env python3
"""Insert Sahih al-Bukhari 6045 into data/hadith.json (the kafir page fences it).

Run from the repo root:

    python3 tools/add-hadith-key-b6045.py

Adds one key, leaves every other key and value untouched, refuses to write unless the result still
parses as JSON, and is safe to run twice. Text read at sunnah.com/bukhari:6045 on 2026-12-29, Book 78
(Good Manners), chapter on calling names and cursing. Bukhari's own grading is the collection's.
"""
import json, sys

PATH = 'data/hadith.json'

def main():
    entry = json.load(open('data/hadith-b6045.json', encoding='utf-8'))
    try:
        s = open(PATH, encoding='utf-8').read()
    except FileNotFoundError:
        print('run me from the repo root: data/hadith.json not found', file=sys.stderr)
        return 1
    data = json.loads(s)
    if 'b6045' in data:
        print('b6045 already keyed, nothing to do')
        return 0
    before = {k: json.dumps(v, sort_keys=True) for k, v in data.items()}
    data.update(entry)
    out = json.dumps(data, ensure_ascii=False, indent=1) + '\n'
    json.loads(out)
    for k, v in before.items():
        assert json.dumps(data[k], sort_keys=True) == v, 'clobbered %s' % k
    open(PATH, 'w', encoding='utf-8').write(out)
    print('b6045 keyed; %d keys now' % len(data))
    return 0

if __name__ == '__main__':
    sys.exit(main())

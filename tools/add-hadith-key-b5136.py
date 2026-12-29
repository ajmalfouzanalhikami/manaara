#!/usr/bin/env python3
"""Insert Sahih al-Bukhari 5136 into data/hadith.json (the love-jihad page fences it).

    python3 tools/add-hadith-key-b5136.py

One key, everything else untouched, refuses to write invalid JSON, safe to run twice.
Read at sunnah.com/bukhari:5136 on 2026-12-29, Book 67 (Marriage), the chapter that says a father or
guardian cannot give a virgin or a matron in marriage without her consent.
"""
import json, sys

PATH = 'data/hadith.json'

def main():
    entry = json.load(open('data/hadith-b5136.json', encoding='utf-8'))
    try:
        s = open(PATH, encoding='utf-8').read()
    except FileNotFoundError:
        print('run me from the repo root: data/hadith.json not found', file=sys.stderr)
        return 1
    data = json.loads(s)
    if 'b5136' in data:
        print('b5136 already keyed, nothing to do')
        return 0
    before = {k: json.dumps(v, sort_keys=True) for k, v in data.items()}
    data.update(entry)
    out = json.dumps(data, ensure_ascii=False, indent=1) + '\n'
    json.loads(out)
    for k, v in before.items():
        assert json.dumps(data[k], sort_keys=True) == v, 'clobbered %s' % k
    open(PATH, 'w', encoding='utf-8').write(out)
    print('b5136 keyed; %d keys now' % len(data))
    return 0

if __name__ == '__main__':
    sys.exit(main())

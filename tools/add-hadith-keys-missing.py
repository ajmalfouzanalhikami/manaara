#!/usr/bin/env python3
"""Key every hadith fenced on this desk's pages that data/hadith.json does not carry.

Run from the repo root:

    python3 tools/add-hadith-keys-missing.py

Nine keys: ad3681, b3, b3199, b4986, b4987, b5208, b6829 (Abu Dawud and Bukhari),
m1452 (Muslim), im1944 (Ibn Majah). Patch 120's Ibn Majah entry is im1944 and only
im1944 - the two aliases in patch 120 are withdrawn; if they were already added,
delete ibnmajah1944 and majah1944, they are not keys this desk uses.

Grades are as the collections print them: sahih for the Bukhari and Muslim reports;
Sunan Ibn Majah 1944 hasan by Darussalam; Sunan Abu Dawud 3681 hasan sahih by
al-Albani. Nothing here is upgraded past what the collection says.

Adds only what is missing, leaves every other key and value untouched, refuses to
write unless the result still parses as JSON, and is safe to run twice.
"""
import json, sys

PATH = 'data/hadith.json'

def main():
    entry = json.load(open('data/hadith-missing-keys.json', encoding='utf-8'))
    try:
        s = open(PATH, encoding='utf-8').read()
    except FileNotFoundError:
        print('run me from the repo root: data/hadith.json not found', file=sys.stderr)
        return 1
    data = json.loads(s)
    before = {k: json.dumps(v, sort_keys=True) for k, v in data.items()}
    missing = {k: v for k, v in entry.items() if k not in data}
    if not missing:
        print('all %d keys already present, nothing to do' % len(entry))
        return 0
    data.update(missing)
    out = json.dumps(data, ensure_ascii=False, indent=1) + '\n'
    json.loads(out)
    for k, v in before.items():
        assert json.dumps(data[k], sort_keys=True) == v, 'clobbered %s' % k
    open(PATH, 'w', encoding='utf-8').write(out)
    print('keyed %d: %s; %d keys now' % (len(missing), ', '.join(sorted(missing)), len(data)))
    return 0

if __name__ == '__main__':
    sys.exit(main())

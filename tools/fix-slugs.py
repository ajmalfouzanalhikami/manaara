#!/usr/bin/env python3
"""Enforce the slug rule: no episode numbers, no programme names, no 'spotlight'.
Run after placing desk pages; idempotent."""
import glob,os,json,re
REN = {
 'bahubharyathvam-charcha-cheyyappedumbol-ep110': 'bahubharyathvam-charcha-cheyyappedumbol',
 'ep163-janassankhya-vazhapazham-full': 'janassankhya-vazhapazham',
 'hiv-bhayappeduthunna-kanakkukal-ep122': 'hiv-bhayappeduthunna-kanakkukal',
 'pariharam-mathalayanamo-ep110': 'pariharam-mathalayanamo',
 'quran-vivadangal-spotlight-157': 'quran-vivadangal',
}
n = 0
for old, new in REN.items():
    for f in glob.glob(f'content/*/{old}.md'):
        d = os.path.dirname(f); target = os.path.join(d, new + '.md')
        s = open(f, encoding='utf-8').read()
        m = re.match(r'^---\n(.*?)\n---\n(.*)$', s, re.S)
        meta = json.loads(m.group(1)); meta['slug'] = new
        open(target, 'w', encoding='utf-8').write('---\n' + json.dumps(meta, ensure_ascii=False) + '\n---\n' + m.group(2))
        os.remove(f); n += 1
print('renamed', n)

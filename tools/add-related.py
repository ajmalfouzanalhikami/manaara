#!/usr/bin/env python3
"""Add a "related" array to the frontmatter of pages that lack one.

Run from the repo root:

    python3 tools/add-related.py

Why a script: a related block on a page comes only from that page's own "related" array, an array of
slugs, and a whole-file replacement from outside the repo loses metadata the sender cannot see. This
touches one key and nothing else: it rewrites only the frontmatter JSON line, leaves the body byte for
byte, refuses to write a page whose frontmatter stops parsing, skips a page that already has "related",
and reports any page it cannot find. Safe to run twice.

The slugs below are pages that already exist on the live site. A slug that does not exist shows as a
dangling related line in the build rather than failing it, so check them against the sitemap if in doubt.
"""
import json, os, re, sys

RELATED = {
    "sthree-joili": [
        "sthree-tulyata",
        "sthree-vidyabhyasam"
    ],
    "quran-yuddha-vachanangal": [
        "jihad",
        "nabi-yuddhangal"
    ],
    "islam-kalaye-ethirkkunuvo": [
        "sangeetham-vilakkunnuvo"
    ],
    "rajyangal-keezhadakkam": [
        "dhimma",
        "nabi-yuddhangal"
    ],
    "chootaditham": [
        "madyam"
    ],
    "ahlul-kitab-bhakshanam": [
        "halal-food-samshayangal"
    ],
    "idathu-kai": [
        "bhakshana-maryada"
    ]
}

def main():
    missing, skipped, done = [], [], []
    for slug, rel in RELATED.items():
        p = os.path.join('content', 'marupadi', slug + '.md')
        if not os.path.exists(p):
            missing.append(slug)
            continue
        s = open(p, encoding='utf-8').read()
        m = re.match(r'^---\n(.*?)\n---\n', s, re.S)
        if not m:
            missing.append(slug + ' (no frontmatter)')
            continue
        try:
            fm = json.loads(m.group(1))
        except Exception as e:
            missing.append('%s (frontmatter does not parse: %s)' % (slug, e))
            continue
        if fm.get('related'):
            skipped.append(slug)
            continue
        fm['related'] = rel
        out = '---\n' + json.dumps(fm, ensure_ascii=False) + '\n---\n' + s[m.end():]
        json.loads(re.match(r'^---\n(.*?)\n---\n', out, re.S).group(1))
        open(p, 'w', encoding='utf-8').write(out)
        done.append('%s -> %s' % (slug, ', '.join(rel)))
    for d in done:
        print('added ' + d)
    for sk in skipped:
        print('skipped (already has related): ' + sk)
    for ms in missing:
        print('NOT FOUND: ' + ms, file=sys.stderr)
    return 0 if not missing else 1

if __name__ == '__main__':
    sys.exit(main())

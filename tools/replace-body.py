#!/usr/bin/env python3
"""Replace the body of an existing page with a corrected desk file, keeping the
page's own front matter (title, slug, desc, related, faq). Usage:
  python3 tools/replace-body.py <desk-file> <existing-page>
Conventions are applied: നബി (സ) -> wrapped glyph, ZWNJ in ഇസ്ലാം / മുസ്ലിം."""
import re, sys
Z = '\u200c'
def body_of(path):
    raw = open(path, encoding='utf-8').read()
    m = re.match(r'^---\r?\n[\s\S]*?\r?\n---\r?\n([\s\S]*)$', raw)
    if not m:
        raise SystemExit('no front matter: ' + path)
    b = m.group(1).strip()
    b = re.sub(r'^#\s+.*?\n+', '', b)
    b = b.replace('നബി (സ)', 'നബി \ufdfa').replace('നബി(സ)', 'നബി \ufdfa')
    b = re.sub('(\u0d07|\u0d2e\u0d41)(\u0d38\u0d4d)(\u0d32)', lambda m: m.group(1)+m.group(2)+Z+m.group(3), b)
    return b
desk, page = sys.argv[1], sys.argv[2]
raw = open(page, encoding='utf-8').read()
m = re.match(r'^(---\r?\n[\s\S]*?\r?\n---\r?\n)([\s\S]*)$', raw)
open(page, 'w', encoding='utf-8').write(m.group(1) + body_of(desk) + '\n')
print('replaced body of', page)

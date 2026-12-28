#!/usr/bin/env python3
"""Import a Kerala-desk reply (YAML front matter) into content/keralam/<slug>.md
Usage: python3 tools/import-reply.py /downloads/reply.md [...]
Remaps the desk's front-matter keys to this site's JSON block and wraps the
desk's own summary paragraph in the answer box. Body prose is not touched."""
import json, os, re, sys

def parse_yaml(block):
    meta = {}
    for line in block.split('\n'):
        m = re.match(r'^([a-z_]+):\s*(.*)$', line.strip())
        if not m:
            continue
        k, v = m.group(1), m.group(2).strip()
        if v.startswith('[') :
            meta[k] = [x.strip() for x in v.strip('[]').split(',') if x.strip()]
        else:
            meta[k] = v.strip('"').strip("'")
    return meta

def one(path):
    raw = open(path, encoding='utf-8').read()
    m = re.match(r'^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$', raw)
    if not m:
        raise SystemExit('no YAML front matter: ' + path)
    y = parse_yaml(m.group(1))
    body = m.group(2).strip()
    # site conventions: the wrapped salawat glyph, and the ZWNJ in ഇസ്ലാം / മുസ്ലിം
    Z = '\u200c'
    body = body.replace('നബി (സ)', 'നബി \ufdfa').replace('നബി(സ)', 'നബി \ufdfa')
    body = re.sub('(\u0d07|\u0d2e\u0d41)(\u0d38\u0d4d)(\u0d32)', lambda m: m.group(1)+m.group(2)+Z+m.group(3), body)
    # drop the duplicated H1 (the page title comes from front matter)
    body = re.sub(r'^#\s+.*?\n+', '', body)
    # desk summary paragraph becomes the answer box
    sm = re.match(r'^\*\*ചുരുക്കം:\*\*\s*([\s\S]*?)\n\n', body)
    summary = ''
    if sm:
        summary = sm.group(1).strip()
        body = ':::answer\n' + summary + '\n:::\n\n' + body[sm.end():]
    desc = re.sub(r'\*\*|__|\[|\]\([^)]*\)', '', summary)[:158].strip()
    base = os.path.basename(path).split('.')[0]
    base = re.sub(r'-[0-9a-f]{8}$', '', base)
    slug = 'kerala-' + base
    meta = {
        'title': y.get('title', ''),
        'seoTitle': y.get('title', '') + ' | മനാറ',
        'desc': desc,
        'slug': slug,
        'claimDate': y.get('original_date', ''),
        'claim': y.get('claim', ''),
        'sourceName': y.get('source_name', ''),
        'sourceUrl': y.get('source_url', ''),
        'updated': y.get('page_date', ''),
        'related': [],
        'faq': [],
    }
    out = '---\n' + json.dumps(meta, ensure_ascii=False) + '\n---\n' + body + '\n'
    dst = os.path.join('content/keralam', slug + '.md')
    open(dst, 'w', encoding='utf-8').write(out)
    print('wrote', dst, len(out), 'bytes')

for p in sys.argv[1:]:
    one(p)

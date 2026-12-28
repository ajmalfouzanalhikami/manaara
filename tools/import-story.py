#!/usr/bin/env python3
"""Import story files (YAML front matter) into content/tarikh/<slug>.md.
Usage: python3 tools/import-story.py <dir-or-files...>
Maps the story agent's keys to this site's JSON block. Prose is never touched.
order comes from the numeric filename prefix (001-zamzam.md -> 1)."""
import json, os, re, sys

def parse_yaml(block):
    meta = {}
    for line in block.split('\n'):
        m = re.match(r'^([a-z_]+):\s*(.*)$', line.strip())
        if m:
            meta[m.group(1)] = m.group(2).strip().strip('"').strip("'")
    return meta

def one(path):
    raw = open(path, encoding='utf-8').read()
    m = re.match(r'^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$', raw)
    if not m:
        raise SystemExit('no YAML front matter: ' + path)
    y = parse_yaml(m.group(1))
    body = m.group(2).strip()
    body = re.sub(r'^#\s+.*?\n+', '', body)
    base = os.path.basename(path).rsplit('.', 1)[0]
    num = re.match(r'^(\d+)[-_]?(.*)$', base)
    order = int(num.group(1)) if num else 999
    stem = num.group(2) if num else base
    slug = 'katha-' + re.sub(r'[^a-z0-9-]+', '-', stem.lower()).strip('-')
    paras = [p.strip() for p in body.split('\n') if p.strip()]
    desc = re.sub(r'[*_`]', '', ' '.join(paras[:2]))
    if len(desc) < 110 and len(paras) > 2:
        desc = desc + ' ' + re.sub(r'[*_`]', '', paras[2])
    desc = desc[:158]
    meta = {
        'title': y.get('title', ''),
        'seoTitle': y.get('title', '') + ' | മനാറ',
        'desc': desc,
        'slug': slug,
        'era': y.get('section', 'seerah'),
        'order': order,
        'source': y.get('source', ''),
        'reference': y.get('reference', ''),
        'updated': '2026-12-28',
        'related': [],
        'faq': [],
    }
    out = '---\n' + json.dumps(meta, ensure_ascii=False) + '\n---\n' + body + '\n'
    dst = os.path.join('content/tarikh', slug + '.md')
    open(dst, 'w', encoding='utf-8').write(out)
    return dst

paths = []
for a in sys.argv[1:]:
    if os.path.isdir(a):
        paths += [os.path.join(a, f) for f in sorted(os.listdir(a)) if f.endswith('.md') and not f.lower().startswith('readme')]
    else:
        paths.append(a)
for p in paths:
    print('wrote', one(p))
print('total', len(paths))

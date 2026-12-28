#!/usr/bin/env python3
"""Import a content-desk draft (YAML front matter) into content/<section>/<slug>.md."""
import json, os, re, sys

SEC = {'ഫിഖ്ഹ്':'fiqh','അഖീദ':'aqeeda','മഹാസിൻ':'mahasin','അടിസ്ഥാനങ്ങൾ':'adisthanangal',
       'അഭിപ്രായങ്ങൾ (അഖീദ)':'aqeeda','ഇസ്‌ലാമിന്റെ അടിസ്ഥാനങ്ങൾ':'adisthanangal',
       'ആശയക്കുഴപ്പങ്ങൾക്ക് മറുപടി':'marupadi','സംശയങ്ങൾക്ക് ഉത്തരം':'sanshayam',
       'അടിസ്ഥാന ആശയങ്ങൾ':'aashayangal','ഖുർആൻ':'quran','ഹദീസ്':'hadees',
       'താരീഖ്':'tarikh','അറബി ഭാഷ':'arabi','ചിന്താധാരകൾ':'chintadharakal',
       'വിഭാഗങ്ങൾ':'vibhagangal','കേരളത്തിലെ വിഷയങ്ങൾ':'keralam','മറ്റ് മതങ്ങൾ':'mathangal','tarikh':'tarikh','kerala':'keralam','india':'tarikh'}

def norm(s):
    s = re.sub('\u0D07\u0D38\u0D4D\u200C?\u0D32', '\u0D07\u0D38\u0D4D\u200C\u0D32', s)
    s = re.sub('\u0D2E\u0D41\u0D38\u0D4D\u200C?\u0D32', '\u0D2E\u0D41\u0D38\u0D4D\u200C\u0D32', s)
    return s

def parse_yaml(block):
    meta, faq, cur = {}, [], None
    for line in block.split('\n'):
        if re.match(r'^\s*-\s+[qa]:', line):
            k, v = line.strip()[2:].split(':', 1)
            if k.strip() == 'q':
                cur = {'q': v.strip().strip('"'), 'a': ''}; faq.append(cur)
            else:
                if cur is None: cur = {'q': '', 'a': ''}; faq.append(cur)
                cur['a'] = v.strip().strip('"')
            continue
        m = re.match(r'^([a-z_]+):\s*(.*)$', line)
        if m:
            k, v = m.group(1), m.group(2).strip().strip('"').strip("'")
            if k != 'faq': meta[k] = v
    if faq: meta['faq'] = faq
    return meta

def one(path):
    raw = norm(open(path, encoding='utf-8').read())
    m = re.match(r'^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$', raw)
    if not m: raise SystemExit('no YAML front matter: ' + path)
    y = parse_yaml(m.group(1))
    body = m.group(2).strip()
    body = re.sub(r'^#\s+.*?\n+', '', body)
    sm = re.search(r'^##\s*ചുരുക്കത്തിൽ\s*\n+([\s\S]*?)(?=\n##\s|\Z)', body, re.M)
    summary = ''
    if sm:
        summary = sm.group(1).strip()
        body = body[:sm.start()] + ':::answer\n' + summary + '\n:::\n\n' + body[sm.end():]
    # keep internal markdown links: the build fails on a link to a page that does not exist
    stem = re.sub(r'-[0-9a-f]{6,8}$', '', os.path.basename(path).rsplit('.',1)[0])
    sec = SEC.get(y.get('section','').strip(), None)
    p = y.get('path','').strip('/')
    slug = p.split('/')[-1] if p else None
    if stem in MAP:
        sec, slug = MAP[stem]
    sec = sec or 'fiqh'
    slug = slug or stem
    desc = y.get('desc','') or re.sub(r'[*_`]', '', summary)[:158]
    meta = {'title': y.get('title',''), 'seoTitle': (y.get('title','') if len(y.get('title','')) > 55 else y.get('title','') + ' | മനാറ'),
            'desc': desc, 'slug': slug, 'order': int(y.get('order', 90) or 90),
            'updated': y.get('updated','2026-12-28'), 'related': [], 'faq': y.get('faq', [])}
    os.makedirs(os.path.join('content', sec), exist_ok=True)
    dst = os.path.join('content', sec, slug + '.md')
    open(dst,'w',encoding='utf-8').write('---\n'+json.dumps(meta,ensure_ascii=False)+'\n---\n'+body+'\n')
    print('wrote', dst, '| sec', sec, '| faq', len(meta['faq']))

MAP = {
 'aqeeda-qabar': ('aqeeda','qabar'), 'mahasin-vidya-svabhavam': ('mahasin','vidya-svabhavam'),
 'fiqh-palisa': ('fiqh','fiqh-palisa'), 'aqeeda-jyothisham': ('aqeeda','jyothisham'),
 'fiqh-chithram': ('fiqh','fiqh-chithram'), 'fiqh-sangeetham': ('fiqh','fiqh-sangeetham'),
 'fiqh-riba': ('fiqh','fiqh-riba'), 'aqeeda-parinamavadam': ('aqeeda','parinamavadam'),
 'fiqh-drushti': ('fiqh','fiqh-drushti'),
 'sanshayam-hell': ('sanshayam','narakam'), 'sanshayam-dua': ('sanshayam','dua'),
 'sanshayam-quran-arabic': ('sanshayam','quran-arabic'), 'sanshayam-only-islam': ('sanshayam','only-islam'),
 'sanshayam-seeing-god': ('sanshayam','seeing-god'), 'marupadi-music': ('marupadi','music'),
 'marupadi-pork': ('marupadi','pork'), 'marupadi-images': ('marupadi','images'),
 'mathangal-thrithwam': ('mathangal','thrithwam'),
 'mathangal-ella-mathangalum': ('mathangal','ella-mathangalum'),
}
for a in sys.argv[1:]:
    one(a)

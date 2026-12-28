#!/usr/bin/env python3
"""Import a desk page that has no YAML front matter: H1 title, optional
'<n> മിനിറ്റ് വായന · പുതുക്കിയത് <date>' line, then a plain 'ചുരുക്കത്തിൽ'
block that becomes the answer box. Section comes from the file name."""
import json, os, re, sys
Z = '\u200c'
SEC = {
 'islam-enthu':'adisthanangal','iman':'adisthanangal','malakukal':'adisthanangal',
 'granthangal':'adisthanangal','puthiya-muslim':'adisthanangal',
 'quran-vishayangal':'quran','quran-paribhasha':'quran','quran-kathakal':'quran',
 'quran-pathanam':'quran','quran-pakartthal':'quran',
 'hadees-charitram':'hadees','hadees-isnad':'hadees','hadees-tharangangal':'hadees','hadees-mawdu':'hadees',
 'sabr':'mahasin','shukr':'mahasin','neighbour':'mahasin','animal':'mahasin',
 'yahoodam':'mathangal','cristhumatam':'mathangal','hindumatham':'mathangal',
 'ahlulkitab':'mathangal','avishwasam':'mathangal',
}
def clean(s):
    s = s.replace('നബി (സ)', 'നബി \ufdfa').replace('നബി(സ)', 'നബി \ufdfa')
    return re.sub('(\u0d07|\u0d2e\u0d41)(\u0d38\u0d4d)(\u0d32)', lambda m: m.group(1)+m.group(2)+Z+m.group(3), s)
def one(path):
    raw = clean(open(path, encoding='utf-8').read())
    stem = re.sub(r'-[0-9a-f]{6,8}$', '', os.path.basename(path).rsplit('.', 1)[0])
    sec = SEC.get(stem)
    if not sec: raise SystemExit('no section for ' + stem)
    lines = raw.split('\n')
    title = ''
    i = 0
    while i < len(lines):
        if lines[i].startswith('# '):
            title = lines[i][2:].strip(); i += 1; break
        i += 1
    body = '\n'.join(lines[i:]).strip()
    minutes = None
    m = re.match(r'^\s*(\d+)\s*മിനിറ്റ്', body)
    if m:
        minutes = int(m.group(1)); body = body[m.end():].lstrip('\n')
        body = re.sub(r'^\s*·[^\n]*\n', '', body, count=1).lstrip('\n')
    # plain 'ചുരുക്കത്തിൽ' heading (with or without ##) becomes the answer box
    sm = re.search(r'^#{0,3}\s*ചുരുക്കത്തിൽ\s*$', body, re.M)
    summary = ''
    if sm:
        rest = body[sm.end():]
        nxt = re.search(r'^#{1,3}\s', rest, re.M)
        block = rest[:nxt.start()] if nxt else rest
        summary = block.strip()
        body = body[:sm.start()] + ':::answer\n' + summary + '\n:::\n\n' + (rest[nxt.start():] if nxt else '')
    desc = re.sub(r'[*_`\[\]]|\([^)]*\)', '', summary).replace('\n', ' ')
    desc = re.sub(r'\s+', ' ', desc).strip()
    if len(desc) > 150: desc = desc[:150].rsplit(' ', 1)[0].rstrip(' ,.;:') + '…'
    meta = {'title': title, 'seoTitle': title + ' | മനാറ', 'desc': desc, 'slug': stem,
            'order': 90, 'updated': '2026-12-28', 'related': [], 'faq': []}
    if minutes: meta['minutes'] = minutes
    os.makedirs(os.path.join('content', sec), exist_ok=True)
    dst = os.path.join('content', sec, stem + '.md')
    open(dst, 'w', encoding='utf-8').write('---\n' + json.dumps(meta, ensure_ascii=False) + '\n---\n' + body + '\n')
    print('wrote', dst, '|', len(body), 'bytes')
for p in sys.argv[1:]:
    one(p)

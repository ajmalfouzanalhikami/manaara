#!/usr/bin/env python3
"""A :::hadith fence must resolve to a hadith in data/hadith.json, by key or by
the collection and number a desk writes. Where the number is not in the data, the
fence becomes plain page text: the page's own Malayalam wording and its printed
reference stay, and any Arabic line is dropped so no retyped scripture is
published as body text. Every case is logged."""
import json,re,glob,os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
H=json.load(open('data/hadith.json'))
def resolves(arg):
    if arg in H or arg.replace(' ','') in H: return True
    num=re.search(r'(\d+)\s*$',arg)
    if not num: return False
    want_muslim='മുസ്' in arg
    for v in H.values():
        if str(v['number'])==num.group(1) and (('മുസ്' in v['collection'])==want_muslim): return True
    return False
log=[]
for f in sorted(glob.glob('content/**/*.md',recursive=True)+glob.glob('content-kids/*.md')):
    t=open(f,encoding='utf-8').read(); hits=[]
    for m in re.finditer(r'^:::hadith\s+(.+?)\n(.*?)^:::\s*$',t,re.S|re.M):
        arg=m.group(1).strip()
        if resolves(arg): continue
        hits.append((m.start(),m.end(),arg,m.group(2)))
    for (s,e,arg,rawbody) in reversed(hits):
        kept=[l for l in rawbody.split('\n') if l.strip() and not re.search(r'[\u0600-\u06ff]',l)]
        t=t[:s]+'\n'.join(kept).strip()+'\n'+t[e:]
        log.append(f"{f}\t{arg[:90]}")
    if hits: open(f,'w',encoding='utf-8').write(t)
os.makedirs('docs',exist_ok=True)
open('docs/hadith-downgraded.txt','w',encoding='utf-8').write('\n'.join(sorted(set(log)))+'\n')
print('\n'.join(sorted(set(log))) or 'none')

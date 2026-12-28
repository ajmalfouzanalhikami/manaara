#!/usr/bin/env python3
"""A :::hadith fence must name a key in data/hadith.json. Where a page wrote a
free-text citation instead, the fence is turned into plain page text (the page's
own wording and its printed reference stay), and the case is logged."""
import json,re,glob,os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
H=json.load(open('data/hadith.json'))
log=[]
for f in sorted(glob.glob('content/**/*.md',recursive=True)+glob.glob('content-kids/*.md')):
    t=open(f,encoding='utf-8').read(); hits=[]
    for m in re.finditer(r'^:::hadith\s+(.+?)\n(.*?)^:::\s*$',t,re.S|re.M):
        arg=m.group(1).strip()
        if arg in H or arg.replace(' ','') in H: continue
        hits.append((m.start(),m.end(),arg))
    for (s,e,arg) in reversed(hits):
        body=re.sub(r'^:::hadith\s+.*\n','',t[s:e]); body=re.sub(r'^:::\s*$','',body.strip(),flags=re.M).strip()
        t=t[:s]+body+'\n'+t[e:]
        log.append(f"{f}\t{arg[:90]}")
    if hits: open(f,'w',encoding='utf-8').write(t)
open('docs/hadith-downgraded.txt','w',encoding='utf-8').write('\n'.join(sorted(set(log)))+'\n')
print('\n'.join(sorted(set(log))) or 'none')

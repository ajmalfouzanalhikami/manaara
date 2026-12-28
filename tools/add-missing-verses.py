#!/usr/bin/env python3
"""Add any V: ref used on a page but missing from data/quran.json, from data/quran-full.json.
Existing rows are never touched."""
import json,re,glob,os,sys
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
q=json.load(open(f'{ROOT}/data/quran.json'))
have={v['ref'] for v in q}
full=json.load(open(f'{ROOT}/data/quran-full.json'))
index={f"{a['s']}:{a['a']}":a for a in full['ayahs']}
names={s['n']:s['name_ml'] for s in full['suras']}
refs=set()
for f in glob.glob(f'{ROOT}/content/**/*.md',recursive=True):
    refs|=set(re.findall(r'V:(\d+:\d+)',open(f,encoding='utf-8').read()))
missing=sorted(refs-have,key=lambda r:tuple(map(int,r.split(':'))))
added=[]
for ref in missing:
    a=index.get(ref)
    if not a: print('NOT IN SOURCE:',ref); continue
    s=int(ref.split(':')[0])
    q.append({'ref':ref,'surah':names[s],'surah_ml':'','ar':a['ar'],'ml':a['ml'],'caption':f'{names[s]} {ref}'})
    added.append(ref)
if added:
    json.dump(q,open(f'{ROOT}/data/quran.json','w',encoding='utf-8'),ensure_ascii=False,indent=1)
print('added',len(added),added)
print('total distinct',len({v['ref'] for v in q}))

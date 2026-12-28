#!/usr/bin/env python3
"""Desk files arrive with a broken verse block: the opener doubled
(`:::ayah :::ayah <ref>` or `:::ayah ayah <ref>`) and a stray closer left behind.
Repair by rewriting the block from the Qur'an data: one opener carrying the real
reference, no inline body, one closer. Any stray closer anywhere is removed.
Every case is logged to docs/ayah-doubled-fixed.txt; a reference that is not in
the data, or a block with no closer, fails loudly."""
import json,re,glob,os,sys
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
D={}
for v in json.load(open('data/quran-full.json'))['ayahs']: D[f"{v['s']}:{v['a']}"]=v

log=[]; bad=[]
for f in sorted(glob.glob('content/**/*.md',recursive=True)+glob.glob('content-kids/*.md')):
    lines=open(f,encoding='utf-8').read().split('\n')
    changed=False
    # 1. ayah openers with a doubled prefix
    i=0
    while i < len(lines):
        s=lines[i].strip()
        if s.startswith(':::ayah') and (s.count(':::')>1 or re.match(r'^:::ayah\s+ayah\b',s)):
            arg=re.sub(r'^(:::|ayah|\s)+','',s).strip()
            m=re.search(r'(\d+)\s*[:：]\s*(\d+)',arg)
            ref=f"{m.group(1)}:{m.group(2)}" if m else ''
            if not ref or ref not in D:
                bad.append(f"{f}\tline {i+1}\t{arg[:60]}\tno verse in data"); i+=1; continue
            lines[i]=f':::ayah {arg}'
            j=i+1
            while j < len(lines) and lines[j].strip() != ':::': j+=1
            if j>=len(lines):
                bad.append(f"{f}\tline {i+1}\t{arg[:60]}\tno closer"); i+=1; continue
            del lines[i+1:j]
            log.append(f"{f}\t{ref}\topener repaired"); changed=True
            i+=2; continue
        i+=1
    # 2. any closer that closes nothing
    depth=0; k=0
    while k < len(lines):
        s=lines[k].strip()
        if s==':::':
            if depth==0:
                del lines[k]; log.append(f"{f}\t-\tstray closer removed at line {k+1}"); changed=True; continue
            depth-=1
        elif s.startswith(':::'):
            depth+=1
        k+=1
    if changed: open(f,'w',encoding='utf-8').write('\n'.join(lines))
os.makedirs('docs',exist_ok=True)
open('docs/ayah-doubled-fixed.txt','w',encoding='utf-8').write('\n'.join(sorted(set(log)))+'\n')
print('\n'.join(sorted(set(log))[-8:]) or 'no doubled openers')
if bad:
    print('\nFAILED:'); print('\n'.join(bad)); sys.exit(1)

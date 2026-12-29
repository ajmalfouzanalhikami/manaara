#!/usr/bin/env python3
"""Where a page's inline verse text differs from the site's approved Qur'an data,
drop the inline text so the page renders the data. Logs every case."""
import json,re,glob,os,difflib
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
q=json.load(open('data/quran-full.json'))
D={f"{v['s']}:{v['a']}":v for v in q['ayahs']}

def norm(s):
    s=re.sub(r'[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u200c\u200d\u0640]','',s)
    s=re.sub(r'[\u0622\u0623\u0625\u0627\u0671]','\u0627',s).replace('\u0649','\u064a')
    return re.sub(r'\s+',' ',s).strip()
log=[]
for f in sorted(glob.glob('content/**/*.md',recursive=True)+glob.glob('content-kids/*.md')):
    t=open(f,encoding='utf-8').read(); hits=[]
    for m in re.finditer(r'^:::ayah\s+(.+?)\n(.*?)^:::\s*$',t,re.S|re.M):
        arg=m.group(1).strip(); body=[l for l in m.group(2).split('\n') if l.strip()]
        r=re.search(r'(\d+)\s*[:：]\s*(\d+)',arg)
        if not r: continue
        ref=f"{r.group(1)}:{r.group(2)}"; v=D.get(ref)
        if not v: continue
        ar=(body[0] or '').strip() if body else ''
        ml=' '.join(body[1:]).strip()
        why=[]
        if ar and norm(ar)!=norm(v['ar']): why.append('arabic')
        if ml and norm(ml)!=norm(v['ml']): why.append('malayalam')
        if why: hits.append((m.start(),m.end(),arg,ref,why,round(1-difflib.SequenceMatcher(None,norm(ml),norm(v['ml'])).ratio(),4) if ml else 0))
    for (s,e,arg,ref,why,ratio) in reversed(hits):
        t=t[:s]+f':::ayah {arg}\n:::\n'+t[e:]
        log.append(f"{f}\t{ref}\t{','.join(why)}\tdiff={ratio}")
    if hits: open(f,'w',encoding='utf-8').write(t)
# Second shape: the old "> V:s:a" blockquote fence followed by the verse's own
# Malayalam pasted as a plain paragraph. The fence already renders the verse from
# data, so the paragraph prints the same text a second time. Drop the paragraph.
def normml(s):
    s = re.sub(r'[\u200c\u200d]', '', s)
    return re.sub(r'[^\w\u0d00-\u0d7f]', '', s)

for f in sorted(glob.glob('content/**/*.md', recursive=True)):
    t = open(f, encoding='utf-8').read()
    lines = t.split('\n')
    out, i, changed = [], 0, False
    while i < len(lines):
        l = lines[i]
        m = re.match(r'^>\s*V:(\d+):(\d+)\s*$', l)
        if m:
            v = D.get(f"{m.group(1)}:{m.group(2)}")
            j = i + 1
            while j < len(lines) and not lines[j].strip():
                j += 1
            if v and j < len(lines):
                nxt = lines[j].strip()
                a, b = normml(nxt), normml(v.get('ml', ''))
                if nxt and not nxt.startswith(('>', '#', ':::', '-', '*', '|', '!')) and len(a) > 40 and b and (a in b or b in a):
                    log.append(f"{f}\t{m.group(1)}:{m.group(2)}\tblockquote-duplicate\tdiff=0")
                    out.append(l)
                    i = j + 1
                    changed = True
                    continue
        out.append(l)
        i += 1
    if changed:
        open(f, 'w', encoding='utf-8').write('\n'.join(out))

os.makedirs('docs',exist_ok=True)
open('docs/ayah-bodies-stripped.txt','w',encoding='utf-8').write('\n'.join(sorted(set(log)))+'\n')
print('\n'.join(sorted(set(log))) or 'no mismatches')

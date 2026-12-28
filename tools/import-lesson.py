#!/usr/bin/env python3
"""Import an Arabic course lesson (plain markdown) into content/arabi/.
Reads level and lesson number from the '**ഘട്ടം ... · പാഠം n / m · ...**' line."""
import json, os, re, sys
Z='\u200c'
def clean(s):
    s=s.replace('നബി (സ)','നബി \ufdfa').replace('നബി(സ)','നബി \ufdfa')
    return re.sub('(\u0d07|\u0d2e\u0d41)(\u0d38\u0d4d)(\u0d32)',lambda m:m.group(1)+m.group(2)+Z+m.group(3),s)
for path in sys.argv[1:]:
    raw=clean(open(path,encoding='utf-8').read()); lines=raw.split('\n')
    title=''; i=0
    while i<len(lines):
        if lines[i].startswith('# '): title=lines[i][2:].strip(); i+=1; break
        i+=1
    body='\n'.join(lines[i:]).strip()
    m=re.search(r'ഘട്ടം\s*([ഒരണ്ടമൂന്നനാലഞ്ചാറേഴെട്ടൊമ്പത്പത്ത്]+)\s*·\s*പാഠം\s*(\d+)\s*/\s*(\d+)', body)
    lvl_map={'ഒന്ന്':1,'രണ്ട്':2,'മൂന്ന്':3}
    level=1; num=0; total=0; assumes=''
    if m:
        level=lvl_map.get(m.group(1).strip(),1); num=int(m.group(2)); total=int(m.group(3))
        line_end=body.find('\n', m.end())
        line_start=body.rfind('\n', 0, m.start())+1
        line=body[line_start:line_end]
        assumes=line.split('അനുമാനിക്കുന്നത്:')[-1].strip() if 'അനുമാനിക്കുന്നത്' in line else ''
        body=body[:line_start]+body[line_end:].lstrip('\n')
    body=body.replace('**'+ 'ഘട്ടം','ഘട്ടം')
    meta={'title':title,'seoTitle':title+' | മനാറ','desc':'','slug':f'patham-{level}-{num:02d}',
          'order':num,'level':level,'lesson':num,'total':total,'assumes':assumes,
          'updated':'2026-12-28','related':[],'faq':[]}
    # short description: the paragraph before the first ## heading
    paras=[p.strip() for p in body.split('\n\n') if p.strip() and not p.strip().startswith(('#','|','>','-','1.','**ഘട്ടം'))]
    d=re.sub(r'[*_`\[\]]|\([^)]*\)','',paras[0]) if paras else title
    d=re.sub(r'\s+',' ',d)
    meta['desc']=d[:150].rsplit(' ',1)[0]+'…' if len(d)>150 else d
    open(f'content/arabi/{meta["slug"]}.md','w',encoding='utf-8').write('---\n'+json.dumps(meta,ensure_ascii=False)+'\n---\n'+body+'\n')
    print('wrote',meta['slug'],'level',level,'lesson',num,'of',total,'|',title[:40])

import os,re,json,html
from html.parser import HTMLParser
DIST='dist'
pages=[]
for root,dirs,files in os.walk(DIST):
    for f in files:
        if f.endswith('.html'):
            pages.append(os.path.join(root,f))
issues=[]
titles={};descs={}
class P(HTMLParser):
    def __init__(self):
        super().__init__();self.stack=[];self.h1=0;self.title='';self.desc='';self.canon='';self.jsonld=[];self.hrefs=[];self.in_title=False;self.cur_ld=None;self.quotes=0;self.refs=0;self.answer=0
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='title':self.in_title=True
        if tag=='meta' and a.get('name')=='description':self.desc=a.get('content','')
        if tag=='link' and a.get('rel')=='canonical':self.canon=a.get('href','')
        if tag=='h1':self.h1+=1
        if tag=='a' and a.get('href'):self.hrefs.append(a['href'])
        if tag=='script' and a.get('type')=='application/ld+json':self.cur_ld=''
        if tag=='figure' and 'quote' in (a.get('class') or ''):self.quotes+=1
        if tag=='blockquote':self.quotes+=1
        if tag=='section' and 'refs' in (a.get('class') or ''):self.refs+=1
        if tag=='aside' and 'answer' in (a.get('class') or ''):self.answer+=1
    def handle_endtag(self,tag):
        if tag=='title':self.in_title=False
        if tag=='script' and self.cur_ld is not None:
            self.jsonld.append(self.cur_ld);self.cur_ld=None
    def handle_data(self,d):
        if self.in_title:self.title+=d
        if self.cur_ld is not None:self.cur_ld+=d
fatal=[]
SKIP=('measure.html','404.html')
for p in pages:
    s=open(p,encoding='utf-8').read()
    q=P();q.feed(s)
    rel=os.path.relpath(p,DIST)
    # redirect stubs and loose utility files are not pages: they carry no text
    if 'http-equiv="refresh"' in s or rel.startswith('assets'+os.sep) or rel in SKIP:
        continue
    if q.h1!=1:issues.append(f'{rel}: h1 count {q.h1}')
    if not q.desc:fatal.append(f'{rel}: no meta description')
    elif not (60<=len(q.desc)<=175):issues.append(f'{rel}: desc len {len(q.desc)}')
    if len(q.title)>70:issues.append(f'{rel}: title len {len(q.title)}: {q.title}')
    if q.title in titles:fatal.append(f'{rel}: duplicate title with {titles[q.title]}')
    titles[q.title]=rel
    if q.desc in descs:fatal.append(f'{rel}: duplicate desc with {descs[q.desc]}')
    descs[q.desc]=rel
    if '—' in s:issues.append(f'{rel}: em dash present')
    for ld in q.jsonld:
        try:json.loads(ld)
        except Exception as e:issues.append(f'{rel}: bad JSON-LD {e}')
    # broken internal links
    for h in [x.split('?')[0].split('#')[0] for x in q.hrefs]:
        if not h: continue
        if re.match(r'^(https?:|mailto:|#)',h):continue
        if h.startswith('/'):
            target=os.path.normpath(os.path.join(DIST,h.lstrip('/')))
        else:
            base=os.path.dirname(p)
            target=os.path.normpath(os.path.join(base,h))
        if h.endswith('/') or h=='':
            target=os.path.join(target,'index.html')
        if not os.path.exists(target):issues.append(f'{rel}: broken link {h}')
    # article checks
    if '/index.html' in p and os.path.dirname(p).count('/')>=1 and rel not in ('index.html',) and rel.split(os.sep)[0] in ('adisthanangal','marupadi','sanshayam','aashayangal','parichayam','uruvikal'):
        if rel.split(os.sep)[0]!='parichayam' and rel.split(os.sep)[0]!='uruvikal':
            if q.answer!=1:issues.append(f'{rel}: answer box {q.answer}')
            is_story = rel.startswith('tarikh/katha-')
            if q.quotes<1 and not is_story and q.refs<1:issues.append(f'{rel}: no quotes and no references')
            if q.refs!=1:issues.append(f'{rel}: refs {q.refs}')
print('pages',len(pages))
print('issues',len(issues))
for i in issues:print(' -',i)
print('metadata failures',len(fatal))
for i in fatal:print(' !',i)

def search_index():
    """Every URL the search index lists must exist as a page in dist."""
    import json, os
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    idx = json.load(open(os.path.join(root, 'dist', 'search-index.json'), encoding='utf-8'))
    missing = []
    for e in idx:
        rel = e['path'].strip('/')
        if not os.path.exists(os.path.join(root, 'dist', rel, 'index.html')):
            missing.append(e['path'])
    print('search index', len(idx), 'entries, entries with no page', len(missing))
    for m in missing:
        print(' - search index lists a page that does not exist:', m)
    return missing


search_missing = search_index()


def redirects():
    """Every old slug must have a stub and a live target, and dist/_redirects
    must agree with the stub. See tools/check-redirects.py."""
    import subprocess, sys, os
    here = os.path.dirname(os.path.abspath(__file__))
    r = subprocess.run([sys.executable, os.path.join(here, 'check-redirects.py')],
                       capture_output=True, text=True)
    print(r.stdout.strip() or r.stderr.strip())
    return r.returncode


redirect_fail = redirects()


def tap_targets():
    """Fail loudly if any control outside prose is under 44px."""
    import subprocess, sys, os
    here = os.path.dirname(os.path.abspath(__file__))
    for page in ('/', '/namaskaram-samayam/', '/fiqh/', '/tarikh/', '/quran/', '/aqeeda/', '/dua/', '/hadees/', '/seerah/', '/sthree/', '/adab/', '/kids/', '/mahasin/'):
        r = subprocess.run([sys.executable, os.path.join(here, 'check-targets.py'), page],
                           capture_output=True, text=True)
        print(r.stdout.strip() or r.stderr.strip())
        if r.returncode == 1:
            print('FAIL: tap targets under 44 on', page)

tap_targets()

if search_missing:
    print('FAIL: the search index lists', len(search_missing), 'page(s) that do not exist')
    raise SystemExit(1)

if redirect_fail:
    print('FAIL: an old slug does not lead to a page that exists')
    raise SystemExit(1)

if fatal:
    print('FAIL: page metadata is not unique or missing on', len(fatal), 'page(s)')
    raise SystemExit(1)

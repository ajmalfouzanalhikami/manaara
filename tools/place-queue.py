#!/usr/bin/env python3
"""Place queued desk pages into content/ by section, stripping any path from the slug.
Usage: python3 tools/place-queue.py            (places everything listed below)
       python3 tools/place-queue.py --dry-run  (prints what it would do)
Order values are the ones the desks assigned; edit the tables as new blocks arrive."""
import json,re,sys,os
DRY = '--dry-run' in sys.argv
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DL = '/downloads/'

def parse(src):
    t = open(src,encoding='utf-8').read()
    m = re.match(r'^---\n(.*?)\n---\n?(.*)$', t, re.S)
    if not m: raise SystemExit('no frontmatter: '+src)
    head, body = m.group(1).strip(), m.group(2).strip()
    body = re.sub(r'^#\s+.*\n','',body,count=1).strip()
    if head.startswith('{'):
        meta = json.loads(head)
    else:
        meta = {}
        for line in head.split('\n'):
            if ': ' in line:
                k,v = line.split(': ',1); meta[k.strip()] = v.strip().strip('"')
    return meta, body

def place(src, section, extra):
    meta, body = parse(src)
    slug = meta.get('slug') or re.sub(r'\.md$','',os.path.basename(src)).rsplit('-',1)[0]
    meta['slug'] = slug.split('/')[-1].strip()      # safety net: bare slug only
    meta.setdefault('seoTitle', meta.get('title',''))
    meta.update(extra); meta.setdefault('updated','2026-12-28')
    dest = os.path.join(ROOT,'content',section,meta['slug']+'.md')
    if DRY: print('would place', dest, extra); return
    open(dest,'w',encoding='utf-8').write('---\n'+json.dumps(meta,ensure_ascii=False)+'\n---\n'+body+'\n')
    print('placed', meta['slug'])

# --- fiqh (bare slugs; order 101+) -----------------------------------------
FIQH = [('fiqh-wudu',101),('fiqh-ghusl',102),('fiqh-tayammum',103),('fiqh-namaskara-samayam',104),
        ('fiqh-jumua',105),('fiqh-jamaath',106),('fiqh-witr',107),('fiqh-nomb-muriyunnath',108),
        ('fiqh-ithikaf',109),('fiqh-fitr',110),('fiqh-niswab',111),('fiqh-sakath-arhar',112),
        ('fiqh-ananthara',113),('fiqh-ohari',114),('fiqh-umra',115),('fiqh-ihram',116),
        ('fiqh-twawaf',117),('fiqh-ulhiyya',118),('fiqh-nikah',119),('fiqh-mahr',120),
        ('fiqh-fatwa-maryada',121),('fiqh-hukm',122),('fiqh-miswak',123),('fiqh-najas',124),
        ('fiqh-istinja',125),('fiqh-bank',126),('fiqh-rawatib',127),('fiqh-tahajjud',128),
        ('fiqh-duha',129),('fiqh-qasr',130),('fiqh-halal',131),('fiqh-ijara',132),('fiqh-talaq',133),
        ('fiqh-usul',134),('fiqh-maqasid',135),('fiqh-qawaid',136),('fiqh-ijtihad',137),('fiqh-taqlid',138),
        ('fiqh-rogi-namaskaram',139),('fiqh-mayyith',140),('fiqh-sahw',141),('fiqh-namaskaram-muriyunnath',142),
        ('fiqh-khushu',143),('fiqh-eid',144),('fiqh-khusuf',145),('fiqh-sujud-tilawat',146),('fiqh-rogi-yathra',147),
        ('fiqh-lailatul-qadr',148),('fiqh-nafil-nomb',149),('fiqh-ramadan',150),('fiqh-swarna-velli',151),
        ('fiqh-sakath-panam',152),('fiqh-sakath-kachavadam',153),('fiqh-sakath-krishi',154),('fiqh-sakath-arkku',155),
        ('fiqh-sakath-kadam',156),('fiqh-swadqa',157),('fiqh-waqf',158),('fiqh-wasiyyat',159),('fiqh-sai',160),
        ('fiqh-mina-arafa',161),('fiqh-hajj-nirbandham',162),('fiqh-badal-hajj',163),('fiqh-baia',164),
        ('fiqh-banking',165),('fiqh-kadam',166),('fiqh-amanath',167),('fiqh-shirkath',168),
        ('fiqh-haram-kachavadam',169),('fiqh-madyam',170),('fiqh-kadalam',171),('fiqh-vasthram',172),
        ('fiqh-madina',173),('fiqh-aqeeqa',174),('fiqh-nercha',175),('fiqh-vivaham-ar',176),('fiqh-walima',177),
        ('fiqh-khulu-faskh',178),('fiqh-dampathya',179),('fiqh-makkal',180),('fiqh-mathapithakkal',181),('fiqh-dath',182)]

# --- tarikh (era + order as the desks sent them) ---------------------------
TARIKH = [(['umar-aziz',1],'tabiun'),(['hasan-basri',2],'tabiun'),(['said-jubayr',3],'tabiun'),
          (['baqir',4],'tabiun'),(['jafar-sadiq',5],'tabiun'),(['sufyan-thawri',6],'tabiun'),
          (['abu-hanifa',4],'ulama'),(['malik',5],'ulama'),(['shafii',6],'ulama'),
          (['ahmad-hanbal',7],'ulama'),(['bukhari',8],'ulama'),(['muslim',9],'ulama'),
          (['ibn-majah',10],'ulama'),(['ibn-taymiyyah',11],'ulama'),(['ibn-kathir',12],'ulama'),
          (['dhahabi',13],'ulama'),(['nawawi',14],'ulama'),(['ibn-hajar',15],'ulama'),(['ghazali',16],'ulama'),
          (['ibn-khaldun',1],'islamic'),(['ibn-battuta',2],'islamic'),(['biruni',3],'islamic'),
          (['khwarizmi',4],'islamic'),(['ibn-sina',5],'islamic'),(['ibn-rushd',6],'islamic'),
          (['razi',7],'islamic'),(['ibn-haytham',8],'islamic'),(['idrisi',9],'islamic'),
          (['battani',10],'islamic'),(['kashi',11],'islamic'),(['siraf',12],'islamic'),
          (['arab-sea-route',13],'islamic'),(['maldives',14],'islamic'),
          (['arab-sind-rule',11],'india'),(['debal',12],'india'),
          (['ibn-battuta-malabar',16],'kerala'),(['pepper',18],'kerala'),(['kollam-port',19],'kerala'),
          (['shahbandar',20],'kerala'),
          (['wufud',31],'seerah'),(['kaab-ibn-malik',32],'seerah')]

# --- adab / samakalika -----------------------------------------------------
ADAB = ['ikhlas','taqwa','tawakkul','yaqeen','haya','sidq','iffath','zuhd','khanaa','tawadu','ujub','takabbur',
        'hasad','gheebath','nameema','buhtan','kopam','hubbud-dunya','shuhh','tawba','khawf-raja','muraqaba',
        'muhasaba','jihadun-nafs','kallam','shapikkal','parihasam','vagdanam','sathyasakshyam','nabiyude-maryada',
        'swahabikalude-swabhavam','sambhashana-maryada','sandarshana-maryada','athithi-satkaram','bhakshana-maryada',
        'vasthradharana-maryada','yathra-maryada','phone-maryada','samayam','dampathya-maryada']

def files_for(slug):
    """find the newest /downloads file whose name starts with the slug"""
    hits = sorted((os.path.getmtime(p),p) for p in __import__('glob').glob(DL+slug+'*.md'))
    return hits[-1][1] if hits else None

def main():
    missing = []
    for slug, order in FIQH:
        f = files_for(slug)
        if not f: missing.append(slug); continue
        place(f,'fiqh',{'order':order})
    for (slug, order), era in [(t[0], t[1]) for t in TARIKH]:
        f = files_for(slug)
        if not f: missing.append(slug); continue
        place(f,'tarikh',{'era':era,'order':order})
    for i, slug in enumerate(ADAB, start=1):
        f = files_for(slug)
        if not f: missing.append(slug); continue
        place(f,'adab',{'order':i})
    if missing: print('NOT FOUND IN /downloads:', ', '.join(missing))

if __name__ == '__main__':
    main()

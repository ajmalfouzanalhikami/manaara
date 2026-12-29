#!/usr/bin/env python3
"""sweep.py - run check.py over every page in the tree, not just a patch.

Writes data/check-debt.json: one entry per failing page with the rules it
breaks, plus a class count. Exit 0 always: this reports, the build gates.
"""
import json, os, re, subprocess, sys, datetime, collections, glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

def classify(line):
    if 'no :::refs fence' in line: return 'no refs fence'
    if 'but the refs omit it' in line: return 'verse in body, not in refs'
    if 'but the body never uses' in line: return 'refs cite a verse the body omits'
    if 'ZWNJ missing' in line: return 'ZWNJ missing'
    if 'ligature' in line: return 'ligature in title/desc'
    if 'same verse fenced' in line: return 'same verse fenced twice'
    if 'does not match' in line: return 'slug mismatch'
    return 'other'

AR = re.compile(r'[\u0600-\u06ff]')

def blockquote_verses(path):
    """Arabic written as a bare blockquote, outside any fence: invisible to check.py."""
    t = open(path, encoding='utf-8').read()
    n, infence = 0, False
    for line in t.split('\n'):
        s = line.strip()
        if s.startswith(':::'):
            infence = False if s == ':::' else not infence
            continue
        if infence or not s.startswith('>'):
            continue
        txt = s.lstrip('> ').strip()
        ar, tot = len(AR.findall(txt)), len(re.sub(r'\s', '', txt))
        if ar >= 15 and ar / max(tot, 1) > 0.5:
            n += 1
    return n

def needs_citation(path):
    """A page with no refs fence is only debt if it makes a scriptural claim."""
    t = open(path, encoding='utf-8').read()
    body = t[t.index('\n---', 4) + 4:] if t.startswith('---\n') else t
    if ':::ayah' in body or ':::hadith' in body:
        return 'fence in body, no refs fence'
    if AR.search(body):
        return 'Arabic in body, no refs fence'
    if re.search(r'\d{1,3}:\d{1,3}', body):
        return 'verse reference in body, no refs fence'
    return None

def main():
    out = subprocess.run([sys.executable, 'tools/check.py', 'content'],
                         capture_output=True, text=True).stdout
    pages, cur = {}, None
    for line in out.splitlines():
        m = re.match(r'^FAIL (\S+)', line)
        if m:
            cur = m.group(1); pages[cur] = []; continue
        m = re.match(r'^\s+-\s+(.*)$', line)
        if m and cur:
            pages[cur].append({'rule': classify(m.group(1)), 'detail': m.group(1).strip()})
    tail = re.search(r'(\d+)/(\d+) pages pass, (\d+) fail', out)
    passing, total = (int(tail.group(1)), int(tail.group(2))) if tail else (0, 0)
    for slug in list(pages):
        path = slug if os.path.exists(slug) else slug
        if os.path.exists(path):
            n = blockquote_verses(path)
            if n:
                pages[slug].append({'rule': 'Arabic blockquote outside a fence',
                                    'detail': f'{n} unfenced Arabic blockquote(s)'})
            if any(r['rule'] == 'no refs fence' for r in pages[slug]):
                why = needs_citation(path)
                for r in pages[slug]:
                    if r['rule'] == 'no refs fence':
                        r['rule'] = why or 'no refs fence (no scriptural claim)'
    classes = collections.Counter(r['rule'] for v in pages.values() for r in v)
    data = {'generated_at': datetime.datetime.now().astimezone().isoformat(timespec='seconds'),
            'pages_checked': total, 'pages_pass': passing, 'pages_fail': len(pages),
            'classes': dict(classes.most_common()), 'pages': pages}
    os.makedirs('data', exist_ok=True)
    with open('data/check-debt.json', 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print(f"sweep: {passing}/{total} pages pass, {len(pages)} fail")
    for k, v in classes.most_common():
        print(f"  {v:4d}  {k}")
    return 0

if __name__ == '__main__':
    sys.exit(main())

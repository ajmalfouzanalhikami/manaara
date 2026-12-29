#!/usr/bin/env python3
"""sweep.py - run check.py over every page in the tree, not just a patch.

Writes data/check-debt.json: one entry per failing page with the rules it
breaks, plus a class count. Exit 0 always: this reports, the build gates.
"""
import json, os, re, subprocess, sys, datetime, collections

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

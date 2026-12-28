#!/usr/bin/env python3
"""Every old slug must lead to a page that exists.

Checks dist/_redirects and the HTML stubs together:
  - each source has a stub at dist/<from>/index.html
  - each target exists in dist
  - the stub's meta refresh resolves to the same target as _redirects
Prints a line per problem and exits 1 if any is found."""
import os, re, sys
from urllib.parse import urljoin, urlsplit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, 'dist')

def page_exists(path):
    p = path.strip('/')
    full = os.path.join(DIST, p, 'index.html') if p else os.path.join(DIST, 'index.html')
    return os.path.exists(full)

def main():
    rules = os.path.join(DIST, '_redirects')
    if not os.path.exists(rules):
        print('FAIL: dist/_redirects is missing')
        return 1
    pairs = []
    for line in open(rules, encoding='utf-8'):
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        parts = line.split()
        if len(parts) < 3:
            print(' - malformed rule:', line)
            continue
        pairs.append((parts[0].strip('/'), parts[1].strip('/')))
    bad = 0
    seen = set()
    for src, dst in pairs:
        if src in seen:
            continue
        seen.add(src)
        stub = os.path.join(DIST, src, 'index.html')
        if not os.path.exists(stub):
            print(' - no stub for old slug:', src)
            bad += 1
            continue
        if not page_exists(dst):
            print(' - target does not exist:', src, '->', dst)
            bad += 1
        html = open(stub, encoding='utf-8').read()
        m = re.search(r'http-equiv="refresh" content="0;url=([^"]+)"', html)
        if not m:
            print(' - stub has no refresh:', src)
            bad += 1
            continue
        resolved = urlsplit(urljoin('https://x.invalid/' + src + '/', m.group(1))).path.strip('/')
        if resolved != dst.strip('/'):
            print(' - stub and _redirects disagree:', src, '->', resolved, 'vs', dst)
            bad += 1
    print('redirects', len(seen), 'old slugs, problems', bad)
    return 1 if bad else 0

if __name__ == '__main__':
    sys.exit(main())

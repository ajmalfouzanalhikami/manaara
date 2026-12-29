#!/usr/bin/env python3
"""Fail if a content page disappeared and its old URL has no 301.

Run from the repo root before a push:

    python3 tools/check-deletions.py

Compares the tree against origin/main (or --base), collects every content/*.md
that is gone, and checks each one against the REDIRECTS table in build.mjs.
A page that is deleted without a redirect is a silent 404 for a reader who
bookmarked it, and nothing else in the build notices, so this is a hard check
rather than a warning. Exit 0 means every deletion is accounted for.
"""
import re, subprocess, sys, os

def git(*a):
    return subprocess.check_output(['git', *a], text=True)

def redirects():
    src = open('build.mjs', encoding='utf-8').read()
    i = src.find('const REDIRECTS = [')
    j = src.find('];', i)
    return {a for a, _ in re.findall(r"\['([^']+)',\s*'([^']+)'\]", src[i:j])}

def main():
    base = 'origin/main'
    args = sys.argv[1:]
    if '--base' in args:
        base = args[args.index('--base') + 1]
    try:
        diff = git('diff', '--name-only', '--diff-filter=D', f'{base}...HEAD', '--', 'content')
    except subprocess.CalledProcessError:
        print(f'check-deletions: cannot diff against {base}', file=sys.stderr)
        return 2
    gone = [l.strip() for l in diff.splitlines() if l.strip().endswith('.md')]
    gone = [g for g in gone if not os.path.isfile(g)]
    table = redirects()
    missing = [g for g in gone if g[len('content/'):].rsplit('.md', 1)[0] not in table]
    print(f'deletions: {len(gone)} page(s) gone since {base}, {len(gone) - len(missing)} with a 301, {len(missing)} without')
    for m in missing:
        print(f'  - no redirect: {m}')
    if missing:
        print('\nFAIL: a page was deleted and its old address has no 301. Add the redirect to build.mjs, or restore the page.', file=sys.stderr)
        return 1
    return 0

if __name__ == '__main__':
    sys.exit(main())

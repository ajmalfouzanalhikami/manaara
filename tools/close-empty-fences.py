#!/usr/bin/env python3
"""close-empty-fences.py - an :::ayah or :::hadith with no verse body must be closed.

A desk file that writes :::ayah 2:256 and then goes straight on to prose has
left the block open and the build refuses the page. Where the block has no
verse body - the next line is a closer, another opener, blank-then-prose, or
anything that is not Arabic - the close belongs immediately after the opener.

Idempotent: a fence that already closes with ::: is left alone.

  python3 tools/close-empty-fences.py [--write] [paths...]
"""
import glob, io, re, sys

WRITE = '--write' in sys.argv
paths = []
for a in sys.argv[1:]:
    if a.startswith('--'):
        continue
    paths.extend(sorted(glob.glob(a + '/**/*.md', recursive=True)) if not a.endswith('.md') else [a])
paths = paths or sorted(glob.glob('content/**/*.md', recursive=True))

VERSE = re.compile(r"^[\u0600-\u06ff«]")
fixed = []
for p in paths:
    lines = io.open(p, encoding='utf-8').read().split('\n')
    out, i, n = [], 0, 0
    while i < len(lines):
        l = lines[i]
        out.append(l)
        kind = l.split()[0] if l.startswith(':::') and l.strip() != ':::' else None
        if kind in (':::ayah', ':::hadith'):
            j = i + 1
            while j < len(lines) and not lines[j].strip():
                j += 1
            nxt = lines[j].strip() if j < len(lines) else ''
            if nxt != ':::' and nxt != '' and not VERSE.match(nxt):
                # No verse body: the close belongs immediately after the opener.
                out.append(':::')
                n += 1
            elif nxt != ':::' and nxt != '':
                # Body = the lines after the opener up to the first blank or
                # the next marker. An unclosed fence closes at the end of it.
                k = j
                while k < len(lines) and lines[k].strip() and not lines[k].startswith(':::'):
                    k += 1
                if k < len(lines) and lines[k].strip() == ':::':
                    pass                      # closed properly, nothing to do
                else:
                    lines.insert(k, ':::')
                    n += 1
        i += 1
    # An orphan closer - a ::: with nothing open - is the same fault from the
    # other end, and it is what a repeated repair pass leaves behind.
    depth, kept = 0, []
    for l in out:
        s = l.strip()
        if s == ':::':
            if depth == 0:
                n += 1
                continue
            depth -= 1
        elif s.startswith(':::'):
            depth += 1
        kept.append(l)
    out = kept
    if n:
        fixed.append((p, n))
        if WRITE:
            io.open(p, 'w', encoding='utf-8').write('\n'.join(out))
for p, n in fixed:
    print(f'{p}: closed {n} fence(s) with no verse body')
print(f'{sum(n for _, n in fixed)} fence(s) in {len(fixed)} file(s)' + ('' if WRITE else '  (report only)'))

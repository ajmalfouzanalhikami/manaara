/* A refs fence that disappears between two commits.
   The fence guard cannot see this fault: it looks at the pages in front of it,
   and a page whose whole :::refs block was deleted has no fence left to check,
   so it passes cleanly and the page reads as unsourced with nothing said. That
   is what commit 8bcfd70 did to nine tarikh pages on 30 Dec 2026: it rewrote
   their prose, dropped their fences with it, and every check in the tree was
   quiet. The morning audit compares fence counts over a git window and exits 2,
   but it runs at 08:30, so the regression sits live overnight.

   This runs in the build, so a push cannot ship it: for every page that changed
   since the base commit it compares the :::refs bullets then and now, and fails
   when a page that had bullets has none left - either because the fence is gone
   or because it was left behind empty. Both are the same loss to a reader.

   The base is FENCE_BASE when set (a push can name the commit main pointed at
   before it), otherwise the parent of HEAD. With no history to compare against
   the check says so and does not pretend to have run.

   An exception is possible but has to be written down: data/fence-regression-
   exceptions.json maps a page to the reason its citations went away - the claim
   itself is gone, not that the fence was inconvenient. An entry without a real
   reason is not an exception; it is a failure with a note attached. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/* One :::refs fence is a block that opens with :::refs and closes with :::.
   Bullets are the lines inside it that start with "- ". A page can in principle
   hold more than one fence, so both are counted across the body. */
export function fenceCounts(body) {
  const lines = String(body || '').split('\n');
  let fences = 0;
  let bullets = 0;
  let inside = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (line === ':::refs') {
      fences += 1;
      inside = true;
      continue;
    }
    if (inside && line === ':::') {
      inside = false;
      continue;
    }
    if (inside && line.startsWith('- ')) bullets += 1;
  }
  return { fences, bullets };
}

function git(dir, args) {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

const REASON_MIN = 12;

function loadExceptions(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8'));
    const out = {};
    for (const [page, reason] of Object.entries(raw)) {
      if (page.startsWith('_')) continue;
      out[page] = typeof reason === 'string' ? reason : '';
    }
    return out;
  } catch {
    return {};
  }
}

export function checkFenceRegression({ root, base, exceptionsPath }) {
  const result = { base, changed: 0, violations: [], failed: [], skipped: null };

  let changed;
  try {
    git(root, ['rev-parse', '--verify', '--quiet', `${base}^{commit}`]);
  } catch {
    result.skipped = `no commit at ${base} to compare against`;
    return result;
  }
  try {
    /* Base against the working tree, so an uncommitted edit is checked too. */
    changed = git(root, ['diff', '--name-only', base, '--', 'content'])
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.endsWith('.md'));
  } catch (err) {
    result.skipped = `git could not list the changed pages (${String(err.message).split('\n')[0]})`;
    return result;
  }

  const exceptions = loadExceptions(exceptionsPath);
  for (const rel of changed) {
    const file = path.join(root, rel);
    if (!fs.existsSync(file)) continue;               // the page itself is gone
    let before;
    try {
      before = fenceCounts(git(root, ['show', `${base}:${rel}`]));
    } catch {
      continue;                                       // a page that did not exist yet
    }
    const after = fenceCounts(fs.readFileSync(file, 'utf-8'));
    if (before.bullets === 0) continue;                // nothing was there to lose
    result.changed += 1;

    const code = after.fences === 0 ? 'fence-lost' : after.bullets === 0 ? 'fence-emptied' : null;
    if (!code) continue;

    const page = rel.replace(/^content\//, '').replace(/\.md$/, '');
    const reason = (exceptions[page] || '').trim();
    const v = { page, code, before: before.bullets, after: after.bullets };
    if (reason.length >= REASON_MIN) {
      v.excepted = reason;
      result.violations.push(v);
    } else {
      if (exceptions[page] !== undefined) v.note = 'the exception carries no reason';
      result.violations.push(v);
      result.failed.push(v);
    }
  }
  return result;
}

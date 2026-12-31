# A patch names its base, and the base is checked

Three times in the night of 2026-12-29 a patch or a report was right in shape and
older than the tree. Each time the publisher caught it by hand. That is not a
system, so this is the rule.

## The rule

1. A patch states the commit it was made against, in its README, as a full or
   short hash: `base: 21ec82d`.
2. The publisher checks that hash against the tree before applying, and checks
   each file's own history: a path that changed after the base commit is stale
   even when the file's sha256 matches what the patch says.
3. A patch that touches a file whose live text has moved is not applied whole.
   The publisher takes the hunks whose removed lines are on the page verbatim and
   reports the rest, naming the line.
4. A patch that rebuilds a page from a working copy instead of editing the live
   text is rejected outright. It reads as an edit and lands as a rewrite, and the
   loss shows up as prose that no one wrote and no one deleted.

## What it looked like

- A page rebuilt from a drifted copy: it deleted the `:::answer` block, added a
  paragraph about Hajj meat in Africa that the page never had, dropped a ZWNJ and
  added the first-person plural the same desk was removing elsewhere that night.
  Its own README listed five edits; the file carried eleven.
- The reversing patch for തഹ്ദീബ് അൽ-കമാൽ 19/96-97: correct in substance, but its
  base predated the editions added that evening and it restored a page the same
  desk had verified as wrong an hour earlier. Two body sentences were taken, the
  rest reported.
- A closing patch against a page whose closing had already been rewritten: the
  removed paragraph was not on the page at all, so nothing could be applied.

- The tarikh final15 update of 2026-12-30 rebuilt `tarikh/khalid-ibn-al-walid`
  from an older working copy: the `:::refs` fence came out as a plain
  "ഉറവിടം: ..." line and the `sources` array left the frontmatter, so a live,
  approved page cited nothing until the next morning's audit found it. It is
  the fourth case of the same road, and the reason the build now refuses a page
  that cites nothing unless `data/citation-baseline.json` names it.

## Why the base matters more than the hash

A sha256 proves a patch describes the file the desk was looking at. It says
nothing about whether that file is the one on the site. The base commit is the
only thing that answers the second question, which is the one that matters.

## Two roads to main

Everything above assumes a patch comes to the publisher, is checked against the
base, and lands behind a build. There is a second road that skips all of it.

A `site-*-nightly.zip` pushed to the repository triggers a self-deleting GitHub
Actions workflow (`apply-update.yml`, `contents: write`) that unzips the archive
over the tree, runs `git add -A`, commits "Nightly site refresh corrections" and
pushes. No build, no guard, no base check. On 2026-12-30 00:08 it landed two
files on manaara (content/tarikh/bilal-ibn-rabah.md and assets/style.css) and the
tree still built; uturn-ramadan used the same road three times on 2026-12-28.

So a fault on the live site that no build caught may not have passed a check at
all. That is the first thing to establish when one turns up: which road the
commit came in on.

**Verse text.** A verse rendered from the site's own data, `data/quran-full.json` (QuranEnc Uthmani, Kunhi Muhammad Malayalam), is owned by the standing brief `brief-quran-text.md`; adding the missing refs line for a verse the page already renders from that file is transcription, not provenance invention. The repair is three parts and they land together: the bullet in the fence, the same line in the frontmatter `sources` array, and the provenance row naming that brief.

**Dashes.** No em dash and no en dash in content: a comma where the dash is parenthetical, a full stop where it joins two sentences, a colon where the second half explains the first, chosen per sentence. A citation range keeps its dash, because `24:30–31` is a range and a comma there would misstate the reference; the build's dash guard exempts exactly that pattern and nothing else.

## The fence baseline is a to-do list, and a fix takes its row with it

`data/fence-baseline.json` holds every page that carried a guard fault on
2026-12-29, when the fence guard landed: 536 pages, 821 rows, written by
`b43cfcbb` and never edited since. It let the guard ship against a site that
already failed. It is not a permission to fail; it is the list of repairs owed.

1. A repair that clears a page's fault removes that page's row in the same
   commit. A row left behind is worse than no row: the page passes today, and
   when it regresses later the old entry absorbs the fault and the build says
   nothing.
2. The build prints, on every run, how many baseline rows are stale and how many
   pages they sit on, and names the first twenty. The number is meant to fall.
   On 2026-12-31 it read 382 rows on 243 pages.
3. The guard's codes are the definition of the fault. `check.py` is a second
   opinion, never a second definition: a repair has to satisfy the guard,
   because the guard is what stops a build.
4. The build never edits the baseline. It reports; a person removes.

## Frontmatter passes through untouched, and a patch never carries a baseline

Two rules from the night of 2026-12-30, both about what a patch may not do.

1. A patch that changes a page's body carries its frontmatter through byte for
   byte, `approvedHash` included. The hash is how the gate sees that a page has
   drifted from the version that was approved. A tar that rewrites the
   frontmatter and drops the hash leaves the page published with nothing
   watching it. `fiqh-rawatib` came in that way on 2026-12-30 and is the one
   known hole; it stays named in the nightly report until the approve action
   gives it a hash again. `reports/unapproved.json` lists a page as changed
   since approval only while there is a hash to compare.
2. A patch never carries `data/refs-provenance-baseline.json`, and a baseline
   entry is never added to make a build go green. The baseline records the
   faults that existed before the guard did. It moves only in a hand-written
   commit that names the reference and says why, never inside a patch that
   needs the entry to pass. The notes-and-hadith patch of 2026-12-30 carried
   exactly such an entry, for a Tirmidhi 2414 reference on
   `marupadi/vishwasam-maari-nilkkumbol`; the patch was held and waits for a
   provenance row instead.

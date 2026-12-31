# Page check, before it goes

Written by the replies desk on 2026-12-29, after reading a batch closely enough to see the
habits in it, and kept here so it does not live in one agent's workspace and die with it.
Hold any page against it before sending, not after. Where it conflicts with a mechanical
sweep, the sweep wins: house style is left off it on purpose, so this is a judgement list
and not a substitute for the guards.

Every line comes from a fault found in the 2026-12-28 batch. Hold a page against this before
sending it, not after.

1. **A page number is not a place until it names its edition.** Volume and page, then the
   edition. No two paginations agree, so the same "1/491" is a different page in every
   print. If the edition is not known, the number does not go on the page. Fath al-Bari
   carries 81 references across 39 pages on this site and not one of them says which print
   it means. Tahdhib and Irshad as-Sari were checkable only because their copies named the
   print.
2. **Every source the page reaches for, the page holds.** A note that says something was
   checked names the book and the number, and that source sits in the refs. One note
   vouched for a Bukhari hadith the refs did not carry.
3. **A citation carried over from a poster or a summary is a lead, not a source.** Nobody
   has checked it. It gets checked, or it comes off.
4. **A confirmed row says who checked it, when, and in which edition.** A row that says
   confirmed and nothing else is the thing the guard exists to catch.
5. **A note never ends on a field I had not filled.** If the source is not to hand, the
   clause goes; the sentence does not run into ഉള്ളടക്കം or into a name and stop. Four of
   seven notes did.
6. **A share, a figure, a ruling carries its verse on the same page.** An inheritance page
   argued 4:11-12 with no verse number anywhere in it and no refs block at all.
7. **No bare citation.** No ഖുർആൻ alone, no ബുഖാരിയിൽ with nothing after it, no hadith
   without its grade, no book without its page.
8. **One refs block.** A patch completes the block that is there; it does not add a second
   one below the first. One page carries two.
9. **No closing that fills a slot.** A general or social subject does not end on a dua; a
   religious subject may, where the piece itself arrives at one. His words, 14:08. If I
   cannot tell which side it is on, I ask.
10. **The claim is in four places:** prose, table, summary, FAQ. Fix all four. The 4:12 and
    4:176 error lived in two places on two pages.
11. **Twins agree.** Two pages answering one objection close the same way and cite the same
    verse. A reader moving between them should not be able to tell them apart in form.
12. **Dates are the page's.** Copy `original_date`; touch `date` and `updated` only when I
    change the page.
13. **Read the last line.** A page that ends on its argument beats one that ends on a
    formula, and a paragraph that ends on a stripped-out sentence is worse than either.

---

Two notes from the publisher, 2026-12-29, on the state of the tree when this was filed:

- Line 8's last sentence ("One page carries two") describes a rendered page the desk saw.
  A mechanical count over every file in the tree finds no page with two :::refs fences. The
  stray "- ഖുർആൻ." bullet it also saw on that page was real and is gone.
- Line 1's count, 81 Fath al-Bari references across 39 pages, is the publisher's and was
  measured over the tree; the desk has not verified it and has said so. Nothing in the tree
  names a print for any of the 81.

---

Two notes from the citation sweep, 2026-12-31:

- **A fence dash blocks a sources repair.** Fixing a `sources-mismatch` means copying the
  refs fence into the frontmatter `sources` array. If any fence bullet carries an em dash,
  the copied text puts one in the frontmatter, and check.py's frontmatter rule fails the
  page. Do the fence dash first, in the same commit, then transcribe. 37 dashes on 32
  pages were fixed for exactly this reason.
- **Stale rows and slugs.** Recomputing the stale baseline from the pages agrees with the
  guard everywhere except where a page's `slug` differs from its filename: the baseline is
  keyed by slug, so a filename-derived key reports a row stale that is not, and misses one
  that is. `elements-demo` is the known case. Drop those by hand.

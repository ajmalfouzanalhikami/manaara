# The verse standard

One stream only. Every verse on the site renders from `data/quran-full.json`:
the QuranEnc Uthmani Arabic text with the Malayalam translation of Kunhi Muhammad
(`malayalam_kunhi v1.0.3`). The file carries all 6,236 ayahs and 114 surahs, and
its own `source` field records that edition.

There is no second edition and no override. `data/quran.json` was a 226-ref file
filled from another provider; it was removed on 2026-12-28 so that no verse can
render in a different Arabic rendering from the one beside it. A page never
carries verse text of its own: a `:::ayah <surah> <s>:<a>` fence renders from the
data, and any inline body a desk supplies is compared and then dropped.

## How a desk verse is compared

- Arabic: compared after normalising. Diacritics are stripped (U+0610-061A,
  U+064B-065F, U+0670, U+06D6-06ED), ZWJ, ZWNJ and tatweel are removed,
  ا/أ/إ/آ/ٱ fold to ا, ى folds to ي, whitespace collapses.
- Malayalam: letters must match exactly. Punctuation and joiner forms are not
  differences in the verse: ZWJ and ZWNJ are ignored, spaces before a full stop
  are ignored, and terminal punctuation is ignored. A missing or extra full stop
  is not a mismatch. A different word, a different letter, or a different
  conjunct order is.

Where a body differs, `tools/strip-ayah-bodies.py` drops it so the page renders
the data, and logs the case to `docs/ayah-bodies-stripped.txt`. A verse block
that opens twice or closes twice fails the build (`checkFences` in `build.mjs`).

## When a verse may be shown

A verse may be shown for one of two reasons: it carries the claim, or it is the
primary account of an event the page narrates. The sentence introducing it must
make clear which. A verse that does neither is removed.

The second reason is the one that gets lost. A page can argue a point without
the verse that tells the story the page is telling, and still owe that verse to
the reader: it is the Quran's own account of the moment, not evidence for the
argument. Such a verse is introduced as exactly that, so a reader is never left
to guess whether a quotation is the proof or the record.

This is also the test the refs block is held to. A verse named in the refs and
shown nowhere on the page is a fault whether the body once quoted it or never
did, and the fence check reports it as refs-without-verse.

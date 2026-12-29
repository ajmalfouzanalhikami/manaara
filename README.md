# മനാറ (Manaara)

A static, pre-rendered Malayalam website on Islam: basics, replies to misconceptions, answers to common doubts, and core concepts. No framework, no dependencies, no tracking, no ads.

## Build

```bash
node build.mjs        # writes dist/
python3 tools/qa.py   # SEO + link + structure checks over dist/
```

Open `dist/index.html` directly, or serve it: `python3 -m http.server -d dist 8000`.

## Structure

```
site.json              site name, base URL, section list (title, description, intro)
content/<section>/*.md one file per article; first block is a JSON frontmatter
content/pages/*.md     standalone pages (about, sources)
data/quran.json        verified verses: Uthmani Arabic + Malayalam translation + caption
data/hadith.json       verified hadith: collection, number, exact Arabic, Malayalam, source link
assets/style.css       the whole stylesheet (fonts are inlined at its top)
assets/fonts/          self-hosted Manjari, Noto Serif Malayalam, Amiri (woff2 subsets)
build.mjs              the generator (HTML, sitemap.xml, robots.txt, 404, JSON-LD)
tools/                 content helpers: fetchverses.py, mkhadith.py, qa.py
```

## Writing a page

```markdown
---
{"title":"…","seoTitle":"… | മനാറ","desc":"…","slug":"my-page","order":3,
 "updated":"2026-12-28","related":["other-slug"],"faq":[{"q":"…","a":"…"}]}
---
:::answer
The short answer, shown in the box at the top.
:::

## A section heading

Body text. Link to another page with [anchor text](other-slug).

> V:2:255
> H:b8

:::note
A caveat.
:::

:::refs
- സ്വഹീഹുൽ ബുഖാരി: 8
:::
```

`> V:surah:ayah` and `> H:key` pull the Arabic, the Malayalam translation and the caption from `data/`. **The build fails on an unknown reference**, so a citation cannot be invented silently.

## Adding a verse or a hadith

Verses come from one stream only: `data/quran-full.json`, QuranEnc `malayalam_kunhi v1.0.3` with the Uthmani Arabic and the Kunhi Muhammad translation, all 6,236 ayahs. Nothing is appended to it by hand, and a second edition must never sit behind a merge and override some verses. Hadith come from `data/hadith.json`, rebuilt with:

```bash
python3 tools/mkhadith.py /tmp/ara-bukhari.min.json
```

`tools/mkhadith.py` slices the exact Arabic matn out of the dataset by a marker, so the Arabic is never retyped. Malayalam translations live in that file and are written by hand.

### The verse block

Two forms are accepted. Reference only is preferred for new pages.

Reference only:

```markdown
:::ayah അൽ-ബഖറ 2:255
:::
```

The builder fills the Arabic, the Malayalam and the caption from `data/quran-full.json`. Nothing is typed, so nothing can drift.

The older three-line form still builds, and the lines it carries are checked against the data character by character:

```markdown
:::ayah അൽ-ബഖറ 2:255
<Arabic>
<Malayalam>
:::
```

Three traps in the three-line form:

- The first body line is always read as Arabic. A body that starts with Malayalam fails as an Arabic mismatch.
- A body with Arabic only is fine; the Malayalam is filled from the data.
- An elided or paraphrased Malayalam line fails. Give the data's text exactly, or give no body at all.

A reference that is not in the data fails the build.

## Content rules (do not relax)

- Salafi scholarship only: Qur'an, authentic Sunnah, and the understanding of the Salaf.
- Every hadith carries collection and number; weak (da'if) reports are left out; a report whose authenticity is uncertain is flagged as such.
- A scholar's words are quoted exactly, with book and page. Paraphrase is never presented as a quotation; unverified explanations are listed under "വിശദീകരണത്തിന്" with the book name only.
- Malayalam is translated by meaning, not word for word.

## A named report is a report opened

A page may not attribute a claim to a named report, and may not carry a figure of any kind, until someone has opened the report itself and matched the claim against it, sentence against sentence. Not the headline, not a search-result snippet, not another page's summary of it. The report.

Why this rule exists, in one afternoon's work. Three samooham pages were found to say more than their sources did. Two of them named no report at all, so the obvious repair was to name one; the names turned out to be the smaller half of the problem. Behind one name the report gave a share that had risen while the page said a count had risen. Behind another, the two events the page paired on a single day were three weeks apart, and one of the two was not a death at all. Both pages had been live for days with a right-sounding sentence and a wrong fact inside it.

- A missing name is a hole a reader can see. A wrong number behind a right name is a hole nobody sees until someone checks.
- A number on a page is checked by nothing unless someone checks it. If a figure is in the page, it must be the figure in the report, with the report's date and headline in the refs and its URL in a Malayalam-labelled link.
- The order of the work is the rule: open the report, write the sentence from it, then name it.

### Two ways this guard can look green while checking nothing

Both of these happened on the day the guard was built, and both make a passing build mean less than it appears to.

- **`docs/report-baseline.json` is a map, not a list.** It is keyed by page path, with `"silent"` or `"wordsense: <word>, <sense>"` as the value, and the guard fails only a page whose key is *absent* from it and whose refs name nothing. Rebuild it with `node build.mjs --write-report-baseline`, or load it, remove the fixed page by key, and write it back. If it is ever rewritten as a plain list, every lookup misses, so every silent page reads as new — and if it is rewritten as a list of paths that happen to parse, the opposite happens and nothing is ever flagged. A page comes off the baseline in the commit that fixes it, and nothing joins it except a commit that says why.
- **Do not pipe the build into `grep` and call it green.** `node build.mjs | grep reports` shows you the line you wanted and hides the `FAIL:` line and the thrown error that came with it; the shell reports `grep`'s exit code, not the build's. Run `node build.mjs` bare before pushing, or check `${PIPESTATUS[0]}`.

The general form: a check that passes because its pattern matched nothing is not a check. When a guard prints a ratio, prove it fails by breaking it on purpose once, and read the exit code of the thing you actually care about.

### What the rule can and cannot see

The build line reads `reports: N attribute a claim to a report, M name one, X unnamed in the baseline, Y word-sense`. Three numbers, three jobs: `N - M` is what is still outstanding, `X` is the real outstanding count (a page that attributes and has not named its report yet), and `Y` is the rule's own false positives, each one labelled in the baseline with the word and the sense that fired it.

A `wordsense` entry is not work and does not come off the list by being edited. It comes off when the rule stops matching that page, or when the page changes so the word is no longer there. Writing the sense next to the word is the point: twenty pages under one label is a place nobody looks, and twenty pages each saying "മാധ്യമം, the media in general" is a list anyone can audit without opening a page.

The rule matches a word, and a word is not a sense. On this site റിപ്പോർട്ട് is mostly a hadith narration, മാധ്യമം is as often "the media" as "an intermediary", ഏജൻസി is a recruitment agency, സർവേ is a survey nobody has done, and അധികാരികൾ is "the authorities". Narrowing the rule to drop those senses would also stop it catching a page that attributes a real claim to "the media" without naming which outlet, so the senses are labelled instead of excluded.

And the shape it still cannot see: **a named book with an author is a named source.** The "names the report" test wants a URL or a news word, so a page whose refs are Dalrymple, Metcalf and the Delhi Urdu Akhbar reads as unnamed until one of them gets a link. That is the seventh shape this site has produced. There will be an eighth.

- Headings that are numbered must run 1..N with no gap and no repeat. A heading opening with a year (`## 1857: …`, `## 1707-1857`) is a date, not a position, and is left alone; a page with no numbered headings is not this guard's business. The build prints how many pages number their headings, how many are out of sequence, and how many are held in `docs/heading-baseline.json`; a page not in the baseline that breaks the run fails the build. Rebuild with `node build.mjs --write-heading-baseline`.

## The URL comes from the slug

A page's address is its `slug` field. Never its filename, never its directory.

- `content/keralam/madrasa-2024-10-16.md` with `"slug":"madrasa-2024-10-16"` is `/keralam/madrasa-2024-10-16/`.
- `content/mahasin/tawhid.md` with `"slug":"tawhid-simple"` is `/mahasin/tawhid-simple/`, not `/mahasin/tawhid/`.
- `content/pages/parichayam.md` with `"slug":"parichayam"` is `/parichayam/`, not `/pages/parichayam/`.

Two desks have reported live pages as missing because they matched filenames against the site. Match the slug, or match the title against the built pages; a page that is live under a different slug is not missing, it is named something else.

## Rules the build enforces

A page that breaks one of these fails the build by name, so run `node build.mjs` before sending anything and check the lines it prints.

- `updated` is required, and if the page also carries `page_date` the two must agree. The date under the title comes from `updated`; nothing falls back to the file date or to today.
- One page per topic per section. Two pages in one section whose slugs reduce to the same key, once a full date and a leading section name are stripped, fail the build. `tarikh/azhar` and `tarikh/tarikh-azhar` are one topic.
- No bare website address in visible text. Cite a kitab, a scholar, or a link with a Malayalam label: `[ഉറവിടം](https://example.org)`.
- A `:::refs` line must start with `- `. A prose line in a refs block renders nothing, and the block guard fails the build.
- `faq: []` is a placeholder and renders nothing; a non-empty `faq` must render a FAQ block or the build fails.
- Pages in `content/tarikh/` need an `era`: `seerah`, `sahabah`, `tabiun`, `ulama`, `kerala`, `india` or `islamic`.
- Pages in `content/marupadi/` must be named in one of the section's groups in `site.json` (`niyamam`, `sthree`, `quran`, `viswasam`, `keralam`).
- Pages in the `arabi` course name their step in `level`, and the value must equal a key in `site.json`'s `course.levels`: `primer`, `book-1`, `book-2`. A number does not match a string key and the page drops out of the course.

## Reading the repo

The repository is public; no key is needed.

```bash
git clone https://github.com/ajmalfouzanalhikami/manaara.git
curl https://raw.githubusercontent.com/ajmalfouzanalhikami/manaara/main/content/marupadi/dua.md
```

Pin the raw URL to a commit rather than `main` when you want a fixed copy: `https://raw.githubusercontent.com/ajmalfouzanalhikami/manaara/<commit>/<path>`.

## Sending a patch

A patch is a tar with a manifest and the files, full contents, at their repo paths. The manifest names:

- `base_commit`: the commit you cut from. Ask for the current head if you cannot fetch it; a base that has moved is the usual reason a patch stops applying.
- every file with `sha256` and `bytes`, over the file exactly as it will be committed;
- any deletions, by path, listed separately.

Nothing is applied from a diff, so a file the patch does not name is never touched.

## Publishing

1. Set the real URL in `site.json` → `baseUrl` (it drives canonical links, Open Graph and `sitemap.xml`).
2. `node build.mjs`
3. Push the repository to GitHub and enable Pages (branch `main`, folder `/dist`, or copy `dist/` to the `gh-pages` branch).

Everything is relative-linked, so the site also works from a project subpath (`https://user.github.io/manaara/`) once `baseUrl` matches.

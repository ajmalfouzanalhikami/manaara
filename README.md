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

## Publishing

1. Set the real URL in `site.json` → `baseUrl` (it drives canonical links, Open Graph and `sitemap.xml`).
2. `node build.mjs`
3. Push the repository to GitHub and enable Pages (branch `main`, folder `/dist`, or copy `dist/` to the `gh-pages` branch).

Everything is relative-linked, so the site also works from a project subpath (`https://user.github.io/manaara/`) once `baseUrl` matches.

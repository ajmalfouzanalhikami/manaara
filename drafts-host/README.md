# The drafts host

What this is: the review copy of the site, behind Cloudflare Access, where an
article is read the way a reader will see it and approved from the bottom of the
page.

- `build.mjs --drafts` builds the same site into `dist-drafts/`, folding in
  `content/drafts/` and wrapping every block with the source lines it came from.
  The public build never reads that folder.
- `functions/api/draft.js` returns a draft to the editor.
- `functions/api/save-blocks.js` writes back only the blocks that changed, each
  into its own lines; frontmatter and untouched fences stay byte-identical.
- `functions/api/approve.js` is the only thing that sets `approved: true`, and it
  records `approvedAt`, `approvedBy` (the Access identity) and `approvedHash`
  (a hash of the body it approved).
- `functions/api/save.js` and `public/edit/` are the plain-text fallback and the
  older form; the in-place editor on the rendered page is the one to use.
- Every endpoint refuses a request whose Cloudflare Access token does not verify
  against the team's signing keys, audience and expiry.

Deploy: `.github/workflows/drafts.yml` builds and deploys with wrangler to the
`manaara-drafts` Pages project. It needs one repo secret, `CLOUDFLARE_PAGES_TOKEN`,
a Pages:Edit token for the account that owns the project. Nothing is deployed
until that exists.

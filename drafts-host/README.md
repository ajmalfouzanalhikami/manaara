# The drafts host

The review copy of the site: an article is read the way a reader will see it and
approved from the bottom of the page. Nothing on it is public.

## Read this line first

**wrangler has to run from inside the directory that holds both the pages and
`functions/`.** Cloudflare only finds Pages Functions in the directory being
uploaded. On 30 December the host was deployed with wrangler pointed at
`dist-drafts` from the repo root, the Functions were never uploaded, and ten
unapproved chapters were readable by anyone with the URL for six minutes before
the project was deleted. Everything else in this file is detail; that sentence
is the difference between a gated host and a public one.

## What it is

- `build.mjs --drafts` builds the same site into `dist-drafts/`, folding in
  `content/drafts/`, wrapping every block with the source lines it came from,
  and copying the Functions, their `lib/`, the fence rules, the fence baseline
  and a `wrangler.toml` into the output. The public build never reads that
  folder.
- Held-back articles (no `approved: true`, or held for a fault) render only here.
- `/drafts/` is the queue: the book's chapters in reading order, with a sticky
  bar showing position and the next title. karahath is listed separately because
  it is held for a different reason.

## The gate

Cloudflare Access was abandoned: turning on Zero Trust Free wants a card and a
standing charge authorization. The host carries its own gate instead.

- `lib/session.mjs`: PBKDF2-SHA256 at the platform's ceiling of 100,000
  iterations, **stacked ten times** (each round's output feeds the next) for a
  million iterations of work, salt per hash, constant-time compare, and the
  round count recorded in the hash (`pbkdf2$sha256$100000x10$…`) so a future
  change cannot silently accept an old hash.
- Cookie: HMAC-SHA256 signed, `HttpOnly; Secure; SameSite=Strict`, one month.
- Throttle: five attempts an hour per address, then a wait. This is what carries
  the security, because the platform caps a single PBKDF2 call.
- `functions/_middleware.js` guards **everything**: pages, static files, and
  every API route including approve and reject. Proven against directory
  indexes, the `.html` behind them, plain assets and deep paths.
- If `DRAFTS_SESSION_SECRET` is missing the host refuses everything with 503
  rather than running on a secret called "undefined".

## The endpoints

- `functions/api/draft.js` returns a draft to the editor.
- `functions/api/save-blocks.js` writes back only the blocks that changed, each
  into its own lines; frontmatter and untouched fences stay byte-identical.
- `functions/api/approve.js` is the only thing that sets `approved: true`. It
  runs the build's own fence rule first — with the baseline carried in the
  bundle as a module, because the Functions runtime has no filesystem — and
  refuses with 409 and the codes rather than approving a page that would break
  the deploy. Then it records `approvedAt`, `approvedBy`, `approvedHash`.
- `functions/api/reject.js` records `review: "rejected"`, the reason, who and
  when, appends a line to `reports/rejections.jsonl`, and publishes nothing.
- `drafts-host/check-syntax.mjs` parses every Function and library module before
  a deploy. A malformed object literal once reached the bundler and the only
  place the error appeared was a log nobody could read.

## Deploying

`.github/workflows/drafts.yml`. Two deliberate ways in, no automatic one:

- the **Run workflow** button, with `target: preview` (default, deploys to
  `manaara-drafts-<sha7>`) or `target: stable` (the real hostname);
- a commit that touches **`.deploy-drafts`**, whose first line is the target.
  A push that does not touch that file deploys nothing.

Steps: build the review copy, parse every module, assert the gate is in the
output (`functions/_middleware.js`, `lib/session.mjs`, `lib/fence-baseline.mjs`),
create the project if absent, push the function secrets, deploy from inside
`dist-drafts`.

Secrets on the repo: `CLOUDFLARE_PAGES_TOKEN` (Pages:Edit on the account),
`DRAFTS_SESSION_SECRET`, `DRAFTS_OWNER_EMAIL`, `DRAFTS_GITHUB_TOKEN` (contents
write, for the approve commit). The repository name is a constant in
`lib/github.mjs`.

## Bringing it up from nothing

1. Set the four repo secrets.
2. Deploy with no `DRAFTS_PASSWORD_HASH`. In that state every path 302s to
   sign-in and no password can succeed; nothing is readable.
3. Fill the saved password from the vault into the sign-in field, read it once,
   hash it with `node drafts-host/hash-password.mjs`, and put the hash in
   `DRAFTS_PASSWORD_HASH`.
4. Redeploy and check from outside: signed out every path 302s, `/signin` 200,
   `/api/approve` and `/api/reject` 401, a wrong password 401; signed in, the
   queue loads.

The password passes through the agent's context once, between the vault and the
hash, by the owner's explicit decision. Nothing else ever holds it.

## When the Integrity run goes red

`.github/workflows/integrity.yml` runs on every push to main and fails when a
commit carries GitHub's web-flow signature (`committer GitHub
<noreply@github.com>`), which means it was made in the browser while signed in
as the owner rather than pushed by a desk.

A red run means **a change reached the site without passing through anyone**.
It is not a flaky check and it is not noise — but it is not proof of a breach
either. On 30 December every one of the nineteen flagged commits turned out to
be the owner editing his own repository in the browser. **Ask him first.** The
check exists to start that question, not to answer it.

- Read the commits it names, and compare them with what you or a desk actually
  did in that window.
- Tell the owner, in one line, naming the commits. He is the only person who
  can say whether the commit was his.
- **Never re-run it to make it green.** A green re-run on an unchanged commit
  means the check lied, not that the change was fine.
- If he says the commits were not his, the account has a session he does not
  control, and the next step is branch protection on main — which needs his
  sudo verification, so ask him to do it rather than asking for the code.

## Rules learned the hard way

- Nothing is deployed until the thing that protects it is proven **in the
  deployed environment**. Local tests are necessary and not sufficient.
- Verify the **served page**, not the deploy log. A production alias can lag its
  deploy.
- Deleting the project is the only reliable takedown within the hour.
- A workflow that recreates a project on a push is the same fault as a bot that
  rewrites content: an action nobody asked for, triggered by something
  unrelated.

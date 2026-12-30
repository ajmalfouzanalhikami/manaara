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

## The runbook: what happens the moment the secret exists

Nothing below has run yet. Everything above has been tested locally, and the
one thing never exercised is the commit path against GitHub, because there is no
host to run it on.

**1. Put the token where the workflow can see it.** In the repo: Settings →
Secrets and variables → Actions → New repository secret, named
`CLOUDFLARE_PAGES_TOKEN`. The value is a Pages:Edit API token for the Cloudflare
account that owns the drafts project (account id `39fff6162d570f2796564d4a4aeae63a`,
signed in as `manaara-drafts@mail.instinct.com`). Type it in with the vault
(`tools vault fill`), never by reading it: an agent that reads a token has put it
in its transcript. The vault entry it comes from is the one created for this host.

**2. Merge this branch into main.** The workflow `.github/workflows/drafts.yml`
runs on any push that touches `content/drafts/**`, `drafts-host/**` or
`build.mjs`, and on the manual button. The first run creates the
`manaara-drafts` Pages project by deploying to it.

**3. Watch the first deploy.** The run must end with the project created and a
`https://manaara-drafts.pages.dev` URL. If it fails, the usual causes are the
token missing Pages:Edit, or the account id being wrong; the workflow prints
wrangler's own error.

**4. Put Access in front of the whole host, before anyone is told the URL
works.** Zero Trust → Access → Applications → Add an application → Self-hosted:
domain `manaara-drafts.pages.dev` with path `/*`, one policy that allows the
owner's address and nothing else, identity provider **One-time PIN** (no OAuth
client, no consent screen, a code by email), and the session duration set to one
month so he signs in once on his phone. Then check it the way an attacker would:
open a draft URL in a browser with no session and confirm the Access login
appears, not the article.

**5. The three proofs on the real host.** Anonymous visitor gets the Access
login for every draft URL, the editor and its two endpoints included. Signed in,
he opens a draft at 390, edits a paragraph, saves, and a commit appears on main
touching only that line. He taps approve at the end, the file moves out of
`content/drafts/` into `content/` with `approved: true`, `approvedAt`,
`approvedBy` and `approvedHash`, the public build picks it up and the article is
live. That last step is the one that has never run.

**6. Still to write: the date-scoped approval check.** The build should fail an
article whose `approvedAt` is after the migration date but which carries no
`approvedBy`, so that an approval can only have come from the endpoint. The
1,256 articles carried over are exempt by decision, not by oversight: they were
written or published by him before the gate existed, and backfilling a name that
never clicked would be a lie in the record.

## Constraints an agent will hit

- **A token cannot be read into a tool.** The vault types secrets into pages; it
  does not hand them to a command. That is why the workflow exists rather than a
  `wrangler pages deploy` run from an agent's shell.
- **`wrangler login` cannot complete from an agent box.** Its OAuth callback goes
  to localhost on the machine running wrangler, and the browser an agent drives
  is a separate machine; the consent works, the callback lands nowhere.
- **The Cloudflare account is signed in on the browser** (config that keeps
  cookies). If that session is lost, the password is in the vault and the address
  is `manaara-drafts@mail.instinct.com`, which is the agent mailbox's primary.

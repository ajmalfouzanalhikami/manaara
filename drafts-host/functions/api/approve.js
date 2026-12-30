/* POST /api/approve  { section, slug }
   The one action that publishes: it writes the draft into content/ with
   approved: true and the hash of the body being approved, then removes the
   draft. Nothing else on the host can write to content/. */
import { whoami } from '../../lib/session.mjs';
import { getFile, putFile, deleteFile, DEFAULT_REPO } from '../../lib/github.mjs';
import { parseArticle } from '../../lib/article.mjs';
import { approveArticle } from '../../lib/article.mjs';
import { checkPages } from '../../lib/fence-rules.mjs';
import fenceBaseline from '../../lib/fence-baseline.mjs';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost({ request, env }) {
  const who = await whoami(request, env);
  if (!who.ok) return json(403, { error: 'not authorised', reason: who.reason });

  let payload;
  try { payload = await request.json(); } catch { return json(400, { error: 'body must be JSON' }); }
  const { section, slug } = payload || {};
  if (!section || !slug) return json(400, { error: 'section and slug are required' });
  if (!/^[a-z0-9-]+$/.test(section) || !/^[a-z0-9-]+$/.test(slug)) return json(400, { error: 'bad section or slug' });

  const draftPath = `content/drafts/${section}/${slug}.md`;
  const livePath = `content/${section}/${slug}.md`;
  const draft = await getFile((env.GITHUB_REPO || DEFAULT_REPO), draftPath, env.GITHUB_TOKEN);
  if (!draft) return json(404, { error: 'no such draft' });

  /* Nothing but this endpoint sets approved: true, and it records who and when
     beside the hash of the body it approved, so the build can see that the
     field came from an approval rather than from a desk. */
  /* Approving a page that would fail the build stops the deploy for the whole
     site, so the same guard the build runs runs here first, and the page is
     refused with the codes rather than approved into a broken build. */
  const { meta: draftMeta, body: draftBody } = parseArticle(draft.text);
  /* The same rule the build runs, with the baseline carried in the bundle: the
     Functions runtime has no filesystem, so a check that reads a file cannot
     run where it is deployed. */
  const faults = checkPages([{ slug, raw: draft.text }], fenceBaseline);
  if (faults.length) {
    return json(409, {
      error: 'this page would fail the build, so it cannot be approved yet',
      faults: faults.map((f) => f.code),
      hint: 'the frontmatter sources must equal the :::refs lines, one for one, in the same order',
    });
  }
  const approved = approveArticle(draft.text, new Date().toISOString(), who.email);
  const live = await getFile((env.GITHUB_REPO || DEFAULT_REPO), livePath, env.GITHUB_TOKEN);
  await putFile((env.GITHUB_REPO || DEFAULT_REPO), livePath, approved.text, env.GITHUB_TOKEN, `publish: ${section}/${slug} approved by ${who.email}`, live ? live.sha : undefined);
  await deleteFile((env.GITHUB_REPO || DEFAULT_REPO), draftPath, env.GITHUB_TOKEN, `publish: ${section}/${slug} moved out of drafts`, draft.sha);

  /* The public site rebuilds on the nightly, which would put four hours between
     his tap and any visible change. The deploy hook closes that gap: approval
     means live in a couple of minutes. A hook failure does not undo the
     approval; the nightly is still behind it. */
  let deployed = false;
  if (env.DEPLOY_HOOK) {
    try {
      const r = await fetch(env.DEPLOY_HOOK, { method: 'POST' });
      deployed = r.ok;
    } catch { deployed = false; }
  }

  return json(200, { deployed, { approved: true, path: livePath, replaced: Boolean(live), by: who.email, approvedHash: approved.meta.approvedHash });
}

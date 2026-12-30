/* POST /api/reject  { section, slug, reason }
   The counterpart to approve: it keeps the draft a draft, records why it was
   refused, and commits that so the desk can read the reason in the file
   itself. It publishes nothing and deletes nothing. */
import { whoami } from '../../lib/session.mjs';
import { getFile, putFile, DEFAULT_REPO } from '../../lib/github.mjs';
import { parseArticle, rejectArticle } from '../../lib/article.mjs';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost({ request, env }) {
  const who = await whoami(request, env);
  if (!who.ok) return json(403, { error: 'not authorised', reason: who.reason });

  let payload;
  try { payload = await request.json(); } catch { return json(400, { error: 'body must be JSON' }); }
  const { section, slug, reason } = payload || {};
  if (!section || !slug) return json(400, { error: 'section and slug are required' });
  if (!/^[a-z0-9-]+$/.test(section) || !/^[a-z0-9-]+$/.test(slug)) return json(400, { error: 'bad section or slug' });
  /* A rejection without a reason is just a closed door: the desk cannot act on
     it, so the reason is required, in his own words. */
  const why = String(reason || '').trim();
  if (why.length < 3) return json(400, { error: 'a reason is required' });

  const draftPath = `content/drafts/${section}/${slug}.md`;
  const draft = await getFile((env.GITHUB_REPO || DEFAULT_REPO), draftPath, env.GITHUB_TOKEN);
  if (!draft) return json(404, { error: 'no such draft' });

  const { meta } = parseArticle(draft.text);
  const title = meta.title || slug;
  const rejected = rejectArticle(draft.text, new Date().toISOString(), who.email, why);
  await putFile((env.GITHUB_REPO || DEFAULT_REPO), draftPath, rejected.text, env.GITHUB_TOKEN, `reject: ${section}/${slug} — ${why.slice(0, 60)}`, draft.sha);

  /* The queue page and the daily report both read this file, so a rejection
     reaches a person without anyone having to remember to look. */
  const logPath = 'reports/rejections.jsonl';
  const log = await getFile((env.GITHUB_REPO || DEFAULT_REPO), logPath, env.GITHUB_TOKEN);
  const line = JSON.stringify({ at: new Date().toISOString(), section, slug, title, reason: why, by: who.email }) + '\n';
  await putFile((env.GITHUB_REPO || DEFAULT_REPO), logPath, (log ? log.text : '') + line, env.GITHUB_TOKEN, `reject: ${section}/${slug}`, log ? log.sha : undefined);

  return json(200, { rejected: true, path: draftPath, reason: why, by: who.email });
}

/* POST /api/save  { section, slug, body }
   Writes a draft back to the repository. Drafts only: this endpoint cannot
   touch content/, so saving can never publish anything. */
import { requireAccess } from '../../lib/access.mjs';
import { getFile, putFile } from '../../lib/github.mjs';
import { saveDraft } from '../../lib/article.mjs';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost({ request, env }) {
  const who = await requireAccess(request, env);
  if (!who.ok) return json(403, { error: 'not authorised', reason: who.reason });

  let payload;
  try { payload = await request.json(); } catch { return json(400, { error: 'body must be JSON' }); }
  const { section, slug, body } = payload || {};
  if (!section || !slug || typeof body !== 'string') return json(400, { error: 'section, slug and body are required' });
  if (!/^[a-z0-9-]+$/.test(section) || !/^[a-z0-9-]+$/.test(slug)) return json(400, { error: 'bad section or slug' });

  const path = `content/drafts/${section}/${slug}.md`;
  const file = await getFile(env.GITHUB_REPO, path, env.GITHUB_TOKEN);
  if (!file) return json(404, { error: 'no such draft' });

  const next = saveDraft(file.text, body, new Date().toISOString());
  await putFile(env.GITHUB_REPO, path, next, env.GITHUB_TOKEN, `draft: ${section}/${slug} saved from the review page`, file.sha);
  return json(200, { saved: true, path, by: who.email });
}

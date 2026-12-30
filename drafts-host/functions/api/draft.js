/* GET /api/draft?section=&slug=  the draft as it stands, for the editor. */
import { whoami } from '../../lib/session.mjs';
import { getFile, DEFAULT_REPO } from '../../lib/github.mjs';
import { parseArticle } from '../../lib/article.mjs';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestGet({ request, env }) {
  const who = await whoami(request, env);
  if (!who.ok) return json(403, { error: 'not authorised', reason: who.reason });
  const url = new URL(request.url);
  const section = url.searchParams.get('section');
  const slug = url.searchParams.get('slug');
  if (!section || !slug || !/^[a-z0-9-]+$/.test(section) || !/^[a-z0-9-]+$/.test(slug)) return json(400, { error: 'bad section or slug' });
  const file = await getFile((env.GITHUB_REPO || DEFAULT_REPO), `content/drafts/${section}/${slug}.md`, env.GITHUB_TOKEN);
  if (!file) return json(404, { error: 'no such draft' });
  const { meta, body } = parseArticle(file.text);
  return json(200, { section, slug, title: meta.title || slug, body, approved: meta.approved === true });
}

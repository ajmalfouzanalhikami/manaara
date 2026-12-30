/* POST /api/save-blocks  { section, slug, blocks: [{ start, end, text }] }
   Writes back only the blocks he changed, each into the lines it came from.
   Everything he did not touch, fences and citations included, is left exactly
   as the desk wrote it. */
import { whoami } from '../../lib/session.mjs';
import { getFile, putFile, DEFAULT_REPO } from '../../lib/github.mjs';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export function applyBlocks(fileText, blocks) {
  /* The ranges the renderer emits are lines of the body, not of the file: the
     frontmatter is not part of what he reads. So the body is taken out, the
     edits are applied to it, and it goes back exactly as it was around them. */
  const m = String(fileText).match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) throw new Error('missing frontmatter');
  const head = String(fileText).slice(0, m[0].length - m[2].length);
  const lead = m[2].match(/^\s*/)[0];
  const trail = m[2].match(/\s*$/)[0];
  const lines = m[2].trim().split('\n');
  const sorted = [...blocks].sort((a, b) => b.start - a.start);
  for (const b of sorted) {
    const start = Number(b.start), end = Number(b.end);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end > lines.length) throw new Error(`bad range ${b.start}-${b.end}`);
    if (typeof b.text !== 'string') throw new Error('block text must be a string');
    if (!b.text.trim()) throw new Error('a block cannot be left empty');
    lines.splice(start - 1, end - start + 1, ...b.text.split('\n'));
  }
  return head + lead + lines.join('\n') + trail;
}

export async function onRequestPost({ request, env }) {
  const who = await whoami(request, env);
  if (!who.ok) return json(403, { error: 'not authorised', reason: who.reason });
  let payload;
  try { payload = await request.json(); } catch { return json(400, { error: 'body must be JSON' }); }
  const { section, slug, blocks } = payload || {};
  if (!section || !slug || !Array.isArray(blocks)) return json(400, { error: 'section, slug and blocks are required' });
  if (!/^[a-z0-9-]+$/.test(section) || !/^[a-z0-9-]+$/.test(slug)) return json(400, { error: 'bad section or slug' });

  const path = `content/drafts/${section}/${slug}.md`;
  const file = await getFile((env.GITHUB_REPO || DEFAULT_REPO), path, env.GITHUB_TOKEN);
  if (!file) return json(404, { error: 'no such draft' });
  let next;
  try { next = applyBlocks(file.text, blocks); } catch (e) { return json(400, { error: e.message }); }
  await putFile((env.GITHUB_REPO || DEFAULT_REPO), path, next, env.GITHUB_TOKEN, `draft: ${section}/${slug}, ${blocks.length} block(s) edited by ${who.email}`, file.sha);
  return json(200, { saved: true, blocks: blocks.length, by: who.email });
}

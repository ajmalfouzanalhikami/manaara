/* Article files: read them, change them, and know when the change is a new
   claim rather than a better sentence. Used by the save and approve endpoints,
   and tested on its own in drafts-host/test.mjs. */
import crypto from 'node:crypto';

export function bodyHash(body) {
  return crypto.createHash('sha1').update(String(body || '')).digest('hex').slice(0, 16);
}

export function parseArticle(raw) {
  const m = String(raw).match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) throw new Error('missing JSON frontmatter');
  let meta;
  try { meta = JSON.parse(m[1]); } catch (e) { throw new Error('bad frontmatter JSON: ' + e.message); }
  return { meta, body: (m[2] || '').trim() };
}

export function serialiseArticle(meta, body) {
  return `---\n${JSON.stringify(meta)}\n---\n\n${String(body || '').trim()}\n`;
}

/* Saving a draft never changes its approval: the draft is a draft, and the
   approved copy in content/ is untouched until approve() moves it there. */
export function saveDraft(raw, body, now) {
  const { meta } = parseArticle(raw);
  return serialiseArticle({ ...meta, updated: now.slice(0, 10) }, body);
}

/* Approval is a fact about a version of the text, so the hash is taken from the
   body being approved, in the same shape build.mjs takes it. */
export function approveArticle(raw, now, by) {
  const { meta, body } = parseArticle(raw);
  const approved = { ...meta, approved: true, approvedAt: now.slice(0, 10), approvedBy: by || null, approvedHash: bodyHash(body), review: 'pending' };
  return { path: null, meta: approved, body, text: serialiseArticle(approved, body) };
}

/* A rewrite of a live page keeps its approval and is reported instead; this
   tells the caller which of the two it is looking at. */
export function changeKind(raw) {
  const { meta, body } = parseArticle(raw);
  if (meta.approved !== true) return 'unapproved';
  if (!meta.approvedHash) return 'unstamped';
  return meta.approvedHash === bodyHash(body) ? 'unchanged' : 'changed-since-approval';
}

/* A rejection is a decision about the text, not a deletion: the draft stays
   where it is, marked, with the reason beside it so the desk reads the why
   rather than guessing at it. Nothing here touches content/. */
export function rejectArticle(raw, now, by, reason) {
  const { meta, body } = parseArticle(raw);
  const rejected = { ...meta, approved: false, review: 'rejected', reviewNote: String(reason || '').trim(), reviewedAt: now.slice(0, 10), reviewedBy: by || null };
  return { meta: rejected, body, text: serialiseArticle(rejected, body) };
}

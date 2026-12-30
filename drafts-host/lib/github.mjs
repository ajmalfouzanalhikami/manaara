/* The repo is the store: a draft is a file, approval is a commit. Nothing here
   decides anything, it only moves bytes the caller has already checked. */
const API = 'https://api.github.com';

/* The repository is a constant, not a secret: a wrong value here would be
   visible immediately and the alternative was another setting to forget. */
export const DEFAULT_REPO = 'ajmalfouzanalhikami/manaara';

function headers(token) {
  return { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'manaara-drafts', 'content-type': 'application/json' };
}

export async function getFile(repo, path, token) {
  const r = await fetch(`${API}/repos/${repo}/contents/${encodeURI(path)}`, { headers: headers(token) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`github get ${path}: ${r.status}`);
  const j = await r.json();
  return { sha: j.sha, text: Buffer.from(j.content, 'base64').toString('utf8') };
}

export async function putFile(repo, path, text, token, message, sha) {
  const body = { message, content: Buffer.from(text, 'utf8').toString('base64') };
  if (sha) body.sha = sha;
  const r = await fetch(`${API}/repos/${repo}/contents/${encodeURI(path)}`, { method: 'PUT', headers: headers(token), body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`github put ${path}: ${r.status} ${await r.text()}`);
  return r.json();
}

export async function deleteFile(repo, path, token, message, sha) {
  const r = await fetch(`${API}/repos/${repo}/contents/${encodeURI(path)}`, { method: 'DELETE', headers: headers(token), body: JSON.stringify({ message, sha }) });
  if (!r.ok) throw new Error(`github delete ${path}: ${r.status}`);
  return r.json();
}

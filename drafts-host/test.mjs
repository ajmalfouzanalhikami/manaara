import assert from 'node:assert';
import { parseArticle, serialiseArticle, saveDraft, approveArticle, changeKind, bodyHash } from './lib/article.mjs';

const raw = `---\n${JSON.stringify({ title: 'x', slug: 'x', approved: false })}\n---\n\nfirst line\n\nsecond line\n`;
const { meta, body } = parseArticle(raw);
assert.equal(meta.title, 'x');
assert.equal(body, 'first line\n\nsecond line');

const saved = saveDraft(raw, 'first line\n\nsecond line, better', '2026-12-30T10:00:00Z');
assert.ok(saved.includes('"approved":false'), 'saving a draft must not approve it');
assert.ok(saved.includes('"updated":"2026-12-30"'));
assert.equal(parseArticle(saved).body, 'first line\n\nsecond line, better');

const appr = approveArticle(raw, '2026-12-30T10:00:00Z', 'manaara-drafts@mail.instinct.com');
assert.equal(appr.meta.approved, true);
assert.equal(appr.meta.approvedAt, '2026-12-30');
assert.equal(appr.meta.approvedHash, bodyHash(body));
assert.equal(appr.meta.approvedBy, 'manaara-drafts@mail.instinct.com');
assert.equal(changeKind(appr.text), 'unchanged');

const edited = serialiseArticle(appr.meta, 'first line\n\nsecond line, changed later');
assert.equal(changeKind(edited), 'changed-since-approval', 'an edit after approval is reported, not held back');

const noStamp = serialiseArticle({ ...appr.meta, approvedHash: undefined }, body);
assert.equal(changeKind(noStamp), 'unstamped');

assert.throws(() => parseArticle('no frontmatter here'));
console.log('article.mjs: all assertions pass');

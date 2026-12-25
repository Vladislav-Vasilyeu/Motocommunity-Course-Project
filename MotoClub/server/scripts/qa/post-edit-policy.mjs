import assert from 'node:assert/strict';
import { canEditPostAt, postEditUntil, POST_EDIT_WINDOW_MS } from '../../src/lib/post-edit-policy.ts';
const createdAt = new Date('2026-12-15T10:00:00Z');
for (const [offset, expected] of [[-1, false], [0, true], [POST_EDIT_WINDOW_MS - 1, true], [POST_EDIT_WINDOW_MS, false], [POST_EDIT_WINDOW_MS + 1, false]]) {
  assert.equal(canEditPostAt(createdAt, new Date(createdAt.getTime() + offset)), expected);
}
assert.equal(canEditPostAt(new Date(NaN), createdAt), false);
assert.equal(postEditUntil(createdAt).toISOString(), '2026-12-16T10:00:00.000Z');
// A server budget must survive client wall-clock skew and expire by monotonic elapsed time.
const { isPostEditable } = await import('../../../src/features/posts/editPolicy.ts');
const originalNow = Date.now;
const originalPerformance = globalThis.performance;
let monotonic = 100;
Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => monotonic } });
try {
  for (const skew of [-3600000, 3600000]) {
    Date.now = () => createdAt.getTime() + skew;
    const post = { id: `post-${skew}`, createdAt: createdAt.toISOString(), editObservedAt: createdAt.toISOString(), canEdit: true, editRemainingMs: 2000 };
    assert.equal(isPostEditable(post), true);
    monotonic += 1999;
    assert.equal(isPostEditable(post), true);
    monotonic += 1;
    assert.equal(isPostEditable(post), false);
    assert.equal(isPostEditable({ ...post, isSaved: true }), false);
    assert.equal(isPostEditable({ ...post, editRemainingMs: 0 }), false);
    assert.equal(isPostEditable({ ...post, canEdit: false }), false);
    // A refreshed API response resets its budget, even for the same publication.
    assert.equal(isPostEditable({ ...post, editObservedAt: new Date(createdAt.getTime() + 2000).toISOString() }), true);
  }
} finally {
  Date.now = originalNow;
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: originalPerformance });
}
// All database entry points used here are stubs; never connect to a real database.
process.env.DATABASE_URL = 'postgresql://qa:qa@127.0.0.1:1/unused';
const { prisma } = await import('../../src/db/client.ts');
const { savePost } = await import('../../src/services/posts.service.ts');
let writes = 0;
prisma.user.findUnique = async () => ({ id: 'author', isBlocked: false });
prisma.$transaction = async () => { writes++; throw new Error('Expired edits must never start a write transaction'); };
for (const moderationStatus of ['APPROVED', 'PENDING', 'REJECTED']) {
  prisma.post.findUnique = async () => ({ id: 'post', authorId: 'author', communityId: null, createdAt: new Date(Date.now() - POST_EDIT_WINDOW_MS), updatedAt: new Date(), moderatedAt: new Date(), moderationStatus });
  await assert.rejects(savePost('author', { content: 'changed', mediaIds: ['new-upload'] }, 'post'), error => error.code === 'POST_EDIT_EXPIRED');
}
assert.equal(writes, 0);
await prisma.$disconnect();
console.log('PASS: strict 24h boundaries, client clock skew +/-1h, monotonic expiration and refresh, all statuses reject before writes');

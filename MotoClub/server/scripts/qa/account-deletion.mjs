import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, writeFile, access, rmdir } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';

// This suite intentionally deletes data. Never run against the application DB.
const database = new URL(process.env.DATABASE_URL ?? 'invalid:');
if (process.env.QA_ALLOW_WRITES !== '1' || !['localhost', '127.0.0.1'].includes(database.hostname) || database.pathname !== '/motoclub_qa') throw new Error('Use an isolated local motoclub_qa database and QA_ALLOW_WRITES=1');
const { prisma } = await import('../../dist/db/client.js');
const { createApp } = await import('../../dist/app.js');
const { createSessionToken } = await import('../../dist/lib/auth.js');
const { oneCalendarMonthLater, cleanupDueAccounts, completeFreshLogin } = await import('../../dist/services/account-deletion.service.js');
const server = createApp().listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}`;
const ids = [];
const clubs = [];
const groups = [];
const mediaDirectory = await mkdtemp(path.join(tmpdir(), 'motoclub-deletion-qa-'));
process.env.MEDIA_DIRECTORY = mediaDirectory;
const password = 'Deletion-QA-2026!';
let cases = 0;
async function check(name, run) { await run(); console.log(`PASS ${name}`); cases++; }
function client(initialCookie = '') {
  let cookie = initialCookie;
  return async (method, path, body, expected = 200) => {
    const response = await fetch(origin + path, { method, headers: { Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const session = response.headers.getSetCookie().find(value => value.startsWith('motoclub_session='));
    if (session) cookie = session.split(';')[0];
    const data = await response.json().catch(() => null);
    assert.equal(response.status, expected, JSON.stringify(data));
    return data;
  };
}
async function register() {
  const request = client();
  const email = `${randomUUID()}@deletion.example.test`;
  const { user } = await request('POST', '/api/auth/register', { displayName: 'Deletion QA', email, password }, 201);
  ids.push(user.id);
  return { request, user, email };
}
try {
  await check('UTC calendar month clamps leap/non-leap February and preserves time', async () => {
    assert.equal(oneCalendarMonthLater(new Date('2024-01-31T23:59:58.123Z')).toISOString(), '2024-02-29T23:59:58.123Z');
    assert.equal(oneCalendarMonthLater(new Date('2025-01-31T23:59:58.123Z')).toISOString(), '2025-02-28T23:59:58.123Z');
    assert.equal(oneCalendarMonthLater(new Date('2026-12-08T12:15:00Z')).toISOString(), '2027-01-08T12:15:00.000Z');
  });
  await check('wrong password and missing confirmation cannot schedule deletion', async () => {
    const { request, user } = await register();
    await request('POST', '/api/auth/account-deletion', { password }, 400);
    await request('POST', '/api/auth/account-deletion', { confirm: true, password: 'wrong' }, 400);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).deletionScheduledAt, null);
  });
  await check('request revokes sessions; /me and wrong login cannot cancel; fresh login cancels', async () => {
    const { request, user, email } = await register();
    const old = client(`motoclub_session=${createSessionToken(user.id, user.role, 0)}`);
    const result = await request('POST', '/api/auth/account-deletion', { confirm: true, password });
    assert.ok(new Date(result.scheduledAt) > new Date());
    await old('GET', '/api/auth/me', undefined, 401);
    await request('POST', '/api/auth/login', { email, password: 'wrong' }, 401);
    assert.ok((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).deletionScheduledAt);
    const login = await request('POST', '/api/auth/login', { email, password });
    assert.equal(login.deletionCancelled, true);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).deletionScheduledAt, null);
    await request('GET', '/api/auth/me');
    await old('GET', '/api/auth/me', undefined, 401);
  });
  await check('club/group owners and ADMIN cannot request deletion', async () => {
    const { request, user } = await register();
    const club = await prisma.community.create({ data: { ownerId: user.id, name: randomUUID() } }); clubs.push(club.id);
    const rejected = await request('POST', '/api/auth/account-deletion', { confirm: true, password }, 409);
    assert.equal(rejected.error.code, 'DELETION_OWNERSHIP_TRANSFER_REQUIRED');
    await prisma.community.delete({ where: { id: club.id } });
    const group = await prisma.groupConversation.create({ data: { ownerId: user.id, name: 'QA' } }); groups.push(group.id);
    await request('POST', '/api/auth/account-deletion', { confirm: true, password }, 409);
    await prisma.groupConversation.delete({ where: { id: group.id } });
    await prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });
    await request('POST', '/api/auth/account-deletion', { confirm: true, password }, 403);
  });
  await check('Google-only requires fresh Google proof plus exact email confirmation', async () => {
    const { user, email } = await register();
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: null, googleSubject: randomUUID() } });
    const plain = client(`motoclub_session=${createSessionToken(user.id, user.role, 0)}`);
    await plain('POST', '/api/auth/account-deletion', { confirm: true, email }, 400);
    const now = Date.now;
    let staleToken;
    try { Date.now = () => now() - 11 * 60_000; staleToken = createSessionToken(user.id, user.role, 0, 'google'); }
    finally { Date.now = now; }
    await client(`motoclub_session=${staleToken}`)('POST', '/api/auth/account-deletion', { confirm: true, email }, 400);
    const google = client(`motoclub_session=${createSessionToken(user.id, user.role, 0, 'google')}`);
    await google('POST', '/api/auth/account-deletion', { confirm: true, email: 'wrong@example.test' }, 400);
    await google('POST', '/api/auth/account-deletion', { confirm: true, email });
    const login = await completeFreshLogin(user.id, 1);
    assert.equal(login.deletionCancelled, true);
  });
  await check('pending account cannot receive ownership via a concurrent transfer', async () => {
    const { request, user } = await register();
    await request('POST', '/api/auth/account-deletion', { confirm: true, password });
    await assert.rejects(() => prisma.community.create({ data: { ownerId: user.id, name: randomUUID() } }));
    await assert.rejects(() => prisma.groupConversation.create({ data: { ownerId: user.id, name: 'QA' } }));
  });
  await check('an old session cannot add a first password to bypass Google reauthentication', async () => {
    const { user } = await register();
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: null, googleSubject: randomUUID() } });
    const plain = client(`motoclub_session=${createSessionToken(user.id, user.role, 0)}`);
    const rejected = await plain('POST', '/api/profile/password', { password }, 403);
    assert.equal(rejected.error.code, 'ACCOUNT_REAUTH_REQUIRED');
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash, null);
    const fresh = client(`motoclub_session=${createSessionToken(user.id, user.role, 0, 'google')}`);
    await fresh('POST', '/api/profile/password', { password }, 204);
    assert.ok((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash);
  });
  await check('due account cannot log in before cleanup; cleanup cascades personal records', async () => {
    const { request, user, email } = await register();
    await prisma.motorcycle.create({ data: { ownerId: user.id, make: 'QA', model: 'QA' } });
    await prisma.post.create({ data: { authorId: user.id, content: 'QA' } });
    await request('POST', '/api/auth/account-deletion', { confirm: true, password });
    await prisma.user.update({ where: { id: user.id }, data: { deletionScheduledAt: new Date(Date.now() - 1000) } });
    await request('POST', '/api/auth/login', { email, password }, 401);
    await cleanupDueAccounts();
    assert.equal(await prisma.user.findUnique({ where: { id: user.id } }), null);
    assert.equal(await prisma.motorcycle.count({ where: { ownerId: user.id } }), 0);
    assert.equal(await prisma.post.count({ where: { authorId: user.id } }), 0);
  });
  await check('concurrent cleanup/login cannot restore a due account', async () => {
    const { request, user } = await register();
    await request('POST', '/api/auth/account-deletion', { confirm: true, password });
    await prisma.user.update({ where: { id: user.id }, data: { deletionScheduledAt: new Date(Date.now() - 1) } });
    const [login] = await Promise.all([completeFreshLogin(user.id, 1), cleanupDueAccounts()]);
    assert.equal(login, null);
    assert.equal(await prisma.user.findUnique({ where: { id: user.id } }), null);
  });
  await check('transferred club retains its avatar, events and event participants', async () => {
    const former = await register();
    const current = await register();
    const avatar = await prisma.mediaAsset.create({ data: { ownerId: former.user.id, storageName: `${randomUUID()}.png`, originalName: 'club.png', mimeType: 'image/png', size: 12 } });
    const club = await prisma.community.create({ data: { ownerId: current.user.id, name: randomUUID(), avatarUrl: `/api/media/${avatar.id}` } }); clubs.push(club.id);
    const event = await prisma.communityEvent.create({ data: { communityId: club.id, organizerId: former.user.id, title: 'Preserved event', location: 'Minsk', startsAt: new Date(), participants: { create: { userId: current.user.id } } } });
    await former.request('POST', '/api/auth/account-deletion', { confirm: true, password });
    await prisma.user.update({ where: { id: former.user.id }, data: { deletionScheduledAt: new Date(Date.now() - 1) } });
    await cleanupDueAccounts();
    assert.equal((await prisma.communityEvent.findUniqueOrThrow({ where: { id: event.id } })).organizerId, current.user.id);
    assert.equal((await prisma.mediaAsset.findUniqueOrThrow({ where: { id: avatar.id } })).ownerId, current.user.id);
    assert.equal(await prisma.eventParticipant.count({ where: { eventId: event.id } }), 1);
    assert.equal(await prisma.accountDeletionFile.count({ where: { storageName: avatar.storageName } }), 0);
  });
  await check('personal uploaded file is removed through the transactional retry queue', async () => {
    const { request, user } = await register();
    const storageName = `${randomUUID()}.png`;
    await writeFile(path.join(mediaDirectory, storageName), 'test-personal-file');
    await prisma.mediaAsset.create({ data: { ownerId: user.id, storageName, originalName: 'personal.png', mimeType: 'image/png', size: 18 } });
    await request('POST', '/api/auth/account-deletion', { confirm: true, password });
    await prisma.user.update({ where: { id: user.id }, data: { deletionScheduledAt: new Date(Date.now() - 1) } });
    await cleanupDueAccounts();
    await assert.rejects(() => access(path.join(mediaDirectory, storageName)), { code: 'ENOENT' });
    assert.equal(await prisma.accountDeletionFile.count({ where: { storageName } }), 0);
  });
  console.log(JSON.stringify({ suite: 'account-deletion', passed: cases }));
} finally {
  await prisma.groupConversation.deleteMany({ where: { id: { in: groups } } });
  await prisma.community.deleteMany({ where: { id: { in: clubs } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  server.close();
  await prisma.$disconnect();
  await rmdir(mediaDirectory);
}

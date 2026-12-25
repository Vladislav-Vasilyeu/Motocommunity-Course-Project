import { client, register, assert, randomUUID, test, finish } from './client.mjs';

// Run only against an explicitly enabled disposable local API (see client.mjs).
const guest = client(), owner = client(), moderator = client(), applicant = client(), ordinary = client();
await register(owner, 'QA Club Owner');
const mod = await register(moderator, 'QA Club Moderator');
const rider = await register(applicant, 'QA Club Applicant');
await register(ordinary, 'QA Club Ordinary');
const club = (await owner('POST', '/api/communities', { name: `QA Applications ${randomUUID()}`, city: 'Minsk' }, 201)).community;
const path = `/api/communities/${club.id}`;
const review = userId => `${path}/applications/${userId}`;
const pending = request => request('GET', `/api/communities?scope=pending&q=${encodeURIComponent(club.name)}`);
try {
  await test('pending list requires auth and contains only own applications', async () => {
    await guest('GET', '/api/communities?scope=pending', undefined, 401);
    await moderator('POST', `${path}/join`);
    assert.deepEqual((await pending(owner)).communities, []);
    assert.deepEqual((await pending(applicant)).communities, []);
    assert.equal((await pending(moderator)).communities[0].membershipStatus, 'PENDING');
    await owner('PATCH', review(mod.id), { action: 'ACCEPT' });
    await owner('PATCH', `${path}/members/${mod.id}`, { action: 'PROMOTE' });
    assert.deepEqual((await pending(moderator)).communities, []);
  });
  await test('owner and active club moderator see queue and get anchored notification', async () => {
    await applicant('POST', `${path}/join`);
    for (const manager of [owner, moderator]) {
      assert.ok((await manager('GET', `${path}/members`)).applications.some(member => member.userId === rider.id));
      const notification = (await manager('GET', '/api/notifications')).notifications.find(item => item.type === 'COMMUNITY_JOIN_REQUEST' && item.actor.id === rider.id && item.communityId === club.id);
      assert.equal(notification?.link, `${path.replace('/api', '')}#club-applications`);
    }
    for (const request of [guest, ordinary, applicant]) assert.deepEqual((await request('GET', `${path}/members`)).applications, []);
    await ordinary('PATCH', review(rider.id), { action: 'ACCEPT' }, 403);
    await applicant('PATCH', review(rider.id), { action: 'ACCEPT' }, 403);
    await guest('PATCH', review(rider.id), { action: 'ACCEPT' }, 401);
    assert.equal((await pending(applicant)).total, 1);
    assert.deepEqual((await pending(ordinary)).communities, []);
  });
  await test('moderator can decline and accept; pending transitions and chat are correct', async () => {
    await moderator('PATCH', review(rider.id), { action: 'DECLINE' });
    assert.deepEqual((await pending(applicant)).communities, []);
    assert.equal((await applicant('GET', path)).membershipStatus, 'DECLINED');
    await applicant('POST', `${path}/join`);
    await moderator('PATCH', review(rider.id), { action: 'ACCEPT' });
    assert.deepEqual((await pending(applicant)).communities, []);
    const detail = await applicant('GET', path);
    assert.equal(detail.membershipStatus, 'ACTIVE');
    assert.equal(detail.isChatMember, true);
    assert.ok((await applicant('GET', `/api/communities?scope=joined&q=${encodeURIComponent(club.name)}`)).communities.some(item => item.id === club.id));
    await owner('PATCH', review(rider.id), { action: 'DECLINE' }, 409);
  });
  await test('moderator keeps owner-only editing deletion roles and transfer forbidden', async () => {
    await moderator('PATCH', path, { name: 'Unauthorized rename' }, 403);
    await moderator('DELETE', path, undefined, 403);
    for (const action of ['PROMOTE', 'DEMOTE', 'TRANSFER']) await moderator('PATCH', `${path}/members/${rider.id}`, { action }, 403);
  });
  await test('withdrawn applications disappear and cannot be accepted', async () => {
    await applicant('DELETE', `${path}/membership`);
    await applicant('POST', `${path}/join`);
    await applicant('DELETE', `${path}/membership`);
    assert.deepEqual((await pending(applicant)).communities, []);
    await moderator('PATCH', review(rider.id), { action: 'ACCEPT' }, 409);
  });
  await test('simultaneous owner and moderator decisions have exactly one winner', async () => {
    await applicant('POST', `${path}/join`);
    const responses = await Promise.all([[owner, 'ACCEPT'], [moderator, 'DECLINE']].map(async ([request, action]) => {
      const response = await fetch(new URL(review(rider.id), process.env.QA_API_URL), { method: 'PATCH', headers: { Cookie: request.cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
      return response.status;
    }));
    assert.deepEqual(responses.sort(), [200, 409]);
    assert.deepEqual((await pending(applicant)).communities, []);
  });
  await test('banned moderator loses queue access and receives no new requests', async () => {
    await owner('PATCH', `${path}/members/${mod.id}`, { action: 'BAN' });
    await applicant('DELETE', `${path}/membership`);
    const count = (await moderator('GET', '/api/notifications')).notifications.filter(item => item.type === 'COMMUNITY_JOIN_REQUEST' && item.communityId === club.id).length;
    await applicant('POST', `${path}/join`);
    assert.deepEqual((await moderator('GET', `${path}/members`)).applications, []);
    await moderator('PATCH', review(rider.id), { action: 'ACCEPT' }, 403);
    assert.equal((await moderator('GET', '/api/notifications')).notifications.filter(item => item.type === 'COMMUNITY_JOIN_REQUEST' && item.communityId === club.id).length, count);
  });
  finish('club-applications');
} finally {
  await owner('DELETE', path);
}

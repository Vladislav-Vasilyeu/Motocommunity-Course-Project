import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';

const database = new URL(process.env.DATABASE_URL ?? 'http://invalid');
if (process.env.QA_ALLOW_WRITES !== '1' || !['localhost', '127.0.0.1'].includes(database.hostname) || database.pathname !== '/motoclub_qa') {
  throw new Error('Use QA_ALLOW_WRITES=1 and an isolated local motoclub_qa database');
}
Object.assign(process.env, {
  NODE_ENV: 'test', VERCEL: '', CLIENT_ORIGIN: 'http://localhost:5173',
  AUTH_SECRET: 'qa-only-auth-secret-at-least-thirty-two-characters',
  CRON_SECRET: 'qa-only-cron-secret-at-least-thirty-two-characters',
  MEDIA_STORAGE: 'local', MEDIA_DIRECTORY: fileURLToPath(new URL('../../../output/deploy-qa-media/', import.meta.url)),
});
const { validateVercelEnvironment } = await import('../../dist/lib/vercel-environment.js');
assert.throws(() => validateVercelEnvironment({ VERCEL: '1' }), /Missing Vercel/);
const cloud = { ...process.env, VERCEL: '1', CLIENT_ORIGIN: 'https://motoclub.example', MEDIA_STORAGE: 'blob', BLOB_READ_WRITE_TOKEN: 'qa-placeholder' };
assert.doesNotThrow(() => validateVercelEnvironment(cloud));
assert.throws(() => validateVercelEnvironment({ ...cloud, MEDIA_STORAGE: 'local' }), /MEDIA_STORAGE=blob/);
assert.throws(() => validateVercelEnvironment({ ...cloud, CLIENT_ORIGIN: 'https://motoclub.example/path' }), /HTTPS origin/);

const { default: server } = await import('../../dist/vercel.js');
const { prisma } = await import('../../dist/db/client.js');
assert.equal(server.listening, false, 'Vercel owns the listener');
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;
let userId, mediaId, socket;
try {
  const health = await fetch(`${base}/health`);
  assert.equal(health.status, 200);
  assert.equal((await health.json()).database, 'connected');
  const cron = await fetch(`${base}/api/internal/account-deletions`);
  assert.equal(cron.status, 401);
  assert.equal(cron.headers.get('cache-control'), 'no-store');
  const crossOrigin = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { Origin: 'https://foreign.example', 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(crossOrigin.status, 403);
  const registration = await fetch(`${base}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: process.env.CLIENT_ORIGIN },
    body: JSON.stringify({ email: `deploy-${randomUUID()}@example.test`, displayName: 'Deployment QA', password: 'Qa-deployment-2026!' }),
  });
  assert.equal(registration.status, 201);
  userId = (await registration.json()).user.id;
  const cookie = registration.headers.getSetCookie().find(value => value.startsWith('motoclub_session=')).split(';')[0];
  socket = io(base, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: process.env.CLIENT_ORIGIN }, reconnection: false });
  await Promise.race([once(socket, 'connect'), new Promise((_, reject) => setTimeout(() => reject(new Error('WebSocket connection timed out')), 5000).unref())]);
  const body = new FormData();
  body.append('files', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6V9sAAAAASUVORK5CYII=', 'base64')], { type: 'image/png' }), 'qa.png');
  const upload = await fetch(`${base}/api/media`, { method: 'POST', headers: { Cookie: cookie }, body });
  assert.equal(upload.status, 201);
  mediaId = (await upload.json()).media[0].id;
  const ownMedia = await fetch(`${base}/api/media/${mediaId}`, { headers: { Cookie: cookie } });
  assert.equal(ownMedia.status, 200);
  assert.equal(ownMedia.headers.get('content-type'), 'image/png');
  await ownMedia.arrayBuffer();
  assert.equal((await fetch(`${base}/api/media/${mediaId}`)).status, 404, 'Unattached private media stays private');
  assert.equal((await fetch(`${base}/api/media/${mediaId}`, { method: 'DELETE', headers: { Cookie: cookie } })).status, 204);
  mediaId = undefined;
  const authorizedCron = await fetch(`${base}/api/internal/account-deletions`, { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
  assert.equal(authorizedCron.status, 200);
  console.log('Vercel entry QA passed: environment guards, no listener, DB health, Cron auth, Origin guard, session, WebSocket, local private upload/read/delete');
} finally {
  socket?.disconnect();
  if (mediaId) await prisma.mediaAsset.deleteMany({ where: { id: mediaId } });
  if (userId) await prisma.user.deleteMany({ where: { id: userId } });
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await prisma.$disconnect();
}

// Isolated checks: no database, credentials, or cloud requests.
// Run after build: node --experimental-test-module-mocks scripts/qa/media-storage.mjs
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import express from 'express';

process.env.MEDIA_STORAGE = 'blob';
process.env.BLOB_READ_WRITE_TOKEN = 'fake-test-only-key';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
const rows = new Map(), blobs = new Map();
const tokens = [], downloads = [], removed = [];
let listed = [];
const prisma = {
  user: { findUnique: async ({ where }) => ({ id: where.id, isBlocked: false, profileVisibility: 'PRIVATE', profile: null }) },
  community: { findFirst: async () => null },
  mediaAsset: {
    findUnique: async ({ where, include }) => {
      const row = where.id ? rows.get(where.id) : [...rows.values()].find(row => row.storageName === where.storageName);
      return row && include ? { ...row, owner: { isBlocked: false }, post: null, motorcycle: null, listing: null } : row ?? null;
    },
    upsert: async ({ where, create }) => { if (!rows.has(where.id)) rows.set(where.id, create); return rows.get(where.id); },
  },
};
mock.module(new URL('../../dist/db/client.js', import.meta.url).href, { namedExports: { prisma } });
mock.module('@vercel/blob/client', { namedExports: { generateClientTokenFromReadWriteToken: async options => { tokens.push(options); return 'scoped-test-token'; } } });
mock.module('@vercel/blob', { namedExports: {
  get: async (pathname, options) => {
    downloads.push({ pathname, options });
    const blob = blobs.get(pathname);
    if (!blob) return null;
    let bytes = blob.bytes;
    const headers = new Headers();
    if (options.headers?.Range) {
      const [start, end] = options.headers.Range.slice(6).split('-').map(Number);
      headers.set('content-range', `bytes ${start}-${end}/${bytes.length}`);
      bytes = bytes.subarray(start, end + 1);
    }
    return { statusCode: 200, stream: new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close(); } }), headers, blob: { size: blob.reportedSize ?? bytes.length, contentType: blob.mimeType } };
  },
  del: async pathname => { removed.push(pathname); blobs.delete(pathname); },
  list: async () => ({ blobs: listed, hasMore: false }),
} });
mock.module(new URL('../../dist/middleware/auth.js', import.meta.url).href, { namedExports: {
  requireAuth: (req, res, next) => { if (!req.headers['x-test-user']) return res.sendStatus(401); req.userId = req.headers['x-test-user']; next(); },
  optionalAuth: (req, _res, next) => { req.userId = req.headers['x-test-user']; next(); },
} });
const service = await import('../../dist/services/media.service.js');
const { mediaRouter } = await import('../../dist/routes/media.js');
const prepare = (mimeType = 'image/png', size = png.length) => service.prepareBlobUpload('owner', { mimeType, size, originalName: '../../photo.png' });
const first = await prepare();
assert.match(first.pathname, /^motoclub\/[0-9a-f-]{36}$/);
assert.equal(tokens[0].pathname, first.pathname);
assert.equal(tokens[0].allowOverwrite, false);
assert.equal(tokens[0].addRandomSuffix, false);
assert.deepEqual(tokens[0].allowedContentTypes, ['image/png']);
assert.equal(tokens[0].maximumSizeInBytes, png.length);
assert.ok(tokens[0].validUntil > Date.now() && tokens[0].validUntil <= Date.now() + 300_000);
await assert.rejects(prepare('image/png', 10 * 1024 * 1024 + 1), { code: 'INVALID_MEDIA' });
await assert.rejects(service.finalizeBlobUpload('stranger', first.ticket), { code: 'INVALID_MEDIA' });
await assert.rejects(service.finalizeBlobUpload('owner', first.ticket + 'forged'), { code: 'INVALID_MEDIA' });
const realNow = Date.now;
try {
  Date.now = () => realNow() + 61 * 60 * 1000;
  await assert.rejects(service.finalizeBlobUpload('owner', first.ticket), { code: 'INVALID_MEDIA' });
} finally { Date.now = realNow; }
assert.equal(downloads.length, 0, 'foreign/forged receipts never reach storage');
blobs.set(first.pathname, { bytes: png, mimeType: 'image/png' });
const accepted = await service.finalizeBlobUpload('owner', first.ticket);
assert.equal(accepted.size, png.length);
assert.equal(accepted.originalName, 'photo.png');
assert.equal(accepted.storageName, `blob:${first.pathname}`);
assert.deepEqual(await service.finalizeBlobUpload('owner', first.ticket), accepted, 'idempotent finalize');
for (const invalid of [
  { bytes: png, mimeType: 'image/jpeg' },
  { bytes: png, mimeType: 'image/png', reportedSize: 1 },
  { bytes: Buffer.alloc(png.length, 0), mimeType: 'image/png' },
  { bytes: Buffer.concat([png, png]), mimeType: 'image/png', reportedSize: png.length },
]) {
  const upload = await prepare(); blobs.set(upload.pathname, invalid);
  await assert.rejects(service.finalizeBlobUpload('owner', upload.ticket), { code: 'INVALID_MEDIA' });
  assert.ok(removed.includes(upload.pathname));
}
const app = express(); app.use(express.json(), mediaRouter);
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
try {
  const file = `/api/media/${accepted.id}`;
  assert.equal((await fetch(base + '/api/media/prepare', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
  assert.equal((await fetch(base + file)).status, 404);
  assert.equal((await fetch(base + file, { headers: { 'x-test-user': 'stranger' } })).status, 404);
  const result = await fetch(base + file, { headers: { 'x-test-user': 'owner' } });
  assert.equal(result.status, 200); assert.equal(result.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(Buffer.from(await result.arrayBuffer()), png);
  const partial = await fetch(base + file, { headers: { 'x-test-user': 'owner', Range: 'bytes=2-5' } });
  assert.equal(partial.status, 206); assert.equal(partial.headers.get('content-range'), `bytes 2-5/${png.length}`);
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()), png.subarray(2, 6));
  assert.equal((await fetch(base + file, { headers: { 'x-test-user': 'owner', Range: 'bytes=9999-' } })).status, 416);
  assert.ok(downloads.every(call => /^motoclub\/[0-9a-f-]{36}$/.test(call.pathname)), 'only canonical internal paths downloaded');
  const storage = await import('../../dist/services/media-storage.service.js');
  await assert.rejects(storage.removeStoredMedia('blob:https://localhost/private'));
  await assert.rejects(storage.removeStoredMedia('../secret.txt'));
  const orphan = await prepare(), recent = await prepare();
  listed = [
    { pathname: first.pathname, uploadedAt: new Date(Date.now() - 48 * 60 * 60 * 1000) },
    { pathname: orphan.pathname, uploadedAt: new Date(Date.now() - 48 * 60 * 60 * 1000) },
    { pathname: recent.pathname, uploadedAt: new Date() },
    { pathname: 'motoclub/../../secret', uploadedAt: new Date(0) },
  ];
  await storage.cleanupAbandonedBlobMedia();
  assert.ok(removed.includes(orphan.pathname));
  assert.ok(!removed.includes(first.pathname) && !removed.includes(recent.pathname));
  console.log('PASS: Blob token scope, forged/foreign/expired receipts, byte/MIME/size validation, private reads, ranges, path guards and orphan cleanup; fake provider only');
} finally { await new Promise(resolve => server.close(resolve)); }

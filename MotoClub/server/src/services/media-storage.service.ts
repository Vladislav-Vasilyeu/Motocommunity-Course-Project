import path from 'node:path';
import { unlink } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Response } from 'express';
import { del, get, list } from '@vercel/blob';
import { prisma } from '../db/client.js';

export const mediaDirectory = path.resolve(process.env.MEDIA_DIRECTORY ?? 'storage/media');
export const usesBlobStorage = () => process.env.MEDIA_STORAGE === 'blob';
// Store only an application-generated pathname, never a user-supplied URL.
const blobPathPattern = /^motoclub\/[0-9a-f-]{36}$/;
export const isStoredMediaName = (name: string) => name.startsWith('blob:') ? blobPathPattern.test(name.slice(5)) : /^[a-zA-Z0-9-]+\.[a-zA-Z0-9]+$/.test(name);
export function blobPath(storageName: string) {
  if (!storageName.startsWith('blob:')) return null;
  const pathname = storageName.slice(5);
  if (!blobPathPattern.test(pathname)) throw new Error('Invalid media storage path');
  return pathname;
}
export async function removeStoredMedia(storageName: string) {
  const pathname = blobPath(storageName);
  if (pathname) { await del(pathname); return; }
  if (!/^[a-zA-Z0-9-]+\.[a-zA-Z0-9]+$/.test(storageName)) throw new Error('Invalid media filename');
  try { await unlink(path.join(mediaDirectory, storageName)); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
}
export async function sendStoredMedia(storageName: string, response: Response, size: number) {
  const pathname = blobPath(storageName);
  if (!pathname) {
    if (!/^[a-zA-Z0-9-]+\.[a-zA-Z0-9]+$/.test(storageName)) throw new Error('Invalid media filename');
    await new Promise<void>((resolve, reject) => response.sendFile(storageName, { root: mediaDirectory, dotfiles: 'deny', cacheControl: false }, error => error ? reject(error) : resolve()));
    return;
  }
  let range: string | undefined;
  const requestedRange = response.req.headers.range;
  if (requestedRange) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(requestedRange);
    const first = match?.[1] ? Number(match[1]) : undefined;
    const last = match?.[2] ? Number(match[2]) : undefined;
    const start = first ?? Math.max(0, size - (last ?? 0));
    const end = first === undefined ? size - 1 : Math.min(size - 1, last ?? size - 1);
    if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || start > end) {
      response.status(416).setHeader('Content-Range', `bytes */${size}`);
      response.end(); return;
    }
    range = `bytes=${start}-${end}`;
  }
  const result = await get(pathname, { access: 'private', ...(range ? { headers: { Range: range } } : {}) });
  if (!result || result.statusCode !== 200) { response.sendStatus(404); return; }
  response.setHeader('Accept-Ranges', 'bytes');
  response.setHeader('Content-Length', result.blob.size);
  const contentRange = result.headers.get('content-range');
  if (range && contentRange) { response.status(206).setHeader('Content-Range', contentRange); }
  // Stream to avoid buffering the response and Vercel's buffered response limit.
  async function* chunks() {
    const reader = result!.stream!.getReader();
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) return;
        yield chunk.value;
      }
    } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  }
  await pipeline(Readable.from(chunks()), response);
}

/** Daily maintenance: discard abandoned uploads after their signed receipts expire. */
export async function cleanupAbandonedBlobMedia() {
  if (!usesBlobStorage()) return;
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: 'motoclub/', limit: 100, cursor });
    for (const blob of page.blobs) {
      if (!blobPathPattern.test(blob.pathname) || blob.uploadedAt.getTime() > Date.now() - 24 * 60 * 60 * 1000) continue;
      const attached = await prisma.mediaAsset.findUnique({ where: { storageName: `blob:${blob.pathname}` }, select: { id: true } });
      if (!attached) await del(blob.pathname);
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
}

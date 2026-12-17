import { randomUUID, createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import { prisma } from '../db/client.js';
import { Prisma } from '../generated/prisma/client.js';
import { canViewResource, visiblePostsWhere } from './privacy.service.js';
import { get } from '@vercel/blob';
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';
import { mediaDirectory, usesBlobStorage, removeStoredMedia } from './media-storage.service.js';
export { mediaDirectory } from './media-storage.service.js';

export class ContentError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime']);
export const mediaSelect = { id: true, mimeType: true, originalName: true, size: true } as const;
// Every binding and deletion takes these locks before inspecting reservations.
export async function lockMedia(tx: Prisma.TransactionClient, ids: string[]) {
  const ordered = [...new Set(ids)].sort();
  if (!ordered.length) return;
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "MediaAsset" WHERE id IN (${Prisma.join(ordered)}) ORDER BY id FOR UPDATE`);
}
export async function isReservedMedia(tx: Prisma.TransactionClient, mediaId: string): Promise<boolean> {
  const url = `/api/media/${mediaId}`;
  return Boolean(await tx.userProfile.findFirst({ where: { OR: [{ avatarUrl: url }, { coverUrl: url }] }, select: { userId: true } })
    || await tx.community.findFirst({ where: { avatarUrl: url }, select: { id: true } })
    || await tx.groupConversation.findFirst({where:{avatarUrl:url},select:{id:true}}));
}
export const isProfileAvatar = (mediaId: string) => isReservedMedia(prisma, mediaId);
export async function activeUser(id: string) {
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, isBlocked: true } });
  if (!user || user.isBlocked) throw new ContentError(403, 'FORBIDDEN', 'Аккаунт недоступен');
}
export async function uploadMedia(ownerId: string, files: Express.Multer.File[]) {
  if (usesBlobStorage() || process.env.VERCEL) throw new ContentError(400, 'INVALID_MEDIA', 'Используйте прямую загрузку файлов');
  await activeUser(ownerId);
  if (!files.length) throw new ContentError(400, 'INVALID_MEDIA', 'Выберите файлы');
  const validated = await Promise.all(files.map(async file => {
    const type = await fileTypeFromBuffer(file.buffer).catch(() => undefined);
    if (!type || !allowed.has(type.mime) || type.mime !== file.mimetype) throw new ContentError(400, 'INVALID_MEDIA', 'Разрешены JPEG, PNG, WebP, GIF, MP4, WebM и MOV с соответствующим содержимым');
    if (file.size > (type.mime.startsWith('image/') ? 10 : 50) * 1024 * 1024) throw new ContentError(400, 'INVALID_MEDIA', 'Фото до 10 МБ, видео до 50 МБ');
    return { file, type };
  }));
  await mkdir(mediaDirectory, { recursive: true });
  const written: string[] = [];
  try {
    const rows = [];
    for (const {file, type} of validated) {
      const storageName = `${randomUUID()}.${type.ext}`;
      await writeFile(path.join(mediaDirectory, storageName), file.buffer, { flag: 'wx', mode: 0o600 });
      written.push(storageName);
      rows.push({ ownerId, storageName, originalName: path.basename(file.originalname).slice(0, 200), mimeType: type.mime, size: file.size });
    }
    return await prisma.$transaction(rows.map(data => prisma.mediaAsset.create({ data, select: mediaSelect })));
  } catch (error) { await Promise.all(written.map(name => unlink(path.join(mediaDirectory, name)).catch(() => {}))); throw error; }
}
export async function readableMedia(id: string, viewerId?: string) {
  const media = await prisma.mediaAsset.findUnique({ where: { id }, include: { owner: { select: { isBlocked: true } }, post: true, motorcycle: { include: { owner: { select: { garageVisibility: true } } } }, listing: true } });
  if (!media) throw new ContentError(404, 'NOT_FOUND', 'Файл не найден');
  if (media.owner.isBlocked && viewerId !== media.ownerId) throw new ContentError(404, 'NOT_FOUND', 'Файл не найден');
  let visible = media.ownerId === viewerId;
  if (!visible && media.mimeType.startsWith('image/')) {
    const owner = await prisma.user.findUnique({ where: { id: media.ownerId }, select: { profileVisibility: true, profile: { select: { avatarUrl: true, coverUrl: true } } } });
    if (owner?.profile && [owner.profile.avatarUrl, owner.profile.coverUrl].includes(`/api/media/${media.id}`)) visible = await canViewResource(media.ownerId, viewerId, owner.profileVisibility);
  }
  if (!visible && media.mimeType.startsWith('image/') && await prisma.community.findFirst({where:{avatarUrl:`/api/media/${media.id}`},select:{id:true}})) visible = true;
  if(!visible && viewerId && media.mimeType.startsWith('image/')) visible=Boolean(await prisma.groupConversation.findFirst({where:{avatarUrl:`/api/media/${media.id}`,members:{some:{userId:viewerId}},OR:[{communityId:null},{community:{OR:[{ownerId:viewerId},{members:{some:{userId:viewerId,status:'ACTIVE'}}}]}}]},select:{id:true}}));
  if (!visible && media.post) visible = Boolean(await prisma.post.findFirst({ where: { AND: [{ id: media.post.id }, await visiblePostsWhere(viewerId)] }, select: { id: true } }));
  if (!visible && media.motorcycle) visible = await canViewResource(media.motorcycle.ownerId, viewerId, media.motorcycle.owner.garageVisibility);
  if (!visible && media.listing) visible = media.listing.status === 'ACTIVE';
  if (!visible) throw new ContentError(404, 'NOT_FOUND', 'Файл не найден');
  return media;
}
export async function attachMedia(ownerId: string, id: string, target: { motorcycleId?: string; listingId?: string }) {
  await activeUser(ownerId);
  if (!!target.motorcycleId === !!target.listingId) throw new ContentError(400, 'INVALID_MEDIA', 'Укажите один объект');
  const entity = target.motorcycleId
    ? await prisma.motorcycle.findFirst({ where: { id: target.motorcycleId, ownerId } })
    : await prisma.listing.findFirst({ where: { id: target.listingId, sellerId: ownerId } });
  if (!entity) throw new ContentError(404, 'NOT_FOUND', 'Объект не найден');
  return prisma.$transaction(async tx => {
    await lockMedia(tx, [id]);
    const media = await tx.mediaAsset.findUnique({ where: { id } });
    if (await isReservedMedia(tx, id)) throw new ContentError(400, 'INVALID_MEDIA', 'Фото профиля нельзя прикрепить к другому объекту');
    if (!media || media.ownerId !== ownerId || media.postId || (media.motorcycleId && media.motorcycleId !== target.motorcycleId) || (media.listingId && media.listingId !== target.listingId)) throw new ContentError(403, 'FORBIDDEN', 'Файл уже прикреплён или принадлежит другому пользователю');
    const count = await tx.mediaAsset.count({ where: target.motorcycleId ? { motorcycleId: target.motorcycleId } : { listingId: target.listingId } });
    if (count >= 8 && !media.motorcycleId && !media.listingId) throw new ContentError(400, 'INVALID_MEDIA', 'Не более 8 файлов');
    const result = await tx.mediaAsset.updateMany({ where: { id, ownerId, postId: null, motorcycleId: media.motorcycleId, listingId: media.listingId }, data: target });
    if (result.count !== 1) throw new ContentError(409, 'INVALID_MEDIA', 'Файл уже прикреплён');
    return tx.mediaAsset.findUniqueOrThrow({ where: { id }, select: mediaSelect });
  });
}
export async function deleteMedia(ownerId: string, id: string) {
  await activeUser(ownerId);
  const media = await prisma.$transaction(async tx => {
    await lockMedia(tx, [id]);
    const media = await tx.mediaAsset.findFirst({ where: { id, ownerId } });
    if (!media) throw new ContentError(404, 'NOT_FOUND', 'Файл не найден');
    if(await tx.groupConversation.findFirst({where:{avatarUrl:`/api/media/${id}`,ownerId:{not:ownerId}},select:{id:true}}))throw new ContentError(403,'FORBIDDEN','Фото используется группой другого владельца');
    await tx.userProfile.updateMany({ where: { userId: ownerId, avatarUrl: `/api/media/${id}` }, data: { avatarUrl: null } });
    await tx.userProfile.updateMany({ where: { userId: ownerId, coverUrl: `/api/media/${id}` }, data: { coverUrl: null } });
    await tx.community.updateMany({ where: { avatarUrl: `/api/media/${id}` }, data: { avatarUrl: null } });
    await tx.groupConversation.updateMany({where:{avatarUrl:`/api/media/${id}`},data:{avatarUrl:null}});
    await tx.mediaAsset.deleteMany({ where: { id, ownerId } });
    return media;
  });
  await removeStoredMedia(media.storageName).catch(error => console.error('Media cleanup failed', error));
}

type UploadReceipt = { id: string; ownerId: string; mimeType: string; originalName: string; size: number; expires: number };
function receiptSignature(payload: string) {
  const secret = process.env.BLOB_READ_WRITE_TOKEN;
  if (!secret) throw new ContentError(503, 'MEDIA_UNAVAILABLE', 'Хранилище файлов не настроено');
  return createHmac('sha256', secret).update(`motoclub-media:${payload}`).digest();
}
export async function prepareBlobUpload(ownerId: string, input: { mimeType?: unknown; size?: unknown; originalName?: unknown }) {
  await activeUser(ownerId);
  if (!usesBlobStorage()) throw new ContentError(503, 'MEDIA_UNAVAILABLE', 'Хранилище файлов не настроено');
  if (typeof input.mimeType !== 'string' || !allowed.has(input.mimeType) || typeof input.size !== 'number' || !Number.isSafeInteger(input.size) || input.size <= 0 || input.size > (input.mimeType.startsWith('image/') ? 10 : 50) * 1024 * 1024 || typeof input.originalName !== 'string') {
    throw new ContentError(400, 'INVALID_MEDIA', 'Фото до 10 МБ, видео до 50 МБ: JPEG, PNG, WebP, GIF, MP4, WebM или MOV');
  }
  const receipt: UploadReceipt = { id: randomUUID(), ownerId, mimeType: input.mimeType, size: input.size, originalName: path.basename(input.originalName).slice(0, 200), expires: Date.now() + 60 * 60 * 1000 };
  const payload = Buffer.from(JSON.stringify(receipt)).toString('base64url');
  const ticket = `${payload}.${receiptSignature(payload).toString('base64url')}`;
  const pathname = `motoclub/${receipt.id}`;
  const token = await generateClientTokenFromReadWriteToken({ token: process.env.BLOB_READ_WRITE_TOKEN, pathname, allowedContentTypes: [receipt.mimeType], maximumSizeInBytes: receipt.size, validUntil: Date.now() + 5 * 60 * 1000, addRandomSuffix: false, allowOverwrite: false });
  return { pathname, token, ticket };
}
export async function finalizeBlobUpload(ownerId: string, ticket: unknown) {
  await activeUser(ownerId);
  if (!usesBlobStorage() || typeof ticket !== 'string' || ticket.length > 4096) throw new ContentError(400, 'INVALID_MEDIA', 'Некорректная загрузка');
  let receipt: UploadReceipt;
  try {
    const [payload, signature, extra] = ticket.split('.');
    const expected = receiptSignature(payload);
    const actual = Buffer.from(signature ?? '', 'base64url');
    if (extra || actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error('Signature');
    receipt = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (receipt.ownerId !== ownerId || receipt.expires < Date.now() || !/^[0-9a-f-]{36}$/.test(receipt.id)) throw new Error('Expired or foreign upload');
  } catch { throw new ContentError(400, 'INVALID_MEDIA', 'Загрузка устарела. Выберите файл повторно'); }
  const storageName = `blob:motoclub/${receipt.id}`;
  const existing = await prisma.mediaAsset.findUnique({ where: { id: receipt.id }, select: mediaSelect });
  if (existing) return existing;
  // SDK receives only our signed pathname; a submitted URL is never fetched.
  const result = await get(`motoclub/${receipt.id}`, { access: 'private', useCache: false });
  if (!result || result.statusCode !== 200) throw new ContentError(400, 'INVALID_MEDIA', 'Файл не загружен');
  const reader = result.stream.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    if (result.blob.size !== receipt.size || result.blob.contentType !== receipt.mimeType) throw new ContentError(400, 'INVALID_MEDIA', 'Содержимое файла не соответствует загрузке');
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > receipt.size) throw new ContentError(400, 'INVALID_MEDIA', 'Превышен размер файла');
      chunks.push(Buffer.from(part.value));
    }
    const type = await fileTypeFromBuffer(Buffer.concat(chunks)).catch(() => undefined);
    if (size !== receipt.size || !type || type.mime !== receipt.mimeType || !allowed.has(type.mime)) throw new ContentError(400, 'INVALID_MEDIA', 'Разрешены JPEG, PNG, WebP, GIF, MP4, WebM и MOV с соответствующим содержимым');
  } catch (error) {
    await reader.cancel().catch(() => {});
    if (error instanceof ContentError) await removeStoredMedia(storageName).catch(() => {});
    throw error;
  } finally { reader.releaseLock(); }
  // A deterministic ID makes retries safe, including concurrent finalization.
  return prisma.mediaAsset.upsert({ where: { id: receipt.id }, create: { id: receipt.id, ownerId, storageName, mimeType: receipt.mimeType, originalName: receipt.originalName, size }, update: {}, select: mediaSelect });
}

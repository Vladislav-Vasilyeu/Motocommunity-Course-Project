import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import { prisma } from '../db/client.js';
import { Prisma } from '../generated/prisma/client.js';
import { canViewResource, visiblePostsWhere } from './privacy.service.js';

export class ContentError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export const mediaDirectory = path.resolve(process.env.MEDIA_DIRECTORY ?? 'storage/media');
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
    || await tx.community.findFirst({ where: { avatarUrl: url }, select: { id: true } }));
}
export const isProfileAvatar = (mediaId: string) => isReservedMedia(prisma, mediaId);
export async function activeUser(id: string) {
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, isBlocked: true } });
  if (!user || user.isBlocked) throw new ContentError(403, 'FORBIDDEN', 'Аккаунт недоступен');
}
export async function uploadMedia(ownerId: string, files: Express.Multer.File[]) {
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
    await tx.userProfile.updateMany({ where: { userId: ownerId, avatarUrl: `/api/media/${id}` }, data: { avatarUrl: null } });
    await tx.userProfile.updateMany({ where: { userId: ownerId, coverUrl: `/api/media/${id}` }, data: { coverUrl: null } });
    await tx.community.updateMany({ where: { avatarUrl: `/api/media/${id}` }, data: { avatarUrl: null } });
    await tx.mediaAsset.deleteMany({ where: { id, ownerId } });
    return media;
  });
  await unlink(path.join(mediaDirectory, media.storageName)).catch(() => {});
}

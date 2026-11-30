import { prisma } from '../db/client.js';
import { activeUser, ContentError } from './media.service.js';

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export async function setProfileAvatar(userId: string, mediaId: string | null) {
  await activeUser(userId);
  return prisma.$transaction(async tx => {
    if (mediaId !== null) {
      const media = await tx.mediaAsset.findUnique({ where: { id: mediaId } });
      const clubAvatar = await tx.community.findFirst({where:{avatarUrl:`/api/media/${mediaId}`},select:{id:true}});
      if (clubAvatar || !media || media.ownerId !== userId || media.postId || media.motorcycleId || media.listingId || !imageTypes.has(media.mimeType) || media.size > 10 * 1024 * 1024) {
        throw new ContentError(400, 'INVALID_MEDIA', 'Выберите собственное фото до 10 МБ, не прикреплённое к другим объектам');
      }
    }
    const avatarUrl = mediaId === null ? null : `/api/media/${mediaId}`;
    return tx.user.update({
      where: { id: userId },
      data: { profile: { upsert: { create: { avatarUrl }, update: { avatarUrl } } } },
      select: { id: true, email: true, displayName: true, role: true, profile: true },
    });
  });
}

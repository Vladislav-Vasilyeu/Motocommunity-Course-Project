import { prisma } from '../db/client.js';
import { activeUser, ContentError, lockMedia } from './media.service.js';

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
type ProfileImageField = 'avatarUrl' | 'coverUrl';

async function setProfileImage(userId: string, mediaId: string | null, field: ProfileImageField) {
  await activeUser(userId);
  return prisma.$transaction(async tx => {
    if (mediaId !== null) {
      await lockMedia(tx, [mediaId]);
      const media = await tx.mediaAsset.findUnique({ where: { id: mediaId } });
      const url = `/api/media/${mediaId}`;
      const clubAvatar = await tx.community.findFirst({ where: { avatarUrl: url }, select: { id: true } });
      const otherProfileImage = await tx.userProfile.findFirst({
        where: { OR: [
          { [field === 'avatarUrl' ? 'coverUrl' : 'avatarUrl']: url },
          { userId: { not: userId }, OR: [{ avatarUrl: url }, { coverUrl: url }] },
        ] }, select: { userId: true },
      });
      const groupAvatar=await tx.groupConversation.findFirst({where:{avatarUrl:url},select:{id:true}});
      if (groupAvatar || clubAvatar || otherProfileImage || !media || media.ownerId !== userId || media.postId || media.motorcycleId || media.listingId || !imageTypes.has(media.mimeType) || media.size > 10 * 1024 * 1024) {
        throw new ContentError(400, 'INVALID_MEDIA', 'Выберите собственное фото до 10 МБ, не прикреплённое к другим объектам');
      }
    }
    const data = { [field]: mediaId === null ? null : `/api/media/${mediaId}` };
    return tx.user.update({
      where: { id: userId },
      data: { profile: { upsert: { create: data, update: data } } },
      select: { id: true, email: true, displayName: true, role: true, profile: true },
    });
  });
}
export const setProfileAvatar = (userId: string, mediaId: string | null) => setProfileImage(userId, mediaId, 'avatarUrl');
export const setProfileCover = (userId: string, mediaId: string | null) => setProfileImage(userId, mediaId, 'coverUrl');

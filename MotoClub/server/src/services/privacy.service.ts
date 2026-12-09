import { prisma } from '../db/client.js';
import type { Prisma } from '../generated/prisma/client.js';

export async function friendIds(userId: string) {
  const links = await prisma.friendship.findMany({ where: { OR: [{ userAId: userId }, { userBId: userId }] }, select: { userAId: true, userBId: true } });
  return links.map(link => link.userAId === userId ? link.userBId : link.userAId);
}

export async function canViewResource(ownerId: string, viewerId: string | undefined, visibility: string) {
  if (viewerId === ownerId) return true;
  if ((await prisma.user.findUnique({ where: { id: ownerId }, select: { role: true } }))?.role === 'ADMIN') return false;
  if (viewerId && (await prisma.user.findUnique({ where: { id: viewerId }, select: { role: true } }))?.role === 'ADMIN') return true;
  if (visibility === 'PUBLIC') return true;
  return visibility === 'FRIENDS' && Boolean(viewerId && (await friendIds(viewerId)).includes(ownerId));
}

export async function visiblePostsWhere(viewerId?: string): Promise<Prisma.PostWhereInput> {
  const visibility: Prisma.PostWhereInput[] = [{ visibility: 'PUBLIC' }];
  if (viewerId) {
    visibility.push({ authorId: viewerId });
    visibility.push({ visibility: 'FRIENDS', authorId: { in: await friendIds(viewerId) } });
    // Reviewers must see submitted content even when the author's default is private.
    // This exception is limited to pending posts in clubs they actually manage.
    visibility.push({ moderationStatus: 'PENDING', community: { OR: [{ ownerId: viewerId }, { members: { some: { userId: viewerId, status: 'ACTIVE', role: { in: ['OWNER','MODERATOR'] } } } }] } });
  }
  const moderation: Prisma.PostWhereInput[] = [{ moderationStatus: 'APPROVED' }];
  if (viewerId) {
    moderation.push({ authorId: viewerId });
    moderation.push({ community: { OR: [{ ownerId: viewerId }, { members: { some: { userId: viewerId, status: 'ACTIVE', role: { in: ['OWNER', 'MODERATOR'] } } } }] } });
  }
  return { AND: [{ OR: visibility }, { OR: moderation }], author: { isBlocked: false, role: { not: 'ADMIN' } } };
}

export async function canContact(senderId: string, recipientId: string, field: 'directPolicy' | 'groupPolicy') {
  const [sender, recipient] = await Promise.all([
    prisma.user.findUnique({ where: { id: senderId }, select: { role: true, isBlocked: true } }),
    prisma.user.findUnique({ where: { id: recipientId }, select: { role: true, isBlocked: true, directPolicy: true, groupPolicy: true } }),
  ]);
  if (!sender || sender.isBlocked || sender.role === 'ADMIN' || !recipient || recipient.isBlocked || recipient.role === 'ADMIN') return false;
  if (senderId === recipientId) return true;
  const policy = recipient[field];
  return policy === 'EVERYONE' || policy === 'FRIENDS' && (await friendIds(recipientId)).includes(senderId);
}

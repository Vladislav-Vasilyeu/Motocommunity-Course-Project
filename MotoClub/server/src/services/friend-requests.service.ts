import { prisma } from "../db/client.js";
import { Prisma } from "../generated/prisma/client.js";
import { createNotification } from "./notifications.service.js";
import { notifyUser } from "./realtime.js";

export async function publishConnections(first: string, second: string) {
  await Promise.all([notifyUser(first, "connections:changed", {}), notifyUser(second, "connections:changed", {})]);
}

const pairWhere = (first: string, second: string) => ({ OR: [{ userAId: first, userBId: second }, { userAId: second, userBId: first }] });
const requestPair = (first: string, second: string) => ({ OR: [{ senderId: first, receiverId: second }, { senderId: second, receiverId: first }] });

async function pairTransaction<T>(first: string, second: string, operation: (tx: Prisma.TransactionClient) => Promise<T>) {
  const pair = [first, second].sort();
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(async tx => {
        // Every mutation of this pair takes the same lock, including withdrawal/unfollow.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'friend-pair:' + JSON.stringify(pair)}))`;
        return operation(tx);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034' && attempt < 3) continue;
      throw error;
    }
  }
}
async function eligible(tx: Prisma.TransactionClient, first: string, second: string) {
  return first !== second && await tx.user.count({ where: { id: { in: [first, second] }, isBlocked: false, role: { not: 'ADMIN' } } }) === 2;
}
const follow = (tx: Prisma.TransactionClient, followerId: string, followedId: string) => tx.follow.upsert({ where: { followerId_followedId: { followerId, followedId } }, create: { followerId, followedId }, update: {} });

export async function sendFriendRequest(senderId: string, receiverId: string) {
  return pairTransaction(senderId, receiverId, async tx => {
    if (!await eligible(tx, senderId, receiverId)) return { status: 'missing-user' as const };
    const [same, reverse, friendship] = await Promise.all([
      tx.friendRequest.findUnique({ where: { senderId_receiverId: { senderId, receiverId } } }),
      tx.friendRequest.findUnique({ where: { senderId_receiverId: { senderId: receiverId, receiverId: senderId } } }),
      tx.friendship.findFirst({ where: pairWhere(senderId, receiverId) }),
    ]);
    if (friendship || same?.status === 'PENDING' || reverse?.status === 'PENDING') return { status: 'exists' as const };
    if (same?.status === 'DECLINED' && await tx.follow.findUnique({ where: { followerId_followedId: { followerId: senderId, followedId: receiverId } } })) return { status: 'exists' as const };
    const request = same
      ? await tx.friendRequest.update({ where: { id: same.id }, data: { status: 'PENDING' } })
      : await tx.friendRequest.create({ data: { senderId, receiverId } });
    await follow(tx, senderId, receiverId);
    await createNotification(tx, 'FRIEND_REQUEST', senderId, receiverId);
    return { status: 'created' as const, request };
  });
}

export async function respondToFriendRequest(receiverId: string, id: string, status: 'ACCEPTED' | 'DECLINED') {
  const initial = await prisma.friendRequest.findFirst({ where: { id, receiverId }, select: { senderId: true } });
  if (!initial) return false;
  return pairTransaction(initial.senderId, receiverId, async tx => {
    if (!await eligible(tx, initial.senderId, receiverId)) return false;
    const request = await tx.friendRequest.findFirst({ where: { id, receiverId, status: { in: status === 'ACCEPTED' ? ['PENDING', 'DECLINED'] : ['PENDING'] } } });
    if (!request || await tx.friendship.findFirst({ where: pairWhere(request.senderId, receiverId) })) return false;
    // A withdrawn/unfollowed former applicant has not consented to a later acceptance.
    if (request.status === 'DECLINED' && !await tx.follow.findUnique({ where: { followerId_followedId: { followerId: request.senderId, followedId: receiverId } } })) return false;
    await tx.friendRequest.update({ where: { id }, data: { status } });
    await follow(tx, request.senderId, receiverId);
    if (status === 'ACCEPTED') {
      const [userAId, userBId] = [request.senderId, receiverId].sort();
      await tx.friendship.create({ data: { userAId, userBId } });
      await follow(tx, receiverId, request.senderId);
      await createNotification(tx, 'FRIEND_REQUEST_ACCEPTED', receiverId, request.senderId);
    }
    return true;
  });
}

export async function removeFriend(userId: string, peerId: string) {
  return pairTransaction(userId, peerId, async tx => {
    if (!await eligible(tx, userId, peerId)) return false;
    const friendship = await tx.friendship.findFirst({ where: pairWhere(userId, peerId) });
    if (!friendship) return true;
    await tx.friendship.deleteMany({ where: pairWhere(userId, peerId) });
    await tx.friendRequest.updateMany({ where: { ...requestPair(userId, peerId), status: 'ACCEPTED' }, data: { status: 'DECLINED' } });
    await tx.follow.deleteMany({ where: { followerId: userId, followedId: peerId } });
    await tx.friendRequest.deleteMany({ where: { senderId: userId, receiverId: peerId, status: { in: ['PENDING', 'DECLINED'] } } });
    await follow(tx, peerId, userId);
    await tx.friendRequest.upsert({ where: { senderId_receiverId: { senderId: peerId, receiverId: userId } }, create: { senderId: peerId, receiverId: userId, status: 'DECLINED' }, update: { status: 'DECLINED' } });
    return true;
  });
}

export async function withdrawFriendRequest(senderId: string, id: string) {
  const initial = await prisma.friendRequest.findFirst({ where: { id, senderId }, select: { receiverId: true } });
  if (!initial) return false;
  return pairTransaction(senderId, initial.receiverId, async tx => {
    if (!await eligible(tx, senderId, initial.receiverId)) return false;
    const removed = await tx.friendRequest.deleteMany({ where: { id, senderId, status: 'PENDING' } });
    if (!removed.count) return false;
    await tx.follow.deleteMany({ where: { followerId: senderId, followedId: initial.receiverId } });
    return true;
  });
}

export async function setFollowing(userId: string, peerId: string, enabled: boolean) {
  return pairTransaction(userId, peerId, async tx => {
    if (!await eligible(tx, userId, peerId)) return 'missing-user' as const;
    if (enabled) { await follow(tx, userId, peerId); return 'ok' as const; }
    if (await tx.friendship.findFirst({ where: pairWhere(userId, peerId) })) return 'friends' as const;
    await tx.follow.deleteMany({ where: { followerId: userId, followedId: peerId } });
    await tx.friendRequest.deleteMany({ where: { senderId: userId, receiverId: peerId, status: { in: ['PENDING','DECLINED'] } } });
    return 'ok' as const;
  });
}

export async function relationship(viewerId: string | undefined, targetId: string) {
  if (!viewerId || viewerId === targetId) return { friend: false, incomingRequestId: null, incomingPending: false, outgoingRequestId: null, isFollowing: false };
  const [friendship, incoming, outgoing, following] = await Promise.all([
    prisma.friendship.findFirst({ where: pairWhere(viewerId, targetId), select: { id: true } }),
    prisma.friendRequest.findUnique({ where: { senderId_receiverId: { senderId: targetId, receiverId: viewerId } }, select: { id: true, status: true } }),
    prisma.friendRequest.findUnique({ where: { senderId_receiverId: { senderId: viewerId, receiverId: targetId } }, select: { id: true, status: true } }),
    prisma.follow.findMany({ where: { OR: [{ followerId: viewerId, followedId: targetId }, { followerId: targetId, followedId: viewerId }] }, select: { followerId: true } }),
  ]);
  return {
    friend: Boolean(friendship),
    incomingRequestId: !friendship && incoming && ['PENDING','DECLINED'].includes(incoming.status) && following.some(row => row.followerId === targetId) ? incoming.id : null,
    incomingPending: !friendship && incoming?.status === 'PENDING',
    outgoingRequestId: !friendship && outgoing?.status === 'PENDING' ? outgoing.id : null,
    isFollowing: following.some(row => row.followerId === viewerId),
  };
}

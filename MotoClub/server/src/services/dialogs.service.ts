import { prisma } from "../db/client.js";
import { createNotification, publishNotifications } from "./notifications.service.js";
import { notifyUser } from "./realtime.js";
import { canViewResource, canContact } from "./privacy.service.js";

const userSummary = { id: true, displayName: true, isBlocked:true, profileVisibility:true, profile:{select:{avatarUrl:true}} };
async function publicPeer(user: {id:string;displayName:string;isBlocked:boolean;profileVisibility:string;profile:{avatarUrl:string|null}|null},viewerId:string){return {id:user.id,displayName:user.displayName,profile:{avatarUrl:!user.isBlocked&&await canViewResource(user.id,viewerId,user.profileVisibility)?user.profile?.avatarUrl??null:null}};}
const messageFields = { id: true, senderId: true, recipientId: true, content: true, createdAt: true };
const newestFirst = [{ createdAt: "desc" as const }, { id: "desc" as const }];
const pageSize = 50;

function dialogPair(first: string, second: string) {
  const [userAId, userBId] = [first, second].sort();
  return { userAId, userBId };
}

export async function listDialogs(userId: string) {
  const dialogs = await prisma.dialog.findMany({
    where: { OR: [{ userAId: userId }, { userBId: userId }], userA: { role: { not: "ADMIN" } }, userB: { role: { not: "ADMIN" } } },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    include: {
      userA: { select: userSummary },
      userB: { select: userSummary },
      messages: { select: messageFields, orderBy: newestFirst, take: 1 },
    },
  });
  return (await Promise.all(dialogs.map(async (dialog) => {
    const lastMessage = dialog.messages[0];
    return lastMessage ? [{ user: await publicPeer(dialog.userAId === userId ? dialog.userB : dialog.userA,userId), lastMessage }] : [];
  }))).flat();
}

// A person who starts a conversation consents to replies in that conversation.
// This does not open first contact with a restricted recipient, blocked or service accounts.
export async function canSendDirectMessage(senderId: string, recipientId: string) {
  const users = await prisma.user.findMany({ where: { id: { in: [senderId, recipientId] }, isBlocked: false, role: { not: "ADMIN" } }, select: { id: true } });
  if (senderId === recipientId || users.length !== 2) return false;
  if (await canContact(senderId, recipientId, "directPolicy")) return true;
  return Boolean(await prisma.message.findFirst({ where: { senderId: recipientId, recipientId: senderId }, select: { id: true } }));
}

export async function getDialogHistory(userId: string, peerId: string, cursor?: string) {
  const pair = dialogPair(userId, peerId);
  const [user, dialog] = await Promise.all([
    prisma.user.findFirst({ where: { id: peerId, role: { not: "ADMIN" } }, select: userSummary }),
    prisma.dialog.findUnique({ where: { userAId_userBId: pair }, select: { id: true } }),
  ]);
  if (!user) return { status: "missing-user" as const };
  if (!dialog) return cursor
    ? { status: "invalid-cursor" as const }
    : { status: "ok" as const, user:await publicPeer(user,userId), messages: [], nextCursor: null };

  const anchor = cursor && await prisma.message.findFirst({
    where: { id: cursor, dialogId: dialog.id },
    select: { id: true, createdAt: true },
  });
  if (cursor && !anchor) return { status: "invalid-cursor" as const };
  const messages = await prisma.message.findMany({
    where: {
      dialogId: dialog.id,
      ...(anchor ? { OR: [
        { createdAt: { lt: anchor.createdAt } },
        { createdAt: anchor.createdAt, id: { lt: anchor.id } },
      ] } : {}),
    },
    select: messageFields,
    orderBy: newestFirst,
    take: pageSize + 1,
  });
  const page = messages.slice(0, pageSize);
  return {
    status: "ok" as const, user:await publicPeer(user,userId),
    nextCursor: messages.length > pageSize ? page[page.length - 1].id : null,
    messages: page.reverse(),
  };
}

export async function sendMessage(senderId: string, recipientId: string, content: string) {
  if (!await canSendDirectMessage(senderId, recipientId)) return "forbidden" as const;
  const pair = dialogPair(senderId, recipientId);
  const message = await prisma.$transaction(async (tx) => {
    const recipient = await tx.user.findUnique({ where: { id: recipientId }, select: { id: true } });
    if (!recipient) return null;
    await tx.dialog.createMany({ data: pair, skipDuplicates: true });
    const dialog = await tx.dialog.update({
      where: { userAId_userBId: pair },
      data: { updatedAt: new Date() },
      select: { id: true },
    });
    const message = await tx.message.create({
      data: { dialogId: dialog.id, senderId, recipientId, content },
      select: messageFields,
    });
    await createNotification(tx, "NEW_MESSAGE", senderId, recipientId, { preview: content });
    return message;
  });
  if (message) {
    await Promise.all([notifyUser(senderId, "direct:message", message), notifyUser(recipientId, "direct:message", message), publishNotifications(recipientId)]);
  }
  return message;
}

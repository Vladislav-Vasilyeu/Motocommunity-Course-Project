import { prisma } from "../db/client.js";
import type { Prisma } from "../generated/prisma/client.js";
import { canContact } from "./privacy.service.js";
import { notifyUser } from "./realtime.js";
import { notificationPreview, publishNotifications } from "./notifications.service.js";

export class GroupError extends Error {
  constructor(public code: string, public status: number, message: string) { super(message); }
}
const userFields = { id: true, displayName: true };
const messageFields = { id: true, groupId: true, senderId: true, content: true, createdAt: true, sender: { select: { ...userFields, role: true } } };
const groupFields = { id: true, name: true, ownerId: true, communityId: true, createdAt: true, updatedAt: true,
  _count: { select: { members: true } },
  members: { where: { user: { isBlocked:false, role: { not: "ADMIN" as const } } }, select: { userId: true, role: true, user: { select: userFields } } } };
function publicMessage<T extends { senderId: string; sender: { id: string; displayName: string; role: string } }>(message: T) {
  const { role, ...sender } = message.sender;
  return { ...message, senderId: role === 'ADMIN' ? '' : message.senderId, sender: role === 'ADMIN' ? { id: '', displayName: 'Служебная учётная запись', isServiceAccount: true } : sender };
}
const denied = () => new GroupError("FORBIDDEN", 403, "Нет доступа к групповому чату");

async function lock(tx: Prisma.TransactionClient, groupId: string) {
  const linked=await tx.groupConversation.findUnique({where:{id:groupId},select:{communityId:true}});
  if(linked?.communityId)await tx.$queryRaw`SELECT id FROM "Community" WHERE id = ${linked.communityId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "GroupConversation" WHERE id = ${groupId} FOR UPDATE`;
}
async function member(tx: Prisma.TransactionClient, groupId: string, userId: string, owner = false) {
  const group = await tx.groupConversation.findFirst({ where: { id: groupId, members: { some: { userId } } }, select: groupFields });
  if (!group || (owner && group.ownerId !== userId)) throw denied();
  if(!await tx.user.findFirst({where:{id:userId,isBlocked:false,role:{not:'ADMIN'}},select:{id:true}}))throw denied();
  if(group.communityId){
    const club=await tx.community.findUnique({where:{id:group.communityId},select:{ownerId:true}});
    const membership=await tx.communityMember.findUnique({where:{communityId_userId:{communityId:group.communityId,userId}},select:{status:true}});
    if(!club||club.ownerId!==userId&&membership?.status!=='ACTIVE')throw denied();
  }
  return group;
}
async function inviteAllowed(senderId: string, recipientId: string) {
  if (!await canContact(senderId, recipientId, "groupPolicy")) throw new GroupError("CONTACT_FORBIDDEN", 403, "Настройки пользователя запрещают приглашение в группу");
}

// The same row lock serializes sends and membership changes. No stale group rooms.
async function broadcast(groupId: string, event: string, payload: unknown) {
  await prisma.$transaction(async (tx) => {
    await lock(tx, groupId);
    const members = await tx.groupMember.findMany({ where: { groupId }, select: { userId: true } });
    await Promise.all(members.map(({ userId }) => notifyUser(userId, event, payload)));
  });
}
export async function listGroups(userId: string) {
  const groups = await prisma.groupConversation.findMany({ where: { members: { some: { userId } }, OR:[{communityId:null},{community:{OR:[{ownerId:userId},{members:{some:{userId,status:'ACTIVE'}}}]}}] }, select: {
    ...groupFields, messages: { select: messageFields, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1 },
  }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }] });
  return groups.map(group => ({ ...group, messages: group.messages.map(publicMessage) }));
}
export async function createGroup(ownerId: string, name: string, userIds: string[]) {
  if (!await canContact(ownerId, ownerId, "groupPolicy")) throw denied();
  const ids = [...new Set(userIds.filter(id => id !== ownerId))];
  for (const id of ids) await inviteAllowed(ownerId, id);
  const group = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${ownerId} FOR UPDATE`;
    if (!await tx.user.findFirst({ where: { id: ownerId, role: { not: "ADMIN" }, isBlocked: false }, select: { id: true } })) throw denied();
    return tx.groupConversation.create({ data: { name, ownerId, members: { create: [
    { userId: ownerId, role: "OWNER" }, ...ids.map(userId => ({ userId, role: "MEMBER" })),
  ] } }, select: groupFields });
  });
  await broadcast(group.id, "group:changed", { groupId: group.id });
  return group;
}
export async function groupHistory(userId: string, groupId: string, cursor?: string) {
  return prisma.$transaction(async tx => {
    await lock(tx, groupId);
    const group = await member(tx, groupId, userId);
    const anchor = cursor && await tx.groupMessage.findFirst({ where: { id: cursor, groupId }, select: { id: true, createdAt: true } });
    if (cursor && !anchor) throw new GroupError("INVALID_CURSOR", 400, "Некорректная позиция истории");
    const messages = await tx.groupMessage.findMany({ where: { groupId, ...(anchor ? { OR: [
      { createdAt: { lt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { lt: anchor.id } },
    ] } : {}) }, select: messageFields, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 51 });
    const page = messages.slice(0, 50);
    return { group, messages: page.reverse().map(publicMessage), nextCursor: messages.length > 50 ? messages[49].id : null };
  });
}
export async function sendGroupMessage(userId: string, groupId: string, content: string) {
  const message = await prisma.$transaction(async tx => {
    await lock(tx, groupId);
    const group = await member(tx, groupId, userId);
    const message = await tx.groupMessage.create({ data: { groupId, senderId: userId, content }, select: messageFields });
    await tx.groupConversation.update({ where: { id: groupId }, data: { updatedAt: new Date() } });
    const recipients = group.members.filter(item => item.userId !== userId);
    if (recipients.length) await tx.notification.createMany({ data: recipients.map(item => ({
      type: "GROUP_MESSAGE", groupId, actorId: userId, recipientId: item.userId, preview: notificationPreview(content),
    })) });
    return message;
  });
  const visibleMessage = publicMessage(message);
  await broadcast(groupId, "group:message", visibleMessage);
  const members = await prisma.groupMember.findMany({ where: { groupId, userId: { not: userId } }, select: { userId: true } });
  await Promise.all(members.map(item => publishNotifications(item.userId)));
  return visibleMessage;
}
export async function changeGroup(userId: string, groupId: string, action: "rename" | "add" | "remove" | "leave" | "transfer", value = "") {
  if (action === "add") await inviteAllowed(userId, value);
  const result = await prisma.$transaction(async tx => {
    await lock(tx, groupId);
    const group = await member(tx, groupId, userId, action !== "leave");
    if(group.communityId&&action!=='leave')throw new GroupError('CLUB_CHAT_MANAGED',409,'Участники и название чата управляются через клуб');
    if (action === "rename") await tx.groupConversation.update({ where: { id: groupId }, data: { name: value } });
    if (action === "add") {
      if (group._count.members >= 100) throw new GroupError("GROUP_FULL", 400, "В группе может быть не более 100 участников");
      await tx.groupMember.upsert({ where: { groupId_userId: { groupId, userId: value } }, create: { groupId, userId: value }, update: {} });
    }
    if (action === "transfer") {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${value} FOR UPDATE`;
      if (!await tx.user.findFirst({ where: { id: value, role: { not: "ADMIN" }, isBlocked: false }, select: { id: true } })) throw denied();
      if (value === userId || !group.members.some(item => item.userId === value)) throw new GroupError("INVALID_MEMBER", 400, "Выберите другого участника группы");
      await tx.groupMember.update({ where: { groupId_userId: { groupId, userId } }, data: { role: "MEMBER" } });
      await tx.groupMember.update({ where: { groupId_userId: { groupId, userId: value } }, data: { role: "OWNER" } });
      await tx.groupConversation.update({ where: { id: groupId }, data: { ownerId: value } });
    }
    if (action === "remove" || action === "leave") {
      const targetId = action === "leave" ? userId : value;
      if (targetId === group.ownerId && !group.communityId) {
        if (action === "leave" && group._count.members === 1) {
          await tx.groupConversation.delete({ where: { id: groupId } });
          return null;
        }
        throw new GroupError("TRANSFER_REQUIRED", 400, "Перед выходом передайте права владельца другому участнику");
      }
      await tx.groupMember.deleteMany({ where: { groupId, userId: targetId } });
      await tx.notification.deleteMany({ where: { groupId, recipientId: targetId } });
    }
    return tx.groupConversation.findUnique({ where: { id: groupId }, select: groupFields });
  });
  if (action === "remove" || action === "leave") await notifyUser(action === "leave" ? userId : value, "group:removed", { groupId });
  await broadcast(groupId, "group:changed", { groupId });
  return result;
}

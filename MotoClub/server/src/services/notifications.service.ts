import { prisma } from "../db/client.js";
import type { Prisma } from "../generated/prisma/client.js";
import type { NotificationType } from "../generated/prisma/enums.js";
import { notifyUser } from "./realtime.js";

const select = {
  id: true,
  type: true,
  createdAt: true,
  readAt: true,
  groupId: true,
  communityId: true,
  preview: true,
  actor: { select: { id: true, displayName: true } },
} satisfies Prisma.NotificationSelect;

function serialize(notification: Prisma.NotificationGetPayload<{ select: typeof select }>) {
  const link = notification.communityId ? "/communities/" + encodeURIComponent(notification.communityId) + (notification.type === 'COMMUNITY_POST_REVIEW' ? '?posts=review#club-posts' : notification.type === 'COMMUNITY_JOIN_REQUEST' ? '#club-applications' : '') : notification.type === "GROUP_MESSAGE" && notification.groupId ? "/groups/" + encodeURIComponent(notification.groupId) : notification.type === "NEW_MESSAGE" ? "/messages/" + encodeURIComponent(notification.actor.id) : "/friends";
  return { ...notification, link };
}

export function notificationPreview(content: string) {
  return content.replace(/<[^>]*>/g, "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);
}

export function createNotification(tx: Prisma.TransactionClient, type: NotificationType, actorId: string, recipientId: string, options: { preview?: string; communityId?: string } = {}) {
  return tx.notification.create({ data: { type, actorId, recipientId, communityId: options.communityId, preview: notificationPreview(options.preview ?? "") }, select: { id: true } });
}

export async function listNotifications(recipientId: string) {
  const notifications = await prisma.notification.findMany({
    where: { recipientId, actor:{role:{not:'ADMIN'}} },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select,
  });
  return { notifications: notifications.map(serialize), unreadCount: notifications.filter((notification) => !notification.readAt).length };
}

export async function readNotification(recipientId: string, id: string) {
  const notification = await prisma.$transaction(async (tx) => {
    await tx.notification.updateMany({ where: { id, recipientId, readAt: null }, data: { readAt: new Date() } });
    return tx.notification.findFirst({ where: { id, recipientId, actor:{role:{not:'ADMIN'}} }, select });
  });
  await publishNotifications(recipientId);
  return notification && serialize(notification);
}

export async function readAllNotifications(recipientId: string) {
  await prisma.notification.updateMany({ where: { recipientId, readAt: null }, data: { readAt: new Date() } });
  await publishNotifications(recipientId);
}

/** Invoke after transaction commit so HTTP refetch sees the new notification. */
export async function publishNotifications(recipientId: string) {
  await notifyUser(recipientId, "notification", { changed: true });
}

/** Clears only the signed-in recipient's history; source messages are retained. */
export async function clearNotifications(recipientId: string) {
  await prisma.notification.deleteMany({ where: { recipientId } });
  await publishNotifications(recipientId);
}

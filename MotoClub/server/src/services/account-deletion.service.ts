import { prisma } from '../db/client.js';
import { Prisma } from '../generated/prisma/client.js';
import { verifyPassword } from '../lib/auth.js';
import { disconnectUser } from './realtime.js';
import { removeStoredMedia } from './media-storage.service.js';

export class AccountDeletionError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

/** Same UTC time next month; clamp Jan 31 to the final day of February. */
export function oneCalendarMonthLater(now: Date) {
  const result = new Date(now);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + 1);
  const end = new Date(result);
  end.setUTCMonth(end.getUTCMonth() + 1);
  end.setUTCDate(0);
  result.setUTCDate(Math.min(day, end.getUTCDate()));
  return result;
}

export async function lockAccount(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id} FOR UPDATE`;
}

export async function deletionStatus(id: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id }, select: { passwordHash: true, deletionScheduledAt: true } });
  const [clubs, groups] = await Promise.all([
    prisma.community.count({ where: { ownerId: id } }),
    prisma.groupConversation.count({ where: { ownerId: id } }),
  ]);
  return { hasPassword: Boolean(user.passwordHash), ownsSharedData: Boolean(clubs || groups), scheduledAt: user.deletionScheduledAt, proposedDeadline: oneCalendarMonthLater(new Date()) };
}

export async function requestAccountDeletion(id: string, sessionVersion: number, password: string, confirmationEmail: string, freshGoogle: boolean) {
  const scheduledAt = await prisma.$transaction(async tx => {
    await lockAccount(tx, id);
    const user = await tx.user.findUnique({ where: { id } });
    if (!user || user.sessionVersion !== sessionVersion || user.isBlocked || user.deletionScheduledAt) throw new AccountDeletionError(401, 'UNAUTHORIZED', 'Войдите в аккаунт');
    if (user.role === 'ADMIN') throw new AccountDeletionError(403, 'ADMIN_SELF_PROTECTED', 'Служебную учётную запись администратора нельзя удалить');
    if (user.passwordHash) {
      if (!password || password.length > 128 || !await verifyPassword(password, user.passwordHash)) throw new AccountDeletionError(400, 'INVALID_CREDENTIALS', 'Неверный email или пароль');
    } else if (!freshGoogle || confirmationEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
      throw new AccountDeletionError(400, 'DELETION_REAUTH_REQUIRED', 'Повторно войдите через Google и подтвердите email в течение 10 минут');
    }
    if (await tx.community.count({ where: { ownerId: id } }) || await tx.groupConversation.count({ where: { ownerId: id } })) {
      throw new AccountDeletionError(409, 'DELETION_OWNERSHIP_TRANSFER_REQUIRED', 'Сначала передайте владение клубами и групповыми чатами другому пользователю');
    }
    const now = new Date();
    const deadline = oneCalendarMonthLater(now);
    await tx.user.update({ where: { id }, data: { deletionRequestedAt: now, deletionScheduledAt: deadline, sessionVersion: { increment: 1 } } });
    await tx.passwordResetToken.deleteMany({ where: { userId: id } });
    return deadline;
  });
  disconnectUser(id, 'revoked');
  return scheduledAt;
}

/** Called only after credentials have been verified, never from session middleware. */
export async function completeFreshLogin(id: string, expectedVersion: number) {
  return prisma.$transaction(async tx => {
    await lockAccount(tx, id);
    const user = await tx.user.findUnique({ where: { id }, include: { profile: true } });
    const now = new Date();
    if (!user || user.sessionVersion !== expectedVersion || (user.deletionScheduledAt && user.deletionScheduledAt <= now)) return null;
    if (user.isBlocked) return { user, deletionCancelled: false };
    const deletionCancelled = Boolean(user.deletionScheduledAt);
    if (deletionCancelled) await tx.user.update({ where: { id }, data: { deletionRequestedAt: null, deletionScheduledAt: null } });
    return { user, deletionCancelled };
  });
}

export async function cleanupDueAccounts() {
  // Batches keep startup bounded. Concurrent workers recheck under the same row lock.
  const due = await prisma.user.findMany({ where: { deletionScheduledAt: { lte: new Date() }, role: { not: 'ADMIN' } }, select: { id: true }, orderBy: { deletionScheduledAt: 'asc' }, take: 100 });
  let deleted = 0;
  for (const { id } of due) {
    const removed = await prisma.$transaction(async tx => {
      await lockAccount(tx, id);
      const user = await tx.user.findUnique({ where: { id }, select: { deletionScheduledAt: true, role: true } });
      if (!user?.deletionScheduledAt || user.deletionScheduledAt > new Date() || user.role === 'ADMIN') return false;
      // RESTRICT constraints provide a final guard against losing shared data.
      if (await tx.community.count({ where: { ownerId: id } }) || await tx.groupConversation.count({ where: { ownerId: id } })) return false;
      // Events and avatars belong to the club after ownership was transferred.
      // Lock those clubs so a concurrent transfer cannot race the chosen owner.
      await tx.$queryRaw`SELECT c.id FROM "Community" c WHERE
        EXISTS (SELECT 1 FROM "CommunityEvent" e WHERE e."communityId" = c.id AND e."organizerId" = ${id})
        OR EXISTS (SELECT 1 FROM "MediaAsset" m WHERE m."ownerId" = ${id} AND c."avatarUrl" = '/api/media/' || m.id)
        ORDER BY c.id FOR UPDATE`;
      await tx.$executeRaw`UPDATE "CommunityEvent" e SET "organizerId" = c."ownerId" FROM "Community" c WHERE e."communityId" = c.id AND e."organizerId" = ${id}`;
      await tx.$executeRaw`UPDATE "MediaAsset" m SET "ownerId" = (SELECT c."ownerId" FROM "Community" c WHERE c."avatarUrl" = '/api/media/' || m.id ORDER BY c.id LIMIT 1)
        WHERE m."ownerId" = ${id} AND EXISTS (SELECT 1 FROM "Community" c WHERE c."avatarUrl" = '/api/media/' || m.id)`;
      await tx.$queryRaw`SELECT g.id FROM "GroupConversation" g WHERE EXISTS (SELECT 1 FROM "MediaAsset" m WHERE m."ownerId" = ${id} AND g."avatarUrl" = '/api/media/' || m.id) ORDER BY g.id FOR UPDATE`;
      await tx.$executeRaw`UPDATE "MediaAsset" m SET "ownerId" = (SELECT g."ownerId" FROM "GroupConversation" g WHERE g."avatarUrl" = '/api/media/' || m.id ORDER BY g.id LIMIT 1) WHERE m."ownerId" = ${id} AND EXISTS (SELECT 1 FROM "GroupConversation" g WHERE g."avatarUrl" = '/api/media/' || m.id)`;
      const files = await tx.mediaAsset.findMany({ where: { ownerId: id }, select: { storageName: true } });
      if (files.length) await tx.accountDeletionFile.createMany({ data: files, skipDuplicates: true });
      await tx.user.delete({ where: { id } });
      return true;
    });
    if (removed) { deleted++; disconnectUser(id, 'revoked'); }
  }
  await cleanupDeletedAccountFiles();
  return deleted;
}

async function cleanupDeletedAccountFiles() {
  const files = await prisma.accountDeletionFile.findMany({ take: 100 });
  for (const { storageName } of files) {
    try { await removeStoredMedia(storageName); }
    catch (error) { console.error('Account media cleanup failed', error); continue; }
    await prisma.accountDeletionFile.deleteMany({ where: { storageName } });
  }
}

export function startAccountDeletionCleanup() {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try { await cleanupDueAccounts(); } catch (error) { console.error('Account deletion cleanup failed', error); }
    finally { running = false; }
  };
  void run();
  const timer = setInterval(() => { void run(); }, 60_000);
  timer.unref();
  return () => clearInterval(timer);
}

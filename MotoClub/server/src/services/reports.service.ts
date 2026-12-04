import { prisma } from "../db/client.js";
import { Prisma, type ReportTargetType, type ReportStatus } from "../generated/prisma/client.js";
import { visiblePostsWhere } from './privacy.service.js';

export class ReportError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export const reportTargets = ["USER", "POST", "COMMENT", "LISTING", "COMMUNITY"] as const;
export const reportActions = ["DISMISS", "RESOLVE", "DELETE_TARGET", "BLOCK_USER"] as const;
export type ReportAction = typeof reportActions[number];

async function targetSummary(db: Prisma.TransactionClient, type: ReportTargetType, id: string, postScope?: Prisma.PostWhereInput) {
  if (type === "USER") { const row = await db.user.findFirst({ where: { id, role: { not: 'ADMIN' } }, select: { displayName: true } }); return row?.displayName; }
  if (type === "POST") { const row = await db.post.findFirst({ where: { AND: [{ id }, postScope ?? {}] }, select: { content: true } }); return row ? row.content.slice(0, 180) || 'Публикация с вложениями' : undefined; }
  if (type === "COMMENT") { const row = await db.postComment.findFirst({ where: { id, deletedAt: null, author: { role: { not: 'ADMIN' } }, post: postScope ?? {} }, select: { content: true } }); return row?.content.slice(0, 180); }
  if (type === "LISTING") { const row = await db.listing.findFirst({ where: { id, seller: { role: { not: 'ADMIN' }, isBlocked: false } }, select: { title: true } }); return row?.title; }
  const row = await db.community.findUnique({ where: { id }, select: { name: true } }); return row?.name;
}

export async function submitReport(reporterId: string, targetType: ReportTargetType, targetId: string, reason: string) {
  const postScope = targetType === 'POST' || targetType === 'COMMENT' ? await visiblePostsWhere(reporterId) : undefined;
  try {
    return await prisma.$transaction(async db => {
      const targetTitle = await targetSummary(db, targetType, targetId, postScope);
      if (!targetTitle) throw new ReportError(404, "REPORT_TARGET_NOT_FOUND", "Объект жалобы не найден");
      if (targetType === "USER" && targetId === reporterId) throw new ReportError(400, "REPORT_SELF", "Нельзя пожаловаться на себя");
      if (targetType === 'POST' || targetType === 'COMMENT') {
        const target = targetType === 'POST'
          ? await db.post.findUnique({ where: { id: targetId }, select: { authorId: true, communityId: true } })
          : await db.postComment.findUnique({ where: { id: targetId }, select: { authorId: true, post: { select: { communityId: true } } } });
        if (target?.authorId === reporterId) throw new ReportError(400, 'REPORT_SELF', 'Нельзя пожаловаться на свой контент');
        const communityId = target && ('communityId' in target ? target.communityId : target.post.communityId);
        if (communityId && (await db.communityMember.findUnique({ where: { communityId_userId: { communityId, userId: reporterId } }, select: { status: true } }))?.status === 'BANNED') throw new ReportError(403, 'FORBIDDEN', 'Вы заблокированы в сообществе');
      }
      if (await db.report.findFirst({ where: { reporterId, targetType, targetId, status: "PENDING" }, select: { id: true } })) throw new ReportError(409, "REPORT_DUPLICATE", "Ваша жалоба на этот объект уже ожидает проверки");
      return db.report.create({ data: { reporterId, targetType, targetId, targetTitle, reason } });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ReportError(409, "REPORT_DUPLICATE", "Ваша жалоба на этот объект уже ожидает проверки");
    throw error;
  }
}

export async function listReports(userId: string) {
  return prisma.report.findMany({ where: { reporterId: userId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100 });
}

async function scope(db: Prisma.TransactionClient, userId: string): Promise<Prisma.ReportWhereInput> {
  const actor=await db.user.findUnique({where:{id:userId},select:{role:true,isBlocked:true}});
  if (!actor || actor.isBlocked) throw new ReportError(403,'FORBIDDEN','Недостаточно прав');
  if(actor.role==='ADMIN')return {};
  const clubs=await db.community.findMany({where:{OR:[{ownerId:userId},{members:{some:{userId,role:'MODERATOR',status:'ACTIVE'}}}]},select:{id:true}});
  if(!clubs.length)throw new ReportError(403,'FORBIDDEN','Вы не управляете ни одним клубом');
  const ids=clubs.map(c=>c.id);
  const posts=await db.post.findMany({where:{communityId:{in:ids}},select:{id:true}});
  const comments = await db.postComment.findMany({ where: { postId: { in: posts.map(p => p.id) } }, select: { id: true } });
  return {OR:[{targetType:'COMMUNITY',targetId:{in:ids}},{targetType:'POST',targetId:{in:posts.map(p=>p.id)}},{targetType:'COMMENT',targetId:{in:comments.map(c=>c.id)}}]};
}
export async function moderationQueue(userId: string, status?: ReportStatus, options: { page?: number; pageSize?: number; q?: string; targetType?: ReportTargetType } = {}) {
  const allowed=await scope(prisma,userId);
  const pageSize = Math.min(100, Math.max(1, Math.floor(options.pageSize || 25)));
  const q = options.q?.trim().slice(0, 200);
  const where: Prisma.ReportWhereInput = { AND: [allowed, status ? { status } : {}, options.targetType ? { targetType: options.targetType } : {}, q ? { OR: [{ targetTitle: { contains: q, mode: 'insensitive' } }, { reason: { contains: q, mode: 'insensitive' } }, { reporter: { displayName: { contains: q, mode: 'insensitive' } } }] } : {}] };
  const total = await prisma.report.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(totalPages, Math.max(1, Math.floor(options.page || 1)));
  const reports = await prisma.report.findMany({ where, include: { reporter: { select: { id: true, displayName: true } }, reviewer: { select: { id: true, displayName: true } } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize });
  const comments = await prisma.postComment.findMany({ where: { id: { in: reports.filter(report => report.targetType === 'COMMENT').map(report => report.targetId) } }, select: { id: true, postId: true } });
  const postsByComment = new Map(comments.map(comment => [comment.id, comment.postId]));
  return { reports: reports.map(report => ({ ...report, ...(report.targetType === 'COMMENT' ? { targetPostId: postsByComment.get(report.targetId) } : {}) })), pagination: { page, pageSize, total, totalPages } };
}
export async function reviewReport(userId: string, id: string, action: ReportAction, note: string) {
  if (note.trim().length < 10 || note.length > 1000) throw new ReportError(400, 'INVALID_REPORT_NOTE', 'Опишите решение: от 10 до 1000 символов');
  return prisma.$transaction(async db => {
    const allowed=await scope(db,userId);
    const report = await db.report.findFirst({ where: {AND:[{id},allowed]} });
    if (!report) throw new ReportError(404, 'REPORT_NOT_FOUND', 'Жалоба не найдена или недоступна');
    const actor=await db.user.findUniqueOrThrow({where:{id:userId},select:{role:true}});
    if (action === 'BLOCK_USER') {
      if (actor.role !== 'ADMIN' || report.targetType !== 'USER') throw new ReportError(403, 'FORBIDDEN', 'Блокировка доступна администратору для жалобы на пользователя');
      const target = await db.user.findUnique({ where: { id: report.targetId }, select: { role: true } });
      if (!target || target.role === 'ADMIN' || report.targetId === userId) throw new ReportError(400, 'REPORT_ACTION_UNAVAILABLE', 'Этот аккаунт нельзя заблокировать');
    }
    if (action === 'DELETE_TARGET' && (report.targetType === 'USER'||report.targetType==='COMMUNITY'&&actor.role!=='ADMIN')) throw new ReportError(400, 'REPORT_ACTION_UNAVAILABLE', 'Удаление этого объекта недоступно');
    const changed = await db.report.updateMany({ where: { id, status: 'PENDING' }, data: { status: action === 'DISMISS' ? 'DISMISSED' : 'RESOLVED', reviewerId: userId, reviewedAt: new Date(), action, note } });
    if (!changed.count) throw new ReportError(409, 'REPORT_ALREADY_REVIEWED', 'Жалоба уже обработана');
    if (action === 'BLOCK_USER') {
      const blocked = await db.user.updateMany({ where: { id: report.targetId, role: { not: 'ADMIN' } }, data: { isBlocked: true, blockReason: note.trim(), sessionVersion: { increment: 1 } } });
      if (!blocked.count) throw new ReportError(409, 'REPORT_ACTION_UNAVAILABLE', 'Этот аккаунт нельзя заблокировать');
    }
    if (action === 'DELETE_TARGET') {
      if (report.targetType === 'POST') await db.post.deleteMany({ where: { id: report.targetId } });
      if (report.targetType === 'COMMENT') {
        // Keep the thread stable, including replies created concurrently with moderation.
        await db.postComment.updateMany({ where: { id: report.targetId, deletedAt: null }, data: { content: '', deletedAt: new Date() } });
      }
      if (report.targetType === 'LISTING') await db.listing.deleteMany({ where: { id: report.targetId } });
      if (report.targetType === 'COMMUNITY') await db.community.deleteMany({ where: { id: report.targetId } });
    }
    return db.report.findUniqueOrThrow({ where: { id } });
  });
}

import { isStoredMediaName } from './media-storage.service.js';
import { prisma } from '../db/client.js';
import { CommunityError } from './communities-complete.service.js';
import type { Prisma, UserRole } from '../generated/prisma/client.js';
export async function requireAdmin(db:Prisma.TransactionClient,userId:string){const actor=await db.user.findUnique({where:{id:userId},select:{role:true,isBlocked:true}});if(actor?.role!=='ADMIN'||actor.isBlocked)throw new CommunityError(403,'FORBIDDEN','Требуются права администратора');}
export const adminUserSelect={id:true,email:true,displayName:true,role:true,isBlocked:true,blockReason:true,createdAt:true,communityMemberships:{where:{status:"ACTIVE" as const},select:{communityId:true,role:true,community:{select:{name:true}}}}} as const;
export type AdminListOptions = { page: number; pageSize: number; search: string; filter: string };
const pagination = (options: AdminListOptions, total: number) => ({ page: options.page, pageSize: options.pageSize, total, totalPages: Math.max(1, Math.ceil(total / options.pageSize)) });
export async function listAdminUsers(options: AdminListOptions) {
  const { search, filter, page, pageSize } = options;
  const where: Prisma.UserWhereInput = {
    ...(search ? { OR: [{ id: search }, { displayName: { contains: search, mode: 'insensitive' } }, { email: { contains: search, mode: 'insensitive' } }] } : {}),
    ...(filter === 'BLOCKED' ? { isBlocked: true } : filter === 'ACTIVE' ? { isBlocked: false } : filter === 'MODERATOR' ? { communityMemberships: { some: { status: 'ACTIVE', role: 'MODERATOR' } } } : ['USER', 'ADMIN'].includes(filter) ? { role: filter as UserRole } : {}),
  };
  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({ where, select: adminUserSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
    prisma.user.count({ where }),
  ]);
  return { users, pagination: pagination(options, total) };
}
export async function listAdminContent(type: string, options: AdminListOptions) {
  const { search, filter, page, pageSize } = options;
  const range = { skip: (page - 1) * pageSize, take: pageSize, orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }] };
  const person = { select: { id: true, displayName: true } };
  if (type === 'communities') {
    const where: Prisma.CommunityWhereInput = search ? { OR: [{ id: search }, { name: { contains: search, mode: 'insensitive' } }, { city: { contains: search, mode: 'insensitive' } }, { owner: { displayName: { contains: search, mode: 'insensitive' } } }] } : {};
    const [items, total] = await prisma.$transaction([prisma.community.findMany({ where, ...range, select: { id: true, name: true, city: true, owner: person } }), prisma.community.count({ where })]);
    return { items, pagination: pagination(options, total) };
  }
  if (type === 'posts') {
    const where: Prisma.PostWhereInput = { ...(search ? { OR: [{ id: search }, { content: { contains: search, mode: 'insensitive' as const } }, { author: { displayName: { contains: search, mode: 'insensitive' as const } } }] } : {}), ...(filter === 'CLUB' ? { communityId: { not: null } } : filter === 'PERSONAL' ? { communityId: null } : {}) };
    const [posts, total] = await prisma.$transaction([prisma.post.findMany({ where, ...range, select: { id: true, content: true, author: person } }), prisma.post.count({ where })]);
    return { items: posts.map(post => ({ ...post, content: post.content.slice(0, 280) })), pagination: pagination(options, total) };
  }
  if (type === 'listings') {
    const where: Prisma.ListingWhereInput = { ...(search ? { OR: [{ id: search }, { title: { contains: search, mode: 'insensitive' as const } }, { city: { contains: search, mode: 'insensitive' as const } }, { seller: { displayName: { contains: search, mode: 'insensitive' as const } } }] } : {}), ...(['ACTIVE', 'CLOSED'].includes(filter) ? { status: filter as 'ACTIVE' | 'CLOSED' } : {}) };
    const [items, total] = await prisma.$transaction([prisma.listing.findMany({ where, ...range, select: { id: true, title: true, city: true, status: true, seller: person } }), prisma.listing.count({ where })]);
    return { items, pagination: pagination(options, total) };
  }
  throw new CommunityError(400, 'INVALID_TARGET', 'Неизвестный тип объекта');
}
export async function updateAdminUser(actorId: string, id: string, body: Record<string, unknown>) {
  return prisma.$transaction(async db => {
    await db.$queryRaw`SELECT id FROM "User" WHERE role = 'ADMIN' ORDER BY id FOR UPDATE`;
    await requireAdmin(db, actorId);
    await db.$queryRaw`SELECT id FROM "User" WHERE id = ${id} FOR UPDATE`;
    const target = await db.user.findUnique({ where: { id }, select: adminUserSelect });
    if (!target) throw new CommunityError(404, 'USER_NOT_FOUND', 'Пользователь не найден');
    const data: { role?: UserRole; isBlocked?: boolean; blockReason?: string; sessionVersion?: { increment: number } } = {};
    if (body.role !== undefined) {
      if (!['USER', 'ADMIN'].includes(String(body.role))) throw new CommunityError(400, 'INVALID_ROLE', 'Неизвестная роль');
      data.role = body.role as UserRole;
    }
    if (body.clubId !== undefined || body.clubRole !== undefined) {
      if (typeof body.clubId !== 'string' || !body.clubId || !['MEMBER', 'MODERATOR'].includes(String(body.clubRole))) throw new CommunityError(400, 'INVALID_INPUT', 'Выберите клуб и роль участника');
      if (target.isBlocked || target.role === 'ADMIN' || data.role === 'ADMIN') throw new CommunityError(409, 'INVALID_INPUT', 'Назначение доступно только активному пользовательскому аккаунту');
      // Serialize with the same club lock used by membership management.
      await db.$queryRaw`SELECT id FROM "Community" WHERE id = ${body.clubId} FOR UPDATE`;
      const club = await db.community.findUnique({ where: { id: body.clubId }, select: { ownerId: true } });
      const member = await db.communityMember.findUnique({ where: { communityId_userId: { communityId: body.clubId, userId: id } } });
      if (!club || !member || member.status !== 'ACTIVE') throw new CommunityError(409, 'CLUB_MEMBERSHIP_REQUIRED', 'Пользователь должен сначала вступить в выбранный клуб');
      if (club.ownerId === id || member.role === 'OWNER') throw new CommunityError(409, 'INVALID_INPUT', 'Владелец уже управляет клубом; его роль здесь не меняется');
      await db.communityMember.update({ where: { communityId_userId: { communityId: body.clubId, userId: id } }, data: { role: body.clubRole as 'MEMBER' | 'MODERATOR' } });
    }
    if (body.isBlocked !== undefined) {
      if (typeof body.isBlocked !== 'boolean') throw new CommunityError(400, 'INVALID_INPUT', 'Некорректное значение блокировки');
      data.isBlocked = body.isBlocked;
      data.blockReason = typeof body.blockReason === 'string' ? body.blockReason.trim() : target.blockReason;
      if (data.blockReason.length > 1000) throw new CommunityError(400, 'INVALID_INPUT', 'Причина слишком длинная');
    }
    if (id === actorId && (data.isBlocked === true || data.role && data.role !== 'ADMIN')) throw new CommunityError(409, 'ADMIN_SELF_PROTECTED', 'Нельзя заблокировать себя или снять свою роль');
    if (target.role === 'ADMIN' && !target.isBlocked && (data.isBlocked === true || data.role && data.role !== 'ADMIN') && await db.user.count({ where: { role: 'ADMIN', isBlocked: false } }) <= 1) throw new CommunityError(409, 'LAST_ADMIN', 'Нельзя отключить последнего администратора');
    if (data.role === 'ADMIN' && target.role !== 'ADMIN') {
      const [clubs, groups] = await Promise.all([db.community.count({ where: { ownerId: id } }), db.groupConversation.count({ where: { ownerId: id } })]);
      if (clubs || groups) throw new CommunityError(409, 'ADMIN_OWNERSHIP_TRANSFER_REQUIRED', 'Сначала передайте владение клубами и групповыми чатами другому пользователю');
    }
    if (data.role !== undefined && data.role !== target.role || data.isBlocked !== undefined && data.isBlocked !== target.isBlocked) data.sessionVersion = { increment: 1 };
    return db.user.update({ where: { id }, data, select: adminUserSelect });
  });
}

const previewPerson = { id: true, displayName: true } as const;
const previewMedia = { id: true, mimeType: true, originalName: true, size: true } as const;
const previewPost = { id: true, content: true, visibility: true, createdAt: true, updatedAt: true, author: { select: previewPerson }, community: { select: { id: true, name: true } }, media: { select: previewMedia } } as const;
const mediaIdsFromUrls = (urls: (string | null | undefined)[]) => urls.flatMap(url => { const match = url?.match(/^\/api\/media\/([a-zA-Z0-9-]+)$/); return match ? [match[1]] : []; });
async function profileMedia(urls: (string | null | undefined)[]) {
  return prisma.mediaAsset.findMany({ where: { id: { in: mediaIdsFromUrls(urls) } }, select: previewMedia });
}
function postPreview(post: { id: string; content: string; visibility: string; createdAt: Date; updatedAt: Date; author: { id: string; displayName: string }; community: { id: string; name: string } | null; media: { id: string; mimeType: string; originalName: string; size: number }[] }) {
  return { type: 'posts', id: post.id, title: post.community?.name ?? '', content: post.content, createdAt: post.createdAt, updatedAt: post.updatedAt, author: post.author, details: { visibility: post.visibility, communityId: post.community?.id ?? '' }, media: post.media };
}
/** An administrator-only read model. It deliberately contains no credentials or session fields. */
export async function adminTargetPreview(type: string, id: string) {
  if (type === 'users') {
    const user = await prisma.user.findUnique({ where: { id }, select: { ...adminUserSelect, profileVisibility: true, garageVisibility: true, postVisibility: true, profile: true } });
    if (!user) throw new CommunityError(404, 'NOT_FOUND', 'Объект не найден');
    return { type, id, title: user.displayName, content: user.profile?.bio ?? '', createdAt: user.createdAt, details: { email: user.email, role: user.role, status: user.isBlocked ? 'BLOCKED' : 'ACTIVE', blockReason: user.blockReason, city: user.profile?.city ?? '', ridingStyle: user.profile?.ridingStyle ?? '', profileVisibility: user.profileVisibility, garageVisibility: user.garageVisibility, postVisibility: user.postVisibility }, media: await profileMedia([user.profile?.avatarUrl, user.profile?.coverUrl]) };
  }
  if (type === 'communities') {
    const club = await prisma.community.findUnique({ where: { id }, select: { id: true, name: true, description: true, city: true, rules: true, avatarUrl: true, createdAt: true, updatedAt: true, owner: { select: previewPerson } } });
    if (!club) throw new CommunityError(404, 'NOT_FOUND', 'Объект не найден');
    return { type, id, title: club.name, content: club.description, createdAt: club.createdAt, updatedAt: club.updatedAt, author: club.owner, details: { city: club.city, rules: club.rules }, media: await profileMedia([club.avatarUrl]) };
  }
  if (type === 'posts') {
    const post = await prisma.post.findUnique({ where: { id }, select: previewPost });
    if (!post) throw new CommunityError(404, 'NOT_FOUND', 'Объект не найден');
    return postPreview(post);
  }
  if (type === 'listings') {
    const item = await prisma.listing.findUnique({ where: { id }, select: { id: true, title: true, description: true, category: true, condition: true, price: true, city: true, status: true, createdAt: true, updatedAt: true, seller: { select: previewPerson }, media: { select: previewMedia } } });
    if (!item) throw new CommunityError(404, 'NOT_FOUND', 'Объект не найден');
    return { type, id, title: item.title, content: item.description, createdAt: item.createdAt, updatedAt: item.updatedAt, author: item.seller, details: { category: item.category, condition: item.condition, price: String(item.price), city: item.city, status: item.status }, media: item.media };
  }
  if (type === 'comments') {
    const comment = await prisma.postComment.findUnique({ where: { id }, select: { id: true, content: true, createdAt: true, updatedAt: true, deletedAt: true, author: { select: previewPerson }, post: { select: previewPost }, parent: { select: { id: true, content: true, deletedAt: true, createdAt: true, author: { select: previewPerson } } } } });
    if (!comment) throw new CommunityError(404, 'NOT_FOUND', 'Объект не найден');
    return { type, id, title: '', content: comment.content, createdAt: comment.createdAt, updatedAt: comment.updatedAt, author: comment.author, details: { deletedAt: comment.deletedAt?.toISOString() ?? '' }, media: [], post: postPreview(comment.post), parent: comment.parent ? { type: 'comments', id: comment.parent.id, title: '', content: comment.parent.content, createdAt: comment.parent.createdAt, author: comment.parent.author, details: { deletedAt: comment.parent.deletedAt?.toISOString() ?? '' }, media: [] } : null };
  }
  throw new CommunityError(400, 'INVALID_TARGET', 'Неизвестный тип объекта');
}
export async function adminMedia(id: string) {
  const media = await prisma.mediaAsset.findUnique({ where: { id }, select: { storageName: true, mimeType: true, size: true } });
  if (!media || !isStoredMediaName(media.storageName) || !['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime'].includes(media.mimeType)) throw new CommunityError(404, 'NOT_FOUND', 'Файл не найден');
  return media;
}

import { prisma } from '../db/client.js';
import { Prisma, type Visibility } from '../generated/prisma/client.js';
import { visiblePostsWhere } from './privacy.service.js';
import { activeUser, ContentError, mediaSelect, isProfileAvatar } from './media.service.js';

const authorSelect = { id: true, displayName: true, profile: { select: { city: true, avatarUrl: true } } } as const;
const includePost = (viewerId?: string) => ({ author: { select: authorSelect }, community: { select: { id: true, name: true } }, media: { select: mediaSelect }, _count: { select: { comments: true, reactions: true } }, reactions: { where: { userId: viewerId ?? '' }, select: { kind: true } }, savedBy: { where: { userId: viewerId ?? '' }, select: { userId: true } } } as const);
function serialize(post: Awaited<ReturnType<typeof getPost>>) { return post; }
export async function getPost(id: string, viewerId?: string) {
  const post = await prisma.post.findFirst({ where: { AND: [{ id }, await visiblePostsWhere(viewerId)] }, include: includePost(viewerId) });
  if (!post) throw new ContentError(404, 'NOT_FOUND', 'Публикация не найдена');
  const { reactions, savedBy, ...data } = post;
  return { ...data, myReaction: reactions[0]?.kind ?? null, isSaved: savedBy.length > 0, canModerate: viewerId ? await canModeratePost(viewerId, data) : false };
}
export async function listPosts(viewerId: string | undefined, query: Record<string, unknown>) {
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 200) : '';
  const page = Math.min(10000, Math.max(1, Math.floor(Number(query.page) || 1)));
  const take = Math.min(50, Math.max(1, Math.floor(Number(query.limit) || 20)));
  const filters: Prisma.PostWhereInput[] = [await visiblePostsWhere(viewerId)];
  if (typeof query.communityId === 'string') filters.push({ communityId: query.communityId });
  if (typeof query.authorId === 'string') filters.push({ authorId: query.authorId });
  if (search) filters.push({ OR: [{ content: { contains: search, mode: 'insensitive' } }, { author: { displayName: { contains: search, mode: 'insensitive' } } }, { community: { name: { contains: search, mode: 'insensitive' } } }] });
  if (query.following === '1') {
    if (!viewerId) throw new ContentError(401, 'UNAUTHORIZED', 'Войдите в аккаунт');
    filters.push({ author: { followers: { some: { followerId: viewerId } } } });
  }
  if (query.saved === '1') {
    if (!viewerId) throw new ContentError(401, 'UNAUTHORIZED', 'Войдите в аккаунт');
    filters.push({ savedBy: { some: { userId: viewerId } } });
  }
  const rows = await prisma.post.findMany({ where: { AND: filters }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: Math.min((page - 1) * take, 100000), take: take + 1, include: includePost(viewerId) });
  return { posts: await Promise.all(rows.slice(0, take).map(async ({ reactions, savedBy, ...post }) => ({ ...post, myReaction: reactions[0]?.kind ?? null, isSaved: savedBy.length > 0, canModerate: viewerId ? await canModeratePost(viewerId, post) : false }))), hasMore: rows.length > take, page };
}
export async function canModeratePost(userId: string, post: { authorId: string; communityId: string | null }) {
  if (post.authorId === userId) return true;
  if ((await prisma.user.findUnique({ where: { id: userId }, select: { role: true } }))?.role === 'ADMIN') return true;
  if (!post.communityId) return false;
  const community = await prisma.community.findUnique({ where: { id: post.communityId }, select: { ownerId: true } });
  if (community?.ownerId === userId) return true;
  const member = await prisma.communityMember.findUnique({ where: { communityId_userId: { communityId: post.communityId, userId } } });
  return member?.status === 'ACTIVE' && ['OWNER', 'MODERATOR'].includes(member.role);
}
async function communityPosting(userId: string, communityId: string) {
  const community = await prisma.community.findUnique({ where: { id: communityId }, select: { ownerId: true } });
  if (!community) throw new ContentError(404, 'NOT_FOUND', 'Сообщество не найдено');
  const member = await prisma.communityMember.findUnique({ where: { communityId_userId: { communityId, userId } } });
  if (member?.status === 'BANNED' || (community.ownerId !== userId && member?.status !== 'ACTIVE')) throw new ContentError(403, 'FORBIDDEN', 'Публикация доступна участникам сообщества');
}
function input(body: Record<string, unknown>, fallbackVisibility: Visibility) {
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  const visibility = body.visibility ?? fallbackVisibility;
  const ids = body.mediaIds ?? [];
  if (content.length > 10000 || !['PUBLIC', 'FRIENDS', 'PRIVATE'].includes(String(visibility)) || !Array.isArray(ids) || ids.length > 8 || ids.some(id => typeof id !== 'string') || new Set(ids).size !== ids.length || (!content && !ids.length)) throw new ContentError(400, 'INVALID_POST', 'Введите текст до 10000 символов или прикрепите до 8 файлов');
  return { content, visibility: visibility as Visibility, ids: ids as string[] };
}
export async function savePost(userId: string, body: Record<string, unknown>, id?: string) {
  await activeUser(userId);
  const existing = id ? await prisma.post.findUnique({ where: { id } }) : null;
  if (id && (!existing || existing.authorId !== userId)) throw new ContentError(404, 'NOT_FOUND', 'Публикация не найдена');
  const communityId = existing?.communityId ?? (typeof body.communityId === 'string' ? body.communityId : null);
  if (communityId) await communityPosting(userId, communityId);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { postVisibility: true } });
  const data = input({ ...body, content: body.content ?? existing?.content, mediaIds: body.mediaIds ?? (existing ? (await prisma.mediaAsset.findMany({ where: { postId: id }, select: { id: true } })).map(row => row.id) : []) }, existing?.visibility ?? user.postVisibility);
  if ((await Promise.all(data.ids.map(isProfileAvatar))).some(Boolean)) throw new ContentError(400, 'INVALID_MEDIA', 'Фото профиля нельзя прикрепить к публикации');
  const postId = await prisma.$transaction(async tx => {
    if (data.ids.length) {
      const owned = await tx.mediaAsset.count({ where: { id: { in: data.ids }, ownerId: userId, motorcycleId: null, listingId: null, OR: [{ postId: null }, ...(id ? [{ postId: id }] : [])] } });
      if (owned !== data.ids.length) throw new ContentError(403, 'FORBIDDEN', 'Недопустимые вложения');
    }
    const post = existing ? await tx.post.update({ where: { id: existing.id }, data: { content: data.content, visibility: data.visibility } }) : await tx.post.create({ data: { authorId: userId, communityId, content: data.content, visibility: data.visibility } });
    await tx.mediaAsset.updateMany({ where: { postId: post.id, id: { notIn: data.ids } }, data: { postId: null } });
    if (data.ids.length) {
      const claimed = await tx.mediaAsset.updateMany({ where: { id: { in: data.ids }, ownerId: userId, motorcycleId: null, listingId: null, OR: [{ postId: null }, { postId: post.id }] }, data: { postId: post.id } });
      if (claimed.count !== data.ids.length) throw new ContentError(409, 'INVALID_MEDIA', 'Файл уже прикреплён');
    }
    return post.id;
  });
  return serialize(await getPost(postId, userId));
}
export async function deletePost(userId: string, id: string) {
  await activeUser(userId);
  const post = await prisma.post.findUnique({ where: { id } });
  if (!post || !await canModeratePost(userId, post)) throw new ContentError(403, 'FORBIDDEN', 'Недостаточно прав');
  // Detach assets so their owner can explicitly remove or reuse them; protected orphan access remains owner-only.
  await prisma.$transaction([prisma.mediaAsset.updateMany({ where: { postId: id }, data: { postId: null } }), prisma.post.delete({ where: { id } })]);
}
export async function reactPost(userId: string, id: string, kind: unknown) {
  await activeUser(userId); await getPost(id, userId);
  if (kind === null) await prisma.postReaction.deleteMany({ where: { postId: id, userId } });
  else {
    if (!['LIKE', 'LOVE', 'FIRE'].includes(String(kind))) throw new ContentError(400, 'INVALID_REACTION', 'Выберите реакцию');
    await prisma.postReaction.upsert({ where: { postId_userId: { postId: id, userId } }, create: { postId: id, userId, kind: String(kind) }, update: { kind: String(kind) } });
  }
  return getPost(id, userId);
}
export async function saveBookmark(userId: string, id: string, saved: boolean) {
  await activeUser(userId); await getPost(id, userId);
  if (saved) await prisma.savedPost.upsert({ where: { postId_userId: { postId: id, userId } }, create: { postId: id, userId }, update: {} });
  else await prisma.savedPost.deleteMany({ where: { postId: id, userId } });
}
export async function listComments(id: string, viewerId: string | undefined, page = 1) {
  await getPost(id, viewerId);
  page = Math.min(10000, Math.max(1, Math.floor(page) || 1));
  const rows = await prisma.postComment.findMany({ where: { postId: id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], skip: (page - 1) * 30, take: 31, include: { author: { select: authorSelect } } });
  return { comments: rows.slice(0, 30), hasMore: rows.length > 30 };
}
export async function changeComment(userId: string, postId: string, content: unknown, commentId?: string, remove = false) {
  await activeUser(userId);
  const post = await getPost(postId, userId);
  const existing = commentId ? await prisma.postComment.findFirst({ where: { id: commentId, postId } }) : null;
  if (commentId && (!existing || (existing.authorId !== userId && !(remove && await canModeratePost(userId, post))))) throw new ContentError(403, 'FORBIDDEN', 'Недостаточно прав');
  if (remove && existing) { await prisma.postComment.delete({ where: { id: existing.id } }); return null; }
  const text = typeof content === 'string' ? content.trim() : '';
  if (!text || text.length > 2000) throw new ContentError(400, 'INVALID_COMMENT', 'Комментарий от 1 до 2000 символов');
  if (post.communityId) await communityPosting(userId, post.communityId);
  return existing ? prisma.postComment.update({ where: { id: existing.id }, data: { content: text }, include: { author: { select: authorSelect } } }) : prisma.postComment.create({ data: { postId, authorId: userId, content: text }, include: { author: { select: authorSelect } } });
}

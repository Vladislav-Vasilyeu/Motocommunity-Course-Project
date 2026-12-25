import { canEditPostAt, postEditUntil } from '../lib/post-edit-policy.js';
import { prisma } from '../db/client.js';
import { Prisma, type Visibility } from '../generated/prisma/client.js';
import { visiblePostsWhere } from './privacy.service.js';
import { activeUser, ContentError, mediaSelect, lockMedia, isReservedMedia } from './media.service.js';
import { createNotification, publishNotifications } from './notifications.service.js';

const authorSelect = { id: true, displayName: true, profile: { select: { city: true, avatarUrl: true } } } as const;
const includePost = (viewerId?: string) => ({ author: { select: authorSelect }, community: { select: { id: true, name: true } }, media: { select: mediaSelect }, _count: { select: { comments: { where: { deletedAt: null, author: { role: { not: 'ADMIN' } } } }, reactions: true } }, reactions: { where: { userId: viewerId ?? '' }, select: { kind: true } }, savedBy: { where: { userId: viewerId ?? '' }, select: { userId: true } } } as const);
type PostReactionKind = 'LIKE' | 'DISLIKE';
type ReactionCounts = { likes: number; dislikes: number };
type PostWithRelations = Prisma.PostGetPayload<{ include: ReturnType<typeof includePost> }>;

function normalizeReaction(kind: string | undefined): PostReactionKind | null {
  if (kind === 'DISLIKE') return 'DISLIKE';
  // Keep reads compatible with positive reactions written before the data migration.
  if (kind === 'LIKE' || kind === 'LOVE' || kind === 'FIRE') return 'LIKE';
  return null;
}

async function reactionCountsForPosts(postIds: string[]) {
  const counts = new Map<string, ReactionCounts>();
  if (!postIds.length) return counts;
  const groups = await prisma.postReaction.groupBy({
    by: ['postId', 'kind'],
    where: { postId: { in: postIds } },
    _count: { _all: true },
  });
  for (const group of groups) {
    const reaction = normalizeReaction(group.kind);
    if (!reaction) continue;
    const total = counts.get(group.postId) ?? { likes: 0, dislikes: 0 };
    if (reaction === 'LIKE') total.likes += group._count._all;
    else total.dislikes += group._count._all;
    counts.set(group.postId, total);
  }
  return counts;
}

async function serializePost(post: PostWithRelations, counts: Map<string, ReactionCounts>, viewerId?: string) {
  const { reactions, savedBy, ...data } = post;
  const canModerate = viewerId ? await canModeratePost(viewerId, data) : false;
  const canReview = viewerId && data.communityId ? await canReviewCommunityPosts(viewerId, data.communityId) : false;
  const now = new Date();
  const canEdit = viewerId === post.authorId && canEditPostAt(post.createdAt, now);
  return {
    ...data,
    editUntil: postEditUntil(post.createdAt).toISOString(),
    canEdit,
    editObservedAt: now.toISOString(),
    editRemainingMs: canEdit ? Math.max(0, postEditUntil(post.createdAt).getTime() - now.getTime()) : 0,
    myReaction: normalizeReaction(reactions[0]?.kind),
    reactionCounts: counts.get(post.id) ?? { likes: 0, dislikes: 0 },
    isSaved: savedBy.length > 0,
    canModerate,
    canReview,
  };
}
export async function getPost(id: string, viewerId?: string) {
  const post = await prisma.post.findFirst({ where: { AND: [{ id }, await visiblePostsWhere(viewerId)] }, include: includePost(viewerId) });
  if (!post) throw new ContentError(404, 'NOT_FOUND', 'Публикация не найдена');
  return serializePost(post, await reactionCountsForPosts([post.id]), viewerId);
}
export async function listPosts(viewerId: string | undefined, query: Record<string, unknown>) {
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 200) : '';
  const page = Math.min(10000, Math.max(1, Math.floor(Number(query.page) || 1)));
  const take = Math.min(50, Math.max(1, Math.floor(Number(query.limit) || 20)));
  const filters: Prisma.PostWhereInput[] = [await visiblePostsWhere(viewerId)];
  if (typeof query.communityId === 'string' && query.communityId) {
    filters.push({ communityId: query.communityId });
    if (query.review === '1') {
      if (!viewerId || !await canReviewCommunityPosts(viewerId, query.communityId)) throw new ContentError(403, 'FORBIDDEN', 'Недостаточно прав');
      filters.push({ moderationStatus: 'PENDING' });
    } else if (query.submissions === '1') {
      if (!viewerId) throw new ContentError(401, 'UNAUTHORIZED', 'Войдите в аккаунт');
      filters.push({ authorId: viewerId });
    } else filters.push({ moderationStatus: 'APPROVED' });
  } else {
    // Club publications live only in their club, including pending author submissions.
    filters.push({ communityId: null, moderationStatus: 'APPROVED' });
  }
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
  const posts = rows.slice(0, take);
  const counts = await reactionCountsForPosts(posts.map(post => post.id));
  return { posts: await Promise.all(posts.map(post => serializePost(post, counts, viewerId))), hasMore: rows.length > take, page };
}
export async function canReviewCommunityPosts(userId: string, communityId: string) {
  const actor = await prisma.user.findUnique({ where: { id: userId }, select: { isBlocked: true, role: true } });
  if (!actor || actor.isBlocked || actor.role === 'ADMIN') return false;
  const community = await prisma.community.findUnique({ where: { id: communityId }, select: { ownerId: true } });
  if (community?.ownerId === userId) return true;
  const member = await prisma.communityMember.findUnique({ where: { communityId_userId: { communityId, userId } }, select: { status: true, role: true } });
  return member?.status === 'ACTIVE' && (member.role === 'OWNER' || member.role === 'MODERATOR');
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
async function communityPosting(userId: string, communityId: string, db: Prisma.TransactionClient = prisma) {
  const community = await db.community.findUnique({ where: { id: communityId }, select: { ownerId: true } });
  if (!community) throw new ContentError(404, 'NOT_FOUND', 'Сообщество не найдено');
  const member = await db.communityMember.findUnique({ where: { communityId_userId: { communityId, userId } } });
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
  if (body.communityId !== undefined && body.communityId !== null && (typeof body.communityId !== 'string' || !body.communityId.trim() || body.communityId.length > 200)) throw new ContentError(400, 'INVALID_POST', 'Укажите корректный клуб');
  const existing = id ? await prisma.post.findUnique({ where: { id } }) : null;
  if (id && (!existing || existing.authorId !== userId)) throw new ContentError(404, 'NOT_FOUND', 'Публикация не найдена');
  if (existing && !canEditPostAt(existing.createdAt)) throw new ContentError(409, 'POST_EDIT_EXPIRED', 'Редактирование доступно в течение 24 часов после создания публикации. Вы можете удалить её.');
  if (existing && body.communityId !== undefined && body.communityId !== existing.communityId) throw new ContentError(400, 'INVALID_POST', 'Нельзя переместить опубликованную запись в другой раздел');
  const communityId = existing ? existing.communityId : (typeof body.communityId === 'string' ? body.communityId : null);
  if (communityId) await communityPosting(userId, communityId);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { postVisibility: true } });
  const data = input({ ...body, ...(communityId ? { visibility: 'PUBLIC' } : {}), content: body.content ?? existing?.content, mediaIds: body.mediaIds ?? (existing ? (await prisma.mediaAsset.findMany({ where: { postId: id }, select: { id: true } })).map(row => row.id) : []) }, existing?.visibility ?? user.postVisibility);
  let reviewRecipients: string[] = [];
  const postId = await prisma.$transaction(async tx => {
    if (communityId) {
      await tx.$queryRaw`SELECT id FROM "Community" WHERE id = ${communityId} FOR UPDATE`;
      await communityPosting(userId, communityId, tx);
    }
    const attached = existing ? await tx.mediaAsset.findMany({ where: { postId: existing.id }, select: { id: true } }) : [];
    await lockMedia(tx, [...data.ids, ...attached.map(asset => asset.id)]);
    if ((await Promise.all(data.ids.map(mediaId => isReservedMedia(tx, mediaId)))).some(Boolean)) throw new ContentError(400, 'INVALID_MEDIA', 'Фото профиля нельзя прикрепить к публикации');
    if (data.ids.length) {
      const owned = await tx.mediaAsset.count({ where: { id: { in: data.ids }, ownerId: userId, motorcycleId: null, listingId: null, OR: [{ postId: null }, ...(id ? [{ postId: id }] : [])] } });
      if (owned !== data.ids.length) throw new ContentError(403, 'FORBIDDEN', 'Недопустимые вложения');
    }
    let post: { id: string };
    if (existing) {
      // Acquire the row before evaluating the deadline: waiting on another edit must not extend it.
      await tx.$queryRaw`SELECT id FROM "Post" WHERE id = ${existing.id} FOR UPDATE`;
      const changed = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
        UPDATE "Post" SET content = ${data.content}, visibility = ${data.visibility}::"Visibility",
          "updatedAt" = clock_timestamp()
          ${communityId ? Prisma.sql`, "moderationStatus" = 'PENDING', "moderationNote" = '', "moderatedAt" = NULL` : Prisma.empty}
        WHERE id = ${existing.id} AND "authorId" = ${userId}
          AND "createdAt" <= clock_timestamp()
          AND "createdAt" > clock_timestamp() - interval '24 hours'
        RETURNING id
      `);
      if (!changed.length) throw new ContentError(409, 'POST_EDIT_EXPIRED', 'Редактирование доступно в течение 24 часов после создания публикации. Вы можете удалить её.');
      post = changed[0]!;
    } else {
      post = await tx.post.create({ data: { authorId: userId, communityId, content: data.content, visibility: data.visibility, moderationStatus: communityId ? 'PENDING' : 'APPROVED' } });
    }
    await tx.mediaAsset.updateMany({ where: { postId: post.id, id: { notIn: data.ids } }, data: { postId: null } });
    if (data.ids.length) {
      const claimed = await tx.mediaAsset.updateMany({ where: { id: { in: data.ids }, ownerId: userId, motorcycleId: null, listingId: null, OR: [{ postId: null }, { postId: post.id }] }, data: { postId: post.id } });
      if (claimed.count !== data.ids.length) throw new ContentError(409, 'INVALID_MEDIA', 'Файл уже прикреплён');
    }
    if (communityId) {
      const community = await tx.community.findUniqueOrThrow({ where: { id: communityId }, select: { name: true, ownerId: true, members: { where: { status: 'ACTIVE', role: 'MODERATOR' }, select: { userId: true } } } });
      const candidates = [...new Set([community.ownerId, ...community.members.map(member => member.userId)])];
      const recipients = await tx.user.findMany({ where: { id: { in: candidates, not: userId }, isBlocked: false, role: { not: 'ADMIN' } }, select: { id: true } });
      reviewRecipients = recipients.map(recipient => recipient.id);
      await Promise.all(reviewRecipients.map(recipientId => createNotification(tx, 'COMMUNITY_POST_REVIEW', userId, recipientId, { communityId, preview: `${community.name}: ${data.content || '📷'}` })));
    }
    return post.id;
  });
  await Promise.all(reviewRecipients.map(publishNotifications));
  return getPost(postId, userId);
}
export async function deletePost(userId: string, id: string) {
  await activeUser(userId);
  const post = await prisma.post.findUnique({ where: { id } });
  if (!post || !await canModeratePost(userId, post)) throw new ContentError(403, 'FORBIDDEN', 'Недостаточно прав');
  // Detach assets so their owner can explicitly remove or reuse them; protected orphan access remains owner-only.
  await prisma.$transaction([prisma.mediaAsset.updateMany({ where: { postId: id }, data: { postId: null } }), prisma.post.delete({ where: { id } })]);
}
export async function reactPost(userId: string, id: string, kind: unknown) {
  await activeUser(userId); const post = await getPost(id, userId);
  if (post.moderationStatus !== 'APPROVED') throw new ContentError(409, 'POST_NOT_APPROVED', 'Публикация ещё не одобрена');
  if (kind === null) await prisma.postReaction.deleteMany({ where: { postId: id, userId } });
  else {
    if (kind !== 'LIKE' && kind !== 'DISLIKE') throw new ContentError(400, 'INVALID_REACTION', 'Выберите реакцию');
    await prisma.postReaction.upsert({ where: { postId_userId: { postId: id, userId } }, create: { postId: id, userId, kind }, update: { kind } });
  }
  return getPost(id, userId);
}
export async function saveBookmark(userId: string, id: string, saved: boolean) {
  await activeUser(userId); const post = await getPost(id, userId);
  if (post.moderationStatus !== 'APPROVED') throw new ContentError(409, 'POST_NOT_APPROVED', 'Публикация ещё не одобрена');
  if (saved) await prisma.savedPost.upsert({ where: { postId_userId: { postId: id, userId } }, create: { postId: id, userId }, update: {} });
  else await prisma.savedPost.deleteMany({ where: { postId: id, userId } });
}
export async function listComments(id: string, viewerId: string | undefined, page = 1) {
  await getPost(id, viewerId);
  page = Math.min(10000, Math.max(1, Math.floor(page) || 1));
  const rows = await prisma.postComment.findMany({ where: { postId: id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], skip: (page - 1) * 30, take: 31, include: { author: { select: { ...authorSelect, role: true } } } });
  const comments = rows.slice(0, 30).map(row => {
    const { role, ...author } = row.author;
    if (role === 'ADMIN') return { ...row, content: '', deletedAt: row.deletedAt ?? row.createdAt, authorId: '', author: { id: '', displayName: 'Служебная учётная запись', profile: null } };
    return { ...row, author };
  });
  return { comments, hasMore: rows.length > 30 };
}
export async function changeComment(userId: string, postId: string, content: unknown, commentId?: string, remove = false, parentId?: unknown) {
  await activeUser(userId);
  const post = await getPost(postId, userId);
  // Reading a post grants discussion access; club membership is only required to publish posts.
  if (!remove && post.communityId) {
    const membership = await prisma.communityMember.findUnique({ where: { communityId_userId: { communityId: post.communityId, userId } }, select: { status: true } });
    if (membership?.status === 'BANNED') throw new ContentError(403, 'FORBIDDEN', 'Вы заблокированы в сообществе');
  }
  if (parentId !== undefined && parentId !== null && (typeof parentId !== 'string' || !parentId)) throw new ContentError(400, 'INVALID_COMMENT', 'Некорректный родительский комментарий');
  const text = typeof content === 'string' ? content.trim() : '';
  if (!remove && (!text || text.length > 2000)) throw new ContentError(400, 'INVALID_COMMENT', 'Комментарий от 1 до 2000 символов');
  if (post.moderationStatus !== 'APPROVED') throw new ContentError(409, 'POST_NOT_APPROVED', 'Публикация ещё не одобрена');
  for (let attempt = 0; ; attempt++) {
    try { return await prisma.$transaction(async tx => {
    const existing = commentId ? await tx.postComment.findFirst({ where: { id: commentId, postId } }) : null;
    if (commentId && (!existing || existing.deletedAt || existing.authorId !== userId)) throw new ContentError(403, 'FORBIDDEN', 'Недостаточно прав');
    if (remove && existing) {
      const replies = await tx.postComment.count({ where: { parentId: existing.id } });
      if (replies) await tx.postComment.update({ where: { id: existing.id }, data: { content: '', deletedAt: new Date() } });
      else await tx.postComment.delete({ where: { id: existing.id } });
      return null;
    }
    if (!existing && typeof parentId === 'string') {
      let ancestorId: string | null = parentId;
      let depth = 0;
      while (ancestorId) {
        const ancestor: { parentId: string | null; deletedAt: Date | null } | null = await tx.postComment.findFirst({ where: { id: ancestorId, postId, ...(depth === 0 ? { author: { role: { not: 'ADMIN' as const } } } : {}) }, select: { parentId: true, deletedAt: true } });
        if (!ancestor || (depth === 0 && ancestor.deletedAt)) throw new ContentError(400, 'INVALID_COMMENT', 'Комментарий для ответа недоступен');
        if (++depth > 10) throw new ContentError(400, 'INVALID_COMMENT', 'Достигнута максимальная глубина ответов');
        ancestorId = ancestor.parentId;
      }
    }
    return existing
      ? tx.postComment.update({ where: { id: existing.id }, data: { content: text }, include: { author: { select: authorSelect } } })
      : tx.postComment.create({ data: { postId, authorId: userId, content: text, parentId: typeof parentId === 'string' ? parentId : null }, include: { author: { select: authorSelect } } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        if (attempt < 2) continue;
        throw new ContentError(409, 'COMMENT_CONFLICT', 'Комментарии изменились. Повторите действие');
      }
      throw error;
    }
  }
}

export async function reviewPost(userId: string, id: string, body: Record<string, unknown>) {
  await activeUser(userId);
  const action = body.action;
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if ((action !== 'APPROVE' && action !== 'REJECT') || note.length > 1000 || (action === 'REJECT' && note.length < 3)) throw new ContentError(400, 'INVALID_MODERATION', 'Укажите причину отклонения от 3 до 1000 символов');
  const version = typeof body.updatedAt === 'string' ? new Date(body.updatedAt) : null;
  if (!version || !Number.isFinite(version.getTime())) throw new ContentError(400, 'INVALID_MODERATION', 'Обновите публикацию перед рассмотрением');
  const post = await prisma.post.findUnique({ where: { id }, select: { communityId: true, updatedAt: true } });
  if (post && post.updatedAt.getTime() !== version.getTime()) throw new ContentError(409, 'POST_NOT_PENDING', 'Публикация уже рассмотрена или изменена');
  if (!post?.communityId || !await canReviewCommunityPosts(userId, post.communityId)) throw new ContentError(403, 'FORBIDDEN', 'Недостаточно прав');
  // Recheck the membership while holding the same club lock as member role changes.
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Community" WHERE id = ${post.communityId} FOR UPDATE`;
    const community = await tx.community.findUnique({ where: { id: post.communityId! }, select: { ownerId: true } });
    const member = await tx.communityMember.findUnique({ where: { communityId_userId: { communityId: post.communityId!, userId } }, select: { status: true, role: true } });
    if (community?.ownerId !== userId && !(member?.status === 'ACTIVE' && ['OWNER', 'MODERATOR'].includes(member.role))) throw new ContentError(403, 'FORBIDDEN', 'Недостаточно прав');
    const result = await tx.post.updateMany({ where: { id, communityId: post.communityId, moderationStatus: 'PENDING', updatedAt: post.updatedAt }, data: { moderationStatus: action === 'APPROVE' ? 'APPROVED' : 'REJECTED', moderationNote: note, moderatedAt: new Date() } });
    if (!result.count) throw new ContentError(409, 'POST_NOT_PENDING', 'Публикация уже рассмотрена или изменена');
  });
  // The reviewer may lose visibility after approving/rejecting a private submission.
  // Return the reviewed version under the permission already checked above.
  const reviewed = await prisma.post.findUnique({ where: { id }, include: includePost(userId) });
  if (!reviewed) throw new ContentError(404, 'NOT_FOUND', 'Публикация не найдена');
  return serializePost(reviewed, await reactionCountsForPosts([id]), userId);
}

import { relationship, removeFriend, setFollowing, withdrawFriendRequest, publishConnections } from '../services/friend-requests.service.js';
import { validPassword, passwordRequirements } from '../lib/password-policy.js';
import { Router } from 'express';
import { prisma } from '../db/client.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { canViewResource, friendIds, visiblePostsWhere } from '../services/privacy.service.js';
import { cookieValue, createSessionToken, hasFreshGoogleAuthentication, hashPassword, readSessionToken, sessionCookieOptions, verifyPassword } from '../lib/auth.js';
import { Prisma } from '../generated/prisma/client.js';

export const accountCompleteRouter = Router();
const preferences = { profileVisibility: true, garageVisibility: true, postVisibility: true, directPolicy: true, groupPolicy: true } as const;
const summary = { id: true, displayName: true, profileVisibility: true, profile: true } as const;
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const fail = (response: any, status: number, code: string, message: string) => response.status(status).json({ error: { code, message } });

accountCompleteRouter.get('/api/profile/preferences', requireAuth, async (req, res) => {
  res.json({ preferences: await prisma.user.findUniqueOrThrow({ where: { id: req.userId }, select: preferences }) });
});
accountCompleteRouter.patch('/api/profile/preferences', requireAuth, async (req, res) => {
  const data: Record<string, any> = {};
  for (const field of Object.keys(preferences)) {
    if (req.body?.[field] === undefined) continue;
    const allowed = field.endsWith('Visibility') ? ['PUBLIC', 'FRIENDS', 'PRIVATE'] : ['EVERYONE', 'FRIENDS', 'NOBODY'];
    if (!allowed.includes(req.body[field])) { fail(res, 400, 'INVALID_PREFERENCES', 'Проверьте настройки приватности'); return; }
    data[field] = req.body[field];
  }
  res.json({ preferences: await prisma.user.update({ where: { id: req.userId }, data, select: preferences }) });
});
accountCompleteRouter.post('/api/profile/password', requireAuth, async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
  if (!user.passwordHash && !hasFreshGoogleAuthentication(readSessionToken(cookieValue(req.headers.cookie, 'motoclub_session') ?? ''))) {
    fail(res, 403, 'ACCOUNT_REAUTH_REQUIRED', 'Для установки первого пароля повторно войдите через Google и вернитесь в настройки в течение 10 минут'); return;
  }
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!validPassword(password)) { fail(res, 400, 'WEAK_PASSWORD', passwordRequirements); return; }
  if (user.passwordHash && !await verifyPassword(String(req.body?.currentPassword ?? ''), user.passwordHash)) { fail(res, 400, 'INVALID_CREDENTIALS', 'Неверный email или пароль'); return; }
  if (user.passwordHash && await verifyPassword(password, user.passwordHash)) { fail(res, 400, 'PASSWORD_REUSED', 'Новый пароль должен отличаться от текущего'); return; }
  const passwordHash = await hashPassword(password);
  const updated = await prisma.$transaction(async tx => {
    const changed = await tx.user.updateMany({ where: { id: user.id, sessionVersion: user.sessionVersion, isBlocked: false }, data: { passwordHash, sessionVersion: { increment: 1 } } });
    if (changed.count !== 1) return false;
    await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    return true;
  });
  if (!updated) { fail(res, 401, 'UNAUTHORIZED', 'Войдите в аккаунт'); return; }
  res.cookie('motoclub_session', createSessionToken(user.id, user.role, user.sessionVersion + 1), sessionCookieOptions());
  res.status(204).end();
});
accountCompleteRouter.patch('/api/profile/email', requireAuth, async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
  if (!user.passwordHash || !await verifyPassword(String(req.body?.password ?? ''), user.passwordHash)) { fail(res, 400, 'INVALID_CREDENTIALS', 'Сначала подтвердите текущий пароль'); return; }
  const email = text(req.body?.email).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) { fail(res, 400, 'INVALID_EMAIL', 'Укажите корректный адрес электронной почты'); return; }
  try { const updated = await prisma.$transaction(async tx => {
    const changed = await tx.user.updateMany({ where: { id: user.id, sessionVersion: user.sessionVersion, isBlocked: false }, data: { email } });
    if (changed.count !== 1) return null;
    await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    return tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { id: true, email: true, displayName: true, role: true, profile: true } });
  });
    if (!updated) { fail(res, 401, 'UNAUTHORIZED', 'Войдите в аккаунт'); return; }
    res.json({ user: updated });
  }
  catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') { fail(res, 409, 'EMAIL_IN_USE', 'Этот адрес уже зарегистрирован'); return; } throw error; }
});

accountCompleteRouter.get('/api/users', optionalAuth, async (req, res) => {
  const query = text(req.query.search ?? req.query.q).slice(0, 120);
  const ids = req.userId ? await friendIds(req.userId) : [];
  const users = await prisma.user.findMany({ where: { isBlocked: false, role: { not: 'ADMIN' }, AND: [
    { OR: [{ profileVisibility: 'PUBLIC' }, ...(req.userId ? [{ id: req.userId }, { profileVisibility: 'FRIENDS' as const, id: { in: ids } }] : [])] },
    ...(query ? [{ OR: [{ displayName: { contains: query, mode: 'insensitive' as const } }, { profile: { is: { city: { contains: query, mode: 'insensitive' as const } } } }] }] : []),
  ] }, select: { id: true, displayName: true, profile: true }, orderBy: [{ displayName: 'asc' }, { id: 'asc' }], take: 100 });
  const following = req.userId ? await prisma.follow.findMany({ where: { followerId: req.userId }, select: { followedId: true } }) : [];
  res.json({ users: users.map(user => ({ ...user, isFollowing: following.some(link => link.followedId === user.id) })) });
});

accountCompleteRouter.get('/api/users/:id', optionalAuth, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: String(req.params.id), role: { not: 'ADMIN' } }, select: { ...summary, garageVisibility: true, isBlocked: true, createdAt: true, _count: { select: { posts: true, followers: true, following: true } } } });
  if (!user || user.isBlocked) { fail(res, 404, 'NOT_FOUND', 'Профиль не найден'); return; }
  if (!await canViewResource(user.id, req.userId, user.profileVisibility)) { fail(res, 403, 'PROFILE_PRIVATE', 'Этот профиль закрыт настройками приватности'); return; }
  const garageVisible = await canViewResource(user.id, req.userId, user.garageVisibility);
  const motorcycles = garageVisible
    ? await prisma.motorcycle.findMany({ where: { ownerId: user.id }, include: { media: { select: { id: true, mimeType: true, originalName: true } } } }) : [];
  const { isBlocked, ...safe } = user;
  const state = await relationship(req.userId, user.id);
  res.json({ user: { ...safe, garageHidden: !garageVisible, motorcycles: motorcycles.map(bike => ({ ...bike, media: bike.media.map(asset => ({ ...asset, url: `/api/media/${asset.id}` })) })) }, isFollowing: state.isFollowing, relationship: state });
});

accountCompleteRouter.get('/api/connections', requireAuth, async (req, res) => {
  const id = req.userId!;
  const ids = await friendIds(id);
  const [friends, incoming, outgoing, following, followers, followerRequests] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids }, isBlocked: false, role: { not: 'ADMIN' } }, select: summary }),
    prisma.friendRequest.findMany({ where: { receiverId: id, status: 'PENDING', sender: { isBlocked: false, role: { not: 'ADMIN' } } }, include: { sender: { select: summary } } }),
    prisma.friendRequest.findMany({ where: { senderId: id, status: 'PENDING', receiver: { isBlocked: false, role: { not: 'ADMIN' } } }, include: { receiver: { select: summary } } }),
    prisma.follow.findMany({ where: { followerId: id, followedId: { notIn: ids }, followed: { isBlocked: false, role: { not: 'ADMIN' } } }, include: { followed: { select: summary } } }),
    prisma.follow.findMany({ where: { followedId: id, followerId: { notIn: ids }, follower: { isBlocked: false, role: { not: 'ADMIN' } } }, include: { follower: { select: summary } } }),
    prisma.friendRequest.findMany({ where: { receiverId: id, status: { in: ['PENDING','DECLINED'] }, sender: { isBlocked: false, role: { not: 'ADMIN' } } }, select: { id: true, senderId: true } }),
  ]);
  async function safe(user: typeof friends[number]) { return { id: user.id, displayName: user.displayName, profile: await canViewResource(user.id, id, user.profileVisibility) ? user.profile : null }; }
  res.json({ friends: await Promise.all(friends.map(safe)), incoming: await Promise.all(incoming.map(async r => ({ ...r, sender: await safe(r.sender) }))), outgoing: await Promise.all(outgoing.map(async r => ({ ...r, receiver: await safe(r.receiver) }))), following: await Promise.all(following.map(r => safe(r.followed))), followers: await Promise.all(followers.map(async r => ({ ...await safe(r.follower), friendRequestId: followerRequests.find(request => request.senderId === r.followerId)?.id ?? null }))) });
});

accountCompleteRouter.get('/api/friends', requireAuth, async (req, res) => {
  const ids = await friendIds(req.userId!);
  const [friends, requests] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids }, isBlocked: false, role: { not: 'ADMIN' } }, select: summary }),
    prisma.friendRequest.findMany({ where: { receiverId: req.userId, status: 'PENDING', sender: { isBlocked: false, role: { not: 'ADMIN' } } }, include: { sender: { select: { id: true, displayName: true } } } }),
  ]);
  res.json({ friends: await Promise.all(friends.map(async u => ({ id: u.id, displayName: u.displayName, profile: await canViewResource(u.id, req.userId, u.profileVisibility) ? u.profile : null }))), requests });
});
accountCompleteRouter.delete('/api/friends/:id', requireAuth, async (req, res) => {
  const peer = String(req.params.id), id = req.userId!;
  if (!await removeFriend(id, peer)) { fail(res, 404, 'NOT_FOUND', 'Пользователь не найден'); return; }
  await publishConnections(id, peer);
  res.status(204).end();
});
accountCompleteRouter.delete('/api/friend-requests/:id', requireAuth, async (req, res) => {
  const id = String(req.params.id);
  const request = await prisma.friendRequest.findFirst({ where: { id, senderId: req.userId }, select: { receiverId: true } });
  if (!request || !await withdrawFriendRequest(req.userId!, id)) { fail(res, 404, 'NOT_FOUND', 'Заявка не найдена'); return; }
  await publishConnections(req.userId!, request.receiverId);
  res.status(204).end();
});
accountCompleteRouter.put('/api/users/:id/follow', requireAuth, async (req, res) => {
  const target = String(req.params.id);
  if (target === req.userId) { fail(res, 400, 'INVALID_REQUEST', 'Нельзя подписаться на себя'); return; }
  if (await setFollowing(req.userId!, target, true) === 'missing-user') { fail(res, 404, 'NOT_FOUND', 'Пользователь не найден'); return; }
  await publishConnections(req.userId!, target);
  res.status(204).end();
});
accountCompleteRouter.delete('/api/users/:id/follow', requireAuth, async (req, res) => {
  const target = String(req.params.id);
  if (target === req.userId) { fail(res, 400, 'INVALID_REQUEST', 'Нельзя подписаться на себя'); return; }
  const result = await setFollowing(req.userId!, target, false);
  if (result === 'missing-user') { fail(res, 404, 'NOT_FOUND', 'Пользователь не найден'); return; }
  if (result === 'friends') { fail(res, 409, 'FRIENDSHIP_EXISTS', 'Сначала удалите пользователя из друзей'); return; }
  await publishConnections(req.userId!, target);
  res.status(204).end();
});

accountCompleteRouter.get('/api/search', optionalAuth, async (req, res) => {
  const q = text(req.query.q).slice(0, 120);
  if (q.length < 2) { res.json({ users: [], posts: [], communities: [], listings: [], routes: [] }); return; }
  const match = { contains: q, mode: 'insensitive' as const };
  const ids = req.userId ? await friendIds(req.userId) : [];
  const [users, posts, communities, listings, routes] = await Promise.all([
    prisma.user.findMany({ where: { isBlocked: false, role: { not: 'ADMIN' }, AND: [{ OR: [{ profileVisibility: 'PUBLIC' }, ...(req.userId ? [{ id: req.userId }, { profileVisibility: 'FRIENDS' as const, id: { in: ids } }] : [])] }, { OR: [{ displayName: match }, { profile: { is: { city: match } } }] }] }, select: { id: true, displayName: true, profile: true }, take: 30 }),
    prisma.post.findMany({ where: { AND: [await visiblePostsWhere(req.userId), { content: match }] }, select: { id: true, content: true, author: { select: { id: true, displayName: true } } }, take: 30, orderBy: { createdAt: 'desc' } }),
    prisma.community.findMany({ where: { owner: { role: { not: 'ADMIN' } }, OR: [{ name: match }, { description: match }, { city: match }] }, take: 30 }),
    prisma.listing.findMany({ where: { status: 'ACTIVE', seller: { isBlocked: false, role: { not: 'ADMIN' } }, OR: [{ title: match }, { description: match }] }, take: 30, orderBy: { createdAt: 'desc' } }),
    prisma.route.findMany({ where: { author: { isBlocked: false, role: { not: 'ADMIN' } }, OR: [{ title: match }, { description: match }] }, select: { id: true, title: true, description: true, author: { select: { id: true, displayName: true } } }, take: 30, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }),
  ]);
  res.json({ users: users.map(user => ({ ...user, isFriend: ids.includes(user.id) })), posts, communities, listings, routes });
});

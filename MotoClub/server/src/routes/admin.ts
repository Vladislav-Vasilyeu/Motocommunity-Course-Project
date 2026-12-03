import { Router, type ErrorRequestHandler } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { prisma } from '../db/client.js';
import { requireAdmin, adminTargetPreview, adminMedia, listAdminUsers, listAdminContent, updateAdminUser, type AdminListOptions } from '../services/admin.service.js';
import { CommunityError } from '../services/communities-complete.service.js';
import { mediaDirectory } from '../services/media.service.js';
import { disconnectUser } from '../services/realtime.js';
export const adminRouter = Router();
const text = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 100) : '';
function listOptions(query: Record<string, unknown>, defaultSize = 25): AdminListOptions {
  const number = (value: unknown, fallback: number, max: number) => typeof value === 'string' && /^\d+$/.test(value) ? Math.min(max, Math.max(1, Number(value))) : fallback;
  return { page: number(query.page, 1, 100000), pageSize: number(query.pageSize, defaultSize, 200), search: text(query.q), filter: text(query.filter) };
}
adminRouter.use('/api/admin', requireAuth, async (q, s, next) => { await requireAdmin(prisma, q.userId!); s.setHeader('Cache-Control', 'private, no-store'); next(); });
adminRouter.get('/api/admin/users', async (q, s) => { s.json(await listAdminUsers(listOptions(q.query, q.query.page === undefined && q.query.pageSize === undefined ? 200 : 25))); });
adminRouter.patch('/api/admin/users/:id', async (q, s) => { const user = await updateAdminUser(q.userId!, String(q.params.id), q.body ?? {}); if (user.isBlocked) disconnectUser(user.id); s.json({ user }); });
// Retained for older clients. New clients request only the active collection below.
adminRouter.get('/api/admin/content', async (_q, s) => {
  const [communities, posts, listings] = await Promise.all([
    prisma.community.findMany({ include: { owner: { select: { id: true, displayName: true } } }, orderBy: { createdAt: 'desc' }, take: 100 }),
    prisma.post.findMany({ include: { author: { select: { id: true, displayName: true } } }, orderBy: { createdAt: 'desc' }, take: 100 }),
    prisma.listing.findMany({ include: { seller: { select: { id: true, displayName: true } } }, orderBy: { createdAt: 'desc' }, take: 100 }),
  ]);
  s.json({ communities, posts, listings });
});
adminRouter.get('/api/admin/content/:type', async (q, s) => { s.json(await listAdminContent(String(q.params.type), listOptions(q.query))); });
adminRouter.get('/api/admin/content/:type/:id', async (q, s) => { s.json({ target: await adminTargetPreview(String(q.params.type), String(q.params.id)) }); });
adminRouter.get('/api/admin/media/:id', async (q, s, next) => {
  const media = await adminMedia(String(q.params.id));
  s.setHeader('Content-Type', media.mimeType);
  s.setHeader('X-Content-Type-Options', 'nosniff');
  s.setHeader('Content-Disposition', 'inline');
  s.sendFile(media.storageName, { root: mediaDirectory, dotfiles: 'deny', cacheControl: false }, error => { if (error) next(s.headersSent ? error : new CommunityError(404, 'NOT_FOUND', 'Файл не найден')); });
});
adminRouter.delete('/api/admin/content/:type/:id', async (q, s) => {
  const id = String(q.params.id);
  if (q.params.type === 'communities') await prisma.community.deleteMany({ where: { id } });
  else if (q.params.type === 'posts') await prisma.post.deleteMany({ where: { id } });
  else if (q.params.type === 'listings') await prisma.listing.deleteMany({ where: { id } });
  else throw new CommunityError(400, 'INVALID_TARGET', 'Неизвестный тип объекта');
  s.json({ ok: true });
});
const errors: ErrorRequestHandler = (e, _q, s, next) => { if (e instanceof CommunityError) { s.status(e.status).json({ error: { code: e.code, message: e.message } }); return; } next(e); };
adminRouter.use(errors);

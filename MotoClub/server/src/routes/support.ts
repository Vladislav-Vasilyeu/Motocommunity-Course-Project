import { Router, type ErrorRequestHandler } from 'express';
import { cookieValue } from '../lib/auth.js';
import { readSupportSession } from '../lib/support-auth.js';
import { prisma } from '../db/client.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
import { CommunityError } from '../services/communities-complete.service.js';
import { supportOverview,createAppeal,listAppeals,answerAppeal } from '../services/support.service.js';
export const supportRouter=Router();
supportRouter.use('/api/support', optionalAuth, async (request, response, next) => {
 response.set('Cache-Control', 'no-store');
 // Ordinary users keep their normal session. Blocked users can only use
 // the short-lived support credential issued after checking their identity.
 if (request.userId) { next(); return; }
 const token = cookieValue(request.headers.cookie, 'motoclub_support');
 const session = token ? readSupportSession(token) : null;
 const unauthorized = () => response.status(401).json({ error: {
  code: 'SUPPORT_SESSION_REQUIRED', message: 'Войдите снова, чтобы обратиться в поддержку',
 } });
 if (!session) { unauthorized(); return; }
 const user = await prisma.user.findUnique({ where: { id: session.userId },
  select: { id: true, sessionVersion: true, isBlocked: true, deletionScheduledAt: true } });
 // A support session may read the answer immediately after an admin unblocks
 // the account (+1 version), but never survives further credential changes.
 if (!user || user.deletionScheduledAt || (user.sessionVersion !== session.version &&
  (user.isBlocked || user.sessionVersion !== session.version + 1))) {
  unauthorized(); return;
 }
 request.userId = user.id;
 next();
});
supportRouter.get('/api/support/appeals',async(q,s)=>{s.json(await supportOverview(q.userId!));});
supportRouter.post('/api/support/appeals',async(q,s)=>{s.status(201).json({appeal:await createAppeal(q.userId!,q.body?.message)});});
supportRouter.use('/api/admin/support',requireAuth,requireRole('ADMIN'),(_q,s,next)=>{s.set('Cache-Control','no-store');next();});
supportRouter.get('/api/admin/support',async(q,s)=>{s.json(await listAppeals(q.userId!,q.query));});
supportRouter.patch('/api/admin/support/:id',async(q,s)=>{s.json({appeal:await answerAppeal(q.userId!,String(q.params.id),q.body??{})});});
const errors:ErrorRequestHandler=(e,_q,s,next)=>{if(e instanceof CommunityError){s.status(e.status).json({error:{code:e.code,message:e.message}});return;}next(e);};supportRouter.use(errors);

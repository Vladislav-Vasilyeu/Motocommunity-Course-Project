import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { cookieValue, hasFreshGoogleAuthentication, readSessionToken, sessionCookieOptions } from '../lib/auth.js';
import { clearSupportSession } from '../lib/support-auth.js';
import { AccountDeletionError, deletionStatus, requestAccountDeletion } from '../services/account-deletion.service.js';

export const accountDeletionRouter = Router();
accountDeletionRouter.get('/api/auth/account-deletion', requireAuth, async (req, res) => {
  const session = readSessionToken(cookieValue(req.headers.cookie, 'motoclub_session')!);
  res.set('Cache-Control', 'no-store').json({ ...await deletionStatus(req.userId!), freshGoogle: hasFreshGoogleAuthentication(session) });
});
accountDeletionRouter.post('/api/auth/account-deletion', requireAuth, async (req, res, next) => {
  try {
    if (req.body?.confirm !== true) { res.status(400).json({ error: { code: 'DELETION_CONFIRMATION_REQUIRED', message: 'Подтвердите отложенное удаление аккаунта' } }); return; }
    const session = readSessionToken(cookieValue(req.headers.cookie, 'motoclub_session')!);
    if (!session) { res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Войдите в аккаунт' } }); return; }
    const deadline = await requestAccountDeletion(req.userId!, session.sessionVersion,
      typeof req.body.password === 'string' ? req.body.password : '',
      typeof req.body.email === 'string' ? req.body.email : '',
      hasFreshGoogleAuthentication(session));
    const options = sessionCookieOptions();
    res.clearCookie('motoclub_session', { httpOnly: options.httpOnly, secure: options.secure, sameSite: options.sameSite, path: options.path });
    clearSupportSession(res);
    res.json({ scheduledAt: deadline });
  } catch (error) {
    if (error instanceof AccountDeletionError) { res.status(error.status).json({ error: { code: error.code, message: error.message } }); return; }
    next(error);
  }
});

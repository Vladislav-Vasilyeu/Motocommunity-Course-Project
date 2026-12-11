import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { cleanupDueAccounts } from '../services/account-deletion.service.js';
import { cleanupAbandonedBlobMedia } from '../services/media-storage.service.js';

export const accountDeletionMaintenanceRouter = Router();

accountDeletionMaintenanceRouter.get('/api/internal/account-deletions', async (request, response, next) => {
  response.set('Cache-Control', 'no-store');
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) {
    response.status(503).json({ error: { code: 'MAINTENANCE_UNAVAILABLE', message: 'Плановая очистка не настроена' } });
    return;
  }
  const supplied = Buffer.from(request.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    response.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Нет доступа' } });
    return;
  }
  try {
    const deleted = await cleanupDueAccounts();
    await cleanupAbandonedBlobMedia();
    response.json({ deleted });
  }
  catch (error) { next(error); }
});

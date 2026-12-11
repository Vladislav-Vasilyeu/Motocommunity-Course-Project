import { Router } from 'express';
import multer from 'multer';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { uploadMedia, readableMedia, attachMedia, deleteMedia, ContentError, prepareBlobUpload, finalizeBlobUpload } from '../services/media.service.js';
import { sendStoredMedia, usesBlobStorage } from '../services/media-storage.service.js';

export const mediaRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { files: 8, fileSize: 50 * 1024 * 1024, fields: 0 } }).array('files', 8);
mediaRouter.get('/api/media/storage', requireAuth, (_req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ storage: usesBlobStorage() ? 'blob' : 'local' });
});
// JSON-only authenticated operations use the existing cookie API and origin guard.
mediaRouter.post('/api/media/prepare', requireAuth, async (req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  try { res.json(await prepareBlobUpload(req.userId!, req.body ?? {})); } catch (error) { next(error); }
});
mediaRouter.post('/api/media/finalize', requireAuth, async (req, res, next) => {
  try { res.status(201).json({ media: [await finalizeBlobUpload(req.userId!, req.body?.ticket)] }); } catch (error) { next(error); }
});
mediaRouter.post('/api/media', requireAuth, (req, res, next) => {
  if (usesBlobStorage() || process.env.VERCEL) { next(new ContentError(400, 'INVALID_MEDIA', 'Используйте прямую загрузку файлов')); return; }
  upload(req, res, error => {
    if (error) { res.status(400).json({ error: { code: 'INVALID_MEDIA', message: 'Не более 8 файлов размером до 50 МБ каждый' } }); return; }
    uploadMedia(req.userId!, (req.files ?? []) as Express.Multer.File[]).then(media => res.status(201).json({ media })).catch(next);
  });
});
mediaRouter.get('/api/media/:id', optionalAuth, async (req, res, next) => {
  try {
    const media = await readableMedia(String(req.params.id), req.userId);
    res.setHeader('Content-Type', media.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', 'inline');
    await sendStoredMedia(media.storageName, res, media.size);
  } catch (error) { next(error); }
});
mediaRouter.patch('/api/media/:id', requireAuth, async (req, res, next) => {
  try { res.json({ media: await attachMedia(req.userId!, String(req.params.id), { motorcycleId: typeof req.body?.motorcycleId === 'string' ? req.body.motorcycleId : undefined, listingId: typeof req.body?.listingId === 'string' ? req.body.listingId : undefined }) }); } catch(error) { next(error); }
});
mediaRouter.delete('/api/media/:id', requireAuth, async (req, res, next) => {
  try { await deleteMedia(req.userId!, String(req.params.id)); res.sendStatus(204); } catch(error) { next(error); }
});
mediaRouter.use((error: unknown, _req: import('express').Request, res: import('express').Response, next: import('express').NextFunction) => {
  if (error instanceof ContentError) { res.status(error.status).json({ error: { code: error.code, message: error.message } }); return; } next(error);
});

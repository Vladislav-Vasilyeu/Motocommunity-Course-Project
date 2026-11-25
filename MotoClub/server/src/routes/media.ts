import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { uploadMedia, readableMedia, attachMedia, deleteMedia, mediaDirectory, ContentError } from '../services/media.service.js';

export const mediaRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { files: 8, fileSize: 50 * 1024 * 1024, fields: 0 } }).array('files', 8);
mediaRouter.post('/api/media', requireAuth, (req, res, next) => {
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
    res.sendFile(path.join(mediaDirectory, media.storageName), error => { if (error) next(error); });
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

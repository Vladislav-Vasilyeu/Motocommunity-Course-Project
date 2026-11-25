import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { ContentError } from '../services/media.service.js';
import { setProfileAvatar } from '../services/profile-avatar.service.js';

export const profileAvatarRouter = Router();
profileAvatarRouter.patch('/api/profile/avatar', requireAuth, async (req, res, next) => {
  try {
    const mediaId: unknown = req.body?.mediaId;
    if (mediaId !== null && (typeof mediaId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(mediaId))) {
      throw new ContentError(400, 'INVALID_MEDIA', 'Укажите идентификатор фотографии или null');
    }
    res.json({ user: await setProfileAvatar(req.userId!, mediaId as string | null) });
  } catch (error) {
    if (error instanceof ContentError) { res.status(error.status).json({ error: { code: error.code, message: error.message } }); return; }
    next(error);
  }
});

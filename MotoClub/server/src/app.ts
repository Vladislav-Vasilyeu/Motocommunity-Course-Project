import { supportRouter } from './routes/support.js';
import { validateInput } from './middleware/validate-input.js';
import { optionalAuth } from './middleware/auth.js';
import { passwordResetRouter } from "./routes/password-reset.js";
import express from "express";
import cors from "cors";
import { errorHandler } from "./middleware/error-handler.js";
import { authRouter } from "./routes/auth.js";
import { googleAuthRouter } from "./routes/google-auth.js";
import { apiRouter } from "./routes/api.js";
import { tripParticipantsRouter } from "./routes/trip-participants.js";
import { healthRouter } from "./routes/health.js";
import { communitiesCompleteRouter } from './routes/communities-complete.js';
import { adminRouter } from './routes/admin.js';
import { accountCompleteRouter } from './routes/account-complete.js';
import { motorcyclesCompleteRouter } from './routes/motorcycles-complete.js';
import { postsRouter } from './routes/posts.js';
import { mediaRouter } from './routes/media.js';
import { groupsRouter } from './routes/groups.js';
import { listingsCompleteRouter } from './routes/listings-complete.js';
import { profileAvatarRouter } from './routes/profile-avatar.js';
import { travelEditRouter } from './routes/travel-edit.js';
import { accountDeletionRouter } from './routes/account-deletion.js';
import { accountDeletionMaintenanceRouter } from './routes/account-deletion-maintenance.js';

export function createApp() {
  const app = express();
  // Docker exposes API on loopback only; one trusted nginx hop overwrites X-Forwarded-For.
  if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);

  app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173", credentials: true }));
  app.use((request, response, next) => {
    const origin = request.get('origin');
    // SameSite cookies plus this check protect cookie-authenticated writes.
    // Non-browser tools and signed Cron requests need no Origin header.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && origin && origin !== (process.env.CLIENT_ORIGIN ?? 'http://localhost:5173')) {
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Источник запроса не разрешён' } });
      return;
    }
    next();
  });
  app.use(express.json({ limit: "64kb" }));
  // Cron uses its own secret, independent of user sessions and workspace roles.
  app.use(accountDeletionMaintenanceRouter);
  app.use('/api', validateInput);
  app.use('/api', optionalAuth, (request, response, next) => {
    const serviceRoute = /^\/(?:auth|admin|moderation|reports|support)(?:\/|$)/.test(request.path) || ['/profile/password','/profile/email'].includes(request.path)
    if (request.userRole === 'ADMIN' && !serviceRoute) {
      response.status(403).json({error:{code:'ADMIN_WORKSPACE_ONLY',message:'Служебная учётная запись используется только для администрирования'}});return
    }
    next()
  });
  app.use(supportRouter);

  app.use(authRouter);
  app.use(accountDeletionRouter);
  app.use(passwordResetRouter);
  app.use(googleAuthRouter);
  app.use(accountCompleteRouter);
  app.use(profileAvatarRouter);
  app.use(communitiesCompleteRouter);
  app.use(adminRouter);
  app.use(motorcyclesCompleteRouter);
  app.use(postsRouter);
  app.use(mediaRouter);
  app.use(groupsRouter);
  app.use(listingsCompleteRouter);
  app.use(travelEditRouter);
  app.use(apiRouter);
  app.use(tripParticipantsRouter);
  app.use(healthRouter);
  app.use((_request, response) => {
    response.status(404).json({
      error: { code: "NOT_FOUND", message: "Маршрут не найден" },
    });
  });
  app.use(errorHandler);

  return app;
}

import type { RequestHandler } from "express";
import { cookieValue, readSessionToken } from "../lib/auth.js";
import { prisma } from "../db/client.js";

export const optionalAuth: RequestHandler = async (request, _response, next) => {
  const token = cookieValue(request.headers.cookie, "motoclub_session");
  const session = token ? readSessionToken(token) : null;
  try {
    const user = session ? await prisma.user.findUnique({ where: { id: session.userId }, select: { id: true, role: true, isBlocked: true, deletionScheduledAt: true, sessionVersion: true } }) : null;
    if (user && !user.isBlocked && !user.deletionScheduledAt && user.sessionVersion === session?.sessionVersion) { request.userId = user.id; request.userRole = user.role; }
    next();
  } catch (error) { next(error); }
};

export const requireAuth: RequestHandler = async (request, response, next) => {
  const token = cookieValue(request.headers.cookie, "motoclub_session");
  const session = token ? readSessionToken(token) : null;
  if (!session) {
    response.status(401).json({ error: { code: "UNAUTHORIZED", message: "Войдите в аккаунт" } });
    return;
  }
  try {
    const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { id: true, role: true, isBlocked: true, deletionScheduledAt: true, sessionVersion: true } });
    if (user?.isBlocked) { response.status(403).json({ error: { code: "USER_BLOCKED", message: "Аккаунт заблокирован администратором" } }); return; }
    if (!user || user.deletionScheduledAt || user.sessionVersion !== session.sessionVersion) { response.status(401).json({ error: { code: "UNAUTHORIZED", message: "Войдите в аккаунт" } }); return; }
    request.userId = user.id; request.userRole = user.role; next();
  } catch (error) { next(error); }
};

export function requireRole(...roles: string[]): RequestHandler {
  return (request, response, next) => {
    if (!request.userRole || !roles.includes(request.userRole)) {
      response.status(403).json({ error: { code: "FORBIDDEN", message: "Недостаточно прав" } });
      return;
    }
    next();
  };
}

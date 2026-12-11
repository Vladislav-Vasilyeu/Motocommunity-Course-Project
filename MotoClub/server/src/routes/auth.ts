import { validPassword, passwordRequirements } from '../lib/password-policy.js';
import { clearSupportSession, issueSupportSession } from '../lib/support-auth.js';
import { Router } from "express";
import { prisma } from "../db/client.js";
import { createSessionToken, hashPassword, sessionCookieOptions, verifyPassword } from "../lib/auth.js";
import { requireAuth } from "../middleware/auth.js";
import { Prisma } from "../generated/prisma/client.js";
import { completeFreshLogin } from '../services/account-deletion.service.js';

export const authRouter = Router();

function normalizeEmail(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

authRouter.post("/api/auth/register", async (request, response, next) => {
  try {
    const email = normalizeEmail(request.body?.email);
    const password = typeof request.body?.password === "string" ? request.body.password : "";
    const displayName = typeof request.body?.displayName === "string" ? request.body.displayName.trim() : "";
    if (email.length > 254 || !/^\S+@\S+\.\S+$/.test(email)) {
      response.status(400).json({ error: { code: "INVALID_EMAIL", message: "Укажите корректный адрес электронной почты" } });
      return;
    }
    if (!validPassword(password)) {
      response.status(400).json({ error: { code: "WEAK_PASSWORD", message: passwordRequirements } });
      return;
    }
    if (displayName.length < 2 || displayName.length > 60 || /[\u0000-\u001f\u007f]/.test(displayName)) {
      response.status(400).json({ error: { code: "INVALID_NAME", message: "Имя должно содержать от 2 до 60 символов" } });
      return;
    }
    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      response.status(409).json({ error: { code: "EMAIL_IN_USE", message: "Этот адрес уже зарегистрирован" } });
      return;
    }
    const user = await prisma.user.create({
      data: {
        email,
        displayName,
        passwordHash: await hashPassword(password),
        profile: { create: {} },
      },
      select: { id: true, email: true, displayName: true, role: true, profile: true, sessionVersion: true },
    });
    clearSupportSession(response);
    response.cookie("motoclub_session", createSessionToken(user.id, user.role, user.sessionVersion), sessionCookieOptions());
    const { sessionVersion: _version, ...publicUser } = user;
    response.status(201).json({ user: publicUser });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      response.status(409).json({ error: { code: "EMAIL_IN_USE", message: "Этот адрес уже зарегистрирован" } });
      return;
    }
    next(error);
  }
});

authRouter.post("/api/auth/login", async (request, response, next) => {
  try {
    const email = normalizeEmail(request.body?.email);
    const password = typeof request.body?.password === "string" ? request.body.password : "";
    const candidate = await prisma.user.findUnique({ where: { email }, include: { profile: true } });
    if (!candidate?.passwordHash || !(await verifyPassword(password, candidate.passwordHash))) {
      response.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: "Неверный email или пароль" } });
      return;
    }
    const login = await completeFreshLogin(candidate.id, candidate.sessionVersion);
    if (!login) { response.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Неверный email или пароль' } }); return; }
    const { user, deletionCancelled } = login;
    if (user.isBlocked) { issueSupportSession(response,user.id,user.sessionVersion); response.status(403).json({ error: { code: "USER_BLOCKED", message: "Аккаунт заблокирован администратором" } }); return; }
    clearSupportSession(response);
    response.cookie("motoclub_session", createSessionToken(user.id, user.role, user.sessionVersion), sessionCookieOptions());
    response.json({ user: { id: user.id, email: user.email, displayName: user.displayName, role: user.role, profile: user.profile }, deletionCancelled });
  } catch (error) {
    next(error);
  }
});

authRouter.post("/api/auth/logout", (_request, response) => {
  clearSupportSession(response);
  const options = sessionCookieOptions();
  response.clearCookie("motoclub_session", { httpOnly: options.httpOnly, secure: options.secure, sameSite: options.sameSite, path: options.path });
  response.status(204).end();
});

authRouter.get("/api/auth/me", requireAuth, async (request, response, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: request.userId },
      select: { id: true, email: true, displayName: true, role: true, profile: true, sessionVersion: true },
    });
    if (!user) {
      response.status(401).json({ error: { code: "UNAUTHORIZED", message: "Войдите в аккаунт" } });
      return;
    }
    const { sessionVersion: _version, ...publicUser } = user;
    response.json({ user: publicUser });
  } catch (error) {
    next(error);
  }
});

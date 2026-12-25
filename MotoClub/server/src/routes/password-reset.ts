import { validPassword, passwordRequirements } from '../lib/password-policy.js';
import { createHash } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { sessionCookieOptions } from "../lib/auth.js";
import { InvalidResetToken, PasswordReused, WeakPassword, PasswordResetUnavailable, ResetAccountNotFound, requestPasswordReset, resetPassword } from "../services/password-reset.service.js";

export const passwordResetRouter = Router();
const buckets = new Map<string, { count: number; until: number }>();
const rateLimit: RequestHandler = (request, response, next) => {
  const now = Date.now();
  for (const [key, bucket] of buckets) if (bucket.until <= now) buckets.delete(key);
  const email = typeof request.body?.email === "string" ? request.body.email.trim().toLowerCase() : "";
  const keys = [`ip:${request.ip ?? request.socket.remoteAddress}`, ...(email ? [`email:${createHash("sha256").update(email).digest("hex")}`] : [])];
  const limited = keys.some(key => (buckets.get(key)?.count ?? 0) >= (key.startsWith("ip:") ? 20 : 5));
  if (limited || buckets.size > 10000) {
    response.set("Retry-After", "900").status(429).json({ error: { code: "RESET_RATE_LIMITED", message: "Слишком много запросов. Попробуйте через 15 минут." } });
    return;
  }
  for (const key of keys) { const bucket = buckets.get(key) ?? { count: 0, until: now + 15 * 60 * 1000 }; bucket.count++; buckets.set(key, bucket); }
  next();
};
passwordResetRouter.use("/api/auth/forgot-password", rateLimit);
passwordResetRouter.use("/api/auth/reset-password", rateLimit);
passwordResetRouter.use(["/api/auth/forgot-password", "/api/auth/reset-password"], (_request, response, next) => {
  response.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }); next();
});
passwordResetRouter.post("/api/auth/forgot-password", async (request, response, next) => {
  const email = typeof request.body?.email === "string" ? request.body.email.trim().toLowerCase() : "";
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) { response.status(400).json({ error: { code: "INVALID_EMAIL", message: "Укажите корректный адрес электронной почты" } }); return; }
  try {
    await requestPasswordReset(email);
    response.status(202).json({ accepted: true });
  } catch (error) {
    if (error instanceof ResetAccountNotFound) { response.status(404).json({ error: { code: "RESET_ACCOUNT_NOT_FOUND", message: "Аккаунт с этим email не найден. Создайте аккаунт, чтобы присоединиться к MotoClub." } }); return; }
    if (error instanceof PasswordResetUnavailable) { response.status(503).json({ error: { code: "PASSWORD_RESET_UNAVAILABLE", message: "Восстановление пароля временно недоступно. Попробуйте позже." } }); return; }
    next(error);
  }
});
passwordResetRouter.post("/api/auth/reset-password", async (request, response, next) => {
  const { token, password, passwordConfirm } = request.body ?? {};
  if (!validPassword(password)) { response.status(400).json({ error: { code: "WEAK_PASSWORD", message: passwordRequirements } }); return; }
  if (password !== passwordConfirm) { response.status(400).json({ error: { code: "PASSWORD_MISMATCH", message: "Пароли не совпадают" } }); return; }
  try {
    await resetPassword(typeof token === "string" ? token : "", password);
    const { httpOnly, secure, sameSite, path } = sessionCookieOptions();
    response.clearCookie("motoclub_session", { httpOnly, secure, sameSite, path });
    response.status(204).end();
  } catch (error) {
    if (error instanceof PasswordReused) { response.status(400).json({error:{code:"PASSWORD_REUSED",message:"Новый пароль должен отличаться от текущего"}}); return; }
    if (error instanceof WeakPassword) { response.status(400).json({error:{code:"WEAK_PASSWORD",message:passwordRequirements}}); return; }
    if (error instanceof InvalidResetToken) { response.status(400).json({ error: { code: "INVALID_RESET_TOKEN", message: "Ссылка недействительна, уже использована или срок её действия истёк. Запросите новую." } }); return; }
    next(error);
  }
});

import { validPassword } from '../lib/password-policy.js';
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "../db/client.js";
import { hashPassword, verifyPassword } from "../lib/auth.js";
import { passwordResetMail } from "./mail.service.js";
import { disconnectUser } from "./realtime.js";

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
export class PasswordResetUnavailable extends Error {}
export class ResetAccountNotFound extends Error {}
export class InvalidResetToken extends Error {}
export class PasswordReused extends Error {}
export class WeakPassword extends Error {}

export async function requestPasswordReset(email: string) {
  const account = await prisma.user.findUnique({ where: { email }, select: { id: true, isBlocked: true, deletionScheduledAt: true } });
  if (!account || account.deletionScheduledAt && account.deletionScheduledAt <= new Date()) throw new ResetAccountNotFound();
  // A blocked account cannot reset its password; keep its blocking status private.
  if (account.isBlocked) return;
  const mail = passwordResetMail();
  if (!mail) throw new PasswordResetUnavailable();
  try { await mail.verify(); } catch { throw new PasswordResetUnavailable(); }
  // Existence is intentionally reported to help users choose registration.
  // Existing rate limits still apply to both present and absent addresses.
  // Dispatch after accepting the request; acceptance is not a delivery receipt.
  // Never log the error object: SMTP errors may contain addresses or message contents.
  void deliverReset(email, mail).catch(() => console.error("Password reset delivery failed"));
}

async function deliverReset(email: string, mail: NonNullable<ReturnType<typeof passwordResetMail>>) {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, isBlocked: true, sessionVersion: true, deletionScheduledAt: true } });
  if (!user || user.isBlocked || user.deletionScheduledAt && user.deletionScheduledAt <= new Date()) return;
  const token = randomBytes(32).toString("base64url");
  const hash = tokenHash(token);
  const created = await prisma.$transaction(async tx => {
    const locked = await tx.user.updateMany({ where: { id: user.id, email: user.email, sessionVersion: user.sessionVersion, isBlocked: false,
      OR: [{ deletionScheduledAt: null }, { deletionScheduledAt: { gt: new Date() } }],
    }, data: { sessionVersion: { increment: 0 } } });
    if (locked.count !== 1) return false;
    await tx.passwordResetToken.create({ data: { userId: user.id, tokenHash: hash, expiresAt: new Date(Date.now() + 30 * 60 * 1000) } });
    return true;
  });
  if (!created) return;
  try { await mail.send(user.email, token); }
  catch {
    await prisma.passwordResetToken.deleteMany({ where: { tokenHash: hash } });
    throw new PasswordResetUnavailable();
  }
}

export async function resetPassword(token: string, password: string) {
  if (!validPassword(password)) throw new WeakPassword();
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new InvalidResetToken();
  const passwordHash = await hashPassword(password);
  const userId = await prisma.$transaction(async tx => {
    const now = new Date();
    const reset = await tx.passwordResetToken.findUnique({ where: { tokenHash: tokenHash(token) }, include: { user: true } });
    if (!reset || reset.usedAt || reset.expiresAt <= now || reset.user.isBlocked || reset.user.deletionScheduledAt && reset.user.deletionScheduledAt <= now) throw new InvalidResetToken();
    if (reset.user.passwordHash && await verifyPassword(password, reset.user.passwordHash)) throw new PasswordReused();
    // Lock/update the user first; concurrent reset attempts cannot consume two tokens.
    const changed = await tx.user.updateMany({
      where: { id: reset.userId, sessionVersion: reset.user.sessionVersion, isBlocked: false,
        OR: [{ deletionScheduledAt: null }, { deletionScheduledAt: { gt: now } }],
      },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    });
    if (changed.count !== 1) throw new InvalidResetToken();
    const consumed = await tx.passwordResetToken.updateMany({
      where: { id: reset.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now },
    });
    if (consumed.count !== 1) throw new InvalidResetToken();
    await tx.passwordResetToken.updateMany({ where: { userId: reset.userId, usedAt: null }, data: { usedAt: now } });
    return reset.userId;
  });
  disconnectUser(userId, 'revoked');
}

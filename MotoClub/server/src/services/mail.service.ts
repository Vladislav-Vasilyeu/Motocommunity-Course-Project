import nodemailer from "nodemailer";

export function passwordResetMail() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  const port = Number(SMTP_PORT ?? 587);
  const localCapture = process.env.SMTP_LOCAL_CAPTURE === "true" &&
    ["mailpit", "localhost", "127.0.0.1", "::1"].includes(SMTP_HOST?.trim() ?? "");
  const origin = URL.parse(process.env.CLIENT_ORIGIN ?? "http://localhost:5173");
  if (!SMTP_HOST?.trim() || !SMTP_FROM?.trim() || !Number.isInteger(port) || port < 1 || port > 65535 ||
      Boolean(SMTP_USER) !== Boolean(SMTP_PASS) || !origin || origin.username || origin.password ||
      origin.pathname !== "/" || origin.search || origin.hash ||
      (origin.protocol !== "https:" && !(origin.protocol === "http:" &&
        (process.env.NODE_ENV !== "production" || ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname))))) return null;
  const transport = nodemailer.createTransport({
    host: SMTP_HOST.trim(), port, secure: port === 465,
    requireTLS: process.env.NODE_ENV === "production" && port !== 465 && !localCapture,
    auth: SMTP_USER && SMTP_PASS ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000,
    disableFileAccess: true, disableUrlAccess: true,
  });
  return {
    verify: () => transport.verify(),
    async send(to: string, token: string) {
      // The fragment never reaches the web server or its access log.
      const link = new URL("/reset-password", origin);
      link.hash = new URLSearchParams({ token }).toString();
      await transport.sendMail({
        from: SMTP_FROM.trim(), to, subject: "MotoClub — восстановление пароля / Password reset",
        text: `Чтобы установить новый пароль MotoClub, откройте ссылку в течение 30 минут:\n${link.href}\n\nСсылка одноразовая. Если вы не запрашивали смену пароля, проигнорируйте письмо.\n\nTo reset your MotoClub password, open the link within 30 minutes. This link can only be used once. If you did not request this, ignore this email.`,
      });
    },
  };
}

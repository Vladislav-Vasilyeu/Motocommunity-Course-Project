import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import { prisma } from "../db/client.js";
import { cookieValue, readSessionToken } from "../lib/auth.js";

let io: Server | undefined;
const room = (userId: string) => `user:${userId}`;

async function authenticatedUser(socket: Socket) {
  const token = cookieValue(socket.handshake.headers.cookie, "motoclub_session");
  const session = token && readSessionToken(token);
  if (!session) return null;
  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { id: true, isBlocked: true, deletionScheduledAt: true, sessionVersion: true } });
  return user && !user.isBlocked && !user.deletionScheduledAt && user.sessionVersion === session.sessionVersion ? user : null;
}

export function attachRealtime(server: HttpServer) {
  io = new Server(server, {
    cors: { origin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173", credentials: true },
    // Check Origin for websocket upgrades as well as HTTP polling.
    allowRequest: (request, done) => done(null, !request.headers.origin || request.headers.origin === (process.env.CLIENT_ORIGIN ?? "http://localhost:5173")),
    maxHttpBufferSize: 8192,
  });
  io.use(async (socket, next) => {
    try {
      const user = await authenticatedUser(socket);
      if (!user) return next(new Error("UNAUTHORIZED"));
      socket.data.userId = user.id;
      next();
    } catch { next(new Error("UNAUTHORIZED")); }
  });
  io.on("connection", (socket) => {
    void socket.join(room(socket.data.userId));
    // Clients never select recipient rooms or send messages via unchecked events.
    socket.use(async (_packet, next) => {
      try {
        if (!await authenticatedUser(socket)) { socket.disconnect(true); return; }
        next();
      } catch { socket.disconnect(true); }
    });
  });
  return io;
}

export async function notifyUser(userId: string, event: string, payload: unknown) {
  if (!io) return;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { isBlocked: true, deletionScheduledAt: true, sessionVersion: true } });
  if (!user || user.isBlocked || user.deletionScheduledAt) { disconnectUser(userId, user?.isBlocked ? 'blocked' : 'revoked'); return; }
  // Recheck expiry for long-lived connections before delivering private data.
  const sockets = await io.in(room(userId)).fetchSockets();
  for (const socket of sockets) {
    const token = cookieValue(socket.handshake.headers.cookie, "motoclub_session");
    const session = token && readSessionToken(token);
    if (!session || session.userId !== userId || session.sessionVersion !== user.sessionVersion) socket.disconnect(true);
    else socket.emit(event, payload);
  }
}

export function disconnectUser(userId: string, reason: 'blocked' | 'revoked' = 'blocked') { io?.in(room(userId)).emit(reason === 'blocked' ? 'account:blocked' : 'account:session-revoked', {}); io?.in(room(userId)).disconnectSockets(true); }

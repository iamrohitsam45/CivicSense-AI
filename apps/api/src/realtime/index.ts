import type { ClientToServerEvents, ServerToClientEvents } from '@civicsense/shared-types';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { env } from '../config/env';
import { Complaint } from '../db/models';
import { newRedis } from '../lib/redis';
import { authenticateAccessToken, type AuthUser } from '../modules/auth.service';
import { canViewLive } from '../modules/complaints.access';

type Io = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, { user: AuthUser }>;
let io: Io | null = null;

/** Without an http server this only publishes, which is how a separate worker process reaches connected clients. */
export function startRealtime(http?: HttpServer) {
  io = new Server(http, { cors: { origin: env.corsOrigins, credentials: true }, maxHttpBufferSize: 10_000 }) as Io;
  if (env.REDIS_URL) io.adapter(createAdapter(newRedis(), newRedis()));

  io.use((socket, next) => {
    const token: unknown = socket.handshake.auth.token;
    if (typeof token !== 'string') return next(new Error('UNAUTHENTICATED'));
    authenticateAccessToken(token).then(
      (user) => {
        socket.data.user = user;
        next();
      },
      () => next(new Error('INVALID_TOKEN')),
    );
  });

  io.on('connection', (socket) => {
    const { user } = socket.data;
    void socket.join(`user:${user.id}`);
    void socket.join(`session:${user.sessionFamily}`);
    if (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') void socket.join('admins');
    socket.on('complaint:join', async (id, ack) => {
      let ok = false;
      if (typeof id === 'string' && /^[a-f\d]{24}$/i.test(id)) {
        const c = await Complaint.findOne({ _id: id, deletedAt: null }).lean();
        ok = Boolean(c && canViewLive(c, user));
        if (ok) await socket.join(`complaint:${id}`);
      }
      if (typeof ack === 'function') ack(ok);
    });
    socket.on('complaint:leave', (id) => void socket.leave(`complaint:${id}`));
  });
  return io;
}

type Events = ServerToClientEvents;
export const emitToUser = <E extends keyof Events>(id: string, e: E, ...p: Parameters<Events[E]>) => void io?.to(`user:${id}`).emit(e, ...p);
export const emitToComplaint = <E extends keyof Events>(id: string, e: E, ...p: Parameters<Events[E]>) => void io?.to(`complaint:${id}`).emit(e, ...p);
export const emitToAdmins = <E extends keyof Events>(e: E, ...p: Parameters<Events[E]>) => void io?.to('admins').emit(e, ...p);
export const disconnectSession = (family: string) => io?.in(`session:${family}`).disconnectSockets(true);
export const disconnectUser = (id: string) => io?.in(`user:${id}`).disconnectSockets(true);
export const closeRealtime = async () => {
  await io?.close();
  io = null;
};

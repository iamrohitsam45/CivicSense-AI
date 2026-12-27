import { deleteMeSchema, deviceTokenSchema, loginSchema, pageQuery, refreshSchema, registerSchema, updateMeSchema } from '@civicsense/validation';
import { type CookieOptions, type Request, type Response, Router } from 'express';
import type { AuthResult } from '@civicsense/shared-types';
import { env } from '../config/env';
import { Attachment, Comment, Complaint, DeviceToken, Feedback, Notification, SupportVote, User } from '../db/models';
import { forbidden, notFound } from '../lib/errors';
import { authLimit } from '../middleware/rate-limit';
import { idParams, Reply, route } from '../openapi/route';
import { disconnectSession, disconnectUser } from '../realtime';
import { storage } from '../storage';
import { audit } from './audit';
import * as auth from './auth.service';
import { toNotificationDto } from './notifications.service';
import { z } from 'zod';

const COOKIE = 'cs_refresh';
const cookie: CookieOptions = { httpOnly: true, secure: env.isProd, sameSite: 'strict', path: '/api/v1/auth' };
const isNative = (req: Request) => req.get('x-client') === 'ios';

function deliver(req: Request, res: Response, r: AuthResult) {
  if (isNative(req)) return r;
  const { refreshToken, ...safe } = r;
  res.cookie(COOKIE, refreshToken, { ...cookie, maxAge: env.REFRESH_TOKEN_TTL_DAYS * 86_400_000 });
  return safe;
}
const tokenFrom = (req: Request, body: { refreshToken?: string }): string | undefined =>
  isNative(req) ? body.refreshToken : (req.cookies as Record<string, string>)[COOKIE];

export const authRoutes = Router();
const A = '/api/v1/auth';
route(authRoutes, A, { method: 'post', path: '/register', summary: 'Create a citizen account', tag: 'Auth', auth: 'none', body: registerSchema, status: 201, middleware: [authLimit], example: { name: 'Asha Example', email: 'asha@example.com', password: 'correct-horse-9', language: 'en' } },
  async ({ body, req, res }) => deliver(req, res, await auth.register(body)));
route(authRoutes, A, { method: 'post', path: '/login', summary: 'Sign in', tag: 'Auth', auth: 'none', body: loginSchema, middleware: [authLimit], example: { email: 'citizen01@demo.civicsense.example', password: 'your-demo-password' } },
  async ({ body, req, res, requestId }) => deliver(req, res, await auth.login(body.email, body.password, req.ip ?? '', requestId)));
route(authRoutes, A, { method: 'post', path: '/refresh', summary: 'Rotate the refresh token and get a new access token', tag: 'Auth', auth: 'none', body: refreshSchema },
  async ({ body, req, res }) => deliver(req, res, await auth.refresh(tokenFrom(req, body))));
route(authRoutes, A, { method: 'post', path: '/logout', summary: 'End this session', tag: 'Auth', auth: 'optional', body: refreshSchema }, async ({ body, req, res, user }) => {
  await auth.logout(tokenFrom(req, body), user?.sessionFamily);
  if (user) disconnectSession(user.sessionFamily);
  res.clearCookie(COOKIE, cookie);
  return { loggedOut: true };
});

export const userRoutes = Router();
const U = '/api/v1/users';
const me = (id: string) => User.findById(id).populate('department').orFail();
route(userRoutes, U, { method: 'get', path: '/me', summary: 'Your profile', tag: 'Users', auth: 'required' }, async ({ user }) => auth.toUserDto(await me(user.id)));
route(userRoutes, U, { method: 'patch', path: '/me', summary: 'Update your profile or password', tag: 'Users', auth: 'required', body: updateMeSchema, example: { language: 'kn' } }, async ({ user, body }) => {
  const set: Record<string, unknown> = {};
  if (body.name) set.name = body.name;
  if (body.language) set.language = body.language;
  if (body.newPassword) {
    await auth.assertPassword(user.id, body.currentPassword!);
    set.passwordHash = await auth.hashPassword(body.newPassword);
  }
  await User.updateOne({ _id: user.id }, { $set: set });
  if (body.newPassword) await auth.revokeAllSessions(user.id, user.sessionFamily);
  return auth.toUserDto(await me(user.id));
});
route(userRoutes, U, { method: 'get', path: '/me/stats', summary: 'Your contribution statistics', tag: 'Users', auth: 'required' }, async ({ user }) => {
  const [reported, resolved, open, supportGiven, received] = await Promise.all([
    Complaint.countDocuments({ reporter: user.id, deletedAt: null, status: { $ne: 'DRAFT' } }),
    Complaint.countDocuments({ reporter: user.id, deletedAt: null, status: { $in: ['RESOLVED', 'CLOSED'] } }),
    Complaint.countDocuments({ reporter: user.id, deletedAt: null, status: { $nin: ['DRAFT', 'RESOLVED', 'CLOSED', 'REJECTED', 'DUPLICATE'] } }),
    SupportVote.countDocuments({ user: user.id }),
    Complaint.find({ reporter: user.id, deletedAt: null }).select('supportCount').lean(),
  ]);
  return { reported, resolved, open, supportGiven, supportReceived: received.reduce((s, c) => s + c.supportCount, 0) };
});
route(userRoutes, U, { method: 'get', path: '/me/export', summary: 'Download the data held about you', tag: 'Users', auth: 'required' }, async ({ user, res }) => {
  const [profile, complaints, comments, feedback, votes, notifications, photos] = await Promise.all([
    me(user.id),
    Complaint.find({ reporter: user.id }).select('-__v').lean(),
    Comment.find({ author: user.id }).lean(),
    Feedback.find({ user: user.id }).lean(),
    SupportVote.find({ user: user.id }).lean(),
    Notification.find({ user: user.id }).lean(),
    Attachment.find({ owner: user.id }).select('width height bytes createdAt complaint key').lean(),
  ]);
  res.setHeader('Content-Disposition', 'attachment; filename="civicsense-export.json"');
  return {
    exportedAt: new Date().toISOString(), profile: auth.toUserDto(profile), complaints, comments, feedback, votes, notifications,
    photos: await Promise.all(photos.map(async ({ key, ...p }) => ({ ...p, url: await storage.signedUrl(key) }))),
  };
});
route(userRoutes, U, { method: 'delete', path: '/me', summary: 'Delete your account', tag: 'Users', auth: 'required', body: deleteMeSchema }, async ({ user, body, res, requestId }) => {
  if (user.role !== 'CITIZEN') throw forbidden('Ask a super administrator to remove staff accounts');
  await auth.assertPassword(user.id, body.password);
  // Drafts were never shared, so they go. Submitted reports stay as anonymous public records with photos hidden.
  const drafts = await Complaint.find({ reporter: user.id, status: 'DRAFT' }).select('_id').lean();
  const doomed = await Attachment.find({ owner: user.id, complaint: { $in: [null, ...drafts.map((d) => d._id)] } }).lean();
  await Promise.all(doomed.map((a) => storage.remove(a.key)));
  await Attachment.deleteMany({ _id: { $in: doomed.map((a) => a._id) } });
  await Complaint.deleteMany({ _id: { $in: drafts.map((d) => d._id) } });
  await Complaint.updateMany({ reporter: user.id }, { $set: { reporter: null, photosPublic: false }, $unset: { address: 1, clientRequestId: 1 } });
  await Promise.all([DeviceToken.deleteMany({ user: user.id }), Notification.deleteMany({ user: user.id }), auth.revokeAllSessions(user.id)]);
  await User.updateOne({ _id: user.id }, { $set: { name: 'Deleted user', email: `deleted-${user.id}@invalid.example`, passwordHash: 'x', isActive: false, deletedAt: new Date() } });
  await audit({ actor: user, action: 'user.self_delete', entity: 'User', entityId: user.id, requestId });
  disconnectUser(user.id);
  res.clearCookie(COOKIE, cookie);
  return { deleted: true };
});
route(userRoutes, U, { method: 'post', path: '/me/devices', summary: 'Register a push notification token', tag: 'Users', auth: 'required', body: deviceTokenSchema }, async ({ user, body }) => {
  await DeviceToken.findOneAndUpdate({ token: body.token }, { $set: { user: user.id, platform: body.platform } }, { upsert: true });
  return { registered: true };
});

export const notificationRoutes = Router();
const N = '/api/v1/notifications';
route(notificationRoutes, N, { method: 'get', path: '/', summary: 'Your notifications', tag: 'Notifications', auth: 'required', query: z.object(pageQuery) }, async ({ user, query }) => {
  const [items, total, unread] = await Promise.all([
    Notification.find({ user: user.id }).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    Notification.countDocuments({ user: user.id }),
    Notification.countDocuments({ user: user.id, readAt: null }),
  ]);
  return new Reply(items.map(toNotificationDto), { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit), unread });
});
route(notificationRoutes, N, { method: 'patch', path: '/read-all', summary: 'Mark all as read', tag: 'Notifications', auth: 'required' }, async ({ user }) => {
  const r = await Notification.updateMany({ user: user.id, readAt: null }, { $set: { readAt: new Date() } });
  return { updated: r.modifiedCount };
});
route(notificationRoutes, N, { method: 'patch', path: '/:id/read', summary: 'Mark one as read', tag: 'Notifications', auth: 'required', params: idParams }, async ({ user, params }) => {
  const n = await Notification.findOneAndUpdate({ _id: params.id, user: user.id }, { $set: { readAt: new Date() } }, { returnDocument: 'after' }).lean();
  if (!n) throw notFound('Notification');
  return toNotificationDto(n);
});

import { CATEGORIES } from '@civicsense/shared-types';
import { createUserSchema, departmentSchema, listComplaintsQuery, pageQuery, settingsSchema, slaSchema, updateUserSchema, wardSchema } from '@civicsense/validation';
import { Router } from 'express';
import { z } from 'zod';
import { scanSla } from '../ai/agents/sla';
import { AuditLog, Complaint, Department, SlaConfig, User, Ward } from '../db/models';
import { badRequest, conflict, notFound } from '../lib/errors';
import { idParams, Reply, route } from '../openapi/route';
import { disconnectUser } from '../realtime';
import * as analytics from './analytics.service';
import { audit } from './audit';
import { hashPassword, revokeAllSessions, toUserDto } from './auth.service';
import { escapeRegex, list } from './complaints.service';
import { predictions } from './predictions';
import { getSettings, updateSettings } from './settings';

export const adminRoutes = Router();
const A = '/api/v1/admin';
const STAFF = ['ADMIN', 'SUPER_ADMIN'] as const;
const staff = { auth: 'required', roles: [...STAFF], tag: 'Admin' } as const;
const root = { auth: 'required', roles: ['SUPER_ADMIN'], tag: 'Super admin' } as const;
const superOnly = { ...root, roles: [...root.roles] };

route(adminRoutes, A, { ...staff, method: 'get', path: '/dashboard', summary: 'Operational dashboard, computed from stored complaints', query: z.object({ days: z.coerce.number().int().min(7).max(180).default(30) }) }, ({ query }) => analytics.dashboard(new Date(), query.days));
route(adminRoutes, A, { ...staff, method: 'get', path: '/analytics', summary: 'Repeat locations and experimental predictions with their measured error' }, async () => {
  const flags = (await getSettings()).flags;
  return { repeatLocations: await analytics.repeatLocations(), predictions: flags.predictive_analytics ? await predictions() : null };
});
route(adminRoutes, A, { ...staff, method: 'get', path: '/ai-performance', summary: 'AI usage, cost estimate and override rate' }, () => analytics.aiPerformance());
route(adminRoutes, A, { ...staff, method: 'post', path: '/sla-scan', summary: 'Run the service-level check now' }, () => scanSla());
route(adminRoutes, A, { ...staff, method: 'get', path: '/workers', summary: 'Field workers with their current workload' }, async () => (await analytics.dashboard()).workers);

/** Quotes every cell and defuses leading formula characters, which spreadsheets would otherwise execute. */
export const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : String(v);
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`;
};
route(adminRoutes, A, { ...staff, method: 'get', path: '/reports/complaints.csv', summary: 'Export up to 5,000 filtered complaints as CSV', query: listComplaintsQuery }, async ({ query, user, res, requestId }) => {
  const rows: Awaited<ReturnType<typeof list>>['items'] = [];
  for (let page = 1; page <= 50; page++) {
    const r = await list({ ...query, scope: 'all', page, limit: 100 }, user);
    rows.push(...r.items);
    if (page >= r.meta.totalPages) break;
  }
  await audit({ actor: user, action: 'report.export', entity: 'Complaint', after: { rows: rows.length }, requestId });
  const head = ['ticket', 'title', 'category', 'severity', 'status', 'ward', 'department', 'support', 'sla', 'created', 'demo'];
  const lines = rows.map((c) => [c.ticket, c.title, c.category, c.severity, c.status, c.ward?.name, c.department?.name, c.supportCount, c.slaState, c.createdAt, c.isDemo].map(csvCell).join(','));
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="complaints.csv"' }).send(`\uFEFF${[head.join(','), ...lines].join('\r\n')}`);
});

route(adminRoutes, A, { ...superOnly, method: 'get', path: '/audit-logs', summary: 'Audit trail', query: z.object({ ...pageQuery, action: z.string().max(60).optional(), entityId: z.string().max(40).optional() }) }, async ({ query }) => {
  const f = { ...(query.action ? { action: new RegExp(`^${escapeRegex(query.action)}`) } : {}), ...(query.entityId ? { entityId: query.entityId } : {}) };
  const [items, total] = await Promise.all([
    AuditLog.find(f).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).populate<{ actor: { name: string } | null }>('actor', 'name').lean(),
    AuditLog.countDocuments(f),
  ]);
  return new Reply(
    items.map((a) => ({ id: String(a._id), at: a.createdAt, actor: a.actor?.name ?? null, actorRole: a.actorRole, action: a.action, entity: a.entity, entityId: a.entityId, before: a.before, after: a.after, reason: a.reason })),
    { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  );
});

/* users */
route(adminRoutes, A, { ...superOnly, method: 'get', path: '/users', summary: 'List accounts', query: z.object({ ...pageQuery, role: z.string().max(20).optional(), q: z.string().max(100).optional() }) }, async ({ query }) => {
  const re = query.q ? new RegExp(escapeRegex(query.q), 'i') : null;
  const f = { deletedAt: null, ...(query.role ? { role: query.role as never } : {}), ...(re ? { $or: [{ name: re }, { email: re }] } : {}) };
  const [items, total] = await Promise.all([User.find(f).sort({ role: 1, name: 1 }).skip((query.page - 1) * query.limit).limit(query.limit).populate('department'), User.countDocuments(f)]);
  return new Reply(items.map(toUserDto), { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) });
});
async function assertDepartment(role: string | undefined, id: string | null | undefined) {
  if (role === 'FIELD_WORKER' && !id) throw badRequest('DEPARTMENT_REQUIRED', 'Field workers need a department');
  if (id && !(await Department.exists({ _id: id }))) throw notFound('Department');
}
route(adminRoutes, A, { ...superOnly, method: 'post', path: '/users', summary: 'Create a staff or citizen account', body: createUserSchema, status: 201 }, async ({ body, user, requestId }) => {
  await assertDepartment(body.role, body.departmentId);
  if (await User.exists({ email: body.email })) throw conflict('EMAIL_IN_USE', 'An account with this email already exists');
  const u = await User.create({ name: body.name, email: body.email, role: body.role, department: body.departmentId ?? null, passwordHash: await hashPassword(body.password) });
  await audit({ actor: user, action: 'user.create', entity: 'User', entityId: String(u._id), after: { role: body.role }, requestId });
  return toUserDto(await u.populate('department'));
});
route(adminRoutes, A, { ...superOnly, method: 'patch', path: '/users/:id', summary: 'Change role, department or active state', params: idParams, body: updateUserSchema }, async ({ params, body, user, requestId }) => {
  if (params.id === user.id) throw conflict('SELF_CHANGE', 'You cannot change your own role or access');
  const u = await User.findOne({ _id: params.id, deletedAt: null });
  if (!u) throw notFound('User');
  const department = body.departmentId === undefined ? (u.department ? String(u.department) : null) : body.departmentId;
  await assertDepartment(body.role ?? u.role, department);
  const before = { role: u.role, isActive: u.isActive, department: u.department };
  u.set({ role: body.role ?? u.role, isActive: body.isActive ?? u.isActive, department });
  await u.save();
  if (before.role !== u.role || !u.isActive) {
    await revokeAllSessions(params.id);
    disconnectUser(params.id);
  }
  await audit({ actor: user, action: 'user.update', entity: 'User', entityId: params.id, before, after: { role: u.role, isActive: u.isActive, department }, requestId });
  return toUserDto(await u.populate('department'));
});

/* configuration */
route(adminRoutes, A, { ...superOnly, method: 'patch', path: '/departments/:id', summary: 'Update a department', params: idParams, body: departmentSchema }, async ({ params, body, user, requestId }) => {
  const before = await Department.findByIdAndUpdate(params.id, { $set: body }).lean();
  if (!before) throw notFound('Department');
  await audit({ actor: user, action: 'department.update', entity: 'Department', entityId: params.id, before: { name: before.name, isActive: before.isActive }, after: body, requestId });
  return Department.findById(params.id).lean();
});
route(adminRoutes, A, { ...superOnly, method: 'put', path: '/wards', summary: 'Create or replace a ward boundary, then re-map affected complaints', body: wardSchema }, async ({ body, user, requestId }) => {
  let ward;
  try {
    ward = await Ward.findOneAndUpdate({ city: 'Bengaluru', number: body.number }, { $set: { ...body, isSample: false } }, { upsert: true, returnDocument: 'after', runValidators: true });
  } catch (e) {
    if (/geo|loop|polygon/i.test((e as Error).message)) throw badRequest('INVALID_BOUNDARY', 'The boundary is not a valid polygon');
    throw e;
  }
  await Complaint.updateMany({ ward: ward._id }, { $set: { ward: null } });
  const moved = await Complaint.updateMany({ location: { $geoWithin: { $geometry: body.boundary } } }, { $set: { ward: ward._id } });
  await audit({ actor: user, action: 'ward.upsert', entity: 'Ward', entityId: String(ward._id), after: { number: body.number, name: body.name }, requestId });
  return { id: String(ward._id), number: ward.number, name: ward.name, complaintsMapped: moved.modifiedCount };
});
route(adminRoutes, A, { ...staff, method: 'get', path: '/sla', summary: 'Service-level targets in hours' }, async () => (await SlaConfig.find().sort({ category: 1 }).lean()).map((s) => ({ category: s.category, hours: s.hours })));
route(adminRoutes, A, { ...superOnly, method: 'put', path: '/sla/:category', summary: 'Set targets for new complaints in a category', params: z.object({ category: z.enum(CATEGORIES) }), body: slaSchema }, async ({ params, body, user, requestId }) => {
  const before = await SlaConfig.findOneAndUpdate({ category: params.category }, { $set: { hours: body.hours } }, { upsert: true }).lean();
  await audit({ actor: user, action: 'sla.update', entity: 'SlaConfig', entityId: params.category, before: before?.hours, after: body.hours, requestId });
  return { category: params.category, hours: body.hours };
});
route(adminRoutes, A, { ...superOnly, method: 'get', path: '/settings', summary: 'Feature flags and AI limits' }, () => getSettings());
route(adminRoutes, A, { ...superOnly, method: 'patch', path: '/settings', summary: 'Change feature flags and AI limits', body: settingsSchema, example: { flags: { predictive_analytics: false } } }, async ({ body, user, requestId }) => {
  const before = await getSettings();
  const after = await updateSettings(body);
  await audit({ actor: user, action: 'settings.update', entity: 'Setting', entityId: 'platform', before, after, requestId });
  return after;
});

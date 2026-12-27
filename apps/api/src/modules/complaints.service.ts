import {
  type Category, CATEGORY_DEPARTMENT, type ComplaintDetailDto, type ComplaintStatus, type Severity, STATUS_LABELS,
} from '@civicsense/shared-types';
import { checkTransition, type createComplaintSchema, type listComplaintsQuery, resolveActors } from '@civicsense/validation';
import mongoose, { type QueryFilter } from 'mongoose';
import type { z } from 'zod';
import { findWard } from '../ai/agents/routing';
import { slaDueAt } from '../ai/agents/sla';
import {
  AIAnalysis, Assignment, Comment, Complaint, type ComplaintDoc, Department, Feedback, nextTicket, ResolutionEvidence, StatusHistory, SupportVote, User,
} from '../db/models';
import { AppError, badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { distanceMeters, nearFilter, point } from '../lib/geo';
import { queue } from '../queue';
import { emitToAdmins, emitToComplaint } from '../realtime';
import { claimPhotos } from '../storage/images';
import { audit } from './audit';
import type { AuthUser } from './auth.service';
import { canView, hasFullAccess, isAdmin, isAssignedWorker, isOwner, isPublic, PUBLIC_STATUS_FILTER } from './complaints.access';
import { toDetail, toSummaries } from './complaints.serialize';
import { notify } from './notifications.service';
import { getSettings } from './settings';

type CreateInput = z.output<typeof createComplaintSchema>;
type ListInput = z.output<typeof listComplaintsQuery>;
type Via = 'assign' | 'resolve' | 'merge';
export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Loads a complaint the viewer may see. Anything else is reported as missing so ids cannot be probed. */
async function load(id: string, viewer?: AuthUser): Promise<ComplaintDoc> {
  const c = await Complaint.findOne({ _id: id, deletedAt: null }).lean<ComplaintDoc>();
  if (!c || !canView(c, viewer)) throw notFound('Complaint');
  return c;
}
async function loadFull(id: string, viewer: AuthUser) {
  const c = await load(id, viewer);
  if (!hasFullAccess(c, viewer)) throw forbidden();
  return c;
}
const adminIds = async () =>
  (await User.find({ role: { $in: ['ADMIN', 'SUPER_ADMIN'] }, isActive: true, deletedAt: null }).select('_id').lean()).map((u) => String(u._id));

async function record(c: ComplaintDoc, from: ComplaintStatus | null, to: ComplaintStatus, actor: AuthUser, note?: string) {
  await StatusHistory.create({ complaint: c._id, from, to, actor: actor.id, actorRole: actor.role, note: note || undefined });
  const id = String(c._id);
  emitToComplaint(id, 'complaint:updated', { id, status: to, at: new Date().toISOString() });
  if (to !== 'DRAFT') emitToAdmins('admin:activity', { id, ticket: c.ticket, status: to });
}

export async function create(input: CreateInput, user: AuthUser): Promise<{ complaint: ComplaintDetailDto; created: boolean }> {
  if (input.clientRequestId) {
    const existing = await Complaint.findOne({ reporter: user.id, clientRequestId: input.clientRequestId }).lean<ComplaintDoc>();
    if (existing) return { complaint: await toDetail(existing, user), created: false };
  }
  const analysis = input.analysisId ? await AIAnalysis.findOne({ _id: input.analysisId, owner: user.id }).lean() : null;
  if (input.analysisId && !analysis) throw notFound('Analysis');

  const _id = new mongoose.Types.ObjectId();
  await claimPhotos(user.id, input.photoIds, String(_id));
  const [ward, department, ticket] = await Promise.all([findWard(input.lat, input.lng), departmentFor(input.category), nextTicket()]);
  const now = new Date();
  const status: ComplaintStatus = input.asDraft ? 'DRAFT' : 'SUBMITTED';
  const r = analysis?.result;
  let doc: ComplaintDoc;
  try {
    doc = (
      await Complaint.create({
        _id,
        ticket,
        reporter: user.id,
        title: input.title,
        description: input.description,
        category: input.category,
        severity: input.severity,
        status,
        location: point(input.lat, input.lng),
        address: input.address || undefined,
        ward: ward?._id ?? null,
        department,
        photos: [...new Set(input.photoIds)],
        photosPublic: input.photosPublic,
        channel: input.channel,
        clientRequestId: input.clientRequestId,
        analysis: analysis?._id ?? null,
        aiOverridden: Boolean(r && (r.category !== input.category || r.severity !== input.severity)),
        submittedAt: input.asDraft ? null : now,
        slaDueAt: input.asDraft ? null : await slaDueAt(input.category, input.severity, now),
      })
    ).toObject();
  } catch (e) {
    // Two retries of the same offline draft can race past the check above; the unique index settles it.
    if ((e as { code?: number }).code === 11000 && input.clientRequestId) {
      const existing = await Complaint.findOne({ reporter: user.id, clientRequestId: input.clientRequestId }).lean<ComplaintDoc>();
      if (existing) return { complaint: await toDetail(existing, user), created: false };
    }
    throw e;
  }
  await record(doc, null, status, user);
  await queue().add('embed-complaint', { complaintId: String(_id) });
  if (!input.asDraft) await announceSubmission(doc, user);
  return { complaint: await toDetail(doc, user), created: true };
}

async function departmentFor(category: Category) {
  return (await Department.findOne({ code: CATEGORY_DEPARTMENT[category] }).select('_id').lean())?._id ?? null;
}

async function announceSubmission(c: ComplaintDoc, user: AuthUser) {
  const id = String(c._id);
  await notify([user.id], { type: 'COMPLAINT_SUBMITTED', title: `Report received: ${c.ticket}`, body: `We will let you know when "${c.title}" is reviewed.`, complaintId: id });
  await notify(await adminIds(), { type: 'NEW_COMPLAINT', title: `New ${c.severity.toLowerCase()} report: ${c.ticket}`, body: c.title, complaintId: id });
}

export async function updateDraft(id: string, patch: Partial<CreateInput>, user: AuthUser) {
  const c = await load(id, user);
  if (!isOwner(c, user)) throw forbidden();
  const { lat, lng, ...rest } = patch;
  const set: Record<string, unknown> = { ...rest };
  if ((lat === undefined) !== (lng === undefined)) throw badRequest('INVALID_LOCATION', 'Send lat and lng together');
  if (lat !== undefined && lng !== undefined) {
    set.location = point(lat, lng);
    set.ward = (await findWard(lat, lng))?._id ?? null;
  }
  if (patch.category) set.department = await departmentFor(patch.category);
  const updated = await Complaint.findOneAndUpdate({ _id: id, status: 'DRAFT' }, { $set: set }, { returnDocument: 'after', runValidators: true }).lean<ComplaintDoc>();
  if (!updated) throw conflict('NOT_A_DRAFT', 'Only drafts can be edited');
  await queue().add('embed-complaint', { complaintId: id });
  return toDetail(updated, user);
}

export async function get(id: string, user?: AuthUser) {
  return toDetail(await load(id, user), user);
}

export async function list(q: ListInput, user: AuthUser | undefined) {
  const scope = q.scope ?? (isAdmin(user) ? 'all' : user?.role === 'FIELD_WORKER' ? 'assigned' : user ? 'mine' : 'public');
  const filter: QueryFilter<ComplaintDoc> = { deletedAt: null };
  if (scope === 'all') {
    if (!isAdmin(user)) throw forbidden();
    filter.status = { $ne: 'DRAFT' };
  } else if (scope === 'mine') {
    if (!user) throw forbidden();
    filter.reporter = user.id;
  } else if (scope === 'assigned') {
    if (user?.role !== 'FIELD_WORKER') throw forbidden();
    filter.assignedWorker = user.id;
  } else filter.status = PUBLIC_STATUS_FILTER;

  const and: QueryFilter<ComplaintDoc>[] = [];
  if (q.status) and.push({ status: { $in: q.status } });
  if (q.category) filter.category = { $in: q.category };
  if (q.severity) filter.severity = { $in: q.severity };
  if (q.ward) filter.ward = q.ward;
  if (q.department) filter.department = q.department;
  if (q.from || q.to) filter.createdAt = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
  if (q.slaState === 'BREACHED') and.push({ slaDueAt: { $lt: new Date() }, status: { $nin: ['RESOLVED', 'CLOSED', 'REJECTED', 'DUPLICATE', 'DRAFT'] } });
  if (q.slaState === 'AT_RISK') and.push({ slaWarned: true, slaBreached: false, status: { $nin: ['RESOLVED', 'CLOSED', 'REJECTED', 'DUPLICATE', 'DRAFT'] } });
  if (q.q) {
    const re = new RegExp(escapeRegex(q.q), 'i');
    and.push({ $or: [{ title: re }, { description: re }, { ticket: re }] });
  }
  const near = q.lat !== undefined && q.lng !== undefined;
  if (near) filter.location = nearFilter(q.lat!, q.lng!, q.radius);
  if (and.length) filter.$and = and;

  const sort: Record<typeof q.sort, [string, 1 | -1][]> = {
    newest: [['createdAt', -1]],
    oldest: [['createdAt', 1]],
    severity: [['severityRank', -1], ['createdAt', -1]],
    support: [['supportCount', -1], ['createdAt', -1]],
    sla: [['slaDueAt', 1]],
  };
  const [total, docs] = await Promise.all([
    Complaint.countDocuments(filter),
    q.sort === 'severity'
      ? Complaint.aggregate<ComplaintDoc>([
          { $match: Complaint.find(filter).cast(Complaint) as Record<string, unknown> },
          { $addFields: { severityRank: { $indexOfArray: [['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], '$severity'] } } },
          { $sort: { severityRank: -1, createdAt: -1, _id: -1 } },
          { $skip: (q.page - 1) * q.limit },
          { $limit: q.limit },
        ])
      : Complaint.find(filter).sort([...sort[q.sort], ['_id', -1]]).skip((q.page - 1) * q.limit).limit(q.limit).lean<ComplaintDoc[]>(),
  ]);
  const withDistance = near
    ? docs.map((d) => ({ ...d, distance: distanceMeters(point(q.lat!, q.lng!), d.location) }))
    : docs;
  return {
    items: await toSummaries(withDistance, { viewer: user, publicView: scope === 'public' }),
    meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) },
  };
}

const REASONS = {
  INVALID_TRANSITION: [409, 'That status change is not possible from the current status'],
  FORBIDDEN_TRANSITION: [403, 'You cannot make this status change'],
  NOTE_REQUIRED: [400, 'Add a note explaining this change'],
  WRONG_ENDPOINT: [400, 'This change needs its own action (assign, resolve or merge)'],
} as const;

/** The only way a complaint changes status. The update is conditional on the status that was checked. */
async function transition(c: ComplaintDoc, to: ComplaintStatus, user: AuthUser, opts: { note?: string; via?: Via; set?: Record<string, unknown> } = {}) {
  const actors = resolveActors({ role: user.role, isOwner: isOwner(c, user), isAssignedWorker: isAssignedWorker(c, user) });
  const check = checkTransition(c.status, to, actors, { note: opts.note, via: opts.via });
  if (!check.ok) {
    const [status, message] = REASONS[check.reason];
    throw new AppError(status, check.reason, message, { from: c.status, to });
  }
  const now = new Date();
  const set: Record<string, unknown> = { status: to, ...opts.set };
  if (to === 'SUBMITTED') Object.assign(set, { submittedAt: now, slaDueAt: await slaDueAt(c.category, c.severity, now) });
  if (c.status === 'SUBMITTED' && !c.firstResponseAt) set.firstResponseAt = now;
  if (to === 'RESOLVED') Object.assign(set, { resolvedAt: now, escalation: null });
  if (to === 'REOPENED') {
    Object.assign(set, { resolvedAt: null, slaBreached: false, slaWarned: false, escalation: null, slaDueAt: await slaDueAt(c.category, c.severity, now) });
  }
  const updated = await Complaint.findOneAndUpdate({ _id: c._id, status: c.status }, { $set: set }, { returnDocument: 'after' }).lean<ComplaintDoc>();
  if (!updated) throw conflict('STALE_STATUS', 'This complaint was just changed by someone else. Reload and try again.');
  await record(updated, c.status, to, user, opts.note);
  return updated;
}

async function tellOwner(c: ComplaintDoc, to: ComplaintStatus, actor: AuthUser, note?: string) {
  if (!c.reporter || String(c.reporter) === actor.id) return;
  await notify([String(c.reporter)], {
    type: 'STATUS_CHANGED',
    title: `${c.ticket}: ${STATUS_LABELS[to]}`,
    body: note ? `${c.title}. ${note}` : c.title,
    complaintId: String(c._id),
  });
}

export async function changeStatus(id: string, to: ComplaintStatus, note: string | undefined, user: AuthUser, requestId?: string) {
  const c = await load(id, user);
  if (to === 'REOPENED' && c.resolvedAt) {
    const { reopenWindowDays } = await getSettings();
    if (Date.now() - c.resolvedAt.getTime() > reopenWindowDays * 86_400_000) {
      throw conflict('REOPEN_WINDOW_PASSED', `Complaints can be reopened within ${reopenWindowDays} days. Please file a new report.`);
    }
  }
  const updated = await transition(c, to, user, { note });
  if (c.status === 'DRAFT') await announceSubmission(updated, user);
  else await tellOwner(updated, to, user, note);
  if (to === 'REOPENED') await notify(await adminIds(), { type: 'REOPENED', title: `Reopened: ${c.ticket}`, body: note ?? c.title, complaintId: id });
  if (c.status === 'RESOLUTION_SUBMITTED' && to === 'IN_PROGRESS' && c.assignedWorker) {
    await notify([String(c.assignedWorker)], { type: 'REWORK_REQUESTED', title: `More work needed: ${c.ticket}`, body: note!, complaintId: id });
  }
  if (isAdmin(user)) await audit({ actor: user, action: 'complaint.status', entity: 'Complaint', entityId: id, before: c.status, after: to, reason: note, requestId });
  return toDetail(updated, user);
}

export async function assign(id: string, input: { workerId: string; departmentId?: string; note?: string }, user: AuthUser, requestId?: string) {
  const c = await load(id, user);
  const worker = await User.findOne({ _id: input.workerId, role: 'FIELD_WORKER', isActive: true, deletedAt: null }).lean();
  if (!worker) throw notFound('Field worker');
  if (input.departmentId && !(await Department.exists({ _id: input.departmentId, isActive: true }))) throw notFound('Department');
  const department = input.departmentId ?? c.department ?? null;
  const set = { assignedWorker: worker._id, department };
  let updated: ComplaintDoc;
  if (c.status === 'ASSIGNED' || c.status === 'IN_PROGRESS') {
    // Handing work to someone else keeps the status, so it is recorded as an assignment and not a transition.
    if (String(c.assignedWorker) === input.workerId) throw conflict('ALREADY_ASSIGNED', 'This worker already has the complaint');
    const r = await Complaint.findOneAndUpdate({ _id: id, status: c.status }, { $set: set }, { returnDocument: 'after' }).lean<ComplaintDoc>();
    if (!r) throw conflict('STALE_STATUS', 'This complaint was just changed by someone else. Reload and try again.');
    updated = r;
    emitToComplaint(id, 'complaint:updated', { id, status: r.status, at: new Date().toISOString() });
  } else {
    updated = await transition(c, 'ASSIGNED', user, { note: input.note, via: 'assign', set });
    await tellOwner(updated, 'ASSIGNED', user);
  }
  await Assignment.updateMany({ complaint: id, active: true }, { $set: { active: false } });
  await Assignment.create({ complaint: id, worker: worker._id, assignedBy: user.id, department, note: input.note });
  await notify([input.workerId], { type: 'TASK_ASSIGNED', title: `New task: ${c.ticket}`, body: c.title, complaintId: id });
  await audit({ actor: user, action: 'complaint.assign', entity: 'Complaint', entityId: id, before: c.assignedWorker, after: input.workerId, reason: input.note, requestId });
  return toDetail(updated, user);
}

export async function resolve(id: string, input: { notes: string; beforePhotoIds: string[]; afterPhotoIds: string[] }, user: AuthUser) {
  const c = await loadFull(id, user);
  const actors = resolveActors({ role: user.role, isOwner: isOwner(c, user), isAssignedWorker: isAssignedWorker(c, user) });
  const check = checkTransition(c.status, 'RESOLUTION_SUBMITTED', actors, { via: 'resolve' });
  if (!check.ok) throw new AppError(REASONS[check.reason][0], check.reason, REASONS[check.reason][1]);
  await claimPhotos(user.id, [...input.beforePhotoIds, ...input.afterPhotoIds], id);
  const updated = await transition(c, 'RESOLUTION_SUBMITTED', user, { note: input.notes.slice(0, 1000), via: 'resolve' });
  const ev = await ResolutionEvidence.create({ complaint: id, worker: user.id, notes: input.notes, before: input.beforePhotoIds, after: input.afterPhotoIds });
  await queue().add('verify-resolution', { evidenceId: String(ev._id) });
  await tellOwner(updated, 'RESOLUTION_SUBMITTED', user);
  await notify(await adminIds(), { type: 'VERIFY_RESOLUTION', title: `Ready to verify: ${c.ticket}`, body: c.title, complaintId: id });
  return toDetail(updated, user);
}

/** Links a report to another one. The original stays, with its own history, and can be restored. */
export async function merge(id: string, targetId: string, note: string | undefined, user: AuthUser, requestId?: string) {
  if (id === targetId) throw badRequest('INVALID_TARGET', 'A complaint cannot be a duplicate of itself');
  const [c, target] = await Promise.all([load(id, user), load(targetId, user)]);
  if (!isPublic(target)) throw badRequest('INVALID_TARGET', 'Choose an active complaint as the main report');
  const updated = await transition(c, 'DUPLICATE', user, { note: note || `Linked to ${target.ticket}`, via: 'merge', set: { duplicateOf: target._id } });
  if (c.reporter && String(c.reporter) !== String(target.reporter)) await addVote(String(target._id), String(c.reporter));
  await tellOwner(updated, 'DUPLICATE', user, `Your report was linked to ${target.ticket} and counted as support for it.`);
  await audit({ actor: user, action: 'complaint.merge', entity: 'Complaint', entityId: id, after: targetId, reason: note, requestId });
  return toDetail(updated, user);
}

export async function overrideClassification(
  id: string, input: { category?: Category; severity?: Severity; departmentId?: string; reason: string }, user: AuthUser, requestId?: string,
) {
  const c = await load(id, user);
  if (['DRAFT', 'CLOSED', 'REJECTED', 'DUPLICATE'].includes(c.status)) throw conflict('NOT_EDITABLE', 'This complaint can no longer be reclassified');
  if (input.departmentId && !(await Department.exists({ _id: input.departmentId }))) throw notFound('Department');
  const category = input.category ?? c.category;
  const severity = input.severity ?? c.severity;
  const department = input.departmentId ?? (input.category ? await departmentFor(category) : c.department);
  const due = await slaDueAt(category, severity, c.submittedAt ?? c.createdAt);
  const updated = await Complaint.findOneAndUpdate(
    { _id: id },
    { $set: { category, severity, department, aiOverridden: Boolean(c.analysis), slaDueAt: due, slaBreached: false, slaWarned: false, escalation: null } },
    { returnDocument: 'after' },
  ).lean<ComplaintDoc>();
  await audit({
    actor: user, action: 'complaint.classification_override', entity: 'Complaint', entityId: id, reason: input.reason, requestId,
    before: { category: c.category, severity: c.severity, department: c.department }, after: { category, severity, department },
  });
  emitToComplaint(id, 'complaint:updated', { id, status: c.status, at: new Date().toISOString() });
  return toDetail(updated!, user);
}

export async function comment(id: string, body: string, internal: boolean, user: AuthUser) {
  const c = await loadFull(id, user);
  if (internal && user.role === 'CITIZEN') throw forbidden('Only staff can add internal notes');
  await Comment.create({ complaint: id, author: user.id, authorRole: user.role, body, internal });
  emitToComplaint(id, 'complaint:comment', { id });
  const audience = [c.assignedWorker, internal ? null : c.reporter].filter((x) => x && String(x) !== user.id).map(String);
  await notify(audience, { type: 'COMMENT', title: `New ${internal ? 'internal note' : 'comment'} on ${c.ticket}`, body, complaintId: id });
  return toDetail(c, user);
}

async function addVote(complaint: string, user: string) {
  try {
    await SupportVote.create({ complaint, user });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return false;
    throw e;
  }
  await Complaint.updateOne({ _id: complaint }, { $inc: { supportCount: 1 } });
  return true;
}

export async function support(id: string, user: AuthUser) {
  const c = await load(id, user);
  if (isOwner(c, user)) throw conflict('OWN_COMPLAINT', 'You reported this issue, so your support is already counted');
  if (!isPublic(c) || ['CLOSED', 'RESOLVED'].includes(c.status)) throw conflict('NOT_OPEN', 'This complaint is no longer open for support');
  const removed = await SupportVote.findOneAndDelete({ complaint: id, user: user.id });
  if (removed) await Complaint.updateOne({ _id: id, supportCount: { $gt: 0 } }, { $inc: { supportCount: -1 } });
  else await addVote(id, user.id);
  const now = await Complaint.findById(id).select('supportCount').lean();
  return { supported: !removed, supportCount: now!.supportCount };
}

export async function giveFeedback(id: string, rating: number, text: string | undefined, user: AuthUser) {
  const c = await load(id, user);
  if (!isOwner(c, user)) throw forbidden('Only the person who reported this can rate it');
  if (c.status !== 'RESOLVED' && c.status !== 'CLOSED') throw conflict('NOT_RESOLVED', 'You can rate this once it is resolved');
  try {
    await Feedback.create({ complaint: id, user: user.id, rating, comment: text });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw conflict('ALREADY_RATED', 'You have already rated this resolution');
    throw e;
  }
  return toDetail(c, user);
}

import {
  type ComplaintDetailDto, type ComplaintStatus, type ComplaintSummaryDto, type PhotoDto, type SlaState, TERMINAL_STATUSES,
} from '@civicsense/shared-types';
import { allowedTransitions, resolveActors } from '@civicsense/validation';
import type { Types } from 'mongoose';
import { AT_RISK_FRACTION } from '../ai/agents/sla';
import {
  AIAnalysis, Assignment, Attachment, Comment, Complaint, type ComplaintDoc, Department, Feedback, ResolutionEvidence, StatusHistory,
  SupportVote, User, Ward,
} from '../db/models';
import { blur } from '../lib/geo';
import { toPhotoDto } from '../storage/images';
import type { AuthUser } from './auth.service';
import { hasFullAccess, isAdmin, isAssignedWorker, isOwner, photosReviewed } from './complaints.access';

const uniq = (ids: (Types.ObjectId | null | undefined)[]) => [...new Set(ids.filter(Boolean).map(String))];
async function lookup<T extends { _id: Types.ObjectId }>(q: Promise<T[]>) {
  return new Map((await q).map((d) => [String(d._id), d]));
}

export function slaState(c: Pick<ComplaintDoc, 'slaDueAt' | 'status' | 'resolvedAt' | 'submittedAt' | 'createdAt'>, now = Date.now()): SlaState {
  if (!c.slaDueAt || c.status === 'DRAFT' || c.status === 'REJECTED' || c.status === 'DUPLICATE') return 'NONE';
  const due = c.slaDueAt.getTime();
  if (TERMINAL_STATUSES.includes(c.status)) return (c.resolvedAt?.getTime() ?? 0) <= due ? 'MET' : 'MISSED';
  if (now > due) return 'BREACHED';
  const start = (c.submittedAt ?? c.createdAt).getTime();
  return due - now < (due - start) * AT_RISK_FRACTION ? 'AT_RISK' : 'ON_TRACK';
}

export async function toSummaries(
  docs: (ComplaintDoc & { distance?: number })[],
  opts: { viewer?: AuthUser; publicView?: boolean } = {},
): Promise<ComplaintSummaryDto[]> {
  const [wards, depts, photos] = await Promise.all([
    lookup(Ward.find({ _id: { $in: uniq(docs.map((d) => d.ward)) } }).select('name number').lean()),
    lookup(Department.find({ _id: { $in: uniq(docs.map((d) => d.department)) } }).select('code name').lean()),
    lookup(Attachment.find({ _id: { $in: uniq(docs.map((d) => d.photos[0])) } }).lean()),
  ]);
  return Promise.all(
    docs.map(async (c) => {
      const full = !opts.publicView && hasFullAccess(c, opts.viewer);
      const [lng, lat] = c.location.coordinates;
      const ward = c.ward && wards.get(String(c.ward));
      const dept = c.department && depts.get(String(c.department));
      const photo = c.photos[0] && photos.get(String(c.photos[0]));
      const showPhoto = photo && (full || (c.photosPublic && photosReviewed(c.status)));
      return {
        id: String(c._id),
        ticket: c.ticket,
        title: c.title,
        description: c.description,
        category: c.category,
        severity: c.severity,
        status: c.status,
        location: full ? { lat, lng, approximate: false, address: c.address } : { lat: blur(lat), lng: blur(lng), approximate: true },
        ward: ward ? { id: String(ward._id), name: ward.name, number: ward.number } : null,
        department: dept ? { id: String(dept._id), code: dept.code, name: dept.name } : null,
        supportCount: c.supportCount,
        photo: showPhoto ? await toPhotoDto(photo) : null,
        slaState: slaState(c),
        slaDueAt: full ? (c.slaDueAt?.toISOString() ?? null) : null,
        isDemo: c.isDemo,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        ...(c.distance !== undefined ? { distanceMeters: Math.round(c.distance / 10) * 10 } : {}),
      };
    }),
  );
}

export async function toDetail(c: ComplaintDoc, viewer?: AuthUser): Promise<ComplaintDetailDto> {
  const full = hasFullAccess(c, viewer);
  const staff = isAdmin(viewer) || isAssignedWorker(c, viewer);
  const owner = isOwner(c, viewer);
  const [summary] = await toSummaries([c], { viewer });
  const [history, comments, evidence, assignments, analysis, vote, feedback, duplicateOf] = await Promise.all([
    StatusHistory.find({ complaint: c._id }).sort({ createdAt: 1, _id: 1 }).lean(),
    full ? Comment.find({ complaint: c._id, ...(staff ? {} : { internal: false }) }).sort({ createdAt: 1 }).lean() : [],
    full ? ResolutionEvidence.find({ complaint: c._id }).sort({ createdAt: -1 }).lean() : [],
    isAdmin(viewer) ? Assignment.find({ complaint: c._id }).sort({ createdAt: -1 }).lean() : [],
    full && c.analysis ? AIAnalysis.findById(c.analysis).lean() : null,
    viewer ? SupportVote.exists({ complaint: c._id, user: viewer.id }) : null,
    full ? Feedback.findOne({ complaint: c._id }).lean() : null,
    full && c.duplicateOf ? Complaint.findById(c.duplicateOf).select('ticket').lean() : null,
  ]);
  const people = await lookup(
    User.find({
      _id: { $in: uniq([...history.map((h) => h.actor), ...comments.map((x) => x.author), ...evidence.map((e) => e.worker), ...assignments.flatMap((a) => [a.worker, a.assignedBy]), c.reporter]) },
    }).select('name').lean(),
  );
  const photoIds = uniq([...(full || (c.photosPublic && photosReviewed(c.status)) ? c.photos : []), ...evidence.flatMap((e) => [...e.before, ...e.after])]);
  const photoDocs = await Attachment.find({ _id: { $in: photoIds } }).lean();
  const photos = new Map<string, PhotoDto>(await Promise.all(photoDocs.map(async (p) => [String(p._id), await toPhotoDto(p)] as const)));
  const pick = (ids: Types.ObjectId[]) => ids.map((i) => photos.get(String(i))).filter((p): p is PhotoDto => Boolean(p));
  // Staff names are for staff. Citizens and the public see the role only.
  const name = (id: unknown) => people.get(String(id))?.name;
  const publicName = (id: unknown, role: string) =>
    staff || (viewer && String(id) === viewer.id) ? (name(id) ?? 'Deleted user') : role === 'CITIZEN' ? 'Citizen' : role === 'FIELD_WORKER' ? 'Field worker' : 'Administrator';

  const actors = resolveActors({ role: viewer?.role ?? 'CITIZEN', isOwner: owner, isAssignedWorker: isAssignedWorker(c, viewer) });
  const next = viewer ? allowedTransitions(c.status, actors) : [];
  return {
    ...summary!,
    photos: pick(c.photos),
    timeline: history.map((h) => ({
      id: String(h._id),
      from: h.from,
      to: h.to,
      note: full ? h.note : undefined,
      actorRole: h.actorRole,
      actorName: staff && h.actor ? (name(h.actor) ?? 'Deleted user') : undefined,
      at: h.createdAt.toISOString(),
    })),
    comments: comments.map((x) => ({
      id: String(x._id), body: x.body, internal: x.internal, authorRole: x.authorRole,
      authorName: publicName(x.author, x.authorRole), createdAt: x.createdAt.toISOString(),
    })),
    evidence: evidence.map((e) => ({
      id: String(e._id), notes: e.notes, before: pick(e.before), after: pick(e.after),
      submittedByName: publicName(e.worker, 'FIELD_WORKER'), createdAt: e.createdAt.toISOString(),
      verification: isAdmin(viewer) ? e.verification : undefined,
    })),
    viewer: {
      isOwner: owner,
      hasSupported: Boolean(vote),
      allowedTransitions: next,
      canAssign: isAdmin(viewer) && (['VERIFIED', 'REOPENED', 'ESCALATED', 'ASSIGNED', 'IN_PROGRESS'] as ComplaintStatus[]).includes(c.status),
      canSubmitResolution: isAssignedWorker(c, viewer) && c.status === 'IN_PROGRESS',
      canGiveFeedback: owner && !feedback && (c.status === 'RESOLVED' || c.status === 'CLOSED'),
    },
    photosPublic: c.photosPublic,
    ai: analysis?.result
      ? { ...analysis.result, simulated: analysis.simulated, overridden: c.aiOverridden, provider: analysis.provider }
      : undefined,
    reporter: isAdmin(viewer) && c.reporter ? { id: String(c.reporter), name: name(c.reporter) ?? 'Deleted user' } : undefined,
    assignments: isAdmin(viewer)
      ? assignments.map((a) => ({
          id: String(a._id), worker: { id: String(a.worker), name: name(a.worker) ?? 'Deleted user' },
          assignedByName: name(a.assignedBy) ?? 'Deleted user', note: a.note, active: a.active, createdAt: a.createdAt.toISOString(),
        }))
      : undefined,
    duplicateOf: duplicateOf ? { id: String(duplicateOf._id), ticket: duplicateOf.ticket } : null,
    feedback: feedback ? { rating: feedback.rating, comment: feedback.comment } : null,
    escalationRecommendation: isAdmin(viewer) && c.escalation ? { level: c.escalation.level, reason: c.escalation.reason, at: c.escalation.at.toISOString() } : null,
  };
}

import { type ComplaintStatus, type DashboardDto, OPEN_STATUSES, RESOLVED_STATUSES } from '@civicsense/shared-types';
import type { PipelineStage } from 'mongoose';
import { AiUsage, AIAnalysis, Complaint, Department, Feedback, StatusHistory, User, Ward } from '../db/models';

const TZ = 'Asia/Kolkata';
const live = { deletedAt: null, status: { $ne: 'DRAFT' } };
const round = (n: number | null | undefined, d = 1) => (n === null || n === undefined ? null : Math.round(n * 10 ** d) / 10 ** d);
const countIf = (cond: unknown) => ({ $sum: { $cond: [cond, 1, 0] } });
const isOpen = { $in: ['$status', OPEN_STATUSES] };
const isResolved = { $in: ['$status', RESOLVED_STATUSES] };
const hours = (a: string, b: string) => ({ $divide: [{ $subtract: [a, b] }, 3_600_000] });
const resolutionHours = { $cond: [{ $and: [isResolved, '$resolvedAt', '$submittedAt'] }, hours('$resolvedAt', '$submittedAt'), null] };

export async function dashboard(now = new Date(), trendDays = 30): Promise<DashboardDto> {
  const from = new Date(now.getTime() - (trendDays - 1) * 86_400_000);
  const breachedNow = { $and: [isOpen, { $ne: ['$slaDueAt', null] }, { $lt: ['$slaDueAt', now] }] };
  const day = (f: string) => ({ $dateToString: { format: '%Y-%m-%d', date: f, timezone: TZ } });
  const [facet, feedback, depts, wards, workers, recs, activity, workerLoad] = await Promise.all([
    Complaint.aggregate([
      { $match: live },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                open: countIf(isOpen),
                resolved: countIf(isResolved),
                critical: countIf({ $and: [isOpen, { $eq: ['$severity', 'CRITICAL'] }] }),
                slaBreached: countIf(breachedNow),
                awaitingReview: countIf({ $in: ['$status', ['SUBMITTED', 'REOPENED']] }),
                avgResolutionHours: { $avg: resolutionHours },
                avgFirstResponseHours: { $avg: { $cond: [{ $and: ['$firstResponseAt', '$submittedAt'] }, hours('$firstResponseAt', '$submittedAt'), null] } },
                closedWithTarget: countIf({ $and: [isResolved, '$resolvedAt', '$slaDueAt'] }),
                metTarget: countIf({ $and: [isResolved, '$resolvedAt', '$slaDueAt', { $lte: ['$resolvedAt', '$slaDueAt'] }] }),
                demo: countIf('$isDemo'),
              },
            },
          ],
          byCategory: [{ $group: { _id: '$category', count: { $sum: 1 } } }, { $sort: { count: -1 } }],
          byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
          created: [{ $match: { createdAt: { $gte: from } } }, { $group: { _id: day('$createdAt'), n: { $sum: 1 } } }],
          resolvedByDay: [{ $match: { resolvedAt: { $gte: from } } }, { $group: { _id: day('$resolvedAt'), n: { $sum: 1 } } }],
          departments: [
            {
              $group: {
                _id: '$department', total: { $sum: 1 }, open: countIf(isOpen), resolved: countIf(isResolved),
                breached: countIf(breachedNow), avgResolutionHours: { $avg: resolutionHours },
              },
            },
          ],
          wards: [{ $group: { _id: '$ward', total: { $sum: 1 }, open: countIf(isOpen), resolved: countIf(isResolved) } }, { $sort: { total: -1 } }],
        },
      } as PipelineStage,
    ]).then((r) => r[0]),
    Feedback.aggregate<{ avg: number; n: number }>([{ $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }]),
    Department.find().lean(),
    Ward.find().select('name').lean(),
    User.find({ role: 'FIELD_WORKER', isActive: true, deletedAt: null }).select('name department').lean(),
    Complaint.find({ ...live, escalation: { $ne: null }, status: { $in: OPEN_STATUSES } }).sort({ 'escalation.level': 1, slaDueAt: 1 }).limit(8).select('ticket escalation').lean(),
    StatusHistory.find({ to: { $ne: 'DRAFT' } }).sort({ createdAt: -1 }).limit(12).lean(),
    Complaint.aggregate<{ _id: unknown; n: number }>([
      { $match: { ...live, assignedWorker: { $ne: null }, status: { $in: ['ASSIGNED', 'IN_PROGRESS'] } } },
      { $group: { _id: '$assignedWorker', n: { $sum: 1 } } },
    ]),
  ]);
  const t = facet.totals[0] ?? {};
  const dayMap = (rows: { _id: string; n: number }[]) => new Map(rows.map((r) => [r._id, r.n]));
  const created = dayMap(facet.created);
  const resolved = dayMap(facet.resolvedByDay);
  const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });
  const dept = new Map(depts.map((d) => [String(d._id), d]));
  const wardName = new Map(wards.map((w) => [String(w._id), w.name]));
  const load = new Map(workerLoad.map((w) => [String(w._id), w.n]));
  const tickets = new Map((await Complaint.find({ _id: { $in: activity.map((a) => a.complaint) } }).select('ticket').lean()).map((c) => [String(c._id), c.ticket]));
  return {
    totals: {
      total: t.total ?? 0, open: t.open ?? 0, resolved: t.resolved ?? 0, critical: t.critical ?? 0,
      slaBreached: t.slaBreached ?? 0, awaitingReview: t.awaitingReview ?? 0,
      avgResolutionHours: round(t.avgResolutionHours), avgFirstResponseHours: round(t.avgFirstResponseHours),
      slaCompliancePct: t.closedWithTarget ? round((100 * t.metTarget) / t.closedWithTarget) : null,
      satisfaction: round(feedback[0]?.avg, 2), feedbackCount: feedback[0]?.n ?? 0,
    },
    byCategory: facet.byCategory.map((r: any) => ({ category: r._id, count: r.count })),
    byStatus: facet.byStatus.map((r: any) => ({ status: r._id, count: r.count })),
    trend: Array.from({ length: trendDays }, (_, i) => {
      const date = dayKey.format(new Date(from.getTime() + i * 86_400_000));
      return { date, created: created.get(date) ?? 0, resolved: resolved.get(date) ?? 0 };
    }),
    departments: facet.departments
      .filter((r: any) => r._id && dept.has(String(r._id)))
      .map((r: any) => {
        const d = dept.get(String(r._id))!;
        return { id: String(r._id), code: d.code, name: d.name, total: r.total, open: r.open, resolved: r.resolved, breached: r.breached, avgResolutionHours: round(r.avgResolutionHours) };
      })
      .sort((a: any, b: any) => b.open - a.open),
    wards: facet.wards.filter((r: any) => r._id).map((r: any) => ({ id: String(r._id), name: wardName.get(String(r._id)) ?? 'Unknown', total: r.total, open: r.open, resolved: r.resolved })),
    workers: workers
      .map((w) => ({ id: String(w._id), name: w.name, active: load.get(String(w._id)) ?? 0, department: dept.get(String(w.department))?.name }))
      .sort((a, b) => b.active - a.active),
    recommendations: recs.map((c) => ({ complaintId: String(c._id), ticket: c.ticket, level: c.escalation!.level, reason: c.escalation!.reason, at: c.escalation!.at.toISOString() })),
    recentActivity: activity.map((a) => ({ complaintId: String(a.complaint), ticket: tickets.get(String(a.complaint)) ?? '', to: a.to as ComplaintStatus, actorRole: a.actorRole, at: a.createdAt.toISOString() })),
    demoShare: t.total ? round(t.demo / t.total, 3)! : 0,
  };
}

/** Same category reported three or more times within roughly 110 m over the last 180 days. */
export async function repeatLocations(limit = 10) {
  const rows = await Complaint.aggregate([
    { $match: { deletedAt: null, status: { $nin: ['DRAFT', 'REJECTED', 'DUPLICATE'] }, createdAt: { $gte: new Date(Date.now() - 180 * 86_400_000) } } },
    {
      $group: {
        _id: {
          category: '$category',
          lng: { $round: [{ $arrayElemAt: ['$location.coordinates', 0] }, 3] },
          lat: { $round: [{ $arrayElemAt: ['$location.coordinates', 1] }, 3] },
        },
        count: { $sum: 1 }, open: countIf(isOpen), last: { $max: '$createdAt' }, ward: { $first: '$ward' },
      },
    },
    { $match: { count: { $gte: 3 } } },
    { $sort: { count: -1, last: -1 } },
    { $limit: limit },
    { $lookup: { from: Ward.collection.name, localField: 'ward', foreignField: '_id', as: 'w' } },
  ]);
  return rows.map((r) => ({ category: r._id.category, lat: r._id.lat, lng: r._id.lng, count: r.count, open: r.open, lastReportedAt: r.last, ward: r.w[0]?.name ?? null }));
}

export async function aiPerformance() {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [usage, reviewed, jobs] = await Promise.all([
    AiUsage.find({ day: { $gte: since.toISOString().slice(0, 10) } }).sort({ day: -1 }).lean(),
    Complaint.aggregate<{ _id: null; n: number; overridden: number }>([
      { $match: { analysis: { $ne: null }, createdAt: { $gte: since } } },
      { $group: { _id: null, n: { $sum: 1 }, overridden: countIf('$aiOverridden') } },
    ]),
    AIAnalysis.aggregate<{ _id: string; n: number; confidence: number; latency: number }>([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: '$status', n: { $sum: 1 }, confidence: { $avg: '$result.confidence' }, latency: { $avg: '$latencyMs' } } },
    ]),
  ]);
  const sum = (k: 'requests' | 'cacheHits' | 'failures' | 'invalidOutputs' | 'inputTokens' | 'outputTokens' | 'costUsd') => usage.reduce((s, u) => s + u[k], 0);
  const done = jobs.find((j) => j._id === 'COMPLETED');
  return {
    windowDays: 30,
    requests: sum('requests'), cacheHits: sum('cacheHits'), failures: sum('failures'), invalidOutputs: sum('invalidOutputs'),
    inputTokens: sum('inputTokens'), outputTokens: sum('outputTokens'), estimatedCostUsd: round(sum('costUsd'), 4),
    analyses: Object.fromEntries(jobs.map((j) => [j._id, j.n])),
    avgConfidence: round(done?.confidence, 2), avgLatencyMs: round(done?.latency, 0),
    /** Share of AI-assisted reports where a person changed the category or severity. */
    overrideRatePct: reviewed[0]?.n ? round((100 * reviewed[0].overridden) / reviewed[0].n) : null,
    reviewedReports: reviewed[0]?.n ?? 0,
    daily: usage.map((u) => ({ day: u.day, provider: u.provider, task: u.task, requests: u.requests, costUsd: u.costUsd })),
  };
}

import { type Category, OPEN_STATUSES, type Severity } from '@civicsense/shared-types';
import { Complaint, SlaConfig, User } from '../../db/models';
import { notify } from '../../modules/notifications.service';

export const DEFAULT_SLA_HOURS: Record<Severity, number> = { LOW: 336, MEDIUM: 168, HIGH: 72, CRITICAL: 24 };
/** A complaint is at risk once less than a quarter of its window is left. */
export const AT_RISK_FRACTION = 0.25;

export async function slaDueAt(category: Category, severity: Severity, from: Date): Promise<Date> {
  const cfg = await SlaConfig.findOne({ category }).lean();
  return new Date(from.getTime() + (cfg?.hours?.[severity] ?? DEFAULT_SLA_HOURS[severity]) * 3_600_000);
}

const span = (h: number) => (h < 48 ? `${h} h` : `${Math.round(h / 24)} days`);

/** Flags overdue and at-risk complaints and tells administrators. It recommends escalation; it never changes status. */
export async function scanSla(now = new Date()) {
  const open = await Complaint.find({
    status: { $in: OPEN_STATUSES },
    deletedAt: null,
    slaDueAt: { $ne: null },
    $or: [{ slaBreached: false }, { slaWarned: false }],
  })
    .select('ticket title severity submittedAt createdAt slaDueAt slaBreached slaWarned status')
    .limit(2000)
    .lean();
  let breached = 0;
  let warned = 0;
  let admins: string[] | null = null;
  for (const c of open) {
    const due = c.slaDueAt!.getTime();
    const start = (c.submittedAt ?? c.createdAt).getTime();
    const over = now.getTime() > due;
    const risk = !over && due - now.getTime() < (due - start) * AT_RISK_FRACTION;
    if (!(over && !c.slaBreached) && !(risk && !c.slaWarned)) continue;
    const hoursOver = Math.max(1, Math.round((now.getTime() - due) / 3_600_000));
    const escalation = over
      ? {
          level: c.severity === 'HIGH' || c.severity === 'CRITICAL' ? ('ESCALATE' as const) : ('WATCH' as const),
          reason: `${c.severity[0]}${c.severity.slice(1).toLowerCase()} severity, ${span(hoursOver)} past its target and still ${c.status.replaceAll('_', ' ').toLowerCase()}`,
          at: now,
        }
      : { level: 'WATCH' as const, reason: `Target is due within ${span(Math.max(1, Math.round((due - now.getTime()) / 3_600_000)))}`, at: now };
    // Conditional update: two workers scanning together still notify once.
    const claimed = await Complaint.updateOne(
      { _id: c._id, ...(over ? { slaBreached: false } : { slaWarned: false }) },
      { $set: { slaWarned: true, ...(over ? { slaBreached: true } : {}), escalation } },
    );
    if (!claimed.modifiedCount) continue;
    if (over) breached++;
    else warned++;
    admins ??= (await User.find({ role: { $in: ['ADMIN', 'SUPER_ADMIN'] }, isActive: true, deletedAt: null }).select('_id').lean()).map((u) => String(u._id));
    await notify(admins, {
      type: over ? 'SLA_BREACHED' : 'SLA_AT_RISK',
      title: over ? `Target missed: ${c.ticket}` : `Target approaching: ${c.ticket}`,
      body: `${c.title}. ${escalation.reason}.`,
      complaintId: String(c._id),
    });
  }
  return { scanned: open.length, breached, warned };
}

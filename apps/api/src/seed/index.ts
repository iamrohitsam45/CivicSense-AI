import {
  CATEGORIES, CATEGORY_DEPARTMENT, type Category, type ComplaintStatus, DEPARTMENT_CODES, LANGUAGES, type Role, type Severity,
} from '@civicsense/shared-types';
import type { Types } from 'mongoose';
import wardData from '../../../../datasets/wards.sample.json';
import { embedText, imageFingerprint, TEXT_MODEL } from '../ai/embeddings';
import { DEFAULT_SLA_HOURS } from '../ai/agents/sla';
import {
  ALL_MODELS, Assignment, Attachment, AuditLog, Comment, Complaint, ComplaintEmbedding, Counter, Department, Feedback, KnowledgeDocument, Notification,
  ResolutionEvidence, SlaConfig, StatusHistory, SupportVote, User, Ward,
} from '../db/models';
import { sha256 } from '../lib/crypto';
import { hashPassword } from '../modules/auth.service';
import { storage } from '../storage';
import { illustration, rng } from './illustrations';
import { KNOWLEDGE, REVIEWED_AT } from './knowledge';
import { CATEGORY_WEIGHTS, DEPARTMENTS, TEMPLATES } from './templates';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const FIRST = ['Asha', 'Ravi', 'Meera', 'Kiran', 'Divya', 'Arjun', 'Latha', 'Suresh', 'Nisha', 'Vikram', 'Priya', 'Manoj', 'Anita', 'Girish', 'Kavya', 'Imran', 'Joseph', 'Rekha', 'Sanjay', 'Tara'];

/** Departments, sample wards, targets and the assistant's knowledge base. Safe to run repeatedly. */
export async function seedReference() {
  for (const code of DEPARTMENT_CODES) {
    const [name, description] = DEPARTMENTS[code];
    await Department.updateOne({ code }, { $setOnInsert: { code, name, description } }, { upsert: true });
  }
  for (const f of wardData.features) {
    await Ward.updateOne(
      { city: 'Bengaluru', number: f.properties.number },
      { $setOnInsert: { name: f.properties.name, boundary: f.geometry, isSample: true } },
      { upsert: true },
    );
  }
  for (const category of CATEGORIES) {
    const fast = ['TRAFFIC_SIGNAL', 'WATER_LEAKAGE', 'WATERLOGGING'].includes(category) ? 0.5 : 1;
    const hours = Object.fromEntries(Object.entries(DEFAULT_SLA_HOURS).map(([k, h]) => [k, h * fast]));
    await SlaConfig.updateOne({ category }, { $setOnInsert: { hours } }, { upsert: true });
  }
  for (const k of KNOWLEDGE) {
    for (const language of LANGUAGES) {
      const [title, body] = k.text[language];
      await KnowledgeDocument.updateOne(
        { slug: k.slug, language },
        { $set: { title, body, kind: k.kind, url: k.url, reviewedAt: REVIEWED_AT, vector: embedText(`${title} ${title} ${body}`) } },
        { upsert: true },
      );
    }
  }
}

export async function wipe() {
  for (const a of await Attachment.find().select('key').lean()) await storage.remove(a.key);
  for (const m of ALL_MODELS) await m.deleteMany({});
}

export async function seedDemo(opts: { password: string; complaints?: number; photos?: boolean; now?: Date; seed?: number }) {
  const total = opts.complaints ?? 260;
  const now = opts.now ?? new Date();
  const r = rng(opts.seed ?? 2026);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  await seedReference();

  const departments = await Department.find().lean();
  const deptByCode = new Map(departments.map((d) => [d.code, d._id]));
  const wards = await Ward.find().sort({ number: 1 }).lean();
  const passwordHash = await hashPassword(opts.password);
  const created = new Date(now.getTime() - 130 * DAY);
  const person = (role: Role, prefix: string, i: number, department: Types.ObjectId | null = null) => ({
    name: `${FIRST[(i * 7 + role.length) % FIRST.length]} Demo ${i + 1}`,
    email: `${prefix}${String(i + 1).padStart(2, '0')}@demo.civicsense.example`,
    role, department, passwordHash, isDemo: true, createdAt: created, language: LANGUAGES[i % 3],
  });
  const n = (k: number) => Array.from({ length: k }, (_, i) => i);
  const users = await User.insertMany([
    ...n(20).map((i) => person('CITIZEN', 'citizen', i)),
    ...n(5).map((i) => person('ADMIN', 'admin', i)),
    ...n(10).map((i) => person('FIELD_WORKER', 'worker', i, deptByCode.get(DEPARTMENT_CODES[i % 8]!)!)),
    person('SUPER_ADMIN', 'super', 0),
  ] as never[]) as unknown as { _id: Types.ObjectId; role: Role; department: Types.ObjectId | null }[];
  const citizens = users.filter((u) => u.role === 'CITIZEN');
  const admins = users.filter((u) => u.role === 'ADMIN');
  const workers = users.filter((u) => u.role === 'FIELD_WORKER');

  const weightTotal = CATEGORY_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  const category = (): Exclude<Category, 'OTHER'> => {
    let x = r() * weightTotal;
    for (const [c, w] of CATEGORY_WEIGHTS) if ((x -= w) < 0) return c;
    return 'ROAD_DAMAGE';
  };
  // A few trouble spots produce repeat reports, which gives hotspots and duplicate detection something real to find.
  const spots = n(6).map((i) => {
    const [lng, lat] = wardData.features[(i * 2 + 1) % wardData.features.length]!.properties.center as [number, number];
    return { lat: Math.round((lat + (r() - 0.5) * 0.008) * 1000) / 1000, lng: Math.round((lng + (r() - 0.5) * 0.008) * 1000) / 1000, category: category() };
  });

  const docs: Record<string, any[]> = { complaints: [], history: [], assignments: [], evidence: [], feedback: [], comments: [], votes: [], embeddings: [], attachments: [], notifications: [] };
  const counters = new Map<number, number>();
  const times = n(total)
    .map(() => {
      // Weekdays are busier than Sundays, and volume rises slightly over time.
      for (;;) {
        const t = new Date(now.getTime() - Math.pow(r(), 1.15) * 118 * DAY - HOUR);
        if (t.getDay() !== 0 || r() < 0.45) return t;
      }
    })
    .sort((a, b) => a.getTime() - b.getTime());

  for (let i = 0; i < total; i++) {
    const spot = r() < 0.16 ? pick(spots) : null;
    const cat = spot?.category ?? category();
    const home = pick(wardData.features).properties.center as [number, number];
    const lat = spot ? spot.lat + (r() - 0.5) * 0.0006 : home[1] + (r() - 0.5) * 0.026;
    const lng = spot ? spot.lng + (r() - 0.5) * 0.0006 : home[0] + (r() - 0.5) * 0.026;
    const [title, description] = pick(TEMPLATES[cat]);
    const x = r();
    const severity: Severity = x < 0.16 ? 'LOW' : x < 0.62 ? 'MEDIUM' : x < 0.92 ? 'HIGH' : 'CRITICAL';
    const submitted = times[i]!;
    const age = (now.getTime() - submitted.getTime()) / HOUR;
    const slaHours = DEFAULT_SLA_HOURS[severity] * (['TRAFFIC_SIGNAL', 'WATER_LEAKAGE', 'WATERLOGGING'].includes(cat) ? 0.5 : 1);
    const reporter = pick(citizens);
    const adminUser = pick(admins);
    const dept = deptByCode.get(CATEGORY_DEPARTMENT[cat])!;
    const worker = workers.find((w) => String(w.department) === String(dept) && r() < 0.6) ?? workers.find((w) => String(w.department) === String(dept)) ?? pick(workers);

    // Walk the real lifecycle forward until the clock reaches now.
    const respond = 1 + r() * 20;
    const finish = slaHours * (0.25 + r() * 1.0 + (r() < 0.12 ? 0.8 : 0));
    const path: [ComplaintStatus, number, Role, string?][] = [['SUBMITTED', 0, 'CITIZEN'], ['UNDER_REVIEW', respond, 'ADMIN']];
    const fate = r();
    if (fate < 0.05) path.push(['REJECTED', respond + 3, 'ADMIN', 'Not a civic issue we can act on']);
    else {
      path.push(['VERIFIED', respond + finish * 0.1, 'ADMIN'], ['ASSIGNED', respond + finish * 0.2, 'ADMIN'], ['IN_PROGRESS', respond + finish * 0.45, 'FIELD_WORKER']);
      // Some work stalls, so the open backlog contains genuinely overdue items.
      if (r() > 0.09) {
        path.push(['RESOLUTION_SUBMITTED', respond + finish * 0.9, 'FIELD_WORKER', 'Work completed and site cleared'], ['RESOLVED', respond + finish, 'ADMIN']);
        if (r() < 0.6) path.push(['CLOSED', respond + finish + 4 + r() * 60, 'CITIZEN']);
      }
    }
    const done = path.filter(([, h]) => h <= age);
    const status = done.at(-1)![0];
    const at = (s: ComplaintStatus) => {
      const e = done.find((d) => d[0] === s);
      return e ? new Date(submitted.getTime() + e[1] * HOUR) : null;
    };
    const year = submitted.getFullYear();
    const seq = (counters.get(year) ?? 0) + 1;
    counters.set(year, seq);
    const c = new Complaint({
      ticket: `CS-${year}-${String(seq).padStart(6, '0')}`, reporter: reporter._id, title, description, category: cat, severity, status,
      location: { type: 'Point', coordinates: [lng, lat] }, address: 'Sample address, Bengaluru', department: dept,
      assignedWorker: at('ASSIGNED') ? worker._id : null, photosPublic: true, channel: pick(['WEB', 'IOS', 'VOICE'] as const), submittedAt: submitted,
      firstResponseAt: at('UNDER_REVIEW'), resolvedAt: at('RESOLVED'), slaDueAt: new Date(submitted.getTime() + slaHours * HOUR), isDemo: true,
      createdAt: submitted, updatedAt: new Date(submitted.getTime() + done.at(-1)![1] * HOUR),
    });

    let fingerprint: number[] | null = null;
    const photo = async (owner: Types.ObjectId, fixed: boolean) => {
      const jpeg = await illustration(cat, 1000 + i, fixed);
      const key = `${sha256(`${i}-${fixed}`).slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')}.jpg`;
      await storage.put(key, jpeg);
      const fp = await imageFingerprint(jpeg);
      const a = new Attachment({ owner, key, width: 800, height: 600, bytes: jpeg.length, sha256: sha256(jpeg), fingerprint: fp, complaint: c._id, createdAt: submitted });
      docs.attachments!.push(a);
      return { id: a._id, fp };
    };
    if (opts.photos !== false && i >= total - 90) {
      const p = await photo(reporter._id, false);
      c.photos = [p.id];
      fingerprint = p.fp;
    }

    done.forEach(([to, h, role, note], k) => {
      const actor = role === 'CITIZEN' ? reporter : role === 'ADMIN' ? adminUser : worker;
      docs.history!.push({ complaint: c._id, from: k ? done[k - 1]![0] : null, to, actor: actor._id, actorRole: role, note, createdAt: new Date(submitted.getTime() + h * HOUR) });
    });
    if (at('ASSIGNED')) docs.assignments!.push({ complaint: c._id, worker: worker._id, assignedBy: adminUser._id, department: dept, active: !at('RESOLVED'), createdAt: at('ASSIGNED') });
    if (at('RESOLUTION_SUBMITTED') && c.photos.length) {
      const after = await photo(worker._id, true);
      docs.evidence!.push({
        complaint: c._id, worker: worker._id, notes: 'Work completed and site cleared.', before: c.photos, after: [after.id], createdAt: at('RESOLUTION_SUBMITTED'),
        verification: { status: 'COMPLETED', outcome: 'INCONCLUSIVE', summary: 'The photos differ, but demonstration mode cannot judge whether the work is complete. Review them yourself.', inconsistencies: [], confidence: 0.3, simulated: true },
      });
    }
    if (status === 'CLOSED' && r() < 0.75) docs.feedback!.push({ complaint: c._id, user: reporter._id, rating: pick([5, 5, 4, 4, 4, 3, 2]), createdAt: at('CLOSED') });
    if (r() < 0.2) docs.comments!.push({ complaint: c._id, author: reporter._id, authorRole: 'CITIZEN', body: 'It is still the same this morning. Please take a look.', internal: false, createdAt: new Date(submitted.getTime() + Math.min(age, 30) * HOUR) });
    const voters = citizens.filter((u) => u !== reporter && r() < (spot ? 0.35 : 0.1));
    voters.forEach((u) => docs.votes!.push({ complaint: c._id, user: u._id }));
    c.supportCount = voters.length;
    docs.embeddings!.push({ complaint: c._id, modelId: TEXT_MODEL, textVector: embedText(`${title} ${description}`), imageVector: fingerprint });
    if (age < 24 * 14) docs.notifications!.push({ user: reporter._id, type: 'STATUS_CHANGED', title: `${c.ticket}: ${status.replaceAll('_', ' ').toLowerCase()}`, body: title, complaint: c._id, createdAt: c.updatedAt });
    docs.complaints!.push(c);
  }
  for (const w of wards) {
    const inside = await insideWard(docs.complaints! as { location: { coordinates: number[] }; ward: unknown }[], w.boundary.coordinates[0]!);
    inside.forEach((c) => { c.ward = w._id; });
  }
  await Attachment.insertMany(docs.attachments!);
  await Complaint.insertMany(docs.complaints!);
  await StatusHistory.insertMany(docs.history!);
  await Assignment.insertMany(docs.assignments!);
  await ResolutionEvidence.insertMany(docs.evidence!);
  await Feedback.insertMany(docs.feedback!);
  await Comment.insertMany(docs.comments!);
  await SupportVote.insertMany(docs.votes!);
  await ComplaintEmbedding.insertMany(docs.embeddings!);
  await Notification.insertMany(docs.notifications!);
  for (const [year, seq] of counters) await Counter.updateOne({ _id: `complaint-${year}` }, { $max: { seq } }, { upsert: true });
  await AuditLog.create({ actorRole: 'SYSTEM', action: 'seed.demo', entity: 'Platform', after: { complaints: total } });
  return { complaints: total, users: users.length, departments: departments.length, wards: wards.length, photos: docs.attachments!.length, history: docs.history!.length };
}

async function insideWard<T extends { location: { coordinates: number[] } }>(cs: T[], ring: number[][]): Promise<T[]> {
  return cs.filter(({ location: { coordinates: [x, y] } }) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i] as [number, number];
      const [xj, yj] = ring[j] as [number, number];
      if (yi > y! !== yj > y! && x! < ((xj - xi) * (y! - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}

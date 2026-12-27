import {
  CATEGORIES,
  DEPARTMENT_CODES,
  LANGUAGES,
  ROLES,
  SEVERITIES,
  STATUSES,
  type AiAnalysisResult,
  type Category,
  type ComplaintStatus,
  type DepartmentCode,
  type DuplicateCandidateDto,
  type JobStatus,
  type Language,
  type Role,
  type RoutingSuggestionDto,
  type Severity,
} from '@civicsense/shared-types';
import mongoose, { type Model, model, Schema, type Types } from 'mongoose';
import { env } from '../config/env';
import type { Point } from '../lib/geo';

type Id = Types.ObjectId;
interface Base {
  _id: Id;
  createdAt: Date;
  updatedAt: Date;
}
const ref = (name: string, extra: object = {}) => ({ type: Schema.Types.ObjectId, ref: name, ...extra });
const text = (max: number, required = true) => ({ type: String, required, maxlength: max, trim: true });
const days = (n: number) => n * 86_400;
const define = <T>(name: string, schema: Schema<T>): Model<T> =>
  (mongoose.models[name] as Model<T>) ?? model<T>(name, schema);

const pointSchema = new Schema<Point>(
  {
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: { type: [Number], required: true },
  },
  { _id: false },
);

/* ---------- identity ---------- */
export interface UserDoc extends Base {
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  language: Language;
  department?: Id | null;
  isActive: boolean;
  isDemo: boolean;
  deletedAt?: Date | null;
}
const userSchema = new Schema<UserDoc>(
  {
    name: text(80),
    email: { type: String, required: true, unique: true, lowercase: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: 'CITIZEN' },
    language: { type: String, enum: LANGUAGES, default: 'en' },
    department: ref('Department', { default: null }),
    isActive: { type: Boolean, default: true },
    isDemo: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
userSchema.index({ role: 1, department: 1, isActive: 1 });
export const User = define('User', userSchema);

/** One row per issued refresh token. Rotation replaces the row; the family links the whole login session. */
export interface SessionDoc extends Base {
  user: Id;
  family: string;
  tokenHash: string;
  expiresAt: Date;
  rotatedAt?: Date | null;
  revokedAt?: Date | null;
}
const sessionSchema = new Schema<SessionDoc>(
  {
    user: ref('User', { required: true }),
    family: { type: String, required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    rotatedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sessionSchema.index({ family: 1, revokedAt: 1 });
sessionSchema.index({ user: 1 });
export const Session = define('Session', sessionSchema);

export interface DeviceTokenDoc extends Base {
  user: Id;
  platform: 'ios' | 'web';
  token: string;
}
export const DeviceToken = define(
  'DeviceToken',
  new Schema<DeviceTokenDoc>(
    { user: ref('User', { required: true, index: true }), platform: String, token: { type: String, unique: true } },
    { timestamps: true },
  ),
);

/* ---------- city configuration ---------- */
export interface DepartmentDoc extends Base {
  code: DepartmentCode;
  name: string;
  description: string;
  isActive: boolean;
}
export const Department = define(
  'Department',
  new Schema<DepartmentDoc>(
    {
      code: { type: String, enum: DEPARTMENT_CODES, required: true, unique: true },
      name: text(120),
      description: { type: String, default: '', maxlength: 500 },
      isActive: { type: Boolean, default: true },
    },
    { timestamps: true },
  ),
);

export interface WardDoc extends Base {
  number: number;
  name: string;
  city: string;
  boundary: { type: 'Polygon'; coordinates: number[][][] };
  isSample: boolean;
}
const wardSchema = new Schema<WardDoc>(
  {
    number: { type: Number, required: true },
    name: text(120),
    city: { type: String, default: 'Bengaluru' },
    boundary: {
      type: { type: String, enum: ['Polygon'], required: true },
      coordinates: { type: [[[Number]]], required: true },
    },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true },
);
wardSchema.index({ boundary: '2dsphere' });
wardSchema.index({ city: 1, number: 1 }, { unique: true });
export const Ward = define('Ward', wardSchema);

export interface SlaConfigDoc extends Base {
  category: Category;
  hours: Record<Severity, number>;
}
export const SlaConfig = define(
  'SlaConfig',
  new Schema<SlaConfigDoc>(
    {
      category: { type: String, enum: CATEGORIES, required: true, unique: true },
      hours: { LOW: Number, MEDIUM: Number, HIGH: Number, CRITICAL: Number },
    },
    { timestamps: true },
  ),
);

export interface SettingDoc extends Base {
  key: string;
  value: unknown;
}
export const Setting = define(
  'Setting',
  new Schema<SettingDoc>({ key: { type: String, unique: true }, value: Schema.Types.Mixed }, { timestamps: true }),
);

/* ---------- complaints ---------- */
export interface AttachmentDoc extends Base {
  owner: Id;
  key: string;
  width: number;
  height: number;
  bytes: number;
  sha256: string;
  /** Perceptual fingerprint used for duplicate detection. */
  fingerprint: number[];
  complaint?: Id | null;
}
const attachmentSchema = new Schema<AttachmentDoc>(
  {
    owner: ref('User', { required: true, index: true }),
    key: { type: String, required: true, unique: true },
    width: Number,
    height: Number,
    bytes: Number,
    sha256: String,
    fingerprint: { type: [Number], select: false },
    complaint: ref('Complaint', { default: null, index: true }),
  },
  { timestamps: true },
);
export const Attachment = define('Attachment', attachmentSchema);

export interface ComplaintDoc extends Base {
  ticket: string;
  reporter: Id | null;
  title: string;
  description: string;
  category: Category;
  severity: Severity;
  status: ComplaintStatus;
  location: Point;
  address?: string;
  ward?: Id | null;
  department?: Id | null;
  assignedWorker?: Id | null;
  photos: Id[];
  photosPublic: boolean;
  channel: 'WEB' | 'IOS' | 'VOICE';
  clientRequestId?: string;
  analysis?: Id | null;
  aiOverridden: boolean;
  duplicateOf?: Id | null;
  supportCount: number;
  submittedAt?: Date | null;
  firstResponseAt?: Date | null;
  resolvedAt?: Date | null;
  slaDueAt?: Date | null;
  slaBreached: boolean;
  slaWarned: boolean;
  escalation?: { level: 'WATCH' | 'ESCALATE'; reason: string; at: Date } | null;
  isDemo: boolean;
  deletedAt?: Date | null;
}
const complaintSchema = new Schema<ComplaintDoc>(
  {
    ticket: { type: String, required: true, unique: true },
    reporter: ref('User', { default: null }),
    title: text(140),
    description: text(4000),
    category: { type: String, enum: CATEGORIES, required: true },
    severity: { type: String, enum: SEVERITIES, required: true },
    status: { type: String, enum: STATUSES, required: true },
    location: { type: pointSchema, required: true },
    address: { type: String, maxlength: 240 },
    ward: ref('Ward', { default: null }),
    department: ref('Department', { default: null }),
    assignedWorker: ref('User', { default: null }),
    photos: [ref('Attachment')],
    photosPublic: { type: Boolean, default: false },
    channel: { type: String, enum: ['WEB', 'IOS', 'VOICE'], default: 'WEB' },
    clientRequestId: String,
    analysis: ref('AIAnalysis', { default: null }),
    aiOverridden: { type: Boolean, default: false },
    duplicateOf: ref('Complaint', { default: null }),
    supportCount: { type: Number, default: 0, min: 0 },
    submittedAt: { type: Date, default: null },
    firstResponseAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    slaDueAt: { type: Date, default: null },
    slaBreached: { type: Boolean, default: false },
    slaWarned: { type: Boolean, default: false },
    escalation: { type: { level: String, reason: String, at: Date, _id: false }, default: null },
    isDemo: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
complaintSchema.index({ location: '2dsphere' });
complaintSchema.index({ reporter: 1, createdAt: -1 });
complaintSchema.index({ status: 1, createdAt: -1 });
complaintSchema.index({ ward: 1, category: 1, status: 1 });
complaintSchema.index({ department: 1, status: 1 });
complaintSchema.index({ assignedWorker: 1, status: 1 });
complaintSchema.index({ slaDueAt: 1, status: 1 });
complaintSchema.index(
  { reporter: 1, clientRequestId: 1 },
  { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } },
);
export const Complaint = define('Complaint', complaintSchema);

export interface StatusHistoryDoc extends Base {
  complaint: Id;
  from: ComplaintStatus | null;
  to: ComplaintStatus;
  actor?: Id | null;
  actorRole: Role | 'SYSTEM';
  note?: string;
}
const historySchema = new Schema<StatusHistoryDoc>(
  {
    complaint: ref('Complaint', { required: true }),
    from: { type: String, enum: [...STATUSES, null], default: null },
    to: { type: String, enum: STATUSES, required: true },
    actor: ref('User', { default: null }),
    actorRole: { type: String, required: true },
    note: { type: String, maxlength: 1000 },
  },
  { timestamps: true },
);
historySchema.index({ complaint: 1, createdAt: 1 });
historySchema.index({ createdAt: -1 });
export const StatusHistory = define('StatusHistory', historySchema);

export interface CommentDoc extends Base {
  complaint: Id;
  author: Id;
  authorRole: Role;
  body: string;
  internal: boolean;
}
const commentSchema = new Schema<CommentDoc>(
  {
    complaint: ref('Complaint', { required: true }),
    author: ref('User', { required: true }),
    authorRole: { type: String, enum: ROLES, required: true },
    body: text(2000),
    internal: { type: Boolean, default: false },
  },
  { timestamps: true },
);
commentSchema.index({ complaint: 1, createdAt: 1 });
export const Comment = define('ComplaintComment', commentSchema);

export interface AssignmentDoc extends Base {
  complaint: Id;
  worker: Id;
  assignedBy: Id;
  department?: Id | null;
  note?: string;
  active: boolean;
}
const assignmentSchema = new Schema<AssignmentDoc>(
  {
    complaint: ref('Complaint', { required: true }),
    worker: ref('User', { required: true }),
    assignedBy: ref('User', { required: true }),
    department: ref('Department', { default: null }),
    note: { type: String, maxlength: 1000 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
assignmentSchema.index({ complaint: 1, createdAt: -1 });
assignmentSchema.index({ worker: 1, active: 1 });
export const Assignment = define('FieldWorkerAssignment', assignmentSchema);

export interface EvidenceDoc extends Base {
  complaint: Id;
  worker: Id;
  notes: string;
  before: Id[];
  after: Id[];
  verification: {
    status: 'PENDING' | 'COMPLETED' | 'FAILED';
    outcome?: 'LIKELY_RESOLVED' | 'NEEDS_INSPECTION' | 'INCONCLUSIVE';
    summary?: string;
    inconsistencies?: string[];
    confidence?: number;
    simulated?: boolean;
  };
}
const evidenceSchema = new Schema<EvidenceDoc>(
  {
    complaint: ref('Complaint', { required: true, index: true }),
    worker: ref('User', { required: true }),
    notes: text(2000),
    before: [ref('Attachment')],
    after: [ref('Attachment')],
    verification: {
      status: { type: String, default: 'PENDING' },
      outcome: String,
      summary: String,
      inconsistencies: { type: [String], default: undefined },
      confidence: Number,
      simulated: Boolean,
    },
  },
  { timestamps: true },
);
export const ResolutionEvidence = define('ResolutionEvidence', evidenceSchema);

export interface SupportVoteDoc extends Base {
  complaint: Id;
  user: Id;
}
const voteSchema = new Schema<SupportVoteDoc>(
  { complaint: ref('Complaint', { required: true }), user: ref('User', { required: true }) },
  { timestamps: true },
);
voteSchema.index({ complaint: 1, user: 1 }, { unique: true });
export const SupportVote = define('SupportVote', voteSchema);

export interface FeedbackDoc extends Base {
  complaint: Id;
  user: Id;
  rating: number;
  comment?: string;
}
export const Feedback = define(
  'Feedback',
  new Schema<FeedbackDoc>(
    {
      complaint: ref('Complaint', { required: true, unique: true }),
      user: ref('User', { required: true }),
      rating: { type: Number, min: 1, max: 5, required: true },
      comment: { type: String, maxlength: 1000 },
    },
    { timestamps: true },
  ),
);

/* ---------- AI ---------- */
export interface AIAnalysisDoc extends Base {
  owner: Id;
  photo?: Id | null;
  hint: string;
  language: Language;
  lat?: number;
  lng?: number;
  status: JobStatus;
  provider: string;
  modelId?: string;
  simulated: boolean;
  result?: AiAnalysisResult;
  duplicates?: DuplicateCandidateDto[];
  routing?: RoutingSuggestionDto;
  notice?: string;
  error?: string;
  latencyMs?: number;
}
const analysisSchema = new Schema<AIAnalysisDoc>(
  {
    owner: ref('User', { required: true, index: true }),
    photo: ref('Attachment', { default: null }),
    hint: { type: String, default: '' },
    language: { type: String, enum: LANGUAGES, default: 'en' },
    lat: Number,
    lng: Number,
    status: { type: String, enum: ['QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED'], default: 'QUEUED' },
    provider: String,
    modelId: String,
    simulated: { type: Boolean, default: false },
    result: Schema.Types.Mixed,
    duplicates: Schema.Types.Mixed,
    routing: Schema.Types.Mixed,
    notice: String,
    error: String,
    latencyMs: Number,
  },
  { timestamps: true },
);
analysisSchema.index({ createdAt: -1 });
export const AIAnalysis = define('AIAnalysis', analysisSchema);

export interface EmbeddingDoc extends Base {
  complaint: Id;
  modelId: string;
  textVector: number[];
  imageVector?: number[] | null;
}
export const ComplaintEmbedding = define(
  'ComplaintEmbedding',
  new Schema<EmbeddingDoc>(
    {
      complaint: ref('Complaint', { required: true, unique: true }),
      modelId: String,
      textVector: [Number],
      imageVector: { type: [Number], default: null },
    },
    { timestamps: true },
  ),
);

export interface KnowledgeDoc extends Base {
  slug: string;
  language: Language;
  title: string;
  body: string;
  kind: 'PLATFORM_GUIDE' | 'PUBLIC_INFORMATION';
  url?: string;
  reviewedAt: Date;
  vector: number[];
}
const knowledgeSchema = new Schema<KnowledgeDoc>(
  {
    slug: { type: String, required: true },
    language: { type: String, enum: LANGUAGES, required: true },
    title: text(200),
    body: text(4000),
    kind: { type: String, enum: ['PLATFORM_GUIDE', 'PUBLIC_INFORMATION'], required: true },
    url: String,
    reviewedAt: { type: Date, required: true },
    vector: [Number],
  },
  { timestamps: true },
);
knowledgeSchema.index({ slug: 1, language: 1 }, { unique: true });
export const KnowledgeDocument = define('KnowledgeBaseDocument', knowledgeSchema);

export interface AiUsageDoc extends Base {
  day: string;
  provider: string;
  task: string;
  requests: number;
  cacheHits: number;
  failures: number;
  invalidOutputs: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMsTotal: number;
}
const usageSchema = new Schema<AiUsageDoc>(
  {
    day: String,
    provider: String,
    task: String,
    requests: { type: Number, default: 0 },
    cacheHits: { type: Number, default: 0 },
    failures: { type: Number, default: 0 },
    invalidOutputs: { type: Number, default: 0 },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    costUsd: { type: Number, default: 0 },
    latencyMsTotal: { type: Number, default: 0 },
  },
  { timestamps: true },
);
usageSchema.index({ day: 1, provider: 1, task: 1 }, { unique: true });
export const AiUsage = define('AiUsage', usageSchema);

/* ---------- operations ---------- */
export interface NotificationDoc extends Base {
  user: Id;
  type: string;
  title: string;
  body: string;
  complaint?: Id | null;
  readAt?: Date | null;
}
const notificationSchema = new Schema<NotificationDoc>(
  {
    user: ref('User', { required: true }),
    type: String,
    title: text(200),
    body: text(500),
    complaint: ref('Complaint', { default: null }),
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: days(env.NOTIFICATION_RETENTION_DAYS) });
export const Notification = define('Notification', notificationSchema);

export interface AuditDoc extends Base {
  actor?: Id | null;
  actorRole: string;
  action: string;
  entity: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
  requestId?: string;
}
const auditSchema = new Schema<AuditDoc>(
  {
    actor: ref('User', { default: null }),
    actorRole: String,
    action: { type: String, required: true },
    entity: String,
    entityId: String,
    before: Schema.Types.Mixed,
    after: Schema.Types.Mixed,
    reason: String,
    requestId: String,
  },
  { timestamps: true },
);
auditSchema.index({ entity: 1, entityId: 1, createdAt: -1 });
auditSchema.index({ action: 1, createdAt: -1 });
auditSchema.index({ createdAt: 1 }, { expireAfterSeconds: days(env.AUDIT_RETENTION_DAYS) });
export const AuditLog = define('AuditLog', auditSchema);

const counterSchema = new Schema<{ _id: string; seq: number }>({ _id: String, seq: { type: Number, default: 0 } });
export const Counter = define('Counter', counterSchema);

export async function nextTicket(year = new Date().getFullYear()): Promise<string> {
  const c = await Counter.findOneAndUpdate(
    { _id: `complaint-${year}` },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' },
  );
  return `CS-${year}-${String(c!.seq).padStart(6, '0')}`;
}

export const ALL_MODELS = [
  User, Session, DeviceToken, Department, Ward, SlaConfig, Setting, Attachment, Complaint, StatusHistory, Comment,
  Assignment, ResolutionEvidence, SupportVote, Feedback, AIAnalysis, ComplaintEmbedding, KnowledgeDocument, AiUsage,
  Notification, AuditLog, Counter,
] as Model<any>[];

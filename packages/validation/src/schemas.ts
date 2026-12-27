import { CATEGORIES, DEPARTMENT_CODES, LANGUAGES, ROLES, SEVERITIES, STATUSES } from '@civicsense/shared-types';
import { z } from 'zod';

/** Trim and drop control characters (keeps newlines and tabs). HTML is escaped at render time, not here. */
// eslint-disable-next-line no-control-regex -- control characters are exactly what this removes
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const clean = (min: number, max: number) =>
  z
    .string()
    .transform((s) => s.replace(CONTROL, '').trim())
    .pipe(z.string().min(min).max(max));

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
export const latitude = z.coerce.number().min(-90).max(90);
export const longitude = z.coerce.number().min(-180).max(180);
export const language = z.enum(LANGUAGES);
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const password = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128)
  .regex(/[a-zA-Z]/, 'Include a letter')
  .regex(/\d/, 'Include a number');

export const registerSchema = z.strictObject({
  name: clean(2, 80),
  email,
  password,
  language: language.default('en'),
});
export const loginSchema = z.strictObject({ email, password: z.string().min(1).max(128) });
export const refreshSchema = z.strictObject({ refreshToken: z.string().max(512).optional() }).default({});
export const updateMeSchema = z
  .strictObject({
    name: clean(2, 80).optional(),
    language: language.optional(),
    currentPassword: z.string().max(128).optional(),
    newPassword: password.optional(),
  })
  .refine((v) => !v.newPassword || v.currentPassword, {
    path: ['currentPassword'],
    message: 'Current password is required to set a new one',
  });
export const deleteMeSchema = z.strictObject({ password: z.string().min(1).max(128) });
export const deviceTokenSchema = z.strictObject({ platform: z.enum(['ios', 'web']), token: z.string().min(8).max(512) });

export const createComplaintSchema = z.strictObject({
  title: clean(5, 140),
  description: clean(10, 4000),
  category: z.enum(CATEGORIES),
  severity: z.enum(SEVERITIES),
  lat: latitude,
  lng: longitude,
  address: clean(0, 240).optional(),
  photoIds: z.array(objectId).max(5).default([]),
  analysisId: objectId.optional(),
  photosPublic: z.boolean().default(false),
  channel: z.enum(['WEB', 'IOS', 'VOICE']).default('WEB'),
  asDraft: z.boolean().default(false),
  /** Client-generated key: retrying the same offline draft never creates a second complaint. */
  clientRequestId: z.uuid().optional(),
});
export type CreateComplaintInput = z.input<typeof createComplaintSchema>;

export const updateDraftSchema = createComplaintSchema
  .pick({ title: true, description: true, category: true, severity: true, lat: true, lng: true, address: true })
  .extend({ photosPublic: z.boolean() })
  .partial();

const csv = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .union([z.string(), z.array(z.string())])
    .transform((v) => (Array.isArray(v) ? v : v.split(',')).map((s) => s.trim()).filter(Boolean))
    .pipe(z.array(z.enum(values)).max(values.length));

export const pageQuery = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

const filters = {
  status: csv(STATUSES).optional(),
  category: csv(CATEGORIES).optional(),
  severity: csv(SEVERITIES).optional(),
  ward: objectId.optional(),
  department: objectId.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
};
const nearOk = (v: { lat?: number; lng?: number }) => (v.lat === undefined) === (v.lng === undefined);

export const listComplaintsQuery = z
  .object({
    ...pageQuery,
    ...filters,
    scope: z.enum(['mine', 'public', 'assigned', 'all']).optional(),
    q: clean(0, 100).optional(),
    slaState: z.enum(['AT_RISK', 'BREACHED']).optional(),
    lat: latitude.optional(),
    lng: longitude.optional(),
    radius: z.coerce.number().min(50).max(20_000).default(2000),
    sort: z.enum(['newest', 'oldest', 'severity', 'support', 'sla']).default('newest'),
  })
  .refine(nearOk, { path: ['lng'], message: 'lat and lng must be given together' });

export const mapQuery = z
  .object({
    ...filters,
    resolved: z.enum(['true', 'false']).optional(),
    q: clean(0, 100).optional(),
    bbox: z
      .string()
      .transform((s) => s.split(',').map(Number) as [number, number, number, number])
      .pipe(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90), z.number().min(-180).max(180), z.number().min(-90).max(90)]))
      .optional(),
    lat: latitude.optional(),
    lng: longitude.optional(),
    radius: z.coerce.number().min(50).max(20_000).default(2000),
    limit: z.coerce.number().int().min(1).max(2000).default(1000),
  })
  .refine(nearOk, { path: ['lng'], message: 'lat and lng must be given together' });

export const statusSchema = z.strictObject({ status: z.enum(STATUSES), note: clean(0, 1000).optional() });
export const commentSchema = z.strictObject({ body: clean(1, 2000), internal: z.boolean().default(false) });
export const assignSchema = z.strictObject({
  workerId: objectId,
  departmentId: objectId.optional(),
  note: clean(0, 1000).optional(),
});
export const resolveSchema = z.strictObject({
  notes: clean(10, 2000),
  beforePhotoIds: z.array(objectId).max(5).default([]),
  afterPhotoIds: z.array(objectId).min(1, 'Add at least one after photo').max(5),
});
export const mergeSchema = z.strictObject({ targetId: objectId, note: clean(0, 1000).optional() });
export const classificationSchema = z.strictObject({
  category: z.enum(CATEGORIES).optional(),
  severity: z.enum(SEVERITIES).optional(),
  departmentId: objectId.optional(),
  reason: clean(5, 1000),
});
export const feedbackSchema = z.strictObject({
  rating: z.number().int().min(1).max(5),
  comment: clean(0, 1000).optional(),
});

/** The strict contract every vision/classification response must satisfy, whichever provider produced it. */
export const aiAnalysisSchema = z.strictObject({
  category: z.enum(CATEGORIES),
  title: z.string().trim().min(5).max(140),
  description: z.string().trim().min(10).max(1000),
  severity: z.enum(SEVERITIES),
  confidence: z.number().min(0).max(1),
  suggestedDepartment: z.enum(DEPARTMENT_CODES),
  requiresHumanReview: z.boolean(),
});
export const aiVerificationSchema = z.strictObject({
  outcome: z.enum(['LIKELY_RESOLVED', 'NEEDS_INSPECTION', 'INCONCLUSIVE']),
  summary: z.string().trim().min(5).max(800),
  inconsistencies: z.array(z.string().max(300)).max(8),
  confidence: z.number().min(0).max(1),
});
export const aiChatSchema = z.strictObject({
  answer: z.string().trim().min(1).max(3000),
  usedSourceIds: z.array(z.string()).max(8),
  grounded: z.boolean(),
});

export const analyzeImageFields = z
  .object({
    hint: clean(0, 2000).optional(),
    language: language.default('en'),
    lat: latitude.optional(),
    lng: longitude.optional(),
  })
  .refine(nearOk, { path: ['lng'], message: 'lat and lng must be given together' });
export const analyzeTextSchema = z.strictObject({ text: clean(5, 2000), language: language.default('en') });
export const detectDuplicatesSchema = z.strictObject({
  lat: latitude,
  lng: longitude,
  category: z.enum(CATEGORIES),
  text: clean(0, 4000).default(''),
  photoId: objectId.optional(),
});
export const chatSchema = z.strictObject({
  message: clean(1, 1000),
  language: language.optional(),
  history: z
    .array(z.strictObject({ role: z.enum(['user', 'assistant']), content: z.string().max(3000) }))
    .max(10)
    .default([]),
});

export const createUserSchema = z.strictObject({
  name: clean(2, 80),
  email,
  password,
  role: z.enum(ROLES),
  departmentId: objectId.optional(),
});
export const updateUserSchema = z.strictObject({
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional(),
  departmentId: objectId.nullable().optional(),
});
export const departmentSchema = z.strictObject({
  name: clean(2, 120),
  description: clean(0, 500).optional(),
  isActive: z.boolean().optional(),
});
export const wardSchema = z.strictObject({
  number: z.number().int().positive(),
  name: clean(2, 120),
  boundary: z
    .strictObject({
      type: z.literal('Polygon'),
      coordinates: z
        .array(z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(4).max(500))
        .min(1)
        .max(5),
    })
    .refine((p) => p.coordinates.every((r) => r[0]![0] === r.at(-1)![0] && r[0]![1] === r.at(-1)![1]), {
      message: 'Each ring must be closed',
    }),
});
export const slaSchema = z.strictObject({
  hours: z.strictObject({
    LOW: z.number().int().min(1).max(8760),
    MEDIUM: z.number().int().min(1).max(8760),
    HIGH: z.number().int().min(1).max(8760),
    CRITICAL: z.number().int().min(1).max(8760),
  }),
});
export const FEATURE_FLAGS = ['ai_image_analysis', 'civic_assistant', 'public_map', 'predictive_analytics'] as const;
export type FeatureFlag = (typeof FEATURE_FLAGS)[number];
export const settingsSchema = z.strictObject({
  flags: z.partialRecord(z.enum(FEATURE_FLAGS), z.boolean()).optional(),
  aiConfidenceThreshold: z.number().min(0).max(1).optional(),
  aiDailyCostLimitUsd: z.number().min(0).max(1000).optional(),
  reopenWindowDays: z.number().int().min(1).max(365).optional(),
});

import { randomBytes } from 'node:crypto';
import { z } from 'zod';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');
const optional = z
  .string()
  .optional()
  .transform((v) => (v?.trim() ? v.trim() : undefined));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  LOG_LEVEL: z.string().default('info'),
  /** all = API plus background jobs in one process; api = no jobs; worker is implied by the worker entry point. */
  WORKER_MODE: z.enum(['all', 'api']).default('all'),
  MONGODB_URI: z.string().default('mongodb://127.0.0.1:27017/civicsense'),
  REDIS_URL: optional,
  JWT_ACCESS_SECRET: optional,
  FILE_SIGNING_SECRET: optional,
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().default(30),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  TRUST_PROXY: z.coerce.number().default(1),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().default(300),
  AUTH_ATTEMPTS_PER_15_MIN: z.coerce.number().default(30),
  LOGIN_FAILURES_PER_15_MIN: z.coerce.number().default(5),
  AI_REQUESTS_PER_HOUR: z.coerce.number().default(60),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  LOCAL_STORAGE_DIR: z.string().default('./uploads'),
  S3_BUCKET: optional,
  S3_REGION: z.string().default('ap-south-1'),
  S3_ENDPOINT: optional,
  S3_ACCESS_KEY_ID: optional,
  S3_SECRET_ACCESS_KEY: optional,
  S3_FORCE_PATH_STYLE: bool.default(false),
  SIGNED_URL_TTL_SECONDS: z.coerce.number().default(900),
  MAX_UPLOAD_MB: z.coerce.number().default(8),
  AI_PROVIDER: z.enum(['mock', 'anthropic', 'gemini']).default('mock'),
  ANTHROPIC_API_KEY: optional,
  ANTHROPIC_MODEL: z.string().default('claude-haiku-5-5'),
  GEMINI_API_KEY: optional,
  GEMINI_MODEL: z.string().default('gemini-3.8-flash'),
  AI_TIMEOUT_MS: z.coerce.number().default(30_000),
  AI_MAX_RETRIES: z.coerce.number().default(2),
  AI_DAILY_COST_LIMIT_USD: z.coerce.number().default(2),
  /** Used only to estimate spend. Set these to the published price of the model you configure. */
  AI_INPUT_COST_PER_MTOK: z.coerce.number().default(5),
  AI_OUTPUT_COST_PER_MTOK: z.coerce.number().default(25),
  AI_CONFIDENCE_THRESHOLD: z.coerce.number().default(0.7),
  AI_CACHE_TTL_SECONDS: z.coerce.number().default(86_400),
  VECTOR_SEARCH: z.enum(['local', 'atlas']).default('local'),
  AI_ENGINE_URL: optional,
  AI_ENGINE_TOKEN: optional,
  APNS_KEY: optional,
  APNS_KEY_ID: optional,
  APNS_TEAM_ID: optional,
  APNS_BUNDLE_ID: optional,
  APNS_SANDBOX: bool.default(true),
  SENTRY_DSN: optional,
  ORPHAN_UPLOAD_RETENTION_HOURS: z.coerce.number().default(24),
  NOTIFICATION_RETENTION_DAYS: z.coerce.number().default(180),
  AUDIT_RETENTION_DAYS: z.coerce.number().default(730),
});

function load() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
  }
  const env = parsed.data;
  const strong = (name: 'JWT_ACCESS_SECRET' | 'FILE_SIGNING_SECRET') => {
    const v = env[name];
    if (env.NODE_ENV === 'production' && (!v || v.length < 32)) {
      throw new Error(`${name} must be set to at least 32 characters in production`);
    }
    // Outside production a per-process random secret is safer than a well-known default.
    return v ?? randomBytes(32).toString('hex');
  };
  if (env.STORAGE_DRIVER === 's3' && !env.S3_BUCKET) throw new Error('S3_BUCKET is required when STORAGE_DRIVER=s3');
  if (env.AI_PROVIDER === 'anthropic' && !env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is required');
  if (env.AI_PROVIDER === 'gemini' && !env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is required');
  return {
    ...env,
    JWT_ACCESS_SECRET: strong('JWT_ACCESS_SECRET'),
    FILE_SIGNING_SECRET: strong('FILE_SIGNING_SECRET'),
    corsOrigins: env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
    isProd: env.NODE_ENV === 'production',
    isTest: env.NODE_ENV === 'test',
  };
}

export const env = load();
export type Env = typeof env;

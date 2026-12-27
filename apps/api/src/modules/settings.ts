import { FEATURE_FLAGS, type FeatureFlag } from '@civicsense/validation';
import { env } from '../config/env';
import { Setting } from '../db/models';
import { AppError } from '../lib/errors';

export interface PlatformSettings {
  flags: Record<FeatureFlag, boolean>;
  aiConfidenceThreshold: number;
  aiDailyCostLimitUsd: number;
  reopenWindowDays: number;
}
const defaults: PlatformSettings = {
  flags: Object.fromEntries(FEATURE_FLAGS.map((f) => [f, true])) as Record<FeatureFlag, boolean>,
  aiConfidenceThreshold: env.AI_CONFIDENCE_THRESHOLD,
  aiDailyCostLimitUsd: env.AI_DAILY_COST_LIMIT_USD,
  reopenWindowDays: 30,
};
let cached: { at: number; value: PlatformSettings } | null = null;

export async function getSettings(): Promise<PlatformSettings> {
  if (cached && Date.now() - cached.at < 10_000) return cached.value;
  const doc = await Setting.findOne({ key: 'platform' }).lean();
  const v = (doc?.value ?? {}) as Partial<PlatformSettings>;
  const value = { ...defaults, ...v, flags: { ...defaults.flags, ...v.flags } };
  cached = { at: Date.now(), value };
  return value;
}
export async function updateSettings(patch: Partial<Omit<PlatformSettings, 'flags'>> & { flags?: Partial<PlatformSettings['flags']> }) {
  cached = null;
  const now = await getSettings();
  const value = { ...now, ...patch, flags: { ...now.flags, ...patch.flags } };
  await Setting.updateOne({ key: 'platform' }, { $set: { value } }, { upsert: true });
  cached = null;
  return value;
}
export async function requireFlag(flag: FeatureFlag) {
  if (!(await getSettings()).flags[flag]) throw new AppError(503, 'FEATURE_DISABLED', 'This feature is currently turned off');
}
export const resetSettingsCache = () => { cached = null; };

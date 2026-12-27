import { z } from 'zod';
import { env } from '../config/env';
import { AiUsage } from '../db/models';
import { cache } from '../lib/cache';
import { sha256 } from '../lib/crypto';
import { logger } from '../lib/logger';
import { getSettings } from '../modules/settings';
import { type AiImage, type AiProvider, AiProviderError, type AiTask, toProviderSchema } from './provider';
import { AnthropicProvider } from './providers/anthropic';
import { GeminiProvider } from './providers/gemini';
import { MockProvider } from './providers/mock';

function build(): AiProvider {
  if (env.AI_PROVIDER === 'anthropic') return new AnthropicProvider(env.ANTHROPIC_MODEL, env.ANTHROPIC_API_KEY!);
  if (env.AI_PROVIDER === 'gemini') return new GeminiProvider(env.GEMINI_MODEL, env.GEMINI_API_KEY!);
  return new MockProvider();
}
let provider = build();
export const aiProvider = () => provider;
export const setAiProvider = (p: AiProvider | null) => {
  provider = p ?? build();
};

/** Raised when no trustworthy AI result is available. Callers fall back to human review. */
export class AiUnavailable extends Error {}

const today = () => new Date().toISOString().slice(0, 10);
async function track(task: AiTask, inc: Record<string, number>) {
  await AiUsage.updateOne({ day: today(), provider: provider.name, task }, { $inc: inc }, { upsert: true }).catch((err: unknown) =>
    logger.warn({ err }, 'ai usage not recorded'),
  );
}
export async function spentTodayUsd(): Promise<number> {
  const [r] = await AiUsage.aggregate<{ usd: number }>([
    { $match: { day: today() } },
    { $group: { _id: null, usd: { $sum: '$costUsd' } } },
  ]);
  return r?.usd ?? 0;
}

const MAX_CONCURRENT = 4;
let active = 0;
const waiting: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((r) => waiting.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runAi<T>(req: {
  task: AiTask;
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  images?: AiImage[];
  maxTokens?: number;
  /** Stable description of the inputs. Omit to skip caching (for example, for conversations). */
  cacheKey?: string;
  mock: unknown;
}): Promise<{ data: T; provider: string; model: string; simulated: boolean; cached: boolean }> {
  const p = provider;
  const meta = { provider: p.name, model: p.model, simulated: p.simulated };
  const key = req.cacheKey && `ai:${p.name}:${p.model}:${req.task}:${sha256(req.system + req.cacheKey)}`;
  if (key) {
    const hit = req.schema.safeParse(await cache.get(key));
    if (hit.success) {
      await track(req.task, { cacheHits: 1 });
      return { data: hit.data, ...meta, cached: true };
    }
  }
  if (!p.simulated && (await spentTodayUsd()) >= (await getSettings()).aiDailyCostLimitUsd) {
    throw new AiUnavailable('The daily AI budget has been reached');
  }

  const jsonSchema = toProviderSchema(z.toJSONSchema(req.schema, { target: 'draft-2020-12' }));
  let last = 'unknown error';
  for (let attempt = 0; attempt <= env.AI_MAX_RETRIES; attempt++) {
    const started = Date.now();
    try {
      const { json, usage } = await slot(() =>
        p.complete({
          task: req.task,
          system: req.system,
          prompt: req.prompt,
          images: req.images,
          schema: jsonSchema,
          maxTokens: req.maxTokens ?? 2000,
          signal: AbortSignal.timeout(env.AI_TIMEOUT_MS),
          mock: req.mock,
        }),
      );
      await track(req.task, {
        requests: 1,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        latencyMsTotal: Date.now() - started,
        costUsd: p.simulated ? 0 : (usage.inputTokens * env.AI_INPUT_COST_PER_MTOK + usage.outputTokens * env.AI_OUTPUT_COST_PER_MTOK) / 1e6,
      });
      const parsed = req.schema.safeParse(json);
      if (parsed.success) {
        if (key) await cache.set(key, parsed.data, env.AI_CACHE_TTL_SECONDS);
        return { data: parsed.data, ...meta, cached: false };
      }
      last = 'the response did not match the required schema';
      await track(req.task, { invalidOutputs: 1 });
    } catch (e) {
      last = (e as Error).message;
      await track(req.task, { requests: 1, failures: 1 });
      if (e instanceof AiProviderError && !e.retryable) break;
    }
    if (attempt < env.AI_MAX_RETRIES) await sleep((env.isTest ? 5 : 500) * 2 ** attempt * (1 + Math.random() / 2));
  }
  logger.warn({ task: req.task, provider: p.name, reason: last }, 'ai unavailable, falling back to human review');
  throw new AiUnavailable(last);
}

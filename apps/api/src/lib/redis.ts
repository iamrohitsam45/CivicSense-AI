import { Redis } from 'ioredis';
import { env } from '../config/env';
import { logger } from './logger';

let client: Redis | null = null;

/** Shared connection, or null when REDIS_URL is unset (single-process demo mode). */
export function redis(): Redis | null {
  if (!env.REDIS_URL) return null;
  if (!client) {
    client = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2, enableOfflineQueue: true });
    client.on('error', (err) => logger.warn({ err: err.message }, 'redis error'));
  }
  return client;
}

/** BullMQ workers need their own connections with unlimited retries. */
export function newRedis(): Redis {
  if (!env.REDIS_URL) throw new Error('REDIS_URL is not configured');
  const c = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  c.on('error', (err) => logger.warn({ err: err.message }, 'redis error'));
  return c;
}

export async function closeRedis() {
  await client?.quit().catch(() => undefined);
  client = null;
}

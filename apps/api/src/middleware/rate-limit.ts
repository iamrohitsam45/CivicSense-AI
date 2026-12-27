import type { Request, RequestHandler } from 'express';
import { RateLimiterMemory, RateLimiterRedis, type RateLimiterRes } from 'rate-limiter-flexible';
import { env } from '../config/env';
import { tooMany } from '../lib/errors';
import { redis } from '../lib/redis';

type Limiter = RateLimiterMemory | RateLimiterRedis;
const limiters: Limiter[] = [];

function make(keyPrefix: string, points: number, duration: number): Limiter {
  const store = redis();
  const memory = new RateLimiterMemory({ keyPrefix, points, duration });
  // If Redis is briefly unavailable, fall back to a per-process limit rather than failing open.
  const l = store
    ? new RateLimiterRedis({ storeClient: store, keyPrefix: `rl:${keyPrefix}`, points, duration, insuranceLimiter: memory })
    : memory;
  limiters.push(l);
  return l;
}

const seconds = (r: unknown) => Math.ceil(((r as RateLimiterRes).msBeforeNext ?? 1000) / 1000);
const isLimit = (r: unknown): r is RateLimiterRes => typeof (r as RateLimiterRes)?.msBeforeNext === 'number';

function middleware(l: Limiter, key: (req: Request) => string): RequestHandler {
  return async (req, res, next) => {
    try {
      const r = await l.consume(key(req));
      res.setHeader('RateLimit-Remaining', r.remainingPoints);
      next();
    } catch (r) {
      if (!isLimit(r)) return next(r);
      res.setHeader('Retry-After', seconds(r));
      next(tooMany(seconds(r)));
    }
  };
}

const ip = (req: Request) => req.ip ?? 'unknown';
const userOrIp = (req: Request) => req.user?.id ?? ip(req);

export const globalLimit = middleware(make('global', env.RATE_LIMIT_PER_MINUTE, 60), ip);
export const authLimit = middleware(make('auth', env.AUTH_ATTEMPTS_PER_15_MIN, 900), ip);
export const aiLimit = middleware(make('ai', env.AI_REQUESTS_PER_HOUR, 3600), userOrIp);
export const uploadLimit = middleware(make('upload', 60, 3600), userOrIp);
export const writeLimit = middleware(make('write', 120, 3600), userOrIp);

/** Brute-force guard keyed by account and address, counting only failures. */
const failures = make('login-fail', env.LOGIN_FAILURES_PER_15_MIN, 900);
export const loginGuard = {
  async assertAllowed(key: string) {
    const r = await failures.get(key);
    if (r && r.consumedPoints >= env.LOGIN_FAILURES_PER_15_MIN) throw tooMany(seconds(r));
  },
  fail: (key: string) => failures.consume(key).catch(() => undefined),
  clear: (key: string) => failures.delete(key),
};

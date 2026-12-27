import { type Category, OPEN_STATUSES, RESOLVED_STATUSES, type Severity } from '@civicsense/shared-types';
import { env } from '../config/env';
import { Complaint } from '../db/models';
import { logger } from '../lib/logger';
import { repeatLocations } from './analytics.service';

export const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length === 0 ? NaN : s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const mae = (pairs: [number, number][]) => pairs.reduce((s, [a, b]) => s + Math.abs(a - b), 0) / pairs.length;
const r1 = (n: number) => Math.round(n * 10) / 10;

/* ---------- resolution time ---------- */
export interface Row {
  category: Category;
  severity: Severity;
  hours: number;
}
/** Median of the most specific group that has enough history. */
export function fitMedians(rows: Row[], minGroup = 5) {
  const groups = new Map<string, number[]>();
  const add = (k: string, h: number) => void (groups.get(k)?.push(h) ?? groups.set(k, [h]));
  for (const r of rows) {
    add(`${r.category}|${r.severity}`, r.hours);
    add(`*|${r.severity}`, r.hours);
    add('*', r.hours);
  }
  return (q: { category: Category; severity: Severity }) => {
    for (const k of [`${q.category}|${q.severity}`, `*|${q.severity}`, '*']) {
      const g = groups.get(k);
      if (g && (g.length >= minGroup || k === '*')) return { hours: median(g), basis: k, samples: g.length };
    }
    return null;
  };
}
/** Rows must be in time order: the model is tested on complaints resolved after the ones it learned from. */
export function evaluateMedians(rows: Row[]) {
  const cut = Math.floor(rows.length * 0.8);
  const train = rows.slice(0, cut);
  const test = rows.slice(cut);
  if (train.length < 20 || test.length < 5) return null;
  const model = fitMedians(train);
  const global = median(train.map((r) => r.hours));
  return {
    method: 'Time-ordered 80/20 holdout',
    trainSize: train.length,
    testSize: test.length,
    maeHours: r1(mae(test.map((t) => [t.hours, model(t)!.hours]))),
    baselineMaeHours: r1(mae(test.map((t) => [t.hours, global]))),
    baseline: 'Overall median',
  };
}

/* ---------- volume ---------- */
type Forecaster = (history: number[], h: number) => number;
const FORECASTERS: Record<string, Forecaster> = {
  'Last value': (y) => y.at(-1) ?? 0,
  '7-day average': (y) => y.slice(-7).reduce((a, b) => a + b, 0) / Math.min(7, y.length || 1),
  '28-day average': (y) => y.slice(-28).reduce((a, b) => a + b, 0) / Math.min(28, y.length || 1),
  'Same weekday last week': (y, h) => y[y.length - 7 + ((h - 1) % 7)] ?? 0,
};
/** Rolling-origin backtest: each fold forecasts the next 7 days using only earlier days. */
export function forecastVolume(daily: number[], horizon = 7, folds = 6) {
  if (daily.length < 28 + folds * horizon) return null;
  const evaluation = Object.entries(FORECASTERS)
    .map(([name, f]) => {
      const pairs: [number, number][] = [];
      for (let k = 1; k <= folds; k++) {
        const cut = daily.length - k * horizon;
        for (let h = 1; h <= horizon; h++) pairs.push([daily[cut + h - 1]!, f(daily.slice(0, cut), h)]);
      }
      return { name, mae: Math.round(mae(pairs) * 100) / 100 };
    })
    .sort((a, b) => a.mae - b.mae);
  const best = evaluation[0]!;
  return {
    method: best.name,
    forecast: Array.from({ length: horizon }, (_, i) => r1(FORECASTERS[best.name]!(daily, i + 1))),
    evaluation: { method: `Rolling-origin backtest, ${folds} folds of ${horizon} days`, candidates: evaluation },
  };
}

interface EngineResult {
  model: string;
  evaluation: { maeHours: number; baselineMaeHours: number; trainSize: number; testSize: number; method: string };
  predictions: number[];
}
/** Optional gradient-boosted model in services/ai-engine. The API works fully without it. */
async function fromEngine(train: Row[], open: { category: Category; severity: Severity }[]): Promise<EngineResult | null> {
  if (!env.AI_ENGINE_URL || train.length < 50) return null;
  try {
    const res = await fetch(new URL('/v1/resolution-time', env.AI_ENGINE_URL), {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.AI_ENGINE_TOKEN ?? ''}` },
      body: JSON.stringify({ history: train, queries: open }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    return (await res.json()) as EngineResult;
  } catch (err) {
    logger.warn({ err: (err as Error).message }, 'ai-engine unavailable, using built-in model');
    return null;
  }
}

export async function predictions(now = new Date()) {
  const [done, open, perDay, recurring] = await Promise.all([
    Complaint.find({ status: { $in: RESOLVED_STATUSES }, resolvedAt: { $ne: null }, submittedAt: { $ne: null }, deletedAt: null })
      .sort({ resolvedAt: 1 }).select('category severity submittedAt resolvedAt isDemo').limit(20_000).lean(),
    Complaint.find({ status: { $in: OPEN_STATUSES }, deletedAt: null }).sort({ submittedAt: 1 }).limit(20).select('ticket title category severity submittedAt').lean(),
    Complaint.aggregate<{ _id: string; n: number }>([
      { $match: { deletedAt: null, status: { $ne: 'DRAFT' }, createdAt: { $gte: new Date(now.getTime() - 120 * 86_400_000) } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } }, n: { $sum: 1 } } },
    ]),
    repeatLocations(),
  ]);
  const rows: Row[] = done.map((c) => ({ category: c.category, severity: c.severity, hours: (c.resolvedAt!.getTime() - c.submittedAt!.getTime()) / 3_600_000 }));
  const model = fitMedians(rows);
  const engine = await fromEngine(rows, open);
  const counts = new Map(perDay.map((d) => [d._id, d.n]));
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
  const first = perDay.map((d) => d._id).sort()[0];
  // Today is incomplete, so the series stops yesterday.
  const days = Array.from({ length: 119 }, (_, i) => fmt.format(new Date(now.getTime() - (119 - i) * 86_400_000))).filter((d) => first && d >= first);
  const syntheticShare = done.length ? done.filter((c) => c.isDemo).length / done.length : 0;
  return {
    experimental: true,
    notice: syntheticShare > 0
      ? `${Math.round(syntheticShare * 100)}% of the history is synthetic demo data, so these error figures say nothing about real-world accuracy.`
      : 'Experimental baselines. Check the error figures before relying on them.',
    resolutionTime: {
      model: engine?.model ?? 'Group medians by category and severity',
      evaluation: engine?.evaluation ?? evaluateMedians(rows),
      items: open.map((c, i) => {
        const p = model(c);
        return {
          complaintId: String(c._id), ticket: c.ticket, title: c.title, category: c.category, severity: c.severity,
          expectedHours: engine ? r1(engine.predictions[i]!) : p ? r1(p.hours) : null, samples: p?.samples ?? 0,
        };
      }),
    },
    volume: forecastVolume(days.map((d) => counts.get(d) ?? 0)),
    recurring: { rule: 'Three or more reports of one category within about 110 m in 180 days', items: recurring },
  };
}

import { type ConnectionOptions, Queue, Worker } from 'bullmq';
import { env } from '../config/env';
import { logger } from '../lib/logger';
import { newRedis } from '../lib/redis';

export interface Jobs {
  'analyze-image': { analysisId: string };
  'verify-resolution': { evidenceId: string };
  'embed-complaint': { complaintId: string };
  'send-push': { userIds: string[]; title: string; body: string; complaintId?: string };
  'sla-scan': Record<string, never>;
  'cleanup-uploads': Record<string, never>;
}
export type JobName = keyof Jobs;
export type Handlers = { [K in JobName]: (data: Jobs[K]) => Promise<unknown> };

interface JobQueue {
  add<K extends JobName>(name: K, data: Jobs[K]): Promise<void>;
  /** Resolves once in-process jobs settle. Only meaningful without Redis; used by tests. */
  idle(): Promise<void>;
  close(): Promise<void>;
}
const SCHEDULE: { name: 'sla-scan' | 'cleanup-uploads'; everyMs: number }[] = [
  { name: 'sla-scan', everyMs: 5 * 60_000 },
  { name: 'cleanup-uploads', everyMs: 60 * 60_000 },
];

class BullQueue implements JobQueue {
  private connections = [newRedis()];
  private queue = new Queue('civicsense', { connection: this.connections[0] as unknown as ConnectionOptions });
  private worker?: Worker;
  constructor(handlers: Handlers | null) {
    if (!handlers) return;
    const c = newRedis();
    this.connections.push(c);
    this.worker = new Worker('civicsense', (job) => handlers[job.name as JobName](job.data as never), {
      connection: c as unknown as ConnectionOptions,
      concurrency: 4,
    });
    this.worker.on('failed', (job, err) => logger.error({ job: job?.name, id: job?.id, err: err.message }, 'job failed'));
    for (const s of SCHEDULE) {
      void this.queue.upsertJobScheduler(s.name, { every: s.everyMs }, { name: s.name, data: {}, opts: { removeOnComplete: 20 } });
    }
  }
  async add<K extends JobName>(name: K, data: Jobs[K]) {
    await this.queue.add(name, data, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 500,
      removeOnFail: 1000,
    });
  }
  idle = async () => undefined;
  async close() {
    await this.worker?.close();
    await this.queue.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }
}

/** Runs jobs in this process when Redis is absent, so demonstration mode needs only MongoDB. Jobs do not survive a restart. */
class InlineQueue implements JobQueue {
  private running = new Set<Promise<unknown>>();
  private timers: NodeJS.Timeout[] = [];
  constructor(private handlers: Handlers) {
    if (env.isTest) return;
    for (const s of SCHEDULE) this.timers.push(setInterval(() => void this.add(s.name, {}), s.everyMs).unref());
  }
  async add<K extends JobName>(name: K, data: Jobs[K]) {
    const p: Promise<unknown> = new Promise((r) => setImmediate(r))
      .then(() => this.handlers[name](data))
      .catch((err: unknown) => logger.error({ job: name, err }, 'job failed'))
      .finally(() => this.running.delete(p));
    this.running.add(p);
  }
  async idle() {
    while (this.running.size) await Promise.all(this.running);
  }
  async close() {
    this.timers.forEach(clearInterval);
    await this.idle();
  }
}

let instance: JobQueue | null = null;
export function startQueue(handlers: Handlers, opts: { process: boolean }) {
  instance = env.REDIS_URL ? new BullQueue(opts.process ? handlers : null) : new InlineQueue(handlers);
  return instance;
}
export function queue(): JobQueue {
  if (!instance) throw new Error('Queue has not been started');
  return instance;
}

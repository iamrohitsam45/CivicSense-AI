import { createServer } from 'node:http';
import { createApp } from './app';
import { env } from './config/env';
import { connectDb, disconnectDb } from './db/connect';
import { logger } from './lib/logger';
import { startMonitoring } from './lib/monitoring';
import { closeRedis } from './lib/redis';
import { queue, startQueue } from './queue';
import { handlers } from './queue/handlers';
import { closeRealtime, startRealtime } from './realtime';

startMonitoring();
await connectDb();
const server = createServer(createApp());
startRealtime(server);
startQueue(handlers, { process: env.WORKER_MODE === 'all' });
if (!env.REDIS_URL) {
  logger.warn('REDIS_URL is not set: jobs, cache and rate limits live in this process only');
  if (env.WORKER_MODE === 'api') throw new Error('WORKER_MODE=api needs REDIS_URL and a separate worker');
}
if (env.WORKER_MODE === 'all') await queue().add('sla-scan', {});
server.listen(env.PORT, () => logger.info({ port: env.PORT, ai: env.AI_PROVIDER, storage: env.STORAGE_DRIVER }, 'api listening'));

let stopping = false;
async function stop(signal: string) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, 'shutting down');
  setTimeout(() => process.exit(1), 15_000).unref();
  await closeRealtime();
  server.close();
  await queue().close();
  await closeRedis();
  await disconnectDb();
  process.exit(0);
}
process.on('SIGTERM', () => void stop('SIGTERM'));
process.on('SIGINT', () => void stop('SIGINT'));

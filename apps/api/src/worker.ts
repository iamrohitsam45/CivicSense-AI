import { env } from './config/env';
import { connectDb, disconnectDb } from './db/connect';
import { logger } from './lib/logger';
import { startMonitoring } from './lib/monitoring';
import { closeRedis } from './lib/redis';
import { queue, startQueue } from './queue';
import { handlers } from './queue/handlers';
import { startRealtime } from './realtime';

if (!env.REDIS_URL) throw new Error('The worker needs REDIS_URL');
startMonitoring();
await connectDb();
startRealtime();
startQueue(handlers, { process: true });
logger.info('worker started');
const stop = async () => {
  await queue().close();
  await closeRedis();
  await disconnectDb();
  process.exit(0);
};
process.on('SIGTERM', () => void stop());
process.on('SIGINT', () => void stop());

import mongoose from 'mongoose';
import { env } from '../config/env';
import { logger } from '../lib/logger';
import { ALL_MODELS } from './models';

mongoose.set('strictQuery', true);
mongoose.set('autoIndex', false);

export async function connectDb(uri = env.MONGODB_URI) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  await Promise.all(ALL_MODELS.map((m) => m.createIndexes()));
  logger.info('mongodb connected');
}
export const dbReady = () => mongoose.connection.readyState === 1;
export const disconnectDb = () => mongoose.disconnect();

import mongoose from 'mongoose';
import { afterAll, beforeAll } from 'vitest';
import { connectDb, disconnectDb } from '../src/db/connect';
import { queue, startQueue } from '../src/queue';
import { handlers } from '../src/queue/handlers';
import { seedReference } from '../src/seed';

beforeAll(async () => {
  const base = new URL(process.env.TEST_MONGODB_URI!);
  base.pathname = `/cs_test_${process.pid}_${Math.random().toString(36).slice(2, 8)}`;
  await connectDb(base.toString());
  startQueue(handlers, { process: true });
  await seedReference();
});
afterAll(async () => {
  await queue().close();
  await mongoose.connection.dropDatabase();
  await disconnectDb();
});

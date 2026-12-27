import { rm } from 'node:fs/promises';

/** Uses TEST_MONGODB_URI when set, otherwise downloads and starts a throwaway MongoDB. */
export default async function () {
  let stop = async () => {};
  if (!process.env.TEST_MONGODB_URI) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const m = await MongoMemoryServer.create();
    process.env.TEST_MONGODB_URI = m.getUri();
    stop = async () => void (await m.stop());
  }
  return async () => {
    await stop();
    await rm('./.test-uploads', { recursive: true, force: true });
  };
}

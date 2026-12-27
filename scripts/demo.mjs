// Runs the whole platform with no accounts, keys, Docker or database install.
// The first run downloads a private copy of MongoDB. Data is kept in .demo/ between runs.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';

const root = fileURLToPath(new URL('..', import.meta.url));
const dbPath = `${root}/.demo/db`;
mkdirSync(dbPath, { recursive: true });

for (const port of [3000, 4000]) {
  const free = await new Promise((r) => {
    const s = createServer().once('error', () => r(false)).once('listening', () => s.close(() => r(true)));
    s.listen(port);
  });
  if (!free) {
    console.error(`Port ${port} is in use. Stop whatever is using it and run this again.`);
    process.exit(1);
  }
}

console.log('Starting MongoDB. The first run downloads it, which can take a few minutes.');
const mongo = await MongoMemoryServer.create({ instance: { dbPath, storageEngine: 'wiredTiger', dbName: 'civicsense' } });
const env = { ...process.env, MONGODB_URI: mongo.getUri('civicsense'), AI_PROVIDER: process.env.AI_PROVIDER ?? 'mock', LOCAL_STORAGE_DIR: `${root}/.demo/uploads`, LOG_LEVEL: 'warn' };

// Asynchronous on purpose: blocking here would stop this process from draining MongoDB's output, and both would hang.
const seed = spawn('npm', ['run', 'seed', '-w', '@civicsense/api', ...(process.argv.includes('--reset') ? ['--', '--reset', '--force'] : [])], { cwd: root, env, stdio: 'inherit' });
const seeded = await new Promise((r) => seed.on('exit', r));
if (seeded !== 0) {
  await mongo.stop();
  process.exit(1);
}
const api = spawn('npx', ['tsx', 'src/server.ts'], { cwd: `${root}/apps/api`, env, stdio: 'inherit' });
const web = spawn('npx', ['next', 'dev', '-p', '3000'], { cwd: `${root}/apps/web`, env: process.env, stdio: 'inherit' });
console.log(`
  Web app   http://localhost:3000
  API docs  http://localhost:4000/docs

  Accounts  citizen01, worker01, admin01, super01  @demo.civicsense.example
  Password  ${process.env.SEED_PASSWORD ?? 'CivicDemo2026'}

  Press Ctrl+C to stop.
`);

let stopping = false;
const stop = async (code = 0) => {
  if (stopping) return;
  stopping = true;
  api.kill('SIGTERM');
  web.kill('SIGTERM');
  await mongo.stop({ doCleanup: false });
  process.exit(code);
};
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
for (const p of [api, web]) p.on('exit', (code) => void stop(code ?? 1));

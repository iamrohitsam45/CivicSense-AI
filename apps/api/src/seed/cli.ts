import { env } from '../config/env';
import { connectDb, disconnectDb } from '../db/connect';
import { User } from '../db/models';
import { closeRedis } from '../lib/redis';
import { seedDemo, seedReference, wipe } from './index';

const args = new Set(process.argv.slice(2));
const password = process.env.SEED_PASSWORD ?? 'CivicDemo2026';

await connectDb();
try {
  if (args.has('--reference')) {
    await seedReference();
    console.log('Reference data is ready (departments, sample wards, targets, knowledge base).');
  } else {
    if (env.isProd && !process.env.SEED_PASSWORD) throw new Error('Set SEED_PASSWORD to load demo accounts in production');
    const real = await User.countDocuments({ isDemo: false });
    const demo = await User.countDocuments({ isDemo: true });
    if (args.has('--reset')) {
      if (real && !args.has('--force')) throw new Error(`Refusing to wipe: ${real} non-demo account(s) exist. Add --force to delete everything.`);
      await wipe();
    } else if (demo) {
      console.log('Demo data already exists. Use --reset to rebuild it.');
      process.exit(0);
    }
    const r = await seedDemo({ password });
    console.log('Seeded synthetic demo data:', r);
    console.log(`Demo accounts: citizen01, admin01, worker01, super01 @demo.civicsense.example${process.env.SEED_PASSWORD ? '' : `, password ${password}`}`);
  }
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await closeRedis();
  await disconnectDb();
}

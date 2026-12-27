import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: './test/global-setup.ts',
    setupFiles: ['./test/setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    maxWorkers: 2,
    env: { NODE_ENV: 'test', LOCAL_STORAGE_DIR: './.test-uploads', RATE_LIMIT_PER_MINUTE: '100000', AUTH_ATTEMPTS_PER_15_MIN: '100000', AI_REQUESTS_PER_HOUR: '100000', REDIS_URL: process.env.TEST_REDIS_URL ?? '' },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Entry points and one-off scripts are exercised by the end-to-end run, not by unit tests.
      exclude: ['src/server.ts', 'src/worker.ts', 'src/seed/cli.ts', 'src/seed/create-admin.ts', 'src/openapi/export.ts'],
      reporter: ['text', 'json-summary'],
      thresholds: { lines: 80, statements: 80 },
    },
  },
});

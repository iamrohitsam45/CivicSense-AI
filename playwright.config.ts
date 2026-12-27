import { defineConfig, devices } from '@playwright/test';

const mongo = process.env.E2E_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/civicsense_e2e';
const env = { MONGODB_URI: mongo, REDIS_URL: process.env.E2E_REDIS_URL ?? '', PORT: '4100', CORS_ORIGINS: 'http://localhost:3100', LOG_LEVEL: 'warn', SEED_PASSWORD: 'CivicDemo2026', AUTH_ATTEMPTS_PER_15_MIN: '1000', RATE_LIMIT_PER_MINUTE: '5000', LOCAL_STORAGE_DIR: './.test-uploads' };
const web = { API_ORIGIN: 'http://localhost:4100', NEXT_PUBLIC_SOCKET_URL: 'http://localhost:4100' };

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:3100', trace: 'retain-on-failure', permissions: ['geolocation'], geolocation: { latitude: 12.9691, longitude: 77.5352 }, locale: 'en-IN', launchOptions: { executablePath: process.env.E2E_CHROME || undefined, args: ['--enable-unsafe-swiftshader'] } },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1360, height: 860 } } },
    { name: 'mobile', testMatch: /layout/, use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    { command: 'npm run seed -w @civicsense/api -- --reset --force && npx tsx apps/api/src/server.ts', url: 'http://localhost:4100/ready', env, reuseExistingServer: !process.env.CI, timeout: 120_000 },
    { command: 'npm run build -w @civicsense/web && npx -w @civicsense/web next start -p 3100', url: 'http://localhost:3100', env: web, reuseExistingServer: !process.env.CI, timeout: 240_000 },
  ],
});

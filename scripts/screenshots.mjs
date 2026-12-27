// Captures documentation screenshots from a running app. Usage: WEB_URL=http://localhost:3000 node scripts/screenshots.mjs
import { chromium } from '@playwright/test';

const base = process.env.WEB_URL ?? 'http://localhost:3000';
const password = process.env.SEED_PASSWORD ?? 'CivicDemo2026';
const browser = await chromium.launch({ executablePath: process.env.E2E_CHROME || undefined, args: ['--enable-unsafe-swiftshader'] });
const open = async (who, opts = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['geolocation'], geolocation: { latitude: 12.9691, longitude: 77.5352 }, ...opts });
  const page = await ctx.newPage();
  if (who) {
    await page.goto(`${base}/login`);
    await page.getByLabel('Email').fill(`${who}@demo.civicsense.example`);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Log in' }).click();
    await page.waitForURL(/\/app/);
  }
  return page;
};
const shot = async (page, path, name, opts = {}) => {
  if (path) await page.goto(base + path);
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(opts.wait ?? 1200);
  await page.screenshot({ path: `docs/screenshots/${name}.png`, fullPage: opts.full });
};
const guest = await open(null);
await shot(guest, '/', 'landing', { wait: 5000 });
await shot(guest, null, 'landing-full', { full: true });
const citizen = await open('citizen01');
await shot(citizen, '/app', 'citizen-dashboard');
await citizen.goto(`${base}/app/report`);
await citizen.getByLabel('Photo of the issue').setInputFiles('datasets/sample-images/pothole.jpg');
await citizen.getByLabel('Describe it').fill('Large deep pothole near the bus stop');
await citizen.getByRole('button', { name: 'Choose the location' }).click();
await citizen.getByRole('button', { name: 'Use my location' }).click();
await citizen.getByRole('button', { name: 'Draft my report' }).click();
await citizen.getByText('Simulated AI').waitFor();
await shot(citizen, null, 'report-review');
await citizen.goto(`${base}/app/assistant`);
await citizen.getByLabel('Your question').fill('water sewage helpline');
await citizen.getByRole('button', { name: 'Send question' }).click();
await shot(citizen, null, 'assistant');
const admin = await open('admin01');
await shot(admin, '/app/admin', 'admin-dashboard', { full: true });
await shot(admin, '/app/map', 'city-map');
await shot(admin, '/app/admin/insights', 'insights', { full: true });
await shot(admin, '/app/admin/queue?status=RESOLVED', 'queue');
await admin.locator('tbody a').first().click();
await admin.waitForURL(/complaints\/[a-f0-9]{24}/);
await shot(admin, null, 'complaint-detail', { full: true });
const phone = await open('citizen01', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
await shot(phone, '/app', 'mobile-home');
const light = await open(null, { colorScheme: 'light' });
await light.addInitScript(() => localStorage.setItem('theme', 'light'));
await shot(light, '/', 'landing-light', { full: true, wait: 4000 });
await browser.close();

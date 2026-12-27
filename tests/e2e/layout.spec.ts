import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const PASSWORD = 'CivicDemo2026';
async function check(page: Page, path: string, ready: RegExp | string, theme: 'light' | 'dark') {
  await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/tile\.openstreetmap|ERR_|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(path);
  await expect(page.getByRole('heading', { name: ready }).first()).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(1);
  // Leaflet owns the markup inside the map; the same reports are listed beside it.
  const { violations } = await new AxeBuilder({ page }).exclude('.leaflet-container').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${path} ${theme}: ${v.id} ${v.nodes.map((n) => `${n.target} ${n.any[0]?.message ?? ''}`).slice(0, 3).join(' | ')}`)).toEqual([]);
  expect(errors).toEqual([]);
}
for (const theme of ['light', 'dark'] as const) {
  test(`public pages fit and are accessible (${theme})`, async ({ page }) => {
    await check(page, '/', /pothole a ticket number/, theme);
    await check(page, '/map', 'City map', theme);
    await check(page, '/login', 'Log in', theme);
    await check(page, '/register', 'Create your account', theme);
    await check(page, '/privacy', 'Privacy', theme);
  });
  for (const [who, pages] of [
    ['citizen01', [['/app', /^Hello/], ['/app/report', 'Report an issue'], ['/app/complaints', 'Your activity'], ['/app/map', 'City map'], ['/app/assistant', 'Civic assistant'], ['/app/notifications', 'Notifications'], ['/app/profile', 'Profile']]],
    ['worker01', [['/app/tasks', 'Your tasks']]],
    ['super01', [['/app/admin', 'Dashboard'], ['/app/admin/queue', 'Complaints'], ['/app/admin/insights', 'Insights'], ['/app/admin/users', 'Users'], ['/app/admin/settings', 'Settings'], ['/app/admin/audit', 'Audit log']]],
  ] as const) {
    test(`${who} pages fit and are accessible (${theme})`, async ({ page }) => {
      await page.goto('/login');
      await page.getByLabel('Email').fill(`${who}@demo.civicsense.example`);
      await page.getByLabel('Password').fill(PASSWORD);
      await page.getByRole('button', { name: 'Log in' }).click();
      await page.waitForURL(/\/app/);
      for (const [path, h] of pages) await check(page, path, h, theme);
    });
  }
}
test('reduced motion gets the flat city, not WebGL', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.getByRole('img', { name: /Map of Bengaluru sample wards/ })).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);
});

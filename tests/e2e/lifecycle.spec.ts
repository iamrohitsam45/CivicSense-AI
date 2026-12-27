import { type Browser, expect, type Page, test } from '@playwright/test';

const PASSWORD = 'CivicDemo2026';
async function as(browser: Browser, who: string) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.getByLabel('Email').fill(`${who}@demo.civicsense.example`);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL(/\/app/);
  return page;
}
const status = (p: Page, s: string) => expect(p.locator('header').getByText(s, { exact: true }).first()).toBeVisible();

test('a report travels from a new citizen to a confirmed repair', async ({ page, browser }) => {
  // 1. A new citizen signs up. The guarded page sends them there and brings them back.
  await page.goto('/app/report');
  await page.waitForURL(/\/login\?next=/);
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Name').fill('Playwright Citizen');
  await page.getByLabel('Email').fill(`pw${Date.now()}@test.example`);
  await page.getByLabel('Password').fill('a-strong-pass-1');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(/\/app\/report$/);

  // 2. Photo, words, position, AI draft.
  await page.getByLabel('Photo of the issue').setInputFiles('datasets/sample-images/pothole.jpg');
  await page.getByLabel('Describe it').fill('Large deep pothole near the bus stop');
  await page.getByRole('button', { name: 'Choose the location' }).click();
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByText(/Found you to within/)).toBeVisible();
  await page.getByRole('button', { name: 'Draft my report' }).click();
  await expect(page.getByText('Simulated AI')).toBeVisible();
  await expect(page.getByLabel('Category')).toHaveValue('ROAD_DAMAGE');
  await page.getByLabel('Title').fill('Pothole by the Playwright bus stop');
  await page.getByRole('button', { name: 'Send report' }).click();
  await page.waitForURL(/\/app\/complaints\/[a-f0-9]{24}/);
  await status(page, 'Submitted');
  const url = page.url();

  // 3. An administrator reviews and assigns. The citizen's open page updates without a reload.
  const admin = await as(browser, 'admin01');
  await admin.goto(url);
  await admin.getByRole('button', { name: 'Start review' }).click();
  await status(page, 'Under review');
  await admin.getByRole('button', { name: 'Verify', exact: true }).click();
  await admin.getByRole('button', { name: 'Assign worker' }).click();
  const dialog = admin.getByRole('dialog');
  const option = await dialog.locator('option', { hasText: 'Road Maintenance' }).first().getAttribute('value');
  await dialog.getByLabel('Worker').selectOption(option!);
  await dialog.getByRole('button', { name: 'Assign worker' }).click();
  await status(admin, 'Assigned');

  // 4. The worker finds the task and submits evidence.
  // The list is sorted by department and load, so read the chosen name back instead of assuming it.
  const name = await admin.locator('section', { hasText: 'Assignments' }).locator('strong').first().innerText();
  const worker = await as(browser, `worker${name.match(/\d+$/)![0].padStart(2, '0')}`);
  await expect(worker.getByRole('heading', { name: 'Your tasks' })).toBeVisible();
  await worker.goto(url);
  await worker.getByRole('button', { name: 'Start work' }).click();
  await worker.getByRole('button', { name: 'Submit finished work' }).click();
  await worker.getByLabel('After photos').setInputFiles('datasets/sample-images/pothole-fixed.jpg');
  await expect(worker.getByAltText('After photos 1')).toBeVisible();
  await worker.getByLabel('What was done').fill('Filled, compacted and sealed.');
  await worker.getByRole('dialog').getByRole('button', { name: 'Submit finished work' }).click();
  await status(worker, 'Resolution submitted');

  // 5. A person confirms, and the citizen rates and closes.
  await status(admin, 'Resolution submitted');
  await expect(admin.getByText(/You decide whether the work is complete/)).toBeVisible();
  await admin.getByRole('button', { name: 'Confirm resolved' }).click();
  await status(page, 'Resolved');
  await page.locator('label', { hasText: '5 out of 5' }).click();
  await page.getByRole('button', { name: 'Send rating' }).click();
  await expect(page.getByText('5 out of 5').last()).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await status(page, 'Closed');

  // 6. The dashboard counts it.
  await admin.goto('/app/admin');
  await expect(admin.getByText('261', { exact: true })).toBeVisible();
});

test('sessions survive a reload and end at logout', async ({ browser }) => {
  const p = await as(browser, 'citizen02');
  await p.reload();
  await expect(p.getByRole('heading', { name: /^Hello/ })).toBeVisible();
  await p.goto('/app/admin');
  await p.waitForURL(/\/app$/);
  await p.goto('/app/profile');
  await p.getByRole('button', { name: 'Log out' }).click();
  await p.waitForURL('/');
  await p.goto('/app');
  await p.waitForURL(/\/login/);
});

test('super administrator can change targets, flags and see the audit trail', async ({ browser }) => {
  const p = await as(browser, 'super01');
  await p.goto('/app/admin/settings');
  await p.getByRole('switch', { name: /Predictions/ }).click();
  await expect(p.getByText('Predictions turned off')).toBeVisible();
  await p.getByRole('switch', { name: /Predictions/ }).click();
  await p.goto('/app/admin/audit');
  await expect(p.getByText('settings.update').first()).toBeVisible();
});

test('the assistant answers with sources and handles Kannada', async ({ browser }) => {
  const p = await as(browser, 'citizen03');
  await p.goto('/app/assistant');
  await p.getByLabel('Your question').fill('water sewage helpline');
  await p.getByRole('button', { name: 'Send question' }).click();
  await expect(p.getByRole('link', { name: /1916/ })).toBeVisible();
  await p.getByLabel('Your question').fill('ಸಮಸ್ಯೆ ವರದಿ ಮಾಡುವುದು ಹೇಗೆ?');
  await p.getByRole('button', { name: 'Send question' }).click();
  await expect(p.getByText(/ಟಿಕೆಟ್ ಸಂಖ್ಯೆ ಸಿಗುತ್ತದೆ/)).toBeVisible();
});

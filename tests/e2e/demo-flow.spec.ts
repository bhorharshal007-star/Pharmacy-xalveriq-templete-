import { test, expect, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';

const SHOTS = resolve('docs/testing/screenshots');
mkdirSync(SHOTS, { recursive: true });
const OWNER = { email: 'owner@demo.local', password: 'DemoOwner#2026' }; // local demo seed only
const STAFF = { email: 'staff@demo.local', password: 'DemoStaff#2026' };

async function login(page: Page, who: { email: string; password: string }) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password').fill(who.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test.describe.configure({ mode: 'serial' });

test('public search, filters and language switch', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your neighbourhood pharmacy.' })).toBeVisible();
  await expect(page.getByText(/fictional store/i).first()).toBeVisible();
  await page.getByPlaceholder('e.g. Paracetamol 500').fill('paracetamol');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page).toHaveURL(/\/medicines\?q=paracetamol/);
  await expect(page.getByText(/\d+ results/)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/public-search-desktop.png`, fullPage: true });
  await page.getByRole('button', { name: 'Switch language to Hindi' }).click();
  await expect(page.getByRole('heading', { name: 'दवा उपलब्धता' })).toBeVisible();
  await page.getByRole('button', { name: 'भाषा अंग्रेज़ी में बदलें' }).click();
  await expect(page.getByRole('heading', { name: 'Medicine availability' })).toBeVisible();
});

for (const width of [360, 390, 768, 1024, 1440]) {
  test(`no horizontal overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['/', '/medicines?q=a', '/licence', '/pharmacist', '/contact', '/privacy']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${path} overflows at ${width}px`).toBeLessThanOrEqual(1);
    }
    if (width === 360) await page.screenshot({ path: `${SHOTS}/public-medicines-360.png`, fullPage: true });
  });
}

test('owner: import, publish, rollback, QR, logout', async ({ page }) => {
  await login(page, OWNER);
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();

  // Upload + preview + merge into draft
  await page.goto('/dashboard/import');
  await page.getByLabel('Stock file').setInputFiles(resolve('demo-data/sample-inventory.csv'));
  await page.getByRole('button', { name: 'Upload and preview' }).click();
  await expect(page.getByText('Preview summary', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Save to draft' }).click();
  await expect(page.getByText('Saved to draft', { exact: false })).toBeVisible();

  // Draft is private until published
  const before = await page.request.get('/api/public/pharmacy/sharma-medical-store-demo/inventory?q=rabeprazole');
  expect((await before.json()).total).toBe(0);

  await page.goto('/dashboard/history');
  await page.getByRole('button', { name: 'Publish to public website' }).click();
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText(/Published version \d+/)).toBeVisible();
  const after = await page.request.get('/api/public/pharmacy/sharma-medical-store-demo/inventory?q=rabeprazole');
  expect((await after.json()).total).toBe(1);
  await page.screenshot({ path: `${SHOTS}/dashboard-history.png`, fullPage: true });

  // Rollback to the previous version
  await page.getByRole('button', { name: 'Restore this version' }).first().click();
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText(/is public again/)).toBeVisible();
  const rolled = await page.request.get('/api/public/pharmacy/sharma-medical-store-demo/inventory?q=rabeprazole');
  expect((await rolled.json()).total).toBe(0);

  // QR poster renders an SVG code
  await page.goto('/dashboard/qr');
  await expect(page.locator('svg').first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/dashboard-qr.png` });

  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/dashboard/inventory');
  await expect(page).toHaveURL(/\/login/);
});

test('staff cannot publish or download backup', async ({ page }) => {
  await login(page, STAFF);
  await page.goto('/dashboard/history');
  await expect(page.getByText('cannot publish', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish to public website' })).toHaveCount(0);
  const backup = await page.request.get('/api/owner/export/backup.json');
  expect(backup.status()).toBe(403);
});

test('wrong password is rejected without revealing which field', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(OWNER.email);
  await page.getByLabel('Password').fill('not-the-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Email or password is incorrect')).toBeVisible();
});

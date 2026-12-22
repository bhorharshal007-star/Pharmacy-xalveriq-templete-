import { test, expect, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';

const SHOTS = resolve('test-results/screenshots');
mkdirSync(SHOTS, { recursive: true });
const OWNER = { email: 'owner@demo.local', password: 'DemoOwner#2026' }; // local demo seed only
const STAFF = { email: 'staff@demo.local', password: 'DemoStaff#2026' };
const ADMIN = { email: 'admin@demo.local', password: 'DemoAdmin#2026' };

async function login(page: Page, who: { email: string; password: string }) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password').fill(who.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test.describe.configure({ mode: 'serial' });

test('public search, filters and language switch', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Check medicine availability before you visit.' })).toBeVisible();
  await expect(page.getByText(/fictional store/i).first()).toBeVisible();
  await page.locator('#home-q').fill('paracetamol');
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
    for (const path of ['/', '/medicines?q=a', '/licence', '/about', '/contact', '/privacy']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${path} overflows at ${width}px`).toBeLessThanOrEqual(1);
    }
    if (width === 360) await page.screenshot({ path: `${SHOTS}/public-medicines-360.png`, fullPage: true });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: `${SHOTS}/public-home-${width}.png`, fullPage: true });
  });
}

test('homepage sections, demo contact preview and licence page', async ({ page }) => {
  await page.goto('/');
  for (const h of ['Medicine availability', 'About our pharmacy', 'Licence & pharmacist', 'Contact us', 'Opening hours'])
    await expect(page.getByRole('heading', { name: h, exact: true }).first()).toBeVisible();
  // The fictional store never links to a real phone number; the button explains the feature instead.
  expect(await page.locator('a[href^="tel:"], a[href*="wa.me"]').count()).toBe(0);
  await page.getByRole('button', { name: 'Call pharmacy' }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByText('no call, message or map link is opened', { exact: false })).toBeVisible();
  await dlg.getByRole('button', { name: 'OK' }).click();
  await expect(dlg).toBeHidden();
  // Quick access goes to the combined licence & pharmacist page; the old /pharmacist path still works.
  await page.getByRole('link', { name: /Registered pharmacist/ }).click();
  await expect(page).toHaveURL(/\/licence#pharmacist/);
  await expect(page.getByRole('heading', { name: 'Registered pharmacist' })).toBeVisible();
  await page.goto('/pharmacist');
  await expect(page).toHaveURL(/\/licence#pharmacist/);
  await page.screenshot({ path: `${SHOTS}/public-licence-pharmacist.png`, fullPage: true });
});

test('mobile menu opens and navigates at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.locator('#mobile-nav').getByRole('link', { name: 'About Us' }).click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.locator('#mobile-nav')).toHaveCount(0);
});

test('owner: branding settings and logo appear on the public site', async ({ page }) => {
  await login(page, OWNER);
  await page.goto('/dashboard/profile');
  await page.getByLabel('Logo').setInputFiles(resolve('demo-data/sample-logo.png'));
  await expect(page.locator('.media-preview img').first()).toBeVisible();
  await page.getByLabel('Website title (browser tab)').fill('Sharma Medical Store — sample website');
  await page.getByLabel('Services', { exact: true }).uncheck();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/dashboard-profile-branding.png`, fullPage: true });
  await page.goto('/');
  await expect(page.locator('.site-header img.brand-logo')).toHaveCount(0);
  await page.goto('/dashboard/history');
  await page.getByRole('button',{name:'Publish to public website'}).click();
  await page.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect(page.getByText(/Published version \d+/)).toBeVisible();
  await page.goto('/');
  await expect(page).toHaveTitle('Sharma Medical Store — sample website');
  await expect(page.locator('.site-header img.brand-logo')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Our services' })).toHaveCount(0);
  // restore the section so later runs start from the same state
  await page.goto('/dashboard/profile');
  await page.getByLabel('Services', { exact: true }).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible();
});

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
  await expect(page.getByRole('button', { name: 'Confirm', exact: true })).toBeVisible();
  await page.screenshot({path: SHOTS + '/approval.png', animations: 'disabled'});
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByText(/Published version \d+/)).toBeVisible();
  const after = await page.request.get('/api/public/pharmacy/sharma-medical-store-demo/inventory?q=rabeprazole');
  expect((await after.json()).total).toBe(1);
  await page.screenshot({ path: `${SHOTS}/dashboard-history.png`, fullPage: true });

  // Rollback to the previous version
  await page.getByRole('button', { name: 'Restore this version' }).first().click();
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByText(/is public again/)).toBeVisible();
  const rolled = await page.request.get('/api/public/pharmacy/sharma-medical-store-demo/inventory?q=rabeprazole');
  expect((await rolled.json()).total).toBe(0);

  // QR poster renders an SVG code
  await page.goto('/dashboard/qr');
  await expect(page.locator('.qr svg').first()).toBeVisible();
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
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Email or password is incorrect')).toBeVisible();
});

test('staff prepares a medicine and the approved selling price appears in the storefront', async ({page}) => {
  await login(page, STAFF);
  await page.goto('/dashboard/inventory/new');
  await page.locator('#it-name').fill('Store workflow sample');
  await page.locator('#it-comp').fill('Sample ingredient');
  await page.locator('#it-pack').fill('10 tablets');
  await page.locator('#it-selling').fill('22.50');
  await page.getByRole('button', {name:'Save Draft', exact:true}).click();
  await expect(page.locator('#it-name')).toHaveCount(0);
  await page.getByRole('button',{name:'Log out'}).click();
  await page.goto('/medicines?q=Store+workflow+sample');
  await expect(page.locator('tbody tr')).toHaveCount(0);
  await login(page, OWNER);
  await page.goto('/dashboard/history');
  await page.getByRole('button',{name:'Publish to public website'}).click();
  await page.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect(page.getByText(/Published version \d+/)).toBeVisible();
  await page.getByRole('button',{name:'Log out'}).click();
  await page.goto('/medicines?q=Store+workflow+sample');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Sample ingredient');
  await expect(page.locator('tbody')).toContainText('22.50');
});

test('owner saves and publishes a medicine after explicit review', async ({page}) => {
  await login(page, OWNER);
  await page.goto('/dashboard/inventory/new');
  await page.locator('#it-name').fill('One click publication sample');
  await page.locator('#it-comp').fill('Fictional test ingredient');
  await page.locator('#it-qty').fill('8');
  await page.getByRole('button',{name:'Save & review'}).click();
  await page.getByRole('button',{name:'Publish to public website'}).click();
  await page.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect(page.getByText(/Published version \d+/)).toBeVisible();
  await page.goto('/medicines?q=One+click+publication+sample');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Fictional test ingredient');
});

test('unconfigured social and SMS methods stay hidden on the customer login', async ({page}) => {
  await page.goto('/login');
  await expect(page.getByRole('heading',{name:'Welcome back.'})).toBeVisible();
  await expect(page.getByText('Continue with Google')).toHaveCount(0);
  await expect(page.getByText('Continue with Facebook')).toHaveCount(0);
  await expect(page.getByText('Continue with mobile number')).toHaveCount(0);
  await page.setViewportSize({width:390,height:844});
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth',390);
});

test('administrator signs in, sees only assigned stores and publishes to one store', async ({page}) => {
  await page.goto('/login?workspace=admin');
  await expect(page.getByText('Xalveriq administration')).toBeVisible();
  await page.getByLabel('Email').fill(ADMIN.email);
  await page.getByLabel('Password').fill(ADMIN.password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading',{name:'Pharmacy operations'})).toBeVisible();
  await expect(page.locator('.admin-store')).toHaveCount(2);
  await expect(page.getByText('isolation-fixture-store')).toHaveCount(0);
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
  await page.setViewportSize({width:1280,height:800});
  await page.locator('.admin-store').filter({hasText:'Sharma Medical Store'}).getByRole('button',{name:'Manage pharmacy'}).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/dashboard/inventory/new');
  await page.locator('#it-name').fill('Administrator publication sample');
  await page.locator('#it-comp').fill('Fictional admin ingredient');
  await page.getByRole('button',{name:'Save & review'}).click();
  await page.getByRole('button',{name:'Publish to public website'}).click();
  await page.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect(page.getByText(/Published version \d+/)).toBeVisible();
  await page.goto('/medicines?q=Administrator+publication+sample');
  await expect(page.locator('tbody tr')).toHaveCount(1);
});

test('recovers from an unavailable catalogue without showing invented stock',async({page})=>{
  await page.route('**/api/public/pharmacy/sharma-medical-store-demo',route=>route.fulfill({status:503,json:{error:{code:'unavailable',message:'Offline'}}}));
  await page.goto('/medicines');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(0);
  await page.unroute('**/api/public/pharmacy/sharma-medical-store-demo');
  await page.locator('#main button').first().click();
  await expect(page.locator('tbody tr').first()).toBeVisible();
});

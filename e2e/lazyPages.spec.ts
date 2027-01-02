import type { Page } from '@playwright/test';
import { editor, fillNewInvoice, saveInvoice, saveSupplier } from './forms';
import { listPage } from './listPage';
import { navLink } from './navigation';
import { expect, test } from './test';

// The worker would answer for the blocked or delayed file.
test.use({ serviceWorkers: 'block' });

const SETTINGS_CODE = '**/assets/Settings-*.js';
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

test('Settings whose code cannot be had say what to do, and open after the page is loaded again', async ({ page }) => {
  // Let through only by the reload: a fetch ahead that comes late would otherwise bring the page in by itself.
  let reloaded = false;
  await page.route(SETTINGS_CODE, (route) => (reloaded ? route.continue() : route.abort()));
  await page.goto('./#faktury');
  await navLink(page, 'Nastavení').click();
  await expect(heading(page)).toHaveText('Nastavení');
  await expect(page.getByRole('alert')).toContainText('Načti stránku znovu');

  page.on('request', (request) => {
    if (request.isNavigationRequest()) reloaded = true;
  });
  await page.getByRole('button', { name: 'Načíst znovu' }).click();
  await expect(page.getByLabel('IČO', { exact: true })).toBeVisible();
});

test('the old page stays for slow code, then the next one says it is opening and keeps the focus', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(SETTINGS_CODE, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('./#faktury');
  await navLink(page, 'Nastavení').focus();
  await page.keyboard.press('Enter');

  await expect(page.getByRole('status').filter({ hasText: 'Otevírám…' })).toBeVisible();
  await expect(heading(page)).toHaveText('Nastavení');
  await expect(heading(page)).toBeFocused();
  await expect(page).toHaveTitle(/Nastavení/);

  release();
  await expect(page.getByLabel('IČO', { exact: true })).toBeVisible();
  await expect(heading(page)).toHaveText('Nastavení');
  await expect(heading(page)).toBeFocused();
});

test('a page fetched again by keyboard says so, says a second failure again and gets the focus', async ({ page }) => {
  // With no storage a reload would lose the data, so the page is only fetched again.
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new Error('blocked');
    };
  });
  let release = () => {};
  const gate = () => new Promise<void>((resolve) => (release = resolve));
  let held = Promise.resolve();
  let lost = true;
  await page.route(SETTINGS_CODE, async (route) => {
    await held;
    await (lost ? route.abort() : route.continue());
  });
  await page.goto('./#faktury');
  await navLink(page, 'Nastavení').click();
  const again = page.getByRole('button', { name: 'Zkusit znovu' });
  const said = page.getByRole('alert').filter({ hasText: 'Stránku se nepodařilo načíst' });
  await expect(said).toContainText('Zkus to znovu');
  await page.waitForLoadState('networkidle');

  held = gate();
  await again.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Otevírám…' })).toBeVisible();
  await expect(said).toHaveCount(0);
  await expect(heading(page)).toBeFocused();
  release();
  await expect(said).toContainText('Zkus to znovu');

  lost = false;
  held = Promise.resolve();
  await again.press('Enter');
  await expect(page.getByLabel('IČO', { exact: true })).toBeVisible();
  await expect(heading(page)).toBeFocused();
});

test('in a visit that stores nothing, no part that failed sends the user to reload', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new Error('blocked');
    };
  });
  const lost = new Set(['StatsPanel', 'AccountantExportBody', 'IncomeSummaryBody', 'isdoc', 'FakturoidPicked']);
  await page.route('**/assets/*.js', (route) =>
    lost.has(/assets\/([A-Za-z]+)-/.exec(route.request().url())?.[1] ?? '') ? route.abort() : route.continue(),
  );
  const said = (what: string) => page.getByRole('alert').filter({ hasText: what });
  const noReload = /Zkus to znovu\. Stránku neobnovuj, co se neukládá, by se ztratilo\.$/;

  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '100' }]);
  await saveInvoice(page);
  await navLink(page, 'Faktury').click();
  await expect(said('Přehled za rok se nepodařilo načíst.')).toHaveText(noReload);
  lost.delete('StatsPanel');
  await page.getByRole('button', { name: 'Zkusit znovu' }).press('Enter');
  const income = page.locator('.income-summary > summary');
  await expect(income).toBeFocused();

  await income.click();
  await expect(said('Přehled se nepodařilo načíst.')).toHaveText(noReload);
  await listPage.accountantExport(page).click();
  await expect(said('Export se nepodařilo načíst.')).toHaveText(noReload);
  await listPage.numberLink(page, '2026-09-001').click();
  await page.getByRole('button', { name: 'Stáhnout ISDOC' }).click();
  await expect(said('Soubor se nepodařilo vytvořit.')).toHaveText(noReload);
  await navLink(page, 'Nastavení').click();
  await page
    .getByLabel('Vybrat soubor z Fakturoidu')
    .setInputFiles({ name: 'export.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n') });
  await expect(said('Import se nepodařilo načíst.')).toHaveText(noReload);
});

const EDITOR_CODE = '**/assets/InvoiceEditor-*.js';

test('an editor whose code cannot be had says what to do, and opens after the page is loaded again', async ({
  page,
}) => {
  await page.route(EDITOR_CODE, (route) => route.abort());
  await page.goto('./#faktury');
  await navLink(page, 'Nová faktura').click();
  await expect(heading(page)).toHaveText('Nová faktura');
  await expect(page.getByRole('alert')).toContainText('Načti stránku znovu');

  await page.waitForLoadState('networkidle');
  await page.unroute(EDITOR_CODE);
  await page.getByRole('button', { name: 'Načíst znovu' }).click();
  await expect(editor.price(page).first()).toBeVisible();
});

test('a late editor says it is opening and then takes over', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(EDITOR_CODE, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('./#nova-faktura');
  await expect(page.getByRole('status').filter({ hasText: 'Otevírám…' })).toBeVisible();
  await expect(heading(page)).toHaveText('Nová faktura');

  release();
  await expect(editor.price(page).first()).toBeVisible();
});

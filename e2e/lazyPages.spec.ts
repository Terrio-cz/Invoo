import type { Page } from '@playwright/test';
import { navLink } from './navigation';
import { expect, test } from './test';

// The worker would answer for the blocked or delayed file.
test.use({ serviceWorkers: 'block' });

const SETTINGS_CODE = '**/assets/Settings-*.js';
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

test('Settings whose code cannot be had say what to do, and open after the page is loaded again', async ({ page }) => {
  await page.route(SETTINGS_CODE, (route) => route.abort());
  await page.goto('./#faktury');
  await navLink(page, 'Nastavení').click();
  await expect(heading(page)).toHaveText('Nastavení');
  await expect(page.getByRole('alert')).toContainText('Načti stránku znovu');

  // No fetch still on its way, which would bring the page in by itself once the file is let through.
  await page.waitForLoadState('networkidle');
  await page.unroute(SETTINGS_CODE);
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

import { join } from 'node:path';
import { fillNewInvoice, restoreBackup, saveInvoice, saveSupplier } from './forms';
import { expect, fixClock, test } from './test';

test('a downloaded backup restores the invoice and the supplier in another browser', async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj webu', quantity: '3', price: '1234,50' }]);
  await saveInvoice(page);
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Nastavení' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Stáhnout zálohu (JSON)' }).click();
  const file = testInfo.outputPath('zaloha.json');
  await (await download).saveAs(file);

  const context = await browser.newContext({ baseURL });
  await fixClock(context);
  const other = await context.newPage();
  await other.goto('./');
  await restoreBackup(other, file);
  await expect(other.getByLabel('Jméno nebo název firmy')).toHaveValue('Ukázka s.r.o.');
  await expect(other.getByLabel('Číslo účtu', { exact: true })).toHaveValue('2000145399');
  await other.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
  await other.getByRole('link', { name: 'Otevřít fakturu 2026-09-001' }).click();
  const paper = other.getByRole('article', { name: 'Faktura 2026-09-001' });
  await expect(paper).toContainText('Odběratel Test a.s.');
  await expect(paper).toContainText('3 703,50 Kč');
  await context.close();
});

test('a version 1 backup from Invokit restores with its totals', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, join(import.meta.dirname, 'fixtures', 'backup-v1.json'));
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
  await page.getByRole('link', { name: 'Otevřít fakturu 2025-03-001' }).click();

  const paper = page.getByRole('article', { name: 'Faktura 2025-03-001' });
  await expect(paper).toContainText('Starý Odběratel s.r.o.');
  // 2,5 × 1 200,00 + 3 × 99,90
  await expect(paper).toContainText('3 299,70 Kč');
});

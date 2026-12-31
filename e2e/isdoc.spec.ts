import { readFile } from 'node:fs/promises';
import { blobTypes, recordBlobTypes } from './blobTypes';
import { fillInvoiceDiscount, fillNewInvoice, mixedItems, restoreBackup, saveInvoice, saveSupplier } from './forms';
import { largestBackup } from './largestBackup';
import { expect, test } from './test';

test('the ISDOC file of a saved invoice carries the total of the paper and nothing leaves the browser', async ({
  page,
  baseURL,
}) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  await fillNewInvoice(page, mixedItems, { dic: 'CZ90000005' });
  await fillInvoiceDiscount(page, { number: '10', kind: '%' });
  await saveInvoice(page);
  await expect(page.getByRole('article')).toContainText('9 367,20 Kč');

  await recordBlobTypes(page);
  const origins = new Set<string>();
  page.on('request', (request) => origins.add(new URL(request.url()).origin));
  const button = page.getByRole('button', { name: 'Stáhnout ISDOC' });
  await expect(button).toHaveAccessibleDescription(/^Soubor pro účetní\./);
  const download = page.waitForEvent('download');
  await button.click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('faktura-2026-09-001.isdoc');
  const xml = await readFile(await file.path(), 'utf8');
  expect(xml).toContain('<PayableAmount>9367.20</PayableAmount>');
  expect(xml).toContain('<Name>Odběratel Test a.s.</Name>');
  expect(await blobTypes(page)).toEqual(['application/xml;charset=utf-8']);
  await expect(page.getByText('ISDOC se stahuje jako faktura-2026-09-001.isdoc.')).toBeVisible();
  expect([...origins].filter((origin) => origin !== new URL(baseURL ?? '').origin)).toEqual([]);
});

test('an invoice without a due date gives no ISDOC file until the date is filled in', async ({ page }) => {
  const backup = largestBackup('invoo');
  const data = JSON.parse(backup.buffer.toString()) as { invoices: object[] };
  Object.assign(data.invoices[0]!, { dueDate: '' });
  // A small laptop, where the button is at the bottom of the scrolling panel.
  await page.setViewportSize({ width: 1366, height: 650 });
  await page.goto('./');
  await restoreBackup(page, { ...backup, buffer: Buffer.from(JSON.stringify(data)) });
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
  await page.getByRole('link', { name: 'Otevřít fakturu 2026-09-001' }).click();

  const names: string[] = [];
  page.on('download', (file) => names.push(file.suggestedFilename()));
  const button = page.getByRole('button', { name: 'Stáhnout ISDOC' });
  await button.click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Zadej platné datum splatnosti. Pak zkus ISDOC stáhnout znovu.');
  await expect(alert).toBeInViewport({ ratio: 1 });
  await alert.getByRole('link', { name: 'Upravit fakturu' }).click();
  await page.getByLabel('Datum splatnosti').fill('2026-09-16');
  await saveInvoice(page);

  await expect(page.getByRole('article')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  const download = page.waitForEvent('download');
  await button.click();
  await download;
  // The refused click gave no file: this is the only one.
  expect(names).toEqual(['faktura-2026-09-001.isdoc']);
});

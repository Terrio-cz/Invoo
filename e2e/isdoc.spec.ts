import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { blobTypes, recordBlobTypes } from './blobTypes';
import { fillInvoiceDiscount, fillNewInvoice, mixedItems, restoreBackup, saveInvoice, saveSupplier } from './forms';
import { largestBackup } from './largestBackup';
import { expect, test } from './test';

interface RestoredInvoice {
  dueDate: string;
  paymentMethod: string;
  supplier: { party: { street: string } };
  items: { id: string }[];
}

/** A restored invoice, opened; `change` edits it before the restore. */
async function openRestored(page: Page, change: (invoice: RestoredInvoice) => void): Promise<void> {
  const backup = largestBackup('invoo');
  const data = JSON.parse(backup.buffer.toString()) as { invoices: RestoredInvoice[] };
  change(data.invoices[0]!);
  await page.goto('./');
  await restoreBackup(page, { ...backup, buffer: Buffer.from(JSON.stringify(data)) });
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
  await page.getByRole('link', { name: 'Otevřít fakturu 2026-09-001' }).click();
}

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
  // A small laptop, where the button is at the bottom of the scrolling panel.
  await page.setViewportSize({ width: 1366, height: 650 });
  await openRestored(page, (invoice) => {
    invoice.dueDate = '';
  });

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

test('an invoice without the street of its supplier leads to the settings instead of a file', async ({ page }) => {
  await openRestored(page, (invoice) => {
    invoice.supplier.party.street = '';
  });
  await page.getByRole('button', { name: 'Stáhnout ISDOC' }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Faktuře chybí tvoje údaje: ulice.');
  await alert.getByRole('link', { name: 'Otevřít Nastavení' }).click();
  await expect(page.getByRole('heading', { name: 'Nastavení', level: 1 })).toBeVisible();
});

test('the page says what to check in the ISDOC file until the invoice is saved in the editor', async ({ page }) => {
  await openRestored(page, (invoice) => {
    invoice.paymentMethod = 'Hotově';
    // The migration from Invokit numbers the rows; the third one is at 0 %.
    invoice.items.forEach((item, i) => (item.id = String(i + 1)));
  });
  const button = page.getByRole('button', { name: 'Stáhnout ISDOC' });
  const remarks = page.getByRole('complementary').getByRole('status');
  const first = page.waitForEvent('download');
  await button.click();
  await first;
  await expect(remarks).toContainText('Sazbu 0 % u některé položky ještě nikdo nepotvrdil.');
  await expect(remarks).toContainText('V souboru nejsou údaje k platbě kvůli způsobu úhrady na faktuře.');
  await remarks.getByRole('link', { name: 'Upravit fakturu' }).click();
  await saveInvoice(page);

  await expect(page.getByRole('article')).toBeVisible();
  await expect(remarks).toBeEmpty();
  const second = page.waitForEvent('download');
  await button.click();
  await second;
  await expect(remarks).toHaveText(
    'V souboru nejsou údaje k platbě kvůli způsobu úhrady na faktuře. Ten je jen v poznámce.',
  );
});

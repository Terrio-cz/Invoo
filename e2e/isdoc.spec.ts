import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { blobTypes, recordBlobTypes } from './blobTypes';
import {
  editor,
  fillInvoiceDiscount,
  fillNewInvoice,
  mixedItems,
  restoreBackup,
  saveInvoice,
  saveSupplier,
} from './forms';
import { largestBackup } from './largestBackup';
import { listPage } from './listPage';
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
  await listPage.openInvoice(page, '2026-09-001').click();
}

/** Waits until the page has stood still for 20 frames: a smooth scroll has then run to its end, or was stopped. */
async function scrollEnd(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last = window.scrollY;
        let still = 0;
        const frame = () => {
          still = window.scrollY === last ? still + 1 : 0;
          last = window.scrollY;
          if (still === 20) resolve();
          else requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      }),
  );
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
  await editor.openDue(page);
  await editor.dueDate(page).fill('2026-09-16');
  await saveInvoice(page);

  await expect(page.getByRole('article')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  const download = page.waitForEvent('download');
  await button.click();
  await download;
  // The refused click gave no file: this is the only one.
  expect(names).toEqual(['faktura-2026-09-001.isdoc']);
});

test('the reason for no ISDOC file stays in view when the page was still scrolling to its top', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 650 });
  await openRestored(page, (invoice) => {
    invoice.dueDate = '';
  });
  await expect(page.getByRole('button', { name: 'Stáhnout ISDOC' })).toBeVisible();
  // The scroll of the opening itself: one restarted in the same moment it is stopped may not run at all.
  await scrollEnd(page);
  // Opening an invoice from a scrolled page starts this same smooth scroll; here the click surely comes before its end.
  await page.evaluate(() => {
    window.scrollTo({ top: 900, behavior: 'instant' });
    window.scrollTo(0, 0);
    document.querySelector<HTMLButtonElement>('.isdoc-download .btn')!.click();
  });
  // A scroll left running would take the message out of view only later.
  await scrollEnd(page);
  await expect(page.getByRole('alert')).toBeInViewport({ ratio: 1 });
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

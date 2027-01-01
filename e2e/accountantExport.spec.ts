import { readFile } from 'node:fs/promises';
import { emptyAppData } from '../src/storage/appData';
import { DATA_KEY } from '../src/storage/appDataStorage';
import { fixtureInvoice } from '../src/test/invoiceFixture';
import { blobTypes, recordBlobTypes } from './blobTypes';
import { fillNewInvoice, saveInvoice, saveSupplier } from './forms';
import { expect, test } from './test';

test('the accountant export downloads the chosen month, whatever the list is searching for', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  await fillNewInvoice(page, [
    { description: 'Vývoj', quantity: '3', price: '1234,50', vatRate: '21' },
    { description: 'Kniha', quantity: '1', price: '100', vatRate: '12' },
    { description: 'Poštovné', quantity: '1', price: '200', vatRate: '0' },
  ]);
  await page.getByLabel('Název nebo jméno').fill('Novák; syn "A"');
  await page.getByLabel('IČO (nepovinné)').fill('00001121');
  await page.getByLabel('Datum splatnosti').fill('2026-09-16');
  await saveInvoice(page);
  await expect(page.getByRole('article')).toBeVisible();
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
  await page.getByRole('searchbox', { name: /^Hledat podle/ }).fill('nic takového');

  await page.getByText('Export pro účetní').click();
  const month = page.getByLabel('Měsíc', { exact: true });
  const button = page.getByRole('button', { name: 'Stáhnout CSV' });
  await expect(month).toHaveValue('8');
  await expect(page.getByRole('status').filter({ hasText: 'období' })).toHaveText(
    'V tomhle období není žádná faktura.',
  );
  await expect(button).toBeDisabled();
  await month.selectOption({ label: 'Září' });
  await expect(page.getByRole('status').filter({ hasText: 'V souboru' })).toHaveText('V souboru bude: 1 faktura');

  await recordBlobTypes(page);
  const download = page.waitForEvent('download');
  await button.click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('invoo-faktury-2026-09-podle-duzp.csv');
  const expected =
    '\ufeffČíslo faktury;Datum vystavení;DUZP;Datum splatnosti;Odběratel;IČO;DIČ;Základ 21 %;DPH 21 %;' +
    'Základ 12 %;DPH 12 %;Základ 0 %;Základ v přenesené daňové povinnosti;Částka neplátce DPH;' +
    'Zaokrouhlení;Celkem;Zaplaceno dne;Stav\r\n' +
    '"\t2026-09-001";2026-09-02;2026-09-02;2026-09-16;"Novák; syn ""A""";"\t00001121";;"3703,50";"777,74";' +
    '100;12;200;;;;"4793,24";;Čeká na platbu\r\n';
  expect(await readFile(await file.path())).toEqual(Buffer.from(expected, 'utf8'));
  expect(await blobTypes(page)).toEqual(['text/csv;charset=utf-8']);

  await page.getByLabel('Období').selectOption({ label: 'Vlastní' });
  const from = page.getByLabel('Od', { exact: true });
  const to = page.getByLabel('Do', { exact: true });
  await expect(from).toHaveValue('2026-09-01');
  await expect(to).toHaveValue('2026-09-30');
  await from.fill('2026-10-01');
  await expect(page.getByRole('alert')).toHaveText('Konec období je dřív než začátek.');
  await expect(button).toBeDisabled();
  await to.fill('');
  await expect(page.getByRole('status').filter({ hasText: 'období' })).toHaveText('Vyplň začátek i konec období.');
  await expect(button).toBeDisabled();
});

test('a picked period stays the same period when the tab lives into the next month', async ({ page, context }) => {
  const on = (day: string) => context.clock.setFixedTime(new Date(`${day}T10:00:00+02:00`));
  const year = page.locator('#ae-year');
  const month = page.getByLabel('Měsíc', { exact: true });
  const kept = () => page.evaluate(() => sessionStorage.getItem('invoo.panel.accountantExport') ?? '');

  await on('2026-06-15');
  await page.goto('./');
  await page.evaluate(([key, data]) => localStorage.setItem(key, data), [
    DATA_KEY,
    JSON.stringify({ ...emptyAppData(), invoices: [fixtureInvoice()] }),
  ] as const);
  await page.goto('./#faktury');
  await page.reload();
  await page.getByText('Export pro účetní').click();
  await expect(month).toHaveValue('5');
  // The year alone is picked: what is shown is May 2025, and that is what was chosen.
  await year.selectOption('2025');
  await on('2026-07-15');
  await page.reload();
  await expect(year).toHaveValue('2025');
  await expect(month).toHaveValue('5');

  // The month alone, in January: November of last year, also when seen in February.
  await page.evaluate(() => sessionStorage.clear());
  await on('2027-01-15');
  await page.reload();
  await page.getByText('Export pro účetní').click();
  await expect(year).toHaveValue('2026');
  await month.selectOption({ label: 'Listopad' });
  await expect.poll(kept).toContain('"month":11');
  await on('2027-02-15');
  await page.reload();
  await expect(month).toHaveValue('11');
  await expect(year).toHaveValue('2026');

  // What was never touched goes on following the day.
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await page.getByText('Export pro účetní').click();
  await expect(month).toHaveValue('1');
  await expect(year).toHaveValue('2027');
});

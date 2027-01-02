import { readFile } from 'node:fs/promises';
import { emptyAppData } from '../src/storage/appData';
import { DATA_KEY } from '../src/storage/appDataStorage';
import { fixtureInvoice } from '../src/test/invoiceFixture';
import { blobTypes, recordBlobTypes } from './blobTypes';
import { editor, fillNewInvoice, saveInvoice, saveSupplier } from './forms';
import { listPage } from './listPage';
import { expect, test } from './test';

test('the accountant export downloads the chosen month, whatever the list is searching for', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  await fillNewInvoice(page, [
    { description: 'Vývoj', quantity: '3', price: '1234,50', vatRate: '21' },
    { description: 'Kniha', quantity: '1', price: '100', vatRate: '12' },
    { description: 'Poštovné', quantity: '1', price: '200', vatRate: '0' },
  ]);
  await editor.customerName(page).fill('Novák; syn "A"');
  await editor.ico(page).fill('00001121');
  await editor.openDue(page);
  await editor.dueDate(page).fill('2026-09-16');
  await saveInvoice(page);
  await expect(page.getByRole('article')).toBeVisible();
  await listPage.open(page);
  await listPage.search(page).fill('nic takového');

  await listPage.accountantExport(page).click();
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
    'Zaokrouhlení;Celkem;Zaplaceno dne;Stav;Doklad;Opravuje fakturu;Důvod opravy\r\n' +
    '"\t2026-09-001";2026-09-02;2026-09-02;2026-09-16;"Novák; syn ""A""";"\t00001121";;"3703,50";"777,74";' +
    '100;12;200;;;;"4793,24";;Čeká na platbu;Faktura;;\r\n';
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
  await listPage.accountantExport(page).click();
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
  await listPage.accountantExport(page).click();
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
  await listPage.accountantExport(page).click();
  await expect(month).toHaveValue('1');
  await expect(year).toHaveValue('2027');
});

test.describe('when the fields of the export do not load', () => {
  // The worker would serve the file from its own cache.
  test.use({ serviceWorkers: 'block' });

  test('a retry by keyboard says a second failure again, then brings the fields', async ({ page }) => {
    let lost = true;
    await page.route('**/assets/AccountantExportBody-*.js', (route) => (lost ? route.abort() : route.continue()));
    await page.goto('./');
    await saveSupplier(page);
    await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '100' }]);
    await saveInvoice(page);
    await listPage.open(page);
    await listPage.accountantExport(page).click();
    const said = page.getByRole('alert').filter({ hasText: 'Export se nepodařilo načíst.' });
    const again = page.getByRole('button', { name: 'Zkusit znovu' });

    await again.press('Enter');
    await expect(said).toBeVisible();
    await expect(page.locator('.accountant-export > summary')).toBeFocused();

    lost = false;
    await again.press('Enter');
    await expect(page.getByLabel('Měsíc', { exact: true })).toBeVisible();
    await expect(page.locator('.accountant-export > summary')).toBeFocused();
    await expect(said).toHaveCount(0);
  });
});

import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { fillNewInvoice, restoreBackup, saveInvoice } from './forms';
import { expect, test } from './test';

const CHECK_HINT = /Sazbu 0 % u některých položek Invoo převzalo z Invokitu nebo z uložené položky/;

/** The v1 fixture of a VAT payer, with one saved item in the catalog. */
function payerData() {
  const data = JSON.parse(readFileSync(new URL('./fixtures/backup-v1.json', import.meta.url), 'utf8')) as {
    items: object[];
    invoices: {
      number: string;
      vatPayer: boolean;
      supplier: { dic: string };
      items: object[];
    }[];
  };
  data.invoices[0]!.vatPayer = true;
  data.invoices[0]!.supplier.dic = 'CZ90000005';
  data.items = [{ quantity: '1', unit: 'h', description: 'Konzultace', unitPrice: '1200' }];
  return data;
}

const backup = (data: object) => ({
  name: 'zaloha.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(data)),
});

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name });
const rate = (page: Page) => page.getByLabel('DPH', { exact: true });
const description = (page: Page) => page.getByLabel('Popis', { exact: true });
const duplicate = (page: Page) => page.getByRole('button', { name: 'Duplikovat' }).click();

test('a copy of a migrated invoice asks about its 0 % until it is saved in the editor', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, backup(payerData()));
  await nav(page, 'Faktury').click();
  await page.getByRole('link', { name: '2025-03-001', exact: true }).click();
  await duplicate(page);
  await expect(page.getByText(/Zkontroluj sazby DPH a ceny\./)).toBeVisible();
  await expect(page.getByText(CHECK_HINT)).toBeVisible();
  await expect(rate(page).first()).toHaveValue('0');

  await page.reload();
  await expect(page.getByText(CHECK_HINT)).toBeVisible();

  await saveInvoice(page);
  await duplicate(page);
  await expect(rate(page).first()).toHaveValue('0');
  await expect(page.getByText(CHECK_HINT)).toHaveCount(0);

  await nav(page, 'Faktury').click();
  await page.getByRole('link', { name: '2025-03-001', exact: true }).click();
  await expect(page.getByRole('article', { name: 'Faktura 2025-03-001' })).toContainText('3 299,70 Kč');
});

test('a payer who picks a migrated catalog item is asked to check its 0 %', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, backup(payerData()));
  await nav(page, 'Nová faktura').click();
  await description(page).fill('Konzultace');
  await description(page).press('Tab');

  await expect(rate(page)).toHaveValue('0');
  await expect(page.getByText(CHECK_HINT)).toBeVisible();

  await page.reload();
  await expect(page.getByText(CHECK_HINT)).toBeVisible();
});

test('a picked 0 % nobody confirmed is still asked about after the row is renamed and the page reloaded', async ({
  page,
}) => {
  await page.goto('./');
  await restoreBackup(page, backup(payerData()));
  await nav(page, 'Nová faktura').click();
  await description(page).fill('Konzultace');
  await description(page).press('Tab');
  await description(page).fill('Konzultace leden');
  await description(page).press('Tab');
  await expect(page.getByLabel('Cena bez DPH', { exact: true })).toHaveValue('1200');

  await page.reload();
  await expect(description(page)).toHaveValue('Konzultace leden');
  await expect(rate(page)).toHaveValue('0');
  await expect(page.getByText(CHECK_HINT)).toBeVisible();
});

test('the question about a picked 0 % ends once the rate of the row is chosen, also after a reload', async ({
  page,
}) => {
  await page.goto('./');
  await restoreBackup(page, backup(payerData()));
  await nav(page, 'Nová faktura').click();
  await description(page).fill('Konzultace');
  await description(page).press('Tab');
  await expect(page.getByText(CHECK_HINT)).toBeVisible();

  await rate(page).selectOption('12');
  await expect(page.getByText(CHECK_HINT)).toHaveCount(0);
  await rate(page).selectOption('0');
  await expect(page.getByText(CHECK_HINT)).toHaveCount(0);

  await page.reload();
  await expect(description(page)).toHaveValue('Konzultace');
  await expect(rate(page)).toHaveValue('0');
  await expect(page.getByText(CHECK_HINT)).toHaveCount(0);
});

/** An unsaved Invokit draft next to the data it migrates with. */
async function openWithDraft(page: Page, data: ReturnType<typeof payerData>) {
  const draft = { ...data.invoices[0], number: '2025-03-002' };
  // Before the first load: an empty start writes its own data and no longer migrates.
  await page.addInitScript(
    ([stored, unsaved]) => {
      localStorage.setItem('invokit.data.v1', stored!);
      localStorage.setItem('invokit.draft.v1', unsaved!);
    },
    [JSON.stringify(data), JSON.stringify(draft)],
  );
  await page.goto('./');
}

test("a payer's unsaved Invokit draft asks about its 0 %", async ({ page }) => {
  await openWithDraft(page, payerData());
  await nav(page, 'Nová faktura').click();

  await expect(page.getByLabel('Číslo faktury')).toHaveValue('2025-03-002');
  await expect(page.getByText(CHECK_HINT)).toBeVisible();
});

test('a refused save keeps the focus on the faulty migrated row and the question', async ({ page }) => {
  await openWithDraft(page, payerData());
  await nav(page, 'Nová faktura').click();
  await page.getByLabel('Typ slevy', { exact: true }).first().selectOption('Kč');
  const discount = page.getByLabel('Sleva', { exact: true }).first();
  await discount.fill('99999');
  await saveInvoice(page);

  await expect(discount).toBeFocused();
  await expect(page.getByText(CHECK_HINT)).toBeVisible();
});

test('a raised migrated row set back to 0 % is not asked about, also after a reload', async ({ page }) => {
  const data = payerData();
  data.invoices[0]!.vatPayer = false;
  await openWithDraft(page, data);
  await nav(page, 'Nastavení').click();
  await page.getByRole('button', { name: 'Plátce DPH', exact: true }).click();
  await page.getByLabel('DIČ', { exact: true }).fill('CZ90000005');
  await page.getByRole('button', { name: 'Uložit údaje' }).click();
  await nav(page, 'Nová faktura').click();
  await expect(rate(page).first()).toHaveValue('21');
  await rate(page).first().selectOption('0');
  await expect(page.getByText(CHECK_HINT)).toHaveCount(0);

  await page.reload();
  await expect(rate(page).first()).toHaveValue('0');
  await expect(page.getByText(CHECK_HINT)).toHaveCount(0);
});

test("a payer's own 0 % item picked into a migrated row is not asked about", async ({ page }) => {
  const data = payerData();
  data.invoices[0]!.items.length = 1;
  await page.goto('./');
  await restoreBackup(page, backup(data));
  await fillNewInvoice(page, [{ description: 'Kurz', quantity: '1', price: '100', vatRate: '0' }]);
  await saveInvoice(page);
  await nav(page, 'Faktury').click();
  await page.getByRole('link', { name: 'Upravit fakturu 2025-03-001' }).click();
  await expect(page.getByText(CHECK_HINT)).toBeVisible();

  await description(page).fill('Kurz');
  await description(page).press('Tab');
  await expect(page.getByLabel('Cena bez DPH', { exact: true })).toHaveValue('100');
  await expect(page.getByText(CHECK_HINT)).toHaveCount(0);
});

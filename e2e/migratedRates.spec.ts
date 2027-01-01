import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { editor, fillNewInvoice, restoreBackup, saveInvoice } from './forms';
import { detailPage } from './detailPage';
import { listPage } from './listPage';
import { settingsPage } from './settingsPage';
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

test('a copy of a migrated invoice asks about its 0 % until it is saved in the editor', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, backup(payerData()));
  await listPage.open(page);
  await listPage.numberLink(page, '2025-03-001').click();
  await detailPage.duplicate(page).click();
  await expect(page.getByText(/Zkontroluj sazby DPH a ceny\./)).toBeVisible();
  await expect(page.getByText(CHECK_HINT)).toBeVisible();
  await expect(editor.rate(page).first()).toHaveValue('0');

  await page.reload();
  await expect(page.getByText(CHECK_HINT)).toBeVisible();

  await saveInvoice(page);
  await detailPage.duplicate(page).click();
  await expect(editor.rate(page).first()).toHaveValue('0');
  await expect(page.getByText(CHECK_HINT)).toHaveCount(0);

  await listPage.open(page);
  await listPage.numberLink(page, '2025-03-001').click();
  await expect(detailPage.paper(page, '2025-03-001')).toContainText('3 299,70 Kč');
});

test('a payer who picks a migrated catalog item is asked to check its 0 %', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, backup(payerData()));
  await editor.open(page);
  await editor.description(page).fill('Konzultace');
  await editor.description(page).press('Tab');

  await expect(editor.rate(page)).toHaveValue('0');
  await expect(page.getByText(CHECK_HINT)).toBeVisible();

  await page.reload();
  await expect(page.getByText(CHECK_HINT)).toBeVisible();
});

test('a picked 0 % nobody confirmed is still asked about after the row is renamed and the page reloaded', async ({
  page,
}) => {
  await page.goto('./');
  await restoreBackup(page, backup(payerData()));
  await editor.open(page);
  await editor.description(page).fill('Konzultace');
  await editor.description(page).press('Tab');
  await editor.description(page).fill('Konzultace leden');
  await editor.description(page).press('Tab');
  await expect(editor.priceWithoutVat(page)).toHaveValue('1\u00a0200');

  await page.reload();
  await expect(editor.description(page)).toHaveValue('Konzultace leden');
  await expect(editor.rate(page)).toHaveValue('0');
  await expect(page.getByText(CHECK_HINT)).toBeVisible();
});

test('the question about a picked 0 % ends once the rate of the row is chosen, also after a reload', async ({
  page,
}) => {
  await page.goto('./');
  await restoreBackup(page, backup(payerData()));
  await editor.open(page);
  await editor.description(page).fill('Konzultace');
  await editor.description(page).press('Tab');
  await expect(page.getByText(CHECK_HINT)).toBeVisible();

  await editor.rate(page).selectOption('12');
  await expect(page.getByText(CHECK_HINT)).toHaveCount(0);
  await editor.rate(page).selectOption('0');
  await expect(page.getByText(CHECK_HINT)).toHaveCount(0);

  await page.reload();
  await expect(editor.description(page)).toHaveValue('Konzultace');
  await expect(editor.rate(page)).toHaveValue('0');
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
  await editor.open(page);

  await expect(editor.number(page)).toHaveValue('2025-03-002');
  await expect(page.getByText(CHECK_HINT)).toBeVisible();
});

test('a refused save keeps the focus on the faulty migrated row and the question', async ({ page }) => {
  await openWithDraft(page, payerData());
  await editor.open(page);
  await editor.addDiscount(page);
  await editor.discountKind(page).first().selectOption('Kč');
  const discount = editor.discount(page).first();
  await discount.fill('99999');
  await saveInvoice(page);

  await expect(discount).toBeFocused();
  await expect(page.getByText(CHECK_HINT)).toBeVisible();
});

test('a raised migrated row set back to 0 % is not asked about, also after a reload', async ({ page }) => {
  const data = payerData();
  data.invoices[0]!.vatPayer = false;
  await openWithDraft(page, data);
  await settingsPage.open(page);
  await settingsPage.vatPayer(page).click();
  await editor.requiredDic(page).fill('CZ90000005');
  await settingsPage.save(page).click();
  await editor.open(page);
  await expect(editor.rate(page).first()).toHaveValue('21');
  await editor.openItem(page);
  await editor.rate(page).first().selectOption('0');
  await expect(page.getByText(CHECK_HINT)).toHaveCount(0);

  await page.reload();
  await expect(editor.rate(page).first()).toHaveValue('0');
  await expect(page.getByText(CHECK_HINT)).toHaveCount(0);
});

test("a payer's own 0 % item picked into a migrated row is not asked about", async ({ page }) => {
  const data = payerData();
  data.invoices[0]!.items.length = 1;
  await page.goto('./');
  await restoreBackup(page, backup(data));
  await fillNewInvoice(page, [{ description: 'Kurz', quantity: '1', price: '100', vatRate: '0' }]);
  await saveInvoice(page);
  await listPage.open(page);
  await listPage.editInvoice(page, '2025-03-001').click();
  await expect(page.getByText(CHECK_HINT)).toBeVisible();

  await editor.description(page).fill('Kurz');
  await editor.description(page).press('Tab');
  await expect(editor.priceWithoutVat(page)).toHaveValue('100');
  await expect(page.getByText(CHECK_HINT)).toHaveCount(0);
});

for (const [price, kept] of [
  ['', ''],
  ['0', '0'],
] as const) {
  test(`a price "${price}" on a row asked about its 0 % is the same after a visit of Settings`, async ({ page }) => {
    await page.goto('./');
    await restoreBackup(page, backup(payerData()));
    await editor.open(page);
    await editor.description(page).fill('Konzultace');
    await editor.description(page).press('Tab');
    await expect(page.getByText(CHECK_HINT)).toBeVisible();
    await editor.priceWithoutVat(page).fill(price);
    await editor.priceWithoutVat(page).blur();
    await settingsPage.open(page);
    await expect(settingsPage.supplierName(page)).toBeVisible();
    await editor.open(page);
    await expect(page.getByText(CHECK_HINT)).toBeVisible();
    await expect(editor.priceWithoutVat(page)).toHaveValue(kept);
  });
}

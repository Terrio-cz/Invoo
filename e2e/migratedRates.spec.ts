import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { restoreBackup, saveInvoice } from './forms';
import { expect, test } from './test';

const MIGRATED_HINT = /Položky převedené z Invokitu mají sazbu 0 %/;
const CHECK_HINT = /Uložená položka měla sazbu 0 %/;

/** The v1 fixture of a VAT payer, with one saved item in the catalog. */
function payerData() {
  const data = JSON.parse(readFileSync(new URL('./fixtures/backup-v1.json', import.meta.url), 'utf8')) as {
    items: object[];
    invoices: { number: string; vatPayer: boolean; supplier: { dic: string } }[];
  };
  data.invoices[0]!.vatPayer = true;
  data.invoices[0]!.supplier.dic = 'CZ90000005';
  data.items = [{ quantity: '1', unit: 'h', description: 'Konzultace', unitPrice: '1200' }];
  return data;
}

const payerBackup = () => ({
  name: 'zaloha.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(payerData())),
});

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name });
const rate = (page: Page) => page.getByLabel('DPH', { exact: true });
const duplicate = (page: Page) => page.getByRole('button', { name: 'Duplikovat' }).click();

test('a copy of a migrated invoice asks about its 0 % until it is saved in the editor', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, payerBackup());
  await nav(page, 'Faktury').click();
  await page.getByRole('link', { name: '2025-03-001', exact: true }).click();
  await duplicate(page);
  await expect(page.getByText(/Zkontroluj sazby DPH a ceny\./)).toBeVisible();
  await expect(page.getByText(MIGRATED_HINT)).toBeVisible();
  await expect(rate(page).first()).toHaveValue('0');

  await page.reload();
  await expect(page.getByText(MIGRATED_HINT)).toBeVisible();

  await saveInvoice(page);
  await duplicate(page);
  await expect(rate(page).first()).toHaveValue('0');
  await expect(page.getByText(MIGRATED_HINT)).toHaveCount(0);

  await nav(page, 'Faktury').click();
  await page.getByRole('link', { name: '2025-03-001', exact: true }).click();
  await expect(page.getByRole('article', { name: 'Faktura 2025-03-001' })).toContainText('3 299,70 Kč');
});

test('a payer who picks a migrated catalog item is asked to check its 0 %', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, payerBackup());
  await nav(page, 'Nová faktura').click();
  await page.getByLabel('Popis', { exact: true }).fill('Konzultace');
  await page.getByLabel('Popis', { exact: true }).press('Tab');

  await expect(rate(page)).toHaveValue('0');
  await expect(page.getByText(CHECK_HINT)).toBeVisible();
});

test("a payer's unsaved Invokit draft asks about its 0 %", async ({ page }) => {
  const data = payerData();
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
  await nav(page, 'Nová faktura').click();

  await expect(page.getByLabel('Číslo faktury')).toHaveValue('2025-03-002');
  await expect(page.getByText(MIGRATED_HINT)).toBeVisible();
});

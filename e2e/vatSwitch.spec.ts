import type { Page } from '@playwright/test';
import { fillNewInvoice, saveInvoice, saveSupplier } from './forms';
import { expect, fixClock, test } from './test';

const HINT = /Některé položky vznikly bez DPH/;
const work = { description: 'Vývoj', quantity: '10', price: '100' };

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name });
const total = (page: Page) => page.getByText(/^Celkem k úhradě/).first();
const rate = (page: Page) => page.getByLabel('DPH', { exact: true });

/** The supplier registers for VAT in Nastavení. */
async function becomePayer(page: Page): Promise<void> {
  await nav(page, 'Nastavení').click();
  await page.getByRole('button', { name: 'Plátce DPH', exact: true }).click();
  await page.getByLabel('DIČ', { exact: true }).fill('CZ90000005');
  await page.getByRole('button', { name: 'Uložit údaje' }).click();
}

test('a draft from before the VAT registration is raised to 21 % and a 0 % chosen afterwards stays', async ({
  page,
}) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [work]);
  await becomePayer(page);
  await nav(page, 'Nová faktura').click();
  await expect(total(page)).toContainText('1 210,00 Kč');
  await expect(page.getByText(HINT)).toBeVisible();

  await rate(page).selectOption('0');
  await page.reload();
  await expect(rate(page)).toHaveValue('0');
  await expect(total(page)).toContainText('1 000,00 Kč');
});

test('a background tab shows the raised rates and does not overwrite the newer draft', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [work]);
  const context = page.context();
  const other = await context.newPage();
  await fixClock(context);
  await other.goto('./#nova-faktura');
  await other.getByLabel('Popis', { exact: true }).fill('Vývoj webu');
  await becomePayer(other);

  await expect(total(page)).toContainText('1 210,00 Kč');
  await nav(other, 'Nová faktura').click();
  await expect(other.getByLabel('Popis', { exact: true })).toHaveValue('Vývoj webu');
  await expect(total(other)).toContainText('1 210,00 Kč');
});

test('a duplicate made after the VAT registration says that its rates were raised', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [work]);
  await saveInvoice(page);
  await becomePayer(page);
  await nav(page, 'Faktury').click();
  await page.getByRole('link', { name: '2026-09-001', exact: true }).click();
  await page.getByRole('button', { name: 'Duplikovat' }).click();

  await expect(page.getByText(HINT)).toBeVisible();
  await expect(total(page)).toContainText('1 210,00 Kč');
});

test("a picked non-payer's item gets 21 % once, and typing on keeps the rate chosen then", async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [work]);
  await saveInvoice(page);
  await becomePayer(page);
  await nav(page, 'Nová faktura').click();
  await page.getByLabel('Popis', { exact: true }).fill('Vývoj');
  await expect(rate(page)).toHaveValue('21');
  await expect(page.getByText(HINT)).toBeVisible();

  await rate(page).selectOption('0');
  await page.getByLabel('Popis', { exact: true }).pressSequentially(' ');
  await expect(rate(page)).toHaveValue('0');
});

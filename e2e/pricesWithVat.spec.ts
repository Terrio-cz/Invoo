import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { creditPage } from './creditPage';
import { detailPage } from './detailPage';
import { editor, fillNewInvoice, saveInvoice, saveSupplier } from './forms';
import { listPage } from './listPage';
import { reportsPage } from './reportsPage';
import { settingsPage } from './settingsPage';
import { expect, test } from './test';

const book = { description: 'Kniha', quantity: '1', price: '100', vatRate: '21' as const };

/** A new invoice of a VAT payer for 100 Kč, filled and with the switch turned on. */
async function fillWithVat(page: Page): Promise<void> {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  await fillNewInvoice(page, [book]);
  await expect(editor.total(page)).toContainText('121,00 Kč');
  await editor.withVatLabel(page).click();
}

async function downloaded(page: Page, button: Locator): Promise<string> {
  const download = page.waitForEvent('download');
  await button.click();
  return readFile(await (await download).path(), 'utf8');
}

test('a price agreed with VAT is the total in the form, the list, the paper, the exports and a credit note', async ({
  page,
}) => {
  await fillWithVat(page);
  await expect(editor.priceWithVat(page)).toHaveValue('100');
  await expect(editor.total(page)).toContainText('100,00 Kč');
  const draftPaper = await detailPage.paper(page, '2026-09-001').innerText();
  await saveInvoice(page);

  await expect(detailPage.title(page, /./)).toBeVisible();
  const paper = detailPage.paper(page, '2026-09-001');
  await expect(paper.getByRole('row', { name: /^Kniha/ })).toContainText(/82,64\sKč\s*21 %\s*100,00\sKč/);
  await expect(paper.getByRole('row', { name: /^21 %/ })).toContainText(/82,64\sKč\s*17,36\sKč/);
  await expect(paper).toContainText('100,00 Kč');
  expect(await paper.innerText()).toBe(draftPaper);
  const isdoc = await downloaded(page, page.getByRole('button', { name: 'Stáhnout ISDOC' }));
  expect(isdoc).toContain('<PayableAmount>100.00</PayableAmount>');

  await listPage.open(page);
  await expect(listPage.rowOf(page, '2026-09-001')).toContainText(/100(,00)?\sKč/);
  await reportsPage.link(page).click();
  await reportsPage.accountantExport(page).click();
  await page.getByLabel('Měsíc', { exact: true }).selectOption({ label: 'Září' });
  const csv = await downloaded(page, page.getByRole('button', { name: 'Stáhnout CSV' }));
  expect(csv).toContain(';"82,64";"17,36";;;;;;;100;');

  await listPage.open(page);
  await listPage.openInvoice(page, '2026-09-001').click();
  await creditPage.start(page).click();
  await creditPage.more(page).click();
  await creditPage.part(page).click();
  await creditPage.amount(page, 'O kolik fakturu snížit, včetně DPH').fill('100');
  await expect(creditPage.gives(page)).toHaveText(/^Zákazník zaplatí o 100,00\sKč méně\.$/);
  await creditPage.issue(page).click();
  const credit = detailPage.creditPaper(page, 'D2026-001');
  await expect(credit.getByRole('row', { name: /^21 %/ })).toContainText(/-82,64\sKč\s*-17,36\sKč/);
});

test('the choice stays with the draft through a reload and while the supplier is a non-payer', async ({ page }) => {
  await fillWithVat(page);
  await page.reload();
  await editor.openItem(page);
  await expect(editor.withVatSwitch(page)).toBeChecked();
  await expect(editor.total(page)).toContainText('100,00 Kč');

  await settingsPage.open(page);
  await settingsPage.nonPayer(page).click();
  await settingsPage.save(page).click();
  await editor.open(page);
  await editor.openItem(page);
  await expect(editor.price(page)).toHaveValue('100');
  await expect(editor.withVatSwitch(page)).toHaveCount(0);
  await expect(editor.total(page)).toContainText('100,00 Kč');
});

test('a saved invoice keeps the choice in an edit, and turning it off and on is no change to ask about', async ({
  page,
}) => {
  await fillWithVat(page);
  await saveInvoice(page);
  await detailPage.edit(page).click();
  await editor.openItem(page);
  await expect(editor.withVatSwitch(page)).toBeChecked();
  await editor.withVatLabel(page).click();
  await expect(editor.total(page)).toContainText('121,00 Kč');
  await editor.withVatLabel(page).click();
  await expect(editor.total(page)).toContainText('100,00 Kč');

  await listPage.open(page);
  await expect(listPage.openInvoice(page, '2026-09-001')).toBeVisible();
});

/** Saves the invoice of fillWithVat with a discount of 10 %, set after the switch. */
async function saveDiscounted(page: Page): Promise<void> {
  await fillWithVat(page);
  await editor.openMore(page);
  await editor.invoiceDiscount(page).fill('10');
  await expect(editor.total(page)).toContainText('90,00 Kč');
  await saveInvoice(page);
  await expect(detailPage.edit(page)).toBeVisible();
}

test('turning the choice off and on right after a discount was saved is no change to ask about', async ({ page }) => {
  await saveDiscounted(page);
  await detailPage.edit(page).click();
  await editor.openItem(page);
  await editor.withVatLabel(page).click();
  await editor.withVatLabel(page).click();
  await expect(editor.total(page)).toContainText('90,00 Kč');
  await listPage.open(page);
  await expect(listPage.openInvoice(page, '2026-09-001')).toBeVisible();
});

test('the same discount typed again is no change to ask about', async ({ page }) => {
  await saveDiscounted(page);
  // Read from the browser the invoice has its keys in the order of the reader, not in the one they were set.
  await page.reload();
  await detailPage.edit(page).click();
  await editor.openMore(page);
  await editor.invoiceDiscount(page).fill('');
  await expect(editor.total(page)).toContainText('100,00 Kč');
  await editor.invoiceDiscount(page).fill('10');
  await expect(editor.total(page)).toContainText('90,00 Kč');
  await listPage.open(page);
  await expect(listPage.openInvoice(page, '2026-09-001')).toBeVisible();
});

test('a saved item is offered without its price once the row has one, which it keeps', async ({ page }) => {
  await fillWithVat(page);
  await saveInvoice(page);
  await editor.open(page);
  await editor.openItem(page);
  await expect(editor.savedItem(page, 'Kniha')).toContainText('Kč');
  await editor.priceWithoutVat(page).fill('250');
  await expect(editor.savedItem(page, 'Kniha')).toHaveText('Kniha');
  await editor.savedItem(page, 'Kniha').click();
  await expect(editor.description(page)).toHaveValue('Kniha');
  await expect(editor.priceWithoutVat(page)).toHaveValue('250');
});

test('a saved item is offered at the price it fills in, with VAT or without it', async ({ page }) => {
  await fillWithVat(page);
  await saveInvoice(page);
  await editor.open(page);
  await editor.openItem(page);
  await expect(editor.savedItem(page, 'Kniha')).toContainText(/82,64\sKč/);
  await editor.withVatLabel(page).click();
  await expect(editor.savedItem(page, 'Kniha')).toContainText(/100,00\sKč/);
  await editor.withVatLabel(page).click();
  await editor.savedItem(page, 'Kniha').click();
  await expect(editor.priceWithoutVat(page)).toHaveValue('82,64');
});

test('the keyboard reaches the switch from the price it changes', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  await fillNewInvoice(page, [book]);
  await editor.description(page).focus();
  for (const field of [editor.quantity(page), page.getByLabel('Čeho'), editor.rate(page)]) {
    await page.keyboard.press('Tab');
    await expect(field).toBeFocused();
  }
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(editor.withVatSwitch(page)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(editor.total(page)).toContainText('100,00 Kč');
});

test('a VAT non-payer has no switch', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Kniha', quantity: '1', price: '100' }]);
  await expect(editor.quantity(page)).toBeVisible();
  await expect(editor.withVatSwitch(page)).toHaveCount(0);
});

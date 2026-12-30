import type { BrowserContext, Page } from '@playwright/test';
import { fillNewInvoice, saveInvoice, saveSupplier } from './forms';
import { expect, test } from './test';

test('a payment date is corrected by keyboard, refusing a future day, and survives a reload', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Údržba webu', quantity: '1', price: '100' }]);
  await saveInvoice(page);
  await expect(page.getByRole('article')).toBeVisible();

  const summary = page.getByRole('complementary');
  const change = summary.getByRole('button', { name: 'Změnit datum úhrady' });
  const input = summary.getByLabel('Datum úhrady', { exact: true });

  await summary.getByRole('button', { name: 'Označit jako zaplacenou' }).focus();
  await page.keyboard.press('Enter');
  await expect(summary.getByText('zaplaceno 02. 09. 2026')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(change).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(input).toBeFocused();

  // Day, month, year, as the Czech date field takes them.
  await page.keyboard.type('10092026');
  await page.keyboard.press('Enter');
  await expect(summary.getByRole('alert')).toHaveText('Datum nemůže být v budoucnosti.');
  await expect(input).toBeFocused();
  await expect(summary.getByText('zaplaceno 02. 09. 2026')).toBeVisible();

  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.type('28082026');
  await page.keyboard.press('Enter');
  await expect(summary.getByText('zaplaceno 28. 08. 2026')).toBeVisible();
  await expect(change).toBeFocused();

  await page.reload();
  await expect(summary.getByText('zaplaceno 28. 08. 2026')).toBeVisible();

  await change.focus();
  await page.keyboard.press('Enter');
  await expect(input).toHaveValue('2026-08-28');
  await page.keyboard.type('01');
  await page.keyboard.press('Escape');
  await expect(change).toBeFocused();
  await expect(summary.getByText('zaplaceno 28. 08. 2026')).toBeVisible();
});

/** Two tabs of one browser on the same paid invoice; the second one has the payment date form open. */
async function openInTwoTabs(context: BrowserContext, first: Page): Promise<Page> {
  await first.goto('./');
  await saveSupplier(first);
  await fillNewInvoice(first, [{ description: 'Údržba webu', quantity: '1', price: '100' }]);
  await saveInvoice(first);
  await first.getByRole('button', { name: 'Označit jako zaplacenou' }).click();
  const second = await context.newPage();
  await second.goto(first.url());
  await second.getByRole('button', { name: 'Změnit datum úhrady' }).click();
  await expect(second.getByLabel('Datum úhrady', { exact: true })).toBeFocused();
  return second;
}

test('an untouched form does not undo a date corrected in another tab', async ({ context, page }) => {
  const other = await openInTwoTabs(context, page);

  await page.getByRole('button', { name: 'Změnit datum úhrady' }).click();
  await page.getByLabel('Datum úhrady', { exact: true }).fill('2026-08-28');
  await page.getByRole('button', { name: 'Uložit datum' }).click();
  await expect(other.getByRole('complementary').getByText('zaplaceno 28. 08. 2026')).toBeVisible();

  await other.keyboard.press('Enter');
  await expect(other.getByRole('button', { name: 'Změnit datum úhrady' })).toBeFocused();
  await other.reload();
  await expect(other.getByRole('complementary').getByText('zaplaceno 28. 08. 2026')).toBeVisible();
});

test('a form whose mark another tab removed says why it closed and keeps the focus', async ({ context, page }) => {
  const other = await openInTwoTabs(context, page);

  await page.getByRole('button', { name: 'Vrátit mezi nezaplacené' }).click();

  await expect(other.getByText('Označení mezitím zrušila jiná záložka, datum se nezměnilo.')).toBeVisible();
  await expect(other.getByRole('heading', { name: /^Faktura 2026-/, level: 1 })).toBeFocused();
  await expect(other.getByRole('button', { name: 'Označit jako zaplacenou' })).toBeVisible();
});

test('switching another mark keeps the open form and its typed date', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Údržba webu', quantity: '1', price: '100' }]);
  await saveInvoice(page);
  await page.getByRole('button', { name: 'Označit jako zaplacenou' }).click();
  await page.getByRole('button', { name: 'Změnit datum úhrady' }).click();
  await page.getByLabel('Datum úhrady', { exact: true }).fill('2026-08-28');

  await page.getByRole('complementary').getByText('Odesláno', { exact: true }).click();

  await expect(page.getByRole('switch', { name: /Odesláno/ })).toBeChecked();
  await expect(page.getByLabel('Datum úhrady', { exact: true })).toHaveValue('2026-08-28');
});

test('a mark removed in another tab does not pull the focus from another control', async ({ context, page }) => {
  const other = await openInTwoTabs(context, page);
  const download = other.getByRole('button', { name: 'Stáhnout PDF' });
  await download.focus();

  await page.getByRole('button', { name: 'Vrátit mezi nezaplacené' }).click();

  await expect(other.getByText('Označení mezitím zrušila jiná záložka, datum se nezměnilo.')).toBeVisible();
  await expect(download).toBeFocused();
});

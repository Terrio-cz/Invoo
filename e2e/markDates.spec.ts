import type { BrowserContext, Page } from '@playwright/test';
import { fillNewInvoice, saveInvoice, saveSupplier } from './forms';
import { detailPage } from './detailPage';
import { expect, test } from './test';

test('a payment date is corrected by keyboard, refusing a future day, and survives a reload', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Údržba webu', quantity: '1', price: '100' }]);
  await saveInvoice(page);
  await expect(page.getByRole('article')).toBeVisible();

  const summary = detailPage.side(page);
  const change = detailPage.changePaidDate(summary);
  const input = detailPage.paidDate(summary);

  await detailPage.markPaid(summary).focus();
  await page.keyboard.press('Enter');
  await expect(summary.getByText('zaplaceno 02. 09. 2026')).toBeVisible();
  // The pressed button left with the change, so the sentence that says the new state has the focus.
  await expect(detailPage.title(page, 'Zaplaceno')).toBeFocused();
  await change.focus();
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
  await detailPage.markPaid(first).click();
  const second = await context.newPage();
  await second.goto(first.url());
  await detailPage.changePaidDate(second).click();
  await expect(detailPage.paidDate(second)).toBeFocused();
  return second;
}

test('an untouched form does not undo a date corrected in another tab', async ({ context, page }) => {
  const other = await openInTwoTabs(context, page);

  await detailPage.changePaidDate(page).click();
  await detailPage.paidDate(page).fill('2026-08-28');
  await detailPage.saveDate(page).click();
  await expect(detailPage.side(other).getByText('zaplaceno 28. 08. 2026')).toBeVisible();

  await other.keyboard.press('Enter');
  await expect(detailPage.changePaidDate(other)).toBeFocused();
  await other.reload();
  await expect(detailPage.side(other).getByText('zaplaceno 28. 08. 2026')).toBeVisible();
});

test('a form whose mark another tab removed says why it closed and keeps the focus', async ({ context, page }) => {
  const other = await openInTwoTabs(context, page);

  await detailPage.unpay(page).click();

  await expect(other.getByText('Označení mezitím zrušila jiná záložka, datum se nezměnilo.')).toBeVisible();
  await expect(detailPage.title(other, 'Hotovo, teď ji pošli')).toBeFocused();
  await expect(detailPage.markPaid(other)).toBeVisible();
});

test('switching another mark keeps the open form and its typed date', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Údržba webu', quantity: '1', price: '100' }]);
  await saveInvoice(page);
  await detailPage.markPaid(page).click();
  await detailPage.changePaidDate(page).click();
  await detailPage.paidDate(page).fill('2026-08-28');

  await detailPage.sentLabel(detailPage.side(page)).click();

  await expect(detailPage.mark(page, /Odesláno/)).toBeChecked();
  await expect(detailPage.paidDate(page)).toHaveValue('2026-08-28');
});

test('a mark removed in another tab does not pull the focus from another control', async ({ context, page }) => {
  const other = await openInTwoTabs(context, page);
  const download = detailPage.download(other);
  await download.focus();

  await detailPage.unpay(page).click();

  await expect(other.getByText('Označení mezitím zrušila jiná záložka, datum se nezměnilo.')).toBeVisible();
  await expect(download).toBeFocused();
});

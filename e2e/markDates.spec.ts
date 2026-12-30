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

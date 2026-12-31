import { fillNewInvoice, restoreBackup, saveInvoice, saveSupplier } from './forms';
import { manyInvoices } from './manyInvoices';
import { expect, test } from './test';

test('search and sorting survive opening an invoice and returning, outside the URL', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: 'Hlavní navigace' });
  await page.goto('./');
  await saveSupplier(page);
  for (const [description, price] of [
    ['Údržba webu', '100'],
    ['Fotografie', '200'],
    ['Údržba serveru', '300'],
  ] as const) {
    await fillNewInvoice(page, [{ description, quantity: '1', price }]);
    await saveInvoice(page);
    await expect(page.getByRole('article')).toBeVisible();
  }
  await nav.getByRole('link', { name: 'Faktury' }).click();
  const numbers = page.getByRole('listitem').getByRole('link', { name: /^2026-/ });
  await expect(numbers).toHaveText(['2026-09-003', '2026-09-002', '2026-09-001']);

  const search = page.getByRole('searchbox', { name: /^Hledat podle/ });
  const sort = page.getByRole('combobox', { name: 'Řadit faktury' });
  await search.fill('udrzba');
  await expect(numbers).toHaveText(['2026-09-003', '2026-09-001']);
  await expect(page.getByRole('status').filter({ hasText: 'Nalezeno' })).toHaveText('Nalezeno: 2 faktury');
  await sort.selectOption({ label: 'Částka od nejnižší' });
  await expect(numbers).toHaveText(['2026-09-001', '2026-09-003']);

  await numbers.first().click();
  await page.getByRole('link', { name: 'Všechny faktury' }).click();
  await expect(search).toHaveValue('udrzba');
  await expect(sort).toHaveValue('total-asc');
  await expect(numbers).toHaveText(['2026-09-001', '2026-09-003']);
  await expect(page).toHaveURL(/\/#faktury$/);
});

test('every match of a long list is reachable by keyboard and counted in full', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, manyInvoices(250, 150));
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
  const numbers = page.getByRole('listitem').getByRole('link', { name: /^2026-/ });
  const search = page.getByRole('searchbox', { name: /^Hledat podle/ });
  const more = page.getByRole('button', { name: 'Zobrazit další' });
  await expect(numbers).toHaveCount(100);

  await search.fill('alfa');
  await expect(page.getByRole('status').filter({ hasText: 'Nalezeno' })).toHaveText('Nalezeno: 150 faktur');
  await expect(numbers).toHaveCount(100);
  await expect(page.getByText('Zobrazeno prvních 100, celkem 150 faktur')).toBeVisible();
  const first = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: '2026-09-150', exact: true }) });
  await expect(first).toHaveAttribute('aria-setsize', '150');
  await expect(first).toHaveAttribute('aria-posinset', '1');

  await more.press('Enter');
  // Highest number first: the 101st of 150 matches is number 50, the last one number 1.
  await expect(numbers.nth(100)).toBeFocused();
  await expect(numbers.nth(100)).toHaveText('2026-09-050');
  await expect(numbers).toHaveCount(150);
  await expect(numbers.last()).toHaveText('2026-09-001');
  await expect(more).toBeHidden();

  await numbers.last().click();
  await page.getByRole('link', { name: 'Všechny faktury' }).click();
  await expect(numbers).toHaveCount(150);

  await search.fill('');
  await expect(numbers).toHaveCount(100);
});

test('a list left open past midnight shows the new statuses on the next search', async ({ page, context }) => {
  await page.goto('./');
  await restoreBackup(page, manyInvoices(3, 1));
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
  const overdue = page.getByRole('button', { name: /^Po splatnosti/ });
  await expect(overdue).toHaveText('Po splatnosti0');

  // The day after the due date of every invoice.
  await context.clock.setFixedTime(new Date('2026-09-17T10:00:00+02:00'));
  await page.getByRole('searchbox', { name: /^Hledat podle/ }).fill('alfa');
  await expect(overdue).toHaveText('Po splatnosti3');
  const row = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: '2026-09-001', exact: true }) });
  await expect(row.getByText('Po splatnosti', { exact: true })).toBeVisible();
});

test('focus stays in the list when marking paid removes the row from a status filter', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, manyInvoices(3, 1));
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
  const pending = page.getByRole('button', { name: /^Čekají na platbu/ });
  const link = (number: string) => page.getByRole('link', { name: number, exact: true });
  const pay = (number: string) => page.getByRole('button', { name: `Označit fakturu ${number} jako zaplacenou` });
  await pending.click();

  // The next row takes the place; without one it is the last row, and in an empty list the filter.
  await pay('2026-09-002').press('Enter');
  await expect(link('2026-09-001')).toBeFocused();
  await pay('2026-09-001').press('Enter');
  await expect(link('2026-09-003')).toBeFocused();
  await pay('2026-09-003').press('Enter');
  await expect(pending).toBeFocused();
});

test('focus goes to the filter when showing everything removes the empty state', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, manyInvoices(3, 1));
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
  await page.getByRole('button', { name: /^Čekají na platbu/ }).click();
  await page.getByRole('searchbox', { name: /^Hledat podle/ }).fill('zzz');

  await page.getByRole('button', { name: 'Zobrazit všechny' }).press('Enter');
  await expect(page.getByRole('button', { name: /^Všechny/ })).toBeFocused();
});

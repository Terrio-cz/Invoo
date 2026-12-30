import { fillNewInvoice, saveInvoice, saveSupplier } from './forms';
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

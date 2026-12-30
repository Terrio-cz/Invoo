import { fillInvoiceDiscount, fillNewInvoice, saveInvoice, saveSupplier } from './forms';
import { expect, test } from './test';

test('an invoice created and saved survives a reload', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [
    { description: 'Vývoj webu', quantity: '3', price: '1234,50' },
    { description: 'Konzultace', quantity: '1', price: '500' },
  ]);
  await saveInvoice(page);

  const paper = page.getByRole('article', { name: 'Faktura 2026-09-001' });
  await expect(paper).toContainText('4 203,50 Kč');

  await page.reload();
  await expect(paper).toContainText('4 203,50 Kč');
  await expect(paper).toContainText('Odběratel Test a.s.');
  await page.getByRole('link', { name: 'Všechny faktury' }).click();
  const row = page.getByRole('listitem').filter({ hasText: '2026-09-001' });
  await expect(row).toContainText('Odběratel Test a.s.');
  await expect(row).toContainText('4 203,50 Kč');
});

test('the QR payment is on the saved invoice only while it is switched on', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj webu', quantity: '1', price: '500' }]);
  const toggle = page.getByRole('switch', { name: /QR platba na faktuře/ });
  // The checkbox is drawn by the label around it, so the user's click lands on the label text.
  const label = page.getByText('QR platba na faktuře', { exact: true });
  await label.click();
  await expect(toggle).not.toBeChecked();
  await saveInvoice(page);

  const paper = page.getByRole('article', { name: 'Faktura 2026-09-001' });
  await expect(paper).toContainText('500,00 Kč');
  await expect(paper.getByRole('img', { name: 'QR Platba' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Upravit' }).click();
  await label.click();
  await expect(toggle).toBeChecked();
  await saveInvoice(page);
  await expect(paper.getByRole('img', { name: 'QR Platba' })).toBeVisible();
});

test('item and invoice discounts give the same total in the form, the detail and the list', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  await fillNewInvoice(page, [
    { description: 'Vývoj', quantity: '10', price: '800', vatRate: '21', discount: { number: '15', kind: '%' } },
    { description: 'Kniha', quantity: '2', price: '150,25', vatRate: '12', discount: { number: '50,50', kind: 'Kč' } },
  ]);
  await fillInvoiceDiscount(page, { number: '10', kind: '%' });
  await expect(page.getByText(/^Celkem k úhradě/).first()).toContainText('7 657,20 Kč');
  await saveInvoice(page);

  const paper = page.getByRole('article', { name: 'Faktura 2026-09-001' });
  await expect(page.getByRole('link', { name: 'Upravit' })).toBeVisible();
  await expect(paper).toContainText('7 657,20 Kč');
  await page.getByRole('link', { name: 'Všechny faktury' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: '2026-09-001' })).toContainText('7 657,20 Kč');
});

test('a discount above the item is refused at its field', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [
    { description: 'Vývoj', quantity: '1', price: '500', discount: { number: '500,01', kind: 'Kč' } },
  ]);
  await saveInvoice(page);
  const discount = page.getByLabel('Sleva', { exact: true });
  await expect(discount).toBeFocused();
  await expect(discount).toHaveAttribute('aria-invalid', 'true');
  await expect(discount).toHaveAccessibleDescription('Sleva je vyšší než částka položky.');
  await expect(page.getByRole('button', { name: 'Uložit fakturu' }).first()).toBeVisible();
});

test('150 typed as a percentage is refused and becomes 150 Kč when the kind is switched', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '500' }]);
  const discount = page.getByLabel('Sleva', { exact: true });
  // Key by key: "15" on the way is a valid percentage.
  await discount.pressSequentially('150');
  await saveInvoice(page);
  await expect(discount).toHaveAccessibleDescription('Zadej slevu od 0 do 100 %, nejvýš 2 desetinná místa.');
  await expect(discount).toBeFocused();

  const kind = page.getByLabel('Typ slevy', { exact: true });
  await kind.selectOption('Kč');
  await expect(discount).toHaveValue('150');
  const sum = page.getByText(/^Celkem k úhradě/).first();
  await expect(sum).toContainText('350,00 Kč');
  await kind.selectOption('%');
  await expect(discount).toHaveValue('');
  await expect(sum).toContainText('500,00 Kč');
});

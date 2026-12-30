import { fillNewInvoice, saveInvoice, saveSupplier } from './forms';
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

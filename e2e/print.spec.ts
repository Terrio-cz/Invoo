import { largestBackup } from './largestBackup';
import { fillInvoiceDiscount, fillNewInvoice, restoreBackup, saveInvoice, saveSupplier } from './forms';
import { expectOneA4Page } from './pdf';
import { expect, test } from './test';

test('a non-payer invoice prints as one A4 page with the paper only', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj webu', quantity: '3', price: '1234,50' }]);
  await saveInvoice(page);

  const paper = page.getByRole('article', { name: 'Faktura 2026-09-001' });
  const chrome = [
    page.getByRole('banner'),
    page.getByRole('link', { name: 'Všechny faktury' }),
    page.getByRole('button', { name: 'Stáhnout PDF' }),
    page.getByRole('contentinfo'),
  ];
  // Seen on screen first: a locator that matches nothing would pass toBeHidden in print.
  for (const element of chrome) await expect(element).toBeVisible();

  await page.emulateMedia({ media: 'print' });
  for (const element of chrome) await expect(element).toBeHidden();
  await expect(paper).toBeVisible();
  await expect(paper).toContainText('Neplátce DPH');
  await expect(paper).toContainText('3 703,50 Kč');
  await expect(paper.getByRole('img', { name: 'QR Platba' })).toBeVisible();
  await expectOneA4Page(page);
});

test('a VAT payer invoice has the VAT summary and prints as one A4 page without the editor', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  await fillNewInvoice(page, [
    { description: 'Vývoj webu', quantity: '10', price: '800', vatRate: '21' },
    { description: 'Odborná kniha', quantity: '2', price: '150,25', vatRate: '12' },
  ]);

  const editorControls = [page.getByLabel('Název nebo jméno'), page.getByRole('button', { name: 'Zahodit změny' })];
  for (const element of editorControls) await expect(element).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  for (const element of editorControls) await expect(element).toBeHidden();
  await page.emulateMedia({ media: null });
  await saveInvoice(page);

  const paper = page.getByRole('article', { name: 'Faktura 2026-09-001' });
  await expect(paper).toContainText('Daňový doklad');
  await expect(paper).toContainText('DUZP');
  await expect(paper).toContainText('DIČ CZ90000005');
  await expect(paper.getByRole('row', { name: /^21 %/ })).toContainText(/8\s000,00\sKč\s*1\s680,00\sKč/);
  await expect(paper.getByRole('row', { name: /^12 %/ })).toContainText(/300,50\sKč\s*36,06\sKč/);
  await expect(paper.getByRole('row', { name: /^Celkem/ })).toContainText(/8\s300,50\sKč\s*1\s716,06\sKč/);
  await expect(paper).toContainText('10 016,56 Kč');
  await expectOneA4Page(page);
});

test('a VAT payer invoice prints its discounts and the VAT recap after them on one A4 page', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  await fillNewInvoice(page, [
    { description: 'Vývoj', quantity: '10', price: '800', vatRate: '21', discount: { number: '15', kind: '%' } },
    { description: 'Kniha', quantity: '2', price: '150,25', vatRate: '12', discount: { number: '50,50', kind: 'Kč' } },
  ]);
  await fillInvoiceDiscount(page, { number: '10', kind: '%' });
  await saveInvoice(page);

  const paper = page.getByRole('article', { name: 'Faktura 2026-09-001' });
  await expect(paper.getByRole('row', { name: /^Vývoj/ })).toContainText(/15\s%\s*6\s800,00\sKč/);
  await expect(paper.getByRole('row', { name: /^21 %/ })).toContainText(/6\s120,00\sKč\s*1\s285,20\sKč/);
  await expect(paper.getByRole('row', { name: /^12 %/ })).toContainText(/225,00\sKč\s*27,00\sKč/);
  await expect(paper.getByRole('row', { name: /^Celkem/ })).toContainText(/6\s345,00\sKč\s*1\s312,20\sKč/);
  await expect(paper).toContainText('7 657,20 Kč');
  await expectOneA4Page(page);
});

for (const template of ['invoo', 'klasik', 'minimal'] as const) {
  test(`the largest promised invoice prints as one A4 page: ${template}`, async ({ page }) => {
    await page.goto('./');
    await restoreBackup(page, largestBackup(template));
    await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
    await page.getByRole('link', { name: 'Otevřít fakturu 2026-09-001' }).click();

    const paper = page.getByRole('article', { name: 'Faktura 2026-09-001' });
    await expect(paper).toHaveAttribute('data-template', template);
    await expect(paper.getByRole('row', { name: /^Položka číslo/ })).toHaveCount(15);
    await expect(paper.getByRole('img', { name: 'QR Platba' })).toBeVisible();
    // The logo is decorative (empty alt), so it has no role to find it by.
    await expect(paper.locator('img[alt=""]')).toBeVisible();
    await expectOneA4Page(page);
  });

  test(`the largest promised invoice with discounts prints as one A4 page: ${template}`, async ({ page }) => {
    await page.goto('./');
    await restoreBackup(page, largestBackup(template, { discounts: true }));
    await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
    await page.getByRole('link', { name: 'Otevřít fakturu 2026-09-001' }).click();

    const paper = page.getByRole('article', { name: 'Faktura 2026-09-001' });
    await expect(paper).toHaveAttribute('data-template', template);
    await expect(paper.getByRole('row', { name: /^Položka číslo.*10\s%/ })).toHaveCount(15);
    // 15 lines of 2 000,00 less 10 % are 27 000,00.
    await expect(paper).toContainText('-1 350,00 Kč');
    await expect(paper.getByRole('img', { name: 'QR Platba' })).toBeVisible();
    await expectOneA4Page(page);
  });
}

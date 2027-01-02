import type { Locator } from '@playwright/test';
import { largestBackup } from './largestBackup';
import {
  editor,
  fillInvoiceDiscount,
  fillNewInvoice,
  mixedItems,
  restoreBackup,
  saveInvoice,
  saveSupplier,
} from './forms';
import { expectOneA4Page } from './pdf';
import { detailPage } from './detailPage';
import { listPage } from './listPage';
import { settingsPage } from './settingsPage';
import { expect, test } from './test';

const longCustomer = {
  name: 'Smyšlené sdružení pro zkoušení velmi dlouhých názvů odběratelů a jejich poboček v krajích, spolek',
  street: 'Třída Vymyšlených zkušebních odběratelů a dlouhých názvů ulic 12345/678',
};

/** The texts of the paper with a line box that the paid stamp's bounding box touches. */
function textsUnderStamp(paper: Locator): Promise<string[]> {
  return paper.evaluate((root) => {
    const stamp = root.querySelector('.paper__stamp')!;
    const area = stamp.getBoundingClientRect();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const covered: string[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (stamp.contains(node) || !node.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const touches = [...range.getClientRects()].some(
        (line) => line.left < area.right && line.right > area.left && line.top < area.bottom && line.bottom > area.top,
      );
      if (touches) covered.push(node.textContent);
    }
    return covered;
  });
}

test('a non-payer invoice prints as one A4 page with the paper only', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj webu', quantity: '3', price: '1234,50' }]);
  await saveInvoice(page);

  const paper = detailPage.paper(page, '2026-09-001');
  const chrome = [
    page.getByRole('banner'),
    detailPage.allInvoices(page),
    detailPage.download(page),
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

  const editorControls = [editor.customerName(page), editor.discard(page)];
  for (const element of editorControls) await expect(element).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  for (const element of editorControls) await expect(element).toBeHidden();
  await page.emulateMedia({ media: null });
  await saveInvoice(page);

  const paper = detailPage.paper(page, '2026-09-001');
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

  const paper = detailPage.paper(page, '2026-09-001');
  await expect(paper.getByRole('row', { name: /^Vývoj/ })).toContainText(/15\s%\s*6\s800,00\sKč/);
  await expect(paper.getByRole('row', { name: /^21 %/ })).toContainText(/6\s120,00\sKč\s*1\s285,20\sKč/);
  await expect(paper.getByRole('row', { name: /^12 %/ })).toContainText(/225,00\sKč\s*27,00\sKč/);
  await expect(paper.getByRole('row', { name: /^Celkem/ })).toContainText(/6\s345,00\sKč\s*1\s312,20\sKč/);
  await expect(paper).toContainText('7 657,20 Kč');
  await expectOneA4Page(page);
});

test('a mixed invoice prints the reverse charge apart from 0 % with the mandatory text on one A4 page', async ({
  page,
}) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  await fillNewInvoice(page, mixedItems, { dic: 'CZ90000005' });
  await fillInvoiceDiscount(page, { number: '10', kind: '%' });
  await saveInvoice(page);

  const paper = detailPage.paper(page, '2026-09-001');
  await expect(paper.getByRole('row', { name: /^Montáž/ })).toContainText(/PDP\s*10\s%\s*1\s800,00\sKč/);
  await expect(paper.getByRole('row', { name: /^0 %/ })).toContainText(/90,00\sKč\s*0,00\sKč/);
  await expect(paper.getByRole('row', { name: /^Daň odvede zákazník \(PDP\)/ })).toHaveText(/\)1\s620,00\sKč$/);
  await expect(paper.getByRole('row', { name: /^Celkem/ })).toContainText(/8\s055,00\sKč\s*1\s312,20\sKč/);
  await expect(paper).toContainText('9 367,20 Kč');
  await expectOneA4Page(page);
});

for (const template of ['invoo', 'klasik', 'minimal'] as const) {
  test(`the largest promised invoice prints as one A4 page: ${template}`, async ({ page }) => {
    await page.goto('./');
    await restoreBackup(page, largestBackup(template));
    await listPage.open(page);
    await listPage.openInvoice(page, '2026-09-001').click();

    const paper = detailPage.paper(page, '2026-09-001');
    await expect(paper).toHaveAttribute('data-template', template);
    await expect(paper.getByRole('row', { name: /^Položka číslo/ })).toHaveCount(15);
    await expect(paper.getByRole('img', { name: 'QR Platba' })).toBeVisible();
    // The logo is decorative (empty alt), so it has no role to find it by.
    await expect(paper.locator('img[alt=""]')).toBeVisible();
    await expectOneA4Page(page);
  });

  test(`the largest promised invoice, paid and with discounts, prints as one A4 page: ${template}`, async ({
    page,
  }) => {
    await page.goto('./');
    await restoreBackup(
      page,
      largestBackup(template, { paidAt: '2026-09-10', customer: longCustomer, discounts: true }),
    );
    await listPage.open(page);
    await listPage.openInvoice(page, '2026-09-001').click();

    const paper = detailPage.paper(page, '2026-09-001');
    await expect(paper).toHaveAttribute('data-template', template);
    await expect(paper.getByRole('row', { name: /^Položka číslo.*10\s%/ })).toHaveCount(15);
    // 15 lines of 2 000,00 less 10 % are 27 000,00.
    await expect(paper).toContainText('-1 350,00 Kč');
    await expect(paper).toContainText(longCustomer.name);
    await expect(paper.getByText(/^Zaplaceno 10\./)).toBeVisible();
    await expect(paper.getByRole('img', { name: 'QR Platba' })).toBeVisible();
    await expectOneA4Page(page);
  });

  test(`the largest promised invoice with prices including VAT prints as one A4 page: ${template}`, async ({
    page,
  }) => {
    await page.goto('./');
    await restoreBackup(
      page,
      largestBackup(template, {
        paidAt: '2026-09-10',
        customer: longCustomer,
        discounts: true,
        pricesWithVat: true,
      }),
    );
    await listPage.open(page);
    await listPage.openInvoice(page, '2026-09-001').click();

    const paper = detailPage.paper(page, '2026-09-001');
    await expect(paper).toHaveAttribute('data-template', template);
    await expect(paper.getByRole('columnheader', { name: 'Celkem s DPH' })).toBeVisible();
    await expect(paper.getByRole('columnheader', { name: 'Sleva s DPH' })).toBeVisible();
    // 5 lines of 1 800,00 less 5 % are 8 550,00 in each rate; 21 / 121 of it is 1 483,88 and 12 / 112 is 916,07.
    await expect(paper.getByRole('row', { name: /^21 %/ })).toContainText(/7\s066,12\sKč\s*1\s483,88\sKč/);
    await expect(paper.getByRole('row', { name: /^12 %/ })).toContainText(/7\s633,93\sKč\s*916,07\sKč/);
    await expect(paper).toContainText('25 650,00 Kč');
    await expect(paper.getByRole('img', { name: 'QR Platba' })).toBeVisible();
    await expectOneA4Page(page);
  });

  test(`the largest promised invoice with all four VAT groups prints as one A4 page: ${template}`, async ({ page }) => {
    await page.goto('./');
    await restoreBackup(
      page,
      largestBackup(template, {
        paidAt: '2026-09-10',
        customer: longCustomer,
        discounts: true,
        reverseCharge: true,
      }),
    );
    await listPage.open(page);
    await listPage.openInvoice(page, '2026-09-001').click();

    const paper = detailPage.paper(page, '2026-09-001');
    await expect(paper).toHaveAttribute('data-template', template);
    await expect(paper.getByRole('row', { name: /^Položka číslo.*10\s%/ })).toHaveCount(15);
    // 4 / 4 / 4 / 3 lines of 1 800,00 less 5 % are 6 840,00 three times and 5 130,00; VAT 1 436,40 and 820,80.
    await expect(paper.getByRole('row', { name: /^21 %/ })).toContainText(/6\s840,00\sKč\s*1\s436,40\sKč/);
    await expect(paper.getByRole('row', { name: /^12 %/ })).toContainText(/6\s840,00\sKč\s*820,80\sKč/);
    await expect(paper.getByRole('row', { name: /^0 %/ })).toContainText(/6\s840,00\sKč\s*0,00\sKč/);
    await expect(paper.getByRole('row', { name: /^Daň odvede zákazník/ })).toContainText(/5\s130,00\sKč/);
    await expect(paper).toContainText('27 907,20 Kč');
    await expect(paper).toContainText(longCustomer.name);
    await expect(paper.getByText(/^Zaplaceno 10\./)).toBeVisible();
    await expect(paper.getByRole('img', { name: 'QR Platba' })).toBeVisible();
    await expectOneA4Page(page);
  });
}

for (const template of ['invoo', 'klasik', 'minimal'] as const) {
  test(`the paid stamp covers no text of a long customer on one A4 page: ${template}`, async ({ page }) => {
    await page.goto('./');
    await restoreBackup(page, largestBackup(template, { paidAt: '2026-09-10', customer: longCustomer }));
    await listPage.open(page);
    await listPage.openInvoice(page, '2026-09-001').click();

    const paper = detailPage.paper(page, '2026-09-001');
    await expect(paper.getByText(/^Zaplaceno 10\./)).toBeVisible();
    await expect(paper).toContainText(longCustomer.name);
    expect(await textsUnderStamp(paper)).toEqual([]);

    await page.emulateMedia({ media: 'print' });
    // The printable width of A4 with the margins of the print CSS (186 mm), so the lines wrap as on paper.
    await page.setViewportSize({ width: 703, height: 1047 });
    await expect(paper.getByText(/^Zaplaceno 10\./)).toBeVisible();
    expect(await textsUnderStamp(paper)).toEqual([]);
    await expectOneA4Page(page);
  });
}

for (const template of ['invoo', 'klasik', 'minimal'] as const) {
  test(`an invoice without a bank account prints no empty account label: ${template}`, async ({ page }) => {
    const backup = largestBackup(template);
    const data = JSON.parse(backup.buffer.toString()) as { invoices: { supplier: { bankAccount: string } }[] };
    data.invoices[0]!.supplier.bankAccount = '';
    await page.goto('./');
    await restoreBackup(page, { ...backup, buffer: Buffer.from(JSON.stringify(data)) });
    await listPage.open(page);
    await listPage.openInvoice(page, '2026-09-001').click();

    const paper = detailPage.paper(page, '2026-09-001');
    const labels = [paper.getByText('Účet', { exact: true }), paper.getByText(/^Pro QR platbu/)];
    // Seen on screen first: a locator that matches nothing would pass toBeHidden in print.
    for (const element of labels) await expect(element).toBeVisible();

    await page.emulateMedia({ media: 'print' });
    for (const element of labels) await expect(element).toBeHidden();
    const line = paper.locator('.paper__vs-first');
    await expect(line).toHaveText(/^Variabilní symbol 202609001$/, { useInnerText: true });
    await expectOneA4Page(page);
  });
}

for (const template of ['invoo', 'klasik', 'minimal'] as const) {
  test(`long text without spaces stays inside the paper: ${template}`, async ({ page }) => {
    const long = (letter: string) => letter.repeat(300);
    const backup = largestBackup(template, { discounts: true });
    const data = JSON.parse(backup.buffer.toString()) as {
      invoices: {
        number: string;
        supplier: { party: { name: string; street: string }; email: string; registryNote: string; bankAccount: string };
        customer: { name: string };
        items: { description: string; unit: string }[];
        note: string;
        paymentMethod: string;
      }[];
    };
    const invoice = data.invoices[0]!;
    invoice.supplier.party.name = long('a');
    invoice.supplier.party.street = long('b');
    invoice.supplier.email = long('c');
    invoice.supplier.registryNote = long('d');
    invoice.supplier.bankAccount = long('e');
    invoice.customer.name = long('f');
    invoice.items = [{ ...invoice.items[0]!, description: long('g'), unit: long('k') }];
    invoice.note = long('h');
    invoice.paymentMethod = long('i');
    invoice.number = long('j');
    await page.goto('./');
    await restoreBackup(page, { ...backup, buffer: Buffer.from(JSON.stringify(data)) });
    await listPage.open(page);
    await listPage.openAnyInvoice(page).click();

    const paper = page.getByRole('article', { name: /^Faktura/ });
    await expect(paper).toContainText(long('i'));
    // The paper's own overflow, then every text box against the paper: a box that grew past it counts too.
    const overflow = () =>
      paper.evaluate((root) => {
        const edge = root.getBoundingClientRect().right;
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const outside: string[] = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(node);
          if ([...range.getClientRects()].some((line) => line.right > edge + 1)) {
            outside.push(node.textContent!.slice(0, 20));
          }
        }
        const title = root.querySelector('.paper__title')!.getBoundingClientRect();
        const number = root.querySelector('.paper__number strong')!.getBoundingClientRect();
        if (number.left < title.right) outside.push('number over the title');
        return { scroll: Math.max(0, root.scrollWidth - root.clientWidth), outside };
      });
    expect(await overflow()).toEqual({ scroll: 0, outside: [] });

    await page.setViewportSize({ width: 360, height: 800 });
    expect(await overflow()).toEqual({ scroll: 0, outside: [] });

    await page.emulateMedia({ media: 'print' });
    await page.setViewportSize({ width: 703, height: 1047 });
    expect(await overflow()).toEqual({ scroll: 0, outside: [] });
  });
}

for (const template of ['invoo', 'klasik', 'minimal'] as const) {
  test(`an item without a unit keeps its quantity at the column edge: ${template}`, async ({ page }) => {
    const backup = largestBackup(template);
    const data = JSON.parse(backup.buffer.toString()) as { invoices: { items: { unit: string }[] }[] };
    data.invoices[0]!.items = [{ ...data.invoices[0]!.items[0]!, unit: '' }];
    await page.goto('./');
    await restoreBackup(page, { ...backup, buffer: Buffer.from(JSON.stringify(data)) });
    await listPage.open(page);
    await listPage.openInvoice(page, '2026-09-001').click();

    const quantity = detailPage.paper(page, '2026-09-001').locator('.paper__items tbody td.num');
    await expect(quantity.first()).toHaveText('2');
    // How far the digits end from the inner edge of their right-aligned cell.
    const gap = () =>
      quantity.first().evaluate((cell) => {
        const digits = document.createRange();
        digits.selectNodeContents(cell.firstChild!);
        const edge = cell.getBoundingClientRect().right - parseFloat(getComputedStyle(cell).paddingRight);
        return Math.abs(edge - digits.getBoundingClientRect().right);
      });
    expect(await gap()).toBeLessThan(0.5);

    await page.emulateMedia({ media: 'print' });
    expect(await gap()).toBeLessThan(0.5);
  });
}

test('printing Nastavení gives one A4 page with the look preview instead of the form', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);

  const form = [
    page.getByRole('heading', { level: 1 }),
    settingsPage.supplierName(page),
    settingsPage.downloadBackup(page),
    // A control of the section that holds the look.
    settingsPage.lookOptions(page),
  ];
  // Seen on screen first: a locator that matches nothing would pass toBeHidden in print.
  for (const element of form) await expect(element).toBeVisible();

  await page.emulateMedia({ media: 'print' });
  for (const element of form) await expect(element).toBeHidden();
  await expect(settingsPage.lookPreview(page).getByRole('article')).toBeVisible();
  await expectOneA4Page(page);
});

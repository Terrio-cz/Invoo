import { fillInvoiceDiscount, fillNewInvoice, mixedItems, restoreBackup, saveInvoice, saveSupplier } from './forms';
import { largestBackup } from './largestBackup';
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

test('a reverse charge invoice needs the DIČ of its customer and keeps one total in form, detail and list', async ({
  page,
}) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  const dic = page.getByLabel(/^DIČ/);
  const hint = page.getByRole('status').filter({ hasText: 'daň odvede zákazník' });
  await fillNewInvoice(page, mixedItems);
  await fillInvoiceDiscount(page, { number: '10', kind: '%' });
  const treatment = page.getByLabel('DPH', { exact: true }).nth(3);
  await treatment.selectOption('0');
  await expect(page.getByLabel('DIČ (nepovinné)')).toBeVisible();
  await expect(hint).toHaveCount(0);
  await treatment.selectOption('reverseCharge');
  await expect(hint).toContainText('ověř s účetní');
  await expect(page.getByLabel('DIČ', { exact: true })).toBeVisible();
  await expect(page.getByText(/^Celkem k úhradě/).first()).toContainText('9 367,20 Kč');
  await saveInvoice(page);
  await expect(dic).toBeFocused();
  await expect(dic).toHaveAttribute('aria-invalid', 'true');
  await expect(dic).toHaveAccessibleDescription(/^Doplň české DIČ odběratele/);

  await dic.fill('CZ90000005');
  await saveInvoice(page);
  await expect(page.getByRole('link', { name: 'Upravit' })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Faktura 2026-09-001' })).toContainText('9 367,20 Kč');
  await page.getByRole('link', { name: 'Všechny faktury' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: '2026-09-001' })).toContainText('9 367,20 Kč');
});

test('a reverse charge draft of a supplier who becomes a non-payer saves without it and opens after a reload', async ({
  page,
}) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  await fillNewInvoice(page, [{ description: 'Montáž', quantity: '4', price: '500', vatRate: 'reverseCharge' }]);
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Nastavení' }).click();
  await page.getByRole('button', { name: 'Neplátce DPH', exact: true }).click();
  await page.getByRole('button', { name: 'Uložit údaje' }).click();
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Nová faktura' }).click();
  await expect(page.getByLabel('Popis', { exact: true })).toHaveValue('Montáž');
  await expect(page.getByLabel('DPH', { exact: true })).toHaveCount(0);
  await saveInvoice(page);

  const paper = page.getByRole('article', { name: 'Faktura 2026-09-001' });
  await expect(page.getByRole('link', { name: 'Upravit' })).toBeVisible();
  await page.reload();
  await expect(paper).toContainText('2 000,00 Kč');
  await expect(paper).not.toContainText('PDP');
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

test('long names without spaces and the largest total do not widen the pages or leave their boxes', async ({
  page,
}) => {
  const long = (letter: string) => letter.repeat(300);
  const backup = largestBackup('invoo');
  const data = JSON.parse(backup.buffer.toString()) as {
    invoices: { number: string; customer: { name: string }; items: object[] }[];
  };
  const invoice = data.invoices[0]!;
  invoice.number = long('j');
  invoice.customer.name = long('f');
  // The largest total the limits allow: 200 lines of 10 000 000 000,00 Kč and 21 % VAT.
  invoice.items = Array.from({ length: 200 }, (_, i) => ({
    ...invoice.items[0]!,
    id: `item-${i + 1}`,
    quantity: '10000',
    unitPriceCents: 100_000_000,
    vatRate: 21,
  }));
  await page.goto('./');
  await restoreBackup(page, { ...backup, buffer: Buffer.from(JSON.stringify(data)) });
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
  const open = page.getByRole('link', { name: /^Otevřít fakturu/ });
  await expect(open).toBeVisible();
  const listUrl = page.url();

  // Pixels by which the content is wider than its box.
  const overflow = (selector: string) =>
    page.locator(selector).evaluate((element) => element.scrollWidth - element.clientWidth);

  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(listUrl);
    await expect(page.locator('.invoice-row__number')).toBeVisible();
    // Only the number, not the page: an amount this large still widens the list.
    await expect.poll(() => overflow('.invoice-row__number'), `list number at ${width}`).toBe(0);

    await open.click();
    await expect(page.getByRole('heading', { level: 1, name: `Faktura ${long('j')}` })).toBeVisible();
    await expect(page.locator('.detail__total')).toHaveText(/^2\s420\s000\s000\s000,00\sKč$/);
    await expect.poll(() => overflow('html'), `detail at ${width}`).toBe(0);
    await expect.poll(() => overflow('.detail__summary'), `summary card at ${width}`).toBe(0);

    // The checkbox is drawn by the label around it, so the user's click lands on the label text.
    await page.getByText('Odesláno', { exact: true }).click();
    const toast = page
      .locator('.toast')
      .filter({ hasText: long('j') })
      .last();
    await expect(toast).toBeInViewport({ ratio: 1 });
    await expect
      .poll(() => toast.evaluate((element) => element.scrollWidth - element.clientWidth), `toast at ${width}`)
      .toBe(0);

    await page.getByRole('link', { name: 'Upravit' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(long('j'));
    await expect.poll(() => overflow('html'), `editor at ${width}`).toBe(0);
  }
});

test('an ordinary eleven character number stays on one line in the list', async ({ page }) => {
  const backup = largestBackup('invoo');
  const data = JSON.parse(backup.buffer.toString()) as { invoices: { number: string }[] };
  data.invoices[0]!.number = 'VF260100012';
  await page.goto('./');
  await restoreBackup(page, { ...backup, buffer: Buffer.from(JSON.stringify(data)) });
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
  const number = page.getByRole('link', { name: 'VF260100012', exact: true });
  await expect(number).toBeVisible();
  const lines = () =>
    number.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getClientRects().length;
    });
  await expect.poll(lines).toBe(1);
});

test('the last button of a tall side panel is reachable before the page end', async ({ page }) => {
  const backup = largestBackup('invoo', { paidAt: '2026-09-20' });
  const data = JSON.parse(backup.buffer.toString()) as { invoices: object[] };
  Object.assign(data.invoices[0]!, { sentAt: '2026-09-03', remindedAt: '2026-09-18' });
  await page.setViewportSize({ width: 1366, height: 650 });
  await page.goto('./');
  await restoreBackup(page, { ...backup, buffer: Buffer.from(JSON.stringify(data)) });
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
  await page.getByRole('link', { name: /^Otevřít fakturu/ }).click();
  for (const mark of ['Odesláno', 'Připomenuto']) {
    await expect(page.getByRole('switch', { name: mark })).toBeChecked();
  }

  // Opening the detail scrolls the page back to the top; a position read before that ends belongs to the list.
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

  // The page may move only until the panel sticks: from its starting place to its sticky `top`. The starting place
  // is the grid's, in document coordinates: the panel itself moves once the page is scrolled.
  const wayToSticky = await page
    .locator('.detail__side')
    .evaluate(
      (side) =>
        side.parentElement!.getBoundingClientRect().top + window.scrollY - parseFloat(getComputedStyle(side).top),
    );
  const last = page.getByRole('button', { name: 'Smazat fakturu' });
  await last.scrollIntoViewIfNeeded();
  // Not 1: the line heights of some fonts are fractional and leave a part of a pixel outside.
  await expect(last).toBeInViewport({ ratio: 0.95 });
  expect(await page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(wayToSticky);
});

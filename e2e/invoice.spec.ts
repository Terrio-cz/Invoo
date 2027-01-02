import {
  editor,
  fillInvoiceDiscount,
  fillNewInvoice,
  mixedItems,
  restoreBackup,
  saveInvoice,
  saveSupplier,
} from './forms';
import { largestBackup } from './largestBackup';
import { detailPage } from './detailPage';
import { listPage } from './listPage';
import { settingsPage } from './settingsPage';
import { expect, holdClock, test } from './test';

test('an invoice created and saved survives a reload', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [
    { description: 'Vývoj webu', quantity: '3', price: '1234,50' },
    { description: 'Konzultace', quantity: '1', price: '500' },
  ]);
  await saveInvoice(page);

  const paper = detailPage.paper(page, '2026-09-001');
  await expect(paper).toContainText('4 203,50 Kč');

  await page.reload();
  await expect(paper).toContainText('4 203,50 Kč');
  await expect(paper).toContainText('Odběratel Test a.s.');
  await detailPage.allInvoices(page).click();
  const row = listPage.row(page, '2026-09-001');
  await expect(row).toContainText('Odběratel Test a.s.');
  await expect(row).toContainText('4 203,50 Kč');
});

test('the QR payment is on the saved invoice only while it is switched on', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj webu', quantity: '1', price: '500' }]);
  const toggle = editor.qrSwitch(page);
  const label = editor.qrLabel(page);
  await editor.openMore(page);
  await label.click();
  await expect(toggle).not.toBeChecked();
  await saveInvoice(page);

  const paper = detailPage.paper(page, '2026-09-001');
  await expect(paper).toContainText('500,00 Kč');
  await expect(paper.getByRole('img', { name: 'QR Platba' })).toHaveCount(0);

  await detailPage.edit(page).click();
  await editor.openMore(page);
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
  await expect(editor.total(page)).toContainText('7 657,20 Kč');
  await saveInvoice(page);

  const paper = detailPage.paper(page, '2026-09-001');
  await expect(detailPage.edit(page)).toBeVisible();
  await expect(paper).toContainText('7 657,20 Kč');
  await detailPage.allInvoices(page).click();
  await expect(listPage.row(page, '2026-09-001')).toContainText('7 657,20 Kč');
});

test('a reverse charge invoice needs the DIČ of its customer and keeps one total in form, detail and list', async ({
  page,
}) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  const dic = editor.anyDic(page);
  const hint = page.getByRole('status').filter({ hasText: 'daň odvede zákazník' });
  await fillNewInvoice(page, mixedItems);
  await fillInvoiceDiscount(page, { number: '10', kind: '%' });
  const treatment = editor.rate(page).nth(3);
  await treatment.selectOption('0');
  await editor.openCustomer(page);
  await expect(editor.optionalDic(page)).toBeVisible();
  await expect(hint).toHaveCount(0);
  await editor.openItem(page, 4);
  await treatment.selectOption('reverseCharge');
  await expect(hint).toContainText('ověř s účetní');
  await editor.openCustomer(page);
  await expect(editor.requiredDic(page)).toBeVisible();
  await expect(editor.total(page)).toContainText('9 367,20 Kč');
  await saveInvoice(page);
  await expect(dic).toBeFocused();
  await expect(dic).toHaveAttribute('aria-invalid', 'true');
  await expect(dic).toHaveAccessibleDescription(/^Doplň české DIČ odběratele/);

  await dic.fill('CZ90000005');
  await saveInvoice(page);
  await expect(detailPage.edit(page)).toBeVisible();
  await expect(detailPage.paper(page, '2026-09-001')).toContainText('9 367,20 Kč');
  await detailPage.allInvoices(page).click();
  await expect(listPage.row(page, '2026-09-001')).toContainText('9 367,20 Kč');
});

test('a reverse charge draft of a supplier who becomes a non-payer saves without it and opens after a reload', async ({
  page,
}) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  await fillNewInvoice(page, [{ description: 'Montáž', quantity: '4', price: '500', vatRate: 'reverseCharge' }]);
  await settingsPage.open(page);
  await settingsPage.nonPayer(page).click();
  await settingsPage.save(page).click();
  await editor.open(page);
  await expect(editor.description(page)).toHaveValue('Montáž');
  await expect(editor.rate(page)).toHaveCount(0);
  await saveInvoice(page);

  const paper = detailPage.paper(page, '2026-09-001');
  await expect(detailPage.edit(page)).toBeVisible();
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
  const discount = editor.discount(page);
  await expect(discount).toBeFocused();
  await expect(discount).toHaveAttribute('aria-invalid', 'true');
  await expect(discount).toHaveAccessibleDescription('Sleva je vyšší než částka položky.');
  await expect(editor.save(page)).toBeVisible();
});

test('150 typed as a percentage is refused and becomes 150 Kč when the kind is switched', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '500' }]);
  await editor.addDiscount(page);
  const discount = editor.discount(page);
  // Key by key: "15" on the way is a valid percentage.
  await discount.pressSequentially('150');
  await saveInvoice(page);
  await expect(discount).toHaveAccessibleDescription('Zadej slevu od 0 do 100 %, nejvýš 2 desetinná místa.');
  await expect(discount).toBeFocused();

  const kind = editor.discountKind(page);
  await kind.selectOption('Kč');
  await expect(discount).toHaveValue('150');
  const sum = editor.total(page);
  await expect(sum).toContainText('350,00 Kč');
  await kind.selectOption('%');
  await expect(discount).toHaveValue('');
  await expect(sum).toContainText('500,00 Kč');
});

test('a saved discount is cleared and written again without leaving its field', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [
    { description: 'Vývoj', quantity: '1', price: '500', discount: { number: '10', kind: '%' } },
    { description: 'Kniha', quantity: '1', price: '100' },
  ]);
  await saveInvoice(page);
  await detailPage.edit(page).click();
  await editor.openItem(page, 1);
  const discount = editor.itemTray(page, 1).getByLabel('Sleva', { exact: true });
  await expect(discount).toHaveValue('10');
  await discount.focus();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await expect(editor.total(page)).toContainText('600,00 Kč');
  await page.keyboard.type('20');
  await expect(discount).toHaveValue('20');
  await expect(editor.total(page)).toContainText('500,00 Kč');

  await editor.openItem(page, 2);
  await expect(page.getByRole('button', { name: 'Přidat slevu na položku 2' })).toBeVisible();
});

test('a message stays to be read after the page stood still for longer than it is shown', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '500' }]);
  await saveInvoice(page);
  await expect(detailPage.sentLabel(page)).toBeVisible();
  const drawnAgain = page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        // The clock of the page is fixed; the time stamp of an event is not.
        const now = () => new Event('now').timeStamp;
        const standStill = () => {
          const end = now() + 7000;
          while (now() < end);
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        };
        document.addEventListener('click', () => window.setTimeout(standStill), { capture: true, once: true });
      }),
  );
  await detailPage.sentLabel(page).click();
  // Only what is there once the page draws again could be read.
  await drawnAgain;
  await expect(page.locator('.toast').filter({ hasText: 'je označená jako odeslaná' })).toBeVisible();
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
  await page.clock.install({ time: await page.evaluate(() => Date.now()) });
  await restoreBackup(page, { ...backup, buffer: Buffer.from(JSON.stringify(data)) });
  await listPage.open(page);
  const open = listPage.openAnyInvoice(page);
  await expect(open).toBeVisible();
  const listUrl = page.url();

  // Pixels by which the content is wider than its box.
  const overflow = (selector: string) =>
    page.locator(selector).evaluate((element) => element.scrollWidth - element.clientWidth);

  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(listUrl);
    await expect(page.locator(listPage.rowNumber)).toBeVisible();
    // Only the number, not the page: an amount this large still widens the list.
    await expect.poll(() => overflow(listPage.rowNumber), `list number at ${width}`).toBe(0);

    await open.click();
    await expect(detailPage.number(page, long('j'))).toBeVisible();
    await expect(detailPage.total(page)).toHaveText(/^2\s420\s000\s000\s000,00\sKč$/);
    await expect.poll(() => overflow('html'), `detail at ${width}`).toBe(0);
    await expect.poll(() => overflow(detailPage.summarySelector), `summary card at ${width}`).toBe(0);

    // The message goes away by itself, on a loaded machine before the test gets to measure it.
    await holdClock(page);
    await detailPage.sentLabel(page).click();
    const toast = page
      .locator('.toast')
      .filter({ hasText: long('j') })
      .last();
    await expect(toast).toBeInViewport({ ratio: 1 });
    await expect
      .poll(() => toast.evaluate((element) => element.scrollWidth - element.clientWidth), `toast at ${width}`)
      .toBe(0);
    await page.clock.resume();

    await detailPage.edit(page).click();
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
  await listPage.open(page);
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
  await listPage.open(page);
  await listPage.openAnyInvoice(page).click();
  for (const mark of ['Odesláno', 'Připomenuto']) {
    await expect(detailPage.mark(page, mark)).toBeChecked();
  }

  // Opening the detail scrolls the page back to the top; a position read before that ends belongs to the list.
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

  // The side scrolls with the page: its last button can be brought into view and nothing lies over it.
  const last = detailPage.side(page).getByRole('button').last();
  await last.scrollIntoViewIfNeeded();
  // Not 1: the line heights of some fonts are fractional and leave a part of a pixel outside.
  await expect(last).toBeInViewport({ ratio: 0.95 });
  const under = () =>
    last.evaluate((button) => {
      const box = button.getBoundingClientRect();
      const over = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return button.contains(over) ? 'the button' : over?.outerHTML.slice(0, 120);
    });
  // Nothing can be hit while the fade of the navigation still runs.
  await expect.poll(under).toBe('the button');
});

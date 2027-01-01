import type { Page } from '@playwright/test';
import { editor, fillNewInvoice, saveInvoice, saveSupplier } from './forms';
import { detailPage } from './detailPage';
import { listPage } from './listPage';
import { navLink } from './navigation';
import { settingsPage } from './settingsPage';
import { expect, fixClock, test } from './test';

const HINT = /Některé položky vznikly bez DPH/;
const CHECK_HINT = /Sazbu 0 % u některých položek Invoo převzalo z Invokitu nebo z uložené položky/;
const work = { description: 'Vývoj', quantity: '10', price: '100' };

/** The supplier registers for VAT in Nastavení. */
async function becomePayer(page: Page): Promise<void> {
  await settingsPage.open(page);
  await settingsPage.vatPayer(page).click();
  await editor.requiredDic(page).fill('CZ90000005');
  await settingsPage.save(page).click();
}

test('a draft from before the VAT registration is raised to 21 % and a 0 % chosen afterwards stays', async ({
  page,
}) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [work]);
  await becomePayer(page);
  await editor.open(page);
  await expect(editor.total(page)).toContainText('1 210,00 Kč');
  await expect(page.getByText(HINT)).toBeVisible();

  await editor.openMore(page);
  await editor.note(page).fill('Děkujeme.');
  await expect(page.getByText(HINT)).toBeVisible();
  await settingsPage.open(page);
  await editor.open(page);
  await expect(page.getByText(HINT)).toBeVisible();

  await editor.openItem(page);
  await editor.rate(page).selectOption('0');
  await page.reload();
  await expect(editor.rate(page)).toHaveValue('0');
  await expect(editor.total(page)).toContainText('1 000,00 Kč');
});

test('a background tab shows the raised rates and does not overwrite the newer draft', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [work]);
  const context = page.context();
  const other = await context.newPage();
  await fixClock(context);
  await other.goto('./#nova-faktura');
  await editor.description(other).fill('Vývoj webu');
  await becomePayer(other);

  await expect(editor.total(page)).toContainText('1 210,00 Kč');
  await editor.open(other);
  await expect(editor.description(other)).toHaveValue('Vývoj webu');
  await expect(editor.total(other)).toContainText('1 210,00 Kč');
});

test('a duplicate made after the VAT registration says that its rates were raised', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [work]);
  await saveInvoice(page);
  await becomePayer(page);
  await listPage.open(page);
  await listPage.numberLink(page, '2026-09-001').click();
  await detailPage.duplicate(page).click();

  await expect(page.getByText(HINT)).toBeVisible();
  await expect(editor.total(page)).toContainText('1 210,00 Kč');
});

test("a picked non-payer's item gets 21 % once, and typing on keeps the rate chosen then", async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [work]);
  await saveInvoice(page);
  await becomePayer(page);
  await editor.open(page);
  await editor.description(page).fill('Vývoj');
  await editor.description(page).press('Tab');
  await expect(page.getByText(HINT)).toBeVisible();

  await editor.discard(page).click();
  await editor.open(page);
  await editor.description(page).fill('Vývoj');
  // The click itself leaves the field: a hint shown on the press would move the button from under the pointer.
  await editor.addItem(page).click();
  await expect(editor.rate(page)).toHaveCount(2);
  await expect(editor.rate(page).first()).toHaveValue('21');
  await expect(page.getByText(HINT)).toBeVisible();
  await editor.removeItem(page, 2).click();

  await editor.rate(page).selectOption('0');
  await editor.description(page).press('End');
  await editor.description(page).pressSequentially(' ');
  await editor.description(page).press('Tab');
  await expect(editor.rate(page)).toHaveValue('0');
});

test('a picked item says that its rate was raised when the field is left without a press or a key', async ({
  page,
}) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [work]);
  await saveInvoice(page);
  await becomePayer(page);
  await editor.open(page);
  await editor.description(page).fill('Vývoj');
  // What the keyboard of a phone does when it is put away: no mouse or key event follows.
  await editor.description(page).evaluate((input: HTMLInputElement) => input.blur());
  await expect(editor.rate(page)).toHaveValue('21');
  await expect(page.getByText(HINT)).toBeVisible();
});

test('a picked item says that its rate was raised when the press that left the field becomes a drag', async ({
  page,
}) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [work]);
  await saveInvoice(page);
  await becomePayer(page);
  await editor.open(page);
  await editor.description(page).fill('Vývoj');
  // A dragged link gets no mouseup and no click.
  await navLink(page, 'Faktury').hover();
  await page.mouse.down();
  await page.mouse.move(400, 400, { steps: 5 });
  await page.mouse.up();
  await expect(editor.rate(page)).toHaveValue('21');
  await expect(page.getByText(HINT)).toBeVisible();
});

test('a copy that got the id of the unsaved new invoice does not share the raised hint with it', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [work]);
  await saveInvoice(page);
  await becomePayer(page);
  const note = editor.note(page);
  await editor.open(page);
  await editor.openMore(page);
  await note.fill('Děkujeme.');
  await listPage.open(page);
  await listPage.numberLink(page, '2026-09-001').click();
  await detailPage.duplicate(page).click();
  await expect(page.getByText(HINT)).toBeVisible();

  await editor.open(page);
  await expect(note).toHaveValue('Děkujeme.');
  await expect(page.getByText(HINT)).toHaveCount(0);

  await editor.discard(page).click();
  await listPage.editInvoice(page, '2026-09-002').click();
  await expect(editor.total(page)).toContainText('1 210,00 Kč');
  await expect(page.getByText(HINT)).toBeVisible();
});

test("a payer's own 0 % is picked as it is, and asks for a check once its invoice is deleted", async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  await fillNewInvoice(page, [{ description: 'Kurz', quantity: '1', price: '100', vatRate: '0' }]);
  await saveInvoice(page);
  await editor.open(page);
  // What the browser does when an option of the list is chosen: the whole text at once, no typing.
  await editor.description(page).evaluate((input: HTMLInputElement) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Kurz');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(editor.priceWithoutVat(page)).toHaveValue('100');
  await expect(editor.rate(page)).toHaveValue('0');
  await expect(page.getByText(CHECK_HINT)).toHaveCount(0);
  await expect(page.getByText(HINT)).toHaveCount(0);

  await listPage.open(page);
  await listPage.numberLink(page, '2026-09-001').click();
  page.once('dialog', (dialog) => void dialog.accept());
  await detailPage.remove(page).click();
  await editor.open(page);
  await editor.openItem(page);
  await editor.addItem(page).click();
  await editor.description(page).nth(1).fill('Kurz');
  await editor.description(page).nth(1).press('Tab');
  await expect(editor.rate(page).nth(1)).toHaveValue('0');
  await expect(page.getByText(CHECK_HINT)).toBeVisible();
});

test('a saved name takes its rate and price only when the field is left under another name', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  await fillNewInvoice(page, [{ description: 'Kurz', quantity: '1', price: '100', vatRate: '0' }]);
  await saveInvoice(page);
  await fillNewInvoice(page, [{ description: 'Poradenství', quantity: '1', price: '500', vatRate: '21' }]);
  const name = editor.description(page);
  await name.fill('');
  await name.pressSequentially('Kurz');
  // Switching to another window blurs the field, which stays the active one.
  await name.dispatchEvent('focusout');
  await name.pressSequentially(' Excel');
  await name.press('Tab');
  await expect(editor.rate(page)).toHaveValue('21');
  await expect(editor.priceWithoutVat(page)).toHaveValue('500');

  await name.fill('Kurz');
  await name.press('Tab');
  await expect(editor.priceWithoutVat(page)).toHaveValue('100');
  await editor.priceWithoutVat(page).fill('150');
  await name.press('End');
  await name.pressSequentially('x');
  await name.press('Backspace');
  await name.press('Tab');
  await expect(editor.priceWithoutVat(page)).toHaveValue('150');

  await name.fill('Něco');
  await name.press('Tab');
  await name.fill('Kurz');
  await editor.save(page).click();
  await expect(detailPage.paper(page, '2026-09-002')).toContainText('100,00 Kč');
  await expect(detailPage.paper(page, '2026-09-002')).not.toContainText('150,00 Kč');
});

test('a company that arrives from ARES after the switch leaves a 0 % chosen meanwhile', async ({ page, context }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await context.route('https://ares.gov.cz/**', async (route) => {
    await held;
    await route.fulfill({
      json: { ico: '90000005', obchodniJmeno: 'Smyšlená pekárna s.r.o.', sidlo: { kodStatu: 'CZ' } },
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [work]);
  await editor.openCustomer(page);
  await editor.ico(page).fill('90000005');
  await editor.lookUpInAres(page).click();
  const other = await context.newPage();
  await other.goto('./#nastaveni');
  await becomePayer(other);

  await editor.openItem(page);
  await editor.rate(page).selectOption('0');
  release();
  await expect(editor.customerName(page)).toHaveValue('Smyšlená pekárna s.r.o.');
  await expect(editor.rate(page)).toHaveValue('0');
});

test('a reverse charge item picked by clicking a button straight from the field does not lose the click', async ({
  page,
}) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  const item = { description: 'Montáž', quantity: '1', price: '100', vatRate: 'reverseCharge' as const };
  await fillNewInvoice(page, [item], { dic: 'CZ90000005' });
  await saveInvoice(page);
  await editor.open(page);
  await editor.description(page).fill('Montáž');
  await editor.addItem(page).click();
  await expect(editor.rate(page)).toHaveCount(2);
  await expect(page.getByText(/^Přenesená daňová povinnost/)).toBeVisible();
});

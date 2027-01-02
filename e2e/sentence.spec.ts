import type { Locator, Page } from '@playwright/test';
import { baselineOffsets } from './baselines';
import { editor, fillNewInvoice, saveInvoice, saveSupplier } from './forms';
import { navLink } from './navigation';
import { detailPage } from './detailPage';
import { listPage } from './listPage';
import { expect, test } from './test';

const focused = (page: Page) => page.locator(':focus');

/** Presses Tab until the element has the focus; the bound ends a walk that never gets there. */
async function tabTo(page: Page, name: RegExp): Promise<void> {
  const target = page.getByLabel(name);
  for (let press = 0; press < 40; press++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

test('a sentence is written and saved with the keyboard alone, trays included', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await editor.open(page);
  const name = editor.customerName(page);
  await name.focus();
  await page.keyboard.type('Odběratel Test a.s.');
  // The customer's own fields come before the next word of the sentence.
  await page.keyboard.press('Tab');
  await expect(editor.ico(page)).toBeFocused();
  await tabTo(page, /^Ulice a číslo$/);
  await page.keyboard.type('Testovací 5');
  await tabTo(page, /^Cena v korunách/);
  await page.keyboard.type('1500');
  await page.keyboard.press('Enter');
  await expect(editor.description(page)).toBeFocused();
  await page.keyboard.type('Úprava webu');
  // And so do the quantity and the unit of the item.
  await page.keyboard.press('Tab');
  await expect(editor.quantity(page)).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('2');
  await page.keyboard.press('Shift+Tab');
  await expect(editor.description(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(focused(page)).toHaveAccessibleName(/změnit splatnost$/);
  await page.keyboard.press('Tab');
  await expect(focused(page)).toHaveText(/^7 dní/);
  await tabTo(page, /^Hotovo, uložit fakturu$/);
  await page.keyboard.press('Enter');

  const paper = detailPage.paper(page, '2026-09-001');
  await expect(paper).toContainText('Testovací 5');
  await expect(paper).toContainText('3 000,00 Kč');
});

test('the PDF is offered only once the invoice can be saved', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await editor.open(page);
  const pdf = page.getByRole('button', { name: 'Stáhnout PDF' });
  await editor.customerName(page).fill('Odběratel Test a.s.');
  await editor.price(page).fill('500');
  await expect(pdf).toHaveCount(0);
  await editor.description(page).fill('Vývoj');
  await expect(pdf).toBeVisible();
});

test('the DIČ a refused save asks of a saved customer can be typed whole', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '100', vatRate: '21' }]);
  await saveInvoice(page);
  await editor.open(page);
  await page.getByRole('button', { name: /Odběratel Test a\.s\./ }).click();
  await editor.price(page).or(editor.priceWithoutVat(page)).fill('100');
  await editor.description(page).fill('Montáž');
  await editor.rate(page).selectOption('reverseCharge');
  await saveInvoice(page);

  const dic = editor.anyDic(page);
  await expect(dic).toBeFocused();
  await dic.pressSequentially('CZ90000005');
  await expect(dic).toHaveValue('CZ90000005');
  await saveInvoice(page);
  await expect(detailPage.paper(page, '2026-09-002')).toContainText('DIČ CZ90000005');
});

test('the focus stays on the page when a button of a tray leaves with its click', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '100' }]);
  await saveInvoice(page);
  await editor.open(page);

  await page.getByRole('button', { name: /Někdo nový/ }).click();
  await expect(editor.ico(page)).toBeFocused();
  await page.getByRole('button', { name: 'Vybrat někoho známého' }).click();
  await expect(focused(page)).toContainText('Odběratel Test a.s.');
  await page.keyboard.press('Enter');
  await expect(editor.price(page)).toBeFocused();
});

for (const width of [360, 768, 1280]) {
  test(`the words of the sentence and the text of its fields stand on one line at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('./#nova-faktura');
    // The editor loads on demand, and its fonts are asked for only once it is there.
    await expect(editor.customerName(page)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const expectOneLine = async () => {
      const offsets = await baselineOffsets(page);
      expect(offsets.length).toBeGreaterThan(3);
      for (const offset of offsets) expect(Math.abs(offset)).toBeLessThanOrEqual(1.5);
    };
    await expectOneLine();
    await editor.customerName(page).fill('Nakladatelství Modrý mlok a přátelé, spolek s velmi dlouhým názvem');
    await editor.price(page).fill('1234567,50');
    await editor.description(page).fill('Vizuální identita a sazba výroční zprávy');
    await expectOneLine();
  });
}

const NAME = 'Návrh a úpravy webu';
const ZRNKO = { name: 'Zrnko a Pára s.r.o.', street: 'Kávová 3', ico: '90000005' };
const KOLO = { name: 'Kolo pro Evu s.r.o.', street: 'Řetězová 8', ico: '90001010' };

/** One saved invoice for the customer, so that the customer and the item are known. */
async function invoiced(page: Page, who: { name: string; street: string; ico: string }): Promise<void> {
  await editor.open(page);
  await editor.customerName(page).fill(who.name);
  await editor.customerName(page).press('Tab');
  if (await editor.street(page).isHidden()) await page.getByRole('button', { name: 'Někdo nový' }).click();
  await editor.ico(page).fill(who.ico);
  await editor.street(page).fill(who.street);
  await editor.price(page).fill('950');
  await editor.description(page).fill(NAME);
  await saveInvoice(page);
  await expect(page.getByRole('article')).toBeVisible();
}

/** What the field is left holding after a choice from its suggestions: no typing, one event. */
const suggest = (field: Locator, value: string) =>
  field.evaluate((input: HTMLInputElement, chosen) => {
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, chosen);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);

for (const [way, pick] of [
  [
    'typed and left by Tab',
    async (page: Page) => {
      await editor.description(page).pressSequentially(NAME);
      await page.keyboard.press('Tab');
    },
  ],
  ['chosen from the suggestions', (page: Page) => suggest(editor.description(page), NAME)],
  [
    'picked in the tray',
    async (page: Page) => {
      await editor.openItem(page);
      await page.getByRole('button', { name: new RegExp(NAME) }).click();
    },
  ],
] as const) {
  test(`a price typed first stays when a saved item is ${way}`, async ({ page }) => {
    await page.goto('./');
    await saveSupplier(page);
    await invoiced(page, ZRNKO);
    await editor.open(page);
    await editor.price(page).fill('28500');
    await pick(page);
    await expect(editor.total(page)).toContainText('28 500,00 Kč');
    await expect(editor.description(page)).toHaveValue(NAME);
  });
}

const paper = (page: Page) => page.getByRole('article');
const picked = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name.replaceAll('.', '\\.')}`) });

test('a typed name of a saved customer brings its details and is pressed only then', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await invoiced(page, ZRNKO);
  await editor.open(page);
  await editor.customerName(page).pressSequentially(ZRNKO.name);
  await expect(picked(page, ZRNKO.name)).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Enter');
  await expect(paper(page)).toContainText(ZRNKO.street);
  await editor.openCustomer(page);
  await expect(picked(page, ZRNKO.name)).toHaveAttribute('aria-pressed', 'true');
});

test('a picked customer typed over with another saved name takes that one and keeps both', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await invoiced(page, ZRNKO);
  await invoiced(page, KOLO);
  await editor.open(page);
  await picked(page, ZRNKO.name).click();
  await editor.customerName(page).fill(KOLO.name);
  await page.keyboard.press('Tab');
  await expect(paper(page)).toContainText(KOLO.street);
  await expect(paper(page)).not.toContainText(ZRNKO.street);
  await editor.price(page).fill('100');
  await editor.description(page).fill('Montáž');
  await saveInvoice(page);
  await editor.open(page);
  await expect(picked(page, ZRNKO.name)).toBeVisible();
  await expect(picked(page, KOLO.name)).toBeVisible();
});

test('the details left from a picked customer under a new name are said and can be cleared', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await invoiced(page, ZRNKO);
  await editor.open(page);
  await picked(page, ZRNKO.name).click();
  await editor.customerName(page).fill('Zrnko a syn');
  const said = page.getByText('Adresa a IČO zůstaly od Zrnko a Pára s.r.o.', { exact: true });
  await expect(said).toBeVisible();
  await expect(editor.street(page)).toHaveValue(ZRNKO.street);
  await page.getByRole('button', { name: 'Vymazat je' }).click();
  await expect(editor.ico(page)).toBeFocused();
  await expect(editor.street(page)).toHaveValue('');
  await expect(editor.customerName(page)).toHaveValue('Zrnko a syn');
  await expect(said).toHaveCount(0);
});

test('"Někdo nový" keeps a name nobody saved has and goes to the IČO', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await invoiced(page, ZRNKO);
  await editor.open(page);
  await editor.customerName(page).fill('Zrnko');
  await page.getByRole('button', { name: /Někdo nový/ }).click();
  await expect(editor.customerName(page)).toHaveValue('Zrnko');
  await expect(editor.ico(page)).toBeFocused();
});

test('a saved invoice asks before its changes are left behind', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '950' }]);
  await saveInvoice(page);
  await detailPage.edit(page).click();
  await editor.price(page).fill('7777');
  const dialog = page.getByRole('dialog', { name: 'Uložit změny faktury 2026-09-001?' });

  // The supplier on the paper does not lead away from a saved invoice.
  await page.locator('.studio__paper .paper__parties > div').first().click();
  await expect(dialog).toHaveCount(0);
  await expect(editor.price(page)).toHaveValue(/7\s777/);

  await navLink(page, 'Nastavení').click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(navLink(page, 'Nastavení')).toBeFocused();
  expect(new URL(page.url()).hash).toMatch(/^#upravit-/);

  await page.goBack();
  await dialog.getByRole('button', { name: 'Zpátky k úpravám' }).click();
  await expect(editor.price(page)).toHaveValue(/7\s777/);
  expect(new URL(page.url()).hash).toMatch(/^#upravit-/);

  await page.goBack();
  await dialog.getByRole('button', { name: 'Zahodit změny' }).click();
  await expect(detailPage.paper(page, '2026-09-001')).toContainText('950,00 Kč');
  await page.goForward();
  await expect(editor.price(page)).toHaveValue('950');
});

test('saving from the question stores the changes and goes where the user wanted', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '950' }]);
  await saveInvoice(page);
  await detailPage.edit(page).click();
  await editor.price(page).fill('7777');
  await page.getByRole('link', { name: 'Invoo, úvodní stránka' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Uložit změny' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Napiš jednu větu/ })).toBeVisible();
  await navLink(page, 'Faktury').click();
  await expect(page.getByRole('main')).toContainText('7 777');
});

test('a refused save from the question stays and shows the field', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '950' }]);
  await saveInvoice(page);
  await detailPage.edit(page).click();
  await editor.description(page).fill('');
  await navLink(page, 'Faktury').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Uložit změny' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(editor.description(page)).toBeFocused();
});

test('the browser asks before a reload only while a saved invoice is changed, and an unchanged one leaves freely', async ({
  page,
}) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '950' }]);
  await saveInvoice(page);
  await detailPage.edit(page).click();
  const asksOnUnload = () =>
    page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  expect(await asksOnUnload()).toBe(false);
  await editor.price(page).fill('951');
  await expect.poll(asksOnUnload).toBe(true);
  await editor.price(page).fill('950');
  await expect.poll(asksOnUnload).toBe(false);
  // A number that cannot be read changes nothing of the invoice, yet it was typed.
  await editor.price(page).fill('95x');
  await expect.poll(asksOnUnload).toBe(true);
  await editor.price(page).fill('950');
  await expect.poll(asksOnUnload).toBe(false);
  await navLink(page, 'Faktury').click();
  await expect(listPage.board(page)).toBeVisible();
});

test('a cleared price is refused at its field and a typed 0 stays', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [
    { description: 'Vývoj', quantity: '1', price: '100' },
    { description: 'Konzultace', quantity: '1', price: '200' },
  ]);
  await saveInvoice(page);
  await detailPage.edit(page).click();
  const second = editor.price(page).nth(1);
  await second.fill('');
  await saveInvoice(page);
  await expect(second).toBeFocused();
  await expect(page.getByRole('alert')).toContainText('Oprav zvýrazněné číslo u položky.');
  await second.fill('0');
  await second.blur();
  await expect(second).toHaveValue('0');
  await saveInvoice(page);
  await expect(detailPage.paper(page, '2026-09-001')).toContainText('0,00 Kč');
  await detailPage.edit(page).click();
  await expect(editor.price(page).nth(1)).toHaveValue('0');
});

test('a cleared price of a described item is still empty after a reload of the draft', async ({ page }) => {
  await page.goto('./#nova-faktura');
  await editor.description(page).fill('Vývoj');
  await editor.price(page).fill('5');
  await editor.price(page).fill('');
  await page.reload();
  await expect(editor.description(page)).toHaveValue('Vývoj');
  await expect(editor.price(page)).toHaveValue('');
});

for (const vatPayer of [false, true]) {
  test(`the due date lights its own cell of the paper, VAT payer ${vatPayer}`, async ({ page }) => {
    await page.goto('./');
    await saveSupplier(page, vatPayer ? { dic: 'CZ90000005' } : {});
    await editor.open(page);
    await editor.openDue(page);
    const lit = () =>
      page
        .locator('.paper__meta > div')
        .evaluateAll((cells) =>
          cells
            .filter((cell) => getComputedStyle(cell).backgroundColor === 'rgb(255, 240, 232)')
            .map((cell) => cell.textContent),
        );
    await expect.poll(lit).toEqual([expect.stringContaining('Splatnost')]);
  });
}

test('Tab from "Přidat položku" of a whole sentence goes on down the page', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '100' }]);
  await editor.description(page).press('Enter');
  await page.getByRole('button', { name: 'Dál' }).click();
  await expect(editor.save(page)).toBeFocused();
  await editor.addItem(page).focus();
  await page.keyboard.press('Tab');
  await expect(
    page.getByText('Číslo, datum, poznámka a další', { exact: true }).locator('xpath=ancestor::summary'),
  ).toBeFocused();
});

test('a price nobody wrote is still empty when the draft is opened in another tab or on another day', async ({
  page,
}) => {
  await page.goto('./');
  await saveSupplier(page);
  await editor.open(page);
  await editor.customerName(page).fill('Odběratel Test a.s.');
  await editor.description(page).fill('Logo');
  // What the tab kept for itself is gone with the tab; the draft stays.
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(editor.description(page)).toHaveValue('Logo');
  await expect(editor.price(page)).toHaveValue('');
  await saveInvoice(page);
  await expect(editor.price(page)).toBeFocused();
  await expect(page.getByRole('alert')).toContainText('Oprav zvýrazněné číslo u položky.');
});

test('passing through the name of an issued invoice adds no address saved later', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  const invoice = async () => {
    await editor.open(page);
    await editor.customerName(page).fill('Jan Novák');
    await editor.customerName(page).press('Tab');
    await editor.price(page).fill('100');
    await editor.description(page).fill('Montáž');
  };
  await invoice();
  await saveInvoice(page);
  await expect(detailPage.paper(page, '2026-09-001')).toBeVisible();
  await invoice();
  await editor.openCustomer(page);
  await page.getByRole('button', { name: 'Upravit adresu a údaje' }).click();
  await editor.street(page).fill('Testovací 5');
  await saveInvoice(page);
  await expect(detailPage.paper(page, '2026-09-002')).toContainText('Testovací 5');

  await page.goto('./#upravit-2026-09-001');
  await page.locator('.studio__paper .paper__parties > div').nth(1).click();
  await expect(editor.customerName(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(paper(page)).toContainText('Jan Novák');
  await expect(paper(page)).not.toContainText('Testovací 5');
});

test('passing through the name does not bring back an address cleared on purpose', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await invoiced(page, ZRNKO);
  await editor.open(page);
  await picked(page, ZRNKO.name).click();
  await editor.openCustomer(page);
  await page.getByRole('button', { name: 'Upravit adresu a údaje' }).click();
  await editor.ico(page).fill('');
  await editor.street(page).fill('');
  await editor.customerName(page).click();
  await page.keyboard.press('Tab');
  await expect(editor.ico(page)).toBeFocused();
  await expect(editor.street(page)).toHaveValue('');
  await expect(paper(page)).not.toContainText(ZRNKO.street);
});

test('the details left under a new name stay said after the sentence goes on', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await invoiced(page, ZRNKO);
  await editor.open(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await picked(page, ZRNKO.name).click();
  await editor.customerName(page).fill('Nová firma');
  await page.keyboard.press('Enter');
  await expect(editor.price(page)).toBeFocused();
  const left = page.getByRole('status').filter({ hasText: 'Adresa a IČO zůstaly od Zrnko a Pára s.r.o.' });
  await expect(left).toBeVisible();
  await expect(editor.customerName(page)).toBeInViewport();
  await left.getByRole('button', { name: 'Vymazat je' }).click();
  await expect(editor.ico(page)).toBeFocused();
  await expect(editor.street(page)).toHaveValue('');
  await expect(left).toHaveCount(0);
});

/** The stops, commas and "a" of the sentence that left the line of the blank they follow. */
const strayMarks = (page: Page) =>
  page.locator('.studio__form .say').evaluate((say) => {
    const blanks = [...say.querySelectorAll('.grow, .blank')];
    const walker = document.createTreeWalker(say, NodeFilter.SHOW_TEXT);
    const stray: string[] = [];
    let marks = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? '';
      const mark = /^\s*([.,]|a(?=\s|$))/.exec(text);
      if (!mark || node.parentElement!.closest('.blank')) continue;
      const range = document.createRange();
      range.setStart(node, mark[0].length - 1);
      range.setEnd(node, mark[0].length);
      const { top, bottom } = range.getBoundingClientRect();
      const before = blanks.filter((blank) => blank.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING);
      const blank = before.at(-1)!.getBoundingClientRect();
      marks++;
      if ((top + bottom) / 2 < blank.top || (top + bottom) / 2 > blank.bottom) stray.push(mark[1]!);
    }
    return { marks, stray };
  });

for (const width of [360, 375, 390, 405, 415, 430]) {
  test(`no stop, comma or "a" of the sentence starts a line at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await page.goto('./#nova-faktura');
    // The editor loads on demand, and its fonts are asked for only once it is there.
    await expect(editor.customerName(page)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await editor.customerName(page).fill('Zrnko a Pára s.r.o.');
    await editor.price(page).fill('28500');
    await editor.description(page).fill('Nový web');
    await expect.poll(() => strayMarks(page)).toEqual({ marks: 2, stray: [] });
    await editor.addItem(page).click();
    await editor.price(page).nth(1).fill('1500');
    await editor.description(page).nth(1).fill('Správu webu');
    await editor.addItem(page).click();
    await editor.price(page).nth(2).fill('900');
    await editor.description(page).nth(2).fill('Fotky');
    await expect.poll(() => strayMarks(page)).toEqual({ marks: 4, stray: [] });
  });
}

test('a very long item name before the full stop does not widen the page', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 720 });
  await page.goto('./#nova-faktura');
  await editor.description(page).fill('Nový web '.repeat(33));
  await expect.poll(() => strayMarks(page)).toEqual({ marks: 2, stray: [] });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

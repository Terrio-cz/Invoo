import type { Page } from '@playwright/test';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { emptyAppData } from '../src/storage/appData';
import { fixtureProfile } from '../src/test/invoiceFixture';
import { editor, fillNewInvoice, restoreBackup, saveInvoice, saveSupplier } from './forms';
import { listPage } from './listPage';
import { fullOfLogosBackup, logoFile } from './logoFiles';
import { navLink } from './navigation';
import { settingsPage } from './settingsPage';
import { expect, fixClock, test } from './test';

const LONG = 'Smyšlenásamostatnáspolečnostprovelmidlouhénázvybezjedinémezerynakonciřádku a pobočky v krajích';

const leaveQuestion = (page: Page) => page.getByRole('dialog', { name: 'Uložit změny v údajích?' });

/** True when closing the tab now would bring up the browser's own question. */
const warnsBeforeClosing = (page: Page) =>
  page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));

async function changeSavedName(page: Page): Promise<void> {
  await page.goto('./');
  await saveSupplier(page);
  await settingsPage.supplierName(page).fill('Nový název s.r.o.');
  await listPage.open(page);
}

test('staying after the question about unsaved settings keeps what was typed', async ({ page }) => {
  await changeSavedName(page);
  await leaveQuestion(page).getByRole('button', { name: 'Zpátky k úpravám' }).click();

  await expect(leaveQuestion(page)).toHaveCount(0);
  await expect(page).toHaveURL(/#nastaveni$/);
  await expect(settingsPage.supplierName(page)).toHaveValue('Nový název s.r.o.');
});

for (const { answer, name } of [
  { answer: 'Uložit údaje', name: 'Nový název s.r.o.' },
  { answer: 'Zahodit změny', name: 'Ukázka s.r.o.' },
]) {
  test(`answering "${answer}" when unsaved settings are left goes on with "${name}" stored`, async ({ page }) => {
    await changeSavedName(page);
    await leaveQuestion(page).getByRole('button', { name: answer }).click();

    await expect(page).toHaveURL(/#faktury$/);
    await navLink(page, 'Nastavení').click();
    await expect(settingsPage.supplierName(page)).toHaveValue(name);
  });
}

test('closing the tab asks only while the settings hold unsaved changes', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  expect(await warnsBeforeClosing(page)).toBe(false);

  await settingsPage.supplierName(page).fill('Nový název s.r.o.');
  expect(await warnsBeforeClosing(page)).toBe(true);
});

test('a complete supplier with an invoice under way is led back to it', async ({ page }) => {
  await page.goto('./');
  await editor.open(page);
  await editor.customerName(page).fill('Odběratel Test a.s.');
  await saveSupplier(page);

  await page.getByRole('link', { name: 'Zpátky k rozepsané faktuře' }).click();

  await expect(editor.customerName(page)).toHaveValue('Odběratel Test a.s.');
});

for (const { link, name } of [
  { link: 'Záloha', name: 'Kde máš faktury uložené' },
  { link: 'Odběratelé', name: 'Uložení odběratelé' },
]) {
  test(`the jump link "${link}" moves the focus to the part named "${name}"`, async ({ page }) => {
    await page.goto('./#nastaveni');

    await settingsPage.jumpLinks(page).getByRole('button', { name: link }).click();

    const part = page.getByRole('region', { name, exact: true }).first();
    await expect(part).toBeFocused();
    await expect(part.getByRole('heading', { name })).toBeInViewport();
  });
}

test('the restore question hands out the backup of the data it is about to replace', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await settingsPage.restoreFile(page).setInputFiles(join(import.meta.dirname, 'fixtures', 'backup-v1.json'));

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Stáhnout současná data' }).click();

  expect(await readFile(await (await download).path(), 'utf8')).toContain('Ukázka s.r.o.');
  await expect(settingsPage.confirmRestore(page)).toBeVisible();
});

test('settings with long texts fit a phone without scrolling sideways', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('./');
  await fillNewInvoice(page, [{ description: LONG, quantity: '1', price: '100' }]);
  await editor.customerName(page).fill(LONG);
  await saveInvoice(page);
  await navLink(page, 'Nastavení').click();
  await settingsPage.supplierName(page).fill(LONG);
  await settingsPage.street(page).fill(LONG);
  await settingsPage.vatPayer(page).click();
  await settingsPage.lookOptions(page).click();
  await settingsPage.restoreFile(page).setInputFiles({
    name: `${'zaloha'.repeat(20)}.json`,
    mimeType: 'application/json',
    buffer: await readFile(join(import.meta.dirname, 'fixtures', 'backup-v1.json')),
  });
  await expect(settingsPage.confirmRestore(page)).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

for (const from of ['bar', 'question'] as const) {
  test(`a save refused from the ${from} shows the logo and the reason`, async ({ page }) => {
    await page.goto('./');
    await restoreBackup(page, fullOfLogosBackup());
    await page.locator('#s-logo').setInputFiles(logoFile());
    await expect(page.getByRole('img', { name: 'Vybrané logo' })).toBeVisible();
    await settingsPage.supplierName(page).fill('Ukázka s.r.o.');
    if (from === 'question') {
      await listPage.open(page);
      // Before it opens, the last save button is the one of the page, which it then covers.
      await expect(page.getByRole('dialog')).toBeVisible();
    }

    await settingsPage.save(page).last().click();

    await expect(page.locator('#s-logo')).toBeFocused();
    await expect(page.getByText(/Invoo pojme nejvýš 20 různých log/)).toBeInViewport();
  });
}

test('Tab goes from the last field of the look to the save button', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  // A saved customer and item, whose buttons must not stand between the field and the save button.
  await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '100' }]);
  await saveInvoice(page);
  await navLink(page, 'Nastavení').click();
  await settingsPage.supplierName(page).fill('Nový název s.r.o.');
  await page.locator('#sekce-vzhled summary').focus();

  await page.keyboard.press('Tab');

  await expect(settingsPage.save(page)).toBeFocused();
});

const draftQuestion = (page: Page) => page.getByRole('group', { name: /^Máš rozepsanou fakturu/ });

const newInvoiceAt = (page: Page, customer: string) =>
  page.getByRole('listitem').filter({ hasText: customer }).getByRole('button', { name: 'Nová faktura' });

/** A saved customer "Druhý s.r.o." and a draft under way for "Odběratel Test a.s.", then Settings. */
async function draftBesideSavedCustomer(page: Page): Promise<void> {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '100' }]);
  await editor.customerName(page).fill('Druhý s.r.o.');
  await saveInvoice(page);
  await editor.open(page);
  await editor.customerName(page).fill('Odběratel Test a.s.');
  await navLink(page, 'Nastavení').click();
}

for (const { answer, customer } of [
  { answer: 'Otevřít rozepsanou', customer: 'Odběratel Test a.s.' },
  { answer: 'Zahodit ji a začít novou pro Druhý s.r.o.', customer: 'Druhý s.r.o.' },
]) {
  test(`"${answer}" at a saved customer with a draft waiting opens the invoice for ${customer}`, async ({ page }) => {
    await draftBesideSavedCustomer(page);
    await newInvoiceAt(page, 'Druhý s.r.o.').click();

    await draftQuestion(page).getByRole('button', { name: answer }).click();

    await expect(editor.customerName(page)).toHaveValue(customer);
  });
}

test('staying in changed settings after "Nová faktura" at a customer leaves the waiting draft as it was', async ({
  page,
}) => {
  await draftBesideSavedCustomer(page);
  await settingsPage.supplierName(page).fill('Nový název s.r.o.');
  await newInvoiceAt(page, 'Druhý s.r.o.').click();
  await leaveQuestion(page).getByRole('button', { name: 'Zpátky k úpravám' }).click();

  await navLink(page, 'Nová faktura').click();
  await leaveQuestion(page).getByRole('button', { name: 'Zahodit změny' }).click();

  await expect(editor.customerName(page)).toHaveValue('Odběratel Test a.s.');
});

test('saving changed settings on the way to a customer still asks about the waiting draft', async ({ page }) => {
  await draftBesideSavedCustomer(page);
  await settingsPage.supplierName(page).fill('Nový název s.r.o.');
  await newInvoiceAt(page, 'Druhý s.r.o.').click();
  await leaveQuestion(page).getByRole('button', { name: 'Uložit údaje' }).click();

  await expect(draftQuestion(page)).toBeFocused();
  await expect(draftQuestion(page)).toContainText('pro Odběratel Test a.s.');
});

test('a draft that holds only a note is taken over for the chosen customer with no question', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '100' }]);
  await editor.customerName(page).fill('Druhý s.r.o.');
  await saveInvoice(page);
  await editor.open(page);
  await editor.openMore(page);
  await editor.note(page).fill('Děkuji.');
  await navLink(page, 'Nastavení').click();

  await newInvoiceAt(page, 'Druhý s.r.o.').click();

  await expect(editor.customerName(page)).toHaveValue('Druhý s.r.o.');
  await editor.openMore(page);
  await expect(editor.note(page)).toHaveValue('Děkuji.');
});

test('an account number that fails its check marks the field', async ({ page }) => {
  await page.goto('./#nastaveni');
  await settingsPage.accountNumber(page).fill('2000145398/0800');
  await settingsPage.accountNumber(page).blur();

  await expect(settingsPage.accountNumber(page)).toHaveAttribute('aria-invalid', 'true');
});

const SIZES = [
  { width: 360, height: 740 },
  { width: 1280, height: 800 },
];

/** A backup of the supplier "Ukázka s.r.o." with this account. */
function accountBackup(accountPrefix: string, accountNumber: string, bankCode: string) {
  const data = { ...emptyAppData(), supplier: fixtureProfile({ accountPrefix, accountNumber, bankCode }) };
  return { name: 'zaloha.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) };
}

for (const size of SIZES) {
  test(`an account typed key by key at ${size.width} px is stored as written`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('./#nastaveni');
    const account = settingsPage.accountNumber(page);
    // A phone would offer a keypad without the dash, the slash and letters.
    await expect(account).not.toHaveAttribute('inputmode', /.+/);

    await account.pressSequentially('19-2000');
    await expect(account).not.toHaveAttribute('aria-invalid', 'true');
    await account.pressSequentially('145399/0800');
    await expect(settingsPage.accountState(page)).toContainText('Česká spořitelna');
    await settingsPage.save(page).click();
    await expect(page.getByText(/Údaje jsou uložené/)).toBeVisible();
    await page.reload();

    await expect(account).toHaveValue('19-2000145399/0800');
  });

  test(`an IBAN pasted at ${size.width} px gets onto the invoice with its QR code`, async ({ page }) => {
    await page.goto('./');
    await restoreBackup(page, accountBackup('19', '2000145399', '0800'));
    await page.setViewportSize(size);
    // Copied by the browser itself, so that Control+V brings a real paste.
    const name = settingsPage.supplierName(page);
    await name.fill('CZ95 0100 0000 0012 3456 7899');
    await name.press('Control+A');
    await name.press('Control+C');
    await name.fill('Ukázka s.r.o.');

    const account = settingsPage.accountNumber(page);
    await account.press('Control+A');
    await account.press('Control+V');
    await expect(account).toHaveValue('CZ95 0100 0000 0012 3456 7899');
    await expect(settingsPage.accountState(page)).toContainText('Komerční banka');
    await settingsPage.save(page).click();
    await page.goto('./#nova-faktura');
    await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '100' }]);
    await saveInvoice(page);

    const paper = page.getByRole('article', { name: /^Faktura / });
    await expect(paper).toContainText('CZ95 0100 0000 0012 3456 7899');
    await expect(paper.getByRole('img', { name: 'QR Platba' })).toBeVisible();
  });

  test(`a wrong account at ${size.width} px is not saved and the earlier one stays stored`, async ({ page }) => {
    await page.goto('./');
    await restoreBackup(page, accountBackup('19', '2000145399', '0800'));
    await page.setViewportSize(size);
    const account = settingsPage.accountNumber(page);
    await account.fill('19-2000145398/0800');

    // Straight from the field: the error shown by leaving it must not move the button away from the click.
    await settingsPage.save(page).click();

    await expect(page.getByText('Údaje se neuložily. Nejdřív oprav číslo účtu, nebo ho smaž.')).toBeVisible();
    await expect(account).toBeFocused();
    await expect(account).toHaveValue('19-2000145398/0800');
    await expect(page.getByText(/Údaje jsou uložené/)).toHaveCount(0);
    await page.reload();
    await expect(account).toHaveValue('19-2000145399/0800');
  });
}

test('saving a wrong account from the leave question stays at the field', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, accountBackup('19', '2000145399', '0800'));
  await settingsPage.accountNumber(page).fill('19-2000145398/0800');
  await listPage.open(page);

  await leaveQuestion(page).getByRole('button', { name: 'Uložit údaje' }).click();

  await expect(settingsPage.accountNumber(page)).toBeFocused();
  await expect(settingsPage.accountNumber(page)).toHaveValue('19-2000145398/0800');
  await expect(page).toHaveURL(/#nastaveni$/);
  await page.reload();
  await expect(settingsPage.accountNumber(page)).toHaveValue('19-2000145399/0800');
});

test('discarding a wrong account brings the stored one back', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, accountBackup('19', '2000145399', '0800'));
  await settingsPage.accountNumber(page).fill('19-2000145398/0800');
  await listPage.open(page);
  await leaveQuestion(page).getByRole('button', { name: 'Zahodit změny' }).click();

  await settingsPage.open(page);

  await expect(settingsPage.accountNumber(page)).toHaveValue('19-2000145399/0800');
});

test('a restored backup replaces a half-typed account', async ({ page }) => {
  await page.goto('./#nastaveni');
  await settingsPage.accountNumber(page).fill('19-2000');
  await settingsPage.restoreFile(page).setInputFiles(accountBackup('', '1234567899', '0100'));
  await settingsPage.confirmRestore(page).click();

  await expect(settingsPage.accountNumber(page)).toHaveValue('1234567899/0100');
});

test('other details are saved beside an old account whose bank left the list', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, accountBackup('', '2000145399', '9999'));
  await page.reload();
  await expect(settingsPage.accountNumber(page)).toHaveValue('2000145399/9999');
  await expect(page.getByText('Máš neuložené změny.')).toHaveCount(0);

  await settingsPage.supplierName(page).fill('Nový název s.r.o.');
  await settingsPage.save(page).click();
  await expect(page.getByText(/Údaje jsou uložené/)).toBeVisible();
  await page.reload();

  await expect(settingsPage.supplierName(page)).toHaveValue('Nový název s.r.o.');
  await expect(settingsPage.accountNumber(page)).toHaveValue('2000145399/9999');
});

test('in forced colours a section of Settings keeps an edge', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('./#nastaveni');

  const section = page.getByRole('region', { name: 'Tvoje údaje' });

  await expect(section).toHaveCSS('border-top-style', 'solid');
});

test('a new invoice from a saved customer says nothing of rates raised in a draft discarded elsewhere', async ({
  page,
  context,
}) => {
  const work = { description: 'Vývoj', quantity: '1', price: '100' };
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [work]);
  await saveInvoice(page);
  await fillNewInvoice(page, [work]);
  await settingsPage.open(page);
  await settingsPage.vatPayer(page).click();
  await editor.requiredDic(page).fill('CZ90000005');
  await settingsPage.save(page).click();
  await editor.open(page);
  await editor.openMore(page);
  await editor.note(page).fill('Děkujeme.');
  await expect(page.getByText(/Některé položky vznikly bez DPH/)).toBeVisible();
  await settingsPage.open(page);

  const other = await context.newPage();
  await fixClock(context);
  await other.goto('./#nova-faktura');
  await editor.discard(other).click();

  await newInvoiceAt(page, 'Odběratel Test a.s.').click();
  await expect(editor.customerName(page)).toHaveValue('Odběratel Test a.s.');
  await expect(page.getByText(/Některé položky vznikly bez DPH/)).toHaveCount(0);
});

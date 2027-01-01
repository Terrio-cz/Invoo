import type { Page } from '@playwright/test';
import { detailPage } from './detailPage';
import { editor, fillNewInvoice, saveInvoice, saveSupplier } from './forms';
import { join } from 'node:path';
import { logoFile } from './logoFiles';
import { settingsPage } from './settingsPage';
import { navLink } from './navigation';
import { expect, test } from './test';

const heading = (page: Page) => page.getByRole('heading', { level: 1 });

for (const width of [360, 1280]) {
  test(`after a change of page the focus is on its heading at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('body')).toBeFocused();

    await page.getByRole('textbox', { name: 'Za co fakturuješ', exact: true }).fill('káva');
    await page.keyboard.press('Enter');
    await expect(editor.description(page)).toHaveValue('káva');
    await expect(heading(page)).toBeFocused();

    // The helpers walk the header's links, which a phone does not show.
    await page.setViewportSize({ width: 1280, height: 800 });
    await saveSupplier(page);
    await navLink(page, 'Nová faktura').click();
    await page.setViewportSize({ width, height: 800 });
    await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '100' }]);
    await saveInvoice(page);
    await expect(detailPage.paper(page, '2026-09-001')).toBeVisible();
    await expect(heading(page)).toBeFocused();

    page.once('dialog', (dialog) => void dialog.accept());
    await detailPage.remove(page).click();
    await expect(heading(page)).toHaveText('Zatím je tu klid');
    await expect(heading(page)).toBeFocused();
  });
}

test('a plain link moves the focus to the heading of the page it opens', async ({ page }) => {
  await page.goto('./#faktury');
  await navLink(page, 'Nastavení').focus();
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText('Nastavení');
  await expect(heading(page)).toBeFocused();
});

/** Two saved customers and one saved item, then Settings. */
async function settingsWithRecords(page: Page): Promise<void> {
  await page.goto('./');
  await saveSupplier(page);
  for (const customer of ['Alfa s.r.o.', 'Beta s.r.o.']) {
    await navLink(page, 'Nová faktura').click();
    await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '100' }]);
    await editor.customerName(page).fill(customer);
    await saveInvoice(page);
  }
  await navLink(page, 'Nastavení').click();
}

async function pickBackup(page: Page): Promise<void> {
  await settingsPage.restoreFile(page).setInputFiles(join(import.meta.dirname, 'fixtures', 'backup-v1.json'));
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const named = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });

for (const { press, prepare, pressed, focused } of [
  {
    press: 'Uložit údaje',
    prepare: (page: Page) => settingsPage.supplierName(page).fill('Nový název s.r.o.'),
    pressed: settingsPage.save,
    focused: heading,
  },
  {
    press: 'Obnovit data',
    prepare: pickBackup,
    pressed: settingsPage.confirmRestore,
    focused: (page: Page) => named(page, 'Záloha do souboru'),
  },
  {
    press: 'Zrušit',
    prepare: pickBackup,
    pressed: (page: Page) => button(page, 'Zrušit'),
    focused: (page: Page) => named(page, 'Záloha do souboru'),
  },
  {
    press: 'Odebrat logo',
    prepare: (page: Page) => page.locator('#s-logo').setInputFiles(logoFile()),
    pressed: (page: Page) => button(page, 'Odebrat logo'),
    focused: (page: Page) => page.locator('#s-logo'),
  },
  {
    press: 'the bin of a customer',
    prepare: () => Promise.resolve(),
    pressed: (page: Page) => button(page, 'Smazat odběratele Alfa s.r.o.'),
    focused: (page: Page) => button(page, 'Smazat odběratele Beta s.r.o.'),
  },
  {
    press: 'the bin of the last item',
    prepare: () => Promise.resolve(),
    pressed: (page: Page) => button(page, 'Smazat položku Vývoj'),
    focused: (page: Page) => named(page, 'Uložené položky'),
  },
]) {
  test(`pressing ${press} in Settings by keyboard keeps the focus on the page`, async ({ page }) => {
    await settingsWithRecords(page);
    await prepare(page);
    page.on('dialog', (dialog) => void dialog.accept());

    await pressed(page).focus();
    await page.keyboard.press('Enter');

    await expect(focused(page)).toBeFocused();
  });
}

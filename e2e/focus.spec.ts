import type { Page } from '@playwright/test';
import { detailPage } from './detailPage';
import { editor, fillNewInvoice, saveInvoice, saveSupplier } from './forms';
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

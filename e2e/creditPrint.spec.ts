import type { Locator, Page } from '@playwright/test';
import { creditPage } from './creditPage';
import { detailPage } from './detailPage';
import { fillNewInvoice, restoreBackup, saveInvoice, saveSupplier } from './forms';
import { largestBackup } from './largestBackup';
import { listPage } from './listPage';
import { expectOneA4Page } from './pdf';
import { expect, test } from './test';

const longCustomer = {
  name: 'Smyšlené sdružení pro zkoušení velmi dlouhých názvů odběratelů a jejich poboček v krajích, spolek',
  street: 'Třída Vymyšlených zkušebních odběratelů a dlouhých názvů ulic 12345/678',
};
const longReason = 'Zákazník od smlouvy odstoupil po vzájemné dohodě. '.repeat(6).slice(0, 300);

/** Issues a credit note for the whole of the largest invoice and leaves it on the screen. */
async function creditTheLargest(page: Page, template: 'invoo' | 'klasik' | 'minimal', number?: string): Promise<void> {
  await page.goto('./');
  await restoreBackup(page, largestBackup(template, { customer: longCustomer, discounts: true, reverseCharge: true }));
  await listPage.open(page);
  await listPage.openInvoice(page, '2026-09-001').click();
  await creditPage.start(page).click();
  await creditPage.reason(page).fill(longReason);
  if (number !== undefined) {
    await creditPage.more(page).click();
    await creditPage.number(page).fill(number);
  }
  await creditPage.issue(page).click();
  await expect(detailPage.title(page, 'Hotovo, teď ho pošli')).toBeVisible();
}

for (const template of ['invoo', 'klasik', 'minimal'] as const) {
  test(`the largest credit note prints as one A4 page: ${template}`, async ({ page }) => {
    await creditTheLargest(page, template);

    const paper = detailPage.creditPaper(page, 'D2026-001');
    await expect(paper).toHaveAttribute('data-template', template);
    await expect(paper.getByRole('row', { name: /^Položka číslo.*10\s%/ })).toHaveCount(15);
    await expect(paper.getByRole('row', { name: /^21 %/ })).toContainText(/-6\s840,00\sKč\s*-1\s436,40\sKč/);
    await expect(paper).toContainText(/-27\s907,20\sKč/);
    await expect(paper).toContainText(longReason);
    await expect(paper).toContainText(longCustomer.name);
    await expect(paper.locator('img[alt=""]')).toBeVisible();
    await expect(paper.getByRole('img', { name: 'QR Platba' })).toHaveCount(0);

    await page.emulateMedia({ media: 'print' });
    await expect(detailPage.download(page)).toBeHidden();
    await expectOneA4Page(page);
  });

  test(`a long reason and number without spaces stay inside the credit note: ${template}`, async ({ page }) => {
    await creditTheLargest(page, template, 'j'.repeat(300));

    const paper: Locator = page.getByRole('article', { name: /^Dobropis/ });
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

for (const { name, dic, items, part } of [
  { name: 'of a non-payer', dic: undefined, items: [{ description: 'Web', quantity: '2', price: '500' }] },
  {
    name: 'of a part',
    dic: 'CZ90000005',
    items: [{ description: 'Web', quantity: '1', price: '10000', vatRate: '21' as const }],
    part: '500',
  },
  {
    name: 'under the reverse charge only',
    dic: 'CZ90000005',
    items: [{ description: 'Montáž', quantity: '4', price: '500', vatRate: 'reverseCharge' as const }],
  },
]) {
  test(`a credit note ${name} prints as one A4 page`, async ({ page }) => {
    await page.goto('./');
    await saveSupplier(page, dic ? { dic } : {});
    await fillNewInvoice(page, items, dic ? { dic } : {});
    await saveInvoice(page);
    await creditPage.start(page).click();
    if (part !== undefined) {
      await creditPage.more(page).click();
      await creditPage.part(page).click();
      await creditPage.amount(page).fill(part);
    }
    await creditPage.issue(page).click();

    await expect(detailPage.creditPaper(page, 'D2026-001')).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    await expectOneA4Page(page);
  });
}

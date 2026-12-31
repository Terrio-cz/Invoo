import type { Locator } from '@playwright/test';
import { restoreBackup } from './forms';
import { listPage } from './listPage';
import { manyInvoices } from './manyInvoices';
import { expect, test } from './test';

// Restored invoices of 999 999 999,99 Kč each, due 16. 9. 2026.
function hugeInvoices(count: number) {
  const file = manyInvoices(count, count);
  const data = JSON.parse(file.buffer.toString('utf8')) as { invoices: { items: { unitPriceCents: number }[] }[] };
  for (const invoice of data.invoices) invoice.items[0]!.unitPriceCents = 99_999_999_999;
  return { ...file, buffer: Buffer.from(JSON.stringify(data)) };
}

/** Readable whole: inside the box that holds it and inside the window, nothing cut off or painted over the edge. */
async function expectWhole(amounts: Locator) {
  expect(await amounts.count()).toBeGreaterThan(0);
  for (const amount of await amounts.all()) {
    const spill = await amount.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const holder = element.closest('button, li, h1')!.getBoundingClientRect();
      const right = Math.min(holder.right, document.documentElement.clientWidth);
      return Math.max(
        box.right - right,
        Math.max(holder.left, 0) - box.left,
        element.scrollWidth - element.clientWidth,
      );
    });
    expect(spill, await amount.innerText()).toBeLessThanOrEqual(0.5);
  }
}

for (const [state, now] of [
  ['late', '2026-09-20T10:00:00+02:00'],
  ['waiting', '2026-09-10T10:00:00+02:00'],
] as const) {
  test(`a total in the hundreds of millions is readable whole while ${state}`, async ({ page, context }) => {
    await context.clock.setFixedTime(new Date(now));
    await page.goto('./');
    await restoreBackup(page, hugeInvoices(2));
    await listPage.open(page);
    const board = listPage.board(page);
    await expect(board.getByRole('heading', { level: 1 })).toContainText(/2\s000\s000\s000\sKč/);

    for (const width of [320, 375, 800, 1100, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await test.step(`${width} px`, async () => {
        await expectWhole(board.locator('h1 .money'));
        await expectWhole(board.locator('li .money'));
        await expectWhole(page.getByRole('group', { name: 'Filtr podle stavu' }).locator('.money'));
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      });
    }
  });
}

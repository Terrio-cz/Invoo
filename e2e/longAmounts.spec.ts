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
    const spill = () =>
      amount.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const holder = element.closest('button, li, h1')!.getBoundingClientRect();
        const right = Math.min(holder.right, document.documentElement.clientWidth);
        return Math.max(
          box.right - right,
          Math.max(holder.left, 0) - box.left,
          element.scrollWidth - element.clientWidth,
        );
      });
    // A flight slides to its place after the page is resized, so the reading is taken until it has arrived.
    await expect.poll(spill, await amount.innerText()).toBeLessThanOrEqual(0.5);
  }
}

for (const [state, now] of [
  ['late', '2026-09-20T10:00:00+02:00'],
  ['waiting', '2026-09-10T10:00:00+02:00'],
] as const) {
  test(`a total in the hundreds of millions is readable whole while ${state}`, async ({ page, context }) => {
    await context.clock.setFixedTime(new Date(now));
    await page.goto('./');
    // The filters, which this reads too, come with the fifth invoice.
    await restoreBackup(page, hugeInvoices(5));
    await listPage.open(page);
    const board = listPage.board(page);
    await expect(board.getByRole('heading', { level: 1 })).toContainText(/5\s000\s000\s000\sKč/);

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

test('the label, count and sum of every filter stand apart with 2 000 invoices', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, manyInvoices(2000, 1000));
  await listPage.open(page);
  const filters = page.getByRole('group', { name: 'Filtr podle stavu' });

  for (const width of [320, 360, 481, 768, 1081, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    // The pixels by which a text leaves its filter or lies over a neighbour.
    const clashes = await filters.getByRole('button').evaluateAll((buttons) =>
      buttons.flatMap((button) => {
        const parts = [...button.querySelectorAll('span')].map((part) => ({
          text: part.textContent,
          box: part.getBoundingClientRect(),
          cut: part.scrollWidth - part.clientWidth,
        }));
        const outer = button.getBoundingClientRect();
        return parts.flatMap(({ text, box, cut }, i) => {
          const outside = box.left < outer.left - 0.5 || box.right > outer.right + 0.5;
          const over = parts
            .slice(i + 1)
            .filter(
              (other) =>
                Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left) > 0.5 &&
                Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top) > 0.5,
            );
          // An inline box has no client width, so only the boxes of the grid are asked about cut text.
          return outside || cut > 0 || over.length > 0 ? [text] : [];
        });
      }),
    );
    expect(clashes, `${width} px`).toEqual([]);
  }
});

import type { Page } from '@playwright/test';
import { restoreBackup } from './forms';
import { largestBackup } from './largestBackup';
import { reportsPage } from './reportsPage';
import { expect, test } from './test';

for (const width of [320, 760, 1280]) {
  test(`a month of a billion is readable at ${width} px and says how it stands`, async ({ page }) => {
    const file = largestBackup('invoo');
    const data = JSON.parse(file.buffer.toString('utf8')) as {
      invoices: { customer: { name: string }; items: object[] }[];
    };
    const invoice = data.invoices[0]!;
    invoice.customer.name = 'N'.repeat(200);
    invoice.items = [{ ...invoice.items[0], quantity: '1', unitPriceCents: 99_999_999_999, vatRate: 0 }];
    await page.goto('./');
    await restoreBackup(page, { ...file, buffer: Buffer.from(JSON.stringify(data)) });
    await reportsPage.open(page);
    await page.setViewportSize({ width, height: 800 });

    const months = page.getByRole('list', { name: 'Fakturováno za posledních 12 měsíců' }).getByRole('listitem');
    await expect(months).toHaveCount(12);
    // The clock stands in September 2026, the month of the invoice, which is not due yet.
    const last = months.last();
    await expect(last).toContainText(/Čeká na platbu: 1\s000\s000\s000\sKč/);
    const sum = last.getByText(/^1\s000\s000\s000\sKč$/);
    await sum.scrollIntoViewIfNeeded();
    await expect(sum).toBeInViewport({ ratio: 1 });
    await expect(sum).toHaveCSS('opacity', '1');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

/** The largest backup's invoice twice, each a paid one over a million: one in the first month of the chart, one in the last. */
async function twoMillions(page: Page) {
  const file = largestBackup('invoo', { paidAt: '2026-09-01' });
  const data = JSON.parse(file.buffer.toString('utf8')) as {
    invoices: { customer: { name: string }; items: object[] }[];
  };
  const invoice = data.invoices[0]!;
  const items = [{ ...invoice.items[0], quantity: '1', unitPriceCents: 105_811_900, vatRate: 0 }];
  const invoices = ['2025-10-05', '2026-09-02'].map((issueDate, i) => ({
    ...invoice,
    id: issueDate,
    number: `2026-${i + 1}`,
    issueDate,
    customer: {
      ...invoice.customer,
      ico: '',
      name: `Mezinárodní sdružení přátel dlouhých názvů ${'x'.repeat(40 + i)}`,
    },
    items,
  }));
  await page.goto('./');
  await restoreBackup(page, { ...file, buffer: Buffer.from(JSON.stringify({ ...data, invoices })) });
  await reportsPage.open(page);
}

test('a million widens neither its column nor the sheet', async ({ page }) => {
  await twoMillions(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  // The year's sheet is loaded with its page.
  await expect(page.locator('.months__bar')).toHaveCount(12);
  const widths = await page
    .locator('.months__bar')
    .evaluateAll((bars) => bars.map((bar) => bar.parentElement!.getBoundingClientRect().width));
  expect(widths).toHaveLength(12);
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);
  const sheet = (await page.getByRole('region', { name: 'Rok 2026' }).boundingBox())!;
  const months = page.getByRole('list', { name: 'Fakturováno za posledních 12 měsíců' }).getByRole('listitem');
  for (const month of [months.first(), months.last()]) {
    const label = (await month.getByText(/^1\s058\s119\sKč$/).boundingBox())!;
    expect(label.x).toBeGreaterThanOrEqual(sheet.x);
    expect(label.x + label.width).toBeLessThanOrEqual(sheet.x + sheet.width);
  }
});

test('the payment table needs no sideways scroll on a phone and stays a table', async ({ page }) => {
  await twoMillions(page);
  await page.setViewportSize({ width: 360, height: 800 });
  const region = page.getByRole('region', { name: 'Platby podle odběratelů' });
  await expect(region.getByRole('row')).toHaveCount(3);
  await expect(region.getByRole('columnheader')).toHaveCount(4);
  expect(await region.evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0);
});

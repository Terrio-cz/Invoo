import { restoreBackup } from './forms';
import { largestBackup } from './largestBackup';
import { listPage } from './listPage';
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
    await listPage.open(page);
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

import type { Page } from '@playwright/test';
import { blobTypes, recordBlobTypes } from './blobTypes';
import { restoreBackup } from './forms';
import { largestBackup } from './largestBackup';
import { expectOneA4Page, pdfPageTexts } from './pdf';
import { expect, test } from './test';

test('the income summary prints alone on one page and downloads as CSV', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, largestBackup('invoo', { paidAt: '2026-03-10' }));
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();

  const panel = page.locator('.income-summary');
  await panel.getByText('Příjmy pro daňové přiznání').click();
  await expect(panel.getByLabel('Rok')).toHaveValue('2026');
  // 15 items, 2 × 1 000 Kč each, without VAT; 60 % of 30 000 is 18 000 and 40 % is 12 000.
  await expect(panel.getByRole('definition')).toHaveText([/^30\s000,00\sKč$/, /^18\s000,00/, /^12\s000,00/]);
  await panel.getByLabel('Sazba paušálu').selectOption('40');
  await expect(panel.getByRole('definition')).toHaveText([/^30\s000,00/, /^12\s000,00/, /^18\s000,00/]);

  const title = await page.title();
  await page.evaluate(() => {
    window.print = () => {};
  });
  const print = panel.getByRole('button', { name: 'Vytisknout nebo uložit PDF' });
  const list = page.getByRole('region', { name: 'Seznam faktur' });
  await print.click();
  await page.emulateMedia({ media: 'print' });
  await expect(panel.getByRole('heading', { name: 'Příjmy přijaté v roce 2026' })).toBeVisible();
  for (const hidden of [
    '.page__head',
    '.stats',
    '.accountant-export',
    '.list-main',
    '.stats-panel',
    '.income-summary__controls',
    '.income-summary__actions',
  ]) {
    await expect(page.locator(hidden)).toBeHidden();
  }
  await expect(page).toHaveTitle('Přehled příjmů 2026');

  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page).toHaveTitle(title);
  await expect(list).toBeVisible();
  await expect(panel).toBeHidden();

  await page.emulateMedia({ media: null });
  await print.click();
  await expectOneA4Page(page);

  await recordBlobTypes(page);
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Stáhnout přehled CSV' }).click();
  expect((await download).suggestedFilename()).toBe('invoo-prijmy-2026.csv');
  expect(await blobTypes(page)).toEqual(['text/csv;charset=utf-8']);
});

/** The largest backup's invoice repeated, one item each, paid on one day. */
function manyPaid(count: number, customerName: string) {
  const file = largestBackup('invoo', { paidAt: '2026-03-10', customer: { name: customerName, street: 'Zkušební 1' } });
  const data = JSON.parse(file.buffer.toString('utf8')) as { invoices: { items: unknown[] }[] };
  const invoice = data.invoices[0]!;
  const invoices = Array.from({ length: count }, (_, i) => {
    const number = `2026-${String(i + 1).padStart(4, '0')}`;
    return { ...invoice, id: number, number, items: invoice.items.slice(0, 1) };
  });
  return { ...file, buffer: Buffer.from(JSON.stringify({ ...data, invoices })) };
}

async function openList(page: Page, count: number, customerName = 'Odběratel Test a.s.') {
  await page.goto('./');
  await restoreBackup(page, manyPaid(count, customerName));
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
  return page.locator('.income-summary');
}

test('the closed panel renders no report and keeps the chosen year and rate', async ({ page }) => {
  const panel = await openList(page, 1);
  const summary = panel.locator('summary');
  await expect(panel.locator('.income-report')).toHaveCount(0);
  await summary.press('Enter');
  await panel.getByLabel('Rok').selectOption('2025');
  await panel.getByLabel('Sazba paušálu').selectOption('40');
  await summary.press('Enter');
  await expect(panel.locator('.income-report')).toHaveCount(0);
  await summary.click();
  await expect(panel.getByRole('heading', { name: 'Příjmy přijaté v roce 2025' })).toBeVisible();
  await expect(panel.getByLabel('Sazba paušálu')).toHaveValue('40');
});

test('a phone shows every amount without sideways scrolling', async ({ page }) => {
  const name = 'Smyšlené sdružení pro zkoušení velmi dlouhých názvů odběratelů a jejich poboček v krajích, spolek';
  const panel = await openList(page, 2, name);
  // Narrowed only now: the helpers use the desktop navigation.
  await page.setViewportSize({ width: 375, height: 800 });
  await panel.locator('summary').click();
  const amounts = panel.getByRole('cell', { name: /Kč$/ });
  await expect(amounts).toHaveCount(2);
  const box = (await panel.boundingBox())!;
  for (const amount of await amounts.all()) {
    const cell = (await amount.boundingBox())!;
    expect(cell.x + cell.width).toBeLessThanOrEqual(box.x + box.width);
  }
  const customer = (await panel.getByRole('cell', { name }).first().boundingBox())!;
  expect(customer.width).toBeGreaterThan(box.width * 0.75);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('a long printed summary repeats the table header on every page of the table', async ({ page }) => {
  const panel = await openList(page, 100);
  await panel.locator('summary').click();
  await page.evaluate(() => {
    window.print = () => {};
  });
  await panel.getByRole('button', { name: 'Vytisknout nebo uložit PDF' }).click();
  const tablePages = (await pdfPageTexts(page)).filter((text) => /2026-\d{4}/.test(text));
  expect(tablePages.length).toBeGreaterThanOrEqual(3);
  expect(tablePages.filter((text) => !/FakturaVystavenoOdběratel/i.test(text))).toEqual([]);
});

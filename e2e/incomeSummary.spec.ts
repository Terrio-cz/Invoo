import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { fixtureCredit, fixtureInvoice, fixtureItem } from '../src/test/invoiceFixture';
import { blobTypes, recordBlobTypes } from './blobTypes';
import { backupOf } from './creditData';
import { restoreBackup } from './forms';
import { largestBackup } from './largestBackup';
import { expectOneA4Page, pdfPages } from './pdf';
import { reportsPage } from './reportsPage';
import { expect, test } from './test';

test('the income summary prints alone on one page and downloads as CSV', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, largestBackup('invoo', { paidAt: '2026-03-10' }));
  await reportsPage.open(page);

  const panel = page.locator('.income-summary');
  await panel.getByText('Příjmy pro daňové přiznání').click();
  await expect(panel.getByLabel('Rok')).toHaveValue('2026');
  // 15 items, 2 × 1 000 Kč each, without VAT; 60 % of 30 000 is 18 000 and 40 % is 12 000.
  await expect(panel.locator('.income-report').getByRole('definition')).toHaveText([
    /^30\s000,00\sKč$/,
    /^18\s000,00/,
    /^12\s000,00/,
  ]);
  await panel.getByLabel('Sazba paušálu').selectOption('40');
  await expect(panel.locator('.income-report').getByRole('definition')).toHaveText([
    /^30\s000,00/,
    /^12\s000,00/,
    /^18\s000,00/,
  ]);

  const title = await page.title();
  await page.evaluate(() => {
    window.print = () => {};
  });
  const print = panel.getByRole('button', { name: 'Vytisknout nebo uložit PDF' });
  const beside = [
    '.reports-page__head',
    '.accountant-export',
    '.stats-panel',
    '.income-summary__controls',
    '.income-summary__actions',
    '.tax-return',
  ];
  // Seen on the screen first: an element that does not exist would pass as hidden on paper.
  for (const shown of beside) await expect(page.locator(shown)).toBeVisible();
  const onPaper = page.getByText('Vytisknout si můžeš Příjmy pro daňové přiznání a DPH za měsíc nebo čtvrtletí.');
  await expect(onPaper).toBeHidden();
  await print.click();
  await page.emulateMedia({ media: 'print' });
  await expect(panel.getByRole('heading', { name: 'Příjmy přijaté v roce 2026' })).toBeVisible();
  for (const hidden of beside) await expect(page.locator(hidden)).toBeHidden();
  await expect(onPaper).toBeHidden();
  await expect(page).toHaveTitle('Přehled příjmů 2026');

  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page).toHaveTitle(title);
  await expect(reportsPage.heading(page)).toBeVisible();
  await expect(panel).toBeHidden();
  // With no panel being printed the sheet says how to get one.
  await expect(onPaper).toBeVisible();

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
function manyPaid(count: number, customerName: string, firstNumber?: string) {
  const file = largestBackup('invoo', { paidAt: '2026-03-10', customer: { name: customerName, street: 'Zkušební 1' } });
  const data = JSON.parse(file.buffer.toString('utf8')) as { invoices: { items: unknown[] }[] };
  const invoice = data.invoices[0]!;
  const invoices = Array.from({ length: count }, (_, i) => {
    const id = `2026-${String(i + 1).padStart(4, '0')}`;
    return { ...invoice, id, number: (i === 0 && firstNumber) || id, items: invoice.items.slice(0, 1) };
  });
  return { ...file, buffer: Buffer.from(JSON.stringify({ ...data, invoices })) };
}

async function openList(page: Page, count: number, customerName = 'Odběratel Test a.s.', firstNumber?: string) {
  await page.goto('./');
  await restoreBackup(page, manyPaid(count, customerName, firstNumber));
  await reportsPage.open(page);
  return page.locator('.income-summary');
}

test('the closed panel renders no report and keeps the chosen year and rate', async ({ page }) => {
  const panel = await openList(page, 1);
  const summary = panel.locator('> summary');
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

test('the panel of a page open over 30 June takes the new day when it is opened', async ({ page, context }) => {
  await context.clock.setFixedTime(new Date('2026-06-30T10:00:00+02:00'));
  const panel = await openList(page, 1);
  // The panel comes with the old day: its code arriving later would render the page with the new one.
  await expect(panel.locator('> summary')).toBeVisible();
  // Nothing renders the page in between: the panel takes the day itself.
  await context.clock.setFixedTime(new Date('2026-07-01T10:00:00+02:00'));
  await panel.locator('> summary').click();
  await expect(panel.getByLabel('Rok')).toHaveValue('2026');
  await expect(panel.locator('.income-report')).toContainText('Stav k 01. 07. 2026');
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
  const tablePages = (await pdfPages(page)).map(({ text }) => text).filter((text) => /2026-\d{4}/.test(text));
  expect(tablePages.length).toBeGreaterThanOrEqual(3);
  expect(tablePages.filter((text) => !/FakturaVystavenoOdběratel/i.test(text))).toEqual([]);
});

for (const width of [375, 521, 760, 761]) {
  test(`every amount lies inside the panel at ${width} px next to a long invoice number`, async ({ page }) => {
    const panel = await openList(page, 2, 'Odběratel Test a.s.', 'X'.repeat(90));
    await page.setViewportSize({ width, height: 800 });
    await panel.locator('summary').click();
    const amounts = panel.getByRole('cell', { name: /Kč$/ });
    await expect(amounts).toHaveCount(2);
    const table = (await panel.getByRole('region', { name: 'Započtené faktury' }).boundingBox())!;
    for (const amount of await amounts.all()) {
      const cell = (await amount.boundingBox())!;
      expect(cell.x + cell.width).toBeLessThanOrEqual(table.x + table.width);
    }
    // One line of 14 px text: an ordinary number is not broken.
    expect((await panel.getByRole('link', { name: '2026-0002' }).boundingBox())!.height).toBeLessThan(30);
  });
}

test('a printed invoice number of 300 characters neither loses the amount nor shrinks the page', async ({ page }) => {
  const panel = await openList(page, 2, 'Odběratel Test a.s.', 'X'.repeat(300));
  await panel.locator('summary').click();
  await page.evaluate(() => {
    window.print = () => {};
  });
  await panel.getByRole('button', { name: 'Vytisknout nebo uložit PDF' }).click();
  const pages = await pdfPages(page);
  // Two rows of 2 000 Kč; the figures above them say 4 000, 2 400 and 1 600.
  expect(
    pages
      .map(({ text }) => text)
      .join('')
      .match(/2000,00Kč/g),
  ).toHaveLength(2);
  expect(pages[0]!.pointsPerPx).toBeCloseTo(0.75, 3);
});

test('a long customer name in the statistics does not scroll the page sideways', async ({ page }) => {
  await openList(page, 1, 'N'.repeat(200));
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(page.getByRole('heading', { name: 'Největší odběratelé' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

for (const width of [320, 360]) {
  test(`the two dates of a row do not overlap at ${width} px`, async ({ page }) => {
    const panel = await openList(page, 1);
    await page.setViewportSize({ width, height: 800 });
    await panel.locator('summary').click();
    const paid = panel.getByRole('cell', { name: /10\.\s03\.\s2026/ });
    const issued = panel.getByRole('cell', { name: /02\.\s09\.\s2026/ });
    const a = (await paid.boundingBox())!;
    const b = (await issued.boundingBox())!;
    const shared = Math.min(
      Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
      Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
    );
    expect(shared).toBeLessThanOrEqual(0);
    // Text wider than its cell would be painted over the neighbour without moving the box.
    expect(await paid.evaluate((cell) => cell.scrollWidth - cell.clientWidth)).toBeLessThanOrEqual(0);
    expect(await issued.evaluate((cell) => cell.scrollWidth - cell.clientWidth)).toBeLessThanOrEqual(0);
    const table = (await panel.getByRole('region', { name: 'Započtené faktury' }).boundingBox())!;
    const amount = (await panel.getByRole('cell', { name: /Kč$/ }).boundingBox())!;
    expect(amount.x + amount.width).toBeLessThanOrEqual(table.x + table.width);
  });
}

test('the prefilled tax return asks for the region, downloads and keeps nothing of it', async ({ page, baseURL }) => {
  await page.goto('./');
  await restoreBackup(page, largestBackup('invoo', { paidAt: '2025-03-10' }));
  await reportsPage.open(page);
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  const downloads: string[] = [];
  page.on('download', (download) => downloads.push(download.suggestedFilename()));

  const panel = page.locator('.income-summary');
  await panel.locator('> summary').click();
  await panel.getByLabel('Rok').selectOption('2025');
  const box = panel.locator('.tax-return');
  const region = box.getByLabel('Kraj trvalého pobytu');
  const button = box.getByRole('button', { name: 'Stáhnout soubor pro přiznání' });
  await button.click();
  await expect(box.getByRole('alert')).toHaveText(
    'Vyber kraj, podle něj se pozná tvůj finanční úřad. Nemáš v Česku trvalý pobyt? Vyber kraj, kde se převážně zdržuješ.',
  );
  await expect(region).toBeFocused();
  expect(downloads).toEqual([]);

  await region.selectOption({ label: 'Jihomoravský kraj' });
  await expect(box.getByRole('alert')).toHaveCount(0);
  await recordBlobTypes(page);
  const download = page.waitForEvent('download');
  await button.click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('invoo-priznani-2025.xml');
  expect(await blobTypes(page)).toEqual(['application/xml;charset=utf-8']);
  const xml = await readFile(await file.path(), 'utf8');
  for (const part of ['c_ufo_cil="461"', 'kc_prij7="30000"', 'kc_vyd7="18000"', 'kc_hosp_rozd="12000"']) {
    expect(xml).toContain(part);
  }

  const origin = new URL(baseURL!).origin;
  expect(requests.filter((url) => !/^(blob|data):/.test(url) && new URL(url).origin !== origin)).toEqual([]);
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  expect(stored).not.toMatch(/Jihomoravský|461/);

  await page.setViewportSize({ width: 375, height: 800 });
  await box.getByText('Platí pro tebe něco z tohohle?').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  for (const control of [region, button, box.locator('summary'), box.getByRole('link')]) {
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
});

test('the prefilled tax return takes a credit note off the income', async ({ page }) => {
  const original = fixtureInvoice({
    supplier: { ...fixtureInvoice().supplier, vatPayer: true },
    items: [fixtureItem('Vývoj webu', '1', 1_000_000, 21)],
    paid: true,
    paidAt: '2025-03-10',
  });
  const credit = fixtureCredit(original, {
    items: [fixtureItem('Sleva', '1', 50_040, 21)],
    paid: true,
    paidAt: '2025-04-10',
  });
  await page.goto('./');
  await restoreBackup(page, backupOf([original, credit]));
  await reportsPage.open(page);

  const panel = page.locator('.income-summary');
  await panel.locator('> summary').click();
  await panel.getByLabel('Rok').selectOption('2025');
  // 10 000,00 - 500,40 without VAT is 9 499,60; 60 % of it is 5 699,76.
  await expect(panel.locator('.income-report').getByRole('definition')).toHaveText([
    /^9\s499,60\sKč$/,
    /^5\s699,76/,
    /^3\s799,84/,
  ]);
  const box = panel.locator('.tax-return');
  await expect(box.getByRole('definition')).toHaveText([/^9\s500\sKč$/, /^5\s700\sKč$/, /^3\s800\sKč$/]);
  await box.getByLabel('Kraj trvalého pobytu').selectOption({ label: 'Jihomoravský kraj' });
  const download = page.waitForEvent('download');
  await box.getByRole('button', { name: 'Stáhnout soubor pro přiznání' }).click();
  const xml = await readFile(await (await download).path(), 'utf8');
  for (const part of ['kc_prij7="9500"', 'kc_vyd7="5700"', 'kc_hosp_rozd="3800"']) expect(xml).toContain(part);
});

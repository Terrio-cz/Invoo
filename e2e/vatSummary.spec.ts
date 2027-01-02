import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { blobTypes, recordBlobTypes } from './blobTypes';
import { emptyAppData } from '../src/storage/appData';
import { DATA_KEY } from '../src/storage/appDataStorage';
import { fixtureInvoice, fixtureItem, fixtureProfile } from '../src/test/invoiceFixture';
import { restoreBackup } from './forms';
import { largestBackup } from './largestBackup';
import { expectOneA4Page, pdfPages } from './pdf';
import { expect, test } from './test';

// The clock stands at 2. 9. 2026, so the panel opens on August, while the invoices are of September.

async function openList(page: Page, file = largestBackup('invoo', { reverseCharge: true })) {
  await page.goto('./');
  await restoreBackup(page, file);
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
  return page.locator('.vat-summary');
}

async function open(panel: Locator) {
  await panel.getByText('DPH za měsíc nebo čtvrtletí').click();
  return panel.getByRole('region', { name: 'Součty podle sazeb' }).getByRole('row');
}

// 15 items of 2 000 Kč taking turns: four at each rate and three under the reverse charge.
const RATE_ROWS = [
  /Sazba.*Základ.*DPH/,
  /Sazba 21\s%.*8\s000,00\sKč.*1\s680,00\sKč/,
  /Sazba 12\s%.*8\s000,00\sKč.*960,00\sKč/,
  /Sazba 0\s%.*8\s000,00\sKč.*0,00\sKč/,
  /Přenesená.*6\s000,00\sKč.*–/,
  /Celkem.*30\s000,00\sKč.*2\s640,00\sKč/,
];

test('a payer reads the sums of a month and of a quarter and downloads them', async ({ page }) => {
  const panel = await openList(page);
  const rows = await open(panel);
  const period = panel.getByLabel('Období');
  await expect(period.locator('option:checked')).toHaveText('srpen 2026');
  await expect(panel.getByText('Za srpen 2026 se nepočítá žádná faktura.')).toBeVisible();
  await period.selectOption({ label: 'září 2026' });
  await expect(rows).toHaveText(RATE_ROWS);

  const quarterly = panel.getByRole('button', { name: 'Čtvrtletně' });
  await quarterly.press('Enter');
  await expect(quarterly).toBeFocused();
  await expect(quarterly).toHaveAttribute('aria-pressed', 'true');
  await expect(period.locator('option:checked')).toHaveText('2. čtvrtletí 2026');
  await period.selectOption({ label: '3. čtvrtletí 2026' });
  await expect(rows).toHaveText(RATE_ROWS);
  await expect(panel.getByRole('status')).toHaveText(/3\. čtvrtletí 2026: 1 faktura, DPH 2\s640,00\sKč/);

  await recordBlobTypes(page);
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Stáhnout přehled CSV' }).click();
  expect((await download).suggestedFilename()).toBe('invoo-dph-2026-Q3.csv');
  expect(await blobTypes(page)).toEqual(['text/csv;charset=utf-8']);
});

test('each summary prints alone, whichever was printed before without an afterprint', async ({ page }) => {
  const panel = await openList(page, largestBackup('invoo', { reverseCharge: true, paidAt: '2026-03-10' }));
  await open(panel);
  await panel.getByLabel('Období').selectOption({ label: 'září 2026' });
  const income = page.locator('.income-summary');
  await income.getByText('Příjmy pro daňové přiznání').click();
  await page.evaluate(() => {
    window.print = () => {};
  });
  const print = async (of: Locator, shown: Locator, hidden: Locator) => {
    await page.emulateMedia({ media: null });
    await of.getByRole('button', { name: 'Vytisknout nebo uložit PDF' }).click();
    await page.emulateMedia({ media: 'print' });
    await expect(shown).toBeVisible();
    await expect(hidden).toBeHidden();
  };

  const beside = [
    '.board',
    '.accountant-export',
    '.list-main',
    '.stats-panel',
    '.vat-summary__controls',
    '.vat-summary__actions',
  ];
  // Each is there to be hidden: a selector that matches nothing would pass for hidden.
  for (const selector of beside) await expect(page.locator(selector)).toBeVisible();
  await print(panel, panel, income);
  for (const selector of beside) await expect(page.locator(selector)).toBeHidden();
  await expect(page).toHaveTitle('DPH září 2026');

  // No PDF before this: making one ends in `afterprint`, and the income panel must win over a mark left behind.
  await expect(panel).toHaveAttribute('data-printing', '');
  await print(income, income, panel);
  await print(panel, panel, income);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(panel).toBeHidden();
  await expect(page.getByRole('region', { name: 'Seznam faktur' })).toBeVisible();

  // The other order, from a page without any mark.
  await print(income, income, panel);
  await print(panel, panel, income);
  await expectOneA4Page(page);
});

test('an untouched period moves on with the day, a chosen one stays', async ({ page, context }) => {
  const panel = await openList(page);
  await open(panel);
  const chosen = panel.getByLabel('Období').locator('option:checked');
  await expect(chosen).toHaveText('srpen 2026');
  // The list page takes the new day when its view changes.
  const filters = page.getByRole('group', { name: 'Filtr podle stavu' }).getByRole('button');
  await context.clock.setFixedTime(new Date('2026-10-02T10:00:00+02:00'));
  await filters.nth(1).click();
  await expect(chosen).toHaveText('září 2026');
  await panel.getByLabel('Období').selectOption({ label: 'říjen 2026' });
  await context.clock.setFixedTime(new Date('2026-12-02T10:00:00+01:00'));
  await filters.nth(0).click();
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText('DPH z vystavených faktur za říjen 2026');
  await expect(chosen).toHaveText('říjen 2026');
});

test('the first press of the quarter switch on a page open over a quarter end', async ({ page, context }) => {
  await context.clock.setFixedTime(new Date('2026-09-30T10:00:00+02:00'));
  const panel = await openList(page);
  await open(panel);
  const chosen = panel.getByLabel('Období').locator('option:checked');
  await expect(chosen).toHaveText('srpen 2026');
  // Nothing renders the list page in between: the panel takes the day itself.
  await context.clock.setFixedTime(new Date('2026-10-01T10:00:00+02:00'));
  await panel.getByRole('button', { name: 'Čtvrtletně' }).click();
  await expect(chosen).toHaveText('3. čtvrtletí 2026');
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText('DPH z vystavených faktur za 3. čtvrtletí 2026');
});

test('the rounding of an imported invoice is in no base on the screen and in the CSV', async ({ page }) => {
  const file = largestBackup('invoo', { reverseCharge: true });
  const data = JSON.parse(file.buffer.toString('utf8')) as { invoices: { items: object[] }[] };
  // As the import writes them: 1 000,00 at 21 % with 210,00 of VAT, and 0,48 off to match the original total.
  data.invoices[0]!.items = [
    { id: 'souhrn', description: 'Vývoj webu', quantity: '1', unit: 'ks', unitPriceCents: 100_000, vatRate: 21 },
    { id: 'zaokrouhleni', description: 'Zaokrouhlení', quantity: '1', unit: '', unitPriceCents: -48, vatRate: 0 },
  ];
  const panel = await openList(page, { ...file, buffer: Buffer.from(JSON.stringify(data)) });
  const rows = await open(panel);
  await panel.getByLabel('Období').selectOption({ label: 'září 2026' });
  await expect(rows).toHaveText([
    /Sazba.*Základ.*DPH/,
    /Sazba 21\s%.*1\s000,00\sKč.*210,00\sKč/,
    /Celkem.*1\s000,00\sKč.*210,00\sKč/,
  ]);
  await expect(
    panel.getByText(/^Zaokrouhlení z Fakturoidu \(-0,48\sKč\) není plnění, do základu ho nepočítáme\.$/),
  ).toBeVisible();
  await expect(panel.getByRole('region', { name: 'Započtené faktury' }).getByRole('cell', { name: /Kč$/ })).toHaveText([
    /^1\s000,00\sKč$/,
    /^210,00\sKč$/,
  ]);

  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Stáhnout přehled CSV' }).click();
  const csv = await readFile(await (await download).path(), 'utf8');
  expect(csv).toContain(';1000;210;;;;;1000;210;"-0,48";;;;Faktura;\r\n');
  expect(csv).toContain('\r\nSazba 21 %;1000;210\r\nCelkem;1000;210\r\n"Zaokrouhlení z Fakturoidu (-0,48');
});

/**
 * The largest backup's invoice with one item: an ordinary one and, each with a 300-character number, one counted, one
 * without a DUZP and one of another IČO.
 */
function longNames() {
  const file = largestBackup('invoo', { reverseCharge: true });
  const data = JSON.parse(file.buffer.toString('utf8')) as {
    invoices: { items: unknown[]; customer: object; supplier: { party: object } }[];
  };
  const invoice = data.invoices[0]!;
  const items = invoice.items.slice(0, 1);
  const long = (letter: string) => ({
    ...invoice,
    id: letter,
    number: letter.repeat(300),
    customer: { ...invoice.customer, name: 'N'.repeat(300) },
    items,
  });
  // The newest invoice gives the own IČO; with one issue date that is the highest number, so the one of another
  // supplier sorts below it.
  const invoices = [
    { ...invoice, id: '2026-09-002', number: '2026-09-002', items },
    long('X'),
    { ...long('B'), taxableSupplyDate: '' },
    { ...long('A'), supplier: { ...invoice.supplier, party: { ...invoice.supplier.party, ico: '00001121' } } },
  ];
  return { ...file, buffer: Buffer.from(JSON.stringify({ ...data, invoices })) };
}

/** A header broken into letters makes its cells several lines tall. */
async function expectOneLineHeader(region: Locator) {
  const headers = region.getByRole('columnheader');
  // A hidden table has none, and a loop over nothing would pass.
  await expect(headers).not.toHaveCount(0);
  for (const header of await headers.all()) {
    expect((await header.boundingBox())!.height).toBeLessThan(45);
  }
}

for (const width of [320, 360, 521, 760, 761, 1280]) {
  test(`every amount is readable at ${width} px next to a long number and name`, async ({ page }) => {
    const panel = await openList(page, longNames());
    // Narrowed only now: the helpers use the desktop navigation.
    await page.setViewportSize({ width, height: 800 });
    await open(panel);
    await panel.getByLabel('Období').selectOption({ label: 'září 2026' });
    for (const [name, amounts] of [
      ['Součty podle sazeb', 4],
      ['Započtené faktury', 4],
      ['Faktury bez DUZP (nezapočteno)', 2],
      ['Faktury s jiným IČO dodavatele (nezapočteno)', 2],
    ] as const) {
      const region = panel.getByRole('region', { name });
      const box = (await region.boundingBox())!;
      for (const amount of await region.getByRole('cell', { name: /Kč$/ }).all()) {
        const cell = (await amount.boundingBox())!;
        expect(cell.x).toBeGreaterThanOrEqual(box.x);
        expect(cell.x + cell.width).toBeLessThanOrEqual(box.x + box.width);
      }
      await expect(region.getByRole('cell', { name: /Kč$/ })).toHaveCount(amounts);
      // Up to 760 px the header is only read out.
      if (width > 760) await expectOneLineHeader(region);
    }
    // One line of 14 px text: an ordinary number is not broken.
    expect((await panel.getByRole('link', { name: '2026-09-002' }).boundingBox())!.height).toBeLessThan(30);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('a printed invoice number of 300 characters neither loses an amount nor shrinks the page', async ({ page }) => {
  const panel = await openList(page, longNames());
  await open(panel);
  await panel.getByLabel('Období').selectOption({ label: 'září 2026' });
  await page.evaluate(() => {
    window.print = () => {};
  });
  await panel.getByRole('button', { name: 'Vytisknout nebo uložit PDF' }).click();

  // Before the PDF: making it ends in `afterprint`, which takes the panel off the paper again. The printable width of
  // A4 with the margins of the print CSS (186 mm).
  await page.setViewportSize({ width: 703, height: 1047 });
  await page.emulateMedia({ media: 'print' });
  const regions = panel.getByRole('region');
  await expect(regions).toHaveCount(4);
  for (const region of await regions.all()) await expectOneLineHeader(region);

  const pages = await pdfPages(page);
  const text = pages.map((p) => p.text).join('');
  // Four invoices of 2 000,00 with 420,00 VAT each, two of them left out and summed below their tables; the rate table
  // and its total say 4 000,00 and 840,00.
  expect(text.match(/2000,00Kč/g)).toHaveLength(6);
  expect(text.match(/420,00Kč/g)).toHaveLength(6);
  expect(text.match(/4000,00Kč/g)).toHaveLength(2);
  expect(pages[0]!.pointsPerPx).toBeCloseTo(0.75, 3);
});

test('closing the panel keeps the chosen period', async ({ page }) => {
  const panel = await openList(page);
  await open(panel);
  await panel.getByLabel('Období').selectOption({ label: 'září 2026' });
  await panel.locator('summary').click();
  await expect(panel.getByLabel('Období')).toHaveCount(0);
  await open(panel);
  await expect(panel.getByLabel('Období').locator('option:checked')).toHaveText('září 2026');
});

test.describe('when the summary does not load', () => {
  test.use({ serviceWorkers: 'block' });

  test('the open panel says so', async ({ page }) => {
    await page.route('**/assets/VatSummaryBody-*.js', (route) => route.abort());
    const panel = await openList(page);
    await panel.locator('summary').click();
    await expect(panel.getByRole('alert')).toContainText('Přehled se nepodařilo načíst.');
  });
});

test('the turnover gauge over the immediate limit has the colour of being over, not the one of below', async ({
  page,
}) => {
  const colourAt = async (cents: number, state: string) => {
    const data = {
      ...emptyAppData(),
      supplier: fixtureProfile(),
      invoices: [fixtureInvoice({ items: [fixtureItem('Vývoj', '1', cents)] })],
    };
    await page.goto('./');
    await page.evaluate(([key, stored]) => localStorage.setItem(key, stored), [
      DATA_KEY,
      JSON.stringify(data),
    ] as const);
    await page.goto('./#faktury');
    await page.reload();
    const bar = page.locator('.gauge i');
    await expect(bar).toHaveAttribute('data-state', state);
    return bar.evaluate((node) => getComputedStyle(node).backgroundColor);
  };
  const below = await colourAt(100_000_000, 'below');
  const over = await colourAt(210_000_000, 'over');
  const immediate = await colourAt(260_000_000, 'overImmediate');
  expect(immediate).not.toBe(below);
  expect(immediate).toBe(over);
});

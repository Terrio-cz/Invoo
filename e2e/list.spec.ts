import { fillNewInvoice, restoreBackup, saveInvoice, saveSupplier } from './forms';
import { manyInvoices } from './manyInvoices';
import { detailPage } from './detailPage';
import { listPage } from './listPage';
import { pdfPages } from './pdf';
import { expect, test } from './test';

test('search and sorting survive opening an invoice and returning, outside the URL', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  for (const [description, price] of [
    ['Údržba webu', '100'],
    ['Fotografie', '200'],
    ['Údržba serveru', '300'],
    ['Logo', '400'],
    ['Tisk', '500'],
  ] as const) {
    await fillNewInvoice(page, [{ description, quantity: '1', price }]);
    await saveInvoice(page);
    await expect(page.getByRole('article')).toBeVisible();
  }
  await listPage.open(page);
  const numbers = listPage.numbers(page);
  await expect(numbers).toHaveText(['2026-09-005', '2026-09-004', '2026-09-003', '2026-09-002', '2026-09-001']);

  const search = listPage.search(page);
  const sort = listPage.sort(page);
  await search.fill('udrzba');
  await expect(numbers).toHaveText(['2026-09-003', '2026-09-001']);
  await expect(listPage.found(page)).toHaveText('Nalezeno: 2 faktury');
  await sort.selectOption({ label: 'Nejnižší částka' });
  await expect(numbers).toHaveText(['2026-09-001', '2026-09-003']);

  await numbers.first().click();
  await detailPage.allInvoices(page).click();
  await expect(search).toHaveValue('udrzba');
  await expect(sort).toHaveValue('total-asc');
  await expect(numbers).toHaveText(['2026-09-001', '2026-09-003']);
  await expect(page).toHaveURL(/\/#faktury$/);
});

test('every match of a long list is reachable by keyboard and counted in full', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, manyInvoices(250, 150));
  await listPage.open(page);
  const numbers = listPage.numbers(page);
  const search = listPage.search(page);
  const more = listPage.showMore(page);
  await expect(numbers).toHaveCount(100);

  await search.fill('alfa');
  await expect(listPage.found(page)).toHaveText('Nalezeno: 150 faktur');
  await expect(numbers).toHaveCount(100);
  await expect(page.getByText('Zobrazeno prvních 100, celkem 150 faktur')).toBeVisible();
  const first = listPage.rowOf(page, '2026-09-150');
  await expect(first).toHaveAttribute('aria-setsize', '150');
  await expect(first).toHaveAttribute('aria-posinset', '1');

  await more.press('Enter');
  // Highest number first: the 101st of 150 matches is number 50, the last one number 1.
  await expect(numbers.nth(100)).toBeFocused();
  await expect(numbers.nth(100)).toHaveText('2026-09-050');
  await expect(numbers).toHaveCount(150);
  await expect(numbers.last()).toHaveText('2026-09-001');
  await expect(more).toBeHidden();

  await numbers.last().click();
  await detailPage.allInvoices(page).click();
  await expect(numbers).toHaveCount(150);

  await search.fill('');
  await expect(numbers).toHaveCount(100);
});

test('a list left open past midnight shows the new statuses on the next search', async ({ page, context }) => {
  await page.goto('./');
  await restoreBackup(page, manyInvoices(5, 1));
  await listPage.open(page);
  const overdue = listPage.filter(page, /^Po splatnosti/);
  const count = listPage.filterCount(page, /^Po splatnosti/);
  await expect(count).toHaveText('0');

  // The day after the due date of every invoice.
  await context.clock.setFixedTime(new Date('2026-09-17T10:00:00+02:00'));
  await listPage.search(page).fill('alfa');
  await expect(overdue).toBeVisible();
  await expect(count).toHaveText('5');
  const row = listPage.rowOf(page, '2026-09-001');
  await expect(row.getByText('1 den po splatnosti', { exact: true })).toBeVisible();
});

test('focus stays in the list when marking paid removes the row from a status filter', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, manyInvoices(5, 1));
  await listPage.open(page);
  const pending = listPage.filter(page, /^Čekají na platbu/);
  const link = (number: string) => listPage.numberLink(page, number);
  const pay = (number: string) => listPage.markPaid(page, number);
  await pending.click();

  // The next row takes the place; without one it is the last row, and in an empty list the filter.
  await pay('2026-09-002').press('Enter');
  await expect(link('2026-09-001')).toBeFocused();
  await pay('2026-09-001').press('Enter');
  await expect(link('2026-09-003')).toBeFocused();
  await pay('2026-09-003').press('Enter');
  await expect(link('2026-09-004')).toBeFocused();
  await pay('2026-09-004').press('Enter');
  await expect(link('2026-09-005')).toBeFocused();
  await pay('2026-09-005').press('Enter');
  await expect(pending).toBeFocused();
});

test('focus goes to the filter when showing everything removes the empty state', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, manyInvoices(5, 1));
  await listPage.open(page);
  await listPage.filter(page, /^Čekají na platbu/).click();
  await listPage.search(page).fill('zzz');

  await listPage.showAll(page).press('Enter');
  await expect(listPage.filter(page, /^Všechny/)).toBeFocused();
});

test('marking a late card paid keeps the focus on the board', async ({ page, context }) => {
  await context.clock.setFixedTime(new Date('2026-09-17T10:00:00+02:00'));
  await page.goto('./');
  await restoreBackup(page, manyInvoices(2, 1));
  await listPage.open(page);
  const cards = listPage.lateCards(page);
  await expect(cards).toHaveCount(2);

  // "Připomenout" opens the invoice where its reminder is written.
  await cards
    .first()
    .getByRole('link', { name: /^Připomenout fakturu/ })
    .click();
  await expect(page.getByRole('heading', { name: 'Chceš ji poslat jinak?' })).toBeVisible();
  await listPage.open(page);

  // The next late card takes the place; after the last one the heading says how the money stands.
  await cards
    .first()
    .getByRole('button', { name: /^Zaplaceno, faktura/ })
    .press('Enter');
  await expect(cards).toHaveCount(1);
  await expect(cards.getByRole('link', { name: 'Beta Test a.s.' })).toBeFocused();
  await cards.getByRole('button', { name: /^Zaplaceno, faktura/ }).press('Enter');
  const heading = listPage.board(page).getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('Všechno je zaplacené');
  await expect(heading).toBeFocused();
});

test('many invoices due on one day do not cover each other and the rest are counted', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, manyInvoices(12, 1));
  await listPage.open(page);
  const flights = listPage.flights(page);
  await expect(flights).toHaveCount(4);
  await expect(listPage.board(page).getByText('A další: 8 faktur v seznamu níže.')).toBeVisible();
  const boxes = await Promise.all(
    (await flights.getByRole('link').all()).map(async (link) => (await link.boundingBox())!),
  );
  boxes.sort((a, b) => a.y - b.y);
  for (let i = 1; i < boxes.length; i += 1)
    expect(boxes[i]!.y).toBeGreaterThanOrEqual(boxes[i - 1]!.y + boxes[i - 1]!.height);
});

test('late cards keep their width on a wide screen with nothing on the way', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('./');
  const file = manyInvoices(2, 2);
  const late = file.buffer.toString('utf8').replaceAll('"dueDate":"2026-09-16"', '"dueDate":"2026-08-16"');
  await restoreBackup(page, { ...file, buffer: Buffer.from(late) });
  await listPage.open(page);
  const cards = page.getByRole('list', { name: 'Po splatnosti' }).getByRole('listitem');
  await expect(cards).toHaveCount(2);
  expect((await cards.first().boundingBox())!.width).toBeLessThanOrEqual(470);
});

test('in the printed list a month heading stays on the page of its first invoice', async ({ page }) => {
  // Months of one and two invoices, so that headings fall all over the pages.
  const MONTHS = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen'];
  const backup = manyInvoices(60, 60);
  const data = JSON.parse(backup.buffer.toString()) as {
    invoices: { id: string; number: string; issueDate: string; dueDate: string }[];
  };
  const firstRows = new Map<string, string>();
  let next = 0;
  for (let i = 0; next < data.invoices.length; i++) {
    const [year, month] = [2024 + Math.floor(i / MONTHS.length), i % MONTHS.length];
    const date = `${year}-${String(month + 1).padStart(2, '0')}`;
    for (const invoice of data.invoices.slice(next, next + 1 + (i % 2))) {
      invoice.number = invoice.id = `${date}-${invoice.number.slice(-3)}`;
      invoice.issueDate = `${date}-02`;
      invoice.dueDate = `${date}-16`;
      // The list begins with the highest number.
      firstRows.set(`${MONTHS[month]}${year}`, invoice.number);
    }
    next += 1 + (i % 2);
  }
  await page.goto('./');
  await restoreBackup(page, { ...backup, buffer: Buffer.from(JSON.stringify(data)) });
  await listPage.open(page);
  await expect(page.locator('.invoice-row')).toHaveCount(60);

  const pages = (await pdfPages(page)).map((sheet) => sheet.text.toLowerCase());
  expect(pages.length).toBeGreaterThan(3);
  for (const [heading, number] of firstRows) {
    const sheet = pages.find((text) => text.includes(heading));
    expect(sheet, `${heading} with ${number}`).toContain(number);
  }
});

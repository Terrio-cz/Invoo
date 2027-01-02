import type { Page } from '@playwright/test';
import { emptyAppData } from '../src/storage/appData';
import { DATA_KEY } from '../src/storage/appDataStorage';
import type { Invoice } from '../src/domain/invoice';
import { fixtureCredit, fixtureInvoice, fixtureItem, fixtureProfile } from '../src/test/invoiceFixture';
import { detailPage } from './detailPage';
import { listPage } from './listPage';
import { reportsPage } from './reportsPage';
import { expect, test } from './test';

// The browser clock stands at 2. 9. 2026.
const PHONE = { width: 375, height: 812 };
const SIZES = [PHONE, { width: 1280, height: 800 }];

const invoices = (count: number): Invoice[] =>
  Array.from({ length: count }, (_, i) => {
    const number = `2026-09-${String(i + 1).padStart(3, '0')}`;
    return fixtureInvoice({ id: number, number });
  });

async function openList(page: Page, stored: Invoice[], lastBackupAt: string | null = null) {
  const data = { ...emptyAppData(), supplier: fixtureProfile(), invoices: stored, lastBackupAt };
  await page.goto('./');
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [DATA_KEY, JSON.stringify(data)] as const);
  await page.goto('./#faktury');
  await page.reload();
}

async function expectNoSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

const tally = (page: Page) => page.getByRole('group', { name: 'Filtr podle stavu' });

for (const size of SIZES) {
  test.describe(`at ${size.width} px`, () => {
    test.use({ viewport: size });

    test('without invoices there is no link, and the page says why it is empty', async ({ page }) => {
      await openList(page, []);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(reportsPage.link(page)).toHaveCount(0);
      await expectNoSidewaysScroll(page);

      await page.goto('./#prehledy');
      await expect(reportsPage.heading(page)).toBeVisible();
      await expect(
        page.getByText('Zatím tu není co počítat. Přehledy se ukážou po první faktuře.', { exact: true }),
      ).toBeVisible();
      await expectNoSidewaysScroll(page);
    });

    test('the list tools come with the fifth document, a credit note counted', async ({ page }) => {
      const four = invoices(4);
      await openList(page, four);
      await expect(page.locator('.invoice-row')).toHaveCount(4);
      await expect(tally(page)).toHaveCount(0);
      await expect(listPage.search(page)).toHaveCount(0);
      await expect(listPage.sort(page)).toHaveCount(0);
      await expect(page.locator('.month')).toHaveCount(0);
      await expectNoSidewaysScroll(page);

      // Issued in the month of the rest, so that the months stay together beside its invoice.
      const credit = fixtureCredit(four[0]!, { issueDate: '2026-09-02', taxableSupplyDate: '2026-09-02' });
      await openList(page, [...four, credit]);
      await expect(tally(page)).toBeVisible();
      await expect(listPage.sort(page)).toBeVisible();
      await expect(page.locator('.month')).not.toHaveCount(0);
      // Narrowed to one row, the controls that narrowed it stay.
      await listPage.search(page).fill('2026-09-003');
      await expect(page.locator('.invoice-row')).toHaveCount(1);
      await expect(listPage.search(page)).toBeVisible();
      await expect(tally(page)).toBeVisible();
      await expectNoSidewaysScroll(page);
    });

    test('a long list has one link to the summaries, which opens them with the focus on their heading', async ({
      page,
    }) => {
      await openList(page, invoices(12));
      await expect(page.locator('a[href="#prehledy"]')).toHaveCount(1);
      await reportsPage.link(page).press('Enter');
      await expect(reportsPage.heading(page)).toBeFocused();
      await expect(page.getByRole('region', { name: 'Rok 2026' })).toBeVisible();
      await expectNoSidewaysScroll(page);

      // Who pays no VAT has no VAT summary to print.
      await page.emulateMedia({ media: 'print' });
      await expect(page.getByText('Vytisknout si můžeš Příjmy pro daňové přiznání. Na obrazovce')).toBeVisible();
    });

    test('a turnover near the VAT limit is said on the list', async ({ page }) => {
      await openList(page, [fixtureInvoice({ items: [fixtureItem('Vývoj', '1', 160_000_000)] })]);
      const warning = page.getByText('Blížíš se limitu pro DPH.');
      await expect(warning).toBeVisible();
      await expectNoSidewaysScroll(page);
      await warning.getByRole('link', { name: 'Co to pro mě znamená' }).click();
      await expect(reportsPage.heading(page)).toBeVisible();
      const answer = page.getByRole('heading', { name: 'Obrat a limit pro DPH' });
      await expect(answer).toHaveCount(1);
      await expect(answer).toBeInViewport({ ratio: 1 });
      await expectNoSidewaysScroll(page);
    });
  });
}

/** The row ends above the tab bar, whose raised button reaches above the bar itself. */
async function expectRowOnFirstScreen(page: Page) {
  const row = page.locator('.invoice-row');
  await expect(row).toBeVisible();
  const box = (await row.boundingBox())!;
  const raised = (await page.locator('.tabbar__new span').boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(raised.y);
  await expectNoSidewaysScroll(page);
}

test.describe('the only invoice on a phone', () => {
  test.use({ viewport: PHONE });

  for (const [state, invoice] of [
    ['waiting', fixtureInvoice()],
    ['late', fixtureInvoice({ issueDate: '2026-08-01', dueDate: '2026-08-15' })],
    ['paid', fixtureInvoice({ paid: true, paidAt: '2026-09-02' })],
    ['near the VAT limit', fixtureInvoice({ items: [fixtureItem('Vývoj', '1', 160_000_000)] })],
  ] as const) {
    test(`is on the first screen while ${state}`, async ({ page }) => {
      await openList(page, [invoice]);
      await expectRowOnFirstScreen(page);
    });
  }

  test('is on the first screen with the question about sales in person under it', async ({ page, context }) => {
    // The question comes from 2027 on, after the first paid invoice.
    await context.clock.setFixedTime(new Date('2027-01-05T10:00:00+01:00'));
    await openList(page, [fixtureInvoice({ paid: true, paidAt: '2027-01-04' })]);
    const question = page.getByRole('heading', { name: 'Platí ti zákazníci na místě?' });
    await expect(question).toBeVisible();
    await expectRowOnFirstScreen(page);
    const row = (await page.locator('.invoice-row').boundingBox())!;
    expect((await question.boundingBox())!.y).toBeGreaterThan(row.y);
  });

  test('is on the first screen with the reminder of an old backup', async ({ page }) => {
    await openList(page, [fixtureInvoice()], '2026-07-01');
    await expect(page.getByRole('region', { name: 'Připomenutí zálohy' })).toBeVisible();
    await expectRowOnFirstScreen(page);
  });
});

test('a search kept from five invoices hides none of the four left after one is deleted', async ({ page }) => {
  await openList(page, invoices(5));
  await listPage.search(page).fill('2026-09-003');
  await expect(page.locator('.invoice-row')).toHaveCount(1);
  await listPage.openInvoice(page, '2026-09-003').click();
  page.on('dialog', (dialog) => void dialog.accept());
  await detailPage.remove(page).click();
  await listPage.open(page);
  await expect(page.locator('.invoice-row')).toHaveCount(4);
  await expect(listPage.search(page)).toHaveCount(0);
});

for (const [count, controls] of [
  [0, ['.starter']],
  [1, ['.banner', '.list-reports a', '.invoice-row__actions button', '.invoice-row__quick']],
  [5, ['.banner', '.tally', '.toolbar .search', '.toolbar .sort', '.toolbar a', '.invoice-row__actions button']],
] as const) {
  test(`the printed list of ${count} has its rows and no controls`, async ({ page }) => {
    await openList(page, invoices(count), '2026-07-01');
    // Seen on the screen first: an element that does not exist would pass as hidden on paper.
    for (const control of controls) await expect(page.locator(control).first()).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.invoice-row')).toHaveCount(count);
    for (const row of await page.locator('.invoice-row').all()) await expect(row).toBeVisible();
    for (const control of controls) await expect(page.locator(control).first()).toBeHidden();
    await expect(page.locator('.invoice-row__quick').first()).toBeHidden();
    await expect(page.getByRole('link', { name: 'Přehledy a daně' })).toBeHidden();
  });
}

test('a list without controls takes the new day when the user returns to it', async ({ page, context }) => {
  await openList(page, invoices(1));
  const row = page.locator('.invoice-row');
  await expect(row).toContainText('splatnost');
  await context.clock.setFixedTime(new Date('2026-09-17T10:00:00+02:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(row.getByText('1 den po splatnosti', { exact: true })).toBeVisible();
});

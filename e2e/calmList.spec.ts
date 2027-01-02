import type { Page } from '@playwright/test';
import { emptyAppData } from '../src/storage/appData';
import { DATA_KEY } from '../src/storage/appDataStorage';
import type { Invoice } from '../src/domain/invoice';
import { fixtureCredit, fixtureInvoice, fixtureItem, fixtureProfile } from '../src/test/invoiceFixture';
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
    });

    test('a turnover near the VAT limit is said on the list', async ({ page }) => {
      await openList(page, [fixtureInvoice({ items: [fixtureItem('Vývoj', '1', 160_000_000)] })]);
      const warning = page.getByText('Blížíš se limitu pro DPH.');
      await expect(warning).toBeVisible();
      await expectNoSidewaysScroll(page);
      await warning.getByRole('link', { name: 'Co to pro mě znamená' }).click();
      await expect(reportsPage.heading(page)).toBeVisible();
    });
  });
}

test.describe('the only invoice on a phone', () => {
  test.use({ viewport: PHONE });

  for (const [state, invoice, lastBackupAt] of [
    ['waiting', fixtureInvoice(), null],
    ['late', fixtureInvoice({ issueDate: '2026-08-01', dueDate: '2026-08-15' }), null],
    ['paid', fixtureInvoice({ paid: true, paidAt: '2026-09-02' }), null],
    ['with an old backup', fixtureInvoice(), '2026-07-01'],
    ['near the VAT limit', fixtureInvoice({ items: [fixtureItem('Vývoj', '1', 160_000_000)] }), null],
  ] as const) {
    test(`is on the first screen while ${state}`, async ({ page }) => {
      await openList(page, [invoice], lastBackupAt);
      const row = page.locator('.invoice-row');
      await expect(row).toBeVisible();
      if (lastBackupAt) await expect(page.getByRole('region', { name: 'Připomenutí zálohy' })).toBeVisible();
      // The raised button reaches above the bar itself.
      const raised = (await page.locator('.tabbar__new span').boundingBox())!;
      const box = (await row.boundingBox())!;
      console.log(`${state}: row bottom ${Math.round(box.y + box.height)}, tab bar top ${Math.round(raised.y)}`);
      expect(box.y + box.height).toBeLessThanOrEqual(raised.y);
      await expectNoSidewaysScroll(page);
    });
  }
});

test('a list without controls takes the new day when the user returns to it', async ({ page, context }) => {
  await openList(page, invoices(1));
  const row = page.locator('.invoice-row');
  await expect(row).toContainText('splatnost');
  await context.clock.setFixedTime(new Date('2026-09-17T10:00:00+02:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(row.getByText('1 den po splatnosti', { exact: true })).toBeVisible();
});

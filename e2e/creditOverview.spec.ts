import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { backupOf, creditedDocuments } from './creditData';
import { restoreBackup } from './forms';
import { listPage } from './listPage';
import { reportsPage } from './reportsPage';
import { expect, test } from './test';

const NBSP = '\\s';
const czk = (text: string) => new RegExp(text.replaceAll(' ', NBSP));

async function openList(page: Page, file = backupOf(creditedDocuments())) {
  await page.goto('./');
  await restoreBackup(page, file);
  await listPage.open(page);
}

test('the list and the sky show what credit notes left owed, cancelled and to give back', async ({ page }) => {
  await openList(page);

  const board = listPage.board(page);
  await expect(board.getByRole('heading', { level: 1 })).toHaveText(czk('12 100 Kč už mělo přijít'));
  await expect(listPage.flights(page)).toHaveText(czk('11 495 Kč'));

  const partly = listPage.rowOf(page, '2026-09-001');
  await expect(partly).toContainText(czk('zbývá 11 495,00 Kč'));
  await expect(listPage.editInvoice(page, '2026-09-001')).toHaveCount(0);
  await expect(listPage.markPaid(page, '2026-09-001')).toBeVisible();

  const cancelled = listPage.rowOf(page, '2026-09-002');
  await expect(cancelled).toContainText('zrušeno dobropisem');
  await expect(cancelled).not.toContainText('splatnost');
  await expect(cancelled.getByRole('button', { name: /Označit|Vrátit/ })).toHaveCount(0);

  const settled = listPage.rowOf(page, 'D2026-001');
  await expect(settled).toContainText('Dobropis D2026-001 k faktuře 2026-09-001');
  await expect(settled).toContainText('vyrovnáno');
  await expect(settled.getByRole('button')).toHaveCount(0);

  await expect(listPage.filterCount(page, /^Čekají na platbu/)).toHaveText('1');
  await expect(listPage.filter(page, /^Čekají na platbu/)).toContainText(czk('11 495 Kč'));
  await listPage.search(page).fill('Gama');
  await expect(listPage.found(page)).toHaveText('Nalezeno: 1 faktura a 1 dobropis');
});

test('money given back is marked and unmarked by keyboard, and the filter for it leaves', async ({ page }) => {
  await openList(page, backupOf(creditedDocuments({ late: false })));
  const filter = listPage.filter(page, /^K vrácení/);
  await expect(filter).toContainText(czk('605 Kč'));
  await filter.press('Enter');

  const give = page.getByRole('button', { name: 'Vráceno, dobropis D2026-003' });
  await give.press('Enter');
  // The row leaves the chosen filter, which stays while it is chosen.
  await expect(filter).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Tomuhle výběru nic neodpovídá' })).toBeVisible();
  // The same sentences as on the page of the credit note.
  await expect(page.getByText('Vrácení peněz podle dobropisu D2026-003 je zapsané.')).toBeVisible();

  await page.getByRole('button', { name: 'Zobrazit všechny' }).press('Enter');
  await expect(filter).toHaveCount(0);
  const row = listPage.rowOf(page, 'D2026-003');
  await expect(row).toContainText('vráceno 02. 09. 2026');
  await page.getByRole('button', { name: 'Zrušit vrácení peněz, dobropis D2026-003' }).press('Enter');
  await expect(row).toContainText('k vrácení');
  await expect(page.getByText('Peníze podle dobropisu D2026-003 ještě nejsou vrácené.')).toBeVisible();
  await expect(filter).toBeVisible();
});

test('the accountant export of a period says cancelled also when the credit note is outside it', async ({ page }) => {
  const documents = creditedDocuments({ late: false })
    .filter(({ customer }) => customer.name === 'Beta Test a.s.')
    .map((document) =>
      document.creditOf ? { ...document, issueDate: '2026-10-01', taxableSupplyDate: '2026-10-01' } : document,
    );
  await openList(page, backupOf(documents));
  await reportsPage.link(page).click();
  await reportsPage.accountantExport(page).click();
  await page.getByLabel('Měsíc', { exact: true }).selectOption({ label: 'Září' });
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Stáhnout CSV' }).click();
  const csv = await readFile(await (await download).path(), 'utf8');
  expect(csv.split('\r\n')[1]).toContain(';Zrušeno dobropisem;Faktura;;');
  expect(csv).not.toContain('D2026-002');
});

test('when only a refund waits the sky says so', async ({ page }) => {
  const documents = creditedDocuments({ late: false }).filter(({ customer }) => customer.name === 'Gama Test a.s.');
  await openList(page, backupOf(documents));
  const board = listPage.board(page);
  await expect(board.getByRole('heading', { level: 1 })).toHaveText('Nic nečeká');
  await expect(board).toContainText(czk('Zákazníkům ještě vrať 605 Kč.'));
});

/** Five invoices without a credit note: fewer would have no filters at all. */
function fivePlain() {
  const plain = creditedDocuments().filter((document) => !document.creditOf);
  return [...plain, { ...plain[0]!, id: '2026-09-005', number: '2026-09-005' }];
}

test('without a credit note the list offers four filters', async ({ page }) => {
  await openList(page, backupOf(fivePlain()));
  await expect(page.getByRole('group', { name: 'Filtr podle stavu' }).getByRole('button')).toHaveCount(4);
});

test('nothing scrolls sideways on a narrow screen, the year and its reports included', async ({ page }) => {
  await openList(page, backupOf(creditedDocuments(), false));
  await page.setViewportSize({ width: 320, height: 800 });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  // The sum still owed is what a phone user needs; the due date may go.
  await expect(listPage.rowOf(page, '2026-09-001').getByText(czk('zbývá 11 495,00 Kč'))).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
  await reportsPage.link(page).click();
  await page.locator('.income-summary').getByText('Příjmy pro daňové přiznání').click();
  await expect(page.getByText(/Dobropis snižuje obrat roku/)).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});

for (const [name, documents, count] of [
  ['with the fifth filter', creditedDocuments(), 5],
  ['without it', fivePlain(), 4],
] as const) {
  test(`every filter label stays on one line at every width, ${name}`, async ({ page }) => {
    await openList(page, backupOf([...documents]));
    const filters = page.getByRole('group', { name: 'Filtr podle stavu' }).getByRole('button');
    await expect(filters).toHaveCount(count);
    for (const width of [320, 480, 481, 760, 761, 1080, 1081, 1100, 1240, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      const wrong = await filters.evaluateAll((buttons) =>
        buttons.flatMap((button) => {
          const label = button.querySelector('span')!;
          const range = document.createRange();
          range.selectNodeContents(label);
          const box = range.getBoundingClientRect();
          const oneLine = range.getClientRects().length === 1;
          return oneLine && box.right <= button.getBoundingClientRect().right ? [] : [label.textContent];
        }),
      );
      expect(wrong, `at ${width} px`).toEqual([]);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `at ${width} px`).toBeLessThanOrEqual(0);
    }
  });
}

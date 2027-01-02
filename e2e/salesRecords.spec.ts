import type { Page } from '@playwright/test';
import { emptyAppData } from '../src/storage/appData';
import { DATA_KEY } from '../src/storage/appDataStorage';
import { fixtureInvoice, fixtureProfile } from '../src/test/invoiceFixture';
import { listPage } from './listPage';
import { settingsPage } from './settingsPage';
import { expect, test } from './test';

const NUMBER = '2026-12-001';
const OFFICIAL = [
  'https://eet.gov.cz/cs/zacinam-s-eet/webova-aplikace-moje-eet',
  'https://eet.gov.cz/cs/koho-se-eet-tyka/kdo-musi-evidovat-trzby',
  'https://eet.gov.cz/cs/eet-off/jak-a-kdy-se-prihlasit-k-rezimu-eet-off',
];

const question = (page: Page) => page.getByRole('heading', { name: 'Platí ti zákazníci na místě?' });
const explanation = (page: Page) => page.getByRole('heading', { name: 'Platby na místě patří do EET' });
const listHeading = (page: Page) => page.getByRole('heading', { level: 1 });

const outside = new Set<string>();

test.beforeEach(async ({ context, page }) => {
  await context.clock.setFixedTime(new Date('2027-01-05T10:00:00+01:00'));
  outside.clear();
  context.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.hostname !== '127.0.0.1') outside.add(url.origin);
  });
  const data = {
    ...emptyAppData(),
    supplier: fixtureProfile(),
    invoices: [fixtureInvoice({ id: NUMBER, number: NUMBER, issueDate: '2026-12-28', dueDate: '2027-01-19' })],
  };
  await page.goto('./#faktury');
  await page.evaluate(([key, stored]) => localStorage.setItem(key, stored), [DATA_KEY, JSON.stringify(data)] as const);
  await page.reload();
});

test.afterEach(() => {
  expect([...outside]).toEqual([]);
});

test('a user paid by transfer is asked once and never again', async ({ page }) => {
  await expect(listPage.markPaid(page, NUMBER)).toBeVisible();
  await expect(question(page)).toHaveCount(0);
  await listPage.markPaid(page, NUMBER).click();
  await expect(question(page)).toBeVisible();

  await page.getByRole('button', { name: 'Ne, jen převodem na dálku' }).click();
  await expect(question(page)).toHaveCount(0);
  await expect(listHeading(page)).toBeFocused();

  await page.reload();
  await expect(listPage.numberLink(page, NUMBER)).toBeVisible();
  await expect(question(page)).toHaveCount(0);
  await expect(explanation(page)).toHaveCount(0);
});

test('a user paid in person gets the explanation until they close it', async ({ page }) => {
  await listPage.markPaid(page, NUMBER).click();
  await page.getByRole('button', { name: 'Ano, i na místě' }).click();
  await expect(explanation(page)).toBeFocused();
  const links = page.getByRole('region', { name: 'Platby na místě patří do EET' }).getByRole('link');
  await expect(links).toHaveCount(3);
  expect(await links.evaluateAll((all) => all.map((link) => link.getAttribute('href')))).toEqual(OFFICIAL);

  await page.reload();
  await page.getByRole('button', { name: 'Rozumím' }).click();
  await expect(explanation(page)).toHaveCount(0);
  await expect(listHeading(page)).toBeFocused();

  await page.reload();
  await expect(listPage.numberLink(page, NUMBER)).toBeVisible();
  await expect(explanation(page)).toHaveCount(0);
});

test('the answer can be changed in Settings', async ({ page }) => {
  await listPage.markPaid(page, NUMBER).click();
  await page.getByRole('button', { name: 'Ne, jen převodem na dálku' }).click();
  await settingsPage.open(page);
  const onSite = page.getByRole('switch', { name: 'Zákazníci mi platí i na místě' });
  await expect(onSite).not.toBeChecked();

  await page.getByText('Zákazníci mi platí i na místě').click();
  await expect(explanation(page)).toBeVisible();

  await page.reload();
  await expect(onSite).toBeChecked();
});

import { join } from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import { editor, fillNewInvoice, restoreBackup, saveInvoice, saveSupplier } from './forms';
import { listPage } from './listPage';
import { settingsPage } from './settingsPage';
import { expect, test } from './test';

const AGREED = 'Prohlížeč souhlasil, že faktury nesmaže, když mu dojde místo. Zálohu si stahuj dál.';
const NOT_AGREED = 'Prohlížeč může faktury někdy sám smazat, třeba když mu dojde místo. Zálohu si pro jistotu stáhni.';
const REFUSED = 'Prohlížeč teď nesouhlasil. Faktury tu máš dál, nic se nezměnilo.';
const HINT = 'Prohlížeč se tě na to zeptá. Vyber Povolit.';
const WAITING = 'Prohlížeč se teď ptá. Vyber Povolit.';

/** The questions a fake browser holds open, answered by the test. */
type Held = Window & { answers?: ((agreed: boolean) => void)[] };
const answerQuestion = (page: Page, index: number, agreed: boolean) =>
  page.evaluate(([at, yes]) => (window as Held).answers![at as number]!(yes as boolean), [index, agreed]);

const askButton = (page: Page) => page.getByRole('button', { name: 'Požádat prohlížeč, ať faktury nechá' });
/** Session storage keeps the count and the answer over a reload. */
const asked = (page: Page) => page.evaluate(() => Number(sessionStorage.getItem('test.persistCalls') ?? 0));
const willAgree = (page: Page) => page.evaluate(() => sessionStorage.setItem('test.agree', 'yes'));

async function fakeKeeping(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    StorageManager.prototype.persist = () => {
      sessionStorage.setItem('test.persistCalls', String(Number(sessionStorage.getItem('test.persistCalls') ?? 0) + 1));
      if (sessionStorage.getItem('test.hold') === 'yes') {
        return new Promise<boolean>((resolve) => ((window as Held).answers ??= []).push(resolve));
      }
      const agree = sessionStorage.getItem('test.agree') === 'yes';
      if (agree) sessionStorage.setItem('test.kept', 'yes');
      return Promise.resolve(agree);
    };
    StorageManager.prototype.persisted = () => Promise.resolve(sessionStorage.getItem('test.kept') === 'yes');
    Permissions.prototype.query = () =>
      Promise.resolve({ state: sessionStorage.getItem('test.denied') ?? 'prompt' } as PermissionStatus);
  });
}

async function addInvoice(page: Page): Promise<void> {
  await fillNewInvoice(page, [{ description: 'Vývoj webu', quantity: '1', price: '1000' }]);
  await saveInvoice(page);
  await expect(editor.save(page)).toBeHidden();
}

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
});
test.afterEach(() => expect(errors).toEqual([]));

test('the browser is asked once, after the first saved invoice, and a refusal changes nothing', async ({
  page,
  context,
}) => {
  await fakeKeeping(context);
  await page.goto('./');
  await saveSupplier(page);
  await expect(page.getByText(NOT_AGREED)).toBeVisible();
  await expect(askButton(page)).toBeHidden();
  expect(await asked(page)).toBe(0);

  await addInvoice(page);
  expect(await asked(page)).toBe(1);
  await listPage.open(page);
  await expect(listPage.numbers(page)).toHaveCount(1);

  await addInvoice(page);
  await page.reload();
  await addInvoice(page);
  expect(await asked(page)).toBe(1);
  await listPage.open(page);
  await expect(listPage.numbers(page)).toHaveCount(3);
});

test('Settings ask again by a button, say the answer and keep the focus', async ({ page, context }) => {
  await fakeKeeping(context);
  await page.goto('./');
  await saveSupplier(page);
  await addInvoice(page);
  await settingsPage.open(page);
  await expect(page.getByText(NOT_AGREED)).toBeVisible();
  await expect(page.getByText(HINT)).toBeHidden();

  await askButton(page).click();
  await expect(page.getByRole('status').filter({ hasText: REFUSED })).toBeVisible();
  await expect(askButton(page)).toBeFocused();

  await willAgree(page);
  await askButton(page).press('Enter');
  await expect(page.getByRole('status').filter({ hasText: AGREED })).toBeVisible();
  await expect(page.locator('.vault__keep')).toBeFocused();
  await expect(askButton(page)).toBeHidden();
  await expect(page.getByText(REFUSED)).toBeHidden();
  expect(await asked(page)).toBe(3);
});

test.describe('Firefox, which asks the user', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; rv:143.0) Gecko/20100101 Firefox/143.0' });

  test('is asked only by the button in Settings', async ({ page, context }) => {
    await fakeKeeping(context);
    await page.goto('./');
    await saveSupplier(page);
    await addInvoice(page);
    await settingsPage.open(page);
    await expect(page.getByText(HINT)).toBeVisible();
    expect(await asked(page)).toBe(0);
    await willAgree(page);
    await askButton(page).click();
    await expect(page.getByText(AGREED)).toBeVisible();
    await expect(page.getByText(HINT)).toBeHidden();
    expect(await asked(page)).toBe(1);
  });

  test('says it is asking, asks again on a second press and gives up once refused for good', async ({
    page,
    context,
  }) => {
    await fakeKeeping(context);
    await page.goto('./');
    await saveSupplier(page);
    await addInvoice(page);
    await settingsPage.open(page);
    await page.evaluate(() => sessionStorage.setItem('test.hold', 'yes'));
    await askButton(page).click();
    await expect(page.getByRole('status').filter({ hasText: WAITING })).toBeVisible();
    await expect(page.getByText(HINT)).toBeHidden();
    await askButton(page).click();
    expect(await asked(page)).toBe(2);
    // The answer to the dropped question changes nothing.
    await answerQuestion(page, 0, true);
    await expect(page.getByText(WAITING)).toBeVisible();
    await expect(page.getByText(AGREED)).toBeHidden();

    await page.evaluate(() => sessionStorage.setItem('test.denied', 'denied'));
    await answerQuestion(page, 1, false);
    await expect(page.getByText(REFUSED)).toBeVisible();
    await expect(page.getByText(WAITING)).toBeHidden();
    await expect(page.getByText(HINT)).toBeHidden();
    await expect(askButton(page)).toBeHidden();
    await expect(page.locator('.vault__keep')).toBeFocused();
  });
});

test('a restored invoice that is the first data here asks once and Settings show the answer', async ({
  page,
  context,
}) => {
  await fakeKeeping(context);
  await page.goto('./');
  await willAgree(page);
  await restoreBackup(page, join(import.meta.dirname, 'fixtures', 'backup-v1.json'));
  await expect(page.getByText(AGREED)).toBeVisible();
  expect(await asked(page)).toBe(1);
});

test('a real Chromium saves the invoice and Settings say its answer', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await addInvoice(page);
  await settingsPage.open(page);
  await expect(page.getByText(AGREED).or(page.getByText(NOT_AGREED))).toBeVisible();
});

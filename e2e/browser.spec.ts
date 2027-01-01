import { join } from 'node:path';
import { fillNewInvoice, saveInvoice, saveSupplier } from './forms';
import { detailPage } from './detailPage';
import { settingsPage } from './settingsPage';
import { expect, test } from './test';

const ITEM = { description: 'Vývoj webu', quantity: '3', price: '1234,50' };

test('with blocked storage the app warns and still issues an invoice for this visit', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
  });
  await page.goto('./');
  const warning = page.getByRole('alert').filter({ hasText: 'Prohlížeč nedovoluje ukládat data' });
  await expect(warning).toBeVisible();

  await saveSupplier(page);
  await fillNewInvoice(page, [ITEM]);
  await saveInvoice(page);
  await expect(detailPage.paper(page, '2026-09-001')).toContainText('3 703,50 Kč');
  await expect(warning).toBeVisible();
});

test.describe('with the drawing', () => {
  test.use({ sheet3d: true });

  test('a walk through the app requests nothing from another origin', async ({ page, context, baseURL }) => {
    const requests: { url: string; fromWorker: boolean }[] = [];
    context.on('request', (request) =>
      requests.push({ url: request.url(), fromWorker: request.serviceWorker() !== null }),
    );

    await page.goto('./');
    await expect(page.locator('.story__scene canvas')).toHaveCount(1);
    await page.getByRole('button', { name: 'Vystavit fakturu' }).click();
    await saveSupplier(page);
    await fillNewInvoice(page, [ITEM]);
    await saveInvoice(page);
    await expect(detailPage.paper(page, '2026-09-001')).toBeVisible();
    // The timers stand, so that the flight is still in the air when it is looked for.
    const now = await page.evaluate(() => Date.now());
    await page.clock.install({ time: now });
    await page.clock.pauseAt(now + 1000);
    await page.getByRole('button', { name: 'Odesláno' }).click();
    await expect(page.locator('.flight-overlay')).toHaveCount(1);
    await page.clock.runFor(4000);
    await expect(page.locator('.flight-overlay')).toHaveCount(0);
    await page.clock.resume();
    await page.pdf({ preferCSSPageSize: true });
    await settingsPage.open(page);
    const download = page.waitForEvent('download');
    await settingsPage.downloadBackup(page).click();
    await download;
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

    const origin = new URL(baseURL!).origin;
    // Proof that the record is not empty and includes what the service worker fetches.
    expect(requests.map((request) => request.url)).toContain(`${origin}/`);
    expect(requests.some((request) => request.fromWorker)).toBe(true);
    // The drawing code ran: the page itself asked for it.
    const byPage = requests.filter((request) => !request.fromWorker).map((request) => request.url);
    for (const chunk of ['StoryScene', 'FlightScene']) expect(byPage.join()).toContain(`/assets/${chunk}-`);
    const foreign = requests.filter(({ url }) => !/^(blob|data):/.test(url) && new URL(url).origin !== origin);
    expect(foreign).toEqual([]);
  });
});

test('a saved invoice opens offline after one visit', async ({ page, context }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [ITEM]);
  await saveInvoice(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

  await context.setOffline(true);
  const response = await page.reload();
  expect(response?.fromServiceWorker()).toBe(true);
  const paper = detailPage.paper(page, '2026-09-001');
  await expect(paper).toContainText('3 703,50 Kč');
  await expect(paper.getByRole('img', { name: 'QR Platba' })).toBeVisible();
});

test('the parts loaded on demand work offline after one visit', async ({ page, context }) => {
  await page.goto('./#nastaveni');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await context.setOffline(true);
  await page.reload();
  const card = page.getByRole('region', { name: 'Import z Fakturoidu' });
  await card
    .getByLabel('Vybrat soubor z Fakturoidu')
    .setInputFiles(join(import.meta.dirname, 'fixtures', 'fakturoid.csv'));
  await expect(card.getByRole('button', { name: 'Importovat 2 faktury' })).toBeVisible();
});

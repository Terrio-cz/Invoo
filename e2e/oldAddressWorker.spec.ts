import { readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import type { Page } from '@playwright/test';
import { emptyAppData } from '../src/storage/appData';
import { DATA_KEY, DRAFT_KEY } from '../src/storage/appDataStorage';
import { fixtureInvoice, fixtureProfile } from '../src/test/invoiceFixture';
import { expectDesignFonts } from './fontsLoaded';
import { editor } from './forms';
import { listPage } from './listPage';
import { APP_BUILD, buildOldAddress } from './oldAddressBuild';
import { expect, test } from './test';

// The old address as a browser that has the old app meets it: the same path serves the app first and the page that
// Invoo has moved later.
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};
let movedBuild = '';

test.describe.configure({ mode: 'default' });

test.beforeAll(async () => {
  movedBuild = await buildOldAddress('moved-worker');
});

test.afterAll(() => rm(movedBuild, { recursive: true, force: true, maxRetries: 3 }));

class OldAddress {
  private served = APP_BUILD;
  private readonly server: Server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://x').pathname.replace(/^\/Invoo\//, '') || 'index.html';
    readFile(join(this.served, path)).then(
      (content) => response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'font/woff2' }).end(content),
      () => response.writeHead(404).end(),
    );
  });

  async open(): Promise<string> {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/Invoo/`;
  }

  publishMovedPage(): void {
    this.served = movedBuild;
  }

  async close(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  }
}

const DATA = JSON.stringify({ ...emptyAppData(), supplier: fixtureProfile(), invoices: [fixtureInvoice()] });
const stored = (page: Page) => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
const moved = (page: Page) => page.getByRole('heading', { name: 'Invoo se přestěhovalo na invoo.cz' });

/** The old app with an invoice, served by its worker from now on. */
async function openOldApp(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.evaluate(([key, data]) => localStorage.setItem(key, data), [DATA_KEY, DATA] as const);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.goto(`${url}#faktury`);
  await page.reload();
  await expect(listPage.numberLink(page, '2026-09-001')).toBeVisible();
}

const lookForNewVersion = (page: Page) =>
  page.evaluate(() =>
    navigator.serviceWorker.ready.then((registration) => registration.update()).then(() => undefined),
  );

test('an open old tab keeps what is being written and shows the moved page only after the click', async ({ page }) => {
  const address = new OldAddress();
  const url = await address.open();
  await openOldApp(page, url);
  await page.goto(`${url}#nova-faktura`);
  await page.getByLabel('Název nebo jméno').fill('Rozepsaný odběratel');
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY)).toContain('Rozepsaný');
  const before = await stored(page);

  address.publishMovedPage();
  await lookForNewVersion(page);
  const load = page.getByRole('button', { name: 'Načíst novou verzi' });
  await expect(load).toBeVisible();
  await expect(page.getByLabel('Název nebo jméno')).toHaveValue('Rozepsaný odběratel');
  await load.click();

  await expect(moved(page)).toBeVisible();
  await expect(page.getByText('Máš tu 1 fakturu a jednu rozepsanou.')).toBeVisible();
  expect(await stored(page)).toBe(before);
  await address.close();
});

test('once the old app is closed, its address opens the moved page, without a connection too', async ({ context }) => {
  const address = new OldAddress();
  const url = await address.open();
  const old = await context.newPage();
  await openOldApp(old, url);
  const oldCaches = await old.evaluate(() => caches.keys());
  address.publishMovedPage();
  await lookForNewVersion(old);
  await expect(old.getByRole('button', { name: 'Načíst novou verzi' })).toBeVisible();
  await old.close();

  const page = await context.newPage();
  await page.goto(url);
  await expect(moved(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => caches.keys())).toHaveLength(1);
  expect(await page.evaluate(() => caches.keys())).not.toEqual(oldCaches);

  await address.close();
  await page.reload();
  await expect(moved(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Přenést faktury na invoo.cz' })).toBeVisible();
  await expectDesignFonts(page);
});

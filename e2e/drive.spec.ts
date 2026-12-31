import { rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import type { BrowserContext, Page } from '@playwright/test';
import { build, preview, type PreviewServer } from 'vite';
import { emptyAppData } from '../src/storage/appData';
import { DATA_KEY } from '../src/storage/appDataStorage';
import { DRIVE_SCOPE } from '../src/storage/driveSignIn';
import { FakeDrive } from '../src/test/fakeDrive';
import { fixtureInvoice, fixtureProfile } from '../src/test/invoiceFixture';
import { expect, fixClock, test } from './test';

// The usual build must not offer Google Drive away from the address Google knows, so this file makes a build of its
// own. Google is played by FakeDrive; nothing leaves the computer.
const outDir = `node_modules/.cache/e2e-drive-${process.pid}`;
let server: PreviewServer;
let appUrl = '';

test.describe.configure({ mode: 'default' });

test.beforeAll(async () => {
  const before = { ...process.env };
  Object.assign(process.env, { VITE_DRIVE_CLIENT_ID: '1-test.apps.googleusercontent.com', NODE_ENV: 'production' });
  try {
    await build({ logLevel: 'error', build: { outDir } });
  } finally {
    process.env = before;
  }
  server = await preview({ logLevel: 'error', build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
  appUrl = `http://127.0.0.1:${(server.httpServer.address() as AddressInfo).port}/`;
});

test.afterAll(async () => {
  await server.close();
  await rm(outDir, { recursive: true, force: true, maxRetries: 3 });
});

const withInvoices = (...numbers: string[]) => ({
  ...emptyAppData(),
  supplier: fixtureProfile(),
  invoices: numbers.map((number) => fixtureInvoice({ id: number, number })),
});

/** What Google does with a sign-in: lets the account in, or answers with the error. */
type Answer = { account: string } | { error: string };

class Google {
  answer: Answer = { account: 'jana' };
  /** What `prompt` each sign-in asked for. */
  readonly signIns: (string | null)[] = [];
  reachable = true;

  constructor(readonly drive: FakeDrive) {}

  async serve(context: BrowserContext): Promise<void> {
    await context.route('https://accounts.google.com/**', async (route) => {
      if (!this.reachable) return route.abort('internetdisconnected');
      if (!route.request().isNavigationRequest()) return route.fulfill({ body: '{}' });
      const asked = new URL(route.request().url()).searchParams;
      this.signIns.push(asked.get('prompt'));
      const { answer } = this;
      const given =
        'error' in answer
          ? answer
          : { access_token: this.drive.issue(answer.account), expires_in: '3599', scope: DRIVE_SCOPE };
      const back = `${asked.get('redirect_uri')}#${new URLSearchParams({ state: asked.get('state') ?? '', ...given })}`;
      await route.fulfill({
        contentType: 'text/html',
        body: `<script>location.replace(${JSON.stringify(back)})</script>`,
      });
    });
    await context.route('https://www.googleapis.com/**', async (route) => {
      const request = route.request();
      const authorization = (await request.headerValue('authorization')) ?? '';
      const response = await this.drive.fetch(request.url(), {
        method: request.method(),
        headers: { Authorization: authorization },
        body: request.postData(),
      });
      await route.fulfill({
        status: response.status,
        headers: { ...Object.fromEntries(response.headers), 'access-control-allow-origin': '*' },
        body: await response.text(),
      });
    });
  }
}

/** Opens the list of invoices over these. */
async function openWith(context: BrowserContext, numbers: string[]): Promise<Page> {
  const page = await context.newPage();
  await page.goto(appUrl);
  await page.evaluate(([key, data]) => localStorage.setItem(key, data), [
    DATA_KEY,
    JSON.stringify(withInvoices(...numbers)),
  ] as const);
  await page.goto(`${appUrl}#faktury`);
  await page.reload();
  return page;
}

function outsideHosts(page: Page): Set<string> {
  const hosts = new Set<string>();
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== new URL(appUrl).origin) hosts.add(url.origin);
  });
  return hosts;
}

const connectButton = (page: Page) => page.getByRole('button', { name: 'Zálohovat na Google Disk' });
const notice = (page: Page) => page.getByRole('region', { name: 'Google Disk', exact: true });
const invoiceLink = (page: Page, number: string) => page.getByRole('link', { name: `Otevřít fakturu ${number}` });
const numbersOn = (drive: FakeDrive) =>
  drive.files.map((file) =>
    (JSON.parse(file.content) as { invoices: { number: string }[] }).invoices.map((i) => i.number),
  );

async function connect(page: Page): Promise<void> {
  await connectButton(page).click();
  await expect(page.getByText('Hotovo. Faktury se teď samy ukládají na tvůj Google Disk.')).toBeVisible();
}

async function anHourLater(context: BrowserContext, page: Page): Promise<void> {
  await context.clock.setFixedTime(new Date('2026-09-02T11:00:00+02:00'));
  await page.reload();
}

test('the usual build does not offer Google Drive away from the address Google knows', async ({ page, baseURL }) => {
  appUrl = baseURL ?? '';
  const other = await openWith(page.context(), ['001', '002', '003']);
  await expect(other.getByRole('button', { name: 'Stáhnout zálohu' })).toBeVisible();
  await expect(connectButton(other)).toHaveCount(0);
});

test.describe('with Google Drive', () => {
  test.beforeAll(() => {
    appUrl = `http://127.0.0.1:${(server.httpServer.address() as AddressInfo).port}/`;
  });

  test('one click saves the invoices there, and after an hour it goes on without another', async ({ context }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    const page = await openWith(context, ['001', '002', '003']);
    const hosts = outsideHosts(page);
    await page.reload();
    await expect(connectButton(page)).toBeVisible();
    expect([...hosts]).toEqual([]);

    await connect(page);
    expect(numbersOn(google.drive)).toEqual([['001', '002', '003']]);
    expect(page.url()).toBe(`${appUrl}#faktury`);
    await expect(page.getByRole('region', { name: 'Připomenutí zálohy' })).toHaveCount(0);

    await anHourLater(context, page);
    await expect.poll(() => google.signIns).toEqual(['consent select_account', 'none']);
    await expect(invoiceLink(page, '001')).toBeVisible();
    await expect(notice(page)).toHaveCount(0);
    expect(page.url()).toBe(`${appUrl}#faktury`);
    expect([...hosts].sort()).toEqual(['https://accounts.google.com', 'https://www.googleapis.com']);
  });

  test('when Google wants the user, one button says so and the page does not leave again', async ({ context }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    const page = await openWith(context, ['001', '002', '003']);
    await connect(page);
    google.answer = { error: 'interaction_required' };
    await anHourLater(context, page);
    await expect(notice(page)).toContainText('Google chce, aby ses znovu přihlásil. Faktury zatím ukládám jen tady.');
    await page.reload();
    await expect(notice(page).getByRole('button')).toHaveText(['Přihlásit se znovu']);
    expect(google.signIns).toEqual(['consent select_account', 'none']);

    google.answer = { account: 'jana' };
    await notice(page).getByRole('button').click();
    await expect(page.getByText('Hotovo. Faktury se teď samy ukládají na tvůj Google Disk.')).toBeVisible();
    await expect(notice(page)).toHaveCount(0);
  });

  test('when Google cannot be reached, the invoices open as usual', async ({ context }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    const page = await openWith(context, ['001', '002', '003']);
    await connect(page);
    google.reachable = false;
    const checked = page.waitForEvent('requestfailed', (request) => request.url().startsWith('https://accounts.'));
    await anHourLater(context, page);
    await checked;
    await invoiceLink(page, '002').click();
    await expect(page.getByRole('article', { name: 'Faktura 002' })).toBeVisible();
    expect(google.signIns).toHaveLength(1);
  });

  test('another computer asks which invoices to keep, and keeps the others too', async ({ context, browser }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    await connect(await openWith(context, ['001', '002', '003', '004']));

    const second = await browser.newContext({ locale: 'cs-CZ' });
    await fixClock(second);
    await google.serve(second);
    const page = await openWith(second, ['007', '008', '009']);
    await connectButton(page).click();
    await expect(notice(page).getByRole('alert')).toContainText('Na Google Disku jsou jiné faktury než tady.');
    await expect(notice(page)).toContainText('jen tady: 007, 008, 009; jen na Disku: 001, 002');
    const download = page.waitForEvent('download');
    await notice(page).getByRole('button', { name: 'Nechat tyhle Faktury z Google Disku' }).click();
    expect((await download).suggestedFilename()).toBe('invoo-faktury-z-tohohle-zarizeni-2026-09-02.json');
    await expect(invoiceLink(page, '001')).toBeVisible();
    await expect(invoiceLink(page, '007')).toHaveCount(0);
    expect(numbersOn(google.drive)).toEqual([['001', '002', '003', '004']]);
    await second.close();
  });
});

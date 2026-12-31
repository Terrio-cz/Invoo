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
  /** How long the sign-in page takes to answer, ms. */
  delay = 0;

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
      await new Promise((resolve) => setTimeout(resolve, this.delay));
      const body = `<script>location.replace(${JSON.stringify(back)})</script>`;
      // The browser may have given the sign-in up meanwhile.
      await route.fulfill({ contentType: 'text/html', body }).catch(() => undefined);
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
    expect(await page.evaluate(() => localStorage.getItem('invoo.drive.offer.v1'))).toBe('closed');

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

  test('a sign-in page that answers late takes no typed text away', async ({ context }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    const page = await openWith(context, ['001', '002', '003']);
    await connect(page);
    google.delay = 15_000;
    const left = page.waitForRequest(
      (request) => request.isNavigationRequest() && request.url().includes('/o/oauth2/'),
    );
    // The reload ends only once the app is shown.
    await anHourLater(context, page);
    await left;
    const started = Date.now();
    await expect(invoiceLink(page, '002')).toBeVisible({ timeout: 13_000 });
    await expect(notice(page).getByRole('button')).toHaveText(['Přihlásit se znovu']);
    await page.goto(`${appUrl}#upravit-002`);
    const note = page.getByLabel('Text pod součtem');
    await note.fill('Rozepsaná poznámka');
    await page.waitForTimeout(Math.max(0, 17_000 - (Date.now() - started)));
    await expect(note).toHaveValue('Rozepsaná poznámka');
    expect(page.url()).toBe(`${appUrl}#upravit-002`);
    expect(google.signIns).toEqual(['consent select_account', 'none']);
  });

  test('coming back to a new invoice being written does not leave for Google', async ({ context }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    const page = await openWith(context, ['001', '002', '003']);
    await connect(page);
    await page.goto(`${appUrl}#nova-faktura`);
    const checks: string[] = [];
    page.on('request', (request) => {
      if (request.url().startsWith('https://accounts.google.com/')) checks.push(request.url());
    });
    await context.clock.setFixedTime(new Date('2026-09-02T11:00:00+02:00'));
    const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await comeBack();
    // Longer than the check of Google may take.
    await page.waitForTimeout(3_000);
    expect(checks).toEqual([]);
    expect(page.url()).toBe(`${appUrl}#nova-faktura`);

    await page.goto(`${appUrl}#faktury`);
    await expect.poll(() => google.signIns).toEqual(['consent select_account', 'none']);
  });

  test('invoices deleted on Google Drive are saved there again after a click', async ({ context }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    const page = await openWith(context, ['001', '002', '003']);
    await connect(page);
    for (const file of google.drive.files) file.trashed = true;
    await page.reload();
    await expect(notice(page)).toContainText('Faktury na Google Disku někdo smazal. Tady je pořád máš.');
    await notice(page).getByRole('button', { name: 'Uložit je tam znovu' }).click();
    await expect(notice(page)).toHaveCount(0);
    // The deleted file stays as it is, and a new one gets the invoices.
    const all = ['001', '002', '003'];
    await expect.poll(() => numbersOn(google.drive)).toEqual([all, all]);
  });

  test('another account is used only after the user says so', async ({ context }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    const page = await openWith(context, ['001', '002', '003']);
    await connect(page);
    google.answer = { account: 'petr' };
    await anHourLater(context, page);
    await expect(notice(page)).toContainText(
      'Tohle je jiný účet Google (petr@example.test). Faktury máš v účtu jana@example.test.',
    );
    expect(google.drive.files.map((file) => file.owner)).toEqual(['jana']);
    await notice(page).getByRole('button', { name: 'Použít tenhle účet' }).click();
    await expect(notice(page)).toHaveCount(0);
    expect(google.drive.files.map((file) => file.owner)).toEqual(['jana', 'petr']);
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
    const choices = notice(page).getByRole('listitem');
    await expect(choices).toHaveCount(2);
    await expect(choices.first()).toContainText('Zmizí 3 faktury: 007, 008, 009.');
    await expect(choices.last()).toContainText('Zmizí 4 faktury: 001, 002, 003 a další 1.');
    const download = page.waitForEvent('download');
    await notice(page).getByRole('button', { name: 'Nechat tyhle Faktury z Google Disku' }).click();
    expect((await download).suggestedFilename()).toBe('invoo-faktury-z-tohohle-zarizeni-2026-09-02.json');
    await expect(invoiceLink(page, '001')).toBeVisible();
    await expect(invoiceLink(page, '007')).toHaveCount(0);
    expect(numbersOn(google.drive)).toEqual([['001', '002', '003', '004']]);
    await second.close();
  });
});

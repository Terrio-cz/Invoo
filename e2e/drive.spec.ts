import { rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { build, preview, type PreviewServer } from 'vite';
import { emptyAppData } from '../src/storage/appData';
import { DATA_KEY } from '../src/storage/appDataStorage';
import { DRIVE_SCOPE } from '../src/storage/driveSignIn';
import { FakeDrive } from '../src/test/fakeDrive';
import { fixtureInvoice, fixtureProfile } from '../src/test/invoiceFixture';
import { editor } from './forms';
import { expectSheetUnderText, HELD_UPRIGHT } from './sheet';
import { listPage } from './listPage';
import { reportsPage } from './reportsPage';
import { expect, prepareContext, test } from './test';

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
  /** The sign-in page answers once this is done. */
  gate: Promise<void> = Promise.resolve();
  /** Sign-in pages answered, or given up by the browser meanwhile. */
  answers = 0;
  /** The checks whether Google answers: how many came, how many before the access ran out, and when the last one did. */
  checks = 0;
  checksWithAccess = 0;
  checkedAt = 0;

  constructor(readonly drive: FakeDrive) {}

  async serve(context: BrowserContext): Promise<void> {
    await context.route('https://accounts.google.com/**', async (route) => {
      if (!route.request().isNavigationRequest()) {
        this.checks += 1;
        this.checkedAt = Date.now();
      }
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
      await this.gate;
      const body = `<script>location.replace(${JSON.stringify(back)})</script>`;
      // The browser may have given the sign-in up meanwhile.
      await route.fulfill({ contentType: 'text/html', body }).catch(() => undefined);
      this.answers += 1;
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

/** Opens the list of invoices over this data. */
async function openOver(context: BrowserContext, data: object): Promise<Page> {
  const page = await context.newPage();
  await page.goto(appUrl);
  await page.evaluate(([key, stored]) => localStorage.setItem(key, stored), [DATA_KEY, JSON.stringify(data)] as const);
  await page.goto(`${appUrl}#faktury`);
  await page.reload();
  return page;
}

/** Opens the list of invoices over these. */
function openWith(context: BrowserContext, numbers: string[]): Promise<Page> {
  return openOver(context, withInvoices(...numbers));
}

function outsideHosts(page: Page): Set<string> {
  const hosts = new Set<string>();
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== new URL(appUrl).origin) hosts.add(url.origin);
  });
  return hosts;
}

const FAKTUROID_EXPORT = join(import.meta.dirname, 'fixtures', 'fakturoid.csv');
const CONNECTED = 'Hotovo. Faktury se teď samy ukládají na tvůj Google Disk.';
const connectButton = (page: Page) => page.getByRole('button', { name: 'Zálohovat na Google Disk' });
const googleDisk = (page: Page) => page.getByRole('region', { name: 'Google Disk', exact: true });
const notice = (page: Page) => googleDisk(page).filter({ hasNot: page.getByRole('heading') });
/** Google Drive in Settings. */
const driveCard = (page: Page) => googleDisk(page).filter({ has: page.getByRole('heading') });
const offer = (page: Page) => page.getByRole('region', { name: 'Ať o faktury nepřijdeš' });
const backupReminder = (page: Page) => page.getByRole('region', { name: 'Připomenutí zálohy' });
const fileCard = (page: Page) =>
  page.getByRole('region', { name: 'Připojený soubor' }).filter({ has: page.getByRole('heading') });
const returning = (page: Page) => page.getByText('Už máš faktury na Google Disku?');
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
/**
 * Waits for the sign-ins the app makes by itself. It gives up on a Google that answers late, as a loaded PC makes the
 * fake one do, and asks again only at its next look. So the tab is shown again, but only after the app has asked
 * without that since the access ran out, and has had its time to give up.
 */
async function renewed(page: Page, google: Google, signIns: (string | null)[]): Promise<void> {
  await expect
    .poll(async () => {
      // The page may be leaving for Google at this very moment.
      const gaveUp = google.checks > google.checksWithAccess && Date.now() - google.checkedAt > 3_000;
      if (google.signIns.length < signIns.length && gaveUp) await comeBack(page).catch(() => undefined);
      return google.signIns;
    })
    .toEqual(signIns);
}
/** The checks whether Google answers, which come before every renewal without the user. */
function googleChecks(page: Page): string[] {
  const checks: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith('https://accounts.google.com/')) checks.push(request.url());
  });
  return checks;
}
/**
 * Ends once a look of the app that began before it has sent what it sends: the link is read from the database behind
 * the app's own read, and the request to Google's data leaves after the app's check of Google.
 */
const looked = (page: Page) =>
  page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const fail = (reason: string) => reject(new Error(`looked(): ${reason}`));
      const opening = indexedDB.open('invoo');
      // A database made here would have no store and spoil the app's.
      opening.onupgradeneeded = () => opening.transaction!.abort();
      opening.onblocked = () => fail('opening the database is blocked');
      opening.onerror = () => fail(`no database of the app: ${opening.error?.message}`);
      opening.onsuccess = () => {
        const database = opening.result;
        try {
          const store = database.objectStoreNames[0]!;
          const reading = database.transaction(store);
          reading.objectStore(store).count();
          reading.oncomplete = () => {
            database.close();
            resolve();
          };
          reading.onabort = () => {
            database.close();
            fail(`reading was aborted: ${reading.error?.message}`);
          };
        } catch (error) {
          database.close();
          fail(String(error));
        }
      };
    });
    await fetch('https://www.googleapis.com/').catch(() => undefined);
  });
const invoiceLink = (page: Page, number: string) => listPage.openInvoice(page, number);
/** The list's heading says how the money stands, not "Faktury". */
const listHeading = (page: Page) => page.getByRole('main').getByRole('heading', { level: 1 });
const dataPoint = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title });
const numbersOn = (drive: FakeDrive) =>
  drive.files.map((file) =>
    (JSON.parse(file.content) as { invoices: { number: string }[] }).invoices.map((i) => i.number),
  );

/**
 * Signs in by this button. The message is said once the app is back from Google, two page loads later, so its wait
 * begins only when the app is shown again.
 */
async function signInBy(page: Page, button: Locator): Promise<void> {
  const back = page.waitForRequest((request) => request.isNavigationRequest() && request.url().startsWith(appUrl));
  await button.click();
  await back;
  // Google's page has no main.
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByText(CONNECTED)).toBeVisible();
}

const connect = (page: Page) => signInBy(page, connectButton(page));

async function accessRunsOut(context: BrowserContext, google: Google): Promise<void> {
  google.checksWithAccess = google.checks;
  await context.clock.setFixedTime(new Date('2026-09-02T11:00:00+02:00'));
}

async function anHourLater(context: BrowserContext, page: Page, google: Google): Promise<void> {
  await accessRunsOut(context, google);
  await page.reload();
}

test('the usual build does not offer Google Drive away from the address Google knows', async ({ page, baseURL }) => {
  appUrl = baseURL ?? '';
  const other = await openWith(page.context(), ['001', '002', '003']);
  await expect(other.getByRole('button', { name: 'Stáhnout zálohu' })).toBeVisible();
  await expect(connectButton(other)).toHaveCount(0);
});

test('the usual build says nothing about Google Drive anywhere', async ({ page, baseURL }) => {
  appUrl = baseURL ?? '';
  const google = /Google|Soukromí|Další možnosti/;
  // The landing page and the empty list of a browser without any data.
  await page.goto(`${appUrl}#uvod`);
  await expect(page.getByRole('heading', { name: 'Splatnost hlídáme. Do faktur ti nekoukáme.' })).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText('Invoo nemá server a faktury nikam neposílá.');
  await expect(page.getByRole('contentinfo')).toContainText('s daty jen u tebe.');
  await expect(page.getByText('Faktury zůstávají v tvém prohlížeči a Invoo pohlídá')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Data jen u tebe' })).toBeVisible();
  await expect(dataPoint(page, 'Data jen u tebe')).toBeVisible();
  await expect(page.getByText(google)).toHaveCount(0);
  await page.goto(`${appUrl}#faktury`);
  await expect(page.getByRole('heading', { name: 'Zatím je tu klid' })).toBeVisible();
  await expect(page.getByText(google)).toHaveCount(0);
  // The list after the first invoice, and Settings.
  const list = await openWith(page.context(), ['001']);
  await expect(invoiceLink(list, '001')).toBeVisible();
  await expect(list.getByText(google)).toHaveCount(0);
  await list.goto(`${appUrl}#nastaveni`);
  await expect(fileCard(list)).toBeVisible();
  await expect(list.getByText('Zůstane jen v tomto prohlížeči, v záloze a v připojeném souboru.')).toBeVisible();
  // The file on the disk has always named the folders of other services, Google Drive among them.
  await expect(list.getByText(/Google Disk|Soukromí|Další možnosti/)).toHaveCount(0);
});

for (const width of [360, 768, 1280]) {
  test(`one sky goes from the top of the list through a notice into the board at ${width} px`, async ({
    page,
    baseURL,
  }) => {
    appUrl = baseURL ?? '';
    await page.setViewportSize({ width, height: 800 });
    // From 5 invoices the reminder stands above the list.
    const list = await openWith(page.context(), ['001', '002', '003', '004', '005']);
    await list.setViewportSize({ width, height: 800 });
    await expect(backupReminder(list)).toBeVisible();
    const notices = list.locator('.notices');
    const board = list.locator('.board');
    const above = (await notices.boundingBox())!;
    expect(above.y).toBe(0);
    expect((await board.boundingBox())!.y).toBeCloseTo(above.height, 0);
    // The board starts with the colour the notices stand on.
    const colour = await notices.evaluate((node) => getComputedStyle(node).backgroundColor);
    expect(colour).not.toBe('rgba(0, 0, 0, 0)');
    await expect(board).toHaveCSS(
      'background-image',
      new RegExp(`^linear-gradient\\(${colour.replace(/[()]/g, '\\$&')}`),
    );
  });
}

test.describe('with Google Drive', () => {
  test.beforeAll(() => {
    appUrl = `http://127.0.0.1:${(server.httpServer.address() as AddressInfo).port}/`;
  });

  test.describe('on the drawn sheet', () => {
    test.use({ sheet3d: true });

    for (const [width, height] of HELD_UPRIGHT) {
      test(`the drawn sheet begins under the line about Google Drive at ${width} x ${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.goto(`${appUrl}#uvod`);
        await expect(returning(page)).toBeVisible();
        await expectSheetUnderText(page);
      });
    }
  });

  test('the only invoice is on the first phone screen, and the offer of Google Drive stands under it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const list = await openWith(page.context(), ['001']);
    await list.setViewportSize({ width: 375, height: 812 });
    await expect(offer(list)).toBeVisible();
    const row = (await list.locator('.invoice-row').boundingBox())!;
    const raised = (await list.locator('.tabbar__new span').boundingBox())!;
    expect(row.y + row.height).toBeLessThanOrEqual(raised.y);
    expect((await offer(list).boundingBox())!.y).toBeGreaterThan(row.y);
    await list.emulateMedia({ media: 'print' });
    await expect(list.locator('.invoice-row')).toBeVisible();
    await expect(offer(list)).toBeHidden();
  });

  test('one click saves the invoices there, and after an hour it goes on without another', async ({ context }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    const page = await openWith(context, ['001', '002', '003']);
    const hosts = outsideHosts(page);
    await page.reload();
    // With three invoices and no backup the reminder offers it, and the card of the first invoice keeps away.
    await expect(backupReminder(page).getByRole('button').first()).toHaveText('Zálohovat na Google Disk');
    await expect(offer(page)).toHaveCount(0);
    expect([...hosts]).toEqual([]);

    await connect(page);
    expect(numbersOn(google.drive)).toEqual([['001', '002', '003']]);
    expect(page.url()).toBe(`${appUrl}#faktury`);
    await expect(backupReminder(page)).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('invoo.drive.offer.v1'))).toBe('closed');

    await anHourLater(context, page, google);
    await renewed(page, google, ['select_account', 'none']);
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
    await anHourLater(context, page, google);
    await renewed(page, google, ['select_account', 'none']);
    await expect(notice(page)).toContainText('Google chce, aby ses znovu přihlásil. Faktury zatím ukládám jen tady.');
    await page.reload();
    await expect(notice(page).getByRole('button')).toHaveText(['Přihlásit se znovu']);
    expect(google.signIns).toEqual(['select_account', 'none']);

    google.answer = { account: 'jana' };
    await signInBy(page, notice(page).getByRole('button'));
    await expect(notice(page)).toHaveCount(0);
  });

  test('when Google cannot be reached, the invoices open as usual', async ({ context }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    const page = await openWith(context, ['001', '002', '003']);
    await connect(page);
    google.reachable = false;
    const checked = page.waitForEvent('requestfailed', (request) => request.url().startsWith('https://accounts.'));
    await anHourLater(context, page, google);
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
    let answer = () => {};
    google.gate = new Promise((resolve) => (answer = resolve));
    const left = page.waitForRequest(
      (request) => request.isNavigationRequest() && request.url().includes('/o/oauth2/'),
    );
    // The reload ends only once the app is shown.
    await anHourLater(context, page, google);
    await renewed(page, google, ['select_account', 'none']);
    await left;
    await expect(invoiceLink(page, '002')).toBeVisible();
    await expect(notice(page).getByRole('button')).toHaveText(['Přihlásit se znovu']);
    await page.goto(`${appUrl}#upravit-002`);
    await editor.openMore(page);
    const note = editor.note(page);
    await note.fill('Rozepsaná poznámka');
    const answered = google.answers;
    answer();
    await expect.poll(() => google.answers).toBe(answered + 1);
    await looked(page);
    await expect(note).toHaveValue('Rozepsaná poznámka');
    expect(page.url()).toBe(`${appUrl}#upravit-002`);
    expect(google.signIns).toEqual(['select_account', 'none']);
  });

  test('coming back to a new invoice being written does not leave for Google', async ({ context }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    const page = await openWith(context, ['001', '002', '003']);
    await connect(page);
    await page.goto(`${appUrl}#nova-faktura`);
    await expect(editor.customerName(page)).toBeVisible();
    const checks = googleChecks(page);
    await accessRunsOut(context, google);
    await comeBack(page);
    await looked(page);
    expect(checks).toEqual([]);
    expect(page.url()).toBe(`${appUrl}#nova-faktura`);

    await page.goto(`${appUrl}#faktury`);
    await renewed(page, google, ['select_account', 'none']);
  });

  test('a sentence begun on the landing page keeps the page from leaving for Google', async ({ context }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    const page = await openWith(context, ['001']);
    await connect(page);
    await page.goto(`${appUrl}#uvod`);
    const what = page.getByRole('textbox', { name: 'Za co fakturuješ', exact: true });
    await what.fill('káva');
    await what.blur();
    const checks = googleChecks(page);
    await accessRunsOut(context, google);
    await comeBack(page);
    await looked(page);
    expect(checks).toEqual([]);
    await expect(what).toHaveValue('káva');

    await what.fill('');
    const price = page.getByRole('textbox', { name: 'Kolik korun', exact: true });
    await price.fill('abc');
    await price.blur();
    await comeBack(page);
    await looked(page);
    expect(checks).toEqual([]);

    await price.fill('');
    await price.blur();
    await comeBack(page);
    await renewed(page, google, ['select_account', 'none']);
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
    await anHourLater(context, page, google);
    await renewed(page, google, ['select_account', 'none']);
    await expect(notice(page)).toContainText(
      'Tohle je jiný účet Google (petr@example.test). Faktury máš v účtu jana@example.test.',
    );
    expect(google.drive.files.map((file) => file.owner)).toEqual(['jana']);
    await notice(page).getByRole('button', { name: 'Použít tenhle účet' }).click();
    // The notice steps back as soon as the work begins.
    await expect.poll(() => google.drive.files.map((file) => file.owner)).toEqual(['jana', 'petr']);
    await expect(notice(page)).toHaveCount(0);
  });

  test('the offer after the first invoice goes away for good with "Teď ne"', async ({ context }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    const page = await openWith(context, ['001']);
    await expect(offer(page)).toContainText('Přihlásíš se ke Googlu a faktury se pak ukládají samy.');
    await expect(backupReminder(page)).toHaveCount(0);
    await offer(page).getByRole('button', { name: 'Teď ne' }).press('Enter');
    await expect(offer(page)).toHaveCount(0);
    await expect(listHeading(page)).toBeFocused();

    await page.reload();
    await expect(invoiceLink(page, '001')).toBeVisible();
    await expect(offer(page)).toHaveCount(0);
    // Settings still have it for whoever changes their mind.
    await page.goto(`${appUrl}#nastaveni`);
    await expect(driveCard(page).getByRole('button', { name: 'Zálohovat na Google Disk' })).toBeVisible();
    expect(google.signIns).toEqual([]);
    expect(google.drive.requests).toEqual([]);
  });

  test('a computer without invoices gets to the ones on Google Drive from the landing page', async ({
    context,
    browser,
  }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    await connect(await openWith(context, ['001', '002']));

    const second = await browser.newContext({ locale: 'cs-CZ' });
    await prepareContext(second);
    await google.serve(second);
    const page = await second.newPage();
    await page.goto(`${appUrl}#faktury`);
    await expect(page.getByRole('heading', { name: 'Zatím je tu klid' })).toBeVisible();
    await expect(returning(page).getByRole('button', { name: 'Přihlásit se' })).toBeVisible();

    await page.goto(`${appUrl}#uvod`);
    await expect(page.getByRole('heading', { name: 'Tvoje faktury k nám nikdy nejdou.' })).toBeVisible();
    // Nothing here says that the data is only in the browser: with the Drive connected it would not be true.
    await expect(page.getByText('Faktury zůstávají u tebe a Invoo pohlídá')).toBeVisible();
    await expect(page.getByRole('contentinfo')).toContainText('s daty u tebe.');
    await expect(dataPoint(page, 'Data u tebe')).toBeVisible();
    await expect(page.getByRole('main').getByText(/jen u tebe|jen v prohlížeči|v tvém prohlížeči a Invoo/)).toHaveCount(
      0,
    );
    // Until it is connected, the data is nowhere else.
    await expect(page.getByRole('link', { name: 'Data jen u tebe' })).toBeVisible();
    await page.getByText('Kde jsou moje faktury uložené?').click();
    await expect(page.getByText('Když si v nastavení připojíš svůj Google Disk, ukládají se i tam')).toBeVisible();
    const privacy = page.getByRole('contentinfo').getByRole('link', { name: 'Soukromí' });
    await expect(privacy).toHaveAttribute('href', './soukromi.html');
    expect((await page.request.get(`${appUrl}soukromi.html`)).ok()).toBe(true);
    expect(google.signIns).toHaveLength(1);

    await returning(page).getByRole('button', { name: 'Přihlásit se' }).click();
    await expect(invoiceLink(page, '001')).toBeVisible();
    await expect(invoiceLink(page, '002')).toBeVisible();
    expect(page.url()).toBe(`${appUrl}#faktury`);
    await expect(notice(page)).toHaveCount(0);
    await expect(offer(page)).toHaveCount(0);
    expect(numbersOn(google.drive)).toEqual([['001', '002']]);
    await second.close();
  });

  test('disconnecting in Settings forgets Google Drive here, and connecting again goes on with the same invoices', async ({
    context,
  }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    const page = await openWith(context, ['001', '002', '003']);
    await connect(page);
    await page.goto(`${appUrl}#nastaveni`);
    const card = driveCard(page);
    await expect(card).toContainText('Tvoje faktury se samy ukládají na tvůj Google Disk.');
    await expect(card).toContainText('Účet jana@example.test.');
    await expect(page.getByText('Všechno je uložené v tomhle prohlížeči a na tvém Google Disku')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Data u tebe a na Disku' })).toBeAttached();
    await expect(page.getByText('v připojeném souboru nebo na tvém Google Disku.')).toBeVisible();
    await expect(fileCard(page)).toBeHidden();

    await card.getByRole('button', { name: 'Odpojit Google Disk' }).press('Enter');
    await expect(page.getByText('Odpojeno. Faktury zůstaly tady i na Disku.')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Zálohovat na Google Disk' })).toBeVisible();
    await expect(card.getByRole('heading')).toBeFocused();
    await expect(page.getByText('Všechno je uložené jen v tomhle prohlížeči')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Data jen u tebe' })).toBeAttached();
    const kept = () => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('invoo.drive.')));
    expect(await kept()).toEqual(['invoo.drive.offer.v1']);

    // Nothing signs in by itself afterwards, and nothing more is sent.
    const sent = google.drive.requests.length;
    await anHourLater(context, page, google);
    await expect(card.getByRole('button', { name: 'Zálohovat na Google Disk' })).toBeVisible();
    await page.goto(`${appUrl}#faktury`);
    await expect(invoiceLink(page, '001')).toBeVisible();
    await expect(notice(page)).toHaveCount(0);
    expect(google.signIns).toEqual(['select_account']);
    expect(google.drive.requests).toHaveLength(sent);

    await page.goto(`${appUrl}#nastaveni`);
    await signInBy(page, card.getByRole('button', { name: 'Zálohovat na Google Disk' }));
    expect(page.url()).toBe(`${appUrl}#nastaveni`);
    expect(google.signIns).toEqual(['select_account', 'select_account']);
    expect(numbersOn(google.drive)).toEqual([['001', '002', '003']]);
    await expect(card.getByRole('button', { name: 'Odpojit Google Disk' })).toBeVisible();
  });

  test('a file on the disk waits under "Další možnosti" and works as before', async ({ context }) => {
    // The picker cannot be driven from a test; the stand-in returns a real handle, as in linkedFile.spec.ts.
    await context.addInitScript(() => {
      const pick = async () => (await navigator.storage.getDirectory()).getFileHandle('data.json', { create: true });
      Object.assign(window, { showSaveFilePicker: pick, showOpenFilePicker: async () => [await pick()] });
    });
    const google = new Google(new FakeDrive());
    await google.serve(context);
    const page = await openWith(context, ['001']);
    await page.goto(`${appUrl}#nastaveni`);
    await expect(driveCard(page).getByRole('button', { name: 'Zálohovat na Google Disk' })).toBeVisible();
    await expect(fileCard(page)).toBeHidden();

    await page.getByText('Další možnosti').click();
    await fileCard(page).getByRole('button', { name: 'Založit nový soubor' }).click();
    await expect(fileCard(page)).toContainText('Připojený soubor: data.json. Naposledy uloženo');
    await expect(driveCard(page)).toContainText('Teď se ukládají do souboru data.json.');

    // Once a file is linked it is in plain sight, and nothing is offered on the list any more.
    await page.reload();
    await expect(fileCard(page)).toContainText('Připojený soubor: data.json. Naposledy uloženo');
    // Unlinked from the keyboard: the card stays where it was, and the focus on it.
    await fileCard(page).getByRole('button', { name: 'Odpojit soubor' }).press('Enter');
    await expect(fileCard(page).getByRole('button', { name: 'Založit nový soubor' })).toBeVisible();
    await expect(fileCard(page).getByRole('heading')).toBeFocused();
    await expect(fileCard(page).getByRole('heading')).toBeVisible();
    await fileCard(page).getByRole('button', { name: 'Připojit existující soubor' }).click();
    await expect(fileCard(page)).toContainText('Připojený soubor: data.json.');
    await page.goto(`${appUrl}#faktury`);
    await expect(invoiceLink(page, '001')).toBeVisible();
    await expect(offer(page)).toHaveCount(0);
    expect(google.signIns).toEqual([]);
    expect(google.drive.requests).toEqual([]);
  });

  test('what the user has begun and not finished is not taken away when the access runs out', async ({ context }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    const page = await openWith(context, ['001', '002', '003']);
    await connect(page);
    const checks = googleChecks(page);
    /** The user comes back to the tab, and the page stays. */
    const staysAfterComingBack = async (hash: string) => {
      const before = checks.length;
      await comeBack(page);
      await looked(page);
      expect(checks).toHaveLength(before);
      expect(page.url()).toBe(`${appUrl}${hash}`);
    };

    // A backup picked for a restore that waits for its answer.
    await page.goto(`${appUrl}#nastaveni`);
    await page.locator('#restore-file').setInputFiles({
      name: 'invoo-zaloha.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(withInvoices('007'))),
    });
    const question = page.getByText('Obnovit data? Přepíše to všechno, co je teď uložené.');
    await expect(question).toContainText('Změní se i faktury na Google Disku.');
    await accessRunsOut(context, google);
    await staysAfterComingBack('#nastaveni');
    await expect(question).toBeVisible();
    await page.getByRole('button', { name: 'Zrušit', exact: true }).click();

    // A Fakturoid export whose preview waits for its answer.
    const card = page.getByRole('region', { name: 'Import z Fakturoidu' });
    await card.getByLabel('Vybrat soubor z Fakturoidu').setInputFiles(FAKTUROID_EXPORT);
    const preview = card.getByRole('heading', { level: 3 });
    await expect(preview).toBeFocused();
    await staysAfterComingBack('#nastaveni');
    await expect(preview).toBeVisible();

    await card.getByRole('button', { name: /^(Zrušit|Zavřít)$/ }).click();
    await comeBack(page);
    await renewed(page, google, ['select_account', 'none']);
  });

  test('a period picked in a panel stands in no way, and is there again after the access was renewed', async ({
    context,
    browser,
  }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    const payer = withInvoices('001', '002', '003');
    const page = await openOver(context, { ...payer, supplier: fixtureProfile({ vatPayer: true }) });
    const exportPanel = page.locator('details.accountant-export');
    const vatPanel = page.locator('details.vat-summary');
    const incomePanel = page.locator('details.income-summary');
    await reportsPage.link(page).click();

    // Before the Drive is connected: a picked period does not keep the page from leaving for Google.
    await exportPanel.locator('summary').click();
    await exportPanel.getByLabel('Období').selectOption({ label: 'Rok' });
    await exportPanel.getByLabel('Podle data').selectOption({ label: 'Vystavení' });
    await listHeading(page).click();
    await connect(page);
    await expect(exportPanel).toHaveAttribute('open', '');
    await expect(exportPanel.getByLabel('Období')).toHaveValue('year');
    await expect(exportPanel.getByLabel('Podle data')).toHaveValue('issueDate');

    await vatPanel.locator('summary').click();
    await vatPanel.getByRole('button', { name: 'Čtvrtletně' }).click();
    await vatPanel.getByLabel('Období').selectOption('2026-Q3');
    await incomePanel.locator('summary').click();
    await incomePanel.getByLabel('Sazba paušálu').selectOption('40');
    await incomePanel.getByLabel('Rok').selectOption('2025');
    await listHeading(page).click();

    // Newer invoices from another computer are taken meanwhile: nothing here is begun and unfinished.
    const second = await browser.newContext({ locale: 'cs-CZ' });
    await prepareContext(second);
    await google.serve(second);
    const other = await second.newPage();
    await other.goto(`${appUrl}#faktury`);
    await returning(other).getByRole('button', { name: 'Přihlásit se' }).click();
    await other.getByRole('button', { name: 'Označit fakturu 002 jako zaplacenou' }).click();
    await expect.poll(() => google.drive.files[0]?.content ?? '').toContain('"paid":true');
    await second.close();
    await comeBack(page);
    await listPage.open(page);
    await expect(page.getByRole('button', { name: 'Vrátit fakturu 002 mezi nezaplacené' })).toBeVisible();
    await expect(notice(page)).toHaveCount(0);
    await reportsPage.link(page).click();

    // An hour later the page leaves for Google by itself and opens anew: every pick is there again.
    await accessRunsOut(context, google);
    await comeBack(page);
    await renewed(page, google, ['select_account', 'select_account', 'none']);
    await expect(reportsPage.heading(page)).toBeVisible();
    await expect(exportPanel).toHaveAttribute('open', '');
    await expect(exportPanel.getByLabel('Období')).toHaveValue('year');
    await expect(vatPanel).toHaveAttribute('open', '');
    await expect(vatPanel.getByRole('button', { name: 'Čtvrtletně' })).toHaveAttribute('aria-pressed', 'true');
    await expect(vatPanel.getByLabel('Období')).toHaveValue('2026-Q3');
    await expect(incomePanel).toHaveAttribute('open', '');
    await expect(incomePanel.getByLabel('Rok')).toHaveValue('2025');
    await expect(incomePanel.getByLabel('Sazba paušálu')).toHaveValue('40');
    // A panel closed by the user stays closed as well.
    await exportPanel.locator('summary').click();
    // The browser tells the page about the closing a moment after it.
    const kept = () => page.evaluate(() => sessionStorage.getItem('invoo.panel.accountantExport'));
    await expect.poll(kept).toContain('"open":false');
    await page.reload();
    await expect(reportsPage.heading(page)).toBeVisible();
    await expect(exportPanel).not.toHaveAttribute('open');
    await expect(vatPanel).toHaveAttribute('open', '');
  });

  test('another computer asks which invoices to keep, and keeps the others too', async ({ context, browser }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    await connect(await openWith(context, ['001', '002', '003', '004']));

    const second = await browser.newContext({ locale: 'cs-CZ' });
    await prepareContext(second);
    await google.serve(second);
    const page = await openWith(second, ['007', '008', '009']);
    await connectButton(page).click();
    await expect(notice(page).getByRole('alert')).toContainText('Na Google Disku jsou jiné faktury než tady.');
    // Nothing is sent there before the answer, and the page says so instead of promising it.
    await expect(page.getByText('Google Disk je připojený. Ještě vyber, které faktury chceš nechat.')).toBeVisible();
    await expect(page.getByText('Faktury tam pošlu, jakmile to půjde.')).toHaveCount(0);
    // While the question waits it is the one highlighted step: "Nová faktura" steps back, in the header and below.
    const orange = 'rgb(255, 91, 31)';
    const inHeader = page.getByRole('banner').getByRole('link', { name: 'Nová faktura' });
    await expect(inHeader).not.toHaveCSS('background-color', orange);
    await page.setViewportSize({ width: 360, height: 800 });
    await expect(page.locator('.tabbar__new span')).not.toHaveCSS('background-color', orange);
    await page.setViewportSize({ width: 1280, height: 720 });
    const choices = notice(page).getByRole('listitem');
    await expect(choices).toHaveCount(2);
    await expect(choices.first()).toContainText('4 faktury, poslední 004 z 02. 09. 2026');
    await expect(choices.first()).toContainText('Zmizí 3 faktury: 007, 008, 009.');
    await expect(choices.last()).toContainText('3 faktury, poslední 009 z 02. 09. 2026');
    await expect(choices.last()).toContainText('Zmizí 4 faktury: 001, 002, 003 a další 1.');
    // Put off and taken up again from the keyboard: the focus stays with what the user does.
    await notice(page).getByRole('button', { name: 'Rozhodnout později' }).press('Enter');
    await expect(notice(page).getByRole('button', { name: 'Rozhodnout teď' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(notice(page).getByRole('list', { name: 'Faktury na výběr' })).toBeFocused();
    const download = page.waitForEvent('download');
    await notice(page).getByRole('button', { name: 'Nechat tyhle Faktury z Google Disku' }).click();
    expect((await download).suggestedFilename()).toBe('invoo-faktury-z-tohohle-zarizeni-2026-09-02.json');
    await expect(invoiceLink(page, '001')).toBeVisible();
    await expect(invoiceLink(page, '007')).toHaveCount(0);
    expect(numbersOn(google.drive)).toEqual([['001', '002', '003', '004']]);
    await second.close();
  });

  test('the first invoice of the month made on two computers is told apart by its customer', async ({
    context,
    browser,
  }) => {
    const google = new Google(new FakeDrive());
    await google.serve(context);
    await connect(await openWith(context, ['2026-12-001']));

    const second = await browser.newContext({ locale: 'cs-CZ' });
    await prepareContext(second);
    await google.serve(second);
    const mine = fixtureInvoice({ id: '2026-12-001', number: '2026-12-001' });
    const other = { ...mine, customer: { ...mine.customer, name: 'Jiný odběratel s.r.o.' } };
    const page = await openOver(second, { ...withInvoices(), invoices: [other] });
    await connectButton(page).click();
    const choices = notice(page).getByRole('listitem');
    await expect(choices).toHaveCount(2);
    await expect(choices.first()).toContainText('Faktury z Google Disku');
    await expect(choices.first()).toContainText(
      /Faktura 2026-12-001 je tu pro Odběratel Test a\.s\. na 8\s000,00\sKč\./,
    );
    await expect(choices.first()).toContainText('Přepíše se faktura 2026-12-001 z tohohle zařízení.');
    await expect(choices.last()).toContainText(
      /Faktura 2026-12-001 je tu pro Jiný odběratel s\.r\.o\. na 8\s000,00\sKč\./,
    );
    await second.close();
  });
});

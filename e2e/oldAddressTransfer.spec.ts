import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import { IMPORTED_ITEM_ID } from '../src/domain/importedItems';
import { importInvoices } from '../src/domain/importedRecords';
import { emptyAppData, type AppData } from '../src/storage/appData';
import { parseAppData } from '../src/storage/appDataSchema';
import { DATA_KEY, DRAFT_KEY, PREVIOUS_DATA_KEY } from '../src/storage/appDataStorage';
import { DRIVE_ACCESS_KEY } from '../src/storage/driveAccess';
import { SYNC_MARKER_KEY } from '../src/storage/syncMarker';
import { TRANSFER_MEMORY_KEY } from '../src/storage/transferMemory';
import { fixtureImported, fixtureInvoice, fixtureItem, fixtureProfile } from '../src/test/invoiceFixture';
import { expectDesignFonts } from './fontsLoaded';
import { detailPage } from './detailPage';
import { editor, saveInvoice } from './forms';
import { listPage } from './listPage';
import { APP_BUILD, buildOldAddress } from './oldAddressBuild';
import { expect, test } from './test';

// Both real addresses, each served from its own build; nothing leaves the computer.
const OLD = 'https://terrio-cz.github.io/Invoo/';
const NEW = 'https://invoo.cz/';
let movedBuild = '';

test.describe.configure({ mode: 'default' });
test.use({ serviceWorkers: 'block' });

test.beforeAll(async () => {
  movedBuild = await buildOldAddress('moved-transfer');
});

test.afterAll(() => rm(movedBuild, { recursive: true, force: true, maxRetries: 3 }));

/** Serves both addresses; returns what was asked of any other. */
async function serveAddresses(context: BrowserContext): Promise<string[]> {
  const elsewhere: string[] = [];
  await context.route('**/*', (route) => {
    const url = route.request().url();
    const [base, build] = url.startsWith(OLD) ? [OLD, movedBuild] : [NEW, APP_BUILD];
    if (!url.startsWith(base)) {
      elsewhere.push(url);
      return route.abort();
    }
    return route.fulfill({
      path: `${build}/${new URL(url).pathname.slice(new URL(base).pathname.length) || 'index.html'}`,
    });
  });
  return elsewhere;
}

/** Puts entries into the storage of an address through a page of it that runs no script of ours. */
async function store(context: BrowserContext, address: string, entries: Record<string, string>): Promise<void> {
  const page = await context.newPage();
  await page.route(address, (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto(address);
  await page.evaluate((all) => {
    for (const [key, value] of Object.entries(all)) localStorage.setItem(key, value);
  }, entries);
  await page.close();
}

const storedAt = (page: Page) => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)) as object);
const book = (...invoices: AppData['invoices']): AppData => ({
  ...emptyAppData(),
  supplier: fixtureProfile(),
  invoices,
});
/** 8 000,00 Kč and 1 500,00 Kč. */
const TWO = book(
  fixtureInvoice({ id: '2026-09-002', number: '2026-09-002', items: [fixtureItem('Kurz', '3', 50_000)] }),
  fixtureInvoice(),
);

const moveButton = (page: Page) => page.getByRole('button', { name: 'Přenést faktury na invoo.cz' });
const showInvoices = (page: Page) => page.getByRole('link', { name: 'Zobrazit faktury' });

/** Clicks the one button of the old address and returns the page it opens. */
async function moveInvoices(page: Page): Promise<Page> {
  const opened = page.waitForEvent('popup');
  await moveButton(page).click();
  return opened;
}

test('one click takes both invoices along', async ({ context, page }) => {
  await serveAddresses(context);
  await store(context, OLD, { [DATA_KEY]: JSON.stringify(TWO) });
  await page.goto(OLD);
  await expect(page.getByText('Máš tu 2 faktury.')).toBeVisible();
  await expectDesignFonts(page);
  // A font never travels without its licence.
  for (const name of ['Gabarito', 'Onest']) {
    expect(await readFile(`${movedBuild}/licenses/OFL-${name}.txt`, 'utf8')).toContain('SIL Open Font License');
  }
  const receiver = await moveInvoices(page);
  await expectDesignFonts(receiver);
  await expect(receiver.getByRole('status')).toHaveText('Hotovo, 2 faktury ze staré adresy jsou na invoo.cz.');
  await expect(page.getByRole('status')).toHaveText(
    'Hotovo, přenos na invoo.cz je za tebou. Tady zůstalo všechno taky.',
  );
  await showInvoices(receiver).click();
  await expect(receiver).toHaveURL(`${NEW}#faktury`);
  await expect(listPage.rowOf(receiver, '2026-09-001')).toContainText('8 000,00 Kč');
  await expect(listPage.rowOf(receiver, '2026-09-002')).toContainText('1 500,00 Kč');
});

test('the access to Google Drive stays at the old address, where nothing changes', async ({ context, page }) => {
  const elsewhere = await serveAddresses(context);
  const before = {
    [DATA_KEY]: JSON.stringify(TWO),
    [DRIVE_ACCESS_KEY]: JSON.stringify({ token: 'secret-token', expiresAt: 4e12, account: null }),
    [SYNC_MARKER_KEY]: 'secret-base',
  };
  await store(context, OLD, before);
  await page.goto(OLD);
  const receiver = await moveInvoices(page);
  await expect(receiver.getByRole('status')).toContainText('Tady ho připojíš v Nastavení.');
  await expect(page.getByText('Na invoo.cz ho připoj znovu v Nastavení.')).toBeVisible();
  expect(Object.keys(await storedAt(receiver)).sort()).toEqual([DATA_KEY, TRANSFER_MEMORY_KEY]);
  expect(JSON.stringify(await storedAt(receiver))).not.toContain('secret');
  expect(await storedAt(page)).toEqual(before);
  await showInvoices(receiver).click();
  await expect(listPage.rowOf(receiver, '2026-09-001')).toBeVisible();
  expect(elsewhere).toEqual([]);
});

test('an invoice already at the new address under the same number stays next to the one that came', async ({
  context,
  page,
}) => {
  await serveAddresses(context);
  const customer = { ...fixtureInvoice().customer, name: 'Zdejší s.r.o.' };
  await store(context, NEW, { [DATA_KEY]: JSON.stringify(book(fixtureInvoice({ customer }))) });
  await store(context, OLD, { [DATA_KEY]: JSON.stringify(book(fixtureInvoice())) });
  await page.goto(`${OLD}#faktura-2026-09-001`);
  const receiver = await moveInvoices(page);
  await expect(receiver.getByRole('listitem')).toHaveText('2026-09-001 (stará adresa)');
  await expect(receiver.getByText('Zákazník má každou z nich pod původním číslem')).toBeVisible();
  // The link leads to the invoice it meant, which has another id here.
  await showInvoices(receiver).click();
  await expect(receiver.getByRole('article', { name: 'Faktura 2026-09-001 (stará adresa)' })).toContainText(
    'Odběratel Test a.s.',
  );
  await receiver.goto(`${NEW}#faktury`);
  await expect(listPage.rowOf(receiver, '2026-09-001')).toContainText('Zdejší s.r.o.');
});

test('imported invoices renumbered in the editor are known when they come again', async ({ context, page }) => {
  await serveAddresses(context);
  const v1 = await readFile(join(import.meta.dirname, 'fixtures', 'backup-v1.json'), 'utf8');
  const fromFakturoid = fixtureImported({
    number: '2026-07-001',
    variableSymbol: '202607001',
    items: [fixtureItem('Vývoj webu', '1', 100_000, 0, IMPORTED_ITEM_ID.summary)],
  });
  const data = importInvoices(parseAppData(v1), [fromFakturoid], '2026-09-01T10:00:00.000Z');
  await store(context, OLD, { [DATA_KEY]: JSON.stringify(data) });
  await page.goto(OLD);
  const first = await moveInvoices(page);
  await expect(first.getByRole('status')).toHaveText('Hotovo, 2 faktury ze staré adresy jsou na invoo.cz.');
  for (const [id, number] of [
    ['2025-03-001', '2026-09-051'],
    ['2026-07-001', '2026-09-052'],
  ] as const) {
    await first.goto(`${NEW}#upravit-${id}`);
    await editor.openMore(first);
    await editor.number(first).fill(number);
    await saveInvoice(first);
    await expect(detailPage.paper(first, number)).toBeVisible();
  }
  const renumbered = await storedAt(first);
  await first.close();

  const again = await moveInvoices(page);
  await expect(again.getByRole('status')).toContainText('2 už tu byly, podruhé se nepřidaly.');
  expect(await storedAt(again)).toEqual(renumbered);
});

test('an import whose date was corrected in the editor comes again as a version that stays at the old address', async ({
  context,
  page,
}) => {
  await serveAddresses(context);
  const fromFakturoid = fixtureImported({
    number: '2026-07-001',
    variableSymbol: '202607001',
    items: [fixtureItem('Vývoj webu', '1', 100_000, 0, IMPORTED_ITEM_ID.summary)],
  });
  const data = importInvoices(book(), [fromFakturoid], '2026-09-01T10:00:00.000Z');
  await store(context, OLD, { [DATA_KEY]: JSON.stringify(data) });
  await page.goto(OLD);
  const first = await moveInvoices(page);
  await expect(first.getByRole('status')).toHaveText('Hotovo, 1 faktura ze staré adresy je na invoo.cz.');
  await first.goto(`${NEW}#upravit-2026-07-001`);
  await editor.openMore(first);
  await first.getByLabel('Datum vystavení').fill('2026-08-15');
  await saveInvoice(first);
  await expect(detailPage.paper(first, '2026-07-001')).toBeVisible();
  const corrected = await storedAt(first);
  await first.close();

  const again = await moveInvoices(page);
  await expect(again.getByRole('status')).toContainText(
    'Tyhle faktury už na invoo.cz byly, ale na staré adrese jsou jiné.',
  );
  await expect(again.getByRole('listitem')).toHaveText('2026-07-001');
  expect(await storedAt(again)).toEqual(corrected);
  await expect(page.getByRole('status')).toContainText('tahle jejich podoba zůstala jen tady');
  await expect(page.getByText('Starou ikonu odeber')).toBeHidden();
});

test('with other stored data offered the old address names it and gives no advice on the old icon', async ({
  context,
  page,
}) => {
  await serveAddresses(context);
  const older = JSON.stringify({ version: 2, note: 'older tab' });
  await store(context, OLD, { [DATA_KEY]: JSON.stringify(TWO), [PREVIOUS_DATA_KEY]: older });
  await page.goto(OLD);
  const receiver = await moveInvoices(page);
  await expect(receiver.getByRole('status')).toHaveText('Hotovo, 2 faktury ze staré adresy jsou na invoo.cz.');
  await expect(page.getByRole('status')).toContainText(
    'Jen tady jsou i další uložená data, která se nepřenáší. Stáhni si je níž v části Další uložená data.',
  );
  await expect(page.getByRole('status')).not.toContainText('Hotovo');
  await expect(page.getByText('Starou ikonu odeber')).toBeHidden();
});

test('when the receiving page breaks it says so and the old address neither waits on nor calls it done', async ({
  context,
  page,
}) => {
  await serveAddresses(context);
  // A mistake of a later invoo.cz: the page breaks once, when it is to show the result.
  await context.addInitScript(() => {
    if (window.location.origin !== 'https://invoo.cz') return;
    window.addEventListener('message', (event: MessageEvent<{ step?: string } | null>) => {
      if (event.data?.step !== 'data') return;
      const show = Object.getOwnPropertyDescriptor(Element.prototype, 'replaceChildren');
      const broken = () => {
        Object.defineProperty(Element.prototype, 'replaceChildren', { ...show });
        throw new TypeError('A later Invoo broke here.');
      };
      Object.defineProperty(Element.prototype, 'replaceChildren', { ...show, value: broken });
    });
  });
  await store(context, OLD, { [DATA_KEY]: JSON.stringify(TWO) });
  await page.goto(OLD);
  const receiver = await moveInvoices(page);
  await expect(receiver.getByRole('status')).toHaveText(
    'Přenos se nepovedl, na téhle stránce nastala chyba. Na staré adrese ani v souboru se nic nesmazalo. Zkus to ' +
      'znovu: co už tu je, se nepřidá podruhé.',
  );
  await expect(receiver.getByRole('button', { name: 'Zkusit znovu' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText(
    'Invoo.cz odpovědělo. Jak přenos dopadl a co dál, najdeš v druhém okně. Tady nic nemaž.',
  );
  await expect(page.getByText('Starou ikonu odeber')).toBeHidden();
  expect(await storedAt(page)).toEqual({ [DATA_KEY]: JSON.stringify(TWO) });
});

test('an unsaved invoice that stays at the old address is named there', async ({ context, page }) => {
  await serveAddresses(context);
  const draft = (note: string) => JSON.stringify(fixtureInvoice({ number: '2026-09-009', note }));
  await store(context, NEW, { [DRAFT_KEY]: draft('zdejší') });
  await store(context, OLD, { [DATA_KEY]: JSON.stringify(TWO), [DRAFT_KEY]: draft('ze staré adresy') });
  await page.goto(OLD);
  const receiver = await moveInvoices(page);
  await expect(receiver.getByRole('status')).toContainText('Rozepsaná faktura zůstala na staré adrese');
  await expect(page.getByRole('status')).toContainText('rozepsaná faktura zůstala jen tady');
  await expect(page.getByText('Starou ikonu odeber')).toBeHidden();
});

test('from an icon on an iPhone the file is the way offered first', async ({ context, page }) => {
  await serveAddresses(context);
  await store(context, OLD, { [DATA_KEY]: JSON.stringify(TWO) });
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  await page.goto(OLD);
  await expect(page.getByText('Z ikony na ploše faktury přeneseš souborem:')).toBeVisible();
  await expect(page.getByText('jedním tlačítkem')).toHaveCount(0);
  await expect(page.getByRole('button')).toHaveText(['Stáhnout zálohu', 'Přenést faktury na invoo.cz']);
});

test('the receiving page inside another page asks nobody for data', async ({ context, page }) => {
  await serveAddresses(context);
  // A window of the old address can name the frame as the target of window.open, which makes it the opener of the frame.
  const body = '<iframe name="inner"></iframe>';
  await page.route(OLD, (route) => route.fulfill({ contentType: 'text/html', body }));
  await page.goto(OLD);
  await page.evaluate((url) => {
    addEventListener('message', () => (document.title = 'asked'));
    window.open(url, 'inner');
  }, `${NEW}prenos.html`);
  const frame = page.frameLocator('iframe');
  await expect(frame.getByRole('heading', { name: 'Přenes si faktury ze staré adresy' })).toBeVisible();
  await expect(frame.getByRole('status')).toBeEmpty();
  await expect(page).not.toHaveTitle('asked');
});

test('every click from the receiving page asks the old address anew', async ({ context, page }) => {
  await serveAddresses(context);
  await store(context, OLD, { [DATA_KEY]: JSON.stringify(TWO) });
  await page.goto(`${NEW}prenos.html#nastaveni`);
  const time = new Date('2026-09-02T10:05:00+02:00');
  await context.clock.setFixedTime(time);
  await page.getByRole('link', { name: 'Přenést ze staré adresy' }).click();
  await expect(page).toHaveURL(`${OLD}?prenos=${time.getTime()}#nastaveni`);
  await expect(moveButton(page)).toBeVisible();
});

test('with the new window blocked the invoices go by a file, next to those already there', async ({
  context,
  page,
}) => {
  await serveAddresses(context);
  const present = fixtureInvoice({ id: '007', number: '007', variableSymbol: '7' });
  await store(context, NEW, { [DATA_KEY]: JSON.stringify(book(present)) });
  await store(context, OLD, { [DATA_KEY]: JSON.stringify(TWO) });
  await page.addInitScript(() => {
    window.open = () => null;
  });
  await page.goto(OLD);
  await moveButton(page).click();
  await expect(page.getByRole('status')).toContainText('Prohlížeč neotevřel nové okno.');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Stáhnout zálohu' }).click();
  const backup = await download;
  expect(backup.suggestedFilename()).toBe('invoo-zaloha-2026-09-02.json');
  const buffer = await readFile(await backup.path());

  await page.getByRole('link', { name: 'invoo.cz/prenos.html' }).click();
  await page
    .getByLabel('Vybrat stažený soubor')
    .setInputFiles({ name: backup.suggestedFilename(), mimeType: 'application/json', buffer });
  await expect(page.getByRole('status')).toHaveText('Hotovo, 2 faktury ze souboru jsou na invoo.cz.');
  await showInvoices(page).click();
  await expect(listPage.openAnyInvoice(page)).toHaveCount(3);
});

test('a page that breaks while it shows what a file brought says so', async ({ context, page }) => {
  await serveAddresses(context);
  // A mistake of a later invoo.cz: the page breaks once, when it is to show the result.
  await context.addInitScript(() => {
    window.addEventListener(
      'change',
      () => {
        const show = Object.getOwnPropertyDescriptor(Element.prototype, 'replaceChildren');
        const broken = () => {
          Object.defineProperty(Element.prototype, 'replaceChildren', { ...show });
          throw new TypeError('A later Invoo broke here.');
        };
        Object.defineProperty(Element.prototype, 'replaceChildren', { ...show, value: broken });
      },
      { capture: true },
    );
  });
  await page.goto(`${NEW}prenos.html`);
  const buffer = Buffer.from(JSON.stringify(TWO));
  await page
    .getByLabel('Vybrat stažený soubor')
    .setInputFiles({ name: 'invoo-zaloha.json', mimeType: 'application/json', buffer });
  await expect(page.getByRole('status')).toContainText('Přenos se nepovedl, na téhle stránce nastala chyba.');
  await expect(page.getByRole('button', { name: 'Zkusit znovu' })).toBeVisible();
});

test('a file that is no backup changes nothing and another one can be chosen', async ({ context, page }) => {
  await serveAddresses(context);
  await page.goto(`${NEW}prenos.html`);
  const file = page.getByLabel('Vybrat stažený soubor');
  await file.setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from('<b>x</b>') });
  await expect(page.getByRole('status')).toContainText('Soubor není platný JSON. Nic se nepřeneslo');
  expect(await storedAt(page)).toEqual({});
  const buffer = Buffer.from(JSON.stringify(TWO));
  await file.setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer });
  await expect(page.getByRole('status')).toHaveText('Hotovo, 2 faktury ze souboru jsou na invoo.cz.');
});

test('data nobody can read is offered as a file and stays where it is', async ({ context, page }) => {
  await serveAddresses(context);
  await store(context, OLD, { [DATA_KEY]: '{"version":6,"invoices":' });
  await page.goto(OLD);
  await expect(page.getByText('Uložená data se tu nedají přečíst')).toBeVisible();
  await expect(moveButton(page)).toBeHidden();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Stáhnout data', exact: true }).click();
  expect(await readFile(await (await download).path(), 'utf8')).toBe('{"version":6,"invoices":');
  expect(await storedAt(page)).toEqual({ [DATA_KEY]: '{"version":6,"invoices":' });
});

test('the version an older tab saved and the one a choice replaced can be downloaded', async ({ context, page }) => {
  await serveAddresses(context);
  const older = JSON.stringify({ version: 2, note: 'older tab' });
  await store(context, OLD, { [DATA_KEY]: JSON.stringify(TWO), [PREVIOUS_DATA_KEY]: older });
  await page.goto(OLD);
  const buttons = page.getByRole('region', { name: 'Další uložená data' }).getByRole('button');
  await expect(buttons).toHaveText(['Stáhnout data ze starší záložky']);
  // Only looking for the database must not create it.
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open('invoo', 1);
        request.onupgradeneeded = () =>
          request.result
            .createObjectStore('linkedFile')
            .put({ text: 'replaced', source: 'browser', at: '2026-08-30T10:00:00.000Z' }, 'replaced');
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
      }),
  );
  await page.reload();
  await expect(buttons).toHaveText(['Stáhnout data ze starší záložky', 'Stáhnout nahrazenou verzi faktur']);
  const contents: string[] = [];
  for (const name of ['Stáhnout data ze starší záložky', 'Stáhnout nahrazenou verzi faktur']) {
    const download = page.waitForEvent('download');
    await buttons.filter({ hasText: name }).click();
    contents.push(await readFile(await (await download).path(), 'utf8'));
  }
  expect(contents).toEqual([older, 'replaced']);
});

test('an old address without invoices leads to the same page of the new one', async ({ context, page }) => {
  await serveAddresses(context);
  await page.goto(`${OLD}?x=1#nastaveni`);
  await expect(page).toHaveURL(`${NEW}?x=1#nastaveni`);
  await expect(page.getByRole('heading', { name: 'Nastavení', level: 1 })).toBeVisible();
});

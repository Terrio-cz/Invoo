import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fillNewInvoice, saveInvoice, saveSupplier } from './forms';
import { expect, test } from './test';

const FILE = 'invoo-data.json';

interface StoredData {
  sync: Record<string, number>;
  supplier: { party: { name: string } };
  invoices: { id: string; number: string; customer: { name: string } }[];
}

// The pickers cannot be driven from a test. The stand-ins return a real handle from the origin's private file system,
// so that IndexedDB stores and returns what it does in the app.
test.beforeEach(async ({ context }) => {
  await context.addInitScript((name) => {
    const pick = async () => (await navigator.storage.getDirectory()).getFileHandle(name, { create: true });
    Object.assign(window, { showSaveFilePicker: pick, showOpenFilePicker: async () => [await pick()] });
  }, FILE);
});

function readLinked(page: Page): Promise<string> {
  return page.evaluate(async (name) => {
    const handle = await (await navigator.storage.getDirectory()).getFileHandle(name);
    return (await handle.getFile()).text();
  }, FILE);
}

function writeLinked(page: Page, content: string): Promise<void> {
  return page.evaluate(
    async ([name, text]) => {
      const handle = await (await navigator.storage.getDirectory()).getFileHandle(name);
      const writable = await handle.createWritable();
      await writable.write(text);
      await writable.close();
    },
    [FILE, content] as const,
  );
}

const ELSEWHERE = 'eeeeeeee';

/** Changes the file as another computer that had got it would, through the synchronized folder. */
async function changeElsewhere(page: Page, change: (data: StoredData) => void): Promise<void> {
  const data = JSON.parse(await readLinked(page)) as StoredData;
  change(data);
  data.sync[ELSEWHERE] = (data.sync[ELSEWHERE] ?? 0) + 1;
  await writeLinked(page, JSON.stringify(data));
}

const returnToTab = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const navLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name });
const card = (page: Page) => page.getByRole('region', { name: 'Připojený soubor' }).filter({ has: page.locator('h2') });

async function linkNewFile(page: Page): Promise<void> {
  await navLink(page, 'Nastavení').click();
  await card(page).getByRole('button', { name: 'Založit nový soubor' }).click();
  await expect(card(page)).toContainText(`Připojený soubor: ${FILE}. Naposledy uloženo`);
}

async function createInvoice(page: Page): Promise<void> {
  await fillNewInvoice(page, [{ description: 'Vývoj webu', quantity: '3', price: '1234,50' }]);
  await saveInvoice(page);
}

/** Every request of the page that leaves its origin. */
function watchRequests(page: Page, baseURL: string | undefined): string[] {
  const outside: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith('blob:') && new URL(url).origin !== new URL(baseURL ?? '').origin) outside.push(url);
  });
  return outside;
}

test('a linked file gets a saved invoice and brings one from another computer on the next start', async ({
  page,
  baseURL,
}) => {
  const outside = watchRequests(page, baseURL);
  await page.goto('./');
  await saveSupplier(page);
  await linkNewFile(page);
  await createInvoice(page);
  await expect.poll(() => readLinked(page)).toContain('"number":"2026-09-001"');

  await changeElsewhere(page, (data) => {
    data.invoices[0]!.customer.name = 'Odběratel z druhého počítače';
  });
  await page.goto('./#faktury');
  await page.reload();
  await expect(page.getByText('Odběratel z druhého počítače').first()).toBeVisible();
  expect(outside).toEqual([]);
});

test('choosing the file in a conflict downloads the version of the browser', async ({ page, baseURL }, testInfo) => {
  const outside = watchRequests(page, baseURL);
  await page.goto('./');
  await saveSupplier(page);
  await linkNewFile(page);
  await changeElsewhere(page, (data) => {
    data.supplier.party.name = 'Jiný název s.r.o.';
  });
  await createInvoice(page);
  await navLink(page, 'Faktury').click();
  const notice = page.getByRole('region', { name: 'Připojený soubor' });
  await expect(notice.getByRole('alert')).toContainText('se změnil jinde a tady máš taky změny');

  const download = page.waitForEvent('download');
  await notice.getByRole('button', { name: 'Načíst data ze souboru' }).click();
  const file = testInfo.outputPath('verze.json');
  await (await download).saveAs(file);
  const kept = JSON.parse(await readFile(file, 'utf8')) as StoredData;
  expect(kept.invoices.map((invoice) => invoice.number)).toEqual(['2026-09-001']);
  await expect(notice).toBeHidden();
  await navLink(page, 'Nastavení').click();
  await expect(page.getByLabel('Jméno nebo název firmy')).toHaveValue('Jiný název s.r.o.');
  await expect(card(page)).toContainText('Nahrazená verze dat z 02. 09. 2026');
  expect(outside).toEqual([]);
});

test('an untouched settings form follows newer data, one with changes keeps them and makes the data wait', async ({
  page,
}) => {
  await page.goto('./');
  await saveSupplier(page);
  await linkNewFile(page);
  const name = page.getByLabel('Jméno nebo název firmy');

  await changeElsewhere(page, (data) => {
    data.supplier.party.name = 'První změna s.r.o.';
  });
  await returnToTab(page);
  await expect(name).toHaveValue('První změna s.r.o.');

  await name.fill('Rozepsaný název s.r.o.');
  await changeElsewhere(page, (data) => {
    data.supplier.party.name = 'Druhá změna s.r.o.';
  });
  await returnToTab(page);
  await expect(card(page)).toContainText(
    'jsou novější data. Načtu je, jakmile dokončíš, co máš rozepsané, tady nebo v jiné záložce.',
  );
  await expect(name).toHaveValue('Rozepsaný název s.r.o.');

  await page.getByRole('button', { name: 'Uložit údaje' }).click();
  await expect(card(page)).toContainText('se změnil jinde a tady máš taky změny');
  expect(await readLinked(page)).toContain('Druhá změna s.r.o.');
});

test('an invoice open for editing in one tab holds back newer data in all tabs until it is closed', async ({
  page,
  context,
}) => {
  await page.goto('./');
  await saveSupplier(page);
  await linkNewFile(page);
  await createInvoice(page);
  await expect.poll(() => readLinked(page)).toContain('"number":"2026-09-001"');
  const other = await context.newPage();
  await other.goto('./#nastaveni');
  await expect(card(other)).toContainText('Naposledy uloženo');

  await page.goto('./#upravit-2026-09-001');
  await expect(page.getByLabel('Název nebo jméno')).toHaveValue('Odběratel Test a.s.');
  await changeElsewhere(page, (data) => {
    data.invoices[0]!.customer.name = 'Odběratel z druhého počítače';
  });
  await returnToTab(other);
  await expect(card(other)).toContainText('jsou novější data');

  await navLink(page, 'Faktury').click();
  await expect(page.getByText('Odběratel z druhého počítače').first()).toBeVisible();
  await expect(card(other)).toContainText('Naposledy uloženo');
});

test('the version of the file is refused while an invoice is open for editing', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await linkNewFile(page);
  await changeElsewhere(page, (data) => {
    data.supplier.party.name = 'Jiný název s.r.o.';
  });
  await createInvoice(page);
  await page.goto('./#upravit-2026-09-001');
  const notice = page.getByRole('region', { name: 'Připojený soubor' });
  await notice.getByRole('button', { name: 'Načíst data ze souboru' }).click();
  await expect(
    page.getByText('Nejdřív dokonči, co máš rozepsané, tady nebo v jiné záložce, pak data ze souboru načtu.'),
  ).toBeVisible();
  await expect(notice.getByRole('alert')).toContainText('se změnil jinde');
  await expect(page.getByLabel('Název nebo jméno')).toHaveValue('Odběratel Test a.s.');
});

test('focus stays on the page when the button used from the keyboard disappears', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await navLink(page, 'Nastavení').click();
  await card(page).getByRole('button', { name: 'Založit nový soubor' }).press('Enter');
  await expect(card(page)).toContainText('Naposledy uloženo');
  await expect(card(page).getByRole('heading')).toBeFocused();

  await changeElsewhere(page, (data) => {
    data.supplier.party.name = 'Jiný název s.r.o.';
  });
  await createInvoice(page);
  const notice = page.getByRole('region', { name: 'Připojený soubor' });
  await notice.getByRole('button', { name: 'Nechat data z prohlížeče' }).press('Enter');
  await expect(notice).toBeHidden();
  await expect(page.getByRole('main')).toBeFocused();
});

test('a focused button of the settings card is on the screen', async ({ page }) => {
  await page.goto('./#nastaveni');
  // Only where Google Drive can be connected the card steps aside (drive.spec.ts); here it is in plain sight.
  await expect(page.getByText('Další možnosti')).toHaveCount(0);
  const button = card(page).getByRole('button', { name: 'Založit nový soubor' });
  await button.focus();
  await expect(button).toBeInViewport({ ratio: 1 });
});

test('an open date form on the invoice detail makes newer data wait until it is closed', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await linkNewFile(page);
  await createInvoice(page);
  await page.getByRole('button', { name: 'Označit jako zaplacenou' }).click();
  await expect.poll(() => readLinked(page)).toContain('"paidAt":"2026-09-02"');
  await page.getByRole('button', { name: 'Změnit datum úhrady' }).click();
  await changeElsewhere(page, (data) => {
    data.invoices[0]!.customer.name = 'Odběratel z druhého počítače';
  });
  await returnToTab(page);
  const notice = page.getByRole('region', { name: 'Připojený soubor' });
  await expect(notice).toContainText('jsou novější data');
  await page.getByRole('button', { name: 'Zrušit' }).click();
  await expect(page.getByRole('article')).toContainText('Odběratel z druhého počítače');
  await expect(notice).toBeHidden();
});

test('a date form whose invoice another tab deleted does not keep newer data waiting', async ({ page, context }) => {
  await page.goto('./');
  await saveSupplier(page);
  await linkNewFile(page);
  await createInvoice(page);
  await page.getByRole('button', { name: 'Označit jako zaplacenou' }).click();
  await expect.poll(() => readLinked(page)).toContain('"paidAt":"2026-09-02"');
  await page.getByRole('button', { name: 'Změnit datum úhrady' }).click();

  const other = await context.newPage();
  await other.goto('./#faktura-2026-09-001');
  other.on('dialog', (dialog) => void dialog.accept());
  await other.getByRole('button', { name: 'Smazat fakturu' }).click();
  await expect(page.getByRole('heading', { name: 'Tuhle fakturu jsem nenašel' })).toBeVisible();
  await expect.poll(() => readLinked(page)).toContain('"invoices":[]');

  await navLink(other, 'Nastavení').click();
  await changeElsewhere(other, (data) => {
    data.supplier.party.name = 'Jiný název s.r.o.';
  });
  await returnToTab(other);
  await expect(other.getByLabel('Jméno nebo název firmy')).toHaveValue('Jiný název s.r.o.');
});

test('an earlier file the folder brings back is not loaded over a change saved since', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await linkNewFile(page);
  await createInvoice(page);
  await expect.poll(() => readLinked(page)).toContain('"number":"2026-09-001"');
  const earlier = await readLinked(page);
  await page.getByRole('button', { name: 'Označit jako zaplacenou' }).click();
  await expect.poll(() => readLinked(page)).toContain('"paidAt":"2026-09-02"');

  await writeLinked(page, earlier);
  await returnToTab(page);
  const notice = page.getByRole('region', { name: 'Připojený soubor' });
  await expect(notice.getByRole('alert')).toContainText('Soubor invoo-data.json nenavazuje na data, která máš tady.');
  await expect(notice.getByRole('listitem').filter({ hasText: 'Liší se:' })).toContainText(
    'změněná faktura 2026-09-001',
  );
  await expect(page.getByRole('button', { name: 'Změnit datum úhrady' })).toBeVisible();
});

test('data removed from the browser while the page is open does not reach the file', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await linkNewFile(page);
  await createInvoice(page);
  await expect.poll(() => readLinked(page)).toContain('"number":"2026-09-001"');
  const before = await readLinked(page);

  await page.evaluate(() => localStorage.removeItem('invoo.data.v3'));
  await returnToTab(page);
  const notice = page.getByRole('region', { name: 'Připojený soubor' });
  await expect(notice.getByRole('alert')).toContainText('Data z úložiště prohlížeče zmizela');
  await page.getByRole('button', { name: 'Označit jako zaplacenou' }).click();
  await expect(notice.getByRole('listitem').filter({ hasText: 'Liší se:' })).toContainText(
    'změněná faktura 2026-09-001',
  );
  expect(await readLinked(page)).toBe(before);
});

import type { Page } from '@playwright/test';
import { fixtureInvoice } from '../src/test/invoiceFixture';
import { backupOf } from './creditData';
import { creditPage } from './creditPage';
import { detailPage } from './detailPage';
import { editor, fillNewInvoice, restoreBackup, saveInvoice, saveSupplier } from './forms';
import { listPage } from './listPage';
import { reportsPage } from './reportsPage';
import { expect, test } from './test';

/** A saved invoice of a VAT payer for 10 000,00 at 21 %, so 12 100,00 to pay, left open on its page. */
async function payerInvoice(page: Page): Promise<void> {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  await fillNewInvoice(page, [{ description: 'Vývoj webu', quantity: '1', price: '10000', vatRate: '21' }]);
  await saveInvoice(page);
  await expect(detailPage.paper(page, '2026-09-001')).toBeVisible();
}

const stored = (page: Page) =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('invoo.data.v3')!) as {
        invoices: { number: string; paid: boolean; paidAt: string | null; creditOf?: { refund: boolean } }[];
      },
  );

test('the whole unpaid invoice is cancelled by one button and comes back when the credit note is deleted', async ({
  page,
}) => {
  await payerInvoice(page);
  await creditPage.start(page).click();

  await expect(detailPage.title(page, 'Dobropis k faktuře 2026-09-001')).toBeVisible();
  await expect(creditPage.sentence(page)).toHaveText(
    /^Zrušíš celou fakturu na 12\s100\sKč\. Zákazník ještě neplatil, takže nic nevracíš\.$/,
  );
  await expect(page.getByText('Jestli fakturu zákazník ještě nemá')).toBeVisible();
  await expect(detailPage.creditPaper(page, 'D2026-001')).toContainText(/-12\s100,00\sKč/);
  await expect(creditPage.issue(page)).toHaveText(/^Vystavit dobropis na 12\s100\sKč$/);
  await creditPage.issue(page).click();

  await expect(detailPage.title(page, 'Hotovo, teď ho pošli')).toBeVisible();
  await expect(page.getByText('Dobropis D2026-001 je hotový.')).toBeVisible();
  await expect(detailPage.creditPaper(page, 'D2026-001')).toBeVisible();

  await detailPage.side(page).getByRole('link', { name: '2026-09-001' }).click();
  await expect(detailPage.title(page, 'Zrušeno dobropisem')).toBeVisible();
  await expect(detailPage.number(page, '2026-09-001')).toHaveText('Faktura 2026-09-001');
  await expect(page.getByText('Faktura má dobropis, proto ji nejde upravit.')).toBeVisible();
  await expect(detailPage.edit(page)).toHaveCount(0);
  await expect(detailPage.remove(page)).toHaveCount(0);
  await expect(detailPage.markPaid(page)).toHaveCount(0);
  await expect(creditPage.start(page)).toHaveCount(0);

  const invoiceUrl = page.url();
  await page.goto(invoiceUrl.replace('#faktura-', '#upravit-'));
  await expect(detailPage.title(page, 'Tuhle fakturu teď nejde upravit')).toBeVisible();
  await page.getByRole('link', { name: 'Zpátky na fakturu' }).click();

  await detailPage.side(page).getByRole('link', { name: 'D2026-001' }).click();
  const creditUrl = page.url();
  await page.goto(creditUrl.replace('#faktura-', '#upravit-'));
  await expect(detailPage.title(page, 'Tenhle dobropis nejde upravit')).toBeVisible();
  await page.goto(creditUrl.replace('#faktura-', '#dobropis-'));
  await expect(page.getByText('K dobropisu nejde vystavit další dobropis.')).toBeVisible();
  await page.goto(creditUrl.replace(/#.*/, '#dobropis-neznamy'));
  await expect(creditPage.issue(page)).toHaveCount(0);

  await page.goto(creditUrl);
  page.once('dialog', (dialog) => {
    expect(dialog.message()).toBe('Smazat dobropis D2026-001? Jestli ho už zákazník má, nemaž ho.');
    void dialog.accept();
  });
  await detailPage.remove(page).click();
  await expect(detailPage.paper(page, '2026-09-001')).toBeVisible();
  await expect(detailPage.edit(page)).toBeVisible();
});

test('a paid invoice gives a refund that is returned, undone and lowers the income of the year', async ({ page }) => {
  await payerInvoice(page);
  await detailPage.markPaid(page).click();
  await creditPage.start(page).click();
  await expect(creditPage.sentence(page)).toHaveText(
    /^Zrušíš celou fakturu na 12\s100\sKč a zákazníkovi tyhle peníze vrátíš\.$/,
  );
  await creditPage.issue(page).click();

  await detailPage.sentLabel(page).click();
  await expect(detailPage.title(page, /^Teď vrať 12\s100\sKč$/)).toBeVisible();
  await creditPage.returned(page).click();
  await expect(detailPage.title(page, 'Hotovo, tady už nic dělat nemusíš.')).toBeFocused();
  await expect(detailPage.side(page).getByText('vráceno 02. 09. 2026')).toBeVisible();
  await expect(detailPage.creditPaper(page, 'D2026-001')).toContainText('Vráceno 02. 09. 2026');

  await creditPage.notReturned(page).click();
  await expect(detailPage.title(page, /^Teď vrať/)).toBeVisible();
  await creditPage.returned(page).click();

  await reportsPage.open(page);
  const panel = page.locator('.income-summary');
  await panel.getByText('Příjmy pro daňové přiznání').click();
  await expect(panel.getByRole('definition').first()).toHaveText(/^0,00\sKč$/);
});

test('a part of the price shows what goes back before the button and lowers what is on its way', async ({ page }) => {
  await payerInvoice(page);
  await detailPage.sentLabel(page).click();
  await creditPage.start(page).click();
  await expect(page.getByText('Jestli fakturu zákazník ještě nemá')).toHaveCount(0);
  await creditPage.more(page).click();
  await creditPage.part(page).click();
  await expect(creditPage.reason(page)).toHaveValue('Snížení ceny');
  await creditPage.amount(page).fill('500');

  await expect(creditPage.gives(page)).toHaveText(/^Zákazník zaplatí o 605,00\sKč méně\.$/);
  await expect(creditPage.issue(page)).toHaveText(/^Vystavit dobropis na 605\sKč$/);
  await creditPage.issue(page).click();

  await detailPage.side(page).getByRole('link', { name: '2026-09-001' }).click();
  await expect(detailPage.title(page, /^Na cestě je 11\s495\sKč$/)).toBeVisible();
  await expect(detailPage.side(page).getByText(/^z 12\s100\sKč po dobropisu$/)).toBeVisible();
});

test('a payment recorded while issuing is stored with the button, not before it', async ({ page }) => {
  await payerInvoice(page);
  const invoiceUrl = page.url();
  await creditPage.start(page).click();
  await creditPage.paidYes(page).click();
  await creditPage.paidDate(page).fill('2026-09-01');
  await expect(creditPage.sentence(page)).toContainText('vrátíš');

  await page.goto(invoiceUrl);
  await expect(detailPage.paper(page, '2026-09-001')).toBeVisible();
  expect((await stored(page)).invoices.map(({ paid }) => paid)).toEqual([false]);

  await creditPage.start(page).click();
  await creditPage.paidYes(page).click();
  await creditPage.paidDate(page).fill('2026-09-01');
  await creditPage.issue(page).click();
  await expect(detailPage.title(page, 'Hotovo, teď ho pošli')).toBeVisible();

  const { invoices } = await stored(page);
  expect(invoices.find(({ number }) => number === '2026-09-001')).toMatchObject({ paid: true, paidAt: '2026-09-01' });
  expect(invoices.find(({ number }) => number === 'D2026-001')?.creditOf?.refund).toBe(true);
});

test('a credit note refused after the payment was stored says so and stays usable', async ({ page }) => {
  await payerInvoice(page);
  await creditPage.start(page).click();
  await creditPage.paidYes(page).click();
  // Another tab takes the number of the credit note just as the payment is written.
  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      Storage.prototype.setItem = write;
      const data = JSON.parse(value) as { invoices: Record<string, unknown>[] };
      data.invoices.push({ ...data.invoices[0], id: 'jina', number: 'D2026-001' });
      write.call(this, key, JSON.stringify(data));
    };
  });
  await creditPage.issue(page).click();

  await expect(creditPage.alert(page)).toHaveText(
    /^Platbu jsem zapsal, ale dobropis se nevystavil\. Doklad s číslem D2026-001 už existuje\./,
  );
  await expect(creditPage.paidYes(page)).toHaveCount(0);
  await expect(creditPage.number(page)).toHaveValue('D2026-002');
  await creditPage.issue(page).click();
  await expect(detailPage.title(page, 'Hotovo, teď ho pošli')).toBeVisible();
});

test('the number follows the year of issue until one is typed, and two presses issue one credit note', async ({
  page,
}) => {
  await payerInvoice(page);
  await creditPage.start(page).click();
  await creditPage.more(page).click();
  await expect(creditPage.number(page)).toHaveValue('D2026-001');
  await creditPage.issueDate(page).fill('2027-01-05');
  await expect(creditPage.number(page)).toHaveValue('D2027-001');
  await creditPage.number(page).fill('OD-7');
  await creditPage.issueDate(page).fill('2026-09-02');
  await expect(creditPage.number(page)).toHaveValue('OD-7');

  await creditPage.issue(page).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(detailPage.title(page, 'Hotovo, teď ho pošli')).toBeVisible();
  expect((await stored(page)).invoices.map(({ number }) => number).sort()).toEqual(['2026-09-001', 'OD-7']);
});

test('a credit note issued in a second tab makes this tab refuse with a reason', async ({ page, context }) => {
  await payerInvoice(page);
  await creditPage.start(page).click();
  const second = await context.newPage();
  await second.goto(page.url());
  await creditPage.issue(second).click();
  await expect(detailPage.title(second, 'Hotovo, teď ho pošli')).toBeVisible();

  await creditPage.issue(page).click();
  await expect(creditPage.alert(page)).toHaveText('Na faktuře už nic nezbývá, dobropisy ji zrušily celou.');
  expect((await stored(page)).invoices).toHaveLength(2);
});

test('by keyboard, Enter never issues and a wrong amount inside the closed options is opened and focused', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await payerInvoice(page);
  // The narrow phone from here on: the helpers that made the invoice use the wide header.
  await page.setViewportSize({ width: 320, height: 700 });
  await creditPage.start(page).click();

  await creditPage.reason(page).focus();
  await page.keyboard.press('Enter');
  await expect(creditPage.issue(page)).toBeFocused();
  expect((await stored(page)).invoices).toHaveLength(1);

  await creditPage.more(page).focus();
  await page.keyboard.press('Enter');
  await creditPage.part(page).focus();
  await page.keyboard.press('Space');
  await creditPage.amount(page).focus();
  await page.keyboard.type('50000');
  await creditPage.more(page).focus();
  await page.keyboard.press('Enter');
  await expect(creditPage.amount(page)).toBeHidden();
  await creditPage.issue(page).focus();
  await page.keyboard.press('Enter');
  await expect(creditPage.amount(page)).toBeFocused();
  await expect(creditPage.alert(page)).toHaveText(/^V sazbě 21\s% jde snížit nejvýš o 10\s000,00\sKč bez DPH\.$/);

  // A text that is no number leaves the button without an amount, and the press goes to the field.
  await creditPage.amount(page).fill('abc');
  await expect(creditPage.issue(page)).toHaveText('Vystavit dobropis');
  await creditPage.issue(page).focus();
  await page.keyboard.press('Enter');
  await expect(creditPage.amount(page)).toBeFocused();
  expect((await stored(page)).invoices).toHaveLength(1);

  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);

  await creditPage.amount(page).fill('500');
  await creditPage.issue(page).focus();
  await page.keyboard.press('Enter');
  await expect(detailPage.title(page, 'Hotovo, teď ho pošli')).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test('a saved invoice of a new number still opens in the editor', async ({ page }) => {
  await payerInvoice(page);
  await detailPage.edit(page).click();
  await expect(editor.save(page)).toBeVisible();
});

/** Issues a credit note for 500,00 without VAT, so 605,00, from the open invoice and goes back to it. */
async function creditAPart(page: Page): Promise<void> {
  await creditPage.start(page).click();
  await creditPage.more(page).click();
  await creditPage.part(page).click();
  await creditPage.amount(page).fill('500');
  await creditPage.issue(page).click();
  await detailPage.side(page).getByRole('link', { name: '2026-09-001' }).click();
}

test('a partly credited invoice paid later shows what was really paid', async ({ page }) => {
  await payerInvoice(page);
  await creditAPart(page);
  await detailPage.markPaid(page).click();

  await expect(detailPage.number(page, '2026-09-001')).toHaveText(/^Faktura 2026-09-001, 11\s495\sKč$/);
  await expect(detailPage.side(page).getByText(/^z 12\s100\sKč po dobropisu$/)).toBeVisible();
});

test('an invoice paid before its credit note keeps showing the whole payment', async ({ page }) => {
  await payerInvoice(page);
  await detailPage.markPaid(page).click();
  await creditAPart(page);

  await expect(detailPage.number(page, '2026-09-001')).toHaveText(/^Faktura 2026-09-001, 12\s100\sKč$/);
  await expect(detailPage.side(page).getByText(/po dobropisu/)).toHaveCount(0);
});

test('an offered reason follows the switch to a part, a typed one stays', async ({ page }) => {
  await payerInvoice(page);
  await creditPage.start(page).click();
  await page.getByRole('button', { name: 'Chyba na faktuře' }).click();
  await creditPage.more(page).click();
  await creditPage.part(page).click();
  await expect(creditPage.reason(page)).toHaveValue('Snížení ceny');

  await creditPage.reason(page).fill('Domluvená sleva');
  await page.getByRole('button', { name: 'Celou fakturu' }).click();
  await expect(creditPage.reason(page)).toHaveValue('Domluvená sleva');
});

test('the day of correction of a payer is never later than the day of issue', async ({ page }) => {
  const { supplier: base } = fixtureInvoice();
  const supplier = { ...base, vatPayer: true, party: { ...base.party, dic: 'CZ00001121' } };
  const old = fixtureInvoice({ supplier, issueDate: '2026-08-01', taxableSupplyDate: '2026-08-01' });
  await page.goto('./');
  await restoreBackup(page, backupOf([old]));
  await listPage.open(page);
  await listPage.openInvoice(page, '2026-09-001').click();
  await creditPage.start(page).click();
  await creditPage.more(page).click();
  const correction = page.getByLabel('Datum opravy');
  await expect(correction).toHaveValue('2026-09-02');
  await creditPage.issueDate(page).fill('2026-08-20');
  await expect(correction).toHaveValue('2026-08-20');
});

test('money given back before the credit note is sent can be marked at once', async ({ page }) => {
  await payerInvoice(page);
  await detailPage.markPaid(page).click();
  await creditPage.start(page).click();
  await creditPage.issue(page).click();
  await expect(detailPage.title(page, 'Hotovo, teď ho pošli')).toBeVisible();

  await creditPage.returned(page).click();

  await expect(creditPage.returned(page)).toHaveCount(0);
  await expect(creditPage.notReturned(page)).toBeVisible();
  const { invoices } = await stored(page);
  expect(invoices.find(({ number }) => number === 'D2026-001')).toMatchObject({ paid: true, paidAt: '2026-09-02' });
});

async function openPart(page: Page): Promise<void> {
  await creditPage.start(page).click();
  await creditPage.more(page).click();
  await creditPage.part(page).click();
}

test('pressing the active part choice keeps an unreadable amount refused', async ({ page }) => {
  await payerInvoice(page);
  await openPart(page);
  await creditPage.amount(page).fill('500');
  await creditPage.amount(page).fill('500x');
  await creditPage.part(page).click();
  await creditPage.issue(page).click();

  await expect(creditPage.amount(page)).toBeFocused();
  await expect(creditPage.issue(page)).toHaveText('Vystavit dobropis');
  expect((await stored(page)).invoices).toHaveLength(1);
});

test('pressing the active part choice keeps the chosen reason', async ({ page }) => {
  await payerInvoice(page);
  await openPart(page);
  await page.getByRole('button', { name: 'Reklamace' }).click();
  await creditPage.part(page).click();

  await expect(creditPage.reason(page)).toHaveValue('Reklamace');
});

test('a refused unreadable amount stays described by its limit', async ({ page }) => {
  await payerInvoice(page);
  await openPart(page);
  await creditPage.amount(page).fill('500x');
  await creditPage.issue(page).click();

  await expect(page.getByText(/^Nejvýš 10\s000,00\sKč$/)).toBeVisible();
  await expect(creditPage.amount(page)).toHaveAccessibleDescription(/Nejvýš 10\s000,00\sKč.*Zadej částku/);
});

import type { Page } from '@playwright/test';
import { navLink } from './navigation';
import { settingsPage } from './settingsPage';

// Invented companies and numbers only. 90000005 passes the IČO check, 19-2000145399/0800 passes mod 11.

interface DiscountInput {
  number: string;
  kind: '%' | 'Kč';
}

interface ItemInput {
  description: string;
  quantity: string;
  price: string;
  vatRate?: '21' | '12' | '0' | 'reverseCharge';
  discount?: DiscountInput;
}

/**
 * One item of every VAT treatment. With 10 % off the invoice the bases are 6 120,00 / 225,00 / 90,00 and 1 620,00
 * under the reverse charge, VAT is 1 285,20 and 27,00, and 9 367,20 is to pay.
 */
export const mixedItems: ItemInput[] = [
  { description: 'Vývoj', quantity: '10', price: '800', vatRate: '21', discount: { number: '15', kind: '%' } },
  { description: 'Kniha', quantity: '2', price: '150,25', vatRate: '12', discount: { number: '50,50', kind: 'Kč' } },
  { description: 'Kurz', quantity: '1', price: '100', vatRate: '0' },
  {
    description: 'Montáž',
    quantity: '4',
    price: '500',
    vatRate: 'reverseCharge',
    discount: { number: '10', kind: '%' },
  },
];

/** The locators of the invoice editor; a label of the page is spelled here and nowhere else. */
export const editor = {
  /** The header has no link to the new invoice while it is the page shown. */
  open: async (page: Page) => {
    if (!page.url().endsWith('#nova-faktura')) await navLink(page, 'Nová faktura').click();
  },
  customerName: (page: Page) => page.getByLabel(/^Komu fakturuješ, název/),
  /** Shows the customer's tray under the sentence. */
  openCustomer: (page: Page) => editor.customerName(page).focus(),
  /** Shows the tray of the item at this position, with its quantity, VAT rate and discount. */
  openItem: (page: Page, position = 1) =>
    editor
      .description(page)
      .nth(position - 1)
      .focus(),
  itemTray: (page: Page, position = 1) => page.getByRole('region', { name: `Položka ${position}`, exact: true }),
  /** Opens the item and its discount, which most items do not have. */
  addDiscount: async (page: Page, position = 1) => {
    await editor.openItem(page, position);
    await page.getByRole('button', { name: `Přidat slevu na položku ${position}` }).click();
  },
  openDue: (page: Page) => page.getByRole('button', { name: /změnit splatnost$/ }).click(),
  /** Opens "Číslo, datum, poznámka a další" unless it is open. */
  openMore: async (page: Page) => {
    const title = page.getByText('Číslo, datum, poznámka a další', { exact: true });
    const open = await title.evaluate((element) => element.closest('details')!.open);
    if (!open) await title.click();
  },
  ico: (page: Page) => page.getByLabel('IČO', { exact: true }),
  lookUpInAres: (page: Page) => page.getByRole('button', { name: 'Doplnit údaje' }),
  street: (page: Page) => page.getByLabel('Ulice a číslo'),
  zip: (page: Page) => page.getByLabel('PSČ', { exact: true }),
  city: (page: Page) => page.getByLabel('Město'),
  /** The customer's DIČ, optional or required. */
  anyDic: (page: Page) => page.getByLabel(/^DIČ/),
  requiredDic: (page: Page) => page.getByLabel('DIČ', { exact: true }),
  optionalDic: (page: Page) => page.getByLabel('DIČ (nepovinné)'),
  description: (page: Page) => page.getByLabel(/^Za co fakturuješ/),
  quantity: (page: Page) => page.getByLabel('Kolikrát', { exact: true }),
  price: (page: Page) => page.getByLabel(/^Cena v korunách/),
  priceWithoutVat: (page: Page) => page.getByLabel(/^Cena bez DPH v korunách/),
  priceWithVat: (page: Page) => page.getByLabel(/^Cena včetně DPH v korunách/),
  withVatSwitch: (page: Page) => page.getByRole('switch', { name: /^Ceny jsou včetně DPH/ }),
  /** The checkbox is drawn by the label around it, so the user's click lands on the label text. */
  withVatLabel: (page: Page) => page.getByText('Ceny jsou včetně DPH', { exact: true }),
  /** A saved item offered while the item has no name. */
  savedItem: (page: Page, description: string) =>
    page.getByRole('group', { name: 'Co už znáš z dřívějška' }).getByRole('button', { name: description }),
  rate: (page: Page) => page.getByLabel('DPH', { exact: true }),
  discountKind: (page: Page) => page.getByLabel('Typ slevy', { exact: true }),
  discount: (page: Page) => page.getByLabel('Sleva', { exact: true }),
  addItem: (page: Page) => page.getByRole('button', { name: 'Přidat položku' }),
  removeItem: (page: Page, position: number) => page.getByRole('button', { name: `Odebrat položku ${position}` }),
  invoiceDiscountKind: (page: Page) => page.getByLabel('Typ slevy z celé faktury', { exact: true }),
  invoiceDiscount: (page: Page) => page.getByLabel('Sleva z celé faktury'),
  number: (page: Page) => page.getByLabel('Číslo faktury'),
  dueDate: (page: Page) => page.getByLabel('Jiný den'),
  note: (page: Page) => page.getByLabel('Poznámka na faktuře (nepovinné)'),
  qrSwitch: (page: Page) => page.getByRole('switch', { name: /QR platba na faktuře/ }),
  /** The checkbox is drawn by the label around it, so the user's click lands on the label text. */
  qrLabel: (page: Page) => page.getByText('QR platba na faktuře', { exact: true }),
  total: (page: Page) => page.locator('#items-sum'),
  save: (page: Page) => page.getByRole('button', { name: 'Hotovo, uložit fakturu' }),
  discard: (page: Page) => page.getByRole('button', { name: /^Zahodit/ }),
};

/** Fills and saves the supplier in Nastavení; a DIČ makes the supplier a VAT payer. */
export async function saveSupplier(page: Page, { dic }: { dic?: string } = {}): Promise<void> {
  await settingsPage.open(page);
  await settingsPage.supplierName(page).fill('Ukázka s.r.o.');
  await settingsPage.ico(page).fill('90000005');
  await settingsPage.street(page).fill('Vymyšlená 1');
  await settingsPage.zip(page).fill('110 00');
  await settingsPage.city(page).fill('Praha');
  if (dic) {
    await settingsPage.vatPayer(page).click();
    await settingsPage.dic(page).fill(dic);
  }
  await settingsPage.accountPrefix(page).fill('19');
  await settingsPage.accountNumber(page).fill('2000145399');
  await settingsPage.bank(page).selectOption('0800');
  await settingsPage.save(page).click();
}

/** Opens a new invoice and fills the customer and the items; saving is left to the test. */
export async function fillNewInvoice(page: Page, items: ItemInput[], { dic }: { dic?: string } = {}): Promise<void> {
  await editor.open(page);
  await editor.customerName(page).fill('Odběratel Test a.s.');
  // Leaving the name brings the details of somebody invoiced before.
  await editor.customerName(page).press('Tab');
  // Somebody invoiced before keeps the address closed.
  if (await editor.street(page).isHidden()) await page.getByRole('button', { name: 'Upravit adresu a údaje' }).click();
  await editor.street(page).fill('Testovací 5');
  await editor.zip(page).fill('602 00');
  await editor.city(page).fill('Brno');
  if (dic) await editor.anyDic(page).fill(dic);
  for (const [index, item] of items.entries()) {
    if (index > 0) await editor.addItem(page).click();
    await editor.description(page).nth(index).fill(item.description);
    await editor.quantity(page).nth(index).fill(item.quantity);
    const price = item.vatRate === undefined ? editor.price(page) : editor.priceWithoutVat(page);
    await price.nth(index).fill(item.price);
    if (item.vatRate !== undefined) await editor.rate(page).nth(index).selectOption(item.vatRate);
    if (item.discount) {
      await editor.addDiscount(page, index + 1);
      const tray = editor.itemTray(page, index + 1);
      await tray.getByLabel('Typ slevy', { exact: true }).selectOption(item.discount.kind);
      await tray.getByLabel('Sleva', { exact: true }).fill(item.discount.number);
    }
  }
}

/** Fills the discount of the whole invoice. */
export async function fillInvoiceDiscount(page: Page, { number, kind }: DiscountInput): Promise<void> {
  await editor.openMore(page);
  await editor.invoiceDiscountKind(page).selectOption(kind);
  await editor.invoiceDiscount(page).fill(number);
}

export async function saveInvoice(page: Page): Promise<void> {
  await editor.save(page).click();
}

/** Restores a backup file (a path or its content) through Nastavení. */
export async function restoreBackup(
  page: Page,
  file: string | { name: string; mimeType: string; buffer: Buffer },
): Promise<void> {
  await settingsPage.open(page);
  await settingsPage.restoreFile(page).setInputFiles(file);
  await settingsPage.confirmRestore(page).click();
}

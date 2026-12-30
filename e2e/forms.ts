import type { Page } from '@playwright/test';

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

function navLink(page: Page, name: string) {
  return page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name });
}

/** Fills and saves the supplier in Nastavení; a DIČ makes the supplier a VAT payer. */
export async function saveSupplier(page: Page, { dic }: { dic?: string } = {}): Promise<void> {
  await navLink(page, 'Nastavení').click();
  await page.getByLabel('Jméno nebo název firmy').fill('Ukázka s.r.o.');
  await page.getByLabel('IČO', { exact: true }).fill('90000005');
  await page.getByLabel('Ulice a číslo').fill('Vymyšlená 1');
  await page.getByLabel('PSČ', { exact: true }).fill('110 00');
  await page.getByLabel('Město').fill('Praha');
  if (dic) {
    await page.getByRole('button', { name: 'Plátce DPH', exact: true }).click();
    await page.getByLabel('DIČ', { exact: true }).fill(dic);
  }
  await page.getByLabel('Předčíslí').fill('19');
  await page.getByLabel('Číslo účtu', { exact: true }).fill('2000145399');
  await page.getByLabel('Banka', { exact: true }).selectOption('0800');
  await page.getByRole('button', { name: 'Uložit údaje' }).click();
}

/** Opens a new invoice and fills the customer and the items; saving is left to the test. */
export async function fillNewInvoice(page: Page, items: ItemInput[], { dic }: { dic?: string } = {}): Promise<void> {
  await navLink(page, 'Nová faktura').click();
  await page.getByLabel('Název nebo jméno').fill('Odběratel Test a.s.');
  await page.getByLabel('Ulice a číslo').fill('Testovací 5');
  await page.getByLabel('PSČ', { exact: true }).fill('602 00');
  await page.getByLabel('Město').fill('Brno');
  if (dic) await page.getByLabel(/^DIČ/).fill(dic);
  for (const [index, item] of items.entries()) {
    if (index > 0) await page.getByRole('button', { name: 'Přidat položku' }).click();
    await page.getByLabel('Popis', { exact: true }).nth(index).fill(item.description);
    await page.getByLabel('Množství', { exact: true }).nth(index).fill(item.quantity);
    const priceLabel = item.vatRate === undefined ? 'Cena za jednotku' : 'Cena bez DPH';
    await page.getByLabel(priceLabel, { exact: true }).nth(index).fill(item.price);
    if (item.vatRate !== undefined) {
      await page.getByLabel('DPH', { exact: true }).nth(index).selectOption(item.vatRate);
    }
    if (item.discount) {
      await page.getByLabel('Typ slevy', { exact: true }).nth(index).selectOption(item.discount.kind);
      await page.getByLabel('Sleva', { exact: true }).nth(index).fill(item.discount.number);
    }
  }
}

/** Fills the discount of the whole invoice. */
export async function fillInvoiceDiscount(page: Page, { number, kind }: DiscountInput): Promise<void> {
  await page.getByLabel('Typ slevy z celé faktury', { exact: true }).selectOption(kind);
  await page.getByLabel('Sleva z celé faktury').fill(number);
}

export async function saveInvoice(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Uložit fakturu' }).first().click();
}

/** Restores a backup file (a path or its content) through Nastavení. */
export async function restoreBackup(
  page: Page,
  file: string | { name: string; mimeType: string; buffer: Buffer },
): Promise<void> {
  await navLink(page, 'Nastavení').click();
  await page.getByLabel('Obnovit ze souboru').setInputFiles(file);
  await page.getByRole('button', { name: 'Obnovit data' }).click();
}

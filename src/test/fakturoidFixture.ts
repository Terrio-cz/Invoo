import { readFakturoidExport, type FakturoidRow } from '../domain/fakturoidExport';

// Invented companies and numbers only. 90000005 and 00001121 pass the IČO check, 19-2000145399/0800 passes mod 11.

/** Every column of an invoice export with the value of an ordinary payer's invoice: 1 000,00 and 21 % VAT. */
const DEFAULTS = {
  Id: '1',
  Proforma: 'false',
  'Partial proforma': 'false',
  Number: '2026-09-001',
  'Variable symbol': '202609001',
  'Your name': 'Ukázka s.r.o.',
  'Your street': 'Vymyšlená 1',
  'Your street2': '',
  'Your city': 'Praha',
  'Your zip': '110 00',
  'Your country': 'CZ',
  'Your registration no': '90000005',
  'Your vat no': 'CZ90000005',
  'Client name': 'Odběratel Test a.s.',
  'Client street': 'Testovací 5',
  'Client street2': '',
  'Client city': 'Brno',
  'Client zip': '602 00',
  'Client country': 'CZ',
  'Client registration no': '00001121',
  'Client vat no': 'CZ00001121',
  Subject: 'Vývoj webu',
  Generator: '',
  Related: '',
  Token: 'smysleny',
  Status: 'open',
  'Order number': '',
  'Issued on': '2026-09-02',
  'Taxable fulfillment due': '2026-09-02',
  Due: '14',
  'Due on': '2026-09-16',
  'Sent at': '',
  'Paid on': '',
  'Reminder sent at': '',
  'Cancelled at': '',
  'Bank account': '19-2000145399/0800',
  Iban: 'CZ6508000000192000145399',
  'Swift bic': '',
  'Payment method': 'bank',
  Currency: 'CZK',
  'Exchange rate': '1.0',
  Language: 'cz',
  'Transferred tax liability': 'false',
  Subtotal: '1000,00',
  Total: '1210,00',
  'Native subtotal': '1000,00',
  'Native total': '1210,00',
  'Remaining amount': '1210,00',
  'Remaining native amount': '1210,00',
  Vat: '21.0',
  'Client email': '',
  'Client phone': '',
  'Tax document': 'false',
  'Payment method human': '',
  'Rounding adjustment': '0,00',
  'Client delivery name': '',
  'Client delivery street': '',
  'Client delivery city': '',
  'Client delivery zip': '',
  'Client delivery country': '',
};

export type FakturoidCells = Partial<typeof DEFAULTS>;

export const FAKTUROID_HEADER = Object.keys(DEFAULTS);

/** The whole file as a table: the heading and one row per argument. */
export function fakturoidTable(...rows: FakturoidCells[]): string[][] {
  return [FAKTUROID_HEADER, ...rows.map((cells) => Object.values({ ...DEFAULTS, ...cells }))];
}

export function fakturoidRows(...rows: FakturoidCells[]): FakturoidRow[] {
  return readFakturoidExport(fakturoidTable(...rows));
}

/** The amounts of a non-payer's row: no DIČ, no VAT, the total as given. */
export function nonPayerCells(total: string): FakturoidCells {
  return { 'Your vat no': '', Subtotal: total, Total: total, 'Remaining amount': total, Vat: '0' };
}

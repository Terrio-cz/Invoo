import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureItem, fixtureReverseCharge, fixtureWithVat } from '../test/invoiceFixture';
import { ruleProblems, schemaErrors } from '../test/isdocCheck';
import type { Invoice, SupplierSnapshot } from './invoice';
import { isdocFileName, isdocUuid, isdocXml } from './isdoc';
import { isdocPayment } from './isdocPayment';

const UUID = '2ed6657d-e927-568b-95e1-2665a8aea6a2';
const TRANSFER = '<PaymentMeansCode>42</PaymentMeansCode>';

/** Written by hand from the worked figures of the fixtures; a no-break space stands before "%" as on the paper. */
const golden = (name: string) => readFileSync(join(import.meta.dirname, '..', 'test', 'isdoc', name), 'utf8');

function invoiceOf(supplier: Partial<SupplierSnapshot>, overrides: Partial<Invoice> = {}): Invoice {
  return fixtureInvoice({ supplier: { ...fixtureInvoice().supplier, ...supplier }, ...overrides });
}

/** The file of the invoice, once the official schema and the rules around it have nothing against it. */
async function validXml(invoice: Invoice): Promise<string> {
  const xml = isdocXml(invoice, UUID);
  expect(await schemaErrors(xml)).toEqual([]);
  expect(ruleProblems(xml)).toEqual([]);
  return xml;
}

describe('isdocXml', () => {
  it('writes a VAT payer with every rate, the reverse charge and discounts as the paper prints them', async () => {
    expect(await validXml(fixtureReverseCharge())).toBe(golden('payer.isdoc'));
  });

  it('writes a non-payer without DUZP, DIČ and VAT, whatever they are stored as', async () => {
    const { party } = fixtureInvoice().supplier;
    const invoice = invoiceOf(
      { party: { ...party, dic: 'CZ00001121' } },
      { items: [fixtureItem('Vývoj', '10', 80_000, 21)], discount: { kind: 'percent', basisPoints: 1_000 } },
    );
    expect(await validXml(invoice)).toBe(golden('nonPayer.isdoc'));
  });

  it('writes one subtotal without a rate for the reverse charge alone', async () => {
    const xml = await validXml(fixtureReverseCharge({ items: [fixtureItem('Montáž', '4', 50_000, 'reverseCharge')] }));
    expect(xml.match(/<LocalReverseChargeFlag>.*/g)).toEqual(['<LocalReverseChargeFlag>true</LocalReverseChargeFlag>']);
    expect(xml).toContain('<PayableAmount>1800.00</PayableAmount>');
  });

  it('writes a price with VAT beside the one without it, and that VAT was taken out of it', async () => {
    const xml = await validXml(fixtureWithVat());
    // 100 / 1,21 = 82,64462…
    expect(xml).toContain('<UnitPrice>82.6446</UnitPrice>');
    expect(xml).toContain('<UnitPriceTaxInclusive>100.0000</UnitPriceTaxInclusive>');
    expect(xml).toContain('<VATCalculationMethod>1</VATCalculationMethod>');
    expect(xml).toContain('<PayableAmount>100.00</PayableAmount>');
  });

  it('keeps the sums of prices with VAT in every rate, the reverse charge and with both discounts', async () => {
    const xml = await validXml(fixtureReverseCharge({ pricesWithVat: true }));
    // What was agreed after the discounts: 6 120,00 + 225,00 + 90,00 + 1 620,00.
    expect(xml).toContain('<PayableAmount>8055.00</PayableAmount>');
    // 300,50 less 32,20 (32,196) of VAT at 12 %.
    expect(xml).toContain('<LineExtensionAmountBeforeDiscount>268.30</LineExtensionAmountBeforeDiscount>');
  });

  it('writes the highest line total in full digits', async () => {
    const xml = await validXml(fixtureInvoice({ items: [fixtureItem('Most', '10', 100_000_000_000)] }));
    expect(xml).toContain('<PayableAmount>10000000000.00</PayableAmount>');
  });

  it('keeps the sums of 200 lines with rounded VAT', async () => {
    const rates = [21, 12, 'reverseCharge', 0] as const;
    const items = Array.from({ length: 200 }, (_, i) =>
      fixtureItem('Řádek', '1.37', i % 7 === 0 ? -(101 + i) : 1003 + 17 * i, rates[i % 4], `i-${i}`),
    );
    const xml = await validXml(fixtureReverseCharge({ items, discount: { kind: 'percent', basisPoints: 1_250 } }));
    expect(xml.match(/<InvoiceLine>/g)).toHaveLength(204);
  });

  it('keeps hostile text as text in a valid file', async () => {
    const hostile = `& < > " ' ]]>\u0001\ud800 a\r\nb 🙂`;
    const { customer } = fixtureInvoice();
    const xml = await validXml(
      invoiceOf(
        { registryNote: hostile, email: hostile },
        {
          number: hostile,
          note: hostile,
          customer: { ...customer, name: hostile, street: hostile },
          items: [{ ...fixtureItem(hostile, '1', 100), unit: hostile }],
        },
      ),
    );
    const text = '&amp; &lt; &gt; &quot; &apos; ]]&gt; a\nb 🙂';
    const names = ['ID', 'Note', 'Name', 'StreetName', 'Description', 'Preformatted', 'ElectronicMail'];
    expect(names.filter((name) => !xml.includes(`<${name}>${text}</${name}>`))).toEqual([]);
    expect(xml).toContain('<InvoicedQuantity unitCode="&amp; &lt; &gt; &quot; &apos; ]]&gt; a b 🙂">');
  });

  it.each([
    ['Náměstí 28. října 5', 'Náměstí 28. října', '5'],
    ['Dlouhá 1234/5a', 'Dlouhá', '1234/5a'],
    ['Lhota', 'Lhota', ''],
    ['17. listopadu', '17. listopadu', ''],
    // The last number is not the house number.
    ['Dlouhá 5, Praha 4', 'Dlouhá 5, Praha 4', ''],
  ])('splits the address %s', async (street, name, building) => {
    const { customer } = fixtureInvoice();
    const xml = await validXml(fixtureInvoice({ customer: { ...customer, street } }));
    const number = building ? `<BuildingNumber>${building}</BuildingNumber>` : '<BuildingNumber/>';
    expect(xml).toContain(`<StreetName>${name}</StreetName>\n        ${number}`);
  });

  it.each([
    ['a Czech DIČ', 'cz 90000005', '', '', '<IdentificationCode>CZ</IdentificationCode>'],
    ['a Slovak DIČ', 'SK2020000005', '00001121', '602 00', '<IdentificationCode>SK</IdentificationCode>'],
    ['another DIČ with a PSČ like a Czech one', 'DE123456789', '', '10115', '<IdentificationCode/>'],
    ['a valid IČO with a Czech PSČ', '', '000 01 121', '60200', '<IdentificationCode>CZ</IdentificationCode>'],
    ['a valid IČO with a Slovak PSČ', '', '00001121', '811 01', '<IdentificationCode/>'],
    ['an invalid IČO with a Czech PSČ', '', '00001122', '602 00', '<IdentificationCode/>'],
    ['the PSČ of Berlin', '', '', '10115', '<IdentificationCode/>'],
    ['the PSČ of Paris', '', '', '75001', '<IdentificationCode/>'],
    ['nothing', '', '', '', '<IdentificationCode/>'],
  ])('takes the country of the customer from %s', async (_what, dic, ico, zip, code) => {
    const xml = await validXml(fixtureInvoice({ customer: { ...fixtureInvoice().customer, dic, ico, zip } }));
    const customer = xml.slice(xml.indexOf('<AccountingCustomerParty>'));
    expect(customer.match(/<IdentificationCode.*/)?.[0]).toBe(code);
  });

  it('leaves out an empty variable symbol', async () => {
    const xml = await validXml(fixtureInvoice({ variableSymbol: '' }));
    expect(xml).toContain(TRANSFER);
    expect(xml).not.toContain('VariableSymbol');
  });

  it('writes no payment order for cash, only a note after the one of the user', async () => {
    const xml = await validXml(fixtureInvoice({ note: 'Děkujeme.', paymentMethod: 'Hotově' }));
    expect(xml).not.toContain('PaymentMeans');
    expect(xml).toContain('<Note>Děkujeme.\nZpůsob úhrady: Hotově</Note>');
  });

  it.each([
    ['the date', '2026-09-10', 'Zaplaceno 10. 09. 2026'],
    ['no date', null, 'Zaplaceno'],
  ])('notes that an invoice is paid, with %s, as the paper stamps it', async (_what, paidAt, stamp) => {
    const xml = await validXml(fixtureInvoice({ note: 'Děkujeme.', paid: true, paidAt }));
    expect(xml).toContain(`<Note>Děkujeme.\n${stamp}</Note>`);
    expect(xml).toContain(TRANSFER);
  });
});

describe('isdocPayment', () => {
  it.each([
    ['Převodem', true, []],
    ['', true, []],
    ['Hotově', false, ['Způsob úhrady: Hotově']],
    ['platební kartou', false, ['Způsob úhrady: platební kartou']],
    ['Dobírka', false, ['Způsob úhrady: Dobírka']],
    ['Inkasem z účtu', false, ['Způsob úhrady: Inkasem z účtu']],
    ['Vzájemný zápočet', false, ['Způsob úhrady: Vzájemný zápočet']],
    ['Šekem', false, ['Způsob úhrady: Šekem']],
    ['Hotově nebo převodem', true, ['Způsob úhrady: Hotově nebo převodem']],
    ['Bezhotovostně', true, ['Způsob úhrady: Bezhotovostně']],
    ['Bankovní převod', true, ['Způsob úhrady: Bankovní převod']],
    ['Příkazem k úhradě', true, ['Způsob úhrady: Příkazem k úhradě']],
    ['Na účet', true, ['Způsob úhrady: Na účet']],
    ['QR platba', true, ['Způsob úhrady: QR platba']],
    ['Dle dohody', false, ['Způsob úhrady: Dle dohody']],
    ['PayPal', false, ['Způsob úhrady: PayPal']],
    ['Barter', false, ['Způsob úhrady: Barter']],
    ['Složenkou', false, ['Způsob úhrady: Složenkou']],
    ['Bankovní kartou', false, ['Způsob úhrady: Bankovní kartou']],
    ['Platba kartou přes QR', false, ['Způsob úhrady: Platba kartou přes QR']],
    ['Inkasem na účet', false, ['Způsob úhrady: Inkasem na účet']],
    ['Bankovním šekem', false, ['Způsob úhrady: Bankovním šekem']],
    ['Bezhotovostní zápočet', false, ['Způsob úhrady: Bezhotovostní zápočet']],
    ['Zápočet na účet', false, ['Způsob úhrady: Zápočet na účet']],
    ['Bezhotovostně přes PayPal', false, ['Způsob úhrady: Bezhotovostně přes PayPal']],
    ['Již zaplaceno', false, ['Způsob úhrady: Již zaplaceno']],
    ['Uhrazeno zálohou', false, ['Způsob úhrady: Uhrazeno zálohou']],
    ['Uhrazeno převodem', false, ['Způsob úhrady: Uhrazeno převodem']],
  ])('for the method "%s" has an account to pay to: %s', (paymentMethod, transfer, notes) => {
    const payment = isdocPayment(fixtureInvoice({ paymentMethod }));
    expect(payment.account?.iban).toBe(transfer ? 'CZ6508000000192000145399' : undefined);
    expect(payment.notes).toEqual(notes);
  });

  it.each([
    ['', [], 'Na faktuře chybí číslo účtu, proto není ani v souboru.'],
    [
      'CZ65 0800 0000 1920 0014 5399',
      ['Účet: CZ65 0800 0000 1920 0014 5399'],
      'Účet na faktuře není ve tvaru 123456789/0800, v souboru je jen v poznámce.',
    ],
    // The last digit breaks the mod-11 check.
    [
      '19-2000145398/0800',
      ['Účet: 19-2000145398/0800'],
      'V čísle účtu na faktuře je nejspíš překlep, v souboru je jen v poznámce.',
    ],
  ])('for the account "%s" says that the payment data lack it', (bankAccount, notes, remark) => {
    expect(isdocPayment(invoiceOf({ bankAccount }))).toEqual({ account: null, notes, remark });
  });
});

describe('isdocUuid', () => {
  const uuidOf = (overrides: Partial<Invoice>) => isdocUuid(fixtureInvoice(overrides));

  it('stays the same after an edit of the invoice', async () => {
    expect(await uuidOf({ note: 'Jiná', items: [], paid: true })).toBe(await uuidOf({}));
  });

  it('differs for another number, id and supplier', async () => {
    const { supplier } = fixtureInvoice();
    const other = { ...supplier, party: { ...supplier.party, ico: '90000005' } };
    const uuids = await Promise.all(
      [{}, { number: '2026-09-002' }, { id: '2026-09-001-2' }, { supplier: other }].map(uuidOf),
    );
    expect(new Set(uuids).size).toBe(4);
  });
});

describe('isdocFileName', () => {
  it.each([
    ['2026/09 001', 'faktura-2026-09-001.isdoc'],
    ['../..\\č.', 'faktura.isdoc'],
    ['Faktura', 'faktura.isdoc'],
  ])('makes a safe name of the number %s', (number, name) => {
    expect(isdocFileName(number)).toBe(name);
  });
});

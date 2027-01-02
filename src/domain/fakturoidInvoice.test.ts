import { describe, expect, it } from 'vitest';
import { fakturoidRows, nonPayerCells, type FakturoidCells } from '../test/fakturoidFixture';
import { fixtureProfile } from '../test/invoiceFixture';
import { fakturoidInvoice, type FakturoidResult } from './fakturoidInvoice';
import { invoiceTotals } from './invoiceTotals';

const TODAY = '2026-12-15';

function read(cells: FakturoidCells, vatPayer = true): FakturoidResult {
  const [row] = fakturoidRows(cells);
  if (!row) throw new Error('The fixture has one row.');
  return fakturoidInvoice(row, { vatPayer, profile: null, today: TODAY });
}

function imported(cells: FakturoidCells, vatPayer = true) {
  const result = read(cells, vatPayer);
  if ('skip' in result) throw new Error(`Skipped: ${result.skip}`);
  return result;
}

describe('fakturoidInvoice', () => {
  it('turns a row into an invoice with one line for the whole document', () => {
    expect(imported({ 'Your street2': 'dvůr', 'Paid on': '2026-09-10', 'Sent at': '2026-09-02 08:15:00' })).toEqual({
      invoice: {
        number: '2026-09-001',
        issueDate: '2026-09-02',
        dueDate: '2026-09-16',
        taxableSupplyDate: '2026-09-02',
        variableSymbol: '202609001',
        supplier: {
          party: {
            name: 'Ukázka s.r.o.',
            street: 'Vymyšlená 1, dvůr',
            city: 'Praha',
            zip: '110 00',
            ico: '90000005',
            dic: 'CZ90000005',
          },
          vatPayer: true,
          email: '',
          registryNote: '',
          bankAccount: '19-2000145399/0800',
        },
        appearance: { template: 'invoo', accent: null, logoId: null, brandFooter: false },
        customer: {
          name: 'Odběratel Test a.s.',
          street: 'Testovací 5',
          city: 'Brno',
          zip: '602 00',
          ico: '00001121',
          dic: 'CZ00001121',
        },
        items: [
          { id: 'souhrn', description: 'Vývoj webu', quantity: '1', unit: '', unitPriceCents: 100_000, vatRate: 21 },
        ],
        note: '',
        paymentMethod: 'Převodem',
        showQr: true,
        paid: true,
        paidAt: '2026-09-10',
        sentAt: '2026-09-02',
        remindedAt: null,
      },
      remarks: [],
    });
  });

  it('adds the rounding of the total as its own line without VAT', () => {
    const { invoice } = imported({ Subtotal: '1000,40', 'Rounding adjustment': '-0,48' });
    expect(invoice.items.map((item) => [item.description, item.unitPriceCents, item.vatRate])).toEqual([
      ['Vývoj webu', 100_040, 21],
      ['Zaokrouhlení', -48, 0],
    ]);
  });

  it('keeps the total and VAT of a document whose price was set with VAT', () => {
    const { invoice } = imported({ Subtotal: '82,64', Total: '100,00', 'Remaining amount': '100,00' });
    expect(invoiceTotals(invoice)).toMatchObject({ baseCents: 8_264, vatCents: 1_736, totalCents: 10_000 });
  });

  it.each<[string, FakturoidCells, string]>([
    ['a proforma', { Proforma: 'true' }, 'Zálohové faktury'],
    ['a partial proforma', { 'Partial proforma': 'Ano' }, 'Zálohové faktury'],
    [
      'a kind it does not understand',
      { Proforma: 'snad' },
      'Doklady, u kterých nejde poznat, jestli jde o běžnou fakturu',
    ],
    ['a cancelled invoice', { Status: 'cancelled' }, 'Stornované faktury'],
    ['an invoice with a cancellation date', { 'Cancelled at': '2026-09-05' }, 'Stornované faktury'],
    ['an invoice cancelled in Czech', { Status: 'zrušená' }, 'Stornované faktury'],
    ['a foreign currency', { Currency: 'EUR' }, 'Faktury v jiné měně než v korunách'],
    ['an impossible issue date', { 'Issued on': '2026-02-30' }, 'Faktury bez platného data vystavení'],
    ['an issue date before 2000', { 'Issued on': '1999-12-31' }, 'Faktury bez platného data vystavení'],
    [
      "a payer's invoice without DUZP",
      { 'Taxable fulfillment due': '' },
      'Faktury bez platného data zdanitelného plnění',
    ],
    ['an invoice without a due date', { 'Due on': '', Due: '' }, 'Faktury bez platného data splatnosti'],
    ['an invoice without a customer', { 'Client name': '' }, 'Faktury bez názvu odběratele'],
    ['an incomplete supplier', { 'Your city': '' }, 'Faktury, na kterých chybí tvoje jméno, adresa nebo IČO'],
    ['a supplier name no stored invoice may have', { 'Your name': 'x'.repeat(301) }, 'Faktury s příliš dlouhým textem'],
    [
      'an amount over the limit',
      { Subtotal: '1000000000,01', Total: '1210000000,01' },
      'Faktury s příliš vysokou částkou',
    ],
  ])('leaves out %s', (_, cells, reason) => {
    expect(read(cells)).toEqual({ skip: reason });
  });

  it.each<[string, FakturoidCells, { paid: boolean; paidAt: string | null }, string[]]>([
    [
      'paid with a remaining amount equal to the total',
      { Status: 'paid', 'Paid on': '2026-09-10' },
      { paid: true, paidAt: '2026-09-10' },
      [],
    ],
    ['paid with nothing remaining', { Status: 'paid', 'Remaining amount': '0,00' }, { paid: true, paidAt: null }, []],
    [
      'paid by its date under an unknown status',
      { Status: 'uhrazeno', 'Paid on': '2026-09-10' },
      { paid: true, paidAt: '2026-09-10' },
      [],
    ],
    [
      'paid without a day when that day is in the future',
      { 'Paid on': '2026-12-16' },
      { paid: true, paidAt: null },
      ['date'],
    ],
    ['unpaid when overdue', { Status: 'overdue' }, { paid: false, paidAt: null }, []],
    ['unpaid when uncollectible', { Status: 'uncollectible' }, { paid: false, paidAt: null }, ['uncollectible']],
    [
      'paid after an advance',
      { Status: 'paid', 'Remaining amount': '710,00' },
      { paid: true, paidAt: null },
      ['advancePaid'],
    ],
  ])('marks the invoice %s', (_, cells, state, remarks) => {
    const { invoice, remarks: said } = imported(cells);
    expect({ paid: invoice.paid, paidAt: invoice.paidAt }).toEqual(state);
    expect(said).toEqual(remarks);
  });

  it('offers no QR for the full amount when an advance was deducted from an unpaid invoice', () => {
    const { invoice, remarks } = imported({ 'Remaining amount': '710,00' });
    expect(invoice.showQr).toBe(false);
    expect(remarks).toEqual(['advanceDue']);
  });

  it.each<[string, FakturoidCells, { bankAccount: string; showQr: boolean }]>([
    [
      'the account of the IBAN when only that is given',
      { 'Bank account': '' },
      { bankAccount: '19-2000145399/0800', showQr: true },
    ],
    [
      'an account written with leading zeros in the usual form',
      { 'Bank account': '000019-2000145399/0800', Iban: '' },
      { bankAccount: '19-2000145399/0800', showQr: true },
    ],
    // A valid IBAN of another account.
    [
      'no QR when the IBAN belongs to another account',
      { Iban: 'DE89370400440532013000' },
      { bankAccount: '19-2000145399/0800', showQr: false },
    ],
    [
      'no QR for an account it cannot check',
      { 'Bank account': '123/45', Iban: '' },
      { bankAccount: '123/45', showQr: false },
    ],
    ['no QR for a card payment', { 'Payment method': 'card' }, { bankAccount: '19-2000145399/0800', showQr: false }],
    [
      'a QR for a custom method that is a transfer',
      { 'Payment method': 'custom', 'Payment method human': 'Bankovní převod' },
      { bankAccount: '19-2000145399/0800', showQr: true },
    ],
  ])('gives %s', (_, cells, expected) => {
    const { invoice } = imported(cells);
    expect({ bankAccount: invoice.supplier.bankAccount, showQr: invoice.showQr }).toEqual(expected);
  });

  it.each([
    ['cash', '', 'Hotově'],
    ['cod', '', 'Dobírkou'],
    ['custom', '', ''],
    ['card', 'Kartou přes bránu', 'Kartou přes bránu'],
  ])('names the payment method %s with the text "%s" as "%s"', (method, human, expected) => {
    const { invoice } = imported({ 'Payment method': method, 'Payment method human': human });
    expect(invoice.paymentMethod).toBe(expected);
  });

  it('leaves out a variable symbol of 11 digits instead of shortening it', () => {
    const { invoice, remarks } = imported({ 'Variable symbol': '12345678901' });
    expect(invoice.variableSymbol).toBe('');
    expect(remarks).toEqual(['symbol']);
  });

  it('counts the due date from the term when the date is missing', () => {
    expect(imported({ 'Due on': '', Due: '30' }).invoice.dueDate).toBe('2026-10-02');
  });

  it("dates a non-payer's supply by the issue date", () => {
    const cells = { ...nonPayerCells('500,00'), 'Taxable fulfillment due': '' };
    expect(imported(cells, false).invoice.taxableSupplyDate).toBe('2026-09-02');
  });

  it('keeps a foreign country in the address', () => {
    expect(imported({ 'Client city': 'Wien', 'Client country': 'AT' }).invoice.customer.city).toBe('Wien, AT');
  });

  it('cuts a subject that is too long', () => {
    const { invoice, remarks } = imported({ Subject: 'x'.repeat(301) });
    expect(invoice.items[0]?.description).toBe('x'.repeat(300));
    expect(remarks).toEqual(['subject']);
  });

  it.each([
    ['00001121', 'invoo'],
    ['90000005', 'klasik'],
  ])('takes the look of the profile only for the same supplier (profile IČO %s)', (ico, template) => {
    const [row] = fakturoidRows({});
    const base = fixtureProfile();
    const profile = {
      ...base,
      party: { ...base.party, ico },
      appearance: { template: 'klasik' as const, accent: null, logoId: null, brandFooter: true },
    };
    expect(row && fakturoidInvoice(row, { vatPayer: true, profile, today: TODAY })).toMatchObject({
      invoice: { appearance: { template, brandFooter: false } },
    });
  });

  it.each<[string, FakturoidCells, string[]]>([
    ['a status it does not know', { Status: 'void' }, ['status']],
    ['an unknown word for a tax document', { 'Tax document': 'snad' }, ['taxDocument']],
    [
      'a VAT rate of 12 % known only from the amounts',
      { Total: '1120,00', 'Remaining amount': '1120,00', Vat: '' },
      ['rate'],
    ],
  ])('asks the user to check %s', (_, cells, remarks) => {
    const result = imported(cells);
    expect(result.remarks).toEqual(remarks);
    expect(result.invoice.paid).toBe(false);
  });

  it('keeps a foreign IBAN as the account when there is no other', () => {
    const { invoice, remarks } = imported({ 'Bank account': '', Iban: 'DE89 3704 0044 0532 0130 00' });
    expect(invoice.supplier.bankAccount).toBe('DE89 3704 0044 0532 0130 00');
    expect(invoice.showQr).toBe(false);
    expect(remarks).toEqual(['account']);
  });

  it('says that the QR is off because the account and the IBAN differ', () => {
    expect(imported({ Iban: 'DE89370400440532013000' }).remarks).toEqual(['accountConflict']);
  });

  it('imports an invoice whose IBAN is too long to be stored, without it', () => {
    expect(imported({ 'Bank account': '', Iban: '1'.repeat(301) }).invoice.supplier.bankAccount).toBe('');
  });
});

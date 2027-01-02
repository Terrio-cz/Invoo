import { describe, expect, it } from 'vitest';
import type { Invoice } from '../domain/invoice';
import { creditBalances } from '../domain/creditBalance';
import type { Period } from '../domain/period';
import {
  fixtureCredit,
  fixtureInvoice,
  fixtureItem,
  fixtureReverseCharge,
  fixtureWithVat,
} from '../test/invoiceFixture';
import { accountantCsv, accountantFileName, selectForExport, type ExportDate } from './accountantExport';

const PAYER = { ...fixtureInvoice().supplier, vatPayer: true };

/** The data rows as cells, for invoices whose texts hold no semicolon. */
function rows(invoices: Invoice[]): string[][] {
  return accountantCsv(invoices, creditBalances(invoices), '2026-09-02')
    .split('\r\n')
    .slice(1, -1)
    .map((line) => line.split(';'));
}

/** From "Základ 21 %" to "Celkem". */
const amounts = (invoice: Invoice) => rows([invoice])[0]?.slice(7, 16);

describe('accountantCsv', () => {
  it('says an invoice is cancelled also when its credit note is not in the export', () => {
    const invoice = fixtureInvoice();
    const balances = creditBalances([invoice, fixtureCredit(invoice)]);
    const [, row = ''] = accountantCsv([invoice], balances, '2026-12-01').split('\r\n');
    expect(row.split(';').at(-4)).toBe('Zrušeno dobropisem');
  });

  it('splits a payer invoice by rate and adds up to the total of the app', () => {
    const invoice = fixtureInvoice({
      supplier: PAYER,
      items: [
        fixtureItem('Vývoj', '3', 123_450, 21),
        fixtureItem('Kniha', '1', 10_000, 12),
        fixtureItem('Poštovné', '1', 20_000, 0),
      ],
    });
    expect(amounts(invoice)).toEqual(['"3703,50"', '"777,74"', '100', '12', '200', '', '', '', '"4793,24"']);
  });

  it('exports the bases and VAT left after an item discount and an invoice discount', () => {
    // Lines: 3 000,00 less 10 % = 2 700,00 at 21 %; 500,00 less 100,00 = 400,00 at 12 %. The 100,00 off the invoice
    // splits 87,10 and 12,90 (the odd haléř to the larger remainder). 2 612,90 + 548,71 + 387,10 + 46,45 = 3 595,16.
    const invoice = fixtureInvoice({
      supplier: PAYER,
      items: [
        { ...fixtureItem('Vývoj', '3', 100_000, 21), discount: { kind: 'percent', basisPoints: 1_000 } },
        { ...fixtureItem('Kniha', '1', 50_000, 12), discount: { kind: 'amount', cents: 10_000 } },
      ],
      discount: { kind: 'amount', cents: 10_000 },
    });
    expect(amounts(invoice)).toEqual(['"2612,90"', '"548,71"', '"387,10"', '"46,45"', '', '', '', '', '"3595,16"']);
  });

  it("puts a non-payer's amount in its own column and leaves DUZP and the rates empty", () => {
    const row = rows([fixtureInvoice()])[0];
    expect([row?.[2], ...(row?.slice(7, 16) ?? [])]).toEqual(['', '', '', '', '', '', '', '8000', '', '8000']);
  });

  it('gives the reverse charge its own base, so the columns add up to the total', () => {
    // 6 120,00 + 1 285,20 + 225,00 + 27,00 + 90,00 + 1 620,00 = 9 367,20.
    const [header = ''] = accountantCsv([], new Map(), '2026-09-02').split('\r\n');
    expect(header.split(';').slice(11, 13)).toEqual(['Základ 0 %', 'Základ v přenesené daňové povinnosti']);
    expect(amounts(fixtureReverseCharge())).toEqual([
      '6120',
      '"1285,20"',
      '225',
      '27',
      '90',
      '1620',
      '',
      '',
      '"9367,20"',
    ]);
  });

  it('writes the base and VAT taken out of prices with VAT', () => {
    expect(amounts(fixtureWithVat())).toEqual(['"82,64"', '"17,36"', '', '', '', '', '', '', '100']);
  });

  it("keeps a payer's 0 % supply in the 0 % base", () => {
    const invoice = fixtureInvoice({ supplier: PAYER, items: [fixtureItem('Export', '1', 20_000, 0)] });
    expect(amounts(invoice)).toEqual(['', '', '', '', '200', '', '', '', '200']);
  });

  describe('with the rounding of an imported invoice', () => {
    // 999,60 at 21 % is 209,92 of VAT (209,916); the import added 0,48 to reach 1 210,00.
    const imported = (overrides: Partial<Invoice> = {}) =>
      fixtureInvoice({
        supplier: PAYER,
        items: [
          fixtureItem('Vývoj webu', '1', 99_960, 21, 'souhrn'),
          fixtureItem('Zaokrouhlení', '1', 48, 0, 'zaokrouhleni'),
        ],
        ...overrides,
      });

    it("gives a payer's rounding its own column and leaves the 0 % base empty", () => {
      expect(amounts(imported())).toEqual(['"999,60"', '"209,92"', '', '', '', '', '', '"0,48"', '1210']);
    });

    it('writes a rounding down with a minus', () => {
      // 1 000,40 at 21 % is 210,08 of VAT (210,084); less 0,48 it is 1 210,00.
      const invoice = imported({
        items: [
          fixtureItem('Vývoj webu', '1', 100_040, 21, 'souhrn'),
          fixtureItem('Zaokrouhlení', '1', -48, 0, 'zaokrouhleni'),
        ],
      });
      expect(amounts(invoice)).toEqual(['"1000,40"', '"210,08"', '', '', '', '', '', '"-0,48"', '1210']);
    });

    it('keeps a 0 % line added later in the 0 % base, without the rounding', () => {
      const invoice = imported();
      invoice.items.push(fixtureItem('Poštovné', '1', 20_000, 0));
      expect(amounts(invoice)).toEqual(['"999,60"', '"209,92"', '', '', '200', '', '', '"0,48"', '1410']);
    });

    it("leaves a non-payer's rounding in their amount", () => {
      // 999,52 + 0,48 = 1 000,00.
      const invoice = imported({ supplier: { ...PAYER, vatPayer: false } });
      invoice.items[0] = fixtureItem('Vývoj webu', '1', 99_952, 0, 'souhrn');
      expect(amounts(invoice)).toEqual(['', '', '', '', '', '', '1000', '', '1000']);
    });

    it('leaves the bases as the invoice has them when a discount off the invoice was added', () => {
      // 100,00 off 1 000,08 splits 99,95 and 0,05 (the odd haléř to the larger remainder): 899,65 with 188,93 of VAT
      // (188,9265) and 0,43, together 1 089,01.
      const invoice = imported({ discount: { kind: 'amount', cents: 10_000 } });
      expect(amounts(invoice)).toEqual(['"899,65"', '"188,93"', '', '', '"0,43"', '', '', '', '"1089,01"']);
    });
  });

  it('invents no paid date for an invoice paid without one', () => {
    expect(rows([fixtureInvoice({ paid: true, paidAt: null })])[0]?.slice(16, 18)).toEqual(['', 'Zaplaceno']);
  });

  it('gives an unpaid invoice no paid date, even with one stored', () => {
    expect(rows([fixtureInvoice({ paid: false, paidAt: '2026-09-10' })])[0]?.[16]).toBe('');
  });

  it('orders the rows by number, not by its text', () => {
    const numbers = rows([fixtureInvoice({ number: 'F-1000' }), fixtureInvoice({ number: 'F-999' })]);
    expect(numbers.map((row) => row[0])).toEqual(['F-999', 'F-1000']);
  });
});

describe('selectForExport', () => {
  const september = { from: '2026-09-01', to: '2026-09-30' };
  const october = { from: '2026-10-01', to: '2026-10-31' };

  it.each<[ExportDate, typeof september, number]>([
    ['issueDate', september, 1],
    ['issueDate', october, 0],
    ['taxableSupplyDate', september, 0],
    ['taxableSupplyDate', october, 1],
  ])('filters by %s within %o, ends included', (by, range, count) => {
    const invoice = fixtureInvoice({ supplier: PAYER, issueDate: '2026-09-30', taxableSupplyDate: '2026-10-01' });
    expect(selectForExport([invoice], by, range).selected).toHaveLength(count);
  });

  it('files a non-payer by the issue date even when DUZP is chosen', () => {
    const invoice = fixtureInvoice({ issueDate: '2026-09-02', taxableSupplyDate: '2026-10-05' });
    expect(selectForExport([invoice], 'taxableSupplyDate', september).selected).toEqual([invoice]);
  });

  it('reports an undated invoice instead of placing it', () => {
    const invoice = fixtureInvoice({ issueDate: '' });
    expect(selectForExport([invoice], 'issueDate', september)).toEqual({ selected: [], undated: [invoice] });
  });
});

describe('accountantFileName', () => {
  it.each<[Period, ExportDate, string]>([
    [{ kind: 'month', year: 2026, month: 9 }, 'taxableSupplyDate', 'invoo-faktury-2026-09-podle-duzp.csv'],
    [{ kind: 'quarter', year: 2026, quarter: 3 }, 'issueDate', 'invoo-faktury-2026-Q3-podle-vystaveni.csv'],
    [{ kind: 'year', year: 2026 }, 'issueDate', 'invoo-faktury-2026-podle-vystaveni.csv'],
    [
      { kind: 'custom', from: '2026-09-01', to: '2026-09-15' },
      'taxableSupplyDate',
      'invoo-faktury-2026-09-01-az-2026-09-15-podle-duzp.csv',
    ],
    [{ kind: 'year', year: 202 }, 'issueDate', 'invoo-faktury-0202-podle-vystaveni.csv'],
  ])('names the file of %o by %s', (period, by, name) => {
    expect(accountantFileName(period, by)).toBe(name);
  });
});

describe('accountant export of credit notes', () => {
  const invoice = fixtureInvoice({ supplier: PAYER, taxableSupplyDate: '2026-12-01', issueDate: '2026-12-01' });
  const credit = fixtureCredit(invoice, {
    taxableSupplyDate: '2026-12-30',
    issueDate: '2026-12-30',
    sentAt: '2027-02-02',
  });

  it('names the document, what it corrects and why, and keeps a formula in the reason as text', () => {
    const [header = '', first = '', second = ''] = accountantCsv(
      [invoice, { ...credit, creditOf: { ...credit.creditOf!, reason: '=1+1' } }],
      creditBalances([invoice, credit]),
      '2027-03-01',
    ).split('\r\n');
    expect(header.split(';').slice(-3)).toEqual(['Doklad', 'Opravuje fakturu', 'Důvod opravy']);
    expect(first.split(';').slice(-3)).toEqual(['Faktura', '', '']);
    const [kind, corrected, reason] = second.split(';').slice(-3);
    expect([kind, reason]).toEqual(['Dobropis', "'=1+1"]);
    expect(corrected).toContain('2026-09-001');
  });

  it('places a credit sent later into the period of that day by DUZP, not by issue date', () => {
    const range = { from: '2027-02-01', to: '2027-02-28' };
    expect(selectForExport([invoice, credit], 'taxableSupplyDate', range).selected).toEqual([credit]);
    expect(selectForExport([invoice, credit], 'issueDate', range).selected).toEqual([]);
    expect(rows([credit])[0]?.[2]).toBe('2027-02-02');
  });
});

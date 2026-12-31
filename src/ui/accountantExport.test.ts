import { describe, expect, it } from 'vitest';
import type { Invoice } from '../domain/invoice';
import type { Period } from '../domain/period';
import { fixtureInvoice, fixtureItem, fixtureReverseCharge } from '../test/invoiceFixture';
import { accountantCsv, accountantFileName, selectForExport, type ExportDate } from './accountantExport';

const PAYER = { ...fixtureInvoice().supplier, vatPayer: true };

/** The data rows as cells, for invoices whose texts hold no semicolon. */
function rows(invoices: Invoice[]): string[][] {
  return accountantCsv(invoices, '2026-09-02')
    .split('\r\n')
    .slice(1, -1)
    .map((line) => line.split(';'));
}

/** From "Základ 21 %" to "Celkem". */
const amounts = (invoice: Invoice) => rows([invoice])[0]?.slice(7, 15);

describe('accountantCsv', () => {
  it('splits a payer invoice by rate and adds up to the total of the app', () => {
    const invoice = fixtureInvoice({
      supplier: PAYER,
      items: [
        fixtureItem('Vývoj', '3', 123_450, 21),
        fixtureItem('Kniha', '1', 10_000, 12),
        fixtureItem('Poštovné', '1', 20_000, 0),
      ],
    });
    expect(amounts(invoice)).toEqual(['"3703,50"', '"777,74"', '100', '12', '200', '', '', '"4793,24"']);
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
    expect(amounts(invoice)).toEqual(['"2612,90"', '"548,71"', '"387,10"', '"46,45"', '', '', '', '"3595,16"']);
  });

  it("puts a non-payer's amount in its own column and leaves DUZP and the rates empty", () => {
    const row = rows([fixtureInvoice()])[0];
    expect([row?.[2], ...(row?.slice(7, 15) ?? [])]).toEqual(['', '', '', '', '', '', '', '8000', '8000']);
  });

  it('gives the reverse charge its own base, so the columns add up to the total', () => {
    // 6 120,00 + 1 285,20 + 225,00 + 27,00 + 90,00 + 1 620,00 = 9 367,20.
    const [header = ''] = accountantCsv([], '2026-09-02').split('\r\n');
    expect(header.split(';').slice(11, 13)).toEqual(['Základ 0 %', 'Základ v přenesené daňové povinnosti']);
    expect(amounts(fixtureReverseCharge())).toEqual(['6120', '"1285,20"', '225', '27', '90', '1620', '', '"9367,20"']);
  });

  it("keeps a payer's 0 % supply in the 0 % base", () => {
    const invoice = fixtureInvoice({ supplier: PAYER, items: [fixtureItem('Export', '1', 20_000, 0)] });
    expect(amounts(invoice)).toEqual(['', '', '', '', '200', '', '', '200']);
  });

  it('invents no paid date for an invoice paid without one', () => {
    expect(rows([fixtureInvoice({ paid: true, paidAt: null })])[0]?.slice(15)).toEqual(['', 'Zaplaceno']);
  });

  it('gives an unpaid invoice no paid date, even with one stored', () => {
    expect(rows([fixtureInvoice({ paid: false, paidAt: '2026-09-10' })])[0]?.[15]).toBe('');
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

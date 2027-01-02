import { describe, expect, it } from 'vitest';
import {
  fixtureCredit,
  fixtureInvoice,
  fixtureItem,
  fixtureReverseCharge,
  fixtureWithVat,
} from '../test/invoiceFixture';
import type { Invoice } from './invoice';
import type { VatPeriod } from './vatPeriod';
import { vatPeriods, vatSummary } from './vatSummary';

const ICO = '00001121';
const OCTOBER: VatPeriod = { kind: 'month', year: 2026, month: 10 };

/** A VAT payer's invoice of one item, its number also its id. */
function payer(number: string, taxableSupplyDate: string, overrides: Partial<Invoice> = {}): Invoice {
  const { supplier } = fixtureReverseCharge();
  return fixtureInvoice({
    id: number,
    number,
    taxableSupplyDate,
    supplier,
    items: [fixtureItem('Práce', '1', 10_000, 21)],
    ...overrides,
  });
}

const numbers = (entries: { invoice: Invoice }[]) => entries.map(({ invoice }) => invoice.number);

describe('vatSummary', () => {
  it('adds up what each invoice prints and never computes VAT from the base of the period', () => {
    const half = [fixtureItem('Drobnost', '1', 50, 21)];
    const summary = vatSummary(
      [
        fixtureReverseCharge({ taxableSupplyDate: '2026-10-31' }),
        payer('2026-10-001', '2026-10-01', { items: half }),
        payer('2026-10-002', '2026-10-15', { items: half }),
      ],
      ICO,
      OCTOBER,
    );
    expect(summary.counted.rows).toEqual([
      // 612 000 + 50 + 50; VAT 128 520 + 11 + 11, while 21 % of the summed base rounds to 128 541.
      { treatment: 21, baseCents: 612_100, vatCents: 128_542 },
      { treatment: 12, baseCents: 22_500, vatCents: 2_700 },
      { treatment: 0, baseCents: 9_000, vatCents: 0 },
      { treatment: 'reverseCharge', baseCents: 162_000, vatCents: null },
    ]);
    expect(summary.counted.baseCents).toBe(805_600);
    expect(summary.counted.vatCents).toBe(131_242);
  });

  it('counts the base and VAT taken out of prices with VAT', () => {
    const summary = vatSummary([fixtureWithVat({ taxableSupplyDate: '2026-10-01' })], ICO, OCTOBER);
    expect(summary.counted.rows).toEqual([{ treatment: 21, baseCents: 8_264, vatCents: 1_736 }]);
  });

  const DUZP = ['2026-09-30', '2026-10-01', '2026-10-31', '2026-11-01', '2026-12-31', '2027-01-01'];

  it.each<[string, VatPeriod, string[]]>([
    ['October', OCTOBER, ['2026-10-01', '2026-10-31']],
    ['Q4 2026', { kind: 'quarter', year: 2026, quarter: 4 }, ['2026-10-01', '2026-10-31', '2026-11-01', '2026-12-31']],
    ['Q1 2027', { kind: 'quarter', year: 2027, quarter: 1 }, ['2027-01-01']],
  ])('takes the DUZP from the first to the last day of %s', (_, period, expected) => {
    const invoices = DUZP.map((date) => payer(date, date));
    expect(numbers(vatSummary(invoices, ICO, period).counted.entries)).toEqual(expected);
  });

  it('groups by the DUZP, not by the issue date', () => {
    const invoices = [payer('1', '2026-10-31', { issueDate: '2026-11-02' })];
    expect(vatSummary(invoices, ICO, OCTOBER).counted.entries).toHaveLength(1);
    expect(vatSummary(invoices, ICO, { ...OCTOBER, month: 11 }).counted.entries).toHaveLength(0);
  });

  it('keeps the sign of a negative line and rounds it away from zero', () => {
    const items = [fixtureItem('Práce', '1', 10_000, 12), fixtureItem('Vratka', '1', -50, 21)];
    const { counted } = vatSummary([payer('1', '2026-10-05', { items })], ICO, OCTOBER);
    expect(counted.rows).toEqual([
      { treatment: 21, baseCents: -50, vatCents: -11 },
      { treatment: 12, baseCents: 10_000, vatCents: 1_200 },
    ]);
    expect([counted.baseCents, counted.vatCents]).toEqual([9_950, 1_189]);
  });

  it('only counts an own non-payer invoice, never in the 0 % base', () => {
    const invoice = fixtureInvoice({ issueDate: '2026-10-05', taxableSupplyDate: '2026-10-05' });
    const summary = vatSummary([invoice], ICO, OCTOBER);
    expect(summary.counted.rows).toEqual([]);
    expect(summary.nonPayerCount).toBe(1);
  });

  it('lists apart the invoices without a DUZP or with another IČO', () => {
    const { supplier } = fixtureReverseCharge();
    const other = { supplier: { ...supplier, party: { ...supplier.party, ico: '90000005' } } };
    const summary = vatSummary(
      [payer('undated', ''), payer('other', '2026-10-05', other), payer('other-november', '2026-11-05', other)],
      ICO,
      OCTOBER,
    );
    expect(numbers(summary.counted.entries)).toEqual([]);
    expect(numbers(summary.undated.entries)).toEqual(['undated']);
    expect(numbers(summary.otherSupplier.entries)).toEqual(['other']);
  });

  it('orders equal dates by the number as a number', () => {
    const invoices = [payer('2026-1000', '2026-10-05'), payer('2026-999', '2026-10-05')];
    expect(numbers(vatSummary(invoices, ICO, OCTOBER).counted.entries)).toEqual(['2026-999', '2026-1000']);
  });

  describe('with the rounding of an imported invoice', () => {
    // 1 000,00 at 21 % is 210,00 of VAT; the import took 0,48 off to reach the 1 209,52 of the original.
    const imported = (number: string, roundingCents = -48, overrides: Partial<Invoice> = {}) =>
      payer(number, '2026-10-05', {
        items: [
          fixtureItem('Vývoj webu', '1', 100_000, 21, 'souhrn'),
          fixtureItem('Zaokrouhlení', '1', roundingCents, 0, 'zaokrouhleni'),
        ],
        ...overrides,
      });

    it('keeps it out of every base and makes no 0 % row of it', () => {
      const { counted } = vatSummary([imported('1')], ICO, OCTOBER);
      expect(counted.rows).toEqual([{ treatment: 21, baseCents: 100_000, vatCents: 21_000 }]);
      expect([counted.baseCents, counted.vatCents, counted.roundingCents]).toEqual([100_000, 21_000, -48]);
      expect(counted.entries.map((entry) => [entry.baseCents, entry.roundingCents])).toEqual([[100_000, -48]]);
    });

    it('leaves a real 0 % line alone in the 0 % row', () => {
      const invoice = imported('1');
      invoice.items.push(fixtureItem('Poštovné', '1', 20_000, 0));
      const { counted } = vatSummary([invoice], ICO, OCTOBER);
      expect(counted.rows).toEqual([
        { treatment: 21, baseCents: 100_000, vatCents: 21_000 },
        { treatment: 0, baseCents: 20_000, vatCents: 0 },
      ]);
      expect([counted.baseCents, counted.roundingCents]).toEqual([120_000, -48]);
    });

    it('takes the bases as the invoice prints them once it has an invoice discount', () => {
      // 100,00 off 999,60 + 0,48 splits 99,95 and 0,05: 899,65 with 188,93 of VAT (188,9265) and 0,43 at 0 %.
      const invoice = imported('1', 48, {
        items: [
          fixtureItem('Vývoj webu', '1', 99_960, 21, 'souhrn'),
          fixtureItem('Zaokrouhlení', '1', 48, 0, 'zaokrouhleni'),
        ],
        discount: { kind: 'amount', cents: 10_000 },
      });
      const { counted } = vatSummary([invoice], ICO, OCTOBER);
      expect(counted.rows).toEqual([
        { treatment: 21, baseCents: 89_965, vatCents: 18_893 },
        { treatment: 0, baseCents: 43, vatCents: 0 },
      ]);
      expect([counted.baseCents, counted.roundingCents]).toEqual([90_008, 0]);
    });

    it('makes no 0 % row of two roundings that cancel out', () => {
      const { counted } = vatSummary([imported('1', -48), imported('2', 48)], ICO, OCTOBER);
      expect(counted.rows).toEqual([{ treatment: 21, baseCents: 200_000, vatCents: 42_000 }]);
      expect([counted.baseCents, counted.roundingCents]).toEqual([200_000, 0]);
    });

    it('keeps it out of the sums of the invoices left out too', () => {
      const { supplier } = fixtureReverseCharge();
      const other = { ...supplier, party: { ...supplier.party, ico: '90000005' } };
      const summary = vatSummary(
        [imported('undated', -48, { taxableSupplyDate: '' }), imported('other', 48, { supplier: other })],
        ICO,
        OCTOBER,
      );
      for (const group of [summary.undated, summary.otherSupplier]) {
        expect(group.rows).toEqual([{ treatment: 21, baseCents: 100_000, vatCents: 21_000 }]);
        expect([group.baseCents, group.vatCents]).toEqual([100_000, 21_000]);
      }
    });

    it('counts a rounding row rewritten into an ordinary line as a supply', () => {
      const invoice = imported('1');
      invoice.items[1] = fixtureItem('Poštovné', '1', 48, 0, 'zaokrouhleni');
      const { counted } = vatSummary([invoice], ICO, OCTOBER);
      expect(counted.rows).toContainEqual({ treatment: 0, baseCents: 48, vatCents: 0 });
      expect([counted.baseCents, counted.roundingCents]).toEqual([100_048, 0]);
    });
  });
});

describe('vatPeriods', () => {
  it('offers the current, the last finished and every used period once, newest first', () => {
    const invoices = [payer('1', '2025-03-05'), payer('2', '2026-10-05'), payer('3', '2026-10-06')];
    expect(vatPeriods(invoices, 'month', '2026-11-10')).toEqual([
      { kind: 'month', year: 2026, month: 11 },
      { kind: 'month', year: 2026, month: 10 },
      { kind: 'month', year: 2025, month: 3 },
    ]);
  });

  it('offers a period that holds only invoices of another IČO, where they are listed as left out', () => {
    const { supplier } = fixtureReverseCharge();
    const invoices = [
      payer('other', '2026-03-05', { supplier: { ...supplier, party: { ...supplier.party, ico: '90000005' } } }),
    ];
    const march: VatPeriod = { kind: 'month', year: 2026, month: 3 };
    expect(vatPeriods(invoices, 'month', '2026-12-31')).toContainEqual(march);
    expect(vatPeriods(invoices, 'quarter', '2026-12-31')).toContainEqual({ kind: 'quarter', year: 2026, quarter: 1 });
    expect(numbers(vatSummary(invoices, ICO, march).otherSupplier.entries)).toEqual(['other']);
  });
});

describe('vatSummary with a credit note', () => {
  const invoice = payer('2026-12-001', '2026-12-10');
  const month = (year: number, m: number): VatPeriod => ({ kind: 'month', year, month: m });
  const late = { taxableSupplyDate: '2026-12-30', issueDate: '2027-01-04' };

  it.each<[string, Partial<Invoice>, VatPeriod]>([
    ['issued after the correction in the month of issue', late, month(2027, 1)],
    ['sent later still in the month it was sent', { ...late, sentAt: '2027-02-02' }, month(2027, 2)],
    ['marked sent before its issue date in the month of issue', { ...late, sentAt: '2026-12-30' }, month(2027, 1)],
    [
      'sent before the correction in the month of the correction',
      { taxableSupplyDate: '2027-03-01', issueDate: '2027-01-04', sentAt: '2027-01-05' },
      month(2027, 3),
    ],
  ])('counts one %s', (_, dates, period) => {
    const summary = vatSummary([invoice, fixtureCredit(invoice, dates)], ICO, period);
    expect(numbers(summary.counted.entries)).toEqual(['D2027-001']);
    expect([summary.counted.baseCents, summary.counted.vatCents]).toEqual([-10_000, -2_100]);
  });

  it('offers the period a credit note falls in', () => {
    const credit = fixtureCredit(invoice, { ...late, sentAt: '2027-02-02' });
    expect(vatPeriods([credit], 'month', '2026-12-31')).toEqual([month(2027, 2), month(2026, 12), month(2026, 11)]);
  });

  it('takes the rounding of an import back as a rounding, not as a supply at 0 %', () => {
    const imported = payer('2026-12-002', '2026-12-10', {
      items: [
        fixtureItem('Souhrn', '1', 99_960, 21, 'souhrn'),
        fixtureItem('Zaokrouhlení', '1', 48, 0, 'zaokrouhleni'),
      ],
    });
    const { counted } = vatSummary([fixtureCredit(imported)], ICO, month(2027, 1));
    expect(counted.rows).toEqual([{ treatment: 21, baseCents: -99_960, vatCents: -20_992 }]);
    expect([counted.baseCents, counted.roundingCents]).toEqual([-99_960, -48]);
    expect(counted.entries[0]?.totals.totalCents).toBe(-121_000);
  });

  it("leaves a non-payer's credit note out of the count of invoices", () => {
    const own = fixtureInvoice({ issueDate: '2027-01-02', taxableSupplyDate: '2027-01-02' });
    expect(vatSummary([own, fixtureCredit(own)], ICO, month(2027, 1)).nonPayerCount).toBe(1);
  });
});

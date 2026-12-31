import { describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureItem, fixtureReverseCharge } from '../test/invoiceFixture';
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

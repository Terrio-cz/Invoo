import { describe, expect, it } from 'vitest';
import {
  fixtureCredit,
  fixtureDiscounted,
  fixtureInvoice,
  fixtureItem,
  fixtureReverseCharge,
  fixtureWithVat,
} from '../test/invoiceFixture';
import { defaultIncomeYear, incomeSummary, incomeYears } from './incomeSummary';
import type { Invoice } from './invoice';

const ICO = '00001121';

function paid(paidAt: string | null, overrides: Partial<Invoice> = {}): Invoice {
  return fixtureInvoice({ paid: true, paidAt, ...overrides });
}

function supplierWith(ico: string): Invoice['supplier'] {
  const { supplier } = fixtureInvoice();
  return { ...supplier, party: { ...supplier.party, ico } };
}

describe('incomeSummary', () => {
  it('counts an invoice in the year it was paid', () => {
    const late = paid('2026-01-02', { issueDate: '2025-12-20' });
    expect(incomeSummary([late], ICO, 2026).counted.cents).toBe(800_000);
    expect(incomeSummary([late], ICO, 2025).counted.cents).toBe(0);
  });

  it('keeps the first and the last day of the year and drops the day before', () => {
    const invoices = [
      paid('2025-12-31', { id: 'a', number: 'a' }),
      paid('2026-01-01', { id: 'b', number: 'b' }),
      paid('2026-12-31', { id: 'c', number: 'c' }),
    ];
    expect(incomeSummary(invoices, ICO, 2026).counted.entries.map((entry) => entry.invoice.number)).toEqual(['b', 'c']);
  });

  it('takes each invoice by its own VAT status when the status changed during the year', () => {
    const payer = fixtureDiscounted({ paid: true, paidAt: '2026-10-01' });
    expect(incomeSummary([paid('2026-03-01'), payer], ICO, 2026).counted.cents).toBe(1_434_500);
  });

  // 100,00 with 21 % VAT inside.
  it('counts prices including VAT without it', () => {
    const invoice = fixtureWithVat({ paid: true, paidAt: '2026-10-01' });
    expect(incomeSummary([invoice], ICO, 2026).counted.cents).toBe(8_264);
  });

  it('counts the reverse charge base', () => {
    const invoice = fixtureReverseCharge({ paid: true, paidAt: '2026-10-01' });
    expect(incomeSummary([invoice], ICO, 2026).counted.cents).toBe(805_500);
  });

  it.each([2025, 2026])('lists invoices paid without a date apart, whatever the year (%i)', (year) => {
    const summary = incomeSummary(
      [paid(null), fixtureDiscounted({ id: 'b', number: 'b', paid: true, paidAt: '' })],
      ICO,
      year,
    );
    expect(summary.undated.cents).toBe(1_434_500);
    expect(summary.counted.cents).toBe(0);
  });

  it('leaves an unpaid invoice out of every group', () => {
    const summary = incomeSummary([fixtureInvoice()], ICO, 2026);
    expect([summary.counted, summary.undated, summary.otherSupplier].flatMap((group) => group.entries)).toEqual([]);
  });

  it('lists an invoice of another IČO apart with its total', () => {
    const summary = incomeSummary([paid('2026-03-01', { supplier: supplierWith('90000005') })], ICO, 2026);
    expect(summary.otherSupplier.cents).toBe(800_000);
    expect(summary.counted.cents).toBe(0);
  });

  it('lists an undated invoice of another IČO apart, not with the own undated ones', () => {
    const summary = incomeSummary([paid(null, { supplier: supplierWith('90000005') })], ICO, 2026);
    expect(summary.otherSupplier.cents).toBe(800_000);
    expect(summary.undated.cents).toBe(0);
  });

  it('leaves out an invoice of another IČO paid in another year', () => {
    const summary = incomeSummary([paid('2025-03-01', { supplier: supplierWith('90000005') })], ICO, 2026);
    expect(summary.otherSupplier.entries).toEqual([]);
  });

  it.each([
    ['', true],
    ['   ', true],
    [ICO, false],
  ])('marks for the own IČO "%s" whether every supplier is counted: %s', (ico, all) => {
    expect(incomeSummary([], ico, 2026).allSuppliers).toBe(all);
  });

  it.each(['', '000 01 121'])('counts an invoice with the supplier IČO "%s" as own', (ico) => {
    expect(incomeSummary([paid('2026-03-01', { supplier: supplierWith(ico) })], ICO, 2026).counted.cents).toBe(800_000);
  });

  it('subtracts a paid credit note', () => {
    const credit = paid('2026-04-01', { id: 'c', number: 'c', items: [fixtureItem('Dobropis', '1', -200_000)] });
    expect(incomeSummary([paid('2026-03-01'), credit], ICO, 2026).counted.cents).toBe(600_000);
  });

  it('orders by payment date and then by number as a number', () => {
    const invoices = [
      paid('2026-05-02', { id: 'a', number: '2026-1' }),
      paid('2026-05-01', { id: 'b', number: '2026-1000' }),
      paid('2026-05-01', { id: 'c', number: '2026-999' }),
    ];
    expect(incomeSummary(invoices, ICO, 2026).counted.entries.map((entry) => entry.invoice.number)).toEqual([
      '2026-999',
      '2026-1000',
      '2026-1',
    ]);
  });
});

describe('defaultIncomeYear', () => {
  it.each([
    ['2026-12-31', 2026],
    ['2027-01-01', 2026],
    ['2027-06-30', 2026],
    ['2027-07-01', 2027],
  ])('offers on %s the year %i', (today, year) => {
    expect(defaultIncomeYear(today)).toBe(year);
  });
});

describe('incomeYears', () => {
  it('offers an older year that has a payment', () => {
    expect(incomeYears([paid('2023-05-01')], '2026-09-02')).toEqual([2026, 2025, 2023]);
  });
});

describe('incomeSummary with a credit note', () => {
  it('lowers the year the money went back, not the year it came', () => {
    const invoice = paid('2026-10-01');
    const refund = fixtureCredit(invoice, {
      items: [fixtureItem('Vrácení', '1', 300_000)],
      paid: true,
      paidAt: '2027-01-10',
    });
    expect(incomeSummary([invoice, refund], ICO, 2026).counted.cents).toBe(800_000);
    expect(incomeSummary([invoice, refund], ICO, 2027).counted.cents).toBe(-300_000);
  });
});

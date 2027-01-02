import { describe, expect, it } from 'vitest';
import { fixtureCredit, fixtureInvoice, fixtureItem } from '../test/invoiceFixture';
import type { Invoice } from './invoice';
import { paymentStats } from './paymentStats';

function paid(name: string, issueDate: string, dueDate: string, paidAt: string | null, ico = ''): Invoice {
  return fixtureInvoice({
    issueDate,
    dueDate,
    paid: true,
    paidAt,
    customer: { name, street: '', city: '', zip: '', ico, dic: '' },
  });
}

describe('paymentStats', () => {
  it('averages days and late invoices per customer and overall, counting the left-out ones', () => {
    const stats = paymentStats([
      paid('Acme', '2026-09-01', '2026-09-15', '2026-09-11'),
      paid('Acme', '2026-09-01', '2026-09-08', '2026-09-16'),
      paid('Beta', '2026-09-01', '2026-09-30', '2026-09-06'),
      paid('Beta', '2026-09-01', '2026-09-30', null),
      fixtureInvoice({ paid: false }),
    ]);
    expect(stats).toMatchObject({ paidCount: 3, averageDays: 10, lateCount: 1, unpaidCount: 1, undatedCount: 1 });
    expect(stats.customers).toEqual([
      { key: 'acme', name: 'Acme', paidCount: 2, averageDays: 12.5, lateCount: 1, averageDaysLate: 8 },
      { key: 'beta', name: 'Beta', paidCount: 1, averageDays: 5, lateCount: 0, averageDaysLate: null },
    ]);
  });

  it.each([
    ['on the due date as on time', '2026-09-15', '2026-09-15', 0],
    ['one day after the due date as late', '2026-09-15', '2026-09-16', 1],
    ['with an empty due date as on time', '', '2026-12-01', 0],
  ])('treats a payment %s', (_, dueDate, paidAt, late) => {
    expect(paymentStats([paid('Acme', '2026-09-01', dueDate, paidAt)]).lateCount).toBe(late);
  });

  it('counts neither a credit note nor an unpaid invoice it cancelled, but one it only lowered', () => {
    const cancelled = fixtureInvoice({ id: 'a', number: 'a' });
    const lowered = fixtureInvoice({ id: 'b', number: 'b' });
    const stats = paymentStats([
      cancelled,
      fixtureCredit(cancelled),
      lowered,
      fixtureCredit(lowered, { id: 'd2', number: 'D2027-002', items: [fixtureItem('Sleva', '1', 100)] }),
    ]);
    expect(stats.unpaidCount).toBe(1);
  });

  it('does not take a returned payment for a paid invoice', () => {
    const invoice = paid('Acme', '2026-09-01', '2026-09-15', '2026-09-11');
    const refund = fixtureCredit(invoice, { paid: true, paidAt: '2027-01-10' });
    expect(paymentStats([invoice, refund])).toMatchObject({ paidCount: 1, averageDays: 10 });
  });

  it('counts a payment dated before the issue date as 0 days', () => {
    const stats = paymentStats([
      paid('Acme', '2026-09-10', '2026-09-24', '2026-09-05'),
      paid('Acme', '2026-09-01', '2026-09-15', '2026-09-11'),
    ]);
    expect(stats.averageDays).toBe(5);
  });

  it('leaves out and counts a paid invoice with an empty issue date', () => {
    const stats = paymentStats([paid('Acme', '', '2026-09-15', '2026-09-11')]);
    expect(stats).toMatchObject({ paidCount: 0, averageDays: null, undatedCount: 1, customers: [] });
  });

  it.each([
    ['one IČO under two names', 'Acme', '00001121', 'Acme CZ', '00001121', 1],
    ['one name with two IČO', 'Acme', '00001121', 'Acme', '00000019', 2],
  ])('tells customers apart by IČO: %s', (_, firstName, firstIco, secondName, secondIco, count) => {
    const stats = paymentStats([
      paid(firstName, '2026-09-01', '2026-09-15', '2026-09-11', firstIco),
      paid(secondName, '2026-09-01', '2026-09-15', '2026-09-11', secondIco),
    ]);
    expect(stats.customers).toHaveLength(count);
  });

  it('keeps two companies apart that share an IČO failing its check', () => {
    const stats = paymentStats([
      paid('Alfa', '2026-09-01', '2026-09-15', '2026-09-11', '12345678'),
      paid('Beta', '2026-09-01', '2026-09-15', '2026-09-21', '12345678'),
    ]);
    expect(stats.customers.map(({ name }) => name)).toEqual(['Alfa', 'Beta']);
  });

  const mixed = [
    paid('Chalupa', '2026-09-01', '2026-09-10', '2026-09-30'),
    paid('Chalupa', '2026-09-01', '2026-09-30', '2026-09-13'),
    paid('Hora', '2026-09-01', '2026-09-10', '2026-09-12'),
    paid('Dana', '2026-09-01', '2026-09-30', '2026-09-12'),
    paid('Bláha', '2026-09-01', '2026-09-10', '2026-09-13'),
    paid('Bláha', '2026-09-01', '2026-09-30', '2026-09-13'),
    paid('Adam', '2026-09-01', '2026-09-10', '2026-09-13'),
    paid('Adam', '2026-09-01', '2026-09-30', '2026-09-13'),
  ];

  it('lists customers in Czech name order, Ch after H', () => {
    expect(paymentStats(mixed).customers.map((c) => c.name)).toEqual(['Adam', 'Bláha', 'Dana', 'Hora', 'Chalupa']);
  });

  it('ranks late payers by late share, then days late, then name, without the on-time ones', () => {
    expect(paymentStats(mixed).latePayers.map((c) => c.name)).toEqual(['Hora', 'Chalupa', 'Adam', 'Bláha']);
  });
});

import { describe, expect, it } from 'vitest';
import { fixtureCredit, fixtureInvoice } from '../test/invoiceFixture';
import { sortInvoices, type InvoiceSortKey } from './invoiceSort';

const row = (number: string, issueDate: string, dueDate: string, total: number) => ({
  invoice: fixtureInvoice({ id: number, number, issueDate, dueDate }),
  total,
});

const rows = [
  row('2026-999', '2026-03-01', '2026-03-20', 300),
  row('2026-1000', '2026-01-01', '2026-05-01', 100),
  row('2026-500', '2026-02-01', '2026-02-10', 200),
];

const numbers = (sorted: typeof rows) => sorted.map((r) => r.invoice.number);

describe('sortInvoices', () => {
  it.each<[InvoiceSortKey, 'asc' | 'desc', string[]]>([
    ['number', 'asc', ['2026-500', '2026-999', '2026-1000']],
    ['number', 'desc', ['2026-1000', '2026-999', '2026-500']],
    ['issueDate', 'asc', ['2026-1000', '2026-500', '2026-999']],
    ['issueDate', 'desc', ['2026-999', '2026-500', '2026-1000']],
    ['dueDate', 'asc', ['2026-500', '2026-999', '2026-1000']],
    ['dueDate', 'desc', ['2026-1000', '2026-999', '2026-500']],
    ['total', 'asc', ['2026-1000', '2026-500', '2026-999']],
    ['total', 'desc', ['2026-999', '2026-500', '2026-1000']],
  ])('orders by %s %s', (key, direction, expected) => {
    expect(numbers(sortInvoices(rows, { key, direction }))).toEqual(expected);
  });

  it.each(['asc', 'desc'] as const)('keeps the stored order of equal values going %s', (direction) => {
    const equal = [row('b', '2026-01-01', '', 5), row('a', '2026-01-01', '', 5), row('c', '2026-01-01', '', 5)];
    expect(numbers(sortInvoices(equal, { key: 'total', direction }))).toEqual(['b', 'a', 'c']);
  });

  it.each([
    ['issueDate', 'asc', ['early', 'late', 'none']],
    ['issueDate', 'desc', ['late', 'early', 'none']],
    ['dueDate', 'asc', ['early', 'late', 'none']],
    ['dueDate', 'desc', ['late', 'early', 'none']],
  ] as const)('puts a missing %s last going %s', (key, direction, expected) => {
    const dated = [
      row('none', '', '', 1),
      row('late', '2026-02-01', '2026-02-01', 1),
      row('early', '2026-01-15', '2026-01-15', 1),
    ];
    expect(numbers(sortInvoices(dated, { key, direction }))).toEqual(expected);
  });

  it.each([
    ['asc', ['2026-500', '2026-999', 'D2027-002', 'D2027-010', '2026-1000']],
    ['desc', ['2026-1000', 'D2027-010', 'D2027-002', '2026-999', '2026-500']],
  ] as const)('puts credit notes next to their invoice going %s', (direction, expected) => {
    const credits = ['D2027-010', 'D2027-002'].map((number) => ({
      invoice: fixtureCredit(rows[0]!.invoice, { id: number, number }),
      total: -1,
    }));
    expect(numbers(sortInvoices([...credits, ...rows], { key: 'number', direction }))).toEqual(expected);
  });

  it('keeps an invoice whose number sorts after "D" before its credit note', () => {
    const invoice = fixtureInvoice({ id: 'fv', number: 'FV2026-001' });
    const pair = [
      { invoice: fixtureCredit(invoice), total: -1 },
      { invoice, total: 1 },
    ];
    expect(numbers(sortInvoices(pair, { key: 'number', direction: 'asc' }))).toEqual(['FV2026-001', 'D2027-001']);
  });

  it('leaves the given rows in their order', () => {
    sortInvoices(rows, { key: 'total', direction: 'asc' });
    expect(numbers(rows)).toEqual(['2026-999', '2026-1000', '2026-500']);
  });
});

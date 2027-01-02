import { describe, expect, it } from 'vitest';
import {
  fixtureCredit,
  fixtureDiscounted,
  fixtureInvoice,
  fixtureItem,
  fixtureReverseCharge,
} from '../test/invoiceFixture';
import type { Invoice } from './invoice';
import { invoiceStats } from './invoiceStats';

function saved(issueDate: string, dueDate: string, priceCents: number, paid: boolean, customer: string): Invoice {
  return fixtureInvoice({
    id: issueDate,
    number: issueDate,
    issueDate,
    dueDate,
    customer: { name: customer, street: '', city: '', zip: '', ico: '', dic: '' },
    items: [fixtureItem('x', '1', priceCents)],
    paid,
  });
}

describe('invoiceStats', () => {
  const invoices = [
    saved('2026-09-02', '2026-09-16', 100_050, true, 'Acme'),
    saved('2026-10-01', '2026-10-15', 200_000, false, 'Acme'),
    saved('2026-10-20', '2026-11-03', 50_000, false, 'Beta'),
    saved('2025-12-10', '2025-12-24', 30_000, true, 'Beta'),
    saved('2024-01-10', '2024-01-24', 9_900, true, 'Old'),
  ];
  const stats = invoiceStats(invoices, '2026-10-30');

  it('sums the current year and the unpaid invoices in haléře', () => {
    expect(stats.yearCents).toBe(350_050);
    expect(stats.yearCount).toBe(3);
    expect(stats.unpaidCents).toBe(250_000);
    expect(stats.unpaidCount).toBe(2);
    expect(stats.overdueCount).toBe(1);
  });

  it('buckets the last 12 months ending with the current one', () => {
    expect(stats.months).toHaveLength(12);
    expect(stats.months[0]?.month).toBe('2025-11');
    expect(stats.months[11]).toEqual({
      month: '2026-10',
      cents: 250_000,
      byStatus: { paid: 0, pending: 50_000, overdue: 200_000, credited: 0, refund: 0 },
    });
    expect(stats.months.find((m) => m.month === '2025-12')?.cents).toBe(30_000);
  });

  it('splits a month into paid, waiting and late parts that add up, also below and at zero', () => {
    const month = (items: [number, string, boolean][]) =>
      invoiceStats(
        items.map(([cents, dueDate, paid]) => saved('2026-10-02', dueDate, cents, paid, 'Acme')),
        '2026-10-30',
      ).months[11];
    expect(
      month([
        [100_000, '2026-10-16', true],
        [20_000, '2026-11-16', false],
        [3_000, '2026-10-16', false],
      ]),
    ).toMatchObject({ cents: 123_000, byStatus: { paid: 100_000, pending: 20_000, overdue: 3_000 } });
    expect(
      month([
        [10_000, '2026-10-16', true],
        [-10_000, '2026-11-16', false],
      ]),
    ).toMatchObject({ cents: 0, byStatus: { paid: 10_000, pending: -10_000, overdue: 0 } });
  });

  it('ranks customers by total over all time', () => {
    expect(stats.customers.map((c) => [c.name, c.cents, c.count])).toEqual([
      ['Acme', 300_050, 2],
      ['Beta', 80_000, 2],
      ['Old', 9_900, 1],
    ]);
  });

  it('keys two customers of the same name, count and total apart', () => {
    const first = saved('2026-09-02', '2026-09-16', 10_000, false, 'Acme');
    const second = saved('2026-09-03', '2026-09-17', 10_000, false, 'Acme');
    first.customer = { ...first.customer, ico: '00001121' };
    second.customer = { ...second.customer, ico: '00000019' };
    const keys = invoiceStats([first, second], '2026-10-30').customers.map((c) => c.key);
    expect(keys).toEqual(['00001121', '00000019']);
  });

  it('keeps two companies apart that share an IČO failing its check', () => {
    const alfa = saved('2026-09-02', '2026-09-16', 121_000, false, 'Alfa');
    const beta = saved('2026-09-03', '2026-09-17', 121_000, false, 'Beta');
    alfa.customer = { ...alfa.customer, ico: '12345678' };
    beta.customer = { ...beta.customer, ico: '12345678' };
    expect(invoiceStats([alfa, beta], '2026-10-30').customers.map((c) => [c.name, c.cents, c.count])).toEqual([
      ['Alfa', 121_000, 1],
      ['Beta', 121_000, 1],
    ]);
  });

  it('counts each invoice with its own supplier VAT status', () => {
    const payer = { ...saved('2026-10-02', '2026-10-16', 10_000, false, 'Acme'), id: 'p', number: 'p' };
    payer.supplier = { ...payer.supplier, vatPayer: true };
    payer.items = [fixtureItem('x', '1', 10_000, 21)];
    expect(invoiceStats([payer], '2026-10-30').yearCents).toBe(12_100);
  });

  it('counts an invoice after its discounts', () => {
    expect(invoiceStats([fixtureDiscounted()], '2026-10-30').yearCents).toBe(765_720);
  });

  it('counts a reverse charge item without VAT', () => {
    expect(invoiceStats([fixtureReverseCharge()], '2026-10-30').yearCents).toBe(936_720);
  });
});

describe('invoiceStats with credit notes', () => {
  const invoice = fixtureInvoice({ items: [fixtureItem('Práce', '1', 100_000)] });
  const credit = (issueDate: string, cents: number) =>
    fixtureCredit(invoice, { issueDate, items: [fixtureItem('Sleva', '1', cents)] });
  const month = (stats: ReturnType<typeof invoiceStats>, key: string) => stats.months.find((m) => m.month === key)!;

  it('nets a credit of the same month, counts the invoice alone and owes the rest', () => {
    const stats = invoiceStats([invoice, credit('2026-09-03', 40_000)], '2026-09-10');
    expect([stats.yearCents, stats.yearCount, stats.unpaidCents, stats.unpaidCount]).toEqual([60_000, 1, 60_000, 1]);
    expect(month(stats, '2026-09').cents).toBe(60_000);
    expect(stats.customers).toMatchObject([{ cents: 60_000, count: 1 }]);
  });

  it('puts a full credit into its own month, and the states of each month add up to it', () => {
    const stats = invoiceStats([invoice, credit('2026-10-03', 100_000)], '2026-10-10');
    const [september, october] = [month(stats, '2026-09'), month(stats, '2026-10')];
    expect([september.cents, october.cents, stats.yearCents, stats.unpaidCount]).toEqual([100_000, -100_000, 0, 0]);
    for (const { cents, byStatus } of [september, october]) {
      expect(Object.values(byStatus).reduce((sum, value) => sum + value, 0)).toBe(cents);
    }
  });
});

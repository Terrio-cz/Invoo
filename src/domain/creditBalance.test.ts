import { describe, expect, it } from 'vitest';
import { fixtureCredit, fixtureInvoice, fixtureItem } from '../test/invoiceFixture';
import { creditBalances } from './creditBalance';

const invoice = fixtureInvoice({ items: [fixtureItem('Práce', '1', 100_000)] });
const credit = (number: string, cents: number, refund: boolean) =>
  fixtureCredit(invoice, { id: number, number, items: [fixtureItem('Vrácení', '1', cents)] }, { refund });

describe('creditBalances', () => {
  it('takes credits of an unpaid invoice off what is owed, and a refund only off what was invoiced', () => {
    const balances = creditBalances([credit('D2', 10_000, true), invoice, credit('D1', 40_000, false)]);
    expect(balances.get('2026-09-001')).toEqual({ creditedCents: 50_000, owedCents: 60_000, refundCents: 10_000 });
  });

  it('never owes less than nothing when a file holds too many credits', () => {
    const balances = creditBalances([invoice, credit('D1', 70_000, false), credit('D2', 70_000, false)]);
    expect(balances.get('2026-09-001')?.owedCents).toBe(0);
  });

  it('leaves out an invoice without credits and a credit whose invoice is missing', () => {
    const other = fixtureInvoice({ id: 'jina', number: 'jina' });
    expect([...creditBalances([other, credit('D1', 40_000, false)]).keys()]).toEqual([]);
  });
});

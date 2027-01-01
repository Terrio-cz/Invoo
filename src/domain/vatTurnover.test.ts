import { describe, expect, it } from 'vitest';
import { fixtureCredit, fixtureInvoice, fixtureItem, fixtureReverseCharge } from '../test/invoiceFixture';
import type { Invoice } from './invoice';
import { vatTurnover } from './vatTurnover';

const ICO = fixtureInvoice().supplier.party.ico;

function invoice(cents: number, overrides: Partial<Invoice> = {}): Invoice {
  return fixtureInvoice({ items: [fixtureItem('Práce', '1', cents)], ...overrides });
}

function supplierWith(ico: string, vatPayer = false): Invoice['supplier'] {
  const { supplier } = fixtureInvoice();
  return { ...supplier, vatPayer, party: { ...supplier.party, ico } };
}

describe('vatTurnover', () => {
  it.each([
    [159_999_999, 'below'],
    [160_000_000, 'near'],
    [200_000_000, 'near'],
    [200_000_001, 'over'],
    [253_650_000, 'over'],
    [253_650_001, 'overImmediate'],
  ])('puts a turnover of %i haléře into the state %s', (cents, state) => {
    expect(vatTurnover([invoice(cents)], ICO, '2026-12-30').current.state).toBe(state);
  });

  it("counts a payer's invoice without VAT", () => {
    const paid = fixtureInvoice({
      supplier: supplierWith(ICO, true),
      items: [fixtureItem('Práce', '1', 10_000_000, 21)],
    });
    expect(vatTurnover([paid], ICO, '2026-12-30').current.cents).toBe(10_000_000);
  });

  it('counts the reverse charge base', () => {
    expect(vatTurnover([fixtureReverseCharge()], ICO, '2026-12-30').current.cents).toBe(805_500);
  });

  it('counts an invoice after its discount', () => {
    const discounted = invoice(10_000_000, { discount: { kind: 'percent', basisPoints: 1_000 } });
    expect(vatTurnover([discounted], ICO, '2026-12-30').current.cents).toBe(9_000_000);
  });

  it('counts only invoices issued in the calendar year of today', () => {
    const invoices = [
      invoice(1, { issueDate: '2026-01-01', taxableSupplyDate: '2025-12-31' }),
      invoice(20, { issueDate: '2026-12-31' }),
      invoice(300, { issueDate: '2025-12-31' }),
      invoice(4_000, { issueDate: '2027-01-01' }),
    ];
    expect(vatTurnover(invoices, ICO, '2026-12-30').current.cents).toBe(21);
  });

  it('lowers the turnover by a negative invoice', () => {
    expect(vatTurnover([invoice(100_000), invoice(-40_000)], ICO, '2026-12-30').current.cents).toBe(60_000);
  });

  it('lowers the year of the invoice by a credit note issued in the next one', () => {
    const big = invoice(210_000_000);
    const credit = fixtureCredit(big, { items: [fixtureItem('Vrácení', '1', 30_000_000)] });
    expect(vatTurnover([big, credit], ICO, '2026-12-30').current.cents).toBe(180_000_000);
    expect(vatTurnover([big, credit], ICO, '2027-01-10')).toMatchObject({ current: { cents: 0 }, previousOver: null });
  });

  it('leaves out another IČO and counts a blank or spaced one', () => {
    const invoices = [
      invoice(1, { supplier: supplierWith('98765434') }),
      invoice(20, { supplier: supplierWith('') }),
      invoice(300, { supplier: supplierWith(`${ICO.slice(0, 3)} ${ICO.slice(3, 5)} ${ICO.slice(5)}`) }),
    ];
    expect(vatTurnover(invoices, ICO, '2026-12-30').current.cents).toBe(320);
  });

  it("reports last year's exceeded limit in January", () => {
    const { previousOver } = vatTurnover([invoice(200_000_001)], ICO, '2027-01-01');
    expect(previousOver).toEqual({ year: 2026, cents: 200_000_001, state: 'over' });
  });

  it('reports a last year above the immediate limit', () => {
    const { previousOver } = vatTurnover([invoice(253_650_001)], ICO, '2027-01-01');
    expect(previousOver).toEqual({ year: 2026, cents: 253_650_001, state: 'overImmediate' });
  });

  it('reports nothing for last year at exactly the limit', () => {
    expect(vatTurnover([invoice(200_000_000)], ICO, '2027-01-01').previousOver).toBeNull();
  });

  it('reports nothing for an excess in 2024', () => {
    const old = invoice(300_000_000, { issueDate: '2024-06-01' });
    expect(vatTurnover([old], ICO, '2025-01-01').previousOver).toBeNull();
  });

  it('counts an undated invoice as left out instead of adding it', () => {
    const result = vatTurnover([invoice(500, { issueDate: '' })], ICO, '2026-12-30');
    expect(result.undatedCount).toBe(1);
    expect(result.current.cents).toBe(0);
  });
});

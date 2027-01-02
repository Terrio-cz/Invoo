import { describe, expect, it } from 'vitest';
import { fixtureCredit, fixtureInvoice } from '../test/invoiceFixture';
import { czechPlural, documentCount, INVOICES } from './czechPlural';

describe('czechPlural', () => {
  it('picks the Czech form by count', () => {
    expect([0, 1, 2, 4, 5, 22].map((n) => czechPlural(n, INVOICES))).toEqual([
      '0 faktur',
      '1 faktura',
      '2 faktury',
      '4 faktury',
      '5 faktur',
      '22 faktur',
    ]);
  });
});

describe('documentCount', () => {
  it('names invoices and credit notes apart', () => {
    const invoice = {};
    const credit = { creditOf: fixtureCredit(fixtureInvoice()).creditOf };
    expect(documentCount([invoice, invoice, invoice])).toBe('3 faktury');
    expect(documentCount([invoice, credit, invoice, invoice])).toBe('3 faktury a 1 dobropis');
    expect(documentCount([credit])).toBe('1 dobropis');
    expect(documentCount([])).toBe('0 faktur');
  });
});

import { describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureItem, fixtureWithVat } from '../test/invoiceFixture';
import type { Invoice, InvoiceItem } from './invoice';
import { isdocLines } from './isdocLines';

function payerInvoice(items: InvoiceItem[], overrides: Partial<Invoice> = {}): Invoice {
  const { supplier } = fixtureInvoice();
  return fixtureInvoice({ supplier: { ...supplier, vatPayer: true }, items, ...overrides });
}

const at21 = (cents: number, i: number) => fixtureItem(`Položka ${i}`, '1', cents, 21);

describe('isdocLines', () => {
  it.each([
    // 3 × 210,63 haléře is 631,89, so 632; line by line it would be 633.
    ['three equal lines, the later one gets less', [1003, 1003, 1003], [211, 211, 210]],
    // 2 × 5,25 is 10,5, rounded away from zero to 11.
    ['half a haléř', [25, 25], [6, 5]],
    // 2 100 − 210,63 is 1 889,37, so 1 889.
    ['a negative line', [10_000, -1003], [2100, -211]],
    ['a zero line, which gets nothing', [1003, 0, 1003], [211, 0, 210]],
  ])('splits the VAT of the rate between %s', (_case, bases, expected) => {
    expect(isdocLines(payerInvoice(bases.map(at21))).map((line) => line.vatCents)).toEqual(expected);
  });

  it('splits the VAT of the discounted base with the discount line among the others', () => {
    // 20,06 less 10 % (2,006, so 2,01) is 18,05 with VAT 3,79: 210,63 + 210,63 − 42,21 = 379,05.
    const lines = isdocLines(
      payerInvoice([at21(1003, 1), at21(1003, 2)], { discount: { kind: 'percent', basisPoints: 1_000 } }),
    );
    expect(lines.map((line) => [line.baseCents, line.vatCents])).toEqual([
      [1003, 211],
      [1003, 210],
      [-201, -42],
    ]);
  });

  it('takes VAT out of lines with prices including it so that they add up to the 17,36 of the invoice', () => {
    // 5,7846 twice and 5,7863: two haléře are missing, the largest remainder first.
    const lines = isdocLines(fixtureWithVat({ items: [at21(3_333, 1), at21(3_333, 2), at21(3_334, 3)] }));
    expect(lines.map((line) => [line.baseCents, line.vatCents])).toEqual([
      [2_754, 579],
      [2_755, 578],
      [2_755, 579],
    ]);
  });

  it('names an invoice discount in Kč without its amount, which every group has only a share of', () => {
    const lines = isdocLines(
      payerInvoice([at21(10_000, 1), fixtureItem('Kniha', '1', 30_000, 12)], {
        discount: { kind: 'amount', cents: 4_000 },
      }),
    );
    expect(lines.slice(2)).toEqual([
      expect.objectContaining({ description: 'Sleva z celé faktury', treatment: 21, baseCents: -1_000 }),
      expect.objectContaining({ description: 'Sleva z celé faktury', treatment: 12, baseCents: -3_000 }),
    ]);
  });

  it('keeps the price before a discount of 100 %', () => {
    const item: InvoiceItem = {
      ...fixtureItem('Dárek', '1', 10_000, 21),
      discount: { kind: 'percent', basisPoints: 10_000 },
    };
    expect(isdocLines(payerInvoice([item, at21(100, 1)]))[0]).toMatchObject({
      beforeDiscountCents: 10_000,
      baseCents: 0,
      vatCents: 0,
    });
  });

  it('takes the line total the invoice prints, not a new product of quantity and price', () => {
    const lines = isdocLines(
      fixtureInvoice({
        items: [
          fixtureItem('Podíl', '0.333333', 100_000),
          { ...fixtureItem('Převedená', '3', 999), legacyLineCents: 2_998 },
        ],
      }),
    );
    expect(lines.map((line) => line.baseCents)).toEqual([33_333, 2_998]);
  });
});

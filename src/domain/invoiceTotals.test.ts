import { describe, expect, it } from 'vitest';
import { fixtureDiscounted, fixtureItem as item } from '../test/invoiceFixture';
import type { Discount } from './discount';
import { LIMITS } from './limits';
import type { InvoiceItem } from './invoice';
import { invoiceTotals } from './invoiceTotals';

const nonPayer = (items: InvoiceItem[]) => ({ items, supplier: { vatPayer: false } });
const payer = (items: InvoiceItem[]) => ({ items, supplier: { vatPayer: true } });
const vatOf = (baseCents: number, rate: 12 | 21) => invoiceTotals(payer([item('x', '1', baseCents, rate)])).vatCents;

describe('invoiceTotals', () => {
  it('sums the lines for a non-payer, without VAT or rates', () => {
    const totals = invoiceTotals(nonPayer([item('a', '2', 15_000, 21), item('b', '1.5', 33_333, 12)]));
    expect(totals).toEqual({ baseCents: 80_000, vatCents: 0, totalCents: 80_000, rates: [] });
  });

  it('rounds VAT per rate half away from zero', () => {
    expect(vatOf(50, 21)).toBe(11); // 10,5
    expect(vatOf(150, 21)).toBe(32); // 31,5
    expect(vatOf(-50, 21)).toBe(-11); // -10,5
    expect(vatOf(2, 21)).toBe(0); // 0,42
    expect(vatOf(417, 12)).toBe(50); // 50,04
  });

  it('computes VAT on the rate base, not per line', () => {
    const twoHalves = invoiceTotals(payer([item('a', '1', 50, 21), item('b', '1', 50, 21)]));
    expect(twoHalves.vatCents).toBe(21); // per line it would be 11 + 11
    const hundredCents = invoiceTotals(payer([item('a', '100', 1, 21)]));
    expect(hundredCents.vatCents).toBe(21);
  });

  it('lists every used rate, highest first, with its base and VAT', () => {
    const totals = invoiceTotals(
      payer([item('zero', '1', 1_000, 0), item('high', '1', 10_000, 21), item('low', '1', 3_333, 12)]),
    );
    expect(totals.rates).toEqual([
      { rate: 21, baseCents: 10_000, vatCents: 2_100 },
      { rate: 12, baseCents: 3_333, vatCents: 400 },
      { rate: 0, baseCents: 1_000, vatCents: 0 },
    ]);
    expect(totals.baseCents).toBe(14_333);
    expect(totals.vatCents).toBe(2_500);
    expect(totals.totalCents).toBe(16_833);
  });

  it('keeps 200 lines at the line limit safe integers', () => {
    const lines = Array.from({ length: LIMITS.itemsPerInvoice }, (_, i) =>
      item(`l${i}`, '10', LIMITS.lineCents / 10, 21),
    );
    const totals = invoiceTotals(payer(lines));
    expect(totals.baseCents).toBe(200 * LIMITS.lineCents);
    expect(totals.vatCents).toBe(42 * LIMITS.lineCents);
    expect(Number.isSafeInteger(totals.totalCents)).toBe(true);
  });

  it('ignores an empty trailing row', () => {
    const totals = invoiceTotals(payer([item('a', '1', 100, 21), item('', '1', 0, 21)]));
    expect(totals.rates).toHaveLength(1);
    expect(totals.totalCents).toBe(121);
  });

  it('uses the migrated line total when it is set', () => {
    const migrated = { ...item('old', '1.005', 100), legacyLineCents: 100 };
    expect(invoiceTotals(nonPayer([migrated])).totalCents).toBe(100);
  });
});

const percent = (basisPoints: number): Discount => ({ kind: 'percent', basisPoints });
const amount = (cents: number): Discount => ({ kind: 'amount', cents });

describe('invoiceTotals with an invoice discount', () => {
  it.each<{
    defect: string;
    bases: [number, number, number?];
    discount: Discount;
    after: number[];
    vat: number[];
    total: number;
  }>([
    {
      defect: 'one haléř is lost in the split',
      bases: [100, 100, 100],
      discount: amount(100),
      after: [66, 67, 67],
      vat: [14, 8, 0],
      total: 222,
    },
    {
      defect: 'only one of two missing haléře is given out',
      bases: [100, 100, 100],
      discount: amount(200),
      after: [33, 33, 34],
      vat: [7, 4, 0],
      total: 111,
    },
    {
      defect: 'the missing haléř goes to the first rate, not to the largest remainder',
      bases: [100, 200],
      discount: amount(100),
      after: [67, 133],
      vat: [14, 16],
      total: 230,
    },
    {
      defect: 'VAT is computed before the discount',
      bases: [10_000, 3_333, 1_000],
      discount: percent(1_000),
      after: [9_000, 3_000, 900],
      vat: [1_890, 360, 0],
      total: 15_150,
    },
    {
      defect: 'the discount is rounded per rate and takes 2 instead of 1',
      bases: [5, 5],
      discount: percent(1_000),
      after: [4, 5],
      vat: [1, 1],
      total: 11,
    },
    {
      defect: 'a percentage does not lower a negative base',
      bases: [10_000, -2_000],
      discount: percent(1_000),
      after: [9_000, -1_800],
      vat: [1_890, -216],
      total: 8_874,
    },
    {
      defect: 'an amount does not lower a negative base',
      bases: [10_000, -2_000],
      discount: amount(800),
      after: [9_000, -1_800],
      vat: [1_890, -216],
      total: 8_874,
    },
    {
      defect: 'bases that cancel out divide by zero or keep their VAT',
      bases: [10_000, -10_000],
      discount: percent(1_000),
      after: [9_000, -9_000],
      vat: [1_890, -1_080],
      total: 810,
    },
    {
      defect: 'the share of a negative base is rounded towards zero and the shares miss the discount',
      bases: [10, -7],
      discount: percent(1_000),
      after: [9, -6],
      vat: [2, -1],
      total: 4,
    },
  ])('splits it exactly between the VAT rates ($defect)', ({ bases, discount, after, vat, total }) => {
    const [high, low, zero] = bases;
    const items = [item('high', '1', high, 21), item('low', '1', low, 12)];
    const all = zero === undefined ? items : [...items, item('zero', '1', zero, 0)];
    const totals = invoiceTotals({ ...payer(all), discount });
    expect(totals.rates.map((rate) => rate.baseCents)).toEqual(after);
    expect(totals.rates.map((rate) => rate.vatCents)).toEqual(vat);
    expect(totals.totalCents).toBe(total);
  });

  it('stays exact for 200 lines at the line limit', () => {
    const lines = Array.from({ length: 200 }, (_, i) => item(`l${i}`, '10', 100_000_000_000, 21));
    const totals = invoiceTotals({ ...payer(lines), discount: percent(3_333) });
    expect(totals.baseCents).toBe(133_340_000_000_000);
    expect(totals.totalCents).toBe(161_341_400_000_000);
  });

  it('takes an item discount and then the invoice discount off a non-payer invoice without rates', () => {
    const items = [{ ...item('a', '10', 80_000), discount: percent(1_500) }, item('b', '1.5', 33_333)];
    expect(invoiceTotals({ ...nonPayer(items), discount: amount(50_000) })).toEqual({
      baseCents: 680_000,
      vatCents: 0,
      totalCents: 680_000,
      rates: [],
      discount: { beforeCents: 730_000, cents: 50_000 },
    });
  });

  it('takes an item discount off the migrated line total', () => {
    const migrated = { ...item('old', '1.005', 100), legacyLineCents: 100, discount: percent(1_000) };
    expect(invoiceTotals(nonPayer([migrated])).totalCents).toBe(90);
  });

  it('gives the worked example its hand-computed recap', () => {
    expect(invoiceTotals(fixtureDiscounted())).toEqual({
      baseCents: 634_500,
      vatCents: 131_220,
      totalCents: 765_720,
      rates: [
        { rate: 21, baseCents: 612_000, vatCents: 128_520 },
        { rate: 12, baseCents: 22_500, vatCents: 2_700 },
      ],
      discount: { beforeCents: 705_000, cents: 70_500 },
    });
  });
});

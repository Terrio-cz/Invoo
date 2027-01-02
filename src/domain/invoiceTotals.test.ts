import { describe, expect, it } from 'vitest';
import {
  fixtureCredit,
  fixtureDiscounted,
  fixtureInvoice,
  fixtureItem as item,
  fixtureReverseCharge,
  fixtureWithVat,
} from '../test/invoiceFixture';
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

describe('invoiceTotals with prices including VAT', () => {
  // VAT of a rate is its sum × rate / (100 + rate), worked by hand.
  it.each<[string, InvoiceItem[], Discount | undefined, [base: number, vat: number, total: number]]>([
    ['takes VAT out of the price', [item('a', '1', 10_000, 21)], undefined, [8_264, 1_736, 10_000]],
    // Exactly 10,725.
    ['rounds half a haléř of VAT up', [item('a', '1', 10_010, 12)], undefined, [8_937, 1_073, 10_010]],
    // Exactly -0,015 beside 8,68.
    [
      'rounds half a haléř of a negative VAT away from zero',
      [item('a', '1', 5_000, 21), item('b', '1', -14, 12)],
      undefined,
      [4_120, 866, 4_986],
    ],
    [
      'adds up the rates',
      [item('a', '1', 10_000, 21), item('b', '1', 10_010, 12), item('c', '1', 5_000, 0)],
      undefined,
      [22_201, 2_809, 25_010],
    ],
    // Line by line it would be 5,78 + 5,78 + 5,79.
    [
      'takes VAT out of the sum of a rate, not of each line',
      [item('a', '1', 3_333, 21), item('b', '1', 3_333, 21), item('c', '1', 3_334, 21)],
      undefined,
      [8_264, 1_736, 10_000],
    ],
    // 1,5 × 66,67 is 100,005.
    ['rounds the line first', [item('a', '1.5', 6_667, 21)], undefined, [8_265, 1_736, 10_001]],
    [
      'takes an item discount off the price with VAT',
      [{ ...item('a', '1', 10_000, 21), discount: amount(2_000) }],
      undefined,
      [6_612, 1_388, 8_000],
    ],
    // 20,01 off in all: 90,00 and 90,09 are left.
    [
      'splits an invoice discount between the sums with VAT',
      [item('a', '1', 10_000, 21), item('b', '1', 10_010, 12)],
      percent(1_000),
      [15_482, 2_527, 18_009],
    ],
    [
      'leaves the reverse charge without VAT',
      [item('a', '1', 10_000, 21), item('b', '1', 100_000, 'reverseCharge')],
      undefined,
      [108_264, 1_736, 110_000],
    ],
  ])('%s', (_, items, discount, [baseCents, vatCents, totalCents]) => {
    const source = fixtureWithVat({ items, ...(discount ? { discount } : {}) });
    expect(invoiceTotals(source)).toMatchObject({ baseCents, vatCents, totalCents });
  });

  it('counts no VAT for a non-payer whose draft remembers the choice', () => {
    const { supplier } = fixtureInvoice();
    expect(invoiceTotals(fixtureWithVat({ supplier }))).toEqual({
      baseCents: 10_000,
      vatCents: 0,
      totalCents: 10_000,
      rates: [],
    });
  });
});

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
      defect: 'one of two missing haléře is lost',
      bases: [100, 100, 100],
      discount: amount(200),
      after: [33, 33, 34],
      vat: [7, 4, 0],
      total: 111,
    },
    {
      defect: 'the smaller remainder gets the haléř',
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
      defect: 'the discount is rounded per rate',
      bases: [5, 5],
      discount: percent(1_000),
      after: [4, 5],
      vat: [1, 1],
      total: 11,
    },
    {
      defect: 'a percentage skips a negative base',
      bases: [10_000, -2_000],
      discount: percent(1_000),
      after: [9_000, -1_800],
      vat: [1_890, -216],
      total: 8_874,
    },
    {
      defect: 'an amount skips a negative base',
      bases: [10_000, -2_000],
      discount: amount(800),
      after: [9_000, -1_800],
      vat: [1_890, -216],
      total: 8_874,
    },
    {
      defect: 'bases that cancel out keep their VAT',
      bases: [10_000, -10_000],
      discount: percent(1_000),
      after: [9_000, -9_000],
      vat: [1_890, -1_080],
      total: 810,
    },
    {
      defect: 'a negative share is rounded towards zero',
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

describe('invoiceTotals with the reverse charge', () => {
  it.each<{
    defect: string;
    bases: Partial<Record<21 | 12 | 0 | 'reverseCharge', number>>;
    discount?: Discount;
    rates: [rate: number, baseCents: number, vatCents: number][];
    reverseCharge: number;
    total: number;
  }>([
    {
      defect: 'the reverse charge wins a tie over a rate',
      bases: { 21: 100, 12: 100, 0: 100, reverseCharge: 100 },
      discount: amount(103),
      rates: [
        [21, 74, 16],
        [12, 74, 9],
        [0, 74, 0],
      ],
      reverseCharge: 75,
      total: 322,
    },
    {
      defect: 'the reverse charge is left out of the split',
      bases: { 21: 10_000, 12: 3_333, 0: 1_000, reverseCharge: 555 },
      discount: percent(1_000),
      rates: [
        [21, 9_000, 1_890],
        [12, 3_000, 360],
        [0, 900, 0],
      ],
      reverseCharge: 499,
      total: 15_649,
    },
    {
      defect: 'a negative reverse charge base is skipped',
      bases: { 21: 10_000, reverseCharge: -2_000 },
      discount: amount(800),
      rates: [[21, 9_000, 1_890]],
      reverseCharge: -1_800,
      total: 9_090,
    },
    {
      defect: 'the reverse charge alone shows as a rate',
      bases: { reverseCharge: 800_000 },
      rates: [],
      reverseCharge: 800_000,
      total: 800_000,
    },
  ])('adds its base without VAT, apart from the rates ($defect)', ({ bases, discount, ...expected }) => {
    const items = ([21, 12, 0, 'reverseCharge'] as const).flatMap((treatment) => {
      const cents = bases[treatment];
      return cents === undefined ? [] : [item(`t${treatment}`, '1', cents, treatment)];
    });
    const totals = invoiceTotals({ ...payer(items), ...(discount ? { discount } : {}) });
    expect(totals.rates.map((r) => [r.rate, r.baseCents, r.vatCents])).toEqual(expected.rates);
    expect(totals.reverseChargeCents).toBe(expected.reverseCharge);
    expect(totals.totalCents).toBe(expected.total);
  });

  it('splits a percentage off a mixed discounted invoice as worked by hand', () => {
    expect(invoiceTotals(fixtureReverseCharge())).toEqual({
      baseCents: 805_500,
      vatCents: 131_220,
      totalCents: 936_720,
      rates: [
        { rate: 21, baseCents: 612_000, vatCents: 128_520 },
        { rate: 12, baseCents: 22_500, vatCents: 2_700 },
        { rate: 0, baseCents: 9_000, vatCents: 0 },
      ],
      reverseChargeCents: 162_000,
      discount: { beforeCents: 895_000, cents: 89_500 },
    });
  });

  it('splits an amount off a mixed discounted invoice to the haléř', () => {
    expect(invoiceTotals(fixtureReverseCharge({ discount: amount(100_000) }))).toEqual({
      baseCents: 795_000,
      vatCents: 129_510,
      totalCents: 924_510,
      rates: [
        { rate: 21, baseCents: 604_022, vatCents: 126_845 },
        { rate: 12, baseCents: 22_207, vatCents: 2_665 },
        { rate: 0, baseCents: 8_883, vatCents: 0 },
      ],
      reverseChargeCents: 159_888,
      discount: { beforeCents: 895_000, cents: 100_000 },
    });
  });

  it('means nothing on the invoice of a non-payer', () => {
    const { supplier } = fixtureReverseCharge();
    const totals = invoiceTotals(fixtureReverseCharge({ supplier: { ...supplier, vatPayer: false } }));
    expect(totals).toMatchObject({ baseCents: 805_500, vatCents: 0, totalCents: 805_500, rates: [] });
    expect(totals).not.toHaveProperty('reverseChargeCents');
  });

  it('leaves no key in the totals of an invoice without it', () => {
    expect(invoiceTotals(fixtureDiscounted())).not.toHaveProperty('reverseChargeCents');
  });
});

describe('invoiceTotals of a credit note', () => {
  const credited = (items: InvoiceItem[], vatPayer: boolean, discount?: Discount) => {
    const { supplier } = fixtureInvoice();
    const invoice = fixtureInvoice({ items, supplier: { ...supplier, vatPayer }, ...(discount ? { discount } : {}) });
    return invoiceTotals(fixtureCredit(invoice));
  };

  it('takes back every rate after the discounts', () => {
    expect(invoiceTotals(fixtureCredit(fixtureDiscounted()))).toEqual({
      baseCents: -634_500,
      vatCents: -131_220,
      totalCents: -765_720,
      rates: [
        { rate: 21, baseCents: -612_000, vatCents: -128_520 },
        { rate: 12, baseCents: -22_500, vatCents: -2_700 },
      ],
      // 10 % of 6 800,00 + 250,00.
      discount: { beforeCents: -705_000, cents: -70_500 },
    });
  });

  it('takes back the reverse charge base', () => {
    expect(invoiceTotals(fixtureCredit(fixtureReverseCharge()))).toMatchObject({
      baseCents: -805_500,
      reverseChargeCents: -162_000,
      totalCents: -936_720,
    });
  });

  it('takes an amount discount off before the sign changes', () => {
    expect(credited([item('a', '1', 100_000, 21)], true, { kind: 'amount', cents: 10_000 })).toMatchObject({
      baseCents: -90_000,
      vatCents: -18_900,
      totalCents: -108_900,
    });
  });

  it('gives the odd haléř of a split discount to the rate the invoice gave it to', () => {
    const items = [item('a', '1', 5, 21), item('b', '1', 5, 12)];
    expect(credited(items, true, { kind: 'percent', basisPoints: 5_000 }).rates).toEqual([
      { rate: 21, baseCents: -2, vatCents: 0 },
      { rate: 12, baseCents: -3, vatCents: 0 },
    ]);
  });

  it('keeps the line total of a migrated item, without a negative zero of VAT', () => {
    const migrated = { ...item('a', '1', 33_333), legacyLineCents: 33_334 };
    expect(credited([migrated], false)).toEqual({ baseCents: -33_334, vatCents: 0, totalCents: -33_334, rates: [] });
  });
});

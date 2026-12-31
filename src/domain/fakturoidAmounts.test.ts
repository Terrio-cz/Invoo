import { describe, expect, it } from 'vitest';
import { fakturoidAmounts, type AmountsResult, type FakturoidAmounts } from './fakturoidAmounts';

const amounts = (overrides: Partial<FakturoidAmounts>) =>
  fakturoidAmounts({
    subtotal: '1000,00',
    total: '1210,00',
    rounding: '0,00',
    vat: '',
    reverseCharge: false,
    vatPayer: true,
    czechCustomer: true,
    taxDate: '2025-06-01',
    ...overrides,
  });

const MIXED = { skip: 'Faktury s více sazbami DPH nebo s DPH, které nejde přesně převzít' };
const WITH_VAT = { skip: 'Faktury s cenami zadanými včetně DPH, u kterých by se DPH lišilo o haléře' };
const ROUNDING = { skip: 'Faktury se zaokrouhlením, které nejde přesně převzít' };
const REVERSE = { skip: 'Faktury s přenesenou daňovou povinností bez českého DIČ odběratele nebo s chybnou daní' };
const NOT_POSITIVE = { skip: 'Dobropisy a faktury s nulovou částkou' };
const UNREADABLE = { skip: 'Faktury s částkou, kterou nejde přečíst' };

describe('fakturoidAmounts', () => {
  it.each<[string, Partial<FakturoidAmounts>, AmountsResult]>([
    // 1 234,50 × 21 % = 259,245, rounded up to 259,25.
    [
      '21 % with a half rounded up',
      { subtotal: '1234,50', total: '1493,75' },
      { baseCents: 123_450, vatRate: 21, roundingCents: 0 },
    ],
    // 333,33 × 12 % = 39,9996.
    ['12 %', { subtotal: '333,33', total: '373,33' }, { baseCents: 33_333, vatRate: 12, roundingCents: 0 }],
    // 1 000,40 × 21 % = 210,084; 1 210,48 rounded to crowns.
    [
      'a total rounded down',
      { subtotal: '1000,40', total: '1210,00', rounding: '-0,48' },
      { baseCents: 100_040, vatRate: 21, roundingCents: -48 },
    ],
    [
      'a Subtotal that includes the rounding',
      { subtotal: '999,92', total: '1210,00', rounding: '-0,48' },
      { baseCents: 100_040, vatRate: 21, roundingCents: -48 },
    ],
    // 1 000,60 × 21 % = 210,126; 1 210,73 rounded to crowns.
    [
      'a total rounded up',
      { subtotal: '1000,60', total: '1211,00', rounding: '0,27' },
      { baseCents: 100_060, vatRate: 21, roundingCents: 27 },
    ],
    [
      'a rounded total without VAT',
      { subtotal: '100,40', total: '100,00', rounding: '-0,40', vatPayer: false },
      { baseCents: 10_040, vatRate: 0, roundingCents: -40 },
    ],
    [
      'the reverse charge',
      { subtotal: '5000,00', total: '5000,00', reverseCharge: true, vat: '21.0' },
      { baseCents: 500_000, vatRate: 'reverseCharge', roundingCents: 0 },
    ],
    [
      "a payer's invoice without VAT",
      { subtotal: '500,00', total: '500,00', vat: '0.0' },
      { baseCents: 50_000, vatRate: 0, roundingCents: 0 },
    ],
    // 57,14 × 21 % = 11,9994: the column says 12, which is the amount and not the rate of 12 %.
    [
      'a VAT column that holds the amount',
      { subtotal: '57,14', total: '69,14', vat: '12.00' },
      { baseCents: 5_714, vatRate: 21, roundingCents: 0 },
    ],
  ])('takes over %s', (_, row, expected) => {
    expect(amounts(row)).toEqual(expected);
  });

  it.each<[string, Partial<FakturoidAmounts>, AmountsResult]>([
    ['a total that leaves its rounding out', { subtotal: '1000,40', total: '1210,48', rounding: '-0,48' }, ROUNDING],
    [
      'a rounding over one crown',
      { subtotal: '1001,50', total: '1000,00', rounding: '-1,50', vatPayer: false },
      ROUNDING,
    ],
    // 82,64 × 21 % = 17,3544, the document says 17,36.
    ['a price set with VAT', { subtotal: '82,64', total: '100,00' }, WITH_VAT],
    // 1 000,00 at 21 % and 1 000,00 at 12 %.
    ['two VAT rates', { subtotal: '2000,00', total: '2330,00' }, MIXED],
    // 840,00 at 15 % and 1 260,00 at 10 % give the same VAT; 12 % did not exist in 2023.
    ['12 % before 2024', { subtotal: '2100,00', total: '2352,00', taxDate: '2023-12-31' }, MIXED],
    ['a rate that the VAT column contradicts', { subtotal: '2100,00', total: '2352,00', vat: '21.0' }, MIXED],
    [
      '15 % in 2023',
      { subtotal: '1000,00', total: '1150,00', taxDate: '2023-05-01' },
      { skip: 'Faktury se starší sazbou DPH 15 %, kterou Invoo nemá' },
    ],
    [
      'the reverse charge without a Czech customer',
      { subtotal: '5000,00', total: '5000,00', reverseCharge: true, czechCustomer: false },
      REVERSE,
    ],
    ['the reverse charge with VAT', { reverseCharge: true }, REVERSE],
    ['VAT of a supplier without a DIČ', { vatPayer: false }, { skip: 'Faktury s DPH, na kterých chybí tvoje DIČ' }],
    ['a credit note', { subtotal: '-500,00', total: '-605,00' }, NOT_POSITIVE],
    ['a zero total', { subtotal: '0,00', total: '0,00' }, NOT_POSITIVE],
    ['a thousands dot', { subtotal: '1.234,50' }, UNREADABLE],
    ['a blank total', { total: '' }, UNREADABLE],
  ])('refuses %s', (_, row, expected) => {
    expect(amounts(row)).toEqual(expected);
  });
});

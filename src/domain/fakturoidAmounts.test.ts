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
      { baseCents: 123_450, vatRate: 21, roundingCents: 0, unconfirmedRate: false },
    ],
    // 333,33 × 12 % = 39,9996.
    [
      '12 %',
      { subtotal: '333,33', total: '373,33' },
      { baseCents: 33_333, vatRate: 12, roundingCents: 0, unconfirmedRate: true },
    ],
    // 1 000,40 × 21 % = 210,084; 1 210,48 rounded to crowns.
    [
      'a total rounded down',
      { subtotal: '1000,40', total: '1210,00', rounding: '-0,48' },
      { baseCents: 100_040, vatRate: 21, roundingCents: -48, unconfirmedRate: false },
    ],
    [
      'a Subtotal that includes the rounding',
      { subtotal: '999,92', total: '1210,00', rounding: '-0,48' },
      { baseCents: 100_040, vatRate: 21, roundingCents: -48, unconfirmedRate: false },
    ],
    // 1 000,60 × 21 % = 210,126; 1 210,73 rounded to crowns.
    [
      'a total rounded up',
      { subtotal: '1000,60', total: '1211,00', rounding: '0,27' },
      { baseCents: 100_060, vatRate: 21, roundingCents: 27, unconfirmedRate: false },
    ],
    [
      'a rounded total without VAT',
      { subtotal: '100,40', total: '100,00', rounding: '-0,40', vatPayer: false },
      { baseCents: 10_040, vatRate: 0, roundingCents: -40, unconfirmedRate: false },
    ],
    [
      'the reverse charge',
      { subtotal: '5000,00', total: '5000,00', reverseCharge: true, vat: '21.0' },
      { baseCents: 500_000, vatRate: 'reverseCharge', roundingCents: 0, unconfirmedRate: false },
    ],
    [
      "a payer's invoice without VAT",
      { subtotal: '500,00', total: '500,00', vat: '0.0' },
      { baseCents: 50_000, vatRate: 0, roundingCents: 0, unconfirmedRate: false },
    ],
    // 57,14 × 21 % = 11,9994: the column says 12, which is the amount and not the rate of 12 %.
    [
      'a VAT column that holds the amount',
      { subtotal: '57,14', total: '69,14', vat: '12.00' },
      { baseCents: 5_714, vatRate: 21, roundingCents: 0, unconfirmedRate: false },
    ],
    // 82,64 × 21 % = 17,3544, but 100,00 × 21 / 121 = 17,355, which is the 17,36 of the document.
    [
      'a price set with VAT',
      { subtotal: '82,64', total: '100,00' },
      { baseCents: 8_264, withVatCents: 10_000, vatRate: 21, roundingCents: 0, unconfirmedRate: false },
    ],
    // 100,40 × 21 / 121 = 17,4247.
    [
      'a price set with VAT whose total was rounded',
      { subtotal: '82,98', total: '100,00', rounding: '-0,40' },
      { baseCents: 8_298, withVatCents: 10_040, vatRate: 21, roundingCents: -40, unconfirmedRate: false },
    ],
    // 89,37 × 12 % = 10,7244, but 100,10 × 12 / 112 = 10,725, rounded up to 10,73.
    [
      'a price set with VAT at 12 %',
      { subtotal: '89,37', total: '100,10' },
      { baseCents: 8_937, withVatCents: 10_010, vatRate: 12, roundingCents: 0, unconfirmedRate: true },
    ],
    // 5,02 + 12 % (0,60) + 0,38 = 6,00. VAT taken out would fit the other base too: 4,64 + 0,98 of 5,62 at 21 %.
    [
      'a small rounded total that only VAT added to the base gives',
      { subtotal: '5,02', total: '6,00', rounding: '0,38' },
      { baseCents: 502, vatRate: 12, roundingCents: 38, unconfirmedRate: true },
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
    // Neither 82,64 × 21 % nor 99,98 × 21 / 121 is 17,34.
    ['a VAT one haléř off both ways of computing it', { subtotal: '82,64', total: '99,98' }, MIXED],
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

  // 400,00 at 21 % and 300,00 at 0 % give 784,00 with 84,00 of VAT too.
  it.each([
    ['', true],
    ['84.00', true],
    ['12.0', false],
  ])('asks for a check of 12 %% on 700,00 when the VAT column holds "%s": %s', (vat, unconfirmedRate) => {
    expect(amounts({ subtotal: '700,00', total: '784,00', vat })).toEqual({
      baseCents: 70_000,
      vatRate: 12,
      roundingCents: 0,
      unconfirmedRate,
    });
  });

  // 57,14 at 21 % and 42,86 at 0 % have 12,00 of VAT too.
  it('asks for a check of 12 % when 12 in the VAT column may be the amount', () => {
    expect(amounts({ subtotal: '100,00', total: '112,00', vat: '12.00' })).toEqual({
      baseCents: 10_000,
      vatRate: 12,
      roundingCents: 0,
      unconfirmedRate: true,
    });
  });

  // 6,20 + 21 % (1,30) + 0,50 = 8,00, and also 6,70 + 12 % (0,80) + 0,50 = 8,00.
  it('does not choose between two bases that both give the total', () => {
    expect(amounts({ subtotal: '6,70', total: '8,00', rounding: '0,50' })).toEqual(MIXED);
  });

  it('takes the base the VAT column confirms when two give the total', () => {
    expect(amounts({ subtotal: '6,70', total: '8,00', rounding: '0,50', vat: '21.0' })).toEqual({
      baseCents: 620,
      vatRate: 21,
      roundingCents: 50,
      unconfirmedRate: false,
    });
  });
});

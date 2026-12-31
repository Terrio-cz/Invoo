import { describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureItem } from '../test/invoiceFixture';
import type { VatTreatment } from './invoice';
import { asksToCheckZero, isUncheckedZero, withCheckedRows } from './migratedRow';

const row = (id: string, vatRate: VatTreatment = 0) => ({ ...fixtureItem('Vývoj', '1', 100, vatRate), id });

describe('isUncheckedZero', () => {
  it.each<[string, string, VatTreatment, boolean]>([
    ['the first migrated row', '1', 0, true],
    ['the last row a migrated invoice can have', '200', 0, true],
    ['a row made in Invoo whose id is all digits', '12345678', 0, false],
    ['a migrated row given a rate', '1', 21, false],
  ])('answers for %s', (_case, id, vatRate, expected) => {
    expect(isUncheckedZero(row(id, vatRate))).toBe(expected);
  });
});

describe('asksToCheckZero', () => {
  it('does not ask a non-payer about a migrated 0 %', () => {
    const supplier = { ...fixtureInvoice().supplier, vatPayer: false };
    expect(asksToCheckZero({ items: [row('1')], supplier })).toBe(false);
  });
});

describe('withCheckedRows', () => {
  it('leaves a migrated row that was not checked under its id', () => {
    const rows = withCheckedRows([row('1'), row('2')], () => 'a1b2c3d4', new Set(['2']));
    expect(rows.map((item) => item.id)).toEqual(['1', 'a1b2c3d4']);
  });

  it('gives a migrated row a new id and keeps the v1 line total', () => {
    const rows = withCheckedRows([{ ...row('1'), legacyLineCents: 101 }], () => 'a1b2c3d4');
    expect(rows).toEqual([{ ...row('a1b2c3d4'), legacyLineCents: 101 }]);
  });
});

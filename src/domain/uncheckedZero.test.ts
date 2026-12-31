import { describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureItem } from '../test/invoiceFixture';
import type { VatTreatment } from './invoice';
import {
  asksToCheckZero,
  isUncheckedZero,
  withCheckedRows,
  withQuestionsInIds,
  type RateQuestions,
} from './uncheckedZero';

const row = (id: string, vatRate: VatTreatment = 0) => ({ ...fixtureItem('Vývoj', '1', 100, vatRate), id });
const none: RateQuestions = new Map();

describe('isUncheckedZero', () => {
  it.each<[string, string, VatTreatment, RateQuestions, boolean]>([
    ['the first migrated row', '1', 0, none, true],
    ['the last row a migrated invoice can have', '200', 0, none, true],
    ['a row made in Invoo whose id is all digits', '12345678', 0, none, false],
    ['a migrated row given a rate', '1', 21, none, false],
    ['a row filled from a saved item of unknown origin', 'a1b2c3d4', 0, new Map([['a1b2c3d4', 'open']]), true],
    ['a migrated row whose 0 % the user chose', '1', 0, new Map([['1', 'answered']]), false],
  ])('answers for %s', (_case, id, vatRate, questions, expected) => {
    expect(isUncheckedZero(row(id, vatRate), questions)).toBe(expected);
  });
});

describe('asksToCheckZero', () => {
  it('does not ask a non-payer about a migrated 0 %', () => {
    const supplier = { ...fixtureInvoice().supplier, vatPayer: false };
    expect(asksToCheckZero({ items: [row('1')], supplier })).toBe(false);
  });
});

describe('withCheckedRows', () => {
  it('gives a migrated row a new id and keeps the v1 line total', () => {
    const rows = withCheckedRows([{ ...row('1'), legacyLineCents: 101 }], () => 'a1b2c3d4');
    expect(rows).toEqual([{ ...row('a1b2c3d4'), legacyLineCents: 101 }]);
  });
});

describe('withQuestionsInIds', () => {
  it('gives open rows the smallest numbers no other row keeps', () => {
    const questions: RateQuestions = new Map([
      ['a1b2c3d4', 'open'],
      ['e5f6a7b8', 'open'],
    ]);
    const rows = withQuestionsInIds([row('a1b2c3d4'), row('1'), row('e5f6a7b8')], questions, () => 'unused');
    expect(rows.map((item) => item.id)).toEqual(['2', '1', '3']);
  });

  it('gives an answered migrated row a new id and leaves the other rows under theirs', () => {
    const rows = withQuestionsInIds(
      [row('1'), row('2'), row('c9d0e1f2')],
      new Map([['1', 'answered']]),
      () => 'a1b2c3d4',
    );
    expect(rows.map((item) => item.id)).toEqual(['a1b2c3d4', '2', 'c9d0e1f2']);
  });
});

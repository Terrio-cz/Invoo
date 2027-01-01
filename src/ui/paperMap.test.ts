import { describe, expect, it } from 'vitest';
import { fixtureItem } from '../test/invoiceFixture';
import { paperTarget } from './paperMap';

const ITEMS = [fixtureItem('', '1', 0, 21, 'empty'), fixtureItem('Web', '1', 100, 21, 'web')];

describe('paperTarget', () => {
  it.each([
    [false, 1, 'say-due'],
    [true, 1, 'f-duzp'],
    [true, 2, 'say-due'],
    [true, 3, 'f-vs'],
  ])('reads the dates of a VAT payer %s, cell %i, as %s', (vatPayer, index, field) => {
    expect(paperTarget({ part: 'dates', index }, vatPayer, ITEMS)).toBe(field);
  });

  it('counts the rows of the paper, which leaves the empty items out', () => {
    expect(paperTarget({ part: 'items', index: 0 }, false, ITEMS)).toBe('i-desc-web');
  });
});

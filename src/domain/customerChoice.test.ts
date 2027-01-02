import { describe, expect, it } from 'vitest';
import { parseCsv } from './csvReader';
import { chosenColumns, type ColumnChoices } from './customerChoice';
import { CUSTOMER_LIMITS, recogniseCustomerColumns, type ChosenColumns } from './customerColumns';

const read = (csv: string, choices: ColumnChoices = {}, heading?: boolean) =>
  chosenColumns(recogniseCustomerColumns(parseCsv(csv, CUSTOMER_LIMITS), heading), choices);

describe('chosenColumns', () => {
  it.each<[string, string, ChosenColumns]>([
    ['an IČO', 'Jan;90000005\nJana;900 000 13', { ico: 1 }],
    ['an IČO without its zeros', 'Jan;1121\nJana;90000013', { ico: 1 }],
    ['a DIČ', 'Jan;CZ90000005\nJana;CZ9001011234', { dic: 1 }],
    ['a PSČ', 'Jan;110 00\nJana;60200', { zip: 1 }],
    ['a PSČ that passes the IČO check with zeros added', 'Jan;37001\nJana;46001', { zip: 1 }],
    ['a column with a blank', 'Jan;90000005\nJana;\nJiří;90000013', { ico: 1 }],
    ['the left one of two', 'Jan;90000005;90000013\nJana;90000021;90000030', { ico: 1 }],
    [
      'each in its own column',
      'Jan;60200;CZ90000005;90000005\nJana;11000;CZ90000013;90000013',
      { zip: 1, dic: 2, ico: 3 },
    ],
    ['none for mixed values', 'Jan;90000005\nJana;K1', {}],
    ['none for an IČO that fails the check', 'Jan;90000005\nJana;12345678', {}],
    ['none for phone numbers', 'Jan;601234567\nJana;+420 602 345 678', {}],
  ])('suggests by the values alone: %s', (_, csv, columns) => {
    expect(read(csv, {}, false)).toEqual(columns);
  });

  it('suggests a field the heading does not name when the name was found', () => {
    expect(read('Název;Kód\nAlfa;90000005')).toEqual({ ico: 1 });
  });

  it('leaves the columns recognised by the heading alone', () => {
    expect(read('Název;IČO;Kód\nAlfa;;90000005')).toEqual({});
  });

  it('suggests nothing over the choice of the user', () => {
    const csv = 'Jan;90000005;90000013\nJana;90000021;90000030';
    expect(read(csv, { name: 0, ico: null }, false)).toEqual({ name: 0 });
    expect(read(csv, { ico: 2 }, false)).toEqual({ ico: 2 });
  });

  it('gives a suggested column up when the user chose it for another field', () => {
    expect(read('Jan;90000005\nJana;90000013', { street: 1 }, false)).toEqual({ street: 1 });
  });

  it('ignores a choice of a column the table does not have', () => {
    expect(read('Jan;Brno\nJana;Lhota', { city: 7 }, false)).toEqual({});
  });
});

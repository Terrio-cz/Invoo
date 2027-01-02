import { describe, expect, it } from 'vitest';
import { parseCsv } from './csvReader';
import { applyChoices, type ColumnChoices } from './customerChoice';
import { CUSTOMER_LIMITS, recogniseCustomerColumns, type CustomerField } from './customerColumns';

const apply = (csv: string, choices: ColumnChoices = {}, heading?: boolean) =>
  applyChoices(recogniseCustomerColumns(parseCsv(csv, CUSTOMER_LIMITS), heading), choices);
/** The column of each field that is read. */
const read = (...input: Parameters<typeof apply>) => Object.fromEntries(apply(...input).table.found);

describe('applyChoices', () => {
  it.each<[string, string, Partial<Record<CustomerField, number>>]>([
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
    expect(read('Název;Kód\nAlfa;90000005')).toEqual({ name: 0, ico: 1 });
  });

  it('leaves the columns recognised by the heading alone', () => {
    expect(read('Název;IČO;Kód\nAlfa;;90000005')).toEqual({ name: 0, ico: 1 });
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

  it.each([
    ['whose name was recognised', 'Název;Město;Číslo odběratele\nUkázka s.r.o.;Brno;10001', { name: 0, city: 1 }],
    ['whose name was recognised, in a column without a heading', 'Název;Město;\nAlfa;Brno;10001', { name: 0, city: 1 }],
    ['under an unknown heading', 'Kdo;Obrat\nAlfa;12500\nBeta;45000', {}],
  ])('takes no five digits for a PSČ in a file %s', (_, csv, columns) => {
    expect(read(csv)).toEqual(columns);
  });

  describe('after the heading was switched', () => {
    const shown = (...input: Parameters<typeof apply>) =>
      apply(...input).selects.map(({ field, column, options }) => [field, column, options.map(({ index }) => index)]);

    it('keeps the name the user chose, with a select to change it', () => {
      const csv = 'Město;Kdo;Jméno\nBrno;Ukázka s.r.o.;Jan Vzorný';
      const { table } = apply(csv, { name: 1 }, true);
      expect(table.nameColumns).toEqual([[1]]);
      expect(shown(csv, { name: 1 }, true)[0]).toEqual(['name', 1, [1, 2]]);
    });

    it('offers no field the column the user gave the name', () => {
      const csv = 'Město;Kdo;Jméno\nBrno;Ukázka s.r.o.;Jan Vzorný';
      expect(shown(csv, { name: 1 }, true).slice(1)).toEqual([
        ['street', null, [2]],
        ['zip', null, [2]],
        ['ico', null, [2]],
        ['dic', null, [2]],
      ]);
    });

    it('takes the column the user chose away from the field its heading names', () => {
      const csv = 'Firma;PSČ\nAlfa;60200';
      expect(read(csv, { street: 1 }, true)).toEqual({ name: 0, street: 1 });
      expect(shown(csv, { street: 1 }, true).slice(0, 3)).toEqual([
        ['street', 1, [1]],
        ['city', null, []],
        ['zip', null, []],
      ]);
    });
  });

  it('keeps the selects when the user gives up the only column there was to pick', () => {
    const csv = 'Firma;PSČ\nAlfa;60200';
    expect(apply(csv, { street: null }, true).selects.map(({ field }) => field)).toEqual([
      'street',
      'city',
      'ico',
      'dic',
    ]);
    expect(apply(csv, {}, true).selects).toEqual([]);
  });

  it('asks for the name again when the chosen column is blank without the heading', () => {
    const csv = 'Seznam,,,\nObec,PSČ,,IČ DPH\nLhota,x,,y\nBrno,x,s.r.o.,z';
    const { table, selects } = apply(csv, { name: 2 }, false);
    expect(table.missing).toContain('name');
    expect(selects[0]).toMatchObject({ field: 'name', column: null });
  });

  it('lets the name take a recognised column when no other is left', () => {
    const csv = 'Město;IČO\nAlfa;90000005';
    const name = (choices: ColumnChoices) => apply(csv, choices).selects.find(({ field }) => field === 'name');
    expect(name({})?.options.map(({ index }) => index)).toEqual([0, 1]);
    expect(read(csv, { name: 0 })).toEqual({ name: 0, ico: 1 });
    expect(name({ name: 0 })?.options.map(({ index }) => index)).toEqual([0, 1]);
  });
});

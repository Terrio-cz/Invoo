import { describe, expect, it } from 'vitest';
import { recogniseCustomerColumns } from './customerColumns';
import { readCustomers } from './customerRows';

const read = (...table: string[][]) => readCustomers(recogniseCustomerColumns(table), {});

const parties = (...table: string[][]) => read(...table).customers.map(({ party }) => party);

describe('readCustomers', () => {
  it.each([
    ['Vymyšlená 1, 110 00 Praha 1', { street: 'Vymyšlená 1', zip: '110 00', city: 'Praha 1' }],
    ['Vymyšlená 123 11000 Praha', { street: 'Vymyšlená 123', zip: '110 00', city: 'Praha' }],
    ['Vymyšlená 1, Praha', { street: 'Vymyšlená 1, Praha', zip: '', city: '' }],
  ])('reads the address %s of one column', (address, expected) => {
    expect(parties(['Název', 'Adresa'], ['Ukázka s.r.o.', address])[0]).toMatchObject(expected);
  });

  it('takes the PSČ out of the town', () => {
    const [party] = parties(['Název', 'PSČ a město'], ['Ukázka s.r.o.', '11000 Praha 1']);
    expect(party).toMatchObject({ zip: '110 00', city: 'Praha 1' });
  });

  it.each([
    ['11000', '110 00'],
    ['110 00', '110 00'],
    ['11000.0', '110 00'],
    ['D-10115', 'D-10115'],
  ])('writes the PSČ %s as %s', (zip, expected) => {
    expect(parties(['Název', 'PSČ'], ['Ukázka s.r.o.', zip])[0]?.zip).toBe(expected);
  });

  it.each([
    ['Vymyšlená', 'Vymyšlená 12'],
    ['17. listopadu', '17. listopadu 12'],
    ['Vymyšlená 12', 'Vymyšlená 12'],
  ])('puts the house number 12 behind the street %s only when it has none', (street, expected) => {
    expect(parties(['Název', 'Ulice', 'Číslo popisné'], ['Ukázka s.r.o.', street, '12'])[0]?.street).toBe(expected);
  });

  it('names a customer by the person where the company is blank', () => {
    const rows = parties(
      ['Firma', 'Příjmení', 'Jméno'],
      ['Ukázka s.r.o.', 'Vzorný', 'Jan'],
      ['', 'Vzorný', 'Jan'],
      ['', 'Zkušební', 'Jan'],
    );
    expect(rows.map(({ name }) => name)).toEqual(['Ukázka s.r.o.', 'Jan Vzorný', 'Jan Zkušební']);
  });

  it('reports a row without a name by its place in the file, a row of separators not at all', () => {
    const { customers, skipped } = read(['Název', 'Město'], ['', ''], ['', 'Brno'], ['Ukázka s.r.o.', 'Praha']);
    expect(customers.map(({ party }) => party.name)).toEqual(['Ukázka s.r.o.']);
    expect(skipped).toEqual([{ reason: 'noName', label: 'řádek 3' }]);
  });

  it('skips a row with more values than the heading but reads a short one', () => {
    const { customers, skipped } = read(
      ['Název', 'Město', 'IČO'],
      ['Ukázka', ' s.r.o.', 'Praha', '90000005'],
      ['Zkouška a.s.', 'Brno'],
      ['Vzor a.s.', 'Brno', '90000013', ''],
    );
    expect(skipped).toEqual([{ reason: 'broken', label: 'Ukázka' }]);
    expect(customers.map(({ party }) => [party.name, party.ico])).toEqual([
      ['Zkouška a.s.', ''],
      ['Vzor a.s.', '90000013'],
    ]);
  });

  it('puts a name with an unquoted comma together in a list of names alone', () => {
    expect(parties(['Název'], ['Ukázka', ' s.r.o.'])[0]?.name).toBe('Ukázka, s.r.o.');
  });

  it('keeps a text of 300 characters but skips one of 301', () => {
    const { customers, skipped } = read(['Název', 'Město'], ['První', 'x'.repeat(300)], ['Druhý', 'x'.repeat(301)]);
    expect(customers.map(({ party }) => party.name)).toEqual(['První']);
    expect(skipped).toEqual([{ reason: 'tooLong', label: 'Druhý' }]);
  });

  it.each([
    ['a street with its house number', ['Název', 'Ulice', 'Číslo popisné'], ['Ukázka', 'x'.repeat(298), '123']],
    ['a first name with a surname', ['Jméno', 'Příjmení'], ['x'.repeat(150), 'y'.repeat(150)]],
    ['a name with an unquoted comma', ['Název'], ['x'.repeat(150), 'y'.repeat(150)]],
  ])('skips %s that is too long only when put together', (_, heading, row) => {
    const { customers, skipped } = read(heading, row);
    expect(customers).toEqual([]);
    expect(skipped.map(({ reason }) => reason)).toEqual(['tooLong']);
  });

  it('removes characters that turn or break the text', () => {
    expect(parties(['Název', 'IČO'], ['Uk\u202eázka\r\n\u0007s.r.o.', '1'])[0]?.name).toBe('Ukázka s.r.o.');
  });

  it('keeps a formula as plain text', () => {
    expect(parties(['Název'], ["=cmd|' /C calc'!A0"])[0]?.name).toBe("=cmd|' /C calc'!A0");
  });

  it('reports what is wrong with the IČO and DIČ of each customer', () => {
    const { customers } = read(
      ['Název', 'IČO', 'DIČ'],
      ['První', '1121', ''],
      ['Druhý', '9,00E+07', ''],
      ['Třetí', '12345678', 'CZ123'],
    );
    expect(customers.map(({ remarks }) => remarks)).toEqual([
      ['zerosAdded'],
      ['icoUnreadable'],
      ['icoInvalid', 'dicInvalid'],
    ]);
  });

  it('reads the columns the user picked but never instead of a recognised one', () => {
    const table = recogniseCustomerColumns([
      ['Partnerka', 'IČO', 'Kód'],
      ['Ukázka s.r.o.', '90000005', 'A1'],
    ]);
    const { customers } = readCustomers(table, { name: 0, ico: 2 });
    expect(customers.map(({ party }) => [party.name, party.ico])).toEqual([['Ukázka s.r.o.', '90000005']]);
  });
});

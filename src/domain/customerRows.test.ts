import { describe, expect, it } from 'vitest';
import { applyChoices } from './customerChoice';
import { recogniseCustomerColumns } from './customerColumns';
import { readCustomers } from './customerRows';

const read = (...table: string[][]) => readCustomers(recogniseCustomerColumns(table));

const parties = (...table: string[][]) => read(...table).customers.map(({ party }) => party);

describe('readCustomers', () => {
  it.each([
    ['Vymyšlená 1, 110 00 Praha 1', { street: 'Vymyšlená 1', zip: '110 00', city: 'Praha 1' }],
    ['Vymyšlená 123 11000 Praha', { street: 'Vymyšlená 123', zip: '110 00', city: 'Praha' }],
    ['Vymyšlená 1, PSČ 110 00 Praha', { street: 'Vymyšlená 1', zip: '110 00', city: 'Praha' }],
    ['Vymyšlená 1, CZ-110 00 Praha', { street: 'Vymyšlená 1', zip: '110 00', city: 'Praha' }],
    ['Vymyšlená 1, CZ 110 00 Praha', { street: 'Vymyšlená 1', zip: '110 00', city: 'Praha' }],
    ['Vymyšlená 1, Praha', { street: 'Vymyšlená 1, Praha', zip: '', city: '' }],
  ])('reads the address %s of one column', (address, expected) => {
    expect(parties(['Název', 'Adresa'], ['Ukázka s.r.o.', address])[0]).toMatchObject(expected);
  });

  it('takes the PSČ out of the town', () => {
    const [party] = parties(['Název', 'PSČ a město'], ['Ukázka s.r.o.', '11000 Praha 1']);
    expect(party).toMatchObject({ zip: '110 00', city: 'Praha 1' });
  });

  it('takes a PSČ off the town only when its own column has the same one', () => {
    const rows = parties(
      ['Název', 'Město', 'PSČ'],
      ['První', '110 00 Praha 1', '11000'],
      ['Druhý', '110 00 Praha 1', '60200'],
    );
    expect(rows.map(({ zip, city }) => [zip, city])).toEqual([
      ['110 00', 'Praha 1'],
      ['602 00', '110 00 Praha 1'],
    ]);
  });

  it.each([
    ['11000', '110 00'],
    ['110 00', '110 00'],
    ['11000.0', '110 00'],
    ['="11000"', '110 00'],
    ['D-10115', 'D-10115'],
  ])('writes the PSČ %s as %s', (zip, expected) => {
    expect(parties(['Název', 'PSČ'], ['Ukázka s.r.o.', zip])[0]?.zip).toBe(expected);
  });

  it.each([
    ['Vymyšlená', 'Vymyšlená 12'],
    ['17. listopadu', '17. listopadu 12'],
    ['U 3 lvů', 'U 3 lvů 12'],
    ['Vymyšlená 5', 'Vymyšlená 5 12'],
    ['Vymyšlená 112', 'Vymyšlená 112 12'],
    ['12. května', '12. května 12'],
    ['Vymyšlená 12', 'Vymyšlená 12'],
    ['Vymyšlená 12/3', 'Vymyšlená 12/3'],
    ['', '12'],
  ])('puts the house number 12 behind the street %j unless it is there', (street, expected) => {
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

  it('puts the Slovak first name before the surname', () => {
    expect(parties(['Priezvisko', 'Meno'], ['Vzorný', 'Ján'])[0]?.name).toBe('Ján Vzorný');
  });

  it('reports a row without a name by what it holds, a row of separators not at all', () => {
    const { customers, skipped } = read(
      ['Název', 'Město', 'PSČ'],
      ['', '', ''],
      ['', 'Brno', '602 00'],
      ['Ukázka s.r.o.', 'Praha', ''],
    );
    expect(customers.map(({ party }) => party.name)).toEqual(['Ukázka s.r.o.']);
    expect(skipped).toEqual([{ reason: 'noName', label: 'řádek s údaji Brno, 602 00' }]);
  });

  it('reports the titles above the heading', () => {
    const { skipped } = read(['Seznam odběratelů', ''], ['Název', 'IČO'], ['Ukázka s.r.o.', '90000005']);
    expect(skipped).toEqual([{ reason: 'aboveHeading', label: 'Seznam odběratelů' }]);
  });

  it('skips rows longer than the heading, also by a blank cell, but reads a short one', () => {
    const { customers, skipped } = read(
      ['Název', 'Město', 'IČO'],
      ['Vzorný', ' Jan', 'Praha', '90000005'],
      ['Vzorná', ' Jana', 'Praha', ''],
      ['Zkouška a.s.', 'Brno'],
    );
    expect(skipped).toEqual([
      { reason: 'broken', label: 'Vzorný' },
      { reason: 'broken', label: 'Vzorná' },
    ]);
    expect(customers.map(({ party }) => [party.name, party.city])).toEqual([['Zkouška a.s.', 'Brno']]);
  });

  it('skips a row with a value behind the heading although every row has one', () => {
    const { customers, skipped } = read(['Název', 'Město'], ['Vzorný', ' Jan', 'Praha']);
    expect(customers).toEqual([]);
    expect(skipped).toEqual([{ reason: 'broken', label: 'Vzorný' }]);
  });

  it('accepts blank cells every row has behind the heading', () => {
    const rows = parties(['Název', 'Město'], ['Ukázka', ' s.r.o.', 'Praha', ''], ['Vzor', 'Brno', '']);
    expect(rows.map(({ name, city }) => [name, city])).toEqual([
      ['Ukázka, s.r.o.', 'Praha'],
      ['Vzor', 'Brno'],
    ]);
  });

  it('skips rows whose blank last cell would hide a name cut by a comma in every row', () => {
    const { customers, skipped } = read(
      ['Název', 'Město', 'Poznámka'],
      ['Vzorný', ' Jan', 'Praha', ''],
      ['Vzorná', ' Jana', 'Brno', ''],
    );
    expect(customers).toEqual([]);
    expect(skipped).toEqual([
      { reason: 'broken', label: 'Vzorný' },
      { reason: 'broken', label: 'Vzorná' },
    ]);
  });

  it('skips every row with a blank last cell when one of them shows a name cut by a comma', () => {
    const { customers, skipped } = read(
      ['Název', 'Město', 'Poznámka'],
      ['Vzorný', ' Jan', 'Praha', ''],
      ['Vzorná', 'Jana', 'Brno', ''],
    );
    expect(customers).toEqual([]);
    expect(skipped).toEqual([
      { reason: 'broken', label: 'Vzorný' },
      { reason: 'broken', label: 'Vzorná' },
    ]);
  });

  it('accepts blank cells behind the heading in a file with a space behind every comma', () => {
    const rows = parties(['Název', ' Město'], ['Ukázka', ' Praha', ''], ['Vzor', ' Brno', '']);
    expect(rows.map(({ name, city }) => [name, city])).toEqual([
      ['Ukázka', 'Praha'],
      ['Vzor', 'Brno'],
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

  it.each([
    ['the DIČ of a customer with a blank IČ DPH', ['Ukázka', '90000005', 'CZ90000005', ''], 'CZ90000005'],
    [
      'the IČ DPH with its country before the DIČ',
      ['Ukážka', '90000005', '2020202020', 'SK2020202020'],
      'SK2020202020',
    ],
    ['the DIČ of a customer whose IČ DPH is a dash', ['Ukázka', '90000005', 'CZ90000005', '-'], 'CZ90000005'],
  ])('takes %s', (_, row, dic) => {
    expect(parties(['Název', 'IČO', 'DIČ', 'IČ DPH'], row)[0]?.dic).toBe(dic);
  });

  it('reads the DIČ column the user picked, not the preferred one', () => {
    const table = recogniseCustomerColumns([
      ['Název', 'DIČ', 'IČ DPH'],
      ['Ukázka', 'CZ90000005', 'SK2020202020'],
    ]);
    expect(readCustomers(applyChoices(table, { dic: 1 }).table).customers[0]?.party.dic).toBe('CZ90000005');
  });

  it('reads the columns the user picked, also instead of a recognised one', () => {
    const table = recogniseCustomerColumns([
      ['Firma', 'IČO', 'Evidenční IČO'],
      ['Ukázka s.r.o.', 'A1', '90000005'],
    ]);
    const { customers } = readCustomers(applyChoices(table, { ico: 2 }).table);
    expect(customers.map(({ party }) => [party.name, party.ico])).toEqual([['Ukázka s.r.o.', '90000005']]);
  });
});

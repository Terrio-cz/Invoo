import { describe, expect, it } from 'vitest';
import { recogniseCustomerColumns, type CustomerField } from './customerColumns';

const ALL_MISSING: CustomerField[] = ['name', 'street', 'city', 'zip', 'ico', 'dic'];

const indexes = (columns: { index: number }[]) => columns.map(({ index }) => index);

describe('recogniseCustomerColumns', () => {
  it.each<[string, CustomerField]>([
    ['NÁZEV', 'name'],
    ['Název (povinné)', 'name'],
    ['Jméno a příjmení', 'name'],
    ['Ulice a č.p.', 'street'],
    ['Město / Obec', 'city'],
    ['Psč', 'zip'],
    ['I.Č.O.', 'ico'],
    ['registration_no', 'ico'],
    ['VAT ID', 'dic'],
  ])('recognises the heading %s', (heading, field) => {
    const { found } = recogniseCustomerColumns([
      ['Poznámka', heading],
      ['x', 'y'],
    ]);
    expect([...found]).toEqual([[field, 1]]);
  });

  it('prefers the company to the person, the street to the whole address, the left of two equal headings', () => {
    const table = recogniseCustomerColumns([
      ['Jméno', 'Adresa', 'Firma', 'Ulice', 'IČO', 'IČO'],
      ['Jan', 'Vymyšlená 1, Praha', 'Ukázka s.r.o.', 'Vymyšlená 1', '90000005', '90000013'],
    ]);
    expect(table.nameColumns).toEqual([[2], [0]]);
    expect([...table.found]).toEqual([
      ['name', 2],
      ['street', 3],
      ['ico', 4],
    ]);
    expect(indexes(table.unused)).toEqual([1, 5]);
  });

  it('reads a list of Fakturoid contacts without taking the contact person for the company', () => {
    const table = recogniseCustomerColumns([
      ['full_name', 'name', 'street', 'city', 'zip', 'registration_no', 'vat_no', 'email'],
      ['Jan Vzorný', 'Ukázka s.r.o.', 'Vymyšlená 1', 'Praha', '110 00', '90000005', '', 'jan@example.com'],
    ]);
    expect([...table.found]).toEqual([
      ['name', 1],
      ['street', 2],
      ['city', 3],
      ['zip', 4],
      ['ico', 5],
      ['dic', 6],
    ]);
    expect(table.unused).toEqual([{ index: 7, heading: 'email', sample: 'jan@example.com' }]);
  });

  it.each([
    ['with an IČO', ['Ukázka s.r.o.', '90000005']],
    ['with only a name filled in', ['Ukázka s.r.o.', '']],
    ['with a name alone on the line', ['Ukázka s.r.o.']],
    ['without the IČO others have', ['Ukázka s.r.o.', '', 'Brno']],
  ])('keeps a first customer %s', (_, first) => {
    const table = recogniseCustomerColumns([first, ['Zkouška a.s.', '90000013', 'Praha']]);
    expect(table.hasHeading).toBe(false);
    expect(table.body).toEqual([first, ['Zkouška a.s.', '90000013', 'Praha']]);
    expect(table.missing).toEqual(ALL_MISSING);
  });

  it('keeps the first customer of a list of names alone', () => {
    const rows = [['Ukázka s.r.o.'], ['Zkouška 2 a.s.']];
    expect(recogniseCustomerColumns(rows).body).toEqual(rows);
  });

  it('keeps the first customer of a list without any digit', () => {
    const rows = [
      ['Ukázka s.r.o.', 'Brno'],
      ['Zkouška a.s.', 'Praha'],
    ];
    expect(recogniseCustomerColumns(rows).body).toEqual(rows);
  });

  it('takes unknown words above data for a heading', () => {
    const table = recogniseCustomerColumns([
      ['Partnerka', 'Kód'],
      ['Ukázka s.r.o.', '90000005'],
    ]);
    expect(table.hasHeading).toBe(true);
    expect(table.missing).toEqual(ALL_MISSING);
    expect(table.columns).toEqual([
      { index: 0, heading: 'Partnerka', sample: 'Ukázka s.r.o.' },
      { index: 1, heading: 'Kód', sample: '90000005' },
    ]);
  });

  it('finds the heading below an empty table row', () => {
    const table = recogniseCustomerColumns([
      ['', ''],
      ['Název', 'IČO'],
      ['Ukázka s.r.o.', '90000005'],
    ]);
    expect(table.body).toEqual([['Ukázka s.r.o.', '90000005']]);
    expect(table.firstRow).toBe(3);
  });

  it('finds no field under the names every object has', () => {
    const table = recogniseCustomerColumns([
      ['__proto__', 'constructor', 'toString'],
      ['a', 'b', '1'],
    ]);
    expect(table.missing).toEqual(ALL_MISSING);
  });

  it.each([
    [
      'an export of Fakturoid invoices',
      [
        ['number', 'your name', 'client name'],
        ['2026-001', 'Ukázka s.r.o.', 'Zkouška a.s.'],
      ],
      'Tohle je export faktur z Fakturoidu. Vyber ho v kartě Import z Fakturoidu, odběratele přidá taky.',
    ],
    ['a heading alone', [['Název', 'IČO']], 'V souboru není žádný odběratel. Zkontroluj, že vybíráš správný soubor.'],
    [
      'a heading above empty rows',
      [
        ['Název', 'IČO'],
        ['', ' '],
      ],
      'V souboru není žádný odběratel. Zkontroluj, že vybíráš správný soubor.',
    ],
  ])('refuses %s', (_, rows, message) => {
    expect(() => recogniseCustomerColumns(rows)).toThrow(message);
  });
});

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
    ['Názov', 'name'],
    ['Názov firmy', 'name'],
    ['Obchodné meno', 'name'],
    ['Meno a priezvisko', 'name'],
    ['Meno', 'name'],
    ['Priezvisko', 'name'],
    ['Ulica', 'street'],
    ['Ulica a číslo', 'street'],
    ['Sídlo', 'street'],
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

  it('takes unknown words for a heading above a column of codes with a gap', () => {
    const table = recogniseCustomerColumns([
      ['Partnerka', 'Kód', 'Obec'],
      ['Ukázka s.r.o.', 'CZ90000005', 'Praha 1'],
      ['Jan Vzorný', '', 'Brno'],
      ['Zkouška a.s.', '900 000 13', 'Lhota'],
    ]);
    expect(table.hasHeading).toBe(true);
    expect([...table.found]).toEqual([['city', 2]]);
  });

  it('finds the heading below an empty table row', () => {
    const table = recogniseCustomerColumns([
      ['', ''],
      ['Název', 'IČO'],
      ['Ukázka s.r.o.', '90000005'],
    ]);
    expect(table.body).toEqual([['Ukázka s.r.o.', '90000005']]);
    expect(table.aboveHeading).toEqual([]);
  });

  it.each([
    [
      'a kind beside an IČO',
      [
        ['Ukázka s.r.o.', 'Odběratel', '90000005'],
        ['Zkouška a.s.', 'Dodavatel', '90000013'],
      ],
    ],
    [
      'a customer called Partner',
      [
        ['Partner', 'Brno', '90000005'],
        ['Zkouška a.s.', 'Praha', '90000013'],
      ],
    ],
    [
      'a kind in a list without digits',
      [
        ['Ukázka', 'Firma', 'Brno'],
        ['Jan Vzorný', 'Osoba', 'Praha'],
      ],
    ],
    [
      'a kind beside a legal form above digits',
      [
        ['Ukázka s.r.o.', 'Firma', 'Brno'],
        ['Jan Vzorný', 'Osoba', 'Praha 1'],
      ],
    ],
    [
      'two known words beside an IČO',
      [
        ['Partner', 'Obec', '900 000 05'],
        ['Zkouška a.s.', 'Praha', '90000013'],
      ],
    ],
    [
      'a gap above the IČO of the others',
      [
        ['Jan Vzorný', '', 'Brno'],
        ['Petr Zkušební', '90000013', 'Praha'],
      ],
    ],
    [
      'a legal form and a word above an IČO',
      [
        ['Ukázka s.r.o.', 'nemá'],
        ['Petr Zkušební', '90000005'],
      ],
    ],
    [
      'no digit above a town with a number',
      [
        ['Jan Vzorný', 'Brno'],
        ['Petr Zkušební', 'Praha 1'],
      ],
    ],
    [
      'no digit above a street with a number',
      [
        ['Jan Vzorný', 'Vymyšlená', 'Lhota'],
        ['Petr Zkušební', 'Ukázková 5', 'Brno'],
      ],
    ],
    [
      'the name Partner above a town with a number',
      [
        ['Partner', 'Brno'],
        ['Zkouška', 'Praha 1'],
      ],
    ],
    [
      'the kind Obec in a list without digits',
      [
        ['Lhota', 'Obec', 'Lhota'],
        ['Jan Vzorný', 'Osoba', 'Brno'],
      ],
    ],
  ])('keeps a first customer with %s', (_, rows) => {
    const table = recogniseCustomerColumns(rows);
    expect(table.body).toEqual(rows);
    expect(table.missing).toEqual(ALL_MISSING);
  });

  it.each([
    ['one sure word', ['Název', 'Kód 1'], ['Ukázka s.r.o.', 'K1']],
    ['a word that may be a kind above digits', ['Firma', 'Kód'], ['Ukázka s.r.o.', 'K1']],
    ['a word that may be a kind above names alone', ['Odběratel'], ['Ukázka', ' s.r.o.']],
  ])('takes %s for a heading', (_, heading, row) => {
    const table = recogniseCustomerColumns([heading, row]);
    expect(table.hasHeading).toBe(true);
    expect([...table.found]).toEqual([['name', 0]]);
  });

  it('makes the first row a customer or a heading when told so', () => {
    const rows = [['Partner'], ['Ukázka s.r.o.']];
    expect(recogniseCustomerColumns(rows, false).body).toEqual(rows);
    const unknown = [['Kdo'], ['Ukázka s.r.o.']];
    expect(recogniseCustomerColumns(unknown, true).body).toEqual([['Ukázka s.r.o.']]);
  });

  it.each(['Seznam odběratelů', 'Zákazník'])('finds the heading below the title %s', (title) => {
    const table = recogniseCustomerColumns([
      [title, '', ''],
      ['Název', 'Město', 'IČO'],
      ['Ukázka s.r.o.', 'Praha', '90000005'],
    ]);
    expect([...table.found]).toEqual([
      ['name', 0],
      ['city', 1],
      ['ico', 2],
    ]);
    expect(table.body).toEqual([['Ukázka s.r.o.', 'Praha', '90000005']]);
    expect(table.aboveHeading).toEqual([title]);
  });

  it('looks for a heading in the first ten rows only', () => {
    const below = (titles: number) =>
      recogniseCustomerColumns([
        ...Array<string[]>(titles).fill(['Titulek', '']),
        ['Název', 'IČO'],
        ['Ukázka', '90000005'],
      ]);
    expect(below(9).aboveHeading).toHaveLength(9);
    expect(below(10).hasHeading).toBe(false);
  });

  it('takes no heading from below a row with more than a title', () => {
    const rows = [
      ['Ukázka s.r.o.', '90000005'],
      ['Název', 'IČO'],
    ];
    expect(recogniseCustomerColumns(rows).body).toEqual(rows);
  });

  it('takes the Slovak IČ DPH with its country prefix before the DIČ', () => {
    const table = recogniseCustomerColumns([
      ['Názov', 'IČO', 'DIČ', 'IČ DPH'],
      ['Ukážka s.r.o.', '90000005', '2020202020', 'SK2020202020'],
    ]);
    expect(table.found.get('dic')).toBe(3);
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

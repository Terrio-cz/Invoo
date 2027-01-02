import { describe, expect, it } from 'vitest';
import { parseCsv } from './csvReader';
import { CUSTOMER_LIMITS, recogniseCustomerColumns } from './customerColumns';

const body = (csv: string) => recogniseCustomerColumns(parseCsv(csv, CUSTOMER_LIMITS)).body;

describe('a company name with an unquoted comma', () => {
  it.each([
    ['some names have a legal form', 'Alfa, s.r.o.\nBeta, a.s.\nGama\n', [['Alfa, s.r.o.'], ['Beta, a.s.'], ['Gama']]],
    ['all names have one', 'Alfa, s.r.o.\nBeta 2, spol. s r. o.\n', [['Alfa, s.r.o.'], ['Beta 2, spol. s r. o.']]],
    [
      'the longer rows hold a town too',
      'Alfa, s.r.o.,Praha\nBeta,Brno\n',
      [
        ['Alfa, s.r.o.', 'Praha'],
        ['Beta', 'Brno'],
      ],
    ],
    [
      'a company in liquidation stands above a shorter row',
      'Alfa, s.r.o., v likvidaci,Praha\nBeta,Brno\n',
      [
        ['Alfa, s.r.o., v likvidaci', 'Praha'],
        ['Beta', 'Brno'],
      ],
    ],
    [
      'every name has a legal form and is in liquidation',
      'Alfa, s.r.o., v likvidaci,Praha\nBeta, a.s., v likvidaci,Brno\n',
      [
        ['Alfa, s.r.o., v likvidaci', '', '', 'Praha'],
        ['Beta, a.s., v likvidaci', '', '', 'Brno'],
      ],
    ],
  ])('stays whole without a heading when %s', (_, csv, rows) => {
    expect(body(csv)).toEqual(rows);
  });

  it.each([
    ['Název,Město,Poznámka\nUkázka, s.r.o.,Praha,\n', ['Ukázka, s.r.o.', 'Praha', '']],
    [
      'Název,Ulice,Město,PSČ,IČO,DIČ\nUkázka, s.r.o.,Vymyšlená 1,Praha,110 00,90000005,\n',
      ['Ukázka, s.r.o.', 'Vymyšlená 1', 'Praha', '110 00', '90000005', ''],
    ],
    ['Název,Právní forma,Město\nUkázka, s.r.o.,s.r.o.,Praha\n', ['Ukázka, s.r.o.', 's.r.o.', 'Praha']],
    ['Název,Město,Typ\nUkázka, s.r.o.,Praha,a.s.\n', ['Ukázka, s.r.o.', 'Praha', 'a.s.']],
  ])('does not shift the values of %j', (csv, row) => {
    expect(body(csv)).toEqual([row]);
  });

  it.each([
    [
      'Název,Město,Poznámka\nUkázka, s.r.o.,Praha\nVzor a.s.,Brno,x\n',
      [
        ['Ukázka, s.r.o.', 'Praha'],
        ['Vzor a.s.', 'Brno', 'x'],
      ],
    ],
    ['Název,Město,IČO,DIČ\nUkázka, s.r.o.,Praha,90000005\n', [['Ukázka, s.r.o.', 'Praha', '90000005']]],
    ['Jméno a příjmení,Město,Poznámka\nUkázka, s.r.o.,Praha\n', [['Ukázka, s.r.o.', 'Praha']]],
    ['Název,Město,Poznámka\nUkázka, a.s.,Aš\n', [['Ukázka, a.s.', 'Aš']]],
    ['Název,Město,Poznámka\nUkázka, as,Praha\n', [['Ukázka, as', 'Praha']]],
  ])('takes a legal form out of the town in a row no longer than the heading: %j', (csv, rows) => {
    expect(body(csv)).toEqual(rows);
  });

  it.each([
    ['under a heading', 'Název;Město;PSČ;IČO\nUkázka s.r.o.;Aš;352 01;90000005\n'],
    ['without a heading', 'Ukázka s.r.o.;Aš;352 01;90000005\n'],
  ])('leaves the town Aš %s in its column', (_, csv) => {
    expect(body(csv)).toEqual([['Ukázka s.r.o.', 'Aš', '352 01', '90000005']]);
  });

  it.each([
    ['a company typed into two columns', ['Ukázka', 's.r.o.', 'Praha']],
    ['initials for a surname', ['Jan', 'K.S.', 'Praha']],
  ])('leaves %s under Jméno and Příjmení alone and the town in place', (_, row) => {
    expect(body(`Jméno;Příjmení;Město\n${row.join(';')}\n`)).toEqual([row]);
  });

  it('does not join a legal form to the value of another column than the name', () => {
    expect(body('Název,IČO,Město\nUkázka,90000005,a.s.\n')).toEqual([['Ukázka', '90000005', 'a.s.']]);
  });

  it('knows the less common legal forms and a company in liquidation in a list of names alone', () => {
    const csv =
      'Škola Lhota, příspěvková organizace\nUkázka, družstvo\nVzor, s.p.\nZkouška, z.ú.\nAlfa, s.r.o., v likvidaci\nBeta\n';
    expect(body(csv)).toEqual([
      ['Škola Lhota, příspěvková organizace'],
      ['Ukázka, družstvo'],
      ['Vzor, s.p.'],
      ['Zkouška, z.ú.'],
      ['Alfa, s.r.o., v likvidaci'],
      ['Beta'],
    ]);
  });

  it('knows the less common legal forms and a company in liquidation under a heading', () => {
    const csv =
      'Název,Město\nŠkola Lhota, příspěvková organizace,Lhota\nAlfa, s.r.o., v likvidaci,Praha\nUkázka, SE,Brno\n';
    expect(body(csv)).toEqual([
      ['Škola Lhota, příspěvková organizace', 'Lhota'],
      ['Alfa, s.r.o., v likvidaci', 'Praha'],
      ['Ukázka, SE', 'Brno'],
    ]);
  });

  it.each(['Forma', 'Typ'])('leaves the column %s alone where every row ends with a blank cell', (heading) => {
    expect(body(`Název,${heading},Město\nUkázka,s.r.o.,Praha,\nVzor,a.s.,Brno,\n`)).toEqual([
      ['Ukázka', 's.r.o.', 'Praha'],
      ['Vzor', 'a.s.', 'Brno'],
    ]);
  });

  it('does not join the column Forma to the name where a comma in the town makes every row too long', () => {
    expect(body('Název,Forma,Město\nUkázka,s.r.o.,Praha, Lhota\n')).toEqual([['Ukázka', 's.r.o.', 'Praha', ' Lhota']]);
  });

  it('leaves a column of legal forms under a heading alone', () => {
    expect(body('Název;Právní forma;Město\nUkázka;s.r.o.;Praha\nVzor;a.s.;Brno\n')).toEqual([
      ['Ukázka', 's.r.o.', 'Praha'],
      ['Vzor', 'a.s.', 'Brno'],
    ]);
  });

  it.each(['Právní forma', 'Typ'])(
    'does not join the column %s to the name when a later cell is too many',
    (heading) => {
      const csv = `Název,${heading},Město,Poznámka\nVzor,a.s.,Brno,\nUkázka,s.r.o.,Praha,platí, ale pozdě\n`;
      expect(body(csv)[1]).toEqual(['Ukázka', 's.r.o.', 'Praha', 'platí', ' ale pozdě']);
    },
  );

  it('puts a column of legal forms without a heading into the name and keeps the others in place', () => {
    expect(body('Ukázka;s.r.o.;Brno\nVzor;a.s.;Praha\nJan Vzorný;;Zlín\n')).toEqual([
      ['Ukázka, s.r.o.', '', 'Brno'],
      ['Vzor, a.s.', '', 'Praha'],
      ['Jan Vzorný', '', 'Zlín'],
    ]);
  });
});

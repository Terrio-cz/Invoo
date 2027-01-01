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

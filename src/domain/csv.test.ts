import { describe, expect, it } from 'vitest';
import { csvFile } from './csv';

/** The file of one cell, without the BOM and the final line end. */
const cell = (value: Parameters<typeof csvFile>[0][number][number]) => csvFile([[value]]).slice(1, -2);

describe('csvFile', () => {
  it('writes a BOM, semicolons and CRLF line ends', () => {
    expect(
      csvFile([
        ['Číslo', 'Stav'],
        ['A', 'B'],
      ]),
    ).toBe('\ufeffČíslo;Stav\r\nA;B\r\n');
  });

  it('quotes a name with quotes and semicolons', () => {
    expect(cell('Novák; syn "A"')).toBe('"Novák; syn ""A"""');
  });

  it.each([
    ['=1+1', "'=1+1"],
    ['+420', "'+420"],
    ['-5', "'-5"],
    ['@x', "'@x"],
    [' =1+1', "'=1+1"],
    ['\t=1+1', "'=1+1"],
    ['\r=1+1', "'=1+1"],
    ['"=1+1', '"\'""=1+1"'],
    ['＝1+1', "'＝1+1"],
    ['＋420', "'＋420"],
    ['－5', "'－5"],
    ['＠x', "'＠x"],
  ])('neutralises the formula start of %j', (value, written) => {
    expect(cell(value)).toBe(written);
  });

  it.each(['00001121', '2026-09-001', '2026-01', '1/2026', '1E5', '20260900112345678', '123456789012'])(
    'keeps the convertible identifier %s as text',
    (value) => {
      expect(cell(value)).toBe(`"\t${value}"`);
    },
  );

  it.each([
    'Pravda',
    'NEPRAVDA',
    'true',
    'False',
    '(5)',
    '−5',
    '5 Kč',
    '$5',
    '.5',
    ',5',
    '1-XII-2026',
    'IX/2026',
    'X-26',
    'Kč 5',
  ])('keeps %s from being read as a number, date or truth value', (value) => {
    expect(cell(value).replace(/^"|"$/g, '')).toBe(`\t${value}`);
  });

  it.each(['12345678901', 'Pravda s.r.o.', 'Xaver 5', '90000005', 'CZ00001121', 'FV-2026-01', 'Studio 21'])(
    'leaves the ordinary text %s alone',
    (value) => {
      expect(cell(value)).toBe(value);
    },
  );

  it.each([
    [-123450, '"-1234,50"'],
    [-5, '"-0,05"'],
    [80000, '800'],
  ])('writes %i haléře as a number', (cents, written) => {
    expect(cell({ cents })).toBe(written);
  });

  it.each(['\u2028', '\u2029'])('turns the separator %j into a space', (separator) => {
    expect(cell(`A${separator}B`)).toBe('A B');
  });

  it('keeps a name with a line break or NUL on one line', () => {
    expect(cell('A\r\nB\0C')).toBe('A B C');
  });
});

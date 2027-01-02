import { describe, expect, it } from 'vitest';
import { parseCsv } from './csvReader';

const WIDE = { maxRows: 100, maxColumns: 10, maxCell: 100 };

describe('parseCsv', () => {
  it.each<[string, string, string[][]]>([
    [
      'a separator inside quotes',
      'a,b\n"x, y",z',
      [
        ['a', 'b'],
        ['x, y', 'z'],
      ],
    ],
    [
      'a doubled quote',
      'a,b\n"x ""y""",z',
      [
        ['a', 'b'],
        ['x "y"', 'z'],
      ],
    ],
    [
      'a line break inside quotes',
      'a,b\n"x\r\ny",z',
      [
        ['a', 'b'],
        ['x\r\ny', 'z'],
      ],
    ],
    [
      'CRLF',
      'a,b\r\nc,d\r\n',
      [
        ['a', 'b'],
        ['c', 'd'],
      ],
    ],
    [
      'CR alone',
      'a,b\rc,d',
      [
        ['a', 'b'],
        ['c', 'd'],
      ],
    ],
    ['a byte order mark before a quote', '\ufeff"a",b', [['a', 'b']]],
    [
      'blank lines',
      '\na,b\n\n  \nc,d\n',
      [
        ['a', 'b'],
        ['c', 'd'],
      ],
    ],
    [
      'empty cells, the last one at the end of the file',
      'a,b,c\n,"",',
      [
        ['a', 'b', 'c'],
        ['', '', ''],
      ],
    ],
    [
      'semicolons',
      'a;"b,c,d";e\n1;2;3',
      [
        ['a', 'b,c,d', 'e'],
        ['1', '2', '3'],
      ],
    ],
    [
      'tabs',
      'a\tb\n1,5\t2',
      [
        ['a', 'b'],
        ['1,5', '2'],
      ],
    ],
    ['a sep= line', 'sep=;\r\na,b,c;d', [['a,b,c', 'd']]],
    [
      'text a spreadsheet must not take for a number',
      'a;b;c\n="00001121";x;="11000"\n="";y;=1+1',
      [
        ['a', 'b', 'c'],
        ['00001121', 'x', '11000'],
        ['', 'y', '=1+1'],
      ],
    ],
  ])('reads %s', (_, text, rows) => {
    expect(parseCsv(text, WIDE)).toEqual(rows);
  });

  it('takes the separator it is told instead of the most frequent one', () => {
    expect(parseCsv('a,b,c;d', { ...WIDE, separator: ';' })).toEqual([['a,b,c', 'd']]);
  });

  it.each([
    [
      'a quote that never ends',
      'a,b\nc,"d\ne,f',
      'Soubor je na řádku 2 poškozený. Ulož ho znovu jako CSV, nebo vyber jiný soubor.',
    ],
    ['a quote inside an unquoted cell', 'a,b\nc,d"e', 'Soubor je na řádku 2 poškozený.'],
    ['="..." that never ends', 'a,="b', 'Soubor je na řádku 1 poškozený.'],
    ['="..." over a separator', 'a,="b,c"', 'Soubor je na řádku 1 poškozený.'],
    ['="..." over a line end', 'a,="b\nc"', 'Soubor je na řádku 1 poškozený.'],
    ['text after ="..."', 'a,="b"c', 'Soubor je na řádku 1 poškozený.'],
    ['a damaged row below blank ones', 'Firma;Obec\n\n\nAlfa;Brno\n"x"y;1', 'Soubor je na řádku 5 poškozený.'],
    ['a damaged row below a line break in quotes', 'a\n"b\nc"\n"x"y', 'Soubor je na řádku 3 poškozený.'],
    ['text after a closing quote', '"a"b,c', 'Soubor je na řádku 1 poškozený.'],
    ['a NUL character', 'a,b\u0000', 'Tenhle soubor neobsahuje tabulku.'],
    ['nothing but blank lines', '\ufeff\r\n\r\n', 'Soubor je prázdný. Vyber jiný soubor.'],
  ])('refuses %s', (_, text, message) => {
    expect(() => parseCsv(text, WIDE)).toThrow(message);
  });

  it.each([
    [
      'row below the heading',
      { ...WIDE, maxRows: 2 },
      'a\nb\nc',
      'a\nb\nc\nd',
      'Soubor má víc než 2 řádků. Vyber menší soubor.',
    ],
    ['column', { ...WIDE, maxColumns: 2 }, 'a,b', 'a,b,c', 'Na řádku 1 je příliš mnoho údajů.'],
    ['character', { ...WIDE, maxCell: 3 }, 'abc', 'abcd', 'Na řádku 1 je příliš dlouhý text.'],
    ['character of ="..."', { ...WIDE, maxCell: 3 }, '="abc"', '="abcd"', 'Na řádku 1 je příliš dlouhý text.'],
    ['quoted character', { ...WIDE, maxCell: 3 }, '"a""b"', '"a""bc"', 'Na řádku 1 je příliš dlouhý text.'],
  ])('accepts the last allowed %s but refuses one more', (_, options, allowed, over, message) => {
    expect(parseCsv(allowed, options).length).toBe(allowed.split('\n').length);
    expect(() => parseCsv(over, options)).toThrow(message);
  });
});
